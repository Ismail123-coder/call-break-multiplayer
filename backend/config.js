import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AUTO_PLAY_TIMEOUT_SECONDS_DEFAULT,
  DIAMONDS_PER_WIN_DEFAULT,
  LEADERBOARD_MIN_MATCHES_DEFAULT,
  SESSION_EXPIRY_DAYS_DEFAULT,
} from '../shared/constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(__dirname, '.env') });
// Optional fallback if a root .env is also used locally
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

function toPositiveInt(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function loadConfig(overrides = {}) {
  const env = process.env;
  const nodeEnv = overrides.nodeEnv ?? env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';

  return {
    nodeEnv,
    isProduction,
    port: toPositiveInt(overrides.port ?? env.PORT, 3002),
    frontendUrl: (overrides.frontendUrl ?? env.FRONTEND_URL ?? '').trim(),
    mongoUrl: (overrides.mongoUrl ?? env.MONGO_URL ?? '').trim(),
    sessionSecret: overrides.sessionSecret ?? env.SESSION_SECRET ?? '',
    sessionExpiryDays: toPositiveInt(
      overrides.sessionExpiryDays ?? env.SESSION_EXPIRY_DAYS,
      SESSION_EXPIRY_DAYS_DEFAULT
    ),
    emailUser: (overrides.emailUser ?? env.EMAIL_USER ?? 'ismail93101@gmail.com').trim(),
    emailPass: overrides.emailPass ?? env.EMAIL_PASS ?? '',
    otpSecret: overrides.otpSecret ?? env.OTP_SECRET ?? '',
    otpExpiryMinutes: toPositiveInt(overrides.otpExpiryMinutes ?? env.OTP_EXPIRY_MINUTES, 5),
    otpMaxAttempts: toPositiveInt(overrides.otpMaxAttempts ?? env.OTP_MAX_ATTEMPTS, 5),
    otpResendSeconds: toPositiveInt(overrides.otpResendSeconds ?? env.OTP_RESEND_SECONDS, 60),
    autoPlayTimeoutSeconds: toPositiveInt(
      overrides.autoPlayTimeoutSeconds ?? env.AUTO_PLAY_TIMEOUT_SECONDS,
      AUTO_PLAY_TIMEOUT_SECONDS_DEFAULT
    ),
    diamondsPerWin: toPositiveInt(
      overrides.diamondsPerWin ?? env.DIAMONDS_PER_WIN,
      DIAMONDS_PER_WIN_DEFAULT
    ),
    leaderboardMinMatches: toPositiveInt(
      overrides.leaderboardMinMatches ?? env.LEADERBOARD_MIN_MATCHES,
      LEADERBOARD_MIN_MATCHES_DEFAULT
    ),
  };
}
