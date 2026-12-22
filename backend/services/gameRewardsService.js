import mongoose from 'mongoose';
import {
  CARD_BACK_MAP,
  DEFAULT_CARD_DESIGN,
  GAME_PHASES,
  PLAYER_COUNT,
} from '../../shared/constants.js';
import { User as DefaultUser } from '../models/User.js';
import { MatchRecord as DefaultMatchRecord } from '../models/MatchRecord.js';
import { Transaction as DefaultTransaction } from '../models/Transaction.js';
import { calculateWinRate } from './validators.js';

function isTransactionUnsupportedError(err) {
  const msg = String(err?.message || '');
  return (
    msg.includes('Transaction numbers are only allowed on a replica set') ||
    msg.includes('does not support transactions') ||
    err?.code === 20
  );
}

/**
 * Validates that a room actually finished all rounds cleanly before writing stats or rewards.
 */
export function validateCompletedMatch(room) {
  if (!room || !room.matchId) {
    return { valid: false, error: 'Missing match identifier.' };
  }
  if (room.phase !== GAME_PHASES.GAME_OVER) {
    return { valid: false, error: 'Match is not complete yet.' };
  }
  const expectedRounds = room.settings?.totalRounds || 5;
  if (!Array.isArray(room.roundHistory) || room.roundHistory.length !== expectedRounds) {
    return { valid: false, error: 'Match round history is incomplete.' };
  }
  if (!Array.isArray(room.seats) || room.seats.length !== PLAYER_COUNT) {
    return { valid: false, error: 'Invalid player seats.' };
  }

  // Recompute authoritative final totals from server roundHistory rather than trusting mutable fields.
  const seatTotals = new Array(PLAYER_COUNT).fill(0);
  for (const round of room.roundHistory) {
    if (!round || !Array.isArray(round.seats) || round.seats.length !== PLAYER_COUNT) {
      return { valid: false, error: 'Corrupt round summary.' };
    }
    const trickSum = round.seats.reduce((acc, s) => acc + (Number(s.tricksWon) || 0), 0);
    if (trickSum !== 13) {
      return { valid: false, error: 'Round tricks do not sum to 13.' };
    }
    for (const s of round.seats) {
      seatTotals[s.seatIndex] = Number((seatTotals[s.seatIndex] + Number(s.roundScore || 0)).toFixed(1));
    }
  }

  // Deterministic ranking: highest score first, then higher final round score, then lower seat index.
  const ranked = room.seats
    .map((seat) => ({
      seatIndex: seat.seatIndex,
      playerId: seat.playerId || null,
      username: seat.name || `Seat ${seat.seatIndex + 1}`,
      isBot: Boolean(seat.isBot),
      finalScore: seatTotals[seat.seatIndex],
    }))
    .sort((a, b) => {
      if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
      return a.seatIndex - b.seatIndex;
    });

  const topScore = ranked[0].finalScore;
  const players = ranked.map((p, idx) => ({
    ...p,
    rank: idx + 1,
    // Highest score wins; if multiple players tie for top score, all tied top scorers win?
    // Consistent rule: rank 1 (deterministic tie-break) wins OR exact score tie -> let's mark exact top score tie consistently?
    // Wait: ranking podium shows 1st place = ranked[0]. Marking rank === 1 (exact score tie-break rule) keeps leaderboard/podium/rewards 100% consistent.
    result: idx === 0 ? 'win' : 'loss',
    isTopScore: p.finalScore === topScore,
  }));

  return {
    valid: true,
    matchId: room.matchId,
    roomCode: room.code || null,
    totalRounds: expectedRounds,
    players,
  };
}

