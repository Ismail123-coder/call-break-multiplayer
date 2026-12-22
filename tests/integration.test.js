import test from 'node:test';
import assert from 'node:assert/strict';
import session from 'express-session';
import bcrypt from 'bcrypt';
import { createGameServer } from '../backend/index.js';
import { computeOtpHash, OTP_PURPOSES } from '../backend/services/otpService.js';
import { GAME_PHASES } from '../shared/constants.js';

/**
 * Minimal in-memory Mongoose-compatible collection adapter for deterministic
 * end-to-end integration tests without requiring a live MongoDB daemon.
 */
function createMemoryCollection(uniqueFields = []) {
  const docs = [];
  let seq = 1;

  function matchesQuery(doc, query = {}) {
    for (const [k, v] of Object.entries(query)) {
      if (v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v)) {
        if ('$gte' in v && (doc[k] === null || doc[k] === undefined || doc[k] < v.$gte)) return false;
        if ('$ne' in v) {
          if (Array.isArray(doc[k])) {
            if (doc[k].includes(v.$ne)) return false;
          } else if (doc[k] === v.$ne) {
            return false;
          }
        }
        continue;
      }
      if (v === null) {
        if (doc[k] !== null && doc[k] !== undefined) return false;
      } else if (doc[k] !== v) {
        return false;
      }
    }
    return true;
  }

  function assertUnique(doc, ignoreId = null) {
    for (const field of uniqueFields) {
      if (doc[field] === undefined || doc[field] === null) continue;
      const conflict = docs.find((d) => d._id !== ignoreId && d[field] === doc[field]);
      if (conflict) {
        const err = new Error(`E11000 duplicate key on ${field}`);
        err.code = 11000;
        throw err;
      }
    }
  }

  function wrapDoc(raw) {
    const obj = {
      ...raw,
      async save() {
        assertUnique(this, this._id);
        const idx = docs.findIndex((d) => d._id === this._id);
        if (idx >= 0) {
          docs[idx] = { ...stripMethods(this) };
        }
        return this;
      },
    };
    return obj;
  }

  function stripMethods(obj) {
    const copy = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v !== 'function') {
        copy[k] = Array.isArray(v) ? v.map((item) => (item && typeof item === 'object' ? { ...item } : item)) : v;
      }
    }
    return copy;
  }

  function makeQueryResult(list, single = false) {
    let items = [...list];
    let sortSpec = null;
    let limitNum = null;
    let leanMode = false;

    const api = {
      sort(spec) {
        sortSpec = spec;
        return api;
      },
      select() {
        return api;
      },
      limit(n) {
        limitNum = n;
        return api;
      },
      lean() {
        leanMode = true;
        return api;
      },
      async exec() {
        if (sortSpec) {
          items.sort((a, b) => {
            for (const [field, dir] of Object.entries(sortSpec)) {
              const va = a[field];
              const vb = b[field];
              if (va === vb) continue;
              if (va === null || va === undefined) return 1;
              if (vb === null || vb === undefined) return -1;
              if (va < vb) return dir === 1 ? -1 : 1;
              if (va > vb) return dir === 1 ? 1 : -1;
            }
            return 0;
          });
        }
        if (limitNum !== null) items = items.slice(0, limitNum);
        if (single) {
          if (!items[0]) return null;
          return leanMode ? { ...items[0] } : wrapDoc(items[0]);
        }
        return items.map((d) => (leanMode ? { ...d } : wrapDoc(d)));
      },
    };
    return api;
  }

  return {
    docs,
    findOne(query) {
      const found = docs.find((d) => matchesQuery(d, query));
      return makeQueryResult(found ? [found] : [], true);
    },
    find(query) {
      return makeQueryResult(docs.filter((d) => matchesQuery(d, query)), false);
    },
    async create(input) {
      const isArr = Array.isArray(input);
      const list = isArr ? input : [input];
      const created = [];
      for (const item of list) {
        const raw = { _id: `mem-${seq++}`, ...item };
        assertUnique(raw);
        docs.push(raw);
        created.push(wrapDoc(raw));
      }
      return isArr ? created : created[0];
    },
    async updateMany(query, update) {
      let modified = 0;
      for (const d of docs) {
        if (matchesQuery(d, query)) {
          if (update.$set) Object.assign(d, update.$set);
          modified++;
        }
      }
      return { modifiedCount: modified };
    },
    async updateOne(query, update) {
      const d = docs.find((x) => matchesQuery(x, query));
      if (d && update.$set) {
        Object.assign(d, update.$set);
        return { modifiedCount: 1 };
      }
      return { modifiedCount: 0 };
    },
    findOneAndUpdate(query, update) {
      return {
        async exec() {
          const d = docs.find((x) => matchesQuery(x, query));
          if (!d) return null;
          if (update.$inc) {
            for (const [k, delta] of Object.entries(update.$inc)) {
              d[k] = (d[k] || 0) + delta;
            }
          }
          if (update.$addToSet) {
            for (const [k, val] of Object.entries(update.$addToSet)) {
              if (!Array.isArray(d[k])) d[k] = [];
              if (!d[k].includes(val)) d[k].push(val);
            }
          }
          if (update.$set) Object.assign(d, update.$set);
          return wrapDoc(d);
        },
      };
    },
  };
}

