import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { DEFAULT_CARD_DESIGN } from '../../shared/constants.js';
import { User as DefaultUser } from '../models/User.js';
import { OTP_PURPOSES } from './otpService.js';
import {
  sanitizeAvatar,
  sanitizeCountryCode,
  sanitizeEmail,
  sanitizeUsername,
  serializeProfile,
  validatePassword,
} from './validators.js';
import { invalidateAllUserSessions } from './sessionMiddleware.js';

const BCRYPT_ROUNDS = 10;

export function createAuthService({
  otpService,
  UserModel = DefaultUser,
  sessionStore = null,
  nowFn = () => Date.now(),
}) {
  async function signup({ username, email, password, avatar, countryCode }) {
    const uCheck = sanitizeUsername(username);
    if (!uCheck.ok) return { ok: false, status: 400, error: uCheck.error };

    const eCheck = sanitizeEmail(email);
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error };

    const pCheck = validatePassword(password);
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error };

    const cleanUsername = uCheck.value;
    const usernameLower = cleanUsername.toLowerCase();
    const cleanEmail = eCheck.value;
    const cleanAvatar = sanitizeAvatar(avatar);
    const cleanCountry = sanitizeCountryCode(countryCode);

    const existingByEmail = await UserModel.findOne({ email: cleanEmail }).exec();
    if (existingByEmail && existingByEmail.emailVerified) {
      return { ok: false, status: 409, error: 'An account with this email already exists.' };
    }

    const existingByUsername = await UserModel.findOne({ usernameLower }).exec();
    if (
      existingByUsername &&
      (!existingByEmail || existingByUsername.playerId !== existingByEmail.playerId)
    ) {
      return { ok: false, status: 409, error: 'That username is already taken.' };
    }

    const passwordHash = await bcrypt.hash(pCheck.value, BCRYPT_ROUNDS);
    const now = new Date(nowFn());

    let user;
    if (existingByEmail && !existingByEmail.emailVerified) {
      // Allow restarting signup for an unverified email without creating duplicate records.
      existingByEmail.username = cleanUsername;
      existingByEmail.usernameLower = usernameLower;
      existingByEmail.passwordHash = passwordHash;
      existingByEmail.avatar = cleanAvatar;
      existingByEmail.countryCode = cleanCountry;
      user = await existingByEmail.save();
    } else {
      user = await UserModel.create({
        playerId: crypto.randomUUID(),
        username: cleanUsername,
        usernameLower,
        email: cleanEmail,
        passwordHash,
        emailVerified: false,
        avatar: cleanAvatar,
        countryCode: cleanCountry,
        createdAt: now,
        lastLoginAt: null,
        sessionVersion: 1,
        highestScore: null,
        completedMatches: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
        diamondBalance: 0,
        unlockedCardDesigns: [DEFAULT_CARD_DESIGN],
        equippedCardDesign: DEFAULT_CARD_DESIGN,
        matchHistory: [],
      });
    }

    const otpResult = await otpService.issueOtp({
      userId: user.playerId,
      email: user.email,
      username: user.username,
      purpose: OTP_PURPOSES.SIGNUP_VERIFY,
    });

    if (!otpResult.ok) {
      return otpResult;
    }

    return {
      ok: true,
      email: user.email,
      message: 'Verification code sent to your email. Please verify to activate your account.',
      expiresInSeconds: otpResult.expiresInSeconds,
      resendAfterSeconds: otpResult.resendAfterSeconds,
    };
  }

  async function verifySignup({ email, code }) {
    const eCheck = sanitizeEmail(email);
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error };

    const user = await UserModel.findOne({ email: eCheck.value }).exec();
    if (!user) {
      return { ok: false, status: 404, error: 'Account not found.' };
    }

    if (user.emailVerified) {
      return {
        ok: true,
        alreadyVerified: true,
        user,
        message: 'Email is already verified. You can log in now.',
      };
    }

    const verifyResult = await otpService.verifyOtp({
      userId: user.playerId,
      purpose: OTP_PURPOSES.SIGNUP_VERIFY,
      code,
    });

    if (!verifyResult.ok) return verifyResult;

    user.emailVerified = true;
    user.lastLoginAt = new Date(nowFn());
    await user.save();

    return {
      ok: true,
      user,
      message: 'Email verified and account activated!',
    };
  }

  async function loginStart({ email, password }) {
    const eCheck = sanitizeEmail(email);
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error };

    if (!password || typeof password !== 'string') {
      return { ok: false, status: 400, error: 'Password is required.' };
    }

    const user = await UserModel.findOne({ email: eCheck.value }).exec();
    if (!user) {
      return { ok: false, status: 401, error: 'Invalid email or password.' };
    }

    const passwordMatch = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatch) {
      return { ok: false, status: 401, error: 'Invalid email or password.' };
    }

    if (!user.emailVerified) {
      return {
        ok: false,
        status: 403,
        code: 'EMAIL_NOT_VERIFIED',
        error: 'Please verify your email address before logging in.',
      };
    }

    const otpResult = await otpService.issueOtp({
      userId: user.playerId,
      email: user.email,
      username: user.username,
      purpose: OTP_PURPOSES.LOGIN_OTP,
    });

    if (!otpResult.ok) return otpResult;

    return {
      ok: true,
      email: user.email,
      message: 'A 6-digit login code has been sent to your registered email.',
      expiresInSeconds: otpResult.expiresInSeconds,
      resendAfterSeconds: otpResult.resendAfterSeconds,
    };
  }

  async function verifyLogin({ email, code }) {
    const eCheck = sanitizeEmail(email);
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error };

    const user = await UserModel.findOne({ email: eCheck.value }).exec();
    if (!user || !user.emailVerified) {
      return { ok: false, status: 401, error: 'Invalid verification request.' };
    }

    const verifyResult = await otpService.verifyOtp({
      userId: user.playerId,
      purpose: OTP_PURPOSES.LOGIN_OTP,
      code,
    });

    if (!verifyResult.ok) return verifyResult;

    user.lastLoginAt = new Date(nowFn());
    await user.save();

    return {
      ok: true,
      user,
      message: 'Signed in successfully.',
    };
  }

  async function resendOtp({ email, purpose }) {
    const eCheck = sanitizeEmail(email);
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error };

    const allowedPurposes = [
      OTP_PURPOSES.SIGNUP_VERIFY,
      OTP_PURPOSES.LOGIN_OTP,
      OTP_PURPOSES.PASSWORD_RESET,
    ];
    if (!allowedPurposes.includes(purpose)) {
      return { ok: false, status: 400, error: 'Invalid OTP purpose.' };
    }

    const user = await UserModel.findOne({ email: eCheck.value }).exec();
    if (!user) {
      // Avoid leaking account existence for password reset requests.
      if (purpose === OTP_PURPOSES.PASSWORD_RESET) {
        return {
          ok: true,
          message: 'If that email is registered, a password reset code has been sent.',
          resendAfterSeconds: 60,
        };
      }
      return { ok: false, status: 404, error: 'Account not found.' };
    }

    if (purpose === OTP_PURPOSES.SIGNUP_VERIFY && user.emailVerified) {
      return { ok: false, status: 400, error: 'This account is already verified.' };
    }

    if (purpose === OTP_PURPOSES.LOGIN_OTP && !user.emailVerified) {
      return { ok: false, status: 403, error: 'Please verify your email address first.' };
    }

    const otpResult = await otpService.issueOtp({
      userId: user.playerId,
      email: user.email,
      username: user.username,
      purpose,
    });

    if (!otpResult.ok) return otpResult;

    return {
      ok: true,
      message: 'A fresh verification code has been sent to your email.',
      expiresInSeconds: otpResult.expiresInSeconds,
      resendAfterSeconds: otpResult.resendAfterSeconds,
    };
  }

  async function forgotPassword({ email }) {
    const eCheck = sanitizeEmail(email);
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error };

    const user = await UserModel.findOne({ email: eCheck.value }).exec();
    if (!user) {
      return {
        ok: true,
        message: 'If that email is registered, a password reset code has been sent.',
      };
    }

    const otpResult = await otpService.issueOtp({
      userId: user.playerId,
      email: user.email,
      username: user.username,
      purpose: OTP_PURPOSES.PASSWORD_RESET,
    });

    if (!otpResult.ok) return otpResult;

    return {
      ok: true,
      message: 'If that email is registered, a password reset code has been sent.',
      expiresInSeconds: otpResult.expiresInSeconds,
      resendAfterSeconds: otpResult.resendAfterSeconds,
    };
  }

  async function resetPassword({ email, code, newPassword }) {
    const eCheck = sanitizeEmail(email);
    if (!eCheck.ok) return { ok: false, status: 400, error: eCheck.error };

    const pCheck = validatePassword(newPassword);
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error };

    const user = await UserModel.findOne({ email: eCheck.value }).exec();
    if (!user) {
      return { ok: false, status: 400, error: 'Invalid email or verification code.' };
    }

    const verifyResult = await otpService.verifyOtp({
      userId: user.playerId,
      purpose: OTP_PURPOSES.PASSWORD_RESET,
      code,
    });

    if (!verifyResult.ok) return verifyResult;

    user.passwordHash = await bcrypt.hash(pCheck.value, BCRYPT_ROUNDS);
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    await user.save();

    // Invalidate all existing sessions across all devices in MongoDB.
    await invalidateAllUserSessions(user.playerId, sessionStore);

    return {
      ok: true,
      message: 'Password reset successful. All previous sessions have been signed out. Please log in with your new password.',
    };
  }

  return {
    signup,
    verifySignup,
    loginStart,
    verifyLogin,
    resendOtp,
    forgotPassword,
    resetPassword,
    serializeProfile,
  };
}
