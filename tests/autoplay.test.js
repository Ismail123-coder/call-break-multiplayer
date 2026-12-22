import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from '../backend/roomManager.js';
import { GAME_PHASES, TOTAL_ROUNDS } from '../shared/constants.js';
import { evaluateLegalCards } from '../shared/rules.js';
import { chooseBotBid, chooseBotCard } from '../shared/bot.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setup4HumanRoom(manager) {
  const host = manager.createRoom({
    playerName: 'P0',
    countryCode: 'IN',
    equippedCardDesign: 'golden-luxury',
    allowRedeal: false,
  });
  const p1 = manager.joinRoom({ code: host.room.code, playerName: 'P1', countryCode: 'US' });
  const p2 = manager.joinRoom({ code: host.room.code, playerName: 'P2', countryCode: 'GB' });
  const p3 = manager.joinRoom({ code: host.room.code, playerName: 'P3', countryCode: 'NP' });
  manager.startGame(host.room, host.playerToken);
  return {
    room: host.room,
    tokens: [host.playerToken, p1.playerToken, p2.playerToken, p3.playerToken],
  };
}

test('60s timer starts only on decision due, does not count during trick animation, and cancels on valid move', async () => {
  const now = 1_700_000_000_000;
  let currentNow = now;
  const manager = new RoomManager(() => {}, {
    autoPlayTimeoutMs: 120,
    autoPlayMoveDelayMs: 25,
    trickResolveDelayMs: 200,
    nowFn: () => currentNow,
  });

  const { room, tokens } = setup4HumanRoom(manager);
  try {
    assert.equal(room.phase, GAME_PHASES.BIDDING);
    assert.equal(room.turnDeadline, now + 120);
    assert.equal(room.turnActingSeatIndex, room.currentTurn);

    // Waiting player's state knows timer belongs to active seat, not them.
    const activeSeat = room.currentTurn;
    const waitingSeat = (activeSeat + 1) % 4;
    const waitingView = manager.serializeForPlayer(room, tokens[waitingSeat]);
    assert.equal(waitingView.turnActingSeatIndex, activeSeat);
    assert.equal(waitingView.seats[waitingSeat].hand.length, 13);
    assert.equal(waitingView.seats[activeSeat].hand.length, 0); // Cards remain secret!

    // Valid move cancels timer and starts a fresh one for the next player.
    currentNow += 40;
    const bidRes = manager.placeBid(room, tokens[activeSeat], 3);
    assert.equal(bidRes.ok, true);
    assert.equal(room.seats[activeSeat].autoPlay, false);
    assert.equal(room.turnDeadline, currentNow + 120);

    // Complete bidding and play 4 cards to trigger trick animation pause.
    while (room.phase === GAME_PHASES.BIDDING) {
      manager.placeBid(room, tokens[room.currentTurn], 3);
    }
    for (let i = 0; i < 4; i++) {
      const seat = room.seats[room.currentTurn];
      const { legalIds } = evaluateLegalCards(seat.hand, room.currentTrick);
      const cardId = [...legalIds][0];
      assert.equal(manager.playCard(room, seat.playerToken, cardId).ok, true);
    }

    // During trick animation, inactivity timer MUST be paused (null deadline).
    assert.equal(room.trickResolutionPending, true);
    assert.equal(room.turnDeadline, null);
    assert.equal(room.turnTimer, null);

    // Wait past 120ms while animation is still running -> NO player may enter auto-play.
    await sleep(140);
    assert.equal(room.seats.every((s) => s.autoPlay === false), true);
  } finally {
    manager.clearTimers(room);
  }
});

