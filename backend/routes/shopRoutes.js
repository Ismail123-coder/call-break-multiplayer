import express from 'express';
import {
  CARD_BACK_DESIGNS,
  DEFAULT_CARD_DESIGN,
  VIRTUAL_CURRENCY_NOTICE,
} from '../../shared/constants.js';

export function createShopRoutes({
  authGuards,
  gameRewardsService,
  ensureDbReady,
  onProfileUpdated = null,
}) {
  const router = express.Router();

  router.get('/designs', authGuards.optionalAuth, (req, res) => {
    const user = req.user;
    const unlocked = new Set(
      user?.unlockedCardDesigns?.length ? user.unlockedCardDesigns : [DEFAULT_CARD_DESIGN]
    );
    const equipped = user?.equippedCardDesign || DEFAULT_CARD_DESIGN;

    const designs = CARD_BACK_DESIGNS.map((design) => {
      const isOwned = user ? unlocked.has(design.id) : design.price === 0;
      const isEquipped = user ? equipped === design.id : design.id === DEFAULT_CARD_DESIGN;
      return {
        ...design,
        status: isEquipped ? 'equipped' : isOwned ? 'owned' : 'locked',
        owned: isOwned,
        equipped: isEquipped,
      };
    });

    res.json({
      ok: true,
      authenticated: Boolean(user),
      diamondBalance: user?.diamondBalance || 0,
      equippedCardDesign: equipped,
      notice: VIRTUAL_CURRENCY_NOTICE,
      designs,
    });
  });

  router.post('/purchase', ensureDbReady, authGuards.requireAuth, async (req, res, next) => {
    try {
      const { designId, idempotencyKey } = req.body || {};
      const result = await gameRewardsService.purchaseCardDesign({
        playerId: req.user.playerId,
        designId,
        idempotencyKey: idempotencyKey || req.get('Idempotency-Key') || null,
      });

      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }

      res.json({
        ...result,
        notice: VIRTUAL_CURRENCY_NOTICE,
        message: result.alreadyOwned
          ? 'You already own this card design.'
          : 'Card design unlocked permanently!',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/equip', ensureDbReady, authGuards.requireAuth, async (req, res, next) => {
    try {
      const { designId } = req.body || {};
      const result = await gameRewardsService.equipCardDesign({
        playerId: req.user.playerId,
        designId,
      });

      if (!result.ok) {
        return res.status(result.status || 400).json(result);
      }

      if (typeof onProfileUpdated === 'function') {
        req.user.equippedCardDesign = result.equippedCardDesign;
        onProfileUpdated(req.user);
      }

      res.json({
        ...result,
        message: 'Card back equipped!',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
