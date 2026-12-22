import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRoundScore,
  checkRedealEligibility,
  createDeck,
  dealHands,
  evaluateLegalCards,
  getCurrentWinningPlay,
} from '../shared/rules.js';
import { chooseBotBid, chooseBotCard } from '../shared/bot.js';
import { RoomManager } from '../backend/roomManager.js';
import { GAME_PHASES, TOTAL_ROUNDS } from '../shared/constants.js';

const card = (suit, rank, label = String(rank)) => ({
  id: `${suit}-${rank}`,
  suit,
  rank,
  label:
    rank === 14 ? 'A' : rank === 13 ? 'K' : rank === 12 ? 'Q' : rank === 11 ? 'J' : label,
});

test('createDeck and dealHands produce 52 unique cards across 4 hands of 13', () => {
  const deck = createDeck();
  assert.equal(deck.length, 52);

  const hands = dealHands();
  assert.equal(hands.length, 4);
  const seen = new Set();
  for (const hand of hands) {
    assert.equal(hand.length, 13);
    for (const c of hand) {
      assert.equal(seen.has(c.id), false);
      seen.add(c.id);
    }
  }
  assert.equal(seen.size, 52);
});

test('evaluateLegalCards enforces must-follow and must-beat rules', () => {
  const hand = [
    card('hearts', 4),
    card('hearts', 12),
    card('spades', 9),
    card('clubs', 14),
  ];

  // Current trick led 8 of hearts -> player has Q♥ and 4♥, MUST play Q♥
  const trick = [{ seatIndex: 0, card: card('hearts', 8) }];
  const { legalIds } = evaluateLegalCards(hand, trick);
  assert.deepEqual([...legalIds], ['hearts-12']);

  // If trick has K♥ then 2♠ (trump), player still has hearts -> any heart is legal
  const trumpedTrick = [
    { seatIndex: 0, card: card('hearts', 13) },
    { seatIndex: 1, card: card('spades', 2) },
  ];
  const res2 = evaluateLegalCards(hand, trumpedTrick);
  assert.deepEqual([...res2.legalIds].sort(), ['hearts-12', 'hearts-4']);
});

test('evaluateLegalCards enforces must-trump and must-overtrump when void in led suit', () => {
  const hand = [
    card('spades', 5),
    card('spades', 11),
    card('diamonds', 14),
  ];

  // Led clubs, no trump yet -> must play spades
  const trick1 = [{ seatIndex: 0, card: card('clubs', 10) }];
  const res1 = evaluateLegalCards(hand, trick1);
  assert.deepEqual([...res1.legalIds].sort(), ['spades-11', 'spades-5']);

  // Led clubs, 8♠ already played -> must overtrump with J♠
  const trick2 = [
    { seatIndex: 0, card: card('clubs', 10) },
    { seatIndex: 1, card: card('spades', 8) },
  ];
  const res2 = evaluateLegalCards(hand, trick2);
  assert.deepEqual([...res2.legalIds], ['spades-11']);

  // Led clubs, A♠ already played -> cannot beat A♠, any card allowed
  const trick3 = [
    { seatIndex: 0, card: card('clubs', 10) },
    { seatIndex: 1, card: card('spades', 14) },
  ];
  const res3 = evaluateLegalCards(hand, trick3);
  assert.equal(res3.legalIds.size, 3);
});

test('getCurrentWinningPlay resolves trumps and led suit properly', () => {
  const trick = [
    { seatIndex: 0, card: card('hearts', 14) },
    { seatIndex: 1, card: card('diamonds', 14) },
    { seatIndex: 2, card: card('spades', 2) },
    { seatIndex: 3, card: card('hearts', 13) },
  ];
  const winner = getCurrentWinningPlay(trick);
  assert.equal(winner.seatIndex, 2);
});