test('Timeout enables auto-play, moves immediately on subsequent turns, and persists across reconnect & next round', async () => {
  const manager = new RoomManager(() => {}, {
    autoPlayTimeoutMs: 70,
    autoPlayMoveDelayMs: 25,
    trickResolveDelayMs: 20,
  });

  const { room, tokens } = setup4HumanRoom(manager);
  try {
    const timedOutSeatIdx = room.currentTurn;
    const timedOutToken = tokens[timedOutSeatIdx];

    // Before 70ms boundary, auto-play must still be off.
    await sleep(30);
    assert.equal(room.seats[timedOutSeatIdx].autoPlay, false);

    // Past 70ms boundary, server enables auto-play and places legal bid.
    await sleep(80);
    assert.equal(room.seats[timedOutSeatIdx].autoPlay, true);
    assert.ok(Number.isInteger(room.seats[timedOutSeatIdx].bid));

    // Disconnect and reconnect -> auto-play MUST remain active!
    manager.markDisconnected(room.code, timedOutToken);
    assert.equal(room.seats[timedOutSeatIdx].connected, false);
    assert.equal(room.seats[timedOutSeatIdx].autoPlay, true);

    const recon = manager.joinRoom({
      code: room.code,
      playerToken: timedOutToken,
    });
    assert.equal(recon.reconnected, true);
    assert.equal(room.seats[timedOutSeatIdx].connected, true);
    assert.equal(room.seats[timedOutSeatIdx].autoPlay, true);

    // Finish remaining bids manually so playing begins.
    while (room.phase === GAME_PHASES.BIDDING) {
      const s = room.seats[room.currentTurn];
      manager.placeBid(room, s.playerToken, chooseBotBid(s.hand));
    }

    // Play tricks until it is timedOutSeatIdx's turn; verify it auto-plays quickly without waiting 70ms timeout.
    let guard = 0;
    while (room.currentTurn !== timedOutSeatIdx && guard < 10) {
      const s = room.seats[room.currentTurn];
      const card = chooseBotCard({
        hand: s.hand,
        currentTrick: room.currentTrick,
        playedCardIds: room.playedCardIds,
        bid: s.bid,
        tricksWon: s.tricksWon,
      });
      manager.playCard(room, s.playerToken, card.id);
      if (room.trickResolutionPending) {
        manager.clearTimers(room);
        manager.resolveCompletedTrick(room);
      }
      guard++;
    }

    const beforeHand = room.seats[timedOutSeatIdx].hand.length;
    await sleep(55); // autoPlayMoveDelayMs is 25ms (< 70ms inactivity timeout)
    const afterHand = room.seats[timedOutSeatIdx].hand.length;
    assert.equal(afterHand, beforeHand - 1);
    assert.equal(room.seats[timedOutSeatIdx].autoPlay, true);

    // Finish round 1 and advance to round 2 -> auto-play persists into round 2!
    manager.clearTimers(room);
    while (room.phase === GAME_PHASES.PLAYING) {
      const s = room.seats[room.currentTurn];
      const card = chooseBotCard({
        hand: s.hand,
        currentTrick: room.currentTrick,
        playedCardIds: room.playedCardIds,
        bid: s.bid,
        tricksWon: s.tricksWon,
      });
      manager.playCard(room, s.playerToken, card.id);
      if (room.trickResolutionPending) {
        manager.clearTimers(room);
        manager.resolveCompletedTrick(room);
      }
    }
    assert.equal(room.phase, GAME_PHASES.ROUND_END);
    assert.equal(room.seats[timedOutSeatIdx].autoPlay, true);

    manager.nextRound(room, tokens[0]);
    assert.equal(room.roundNumber, 2);
    assert.equal(room.seats[timedOutSeatIdx].autoPlay, true);
  } finally {
    manager.clearTimers(room);
  }
});