class TestSessionStore extends session.Store {
  constructor() {
    super();
    this.sessions = new Map();
  }
  get(sid, cb) {
    const raw = this.sessions.get(sid);
    cb(null, raw ? JSON.parse(raw) : null);
  }
  set(sid, sess, cb) {
    this.sessions.set(sid, JSON.stringify(sess));
    cb(null);
  }
  destroy(sid, cb) {
    this.sessions.delete(sid);
    cb(null);
  }
  async deleteByPlayerId(playerId) {
    for (const [sid, raw] of this.sessions.entries()) {
      const parsed = JSON.parse(raw);
      if (parsed.playerId === playerId) {
        this.sessions.delete(sid);
      }
    }
  }
}

function makeFakeCompletedRoom({ matchId, seats }) {
  const roundHistory = Array.from({ length: 5 }, (_, idx) => ({
    roundNumber: idx + 1,
    seats: seats.map((s) => ({
      seatIndex: s.seatIndex,
      tricksWon: s.seatIndex === 0 ? 4 : 3,
      roundScore: s.roundScores[idx],
    })),
  }));

  return {
    code: 'TEST99',
    matchId,
    phase: GAME_PHASES.GAME_OVER,
    settings: { totalRounds: 5 },
    roundHistory,
    seats: seats.map((s) => ({
      seatIndex: s.seatIndex,
      playerId: s.playerId,
      name: s.name,
      isBot: Boolean(s.isBot),
    })),
  };
}

function createHarness() {
  let currentNow = 1_800_000_000_000;
  const sentEmails = [];
  const UserModel = createMemoryCollection(['playerId', 'email', 'usernameLower']);
  const OtpCodeModel = createMemoryCollection([]);
  const MatchRecordModel = createMemoryCollection(['matchId']);
  const TransactionModel = createMemoryCollection(['idempotencyKey']);
  const sessionStore = new TestSessionStore();

  const mailer = {
    isConfigured: () => true,
    async sendOtpEmail(payload) {
      sentEmails.push(payload);
    },
  };

  const ctx = createGameServer({
    configOverrides: {
      nodeEnv: 'test',
      sessionSecret: 'test-session-secret-1234567890abcdef',
      otpSecret: 'test-otp-secret-1234567890abcdef',
      emailUser: 'ismail93101@gmail.com',
      emailPass: 'test-app-pass',
      sessionExpiryDays: 15,
      otpExpiryMinutes: 5,
      otpMaxAttempts: 5,
      otpResendSeconds: 60,
      diamondsPerWin: 120,
      leaderboardMinMatches: 2,
    },
    UserModel,
    OtpCodeModel,
    MatchRecordModel,
    TransactionModel,
    sessionStore,
    mailer,
    useMongoTransactions: false,
    dbReadyFn: () => true,
    nowFn: () => currentNow,
    rateLimitOverrides: {
      sendMax: 100,
      verifyMax: 100,
      loginMax: 100,
    },
  });

  return {
    ...ctx,
    sentEmails,
    UserModel,
    OtpCodeModel,
    MatchRecordModel,
    TransactionModel,
    sessionStore,
    getNow: () => currentNow,
    advanceTime: (ms) => {
      currentNow += ms;
    },
  };
}

async function httpJson(baseUrl, path, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  const setCookie = res.headers.getSetCookie?.() || [];
  return { status: res.status, data, setCookie };
}

function extractSidCookie(setCookieHeaders) {
  const found = setCookieHeaders.find((c) => c.startsWith('cb.sid='));
  return found ? found.split(';')[0] : null;
}

