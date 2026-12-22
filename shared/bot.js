import { SUITS, TRUMP_SUIT } from './constants.js';
import { compareCards, evaluateLegalCards, getCurrentWinningPlay } from './rules.js';

/**
 * Computes an intelligent Call Break bid (1 to 13) for a bot's 13-card hand.
 */
export function chooseBotBid(hand) {
  let expectedTricks = 0;

  const bySuit = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: [],
  };

  for (const card of hand) {
    bySuit[card.suit].push(card);
  }

  const spades = bySuit.spades;
  const spadeCount = spades.length;

  // Evaluate Spade (trump) tricks
  const hasSpadeRank = (r) => spades.some((c) => c.rank === r);
  if (hasSpadeRank(14)) expectedTricks += 1.0; // A♠
  if (hasSpadeRank(13)) expectedTricks += spadeCount >= 2 ? 0.9 : 0.5; // K♠
  if (hasSpadeRank(12)) expectedTricks += spadeCount >= 3 ? 0.7 : 0.3; // Q♠
  if (hasSpadeRank(11)) expectedTricks += spadeCount >= 4 ? 0.45 : 0.15; // J♠
  if (spadeCount >= 4) {
    expectedTricks += (spadeCount - 3) * 0.55;
  }

  // Evaluate side suits
  for (const suit of SUITS) {
    if (suit === TRUMP_SUIT) continue;
    const cards = bySuit[suit];
    const len = cards.length;
    const hasRank = (r) => cards.some((c) => c.rank === r);

    if (len === 0 && spadeCount >= 2) {
      // Void side suit gives great ruffing power
      expectedTricks += 0.85;
      continue;
    }
    if (len === 1 && spadeCount >= 3 && !hasRank(14)) {
      expectedTricks += 0.55;
    }

    if (hasRank(14)) expectedTricks += len <= 5 ? 0.95 : 0.8; // Ace
    if (hasRank(13)) expectedTricks += len >= 2 && len <= 5 ? 0.65 : 0.35; // Protected King
    if (hasRank(12)) expectedTricks += len >= 3 && len <= 5 ? 0.3 : 0.1; // Queen with guards
  }

  // Slight conservative rounding so bots don't wildly overbid
  const rounded = Math.round(expectedTricks - 0.15);
  return Math.max(1, Math.min(8, rounded));
}

/**
 * Checks if `card` is currently the highest remaining card of its suit.
 */
function isBossCard(card, playedCardIds) {
  for (let r = 14; r > card.rank; r--) {
    if (!playedCardIds.has(`${card.suit}-${r}`)) {
      return false;
    }
  }
  return true;
}

/**
 * Chooses a smart legal card for a bot during trick play.
 */
export function chooseBotCard({
  hand,
  currentTrick,
  playedCardIds = new Set(),
  bid = 3,
  tricksWon = 0,
}) {
  const { legalIds } = evaluateLegalCards(hand, currentTrick);
  const legalCards = hand.filter((c) => legalIds.has(c.id));

  if (legalCards.length === 1) {
    return legalCards[0];
  }

  const stillNeedsTricks = tricksWon < bid;

  // Leading a trick
  if (!currentTrick || currentTrick.length === 0) {
    // 1. Lead any guaranteed boss side-suit card (Aces or promoted Kings)
    const sideBosses = legalCards.filter(
      (c) => c.suit !== TRUMP_SUIT && isBossCard(c, playedCardIds)
    );
    if (sideBosses.length > 0 && stillNeedsTricks) {
      return sideBosses[0];
    }

    // 2. If holding Ace of spades or dominant spades, consider drawing trump
    const spades = legalCards.filter((c) => c.suit === TRUMP_SUIT);
    const spadeBoss = spades.find((c) => isBossCard(c, playedCardIds));
    if (spadeBoss && spades.length >= 4 && stillNeedsTricks) {
      return spadeBoss;
    }

    // 3. Otherwise lead a low/mid card from our longest non-trump suit
    const nonTrumps = legalCards.filter((c) => c.suit !== TRUMP_SUIT);
    if (nonTrumps.length > 0) {
      const suitCounts = {};
      for (const c of nonTrumps) {
        suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
      }
      nonTrumps.sort((a, b) => {
        if (stillNeedsTricks && isBossCard(a, playedCardIds) !== isBossCard(b, playedCardIds)) {
          return isBossCard(a, playedCardIds) ? -1 : 1;
        }
        // Prefer lowest card from longest suit to probe/save honors
        if (suitCounts[b.suit] !== suitCounts[a.suit]) {
          return suitCounts[b.suit] - suitCounts[a.suit];
        }
        return a.rank - b.rank;
      });
      return nonTrumps[0];
    }

    // Only spades left -> lead highest if needing tricks, else lowest
    const sorted = [...legalCards].sort((a, b) =>
      stillNeedsTricks ? b.rank - a.rank : a.rank - b.rank
    );
    return sorted[0];
  }

  // Following in a trick
  const ledSuit = currentTrick[0].card.suit;
  const winningPlay = getCurrentWinningPlay(currentTrick);
  const winningCard = winningPlay.card;

  const winningOptions = legalCards.filter(
    (c) => compareCards(c, winningCard, ledSuit) > 0
  );
  const losingOptions = legalCards.filter(
    (c) => compareCards(c, winningCard, ledSuit) <= 0
  );

  // If we can win the trick
  if (winningOptions.length > 0) {
    // Sort winning options ascending (cheapest winner first)
    winningOptions.sort((a, b) => {
      if (a.suit !== b.suit) {
        // Prefer winning with led suit over spending a Spade
        return a.suit === TRUMP_SUIT ? 1 : -1;
      }
      return a.rank - b.rank;
    });

    const isLastToPlay = currentTrick.length === 3;
    if (isLastToPlay) {
      // Win as cheaply as possible
      return winningOptions[0];
    }

    // If not last to play and we need tricks, play a boss card if available in led suit, else cheapest winner
    if (stillNeedsTricks) {
      const bossWinner = winningOptions.find(
        (c) => c.suit === ledSuit && isBossCard(c, playedCardIds)
      );
      return bossWinner || winningOptions[0];
    }

    // Already met bid: still take cheap win if it doesn't waste high trump
    return winningOptions[0];
  }

  // Cannot win the trick -> dump the lowest value non-trump card first
  losingOptions.sort((a, b) => {
    if (a.suit !== b.suit) {
      if (a.suit === TRUMP_SUIT) return 1;
      if (b.suit === TRUMP_SUIT) return -1;
    }
    return a.rank - b.rank;
  });

  return losingOptions[0] || legalCards[0];
}
