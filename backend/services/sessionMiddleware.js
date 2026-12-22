import session from 'express-session';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import { User as DefaultUser } from '../models/User.js';

export const SESSION_COOKIE_NAME = 'cb.sid';

export function getSessionDurationMs(config) {
  return (config.sessionExpiryDays || 15) * 24 * 60 * 60 * 1000;
}

export function createSessionMiddleware(config, { store } = {}) {
  const secret = config.sessionSecret || 'dev-ephemeral-session-secret-change-in-env';
  const durationMs = getSessionDurationMs(config);

  let sessionStore = store;
  if (!sessionStore && config.mongoUrl) {
    sessionStore = MongoStore.create({
      mongoUrl: config.mongoUrl,
      collectionName: 'sessions',
      // Exact fixed 15-day expiry: never touch/extend session TTL in MongoDB.
      ttl: Math.floor(durationMs / 1000),
      autoRemove: 'native',
      touchAfter: Math.floor(durationMs / 1000),
    });
  }

  const sameSite = config.isProduction && config.frontendUrl ? 'none' : 'lax';

  const middleware = session({
    name: SESSION_COOKIE_NAME,
    secret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    // Do NOT roll/extend the cookie or server session deadline on activity.
    rolling: false,
    cookie: {
      httpOnly: true,
      secure: Boolean(config.isProduction),
      sameSite,
      maxAge: durationMs,
    },
  });

  return { middleware, store: sessionStore, durationMs, sameSite };
}

/**
 * Regenerates the session ID after OTP verification and stamps an immutable
 * loginAt + expiresAt exactly SESSION_EXPIRY_DAYS from now.
 */
export function establishAuthenticatedSession(req, user, config, nowFn = () => Date.now()) {
  const durationMs = getSessionDurationMs(config);
  const now = nowFn();
  const expiresAt = now + durationMs;

  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.playerId = user.playerId;
      req.session.sessionVersion = user.sessionVersion || 1;
      req.session.loginAt = now;
      req.session.expiresAt = expiresAt;
      req.session.cookie.httpOnly = true;
      req.session.cookie.secure = Boolean(config.isProduction);
      req.session.cookie.expires = new Date(expiresAt);
      req.session.cookie.maxAge = durationMs;

      req.session.save((saveErr) => {
        if (saveErr) return reject(saveErr);
        resolve({ loginAt: now, expiresAt });
      });
    });
  });
}

export function clearSessionCookie(res, config) {
  const sameSite = config.isProduction && config.frontendUrl ? 'none' : 'lax';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: Boolean(config.isProduction),
    sameSite,
    path: '/',
  });
}

export function destroyRequestSession(req, res, config) {
  return new Promise((resolve) => {
    if (!req.session) {
      clearSessionCookie(res, config);
      return resolve();
    }
    req.session.destroy(() => {
      clearSessionCookie(res, config);
      resolve();
    });
  });
}

/**
 * Removes all persisted sessions for a given playerId from MongoDB (e.g., after password reset).
 */
export async function invalidateAllUserSessions(playerId, store = null) {
  if (store && typeof store.deleteByPlayerId === 'function') {
    await store.deleteByPlayerId(playerId);
    return;
  }

  // Delete from MongoDB `sessions` collection where serialized session JSON contains playerId.
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    const col = mongoose.connection.db.collection('sessions');
    const escaped = String(playerId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await col.deleteMany({
      $or: [
        { 'session.playerId': playerId },
        { session: { $regex: `"playerId":"${escaped}"` } },
      ],
    });
  }
}

export function createAuthGuards({
  config,
  UserModel = DefaultUser,
  nowFn = () => Date.now(),
}) {
  async function loadSessionUser(req, res) {
    if (!req.session || !req.session.playerId) {
      return { user: null, reason: 'unauthenticated' };
    }

    const now = nowFn();
    // Enforce exact non-rolling expiration deadline on every protected request.
    if (!req.session.expiresAt || now >= Number(req.session.expiresAt)) {
      await destroyRequestSession(req, res, config);
      return { user: null, reason: 'expired' };
    }

    const user = await UserModel.findOne({ playerId: req.session.playerId }).exec();
    if (!user || !user.emailVerified) {
      await destroyRequestSession(req, res, config);
      return { user: null, reason: 'invalid' };
    }

    if ((req.session.sessionVersion || 1) !== (user.sessionVersion || 1)) {
      await destroyRequestSession(req, res, config);
      return { user: null, reason: 'revoked' };
    }

    return { user, reason: null };
  }

  async function requireAuth(req, res, next) {
    try {
      const { user, reason } = await loadSessionUser(req, res);
      if (!user) {
        const message =
          reason === 'expired'
            ? 'Your 15-day session has expired. Please log in again.'
            : reason === 'revoked'
              ? 'Your session is no longer valid. Please log in again.'
              : 'Authentication required. Please sign in.';
        return res.status(401).json({ error: message, code: reason?.toUpperCase() || 'UNAUTHORIZED' });
      }
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  }

  async function optionalAuth(req, res, next) {
    try {
      const { user } = await loadSessionUser(req, res);
      req.user = user || null;
      next();
    } catch {
      req.user = null;
      next();
    }
  }

  return { requireAuth, optionalAuth, loadSessionUser };
}