test('Tap-to-resume stops auto-play, cancels pending auto-action, restarts fresh timer, and prevents double action per turn', async () => {
  let currentNow = 5_000_000;
  const manager = new RoomManager(() => {}, {
    autoPlayTimeoutMs: 500,
    autoPlayMoveDelayMs: 60,
    nowFn: () => currentNow,
  });

  const { room, tokens } = setup4HumanRoom(manager);
  try {
    const activeIdx = room.currentTurn;
    const otherIdx = (activeIdx + 1) % 4;

    // Enable auto-play on active seat and schedule its pending move.
    room.seats[activeIdx].autoPlay = true;
    manager.scheduleTurnAction(room);
    const seqBeforeResume = room.turnSeq;

    // Player taps before the auto-action fires!
    currentNow += 15;
    const resumeRes = manager.resumeFromAutoPlay(room, tokens[activeIdx]);
    assert.equal(resumeRes.ok, true);
    assert.equal(resumeRes.resumed, true);
    assert.equal(resumeRes.pendingDecision, true);
    assert.equal(room.seats[activeIdx].autoPlay, false);
    assert.equal(room.turnDeadline, currentNow + 500);
    assert.ok(room.turnSeq > seqBeforeResume);

    // Even if a stale automated move fires concurrently for the old turnSeq, it is REJECTED.
    const staleActed = manager.performAutomatedMove(room, room.seats[activeIdx], seqBeforeResume);
    assert.equal(staleActed, false);
    assert.equal(room.seats[activeIdx].bid, null);

    // Wait past autoPlayMoveDelayMs -> no automatic bid should happen!
    await sleep(90);
    assert.equal(room.seats[activeIdx].bid, null);

    // Resuming when it is NOT your turn clears autoPlay without disturbing active seat's timer.
    room.seats[otherIdx].autoPlay = true;
    const deadlineBefore = room.turnDeadline;
    const otherResume = manager.resumeFromAutoPlay(room, tokens[otherIdx]);
    assert.equal(otherResume.resumed, true);
    assert.equal(otherResume.pendingDecision, false);
    assert.equal(room.seats[otherIdx].autoPlay, false);
    assert.equal(room.turnDeadline, deadlineBefore);

    // Attempting two actions on the exact same turnSeq accepts only one.
    const currentSeq = room.turnSeq;
    assert.equal(manager.placeBid(room, tokens[activeIdx], 4, { expectedTurnSeq: currentSeq }).ok, true);
    const dup = manager.placeBid(room, tokens[activeIdx], 5, { expectedTurnSeq: currentSeq });
    assert.ok(dup.error);
  } finally {
    manager.clearTimers(room);
  }
});

test('Match completion clears all timers, resets autoPlay, and invokes onMatchComplete once', () => {
  let completedCalls = 0;
  const manager = new RoomManager(() => {}, {
    autoPlayTimeoutMs: 60000,
    onMatchComplete: () => {
      completedCalls += 1;
    },
  });

  const { room, tokens } = setup4HumanRoom(manager);
  room.seats[0].autoPlay = true;
  room.seats[2].autoPlay = true;

  for (let round = 1; round <= TOTAL_ROUNDS; round++) {
    while (room.phase === GAME_PHASES.BIDDING) {
      const s = room.seats[room.currentTurn];
      manager.placeBid(room, s.playerToken, chooseBotBid(s.hand));
    }
    while (room.phase === GAME_PHASES.PLAYING) {
      const s = room.seats[room.currentTurn];
      const card = chooseBotCard({
        hand: s.hand,
        currentTrick: room.currentTrick,
        playedCardIds: room.playedCardIds,
        bid: s.bid,
        tricksWon: s.tricksWon,
      });
      manager.playCard(room, s.playerToken, card.id);
      if (room.trickResolutionPending) {
        manager.clearTimers(room);
        manager.resolveCompletedTrick(room);
      }
    }
    if (round < TOTAL_ROUNDS) {
      manager.nextRound(room, tokens[0]);
    }
  }

  assert.equal(room.phase, GAME_PHASES.GAME_OVER);
  assert.equal(room.seats.every((s) => s.autoPlay === false), true);
  assert.equal(room.turnTimer, null);
  assert.equal(room.botTimer, null);
  assert.equal(room.trickTimer, null);
  assert.equal(room.turnDeadline, null);
  assert.equal(completedCalls, 1);

  // Repeating finishMatch does not double-report.
  manager.finishMatch(room);
  assert.equal(completedCalls, 1);
});

test('Equipped card back design is shared cosmetically without ever revealing opponent hands', () => {
  const manager = new RoomManager(() => {});
  const { room, tokens } = setup4HumanRoom(manager);
  const p1View = manager.serializeForPlayer(room, tokens[1]);
  assert.equal(p1View.seats[0].equippedCardDesign, 'golden-luxury');
  assert.equal(p1View.seats[0].countryCode, 'IN');
  assert.equal(p1View.seats[0].hand.length, 0);
  assert.equal(p1View.seats[0].cardCount, 13);
  assert.equal(p1View.seats[1].hand.length, 13);
  manager.clearTimers(room);
});
