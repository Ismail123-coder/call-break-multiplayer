import { User as DefaultUser } from '../models/User.js';
import { getCountryName, isValidCountryCode } from '../../shared/countries.js';
import { calculateWinRate } from './validators.js';

export const LEADERBOARD_SORT_FIELDS = {
  highestScore: 'highestScore',
  wins: 'wins',
  winRate: 'winRate',
};

/**
 * Consistent deterministic tie-breaking order across all ranking modes.
 */
export function buildSortSpec(sortBy) {
  switch (sortBy) {
    case 'wins':
      return {
        wins: -1,
        winRate: -1,
        highestScore: -1,
        completedMatches: -1,
        usernameLower: 1,
        playerId: 1,
      };
    case 'winRate':
      return {
        winRate: -1,
        wins: -1,
        highestScore: -1,
        completedMatches: -1,
        usernameLower: 1,
        playerId: 1,
      };
    case 'highestScore':
    default:
      return {
        highestScore: -1,
        wins: -1,
        winRate: -1,
        completedMatches: -1,
        usernameLower: 1,
        playerId: 1,
      };
  }
}

function comparePlayersBySort(a, b, sortBy) {
  const tieOrder =
    sortBy === 'wins'
      ? ['wins', 'winRate', 'highestScore', 'completedMatches']
      : sortBy === 'winRate'
        ? ['winRate', 'wins', 'highestScore', 'completedMatches']
        : ['highestScore', 'wins', 'winRate', 'completedMatches'];

  for (const field of tieOrder) {
    const va = a[field] ?? -Infinity;
    const vb = b[field] ?? -Infinity;
    if (vb !== va) return vb - va;
  }

  const ua = (a.usernameLower || a.username || '').toLowerCase();
  const ub = (b.usernameLower || b.username || '').toLowerCase();
  if (ua !== ub) return ua < ub ? -1 : 1;
  return a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0;
}

export function getRankBadge(rank) {
  if (rank === 1) return { tier: 'gold', label: 'Champion', emoji: '🥇' };
  if (rank === 2) return { tier: 'silver', label: 'Master', emoji: '🥈' };
  if (rank === 3) return { tier: 'bronze', label: 'Contender', emoji: '🥉' };
  return null;
}

export function createLeaderboardService({ config, UserModel = DefaultUser }) {
  async function getLeaderboard({
    scope = 'global',
    countryCode = null,
    sortBy = 'highestScore',
    limit = 50,
    currentPlayerId = null,
  } = {}) {
    const normalizedSort = LEADERBOARD_SORT_FIELDS[sortBy] || 'highestScore';
    const minMatchesForWinRate = config.leaderboardMinMatches || 3;
    const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 100);

    const query = {
      emailVerified: true,
      completedMatches: { $gte: normalizedSort === 'winRate' ? minMatchesForWinRate : 1 },
    };

    const isCountryScope = scope === 'country' && countryCode && isValidCountryCode(countryCode);
    const normalizedCountry = isCountryScope ? String(countryCode).toUpperCase() : null;
    if (normalizedCountry) {
      query.countryCode = normalizedCountry;
    }

    const sortSpec = buildSortSpec(normalizedSort);

    const docs = await UserModel.find(query)
      .sort(sortSpec)
      .select(
        'playerId username usernameLower avatar countryCode highestScore completedMatches wins losses winRate'
      )
      .lean()
      .exec();

    // Ensure deterministic order even with custom test doubles.
    const sorted = [...docs].sort((a, b) => comparePlayersBySort(a, b, normalizedSort));

    const toEntry = (doc, idx) => {
      const rank = idx + 1;
      const completed = doc.completedMatches || 0;
      const wins = doc.wins || 0;
      return {
        rank,
        badge: getRankBadge(rank),
        playerId: doc.playerId,
        username: doc.username,
        avatar: doc.avatar || '😎',
        countryCode: doc.countryCode || 'IN',
        countryName: getCountryName(doc.countryCode || 'IN'),
        highestScore: completed > 0 ? doc.highestScore : null,
        completedMatches: completed,
        wins,
        losses: doc.losses || 0,
        winRate: completed > 0 ? calculateWinRate(wins, completed) : 0,
        isCurrentPlayer: Boolean(currentPlayerId && doc.playerId === currentPlayerId),
      };
    };

    const entries = sorted.slice(0, safeLimit).map(toEntry);

    let currentPlayerRank = null;
    if (currentPlayerId) {
      const foundIdx = sorted.findIndex((d) => d.playerId === currentPlayerId);
      if (foundIdx !== -1) {
        currentPlayerRank = toEntry(sorted[foundIdx], foundIdx);
      }
    }

    return {
      scope: isCountryScope ? 'country' : 'global',
      countryCode: normalizedCountry,
      countryName: normalizedCountry ? getCountryName(normalizedCountry) : null,
      sortBy: normalizedSort,
      minMatchesForWinRate,
      totalRankedPlayers: sorted.length,
      entries,
      currentPlayerRank,
      updatedAt: new Date().toISOString(),
    };
  }

  return { getLeaderboard };
}
