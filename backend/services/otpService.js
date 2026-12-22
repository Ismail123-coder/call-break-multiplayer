import crypto from 'node:crypto';
import { OtpCode as DefaultOtpCode } from '../models/OtpCode.js';

export const OTP_PURPOSES = {
  SIGNUP_VERIFY: 'signup_verify',
  LOGIN_OTP: 'login_otp',
  PASSWORD_RESET: 'password_reset',
};

export function generateOtpCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

export function computeOtpHash(secret, userId, purpose, code) {
  if (!secret || String(secret).length < 8) {
    throw new Error('OTP_SECRET must be configured on the server.');
  }
  return crypto
    .createHmac('sha256', String(secret))
    .update(`${userId}:${purpose}:${code}`)
    .digest('hex');
}

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createOtpService({
  config,
  mailer,
  OtpCodeModel = DefaultOtpCode,
  nowFn = () => Date.now(),
}) {
  const expiryMs = (config.otpExpiryMinutes || 5) * 60 * 1000;
  const resendMs = (config.otpResendSeconds || 60) * 1000;
  const maxAttempts = config.otpMaxAttempts || 5;

  async function issueOtp({ userId, email, username, purpose }) {
    const now = nowFn();

    // Enforce resend cooldown per user + purpose.
    const latest = await OtpCodeModel.findOne({ userId, purpose }).sort({ createdAt: -1 }).exec();
    if (latest) {
      const elapsed = now - new Date(latest.createdAt).getTime();
      if (elapsed < resendMs) {
        const retryAfterSeconds = Math.ceil((resendMs - elapsed) / 1000);
        return {
          ok: false,
          status: 429,
          code: 'OTP_COOLDOWN',
          retryAfterSeconds,
          error: `Please wait ${retryAfterSeconds}s before requesting a new verification code.`,
        };
      }
    }

    // Generate 6-digit OTP and keyed hash tied to userId + purpose.
    const plainCode = generateOtpCode();
    const codeHash = computeOtpHash(config.otpSecret, userId, purpose, plainCode);

    // Send email BEFORE invalidating old codes? Actually invalidate old active codes after preparing,
    // or invalidate first so no race allows two active codes; if send fails, invalidate the new code too.
    await OtpCodeModel.updateMany(
      { userId, purpose, usedAt: null, invalidatedAt: null },
      { $set: { invalidatedAt: new Date(now) } }
    );

    const record = await OtpCodeModel.create({
      userId,
      purpose,
      codeHash,
      expiresAt: new Date(now + expiryMs),
      attempts: 0,
      maxAttempts,
      usedAt: null,
      invalidatedAt: null,
      createdAt: new Date(now),
    });

    try {
      await mailer.sendOtpEmail({
        to: email,
        code: plainCode,
        purpose,
        expiryMinutes: config.otpExpiryMinutes || 5,
        username: username || 'Player',
      });
    } catch {
      await OtpCodeModel.updateOne(
        { _id: record._id },
        { $set: { invalidatedAt: new Date(nowFn()) } }
      );
      return {
        ok: false,
        status: 502,
        code: 'EMAIL_SEND_FAILED',
        error: 'Unable to send verification email right now. Check SMTP configuration and try again.',
      };
    }

    return {
      ok: true,
      expiresInSeconds: Math.floor(expiryMs / 1000),
      resendAfterSeconds: Math.floor(resendMs / 1000),
    };
  }

  async function verifyOtp({ userId, purpose, code }) {
    const cleanCode = String(code || '').trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_OTP_FORMAT',
        error: 'Verification code must be exactly 6 digits.',
      };
    }

    const now = nowFn();
    const record = await OtpCodeModel.findOne({
      userId,
      purpose,
      usedAt: null,
      invalidatedAt: null,
    })
      .sort({ createdAt: -1 })
      .exec();

    if (!record) {
      return {
        ok: false,
        status: 400,
        code: 'OTP_NOT_FOUND',
        error: 'No active verification code found. Please request a new code.',
      };
    }

    if (now > new Date(record.expiresAt).getTime()) {
      record.invalidatedAt = new Date(now);
      await record.save();
      return {
        ok: false,
        status: 400,
        code: 'OTP_EXPIRED',
        error: 'This verification code has expired. Please request a new code.',
      };
    }

    if (record.attempts >= record.maxAttempts) {
      record.invalidatedAt = new Date(now);
      await record.save();
      return {
        ok: false,
        status: 429,
        code: 'OTP_MAX_ATTEMPTS',
        error: 'Too many failed attempts. This code is invalidated; please request a new code.',
      };
    }

    const expectedHash = computeOtpHash(config.otpSecret, userId, purpose, cleanCode);
    const matches = safeEqualHex(record.codeHash, expectedHash);

    if (!matches) {
      record.attempts += 1;
      const remaining = Math.max(0, record.maxAttempts - record.attempts);
      if (record.attempts >= record.maxAttempts) {
        record.invalidatedAt = new Date(now);
      }
      await record.save();

      if (remaining === 0) {
        return {
          ok: false,
          status: 429,
          code: 'OTP_MAX_ATTEMPTS',
          remainingAttempts: 0,
          error: 'Too many failed attempts. This code is invalidated; please request a new code.',
        };
      }

      return {
        ok: false,
        status: 400,
        code: 'OTP_MISMATCH',
        remainingAttempts: remaining,
        error: `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      };
    }

    // Consume code atomically so replays cannot succeed.
    record.usedAt = new Date(now);
    await record.save();

    // Also invalidate any other lingering active codes for same user & purpose.
    await OtpCodeModel.updateMany(
      { userId, purpose, usedAt: null, invalidatedAt: null },
      { $set: { invalidatedAt: new Date(now) } }
    );

    return { ok: true };
  }

  return {
    issueOtp,
    verifyOtp,
  };
}
