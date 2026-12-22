import express from 'express';
import { PLAYER_AVATARS } from '../../shared/constants.js';
import { isValidCountryCode } from '../../shared/countries.js';
import { User as DefaultUser } from '../models/User.js';
import {
  sanitizeUsername,
  serializeProfile,
} from '../services/validators.js';

export function createProfileRoutes({
  authGuards,
  gameRewardsService,
  ensureDbReady,
  UserModel = DefaultUser,
  onProfileUpdated = null,
}) {
  const router = express.Router();

  router.get('/', ensureDbReady, authGuards.requireAuth, async (req, res, next) => {
    try {
      const transactions = await gameRewardsService.getPlayerTransactions(req.user.playerId, 30);
      res.json({
        ok: true,
        profile: serializeProfile(req.user, { expiresAt: req.session?.expiresAt || null }),
        transactions,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/', ensureDbReady, authGuards.requireAuth, async (req, res, next) => {
    try {
      const { username, avatar, countryCode } = req.body || {};
      const user = req.user;

      if (username !== undefined) {
        const uCheck = sanitizeUsername(username);
        if (!uCheck.ok) {
          return res.status(400).json({ error: uCheck.error });
        }
        const usernameLower = uCheck.value.toLowerCase();
        if (usernameLower !== user.usernameLower) {
          const existing = await UserModel.findOne({ usernameLower }).exec();
          if (existing && existing.playerId !== user.playerId) {
            return res.status(409).json({ error: 'That username is already taken.' });
          }
          user.username = uCheck.value;
          user.usernameLower = usernameLower;
        } else {
          user.username = uCheck.value;
        }
      }

      if (avatar !== undefined) {
        if (!PLAYER_AVATARS.includes(avatar)) {
          return res.status(400).json({ error: 'Please select a valid avatar.' });
        }
        user.avatar = avatar;
      }

      if (countryCode !== undefined) {
        const upper = String(countryCode).trim().toUpperCase();
        if (!isValidCountryCode(upper)) {
          return res.status(400).json({ error: 'Please select a valid country.' });
        }
        user.countryCode = upper;
      }

      await user.save();

      if (typeof onProfileUpdated === 'function') {
        onProfileUpdated(user);
      }

      res.json({
        ok: true,
        message: 'Profile updated!',
        profile: serializeProfile(user, { expiresAt: req.session?.expiresAt || null }),
      });
    } catch (err) {
      if (err?.code === 11000) {
        return res.status(409).json({ error: 'That username is already taken.' });
      }
      next(err);
    }
  });

  router.get('/transactions', ensureDbReady, authGuards.requireAuth, async (req, res, next) => {
    try {
      const transactions = await gameRewardsService.getPlayerTransactions(
        req.user.playerId,
        req.query.limit || 50
      );
      res.json({ ok: true, transactions });
    } catch (err) {
      next(err);
    }
  });

  router.get('/history', ensureDbReady, authGuards.requireAuth, (req, res) => {
    res.json({
      ok: true,
      matchHistory: Array.isArray(req.user.matchHistory) ? req.user.matchHistory : [],
      statsLabel: (req.user.completedMatches || 0) === 0 ? 'No matches yet' : null,
    });
  });

  return router;
}
