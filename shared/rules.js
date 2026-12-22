import {
  SUITS,
  RANKS,
  SUIT_ORDER,
  TRUMP_SUIT,
  PLAYER_COUNT,
  CARDS_PER_HAND,
} from './constants.js';

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${suit}-${rank.value}`,
        suit,
        rank: rank.value,
        label: rank.label,
      });
    }
  }
  return deck;
}

export function shuffleDeck(deck) {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sortHand(cards) {
  return [...cards].sort((a, b) => {
    if (SUIT_ORDER[a.suit] !== SUIT_ORDER[b.suit]) {
      return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    }
    return b.rank - a.rank;
  });
}

export function dealHands() {
  const deck = shuffleDeck(createDeck());
  const hands = [];
  for (let i = 0; i < PLAYER_COUNT; i++) {
    const slice = deck.slice(i * CARDS_PER_HAND, (i + 1) * CARDS_PER_HAND);
    hands.push(sortHand(slice));
  }
  return hands;
}

/**
 * Classic Call Break redeal check:
 * Eligible for redeal if hand has 0 Spades OR no court/Ace cards (highest card < Jack).
 */
export function checkRedealEligibility(hand) {
  const hasSpade = hand.some((c) => c.suit === TRUMP_SUIT);
  if (!hasSpade) {
    return { eligible: true, reason: 'No Spades (trump) in hand' };
  }
  const hasHonor = hand.some((c) => c.rank >= 11);
  if (!hasHonor) {
    return { eligible: true, reason: 'No face cards or Aces (J/Q/K/A) in hand' };
  }
  return { eligible: false, reason: null };
}

export function compareCards(a, b, ledSuit) {
  if (a.suit === TRUMP_SUIT && b.suit !== TRUMP_SUIT) return 1;
  if (b.suit === TRUMP_SUIT && a.suit !== TRUMP_SUIT) return -1;
  if (a.suit === b.suit) return a.rank - b.rank;
  if (a.suit === ledSuit && b.suit !== ledSuit) return 1;
  if (b.suit === ledSuit && a.suit !== ledSuit) return -1;
  return 0;
}

export function getCurrentWinningPlay(trick) {
  if (!trick || trick.length === 0) return null;
  const ledSuit = trick[0].card.suit;
  let winning = trick[0];
  for (let i = 1; i < trick.length; i++) {
    if (compareCards(trick[i].card, winning.card, ledSuit) > 0) {
      winning = trick[i];
    }
  }
  return winning;
}

/**
 * Returns legal cards and human-readable explanations for illegal cards
 * according to strict Call Break (Lakdi) rules.
 */
export function evaluateLegalCards(hand, currentTrick) {
  if (!currentTrick || currentTrick.length === 0) {
    return {
      legalIds: new Set(hand.map((c) => c.id)),
      illegalReasons: {},
    };
  }

  const ledSuit = currentTrick[0].card.suit;
  const winningPlay = getCurrentWinningPlay(currentTrick);
  const winningCard = winningPlay.card;
  const trumpAlreadyPlayed = winningCard.suit === TRUMP_SUIT;

  const sameSuitCards = hand.filter((c) => c.suit === ledSuit);
  const legalIds = new Set();
  const illegalReasons = {};

  if (sameSuitCards.length > 0) {
    const canBeatLed =
      (ledSuit === TRUMP_SUIT || !trumpAlreadyPlayed) &&
      sameSuitCards.some((c) => c.rank > winningCard.rank);

    if (canBeatLed) {
      for (const card of hand) {
        if (card.suit === ledSuit && card.rank > winningCard.rank) {
          legalIds.add(card.id);
        } else if (card.suit === ledSuit) {
          illegalReasons[card.id] = `Must play a higher ${ledSuit} than ${winningCard.label}`;
        } else {
          illegalReasons[card.id] = `Must follow led suit (${ledSuit})`;
        }
      }
    } else {
      for (const card of hand) {
        if (card.suit === ledSuit) {
          legalIds.add(card.id);
        } else {
          illegalReasons[card.id] = `Must follow led suit (${ledSuit})`;
        }
      }
    }
    return { legalIds, illegalReasons };
  }

  // Void in led suit
  const spades = hand.filter((c) => c.suit === TRUMP_SUIT);
  if (spades.length > 0) {
    if (trumpAlreadyPlayed) {
      const higherSpades = spades.filter((c) => c.rank > winningCard.rank);
      if (higherSpades.length > 0) {
        for (const card of hand) {
          if (card.suit === TRUMP_SUIT && card.rank > winningCard.rank) {
            legalIds.add(card.id);
          } else {
            illegalReasons[card.id] = `Must overtrump with a Spade higher than ${winningCard.label}♠`;
          }
        }
        return { legalIds, illegalReasons };
      }
      // Cannot beat current spade on table -> free to discard any card
      for (const card of hand) {
        legalIds.add(card.id);
      }
      return { legalIds, illegalReasons };
    }

    // No trump played yet & void in led suit -> must trump with a Spade
    for (const card of hand) {
      if (card.suit === TRUMP_SUIT) {
        legalIds.add(card.id);
      } else {
        illegalReasons[card.id] = 'Void in led suit — must play a Spade (trump)';
      }
    }
    return { legalIds, illegalReasons };
  }

  // Void in both led suit and Spades -> any card allowed
  for (const card of hand) {
    legalIds.add(card.id);
  }
  return { legalIds, illegalReasons };
}

export function isCardPlayLegal(hand, currentTrick, cardId) {
  const { legalIds, illegalReasons } = evaluateLegalCards(hand, currentTrick);
  return {
    valid: legalIds.has(cardId),
    reason: illegalReasons[cardId] || null,
  };
}

/**
 * Standard Call Break scoring:
 * - Failed bid (tricksWon < bid): -bid
 * - Met/exceeded bid (tricksWon >= bid): bid + 0.1 * (tricksWon - bid)
 */
export function calculateRoundScore(bid, tricksWon) {
  if (tricksWon < bid) {
    return -bid;
  }
  const overtricks = tricksWon - bid;
  return Number((bid + overtricks * 0.1).toFixed(1));
}

export function formatScore(score) {
  if (score === null || score === undefined) return '—';
  return Number.isInteger(score) ? `${score}` : score.toFixed(1);
}