test('Auth, OTP security failures, password reset session revocation, and exact 15-day non-rolling session expiry', async () => {
  const h = createHarness();
  await new Promise((resolve) => h.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${h.server.address().port}`;

  try {
    // 1. Signup creates unverified user with bcrypt hash & sends OTP email
    const signupRes = await httpJson(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: {
        username: 'PlayerOne',
        email: 'player1@example.com',
        password: 'StrongPassword!1',
        avatar: '👑',
        countryCode: 'IN',
      },
    });
    assert.equal(signupRes.status, 201);
    assert.equal(h.sentEmails.length, 1);
    const signupOtp = h.sentEmails[0].code;
    assert.match(signupOtp, /^\d{6}$/);

    // Verify password is stored with bcrypt, NOT plaintext
    const storedUser = h.UserModel.docs[0];
    assert.ok(storedUser.passwordHash.startsWith('$2'));
    assert.equal(await bcrypt.compare('StrongPassword!1', storedUser.passwordHash), true);
    assert.equal(storedUser.emailVerified, false);

    // Verify OTP is stored as keyed HMAC hash, NOT plaintext
    const storedOtp = h.OtpCodeModel.docs[0];
    assert.notEqual(storedOtp.codeHash, signupOtp);
    assert.equal(
      storedOtp.codeHash,
      computeOtpHash(h.config.otpSecret, storedUser.playerId, OTP_PURPOSES.SIGNUP_VERIFY, signupOtp)
    );

    // Unverified user cannot log in yet
    const blockedLogin = await httpJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'player1@example.com', password: 'StrongPassword!1' },
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.data.code, 'EMAIL_NOT_VERIFIED');

    // Resend cooldown enforced (60s)
    const cooldownRes = await httpJson(baseUrl, '/api/auth/resend-otp', {
      method: 'POST',
      body: { email: 'player1@example.com', purpose: 'signup_verify' },
    });
    assert.equal(cooldownRes.status, 429);
    assert.equal(cooldownRes.data.code, 'OTP_COOLDOWN');

    // Wrong OTP decrements attempts & 5 failed attempts invalidates the code
    const wrongCode = signupOtp === '000000' ? '111111' : '000000';
    for (let i = 1; i <= 5; i++) {
      const bad = await httpJson(baseUrl, '/api/auth/verify-signup', {
        method: 'POST',
        body: { email: 'player1@example.com', code: wrongCode },
      });
      assert.equal(bad.status, i < 5 ? 400 : 429);
    }

    // Even the correct code is now rejected because max attempts invalidated it
    const deadOtp = await httpJson(baseUrl, '/api/auth/verify-signup', {
      method: 'POST',
      body: { email: 'player1@example.com', code: signupOtp },
    });
    assert.equal(deadOtp.status, 400);

    // Advance 61s, resend -> new OTP works, old code replaced
    h.advanceTime(61 * 1000);
    const resendOk = await httpJson(baseUrl, '/api/auth/resend-otp', {
      method: 'POST',
      body: { email: 'player1@example.com', purpose: 'signup_verify' },
    });
    assert.equal(resendOk.status, 200);
    const freshSignupOtp = h.sentEmails.at(-1).code;

    // Test 5-minute expiry failure
    h.advanceTime(5 * 60 * 1000 + 1);
    const expiredRes = await httpJson(baseUrl, '/api/auth/verify-signup', {
      method: 'POST',
      body: { email: 'player1@example.com', code: freshSignupOtp },
    });
    assert.equal(expiredRes.status, 400);
    assert.equal(expiredRes.data.code, 'OTP_EXPIRED');

    // Request another OTP and verify successfully
    const resendOk2 = await httpJson(baseUrl, '/api/auth/resend-otp', {
      method: 'POST',
      body: { email: 'player1@example.com', purpose: 'signup_verify' },
    });
    assert.equal(resendOk2.status, 200);
    const finalSignupOtp = h.sentEmails.at(-1).code;

    const verifyOk = await httpJson(baseUrl, '/api/auth/verify-signup', {
      method: 'POST',
      body: { email: 'player1@example.com', code: finalSignupOtp },
    });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.data.user.statsLabel, 'No matches yet');

    const rawSetCookie = verifyOk.setCookie.find((c) => c.startsWith('cb.sid='));
    assert.ok(rawSetCookie.includes('HttpOnly'));
    const cookie1 = extractSidCookie(verifyOk.setCookie);
    assert.ok(cookie1);
    const expectedExpiry = verifyOk.data.sessionExpiresAt;

    // 2. Login requires password first, then 6-digit OTP; session ID regenerates
    const badPw = await httpJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'player1@example.com', password: 'WrongPassword!' },
    });
    assert.equal(badPw.status, 401);

    const loginStep1 = await httpJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'player1@example.com', password: 'StrongPassword!1' },
    });
    assert.equal(loginStep1.status, 200);
    const loginOtp = h.sentEmails.at(-1).code;

    const loginStep2 = await httpJson(baseUrl, '/api/auth/verify-login', {
      method: 'POST',
      body: { email: 'player1@example.com', code: loginOtp },
      cookie: cookie1,
    });
    assert.equal(loginStep2.status, 200);
    const cookie2 = extractSidCookie(loginStep2.setCookie);
    assert.notEqual(cookie2, cookie1, 'Session ID must regenerate after OTP verification');

    // Replaying used OTP must fail
    const replay = await httpJson(baseUrl, '/api/auth/verify-login', {
      method: 'POST',
      body: { email: 'player1@example.com', code: loginOtp },
    });
    assert.equal(replay.status, 400);

    // 3. Exact 15-day non-rolling session deadline check
    const loginExpiry = loginStep2.data.sessionExpiresAt;
    h.advanceTime(10 * 24 * 60 * 60 * 1000); // Day 10
    const meDay10 = await httpJson(baseUrl, '/api/auth/me', { cookie: cookie2 });
    assert.equal(meDay10.status, 200);
    assert.equal(meDay10.data.user.sessionExpiresAt, loginExpiry, 'Using the app must NOT extend session deadline');

    h.advanceTime(5 * 24 * 60 * 60 * 1000 + 1000); // Past Day 15
    const meDay15 = await httpJson(baseUrl, '/api/auth/me', { cookie: cookie2 });
    assert.equal(meDay15.status, 401);
    assert.equal(meDay15.data.code, 'EXPIRED');

    // Re-login to test password reset invalidates existing sessions
    const loginAgain = await httpJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'player1@example.com', password: 'StrongPassword!1' },
    });
    assert.equal(loginAgain.status, 200);
    const loginAgainOtp = h.sentEmails.at(-1).code;
    const verifiedAgain = await httpJson(baseUrl, '/api/auth/verify-login', {
      method: 'POST',
      body: { email: 'player1@example.com', code: loginAgainOtp },
    });
    const activeCookie = extractSidCookie(verifiedAgain.setCookie);
    assert.equal((await httpJson(baseUrl, '/api/auth/me', { cookie: activeCookie })).status, 200);

    // Forgot + reset password invalidates active session
    h.advanceTime(61 * 1000);
    const forgot = await httpJson(baseUrl, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'player1@example.com' },
    });
    assert.equal(forgot.status, 200);
    const resetOtp = h.sentEmails.at(-1).code;

    const reset = await httpJson(baseUrl, '/api/auth/reset-password', {
      method: 'POST',
      body: {
        email: 'player1@example.com',
        code: resetOtp,
        newPassword: 'BrandNewPassword!2',
      },
    });
    assert.equal(reset.status, 200);

    const revoked = await httpJson(baseUrl, '/api/auth/me', { cookie: activeCookie });
    assert.equal(revoked.status, 401);
    assert.ok(expectedExpiry > 0);

    // Logout destroys session and clears cookie
    h.advanceTime(61 * 1000);
    await httpJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'player1@example.com', password: 'BrandNewPassword!2' },
    });
    const vOut = await httpJson(baseUrl, '/api/auth/verify-login', {
      method: 'POST',
      body: { email: 'player1@example.com', code: h.sentEmails.at(-1).code },
    });
    const cookieToLogout = extractSidCookie(vOut.setCookie);
    const logoutRes = await httpJson(baseUrl, '/api/auth/logout', {
      method: 'POST',
      cookie: cookieToLogout,
    });
    assert.equal(logoutRes.status, 200);
    assert.equal((await httpJson(baseUrl, '/api/auth/me', { cookie: cookieToLogout })).status, 401);
  } finally {
    h.wss.close();
    await new Promise((resolve) => h.server.close(resolve));
  }
});

test('Leaderboards, tie-breaking, idempotent diamond rewards, and atomic card design purchases', async () => {
  const h = createHarness();
  await new Promise((resolve) => h.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${h.server.address().port}`;

  try {
    // Seed 3 verified users in India and USA
    const u1 = await h.UserModel.create({
      playerId: 'p-1',
      username: 'Alpha',
      usernameLower: 'alpha',
      email: 'a@example.com',
      passwordHash: 'x',
      emailVerified: true,
      avatar: '👑',
      countryCode: 'IN',
      diamondBalance: 0,
      unlockedCardDesigns: ['classic-red'],
      equippedCardDesign: 'classic-red',
      completedMatches: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      highestScore: null,
      matchHistory: [],
      sessionVersion: 1,
    });
    const u2 = await h.UserModel.create({
      playerId: 'p-2',
      username: 'Bravo',
      usernameLower: 'bravo',
      email: 'b@example.com',
      passwordHash: 'x',
      emailVerified: true,
      avatar: '🦁',
      countryCode: 'US',
      diamondBalance: 0,
      unlockedCardDesigns: ['classic-red'],
      equippedCardDesign: 'classic-red',
      completedMatches: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      highestScore: null,
      matchHistory: [],
      sessionVersion: 1,
    });
    await h.UserModel.create({
      playerId: 'p-3',
      username: 'Charlie',
      usernameLower: 'charlie',
      email: 'c@example.com',
      passwordHash: 'x',
      emailVerified: true,
      avatar: '🦊',
      countryCode: 'IN',
      diamondBalance: 0,
      unlockedCardDesigns: ['classic-red'],
      equippedCardDesign: 'classic-red',
      completedMatches: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      highestScore: null,
      matchHistory: [],
      sessionVersion: 1,
    });

    // Incomplete match must be rejected by server validation
    const badMatch = await h.services.gameRewardsService.recordCompletedMatch({
      matchId: 'bad-1',
      phase: GAME_PHASES.PLAYING,
      roundHistory: [],
    });
    assert.equal(badMatch.ok, false);

    // Record Match 1: Alpha wins with 25.2, Bravo 2nd with 20, Charlie 3rd with 18
    const match1 = makeFakeCompletedRoom({
      matchId: 'match-001',
      seats: [
        { seatIndex: 0, playerId: 'p-1', name: 'Alpha', roundScores: [5, 5, 5, 5, 5.2] },
        { seatIndex: 1, playerId: 'p-2', name: 'Bravo', roundScores: [4, 4, 4, 4, 4] },
        { seatIndex: 2, playerId: 'p-3', name: 'Charlie', roundScores: [3, 4, 4, 4, 3] },
        { seatIndex: 3, playerId: null, name: 'Bot', isBot: true, roundScores: [1, 1, 1, 1, 1] },
      ],
    });
    const r1 = await h.services.gameRewardsService.recordCompletedMatch(match1);
    assert.equal(r1.ok, true);
    assert.equal(r1.alreadyProcessed, false);

    // Replaying the exact same match MUST NOT duplicate stats or diamonds!
    const r1Dup = await h.services.gameRewardsService.recordCompletedMatch(match1);
    assert.equal(r1Dup.ok, true);
    assert.equal(r1Dup.alreadyProcessed, true);

    const alphaAfter1 = await h.UserModel.findOne({ playerId: 'p-1' }).exec();
    assert.equal(alphaAfter1.completedMatches, 1);
    assert.equal(alphaAfter1.wins, 1);
    assert.equal(alphaAfter1.diamondBalance, 120);

    // Record Match 2: Bravo wins with 25.2 (same highestScore as Alpha -> tie-break test!), Charlie 2nd
    const match2 = makeFakeCompletedRoom({
      matchId: 'match-002',
      seats: [
        { seatIndex: 0, playerId: 'p-2', name: 'Bravo', roundScores: [5, 5, 5, 5, 5.2] },
        { seatIndex: 1, playerId: 'p-1', name: 'Alpha', roundScores: [4, 4, 4, 4, 4] },
        { seatIndex: 2, playerId: 'p-3', name: 'Charlie', roundScores: [2, 2, 2, 2, 2] },
        { seatIndex: 3, playerId: null, name: 'Bot', isBot: true, roundScores: [1, 1, 1, 1, 1] },
      ],
    });
    await h.services.gameRewardsService.recordCompletedMatch(match2);

    // Record Match 3: Alpha wins again -> Alpha now has 2 wins, 3 matches (66.67% WR)
    const match3 = makeFakeCompletedRoom({
      matchId: 'match-003',
      seats: [
        { seatIndex: 0, playerId: 'p-1', name: 'Alpha', roundScores: [6, 5, 4, 4, 4] },
        { seatIndex: 1, playerId: 'p-3', name: 'Charlie', roundScores: [3, 3, 3, 3, 3] },
        { seatIndex: 2, playerId: null, name: 'BotA', isBot: true, roundScores: [1, 1, 1, 1, 1] },
        { seatIndex: 3, playerId: null, name: 'BotB', isBot: true, roundScores: [1, 1, 1, 1, 1] },
      ],
    });
    await h.services.gameRewardsService.recordCompletedMatch(match3);

    // Global leaderboard by highestScore: Alpha & Bravo tied at 25.2; Alpha breaks tie via more wins (2 > 1)
    const lbScore = await httpJson(baseUrl, '/api/leaderboard?scope=global&sortBy=highestScore');
    assert.equal(lbScore.status, 200);
    assert.equal(lbScore.data.entries[0].username, 'Alpha');
    assert.equal(lbScore.data.entries[0].badge.tier, 'gold');
    assert.equal(lbScore.data.entries[1].username, 'Bravo');
    assert.equal(lbScore.data.entries[1].badge.tier, 'silver');
    assert.equal(lbScore.data.entries[2].username, 'Charlie');
    assert.equal(lbScore.data.entries[2].badge.tier, 'bronze');

    // Country filter IN excludes Bravo (US)
    const lbIN = await httpJson(baseUrl, '/api/leaderboard?scope=country&countryCode=IN&sortBy=wins');
    assert.equal(lbIN.data.entries.length, 2);
    assert.deepEqual(
      lbIN.data.entries.map((e) => e.username),
      ['Alpha', 'Charlie']
    );

    // Win rate leaderboard respects configurable minMatchesForWinRate=2
    const lbWR = await httpJson(baseUrl, '/api/leaderboard?scope=global&sortBy=winRate');
    assert.equal(lbWR.data.minMatchesForWinRate, 2);
    assert.equal(lbWR.data.entries[0].username, 'Alpha');
    assert.equal(lbWR.data.entries[0].winRate, 66.67);

    // Diamond purchases: Royal Blue costs 100, Alpha has 240 diamonds (2 wins * 120)
    const buy1 = await h.services.gameRewardsService.purchaseCardDesign({
      playerId: 'p-1',
      designId: 'royal-blue',
      idempotencyKey: 'retry-key-1',
    });
    assert.equal(buy1.ok, true);
    assert.equal(buy1.alreadyOwned, false);
    assert.equal(buy1.diamondBalance, 140);

    // Repeated purchase request MUST NOT double-charge!
    const buyDup = await h.services.gameRewardsService.purchaseCardDesign({
      playerId: 'p-1',
      designId: 'royal-blue',
      idempotencyKey: 'retry-key-2',
    });
    assert.equal(buyDup.ok, true);
    assert.equal(buyDup.alreadyOwned, true);
    assert.equal(buyDup.diamondBalance, 140);

    // Cannot purchase expensive card back without sufficient funds
    const tooExpensive = await h.services.gameRewardsService.purchaseCardDesign({
      playerId: 'p-1',
      designId: 'celestial-gold',
    });
    assert.equal(tooExpensive.ok, false);
    assert.equal(tooExpensive.code, 'INSUFFICIENT_FUNDS');

    // Cannot equip locked design
    const lockEquip = await h.services.gameRewardsService.equipCardDesign({
      playerId: 'p-1',
      designId: 'emerald-green',
    });
    assert.equal(lockEquip.ok, false);
    assert.equal(lockEquip.status, 403);

    // Free switching between owned designs works with 0 cost
    const equipBlue = await h.services.gameRewardsService.equipCardDesign({
      playerId: 'p-1',
      designId: 'royal-blue',
    });
    assert.equal(equipBlue.ok, true);
    assert.equal(equipBlue.equippedCardDesign, 'royal-blue');

    const equipClassic = await h.services.gameRewardsService.equipCardDesign({
      playerId: 'p-1',
      designId: 'classic-red',
    });
    assert.equal(equipClassic.ok, true);
    assert.equal(equipClassic.equippedCardDesign, 'classic-red');

    // Transaction history recorded 2 win rewards + 1 purchase (no duplicate entries)
    const txs = await h.services.gameRewardsService.getPlayerTransactions('p-1');
    assert.equal(txs.length, 3);
    assert.equal(txs.filter((t) => t.type === 'win_reward').length, 2);
    assert.equal(txs.filter((t) => t.type === 'purchase').length, 1);
    assert.ok(u1 && u2);
  } finally {
    h.wss.close();
    await new Promise((resolve) => h.server.close(resolve));
  }
});
