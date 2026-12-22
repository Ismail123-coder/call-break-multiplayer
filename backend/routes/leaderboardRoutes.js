import express from 'express';

export function createLeaderboardRoutes({
  leaderboardService,
  authGuards,
  ensureDbReady,
}) {
  const router = express.Router();

  router.get('/', ensureDbReady, authGuards.optionalAuth, async (req, res, next) => {
    try {
      const scope = req.query.scope === 'country' ? 'country' : 'global';
      const countryCode = req.query.countryCode || req.user?.countryCode || null;
      const sortBy = req.query.sortBy || 'highestScore';
      const limit = req.query.limit || 50;

      const data = await leaderboardService.getLeaderboard({
        scope,
        countryCode,
        sortBy,
        limit,
        currentPlayerId: req.user?.playerId || null,
      });

      res.json({ ok: true, ...data });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
