import express from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  destroyRequestSession,
  establishAuthenticatedSession,
} from '../services/sessionMiddleware.js';
import { serializeProfile } from '../services/validators.js';

function createRateLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: message, code: 'RATE_LIMITED' },
  });
}

export function createAuthRoutes({
  config,
  authService,
  authGuards,
  ensureDbReady,
  nowFn = () => Date.now(),
  rateLimitOverrides = {},
}) {
  const router = express.Router();

  const otpSendLimiter = createRateLimiter({
    windowMs: rateLimitOverrides.sendWindowMs || 15 * 60 * 1000,
    max: rateLimitOverrides.sendMax || 15,
    message: 'Too many verification code requests. Please try again later.',
  });

  const otpVerifyLimiter = createRateLimiter({
    windowMs: rateLimitOverrides.verifyWindowMs || 15 * 60 * 1000,
    max: rateLimitOverrides.verifyMax || 25,
    message: 'Too many verification attempts. Please wait before trying again.',
  });

  const loginLimiter = createRateLimiter({
    windowMs: rateLimitOverrides.loginWindowMs || 15 * 60 * 1000,
    max: rateLimitOverrides.loginMax || 20,
    message: 'Too many login attempts. Please try again later.',
  });

  router.post('/signup', ensureDbReady, otpSendLimiter, async (req, res, next) => {
    try {
      const result = await authService.signup(req.body || {});
      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }
      res.status(201).json(result);
    } catch (err) {
      if (err?.code === 11000) {
        return res.status(409).json({ error: 'Username or email is already in use.' });
      }
      next(err);
    }
  });

  router.post('/verify-signup', ensureDbReady, otpVerifyLimiter, async (req, res, next) => {
    try {
      const result = await authService.verifySignup(req.body || {});
      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }

      const sessionInfo = await establishAuthenticatedSession(req, result.user, config, nowFn);
      res.json({
        ok: true,
        message: result.message,
        user: serializeProfile(result.user, sessionInfo),
        sessionExpiresAt: sessionInfo.expiresAt,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', ensureDbReady, loginLimiter, async (req, res, next) => {
    try {
      const result = await authService.loginStart(req.body || {});
      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/verify-login', ensureDbReady, otpVerifyLimiter, async (req, res, next) => {
    try {
      const result = await authService.verifyLogin(req.body || {});
      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }

      const sessionInfo = await establishAuthenticatedSession(req, result.user, config, nowFn);
      res.json({
        ok: true,
        message: result.message,
        user: serializeProfile(result.user, sessionInfo),
        sessionExpiresAt: sessionInfo.expiresAt,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/resend-otp', ensureDbReady, otpSendLimiter, async (req, res, next) => {
    try {
      const result = await authService.resendOtp(req.body || {});
      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/forgot-password', ensureDbReady, otpSendLimiter, async (req, res, next) => {
    try {
      const result = await authService.forgotPassword(req.body || {});
      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/reset-password', ensureDbReady, otpVerifyLimiter, async (req, res, next) => {
    try {
      const result = await authService.resetPassword(req.body || {});
      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }
      // Also clear current request session cookie if present.
      await destroyRequestSession(req, res, config);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res) => {
    await destroyRequestSession(req, res, config);
    res.json({ ok: true, message: 'Signed out successfully.' });
  });

  router.get('/me', ensureDbReady, authGuards.requireAuth, (req, res) => {
    res.json({
      ok: true,
      user: serializeProfile(req.user, { expiresAt: req.session?.expiresAt || null }),
    });
  });

  return router;
}