test('calculateRoundScore computes standard Call Break decimal scoring', () => {
  assert.equal(calculateRoundScore(3, 3), 3);
  assert.equal(calculateRoundScore(3, 5), 3.2);
  assert.equal(calculateRoundScore(4, 3), -4);
  assert.equal(calculateRoundScore(5, 8), 5.3);
});

test('checkRedealEligibility detects 0 spades and no honors', () => {
  const noSpades = [
    card('hearts', 14),
    card('hearts', 13),
    card('clubs', 2),
  ];
  assert.equal(checkRedealEligibility(noSpades).eligible, true);

  const noHonors = [
    card('spades', 10),
    card('hearts', 9),
    card('clubs', 8),
  ];
  assert.equal(checkRedealEligibility(noHonors).eligible, true);

  const normal = [card('spades', 11), card('hearts', 5)];
  assert.equal(checkRedealEligibility(normal).eligible, false);
});

test('RoomManager handles invite join, private hands, and full 5-round bot simulation', () => {
  const manager = new RoomManager(() => {});
  const { room, playerToken } = manager.createRoom({
    playerName: 'Alice',
    allowRedeal: false,
  });

  // Add 1 bot and 2 invited friends
  assert.equal(manager.addBot(room, playerToken).ok, true);
  const friend1 = manager.joinRoom({ code: room.code, playerName: 'Bob' });
  const friend2 = manager.joinRoom({ code: room.code, playerName: 'Charlie' });
  assert.equal(friend1.seatIndex, 2);
  assert.equal(friend2.seatIndex, 3);

  // Another friend joining in lobby can replace the bot seat automatically
  const friend3 = manager.joinRoom({ code: room.code, playerName: 'Dana' });
  assert.equal(friend3.seatIndex, 1);

  // Start 5-round game
  assert.equal(manager.startGame(room, playerToken).ok, true);
  assert.equal(room.phase, GAME_PHASES.BIDDING);
  assert.equal(room.roundNumber, 1);

  // Verify hand privacy in serialization
  const aliceView = manager.serializeForPlayer(room, playerToken);
  assert.equal(aliceView.seats[0].hand.length, 13);
  assert.equal(aliceView.seats[1].hand.length, 0);
  assert.equal(aliceView.seats[2].hand.length, 0);
  assert.equal(aliceView.seats[3].hand.length, 0);

  // Simulate all 5 rounds deterministically using bot logic
  for (let round = 1; round <= TOTAL_ROUNDS; round++) {
    assert.equal(room.roundNumber, round);
    assert.equal(room.phase, GAME_PHASES.BIDDING);

    for (let b = 0; b < 4; b++) {
      const seat = room.seats[room.currentTurn];
      const bid = chooseBotBid(seat.hand);
      assert.equal(manager.placeBid(room, seat.playerToken, bid).ok, true);
    }

    assert.equal(room.phase, GAME_PHASES.PLAYING);

    for (let trick = 1; trick <= 13; trick++) {
      for (let p = 0; p < 4; p++) {
        const seat = room.seats[room.currentTurn];
        const chosen = chooseBotCard({
          hand: seat.hand,
          currentTrick: room.currentTrick,
          playedCardIds: room.playedCardIds,
          bid: seat.bid,
          tricksWon: seat.tricksWon,
        });
        assert.equal(manager.playCard(room, seat.playerToken, chosen.id).ok, true);
      }
      // Clear timer and resolve immediately in unit test
      manager.clearTimers(room);
      manager.resolveCompletedTrick(room);
    }

    const totalTricksWon = room.seats.reduce((sum, s) => sum + s.tricksWon, 0);
    assert.equal(totalTricksWon, 13);

    if (round < TOTAL_ROUNDS) {
      assert.equal(room.phase, GAME_PHASES.ROUND_END);
      assert.equal(manager.nextRound(room, playerToken).ok, true);
    } else {
      assert.equal(room.phase, GAME_PHASES.GAME_OVER);
      assert.equal(room.roundHistory.length, 5);
    }
  }
});
