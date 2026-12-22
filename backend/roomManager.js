import crypto from 'node:crypto';
import {
  AUTO_PLAY_TIMEOUT_SECONDS_DEFAULT,
  BOT_PROFILES,
  DEFAULT_CARD_DESIGN,
  GAME_PHASES,
  PLAYER_COUNT,
  TOTAL_ROUNDS,
} from '../shared/constants.js';
import {
  calculateRoundScore,
  checkRedealEligibility,
  dealHands,
  getCurrentWinningPlay,
  isCardPlayLegal,
} from '../shared/rules.js';
import { chooseBotBid, chooseBotCard } from '../shared/bot.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function createToken() {
  return crypto.randomBytes(16).toString('hex');
}

function createEmptySeat(seatIndex) {
  return {
    seatIndex,
    occupied: false,
    playerToken: null,
    playerId: null,
    name: '',
    avatar: '🃏',
    countryCode: null,
    equippedCardDesign: DEFAULT_CARD_DESIGN,
    color: '#10b981',
    isBot: false,
    connected: false,
    autoPlay: false,
    hand: [],
    bid: null,
    tricksWon: 0,
    roundScores: [],
    totalScore: 0,
    redealEligible: { eligible: false, reason: null },
    redealDecision: null,
  };
}

export class RoomManager {
  constructor(broadcastFn, options = {}) {
    this.rooms = new Map();
    this.broadcastFn = broadcastFn;
    this.autoPlayTimeoutMs =
      options.autoPlayTimeoutMs ?? AUTO_PLAY_TIMEOUT_SECONDS_DEFAULT * 1000;
    this.autoPlayMoveDelayMs = options.autoPlayMoveDelayMs ?? 650;
    this.botBidDelayMs = options.botBidDelayMs ?? 650;
    this.botPlayDelayMs = options.botPlayDelayMs ?? 750;
    this.trickResolveDelayMs = options.trickResolveDelayMs ?? 1350;
    this.nowFn = options.nowFn || (() => Date.now());
    this.onMatchComplete = options.onMatchComplete || null;
  }

  getRoom(code) {
    if (!code) return null;
    return this.rooms.get(code.toUpperCase()) || null;
  }

  createRoom({
    playerName,
    avatar,
    countryCode = null,
    equippedCardDesign = DEFAULT_CARD_DESIGN,
    playerId = null,
    fillWithBots = false,
    allowRedeal = true,
  }) {
    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }

    const hostToken = createToken();
    const seats = Array.from({ length: PLAYER_COUNT }, (_, i) => createEmptySeat(i));
    seats[0] = {
      ...createEmptySeat(0),
      occupied: true,
      playerToken: hostToken,
      playerId: playerId || null,
      name: (playerName || 'Host').trim().slice(0, 18) || 'Host',
      avatar: avatar || '😎',
      countryCode: countryCode ? String(countryCode).toUpperCase().slice(0, 2) : null,
      equippedCardDesign: equippedCardDesign || DEFAULT_CARD_DESIGN,
      color: '#10b981',
      isBot: false,
      connected: true,
      autoPlay: false,
    };

    const room = {
      code,
      matchId: null,
      matchCompletedReported: false,
      hostToken,
      createdAt: this.nowFn(),
      settings: {
        totalRounds: TOTAL_ROUNDS,
        allowRedeal: Boolean(allowRedeal),
      },
      seats,
      phase: GAME_PHASES.LOBBY,
      roundNumber: 0,
      dealerIndex: 0,
      currentTurn: 0,
      bidsCount: 0,
      currentTrick: [],
      trickWinnerIndex: null,
      trickResolutionPending: false,
      lastTrick: null,
      trickNumber: 0,
      playedCardIds: new Set(),
      roundHistory: [],
      redealCount: 0,
      chatLog: [],
      botTimer: null,
      turnTimer: null,
      trickTimer: null,
      turnDeadline: null,
      turnActingSeatIndex: null,
      turnSeq: 0,
      turnActionTakenSeq: -1,
    };

    this.rooms.set(code, room);

    if (fillWithBots) {
      this.fillEmptySeatsWithBots(room);
      this.startGame(room, hostToken);
    }