export function createGameRewardsService({
  config,
  UserModel = DefaultUser,
  MatchRecordModel = DefaultMatchRecord,
  TransactionModel = DefaultTransaction,
  useMongoTransactions = true,
  nowFn = () => Date.now(),
}) {
  const diamondsPerWin = config.diamondsPerWin || 50;

  async function runOptionalTransaction(workFn) {
    if (useMongoTransactions && mongoose.connection.readyState === 1) {
      const session = await mongoose.startSession();
      try {
        let result;
        await session.withTransaction(async () => {
          result = await workFn(session);
        });
        return result;
      } catch (err) {
        if (isTransactionUnsupportedError(err)) {
          return workFn(null);
        }
        throw err;
      } finally {
        await session.endSession();
      }
    }
    return workFn(null);
  }

  /**
   * Records a verified completed match once per matchId, updates every authenticated
   * player's stats & match history, and idempotently awards virtual diamonds to the winner.
   */
  async function recordCompletedMatch(room) {
    const validation = validateCompletedMatch(room);
    if (!validation.valid) {
      return { ok: false, error: validation.error };
    }

    const { matchId, roomCode, totalRounds, players } = validation;
    const now = new Date(nowFn());

    // Quick idempotency check.
    const existing = await MatchRecordModel.findOne({ matchId }).exec();
    if (existing) {
      return { ok: true, alreadyProcessed: true, matchId, players: existing.players };
    }

    try {
      const outcome = await runOptionalTransaction(async (session) => {
        const opts = session ? { session } : undefined;

        const doubleCheck = await MatchRecordModel.findOne({ matchId }, null, opts).exec();
        if (doubleCheck) {
          return { ok: true, alreadyProcessed: true, matchId, players: doubleCheck.players };
        }

        const enrichedPlayers = [];

        for (const p of players) {
          const rewardAmount =
            !p.isBot && p.playerId && p.result === 'win' ? diamondsPerWin : 0;

          enrichedPlayers.push({
            seatIndex: p.seatIndex,
            playerId: p.playerId,
            username: p.username,
            isBot: p.isBot,
            finalScore: p.finalScore,
            rank: p.rank,
            result: p.result,
            diamondsAwarded: rewardAmount,
          });

          if (p.isBot || !p.playerId) continue;

          const user = await UserModel.findOne({ playerId: p.playerId }, null, opts).exec();
          if (!user) continue;

          // Ensure a specific player's match history doesn't double-apply even on partial retry.
          const alreadyInHistory =
            Array.isArray(user.matchHistory) &&
            user.matchHistory.some((m) => m.matchId === matchId);
          if (alreadyInHistory) continue;

          const nextMatches = (user.completedMatches || 0) + 1;
          const nextWins = (user.wins || 0) + (p.result === 'win' ? 1 : 0);
          const nextLosses = (user.losses || 0) + (p.result === 'loss' ? 1 : 0);
          const nextWinRate = calculateWinRate(nextWins, nextMatches);
          const nextHighest =
            user.completedMatches === 0 || user.highestScore === null || user.highestScore === undefined
              ? p.finalScore
              : Math.max(user.highestScore, p.finalScore);

          let nextBalance = user.diamondBalance || 0;

          if (rewardAmount > 0) {
            const rewardKey = `win_reward:${matchId}:${p.playerId}`;
            const existingTx = await TransactionModel.findOne(
              { idempotencyKey: rewardKey },
              null,
              opts
            ).exec();
            if (!existingTx) {
              nextBalance += rewardAmount;
              await TransactionModel.create(
                [
                  {
                    playerId: p.playerId,
                    type: 'win_reward',
                    amount: rewardAmount,
                    balanceAfter: nextBalance,
                    description: `Victory reward — Match ${matchId.slice(0, 8)} (Score ${p.finalScore})`,
                    matchId,
                    idempotencyKey: rewardKey,
                    createdAt: now,
                  },
                ],
                opts
              );
            }
          }

          const historyEntry = {
            matchId,
            date: now,
            finalScore: p.finalScore,
            result: p.result,
            rank: p.rank,
            totalRounds,
            diamondsEarned: rewardAmount,
          };

          user.completedMatches = nextMatches;
          user.wins = nextWins;
          user.losses = nextLosses;
          user.winRate = nextWinRate;
          user.highestScore = nextHighest;
          user.diamondBalance = nextBalance;
          user.matchHistory = [historyEntry, ...(user.matchHistory || [])].slice(0, 50);

          await user.save(opts);
        }

        await MatchRecordModel.create(
          [
            {
              matchId,
              roomCode,
              totalRounds,
              players: enrichedPlayers,
              completedAt: now,
            },
          ],
          opts
        );

        return { ok: true, alreadyProcessed: false, matchId, players: enrichedPlayers };
      });

      return outcome;
    } catch (err) {
      if (err?.code === 11000) {
        return { ok: true, alreadyProcessed: true, matchId };
      }
      throw err;
    }
  }

  /**
   * Purchases a cosmetic card back in one atomic transaction with server-side price,
   * ownership, funds, and idempotency validation.
   */
  async function purchaseCardDesign({ playerId, designId, idempotencyKey = null }) {
    const design = CARD_BACK_MAP[designId];
    if (!design) {
      return { ok: false, status: 404, error: 'Card design not found.' };
    }

    const txKey = idempotencyKey
      ? `purchase:${playerId}:${designId}:${String(idempotencyKey).slice(0, 64)}`
      : `purchase:${playerId}:${designId}`;
    const now = new Date(nowFn());

    try {
      return await runOptionalTransaction(async (session) => {
        const opts = session ? { session } : undefined;

        const user = await UserModel.findOne({ playerId }, null, opts).exec();
        if (!user) {
          return { ok: false, status: 404, error: 'Player account not found.' };
        }

        const unlocked = Array.isArray(user.unlockedCardDesigns)
          ? user.unlockedCardDesigns
          : [DEFAULT_CARD_DESIGN];

        if (unlocked.includes(designId)) {
          // Permanent ownership: repeated purchase request never double-charges.
          return {
            ok: true,
            alreadyOwned: true,
            designId,
            diamondBalance: user.diamondBalance || 0,
            unlockedCardDesigns: unlocked,
            equippedCardDesign: user.equippedCardDesign || DEFAULT_CARD_DESIGN,
          };
        }

        const existingTx = await TransactionModel.findOne(
          { idempotencyKey: txKey },
          null,
          opts
        ).exec();
        if (existingTx) {
          return {
            ok: true,
            alreadyOwned: true,
            designId,
            diamondBalance: user.diamondBalance || 0,
            unlockedCardDesigns: unlocked,
            equippedCardDesign: user.equippedCardDesign || DEFAULT_CARD_DESIGN,
          };
        }

        const price = Number(design.price);
        if (price > 0 && (user.diamondBalance || 0) < price) {
          return {
            ok: false,
            status: 400,
            code: 'INSUFFICIENT_FUNDS',
            error: `Not enough diamonds. ${design.name} costs ${price} diamonds (you have ${user.diamondBalance || 0}).`,
          };
        }

        // Perform conditional atomic update so concurrent retries cannot double-spend.
        const updatedUser = await UserModel.findOneAndUpdate(
          {
            playerId,
            unlockedCardDesigns: { $ne: designId },
            diamondBalance: { $gte: price },
          },
          {
            $inc: { diamondBalance: -price },
            $addToSet: { unlockedCardDesigns: designId },
          },
          { new: true, ...(opts || {}) }
        ).exec();

        if (!updatedUser) {
          const fresh = await UserModel.findOne({ playerId }, null, opts).exec();
          if (fresh?.unlockedCardDesigns?.includes(designId)) {
            return {
              ok: true,
              alreadyOwned: true,
              designId,
              diamondBalance: fresh.diamondBalance || 0,
              unlockedCardDesigns: fresh.unlockedCardDesigns,
              equippedCardDesign: fresh.equippedCardDesign || DEFAULT_CARD_DESIGN,
            };
          }
          return {
            ok: false,
            status: 400,
            code: 'INSUFFICIENT_FUNDS',
            error: `Not enough diamonds to purchase ${design.name}.`,
          };
        }

        await TransactionModel.create(
          [
            {
              playerId,
              type: 'purchase',
              amount: -price,
              balanceAfter: updatedUser.diamondBalance,
              description: `Unlocked card back: ${design.name}`,
              designId,
              idempotencyKey: txKey,
              createdAt: now,
            },
          ],
          opts
        );

        return {
          ok: true,
          alreadyOwned: false,
          designId,
          pricePaid: price,
          diamondBalance: updatedUser.diamondBalance,
          unlockedCardDesigns: updatedUser.unlockedCardDesigns,
          equippedCardDesign: updatedUser.equippedCardDesign || DEFAULT_CARD_DESIGN,
        };
      });
    } catch (err) {
      if (err?.code === 11000) {
        const fresh = await UserModel.findOne({ playerId }).exec();
        return {
          ok: true,
          alreadyOwned: true,
          designId,
          diamondBalance: fresh?.diamondBalance || 0,
          unlockedCardDesigns: fresh?.unlockedCardDesigns || [DEFAULT_CARD_DESIGN],
          equippedCardDesign: fresh?.equippedCardDesign || DEFAULT_CARD_DESIGN,
        };
      }
      throw err;
    }
  }

  async function equipCardDesign({ playerId, designId }) {
    if (!CARD_BACK_MAP[designId]) {
      return { ok: false, status: 404, error: 'Card design not found.' };
    }

    const user = await UserModel.findOne({ playerId }).exec();
    if (!user) {
      return { ok: false, status: 404, error: 'Player account not found.' };
    }

    const unlocked = Array.isArray(user.unlockedCardDesigns)
      ? user.unlockedCardDesigns
      : [DEFAULT_CARD_DESIGN];

    if (!unlocked.includes(designId)) {
      return {
        ok: false,
        status: 403,
        error: 'You must unlock this card design before equipping it.',
      };
    }

    user.equippedCardDesign = designId;
    await user.save();

    return {
      ok: true,
      equippedCardDesign: designId,
      unlockedCardDesigns: unlocked,
    };
  }

  async function getPlayerTransactions(playerId, limit = 50) {
    const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 100);
    return TransactionModel.find({ playerId })
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .lean()
      .exec();
  }

  return {
    recordCompletedMatch,
    purchaseCardDesign,
    equipCardDesign,
    getPlayerTransactions,
  };
}
