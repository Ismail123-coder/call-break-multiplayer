import { DEFAULT_CARD_DESIGN, PLAYER_AVATARS } from '../../shared/constants.js';
import { getCountryName, isValidCountryCode } from '../../shared/countries.js';

export function calculateWinRate(wins, completedMatches) {
  if (!completedMatches || completedMatches <= 0) return 0;
  return Number(((wins / completedMatches) * 100).toFixed(2));
}

export function sanitizeUsername(raw) {
  const clean = String(raw || '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 18) {
    return { ok: false, error: 'Username must be between 2 and 18 characters.' };
  }
  if (!/^[a-zA-Z0-9 _.-]+$/.test(clean)) {
    return { ok: false, error: 'Username may only contain letters, numbers, spaces, _, -, and .' };
  }
  return { ok: true, value: clean };
}

export function sanitizeEmail(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || clean.length > 254) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  return { ok: true, value: clean };
}

export function validatePassword(raw) {
  const pw = String(raw || '');
  if (pw.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (pw.length > 128) {
    return { ok: false, error: 'Password is too long.' };
  }
  return { ok: true, value: pw };
}

export function sanitizeAvatar(avatar) {
  if (PLAYER_AVATARS.includes(avatar)) return avatar;
  return '😎';
}

export function sanitizeCountryCode(code) {
  const upper = String(code || '').trim().toUpperCase();
  if (isValidCountryCode(upper)) return upper;
  return 'IN';
}

export function serializePublicPlayer(user) {
  return {
    playerId: user.playerId,
    username: user.username,
    avatar: user.avatar || '😎',
    countryCode: user.countryCode || 'IN',
    countryName: getCountryName(user.countryCode || 'IN'),
    equippedCardDesign: user.equippedCardDesign || DEFAULT_CARD_DESIGN,
  };
}

export function serializeProfile(user, sessionInfo = null) {
  const completedMatches = user.completedMatches || 0;
  const wins = user.wins || 0;
  const losses = user.losses || 0;
  const winRate = completedMatches > 0 ? calculateWinRate(wins, completedMatches) : 0;

  return {
    playerId: user.playerId,
    username: user.username,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
    avatar: user.avatar || '😎',
    countryCode: user.countryCode || 'IN',
    countryName: getCountryName(user.countryCode || 'IN'),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    highestScore: completedMatches > 0 ? user.highestScore : null,
    completedMatches,
    wins,
    losses,
    winRate,
    statsLabel: completedMatches === 0 ? 'No matches yet' : null,
    diamondBalance: user.diamondBalance || 0,
    unlockedCardDesigns: Array.isArray(user.unlockedCardDesigns) && user.unlockedCardDesigns.length > 0
      ? user.unlockedCardDesigns
      : [DEFAULT_CARD_DESIGN],
    equippedCardDesign: user.equippedCardDesign || DEFAULT_CARD_DESIGN,
    matchHistory: Array.isArray(user.matchHistory) ? user.matchHistory : [],
    sessionExpiresAt: sessionInfo?.expiresAt || null,
  };
}