    return { room, playerToken: hostToken, seatIndex: 0 };
  }

  joinRoom({
    code,
    playerName,
    avatar,
    countryCode = null,
    equippedCardDesign = DEFAULT_CARD_DESIGN,
    playerId = null,
    playerToken,
  }) {
    const room = this.getRoom(code);
    if (!room) {
      return { error: 'Room not found. Check the invite code and try again.' };
    }

    // Check reconnection first (by playerToken or authenticated playerId).
    if (playerToken) {
      const existing = room.seats.find(
        (s) => s.occupied && !s.isBot && s.playerToken === playerToken
      );
      if (existing) {
        existing.connected = true;
        if (playerId) existing.playerId = playerId;
        if (countryCode) existing.countryCode = String(countryCode).toUpperCase().slice(0, 2);
        if (equippedCardDesign) existing.equippedCardDesign = equippedCardDesign;
        if (playerName && room.phase === GAME_PHASES.LOBBY) {
          existing.name = playerName.trim().slice(0, 18) || existing.name;
        }
        if (avatar && room.phase === GAME_PHASES.LOBBY) {
          existing.avatar = avatar;
        }
        // Keep autoPlay active across disconnects/reconnects as required!
        return {
          room,
          playerToken: existing.playerToken,
          seatIndex: existing.seatIndex,
          reconnected: true,
        };
      }
    }

    if (playerId) {
      const existingByAccount = room.seats.find(
        (s) => s.occupied && !s.isBot && s.playerId === playerId
      );
      if (existingByAccount) {
        existingByAccount.connected = true;
        if (countryCode) existingByAccount.countryCode = String(countryCode).toUpperCase().slice(0, 2);
        if (equippedCardDesign) existingByAccount.equippedCardDesign = equippedCardDesign;
        return {
          room,
          playerToken: existingByAccount.playerToken,
          seatIndex: existingByAccount.seatIndex,
          reconnected: true,
        };
      }
    }

    // Look for an open seat
    let targetSeat = room.seats.find((s) => !s.occupied);

    // In lobby, allow an invited human friend to take over a bot seat if all seats are filled
    if (!targetSeat && room.phase === GAME_PHASES.LOBBY) {
      targetSeat = [...room.seats].reverse().find((s) => s.occupied && s.isBot);
    }

    if (!targetSeat) {
      return { error: 'This table is already full (4 players).' };
    }

    const newToken = createToken();
    const cleanName = (playerName || `Player ${targetSeat.seatIndex + 1}`).trim().slice(0, 18);

    room.seats[targetSeat.seatIndex] = {
      ...createEmptySeat(targetSeat.seatIndex),
      occupied: true,
      playerToken: newToken,
      playerId: playerId || null,
      name: cleanName || `Player ${targetSeat.seatIndex + 1}`,
      avatar: avatar || '🎴',
      countryCode: countryCode ? String(countryCode).toUpperCase().slice(0, 2) : null,
      equippedCardDesign: equippedCardDesign || DEFAULT_CARD_DESIGN,
      color: '#38bdf8',
      isBot: false,
      connected: true,
      autoPlay: false,
    };

    return { room, playerToken: newToken, seatIndex: targetSeat.seatIndex, reconnected: false };
  }

  updatePlayerProfileAcrossRooms(user) {
    if (!user?.playerId) return;
    for (const room of this.rooms.values()) {
      let changed = false;
      for (const seat of room.seats) {
        if (!seat.isBot && seat.playerId === user.playerId) {
          seat.name = user.username || seat.name;
          seat.avatar = user.avatar || seat.avatar;
          seat.countryCode = user.countryCode || seat.countryCode;
          seat.equippedCardDesign = user.equippedCardDesign || seat.equippedCardDesign;
          changed = true;
        }
      }
      if (changed) {
        this.broadcast(room);
      }
    }
  }

  markDisconnected(code, playerToken) {
    const room = this.getRoom(code);
    if (!room) return;
    const seat = room.seats.find((s) => s.playerToken === playerToken && !s.isBot);
    if (seat) {
      seat.connected = false;
      this.broadcast(room);
    }
  }

  addBot(room, requesterToken, seatIndex = null) {
    if (room.hostToken !== requesterToken) return { error: 'Only host can add bots.' };
    if (room.phase !== GAME_PHASES.LOBBY) return { error: 'Can only add bots in the lobby.' };

    const target =
      seatIndex !== null && room.seats[seatIndex] && !room.seats[seatIndex].occupied
        ? room.seats[seatIndex]
        : room.seats.find((s) => !s.occupied);

    if (!target) return { error: 'No empty seat available.' };

    const usedNames = new Set(room.seats.filter((s) => s.occupied).map((s) => s.name));
    const profile =
      BOT_PROFILES.find((p) => !usedNames.has(`${p.name} (Bot)`)) ||
      BOT_PROFILES[target.seatIndex % BOT_PROFILES.length];

    room.seats[target.seatIndex] = {
      ...createEmptySeat(target.seatIndex),
      occupied: true,
      playerToken: `bot-${target.seatIndex}-${createToken().slice(0, 6)}`,
      playerId: null,
      name: `${profile.name} (Bot)`,
      avatar: profile.avatar,
      countryCode: null,
      equippedCardDesign: 'royal-blue',
      color: profile.color,
      isBot: true,
      connected: true,
      autoPlay: false,
    };
    return { ok: true };
  }

  removeSeat(room, requesterToken, seatIndex) {
    if (room.hostToken !== requesterToken) return { error: 'Only host can modify seats.' };
    const seat = room.seats[seatIndex];
    if (!seat || !seat.occupied) return { error: 'Seat is already empty.' };
    if (seat.playerToken === room.hostToken) return { error: 'Host cannot remove themselves.' };

    if (room.phase === GAME_PHASES.LOBBY) {
      room.seats[seatIndex] = createEmptySeat(seatIndex);
      return { ok: true };
    }

    // Mid-game: replace disconnected/kicked human with an AI bot so the 4-player match continues!
    if (!seat.isBot) {
      const usedNames = new Set(room.seats.filter((s) => s.occupied).map((s) => s.name));
      const profile =
        BOT_PROFILES.find((p) => !usedNames.has(`${p.name} (Bot)`)) ||
        BOT_PROFILES[seatIndex % BOT_PROFILES.length];
      seat.isBot = true;
      seat.playerId = null;
      seat.connected = true;
      seat.autoPlay = false;
      seat.countryCode = null;
      seat.name = `${profile.name} (Bot)`;
      seat.avatar = profile.avatar;
      seat.color = profile.color;
      this.scheduleTurnAction(room);
      return { ok: true };
    }

    return { error: 'Cannot remove a bot during an active match.' };
  }

  fillEmptySeatsWithBots(room) {
    for (let i = 0; i < PLAYER_COUNT; i++) {
      if (!room.seats[i].occupied) {
        this.addBot(room, room.hostToken, i);
      }
    }
  }

  updateSettings(room, requesterToken, settings) {
    if (room.hostToken !== requesterToken) return { error: 'Only host can change settings.' };
    if (room.phase !== GAME_PHASES.LOBBY) return { error: 'Settings can only be changed in the lobby.' };
    if (typeof settings.allowRedeal === 'boolean') {
      room.settings.allowRedeal = settings.allowRedeal;
    }
    return { ok: true };
  }

  startGame(room, requesterToken) {
    if (room.hostToken !== requesterToken) return { error: 'Only the host can start the game.' };
    if (room.phase !== GAME_PHASES.LOBBY && room.phase !== GAME_PHASES.GAME_OVER) {
      return { error: 'Game is already in progress.' };
    }

    this.clearTimers(room);
    this.fillEmptySeatsWithBots(room);

    room.matchId = crypto.randomUUID();
    room.matchCompletedReported = false;
    room.roundNumber = 1;
    room.dealerIndex = Math.floor(Math.random() * PLAYER_COUNT);
    room.roundHistory = [];
    room.lastTrick = null;
    room.turnSeq = 0;
    room.turnActionTakenSeq = -1;

    for (const seat of room.seats) {
      seat.roundScores = [];
      seat.totalScore = 0;
      seat.bid = null;
      seat.tricksWon = 0;
      seat.hand = [];
      seat.autoPlay = false;
    }

    this.dealRound(room);
    return { ok: true };
  }

  nextRound(room, requesterToken) {
    if (room.phase !== GAME_PHASES.ROUND_END) {
      return { error: 'Round is not over yet.' };
    }
    const humanCount = room.seats.filter((s) => !s.isBot).length;
    if (humanCount > 1 && room.hostToken !== requesterToken) {
      return { error: 'Waiting for the host to start the next round.' };
    }

    if (room.roundNumber >= room.settings.totalRounds) {
      this.finishMatch(room);
      return { ok: true };
    }

    room.roundNumber += 1;
    room.dealerIndex = (room.dealerIndex + 1) % PLAYER_COUNT;
    this.dealRound(room);
    return { ok: true };
  }

  dealRound(room) {
    this.clearTimers(room);
    const hands = dealHands();

    room.currentTrick = [];
    room.trickWinnerIndex = null;
    room.trickResolutionPending = false;
    room.lastTrick = null;
    room.trickNumber = 0;
    room.playedCardIds = new Set();
    room.bidsCount = 0;

    for (let i = 0; i < PLAYER_COUNT; i++) {
      const seat = room.seats[i];
      seat.hand = hands[i];
      seat.bid = null;
      seat.tricksWon = 0;
      seat.redealEligible = room.settings.allowRedeal
        ? checkRedealEligibility(hands[i])
        : { eligible: false, reason: null };
      seat.redealDecision = null;
      // Preserve seat.autoPlay across rounds of the same match!
    }

    const humanEligible = room.seats.some((s) => !s.isBot && s.redealEligible.eligible);
    if (room.settings.allowRedeal && humanEligible && room.redealCount < 3) {
      room.phase = GAME_PHASES.REDEAL_CHECK;
      this.clearTurnTimer(room);
    } else {
      this.beginBidding(room);
    }
  }

  respondRedeal(room, playerToken, acceptRedeal) {
    if (room.phase !== GAME_PHASES.REDEAL_CHECK) {
      return { error: 'Not in redeal check phase.' };
    }
    const seat = room.seats.find((s) => s.playerToken === playerToken);
    if (!seat || !seat.redealEligible.eligible) {
      return { error: 'You are not eligible for a redeal.' };
    }

    if (acceptRedeal) {
      room.redealCount += 1;
      this.addSystemMessage(room, `${seat.name} called a redeal (${seat.redealEligible.reason}).`);
      this.dealRound(room);
      return { ok: true };
    }

    seat.redealDecision = 'keep';
    seat.redealEligible = { eligible: false, reason: null };

    const anyRemaining = room.seats.some((s) => !s.isBot && s.redealEligible.eligible);
    if (!anyRemaining) {
      this.beginBidding(room);
    }
    return { ok: true };
  }

  beginBidding(room) {
    room.redealCount = 0;
    room.phase = GAME_PHASES.BIDDING;
    room.currentTurn = (room.dealerIndex + 1) % PLAYER_COUNT;
    room.bidsCount = 0;
    this.scheduleTurnAction(room);
  }

  placeBid(room, playerToken, bidAmount, { expectedTurnSeq = null } = {}) {
    if (room.phase !== GAME_PHASES.BIDDING) {
      return { error: 'Not currently in bidding phase.' };
    }
    if (expectedTurnSeq !== null && room.turnSeq !== expectedTurnSeq) {
      return { error: 'Turn has already advanced.' };
    }
    if (room.turnActionTakenSeq === room.turnSeq && room.turnSeq > 0) {
      return { error: 'Action already accepted for this turn.' };
    }

    const seat = room.seats[room.currentTurn];
    if (!seat || seat.playerToken !== playerToken) {
      return { error: 'It is not your turn to bid.' };
    }

    const bid = Number(bidAmount);
    if (!Number.isInteger(bid) || bid < 1 || bid > 13) {
      return { error: 'Bid must be a whole number between 1 and 13.' };
    }

    // Lock this turn sequence & cancel countdown immediately upon accepting a valid action.
    room.turnActionTakenSeq = room.turnSeq;
    this.clearTurnTimer(room);

    seat.bid = bid;
    room.bidsCount += 1;

    if (room.bidsCount >= PLAYER_COUNT) {
      room.phase = GAME_PHASES.PLAYING;
      room.trickNumber = 1;
      room.currentTurn = (room.dealerIndex + 1) % PLAYER_COUNT;
    } else {
      room.currentTurn = (room.currentTurn + 1) % PLAYER_COUNT;
    }

    this.scheduleTurnAction(room);
    return { ok: true };
  }

  playCard(room, playerToken, cardId, { expectedTurnSeq = null } = {}) {
    if (room.phase !== GAME_PHASES.PLAYING || room.trickResolutionPending) {
      return { error: 'Cannot play a card right now.' };
    }
    if (expectedTurnSeq !== null && room.turnSeq !== expectedTurnSeq) {
      return { error: 'Turn has already advanced.' };
    }
    if (room.turnActionTakenSeq === room.turnSeq && room.turnSeq > 0) {
      return { error: 'Action already accepted for this turn.' };
    }

    const seat = room.seats[room.currentTurn];
    if (!seat || seat.playerToken !== playerToken) {
      return { error: 'It is not your turn.' };
    }

    const cardIndex = seat.hand.findIndex((c) => c.id === cardId);
    if (cardIndex === -1) {
      return { error: 'Card not found in your hand.' };
    }

    const check = isCardPlayLegal(seat.hand, room.currentTrick, cardId);
    if (!check.valid) {
      return { error: check.reason || 'Illegal card play.' };
    }

    // Lock this turn sequence & cancel countdown immediately upon accepting a valid action.
    room.turnActionTakenSeq = room.turnSeq;
    this.clearTurnTimer(room);

    const [playedCard] = seat.hand.splice(cardIndex, 1);
    room.currentTrick.push({ seatIndex: seat.seatIndex, card: playedCard });
    room.playedCardIds.add(playedCard.id);

    if (room.currentTrick.length < PLAYER_COUNT) {
      room.currentTurn = (room.currentTurn + 1) % PLAYER_COUNT;
      this.scheduleTurnAction(room);
      return { ok: true };
    }

    // Trick complete (4 cards played): waiting for trick animation must NOT count as inactivity.
    const winningPlay = getCurrentWinningPlay(room.currentTrick);
    room.trickWinnerIndex = winningPlay.seatIndex;
    room.seats[winningPlay.seatIndex].tricksWon += 1;
    room.trickResolutionPending = true;

    room.trickTimer = setTimeout(() => {
      this.resolveCompletedTrick(room);
    }, this.trickResolveDelayMs);

    return { ok: true };
  }

  resolveCompletedTrick(room) {
    room.trickTimer = null;
    if (room.phase !== GAME_PHASES.PLAYING) return;

    const winnerIndex = room.trickWinnerIndex;
    room.lastTrick = {
      trickNumber: room.trickNumber,
      winnerIndex,
      plays: [...room.currentTrick],
    };

    room.currentTrick = [];
    room.trickWinnerIndex = null;
    room.trickResolutionPending = false;

    if (room.trickNumber < 13) {
      room.trickNumber += 1;
      room.currentTurn = winnerIndex;
      this.scheduleTurnAction(room);
      this.broadcast(room);
      return;
    }

    // All 13 tricks finished -> score round
    const roundSummary = {
      roundNumber: room.roundNumber,
      seats: room.seats.map((seat) => {
        const roundScore = calculateRoundScore(seat.bid, seat.tricksWon);
        seat.roundScores.push(roundScore);
        seat.totalScore = Number((seat.totalScore + roundScore).toFixed(1));
        return {
          seatIndex: seat.seatIndex,
          name: seat.name,
          avatar: seat.avatar,
          countryCode: seat.countryCode,
          isBot: seat.isBot,
          bid: seat.bid,
          tricksWon: seat.tricksWon,
          roundScore,
          totalScore: seat.totalScore,
        };
      }),
    };

    room.roundHistory.push(roundSummary);

    if (room.roundNumber >= room.settings.totalRounds) {
      this.finishMatch(room);
    } else {
      this.clearTurnTimer(room);
      room.phase = GAME_PHASES.ROUND_END;
    }

    this.broadcast(room);
  }

  finishMatch(room) {
    room.phase = GAME_PHASES.GAME_OVER;
    this.clearTimers(room);
    for (const seat of room.seats) {
      seat.autoPlay = false;
    }

    if (!room.matchCompletedReported && typeof this.onMatchComplete === 'function') {
      room.matchCompletedReported = true;
      Promise.resolve(this.onMatchComplete(room)).catch((err) => {
        console.error('[Match] Failed to persist match completion:', err?.message || 'Error');
      });
    }
  }

  /**
   * Stops automatic play for the player immediately, cancels any pending automated action,
   * and starts a fresh 60-second timer if a decision is still pending for their seat.
   */
  resumeFromAutoPlay(room, playerToken) {
    const seat = room.seats.find((s) => s.occupied && !s.isBot && s.playerToken === playerToken);
    if (!seat) {
      return { error: 'Player seat not found.' };
    }

    const wasAutoPlay = Boolean(seat.autoPlay);
    seat.autoPlay = false;

    const isPendingForSeat =
      !room.trickResolutionPending &&
      (room.phase === GAME_PHASES.BIDDING || room.phase === GAME_PHASES.PLAYING) &&
      room.currentTurn === seat.seatIndex;

    if (wasAutoPlay && isPendingForSeat) {
      // Cancel pending automated action and start a fresh 60-second decision timer.
      this.scheduleTurnAction(room);
    }

    return {
      ok: true,
      resumed: wasAutoPlay,
      pendingDecision: isPendingForSeat,
    };
  }

  /**
   * Executes the legal move for a bot or auto-play human seat using only
   * that seat's own hand and public match information.
   */
  performAutomatedMove(room, seat, expectedTurnSeq) {
    if (
      room.turnSeq !== expectedTurnSeq ||
      room.turnActionTakenSeq === expectedTurnSeq ||
      room.trickResolutionPending ||
      room.currentTurn !== seat.seatIndex
    ) {
      return false;
    }

    if (room.phase === GAME_PHASES.BIDDING) {
      const bid = chooseBotBid(seat.hand);
      const res = this.placeBid(room, seat.playerToken, bid, { expectedTurnSeq });
      return Boolean(res?.ok);
    }

    if (room.phase === GAME_PHASES.PLAYING) {
      const card = chooseBotCard({
        hand: seat.hand,
        currentTrick: room.currentTrick,
        playedCardIds: room.playedCardIds,
        bid: seat.bid,
        tricksWon: seat.tricksWon,
      });
      if (!card) return false;
      const res = this.playCard(room, seat.playerToken, card.id, { expectedTurnSeq });
      return Boolean(res?.ok);
    }

    return false;
  }

  scheduleTurnAction(room) {
    this.clearTurnTimer(room);

    if (room.trickResolutionPending) return;
    if (room.phase !== GAME_PHASES.BIDDING && room.phase !== GAME_PHASES.PLAYING) return;

    const activeSeat = room.seats[room.currentTurn];
    if (!activeSeat || !activeSeat.occupied) return;

    room.turnSeq += 1;
    const seq = room.turnSeq;
    room.turnActingSeatIndex = activeSeat.seatIndex;

    if (activeSeat.isBot || activeSeat.autoPlay) {
      const delay = activeSeat.isBot
        ? room.phase === GAME_PHASES.BIDDING
          ? this.botBidDelayMs
          : this.botPlayDelayMs
        : this.autoPlayMoveDelayMs;

      room.turnDeadline = null;
      room.botTimer = setTimeout(() => {
        room.botTimer = null;
        if (!activeSeat.isBot && !activeSeat.autoPlay) return;
        const acted = this.performAutomatedMove(room, activeSeat, seq);
        if (acted) {
          this.broadcast(room);
        }
      }, delay);
      return;
    }

    // Human player with auto-play OFF: start server-side 60-second inactivity countdown.
    room.turnDeadline = this.nowFn() + this.autoPlayTimeoutMs;
    room.turnTimer = setTimeout(() => {
      room.turnTimer = null;
      if (
        room.turnSeq !== seq ||
        room.turnActionTakenSeq === seq ||
        room.trickResolutionPending ||
        room.currentTurn !== activeSeat.seatIndex
      ) {
        return;
      }

      // 60 seconds elapsed with no move: enable auto-play for this seat and make the pending move.
      activeSeat.autoPlay = true;
      room.turnDeadline = null;
      this.addSystemMessage(room, `${activeSeat.name} timed out — Auto-play enabled.`);
      const acted = this.performAutomatedMove(room, activeSeat, seq);
      if (acted) {
        this.broadcast(room);
      } else {
        this.broadcast(room);
      }
    }, this.autoPlayTimeoutMs);
  }

  // Backward-compatible alias for any callers referencing scheduleBotIfNeeded.
  scheduleBotIfNeeded(room) {
    this.scheduleTurnAction(room);
  }

  addSystemMessage(room, text) {
    room.chatLog.push({
      id: createToken().slice(0, 8),
      type: 'system',
      text,
      timestamp: this.nowFn(),
    });
    if (room.chatLog.length > 30) room.chatLog.shift();
  }

  sendReaction(room, playerToken, { emoji, message }) {
    const seat = room.seats.find((s) => s.playerToken === playerToken);
    if (!seat) return { error: 'Player not in room.' };

    const entry = {
      id: createToken().slice(0, 8),
      type: emoji ? 'reaction' : 'chat',
      seatIndex: seat.seatIndex,
      senderName: seat.name,
      emoji: emoji || null,
      text: message ? String(message).slice(0, 60) : null,
      timestamp: this.nowFn(),
    };
    room.chatLog.push(entry);
    if (room.chatLog.length > 30) room.chatLog.shift();
    return { ok: true, entry };
  }

  clearTurnTimer(room) {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    room.turnDeadline = null;
    room.turnActingSeatIndex = null;
  }

  clearTimers(room) {
    this.clearTurnTimer(room);
    if (room.trickTimer) {
      clearTimeout(room.trickTimer);
      room.trickTimer = null;
    }
  }

  /**
   * Serializes room state specifically for `viewerToken` so other players' cards remain secret.
   * Card back designs are purely cosmetic and never reveal hidden cards.
   */
  serializeForPlayer(room, viewerToken) {
    const viewerSeat = room.seats.find((s) => s.playerToken === viewerToken);
    const viewerSeatIndex = viewerSeat ? viewerSeat.seatIndex : -1;

    return {
      code: room.code,
      matchId: room.matchId,
      isHost: viewerToken === room.hostToken,
      viewerSeatIndex,
      settings: room.settings,
      phase: room.phase,
      roundNumber: room.roundNumber,
      dealerIndex: room.dealerIndex,
      currentTurn: room.currentTurn,
      turnDeadline: room.turnDeadline,
      turnActingSeatIndex: room.turnActingSeatIndex,
      serverTime: this.nowFn(),
      autoPlayTimeoutSeconds: Math.round(this.autoPlayTimeoutMs / 1000),
      currentTrick: room.currentTrick,
      trickWinnerIndex: room.trickWinnerIndex,
      trickResolutionPending: room.trickResolutionPending,
      lastTrick: room.lastTrick,
      trickNumber: room.trickNumber,
      roundHistory: room.roundHistory,
      chatLog: room.chatLog.slice(-15),
      seats: room.seats.map((seat) => {
        const isViewer = seat.playerToken === viewerToken;
        return {
          seatIndex: seat.seatIndex,
          occupied: seat.occupied,
          name: seat.name,
          avatar: seat.avatar,
          countryCode: seat.countryCode,
          equippedCardDesign: seat.equippedCardDesign || DEFAULT_CARD_DESIGN,
          color: seat.color,
          isBot: seat.isBot,
          isAuthenticated: Boolean(seat.playerId),
          isHost: seat.playerToken === room.hostToken,
          connected: seat.connected,
          autoPlay: Boolean(seat.autoPlay),
          cardCount: seat.hand.length,
          hand: isViewer ? seat.hand : [],
          bid: seat.bid,
          tricksWon: seat.tricksWon,
          roundScores: seat.roundScores,
          totalScore: seat.totalScore,
          redealEligible: isViewer ? seat.redealEligible : { eligible: false, reason: null },
        };
      }),
    };
  }

  broadcast(room) {
    this.broadcastFn(room);
  }
}
