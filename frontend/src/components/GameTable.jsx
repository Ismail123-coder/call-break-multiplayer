import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Check,
  Clock,
  Copy,
  History,
  LogOut,
  MessageCircle,
  PlayCircle,
  RefreshCw,
  Spade,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AUTO_PLAY_MESSAGE,
  GAME_PHASES,
  QUICK_MESSAGES,
  QUICK_REACTIONS,
  TOTAL_ROUNDS,
} from '../../../shared/constants.js';
import { evaluateLegalCards } from '../../../shared/rules.js';
import { PlayingCard } from './PlayingCard.jsx';
import { PlayerSeat } from './PlayerSeat.jsx';
import { ScoreboardModal } from './ScoreboardModal.jsx';
import { LastTrickModal } from './LastTrickModal.jsx';
import { soundFX } from '../utils/sound.js';

const POSITIONS = ['bottom', 'left', 'top', 'right'];

export function GameTable({
  roomState,
  serverClockOffset = 0,
  errorMsg,
  activeReactions,
  onRespondRedeal,
  onPlaceBid,
  onPlayCard,
  onResumeFromAutoPlay,
  onNextRound,
  onPlayAgain,
  onReplaceWithBot,
  onSendReaction,
  onOpenRules,
  onOpenLeaderboard,
  onLeaveRoom,
}) {
  const [muted, setMuted] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [showLastTrick, setShowLastTrick] = useState(false);
  const [showHighBids, setShowHighBids] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [ruleHint, setRuleHint] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Consumes the matching click after pointerdown exits auto-play so the first tap cannot
  // also play a card or place a bid.
  const swallowNextClickRef = useRef(false);

  const viewerIdx = roomState.viewerSeatIndex >= 0 ? roomState.viewerSeatIndex : 0;
  const viewerSeat = roomState.seats[viewerIdx];
  const totalRounds = roomState.settings?.totalRounds || TOTAL_ROUNDS;

  const isGameOver = roomState.phase === GAME_PHASES.GAME_OVER;
  const isViewerAutoPlay = Boolean(viewerSeat?.autoPlay) && !isGameOver;

  const isMyTurn =
    !roomState.trickResolutionPending && roomState.currentTurn === viewerIdx;
  const isMyBidTurn = roomState.phase === GAME_PHASES.BIDDING && isMyTurn;
  const isMyPlayTurn = roomState.phase === GAME_PHASES.PLAYING && isMyTurn;

  // Tick countdown display smoothly only while a server-side decision timer is active.
  useEffect(() => {
    if (!roomState.turnDeadline || roomState.trickResolutionPending || isGameOver) {
      return;
    }
    setNowMs(Date.now());
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => clearInterval(interval);
  }, [roomState.turnDeadline, roomState.trickResolutionPending, isGameOver]);

  // Clear click-swallow flag when auto-play turns off after a brief tick.
  useEffect(() => {
    if (!isViewerAutoPlay && swallowNextClickRef.current) {
      const t = setTimeout(() => {
        swallowNextClickRef.current = false;
      }, 350);
      return () => clearTimeout(t);
    }
  }, [isViewerAutoPlay]);

  const turnRemainingSeconds = useMemo(() => {
    if (!roomState.turnDeadline || roomState.trickResolutionPending || isGameOver) {
      return null;
    }
    const serverNow = nowMs + serverClockOffset;
    return Math.max(0, Math.ceil((roomState.turnDeadline - serverNow) / 1000));
  }, [roomState.turnDeadline, roomState.trickResolutionPending, isGameOver, nowMs, serverClockOffset]);

  const seatByPosition = useMemo(() => {
    const map = {};
    POSITIONS.forEach((pos, offset) => {
      const idx = (viewerIdx + offset) % 4;
      map[pos] = roomState.seats[idx];
    });
    return map;
  }, [roomState.seats, viewerIdx]);

  const positionOfSeat = (seatIdx) => {
    const offset = (seatIdx - viewerIdx + 4) % 4;
    return POSITIONS[offset];
  };

  const legalEvaluation = useMemo(() => {
    if (!isMyPlayTurn || !viewerSeat?.hand) {
      return { legalIds: new Set(), illegalReasons: {} };
    }
    return evaluateLegalCards(viewerSeat.hand, roomState.currentTrick);
  }, [isMyPlayTurn, viewerSeat?.hand, roomState.currentTrick]);

  const totalBidsSoFar = roomState.seats.reduce(
    (sum, s) => sum + (typeof s.bid === 'number' ? s.bid : 0),
    0
  );

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundFX.setMuted(next);
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?room=${roomState.code}`);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleIllegalCardClick = (reason) => {
    setRuleHint(reason);
    setTimeout(() => {
      setRuleHint((prev) => (prev === reason ? null : prev));
    }, 2400);
  };

  // Capture-phase tap/click handler: consumes the VERY FIRST interaction during auto-play.
  const handleAutoPlayPointerDownCapture = (e) => {
    if (!isViewerAutoPlay) return;
    e.preventDefault();
    e.stopPropagation();
    swallowNextClickRef.current = true;
    onResumeFromAutoPlay?.();
  };

  const handleAutoPlayClickCapture = (e) => {
    if (isViewerAutoPlay) {
      e.preventDefault();
      e.stopPropagation();
      onResumeFromAutoPlay?.();
      return;
    }
    if (swallowNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      swallowNextClickRef.current = false;
    }
  };

  const activeTurnSeat = roomState.seats[roomState.currentTurn];

  let statusText = '';
  if (roomState.phase === GAME_PHASES.REDEAL_CHECK) {
    statusText = 'Checking for No-Spade / No-Honor redeal...';
  } else if (roomState.phase === GAME_PHASES.BIDDING) {
    statusText = isMyBidTurn
      ? 'Your Turn to Bid — Count your Spades & Aces'
      : `Waiting for ${activeTurnSeat?.name} to bid...`;
  } else if (roomState.phase === GAME_PHASES.PLAYING) {
    if (roomState.trickResolutionPending && roomState.trickWinnerIndex !== null) {
      statusText = `${roomState.seats[roomState.trickWinnerIndex]?.name} wins the trick!`;
    } else if (isMyPlayTurn) {
      statusText =
        roomState.currentTrick.length === 0
          ? 'Your Turn — Lead any card'
          : 'Your Turn — Play a highlighted card';
    } else {
      statusText = `Waiting for ${activeTurnSeat?.name} to play...`;
    }
  } else if (roomState.phase === GAME_PHASES.ROUND_END) {
    statusText = `Round ${roomState.roundNumber} complete!`;
  } else if (isGameOver) {
    statusText = 'Match complete!';
  }

  const showMyCountdown =
    isMyTurn && !isViewerAutoPlay && typeof turnRemainingSeconds === 'number';
  const myCountdownUrgent = showMyCountdown && turnRemainingSeconds <= 10;

  return (
    <div
      className={`cb-table-shell ${isViewerAutoPlay ? 'cb-table-shell--autoplay' : ''}`}
      onPointerDownCapture={handleAutoPlayPointerDownCapture}
      onClickCapture={handleAutoPlayClickCapture}
    >
      {/* Persistent Auto-Play Takeover Banner */}
      {isViewerAutoPlay && (
        <div className="cb-autoplay-banner" role="status" aria-live="polite">
          <PlayCircle size={18} />
          <span>{AUTO_PLAY_MESSAGE}</span>
        </div>
      )}

      {/* Top HUD */}
      <header className="cb-hud">
        <div className="cb-hud-left">
          <button
            type="button"
            className="cb-hud-pill cb-hud-pill--btn"
            onClick={copyInvite}
            title="Copy Invite Link"
          >
            <span>Room {roomState.code}</span>
            {copiedInvite ? <Check size={13} /> : <Copy size={13} />}
          </button>

          <div className="cb-hud-pill">
            <span>
              Round <strong>{roomState.roundNumber}</strong>/{totalRounds}
            </span>
          </div>

          {roomState.trickNumber > 0 && (
            <div className="cb-hud-pill">
              <span>
                Trick <strong>{roomState.trickNumber}</strong>/13
              </span>
            </div>
          )}

          <div className="cb-hud-pill cb-hud-pill--trump" title="Permanent Trump Suit">
            <Spade size={13} />
            <span>Trump</span>
          </div>

          {showMyCountdown && (
            <div
              className={`cb-hud-pill cb-hud-pill--timer ${
                myCountdownUrgent ? 'cb-hud-pill--timer-urgent' : ''
              }`}
              title="Time remaining before automatic play starts"
            >
              <Clock size={13} />
              <span>
                Your move: <strong>{turnRemainingSeconds}s</strong>
              </span>
            </div>
          )}
        </div>

        <div className="cb-hud-right">
          <button
            type="button"
            className="cb-hud-btn"
            disabled={!roomState.lastTrick}
            onClick={() => setShowLastTrick(true)}
            title="View Last Trick"
          >
            <History size={16} />
            <span className="cb-hide-sm">Last Trick</span>
          </button>

          <button
            type="button"
            className="cb-hud-btn"
            onClick={() => setShowScoreboard(true)}
            title="View 5-Round Scorecard"
          >
            <Award size={16} />
            <span className="cb-hide-sm">Scoreboard</span>
          </button>

          {onOpenLeaderboard && (
            <button
              type="button"
              className="cb-hud-btn"
              onClick={onOpenLeaderboard}
              title="Leaderboard Rankings"
            >
              <Trophy size={16} className="cb-gold" />
            </button>
          )}

          <button
            type="button"
            className="cb-hud-btn"
            onClick={onOpenRules}
            title="Call Break Rules"
          >
            <BookOpen size={16} />
          </button>

          <button
            type="button"
            className="cb-hud-btn"
            onClick={toggleMute}
            title={muted ? 'Unmute Sounds' : 'Mute Sounds'}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>

          <button
            type="button"
            className="cb-hud-btn cb-hud-btn--danger"
            onClick={onLeaveRoom}
            title="Leave Table"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Main Felt Arena */}
      <main className="cb-arena">
        <div className="cb-felt-table">
          <div className="cb-felt-ring" />

          {/* Top, Left, Right Opponents */}
          {['top', 'left', 'right'].map((pos) => {
            const seat = seatByPosition[pos];
            const isSeatTurn =
              !roomState.trickResolutionPending &&
              (roomState.phase === GAME_PHASES.BIDDING ||
                roomState.phase === GAME_PHASES.PLAYING) &&
              roomState.currentTurn === seat?.seatIndex;
            const seatTimer =
              isSeatTurn && roomState.turnActingSeatIndex === seat?.seatIndex
                ? turnRemainingSeconds
                : null;
            return (
              <PlayerSeat
                key={pos}
                seat={seat}
                position={pos}
                isViewer={false}
                isTurn={isSeatTurn}
                turnRemainingSeconds={seatTimer}
                isDealer={roomState.dealerIndex === seat?.seatIndex}
                canManageSeat={roomState.isHost}
                onReplaceWithBot={onReplaceWithBot}
                reaction={seat ? activeReactions[seat.seatIndex] : null}
              />
            );
          })}

          {/* Center Trick Zone */}
          <div className="cb-center-zone">
            <div className={`cb-status-banner ${isMyTurn ? 'cb-status-banner--turn' : ''}`}>
              <span>{statusText}</span>
              {showMyCountdown && (
                <span className={`cb-status-timer ${myCountdownUrgent ? 'cb-urgent' : ''}`}>
                  • {turnRemainingSeconds}s
                </span>
              )}
            </div>

            {roomState.phase === GAME_PHASES.REDEAL_CHECK && viewerSeat?.redealEligible?.eligible && (
              <div className="cb-redeal-box">
                <div className="cb-redeal-title">
                  <RefreshCw size={17} />
                  <span>Redeal Available!</span>
                </div>
                <p>{viewerSeat.redealEligible.reason}.</p>
                <div className="cb-redeal-actions">
                  <button
                    type="button"
                    className="cb-btn cb-btn--gold cb-btn--sm"
                    onClick={() => onRespondRedeal(true)}
                  >
                    Call Redeal
                  </button>
                  <button
                    type="button"
                    className="cb-btn cb-btn--secondary cb-btn--sm"
                    onClick={() => onRespondRedeal(false)}
                  >
                    Keep Hand
                  </button>
                </div>
              </div>
            )}

            <div className="cb-trick-stage">
              {roomState.currentTrick.map((play) => {
                const pos = positionOfSeat(play.seatIndex);
                const isWinner =
                  roomState.trickResolutionPending &&
                  roomState.trickWinnerIndex === play.seatIndex;
                return (
                  <div
                    key={play.card.id}
                    className={`cb-trick-slot cb-trick-slot--${pos}`}
                  >
                    <PlayingCard card={play.card} size="md" playable isWinning={isWinner} />
                  </div>
                );
              })}
            </div>

            {roomState.phase === GAME_PHASES.BIDDING && (
              <div className="cb-table-bids-pill">
                Total Bids Called: <strong>{totalBidsSoFar}</strong> / 13 tricks
              </div>
            )}
          </div>

          {/* Bottom Seat (You) */}
          <PlayerSeat
            seat={seatByPosition.bottom}
            position="bottom"
            isViewer={true}
            isTurn={isMyTurn}
            turnRemainingSeconds={
              isMyTurn && roomState.turnActingSeatIndex === viewerIdx
                ? turnRemainingSeconds
                : null
            }
            isDealer={roomState.dealerIndex === viewerSeat?.seatIndex}
            canManageSeat={false}
            reaction={viewerSeat ? activeReactions[viewerSeat.seatIndex] : null}
          />
        </div>

        {/* Notifications / Rule Hint */}
        {(errorMsg || ruleHint) && (
          <div className="cb-toast">{ruleHint || errorMsg}</div>
        )}

        {/* Bidding Controls (docked cleanly above hand so cards stay visible) */}
        {isMyBidTurn && !isViewerAutoPlay && (
          <div className="cb-bid-bar">
            <div className="cb-bid-bar-header">
              <span>Call Your Bid (Round {roomState.roundNumber})</span>
              <button
                type="button"
                className="cb-link-btn"
                onClick={() => setShowHighBids((v) => !v)}
              >
                {showHighBids ? 'Show 1–8' : 'Need 9–13?'}
              </button>
            </div>
            <div className="cb-bid-buttons">
              {[1, 2, 3, 4, 5, 6, 7, 8, ...(showHighBids ? [9, 10, 11, 12, 13] : [])].map(
                (val) => (
                  <button
                    key={val}
                    type="button"
                    className="cb-bid-btn"
                    onClick={() => onPlaceBid(val)}
                  >
                    {val}
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {/* Viewer's Hand + Reaction Button */}
        <div className="cb-hand-dock">
          <div className="cb-reaction-dock">
            <button
              type="button"
              className={`cb-reaction-toggle ${showReactions ? 'active' : ''}`}
              onClick={() => setShowReactions((v) => !v)}
              title="Quick Chat & Reactions"
            >
              <MessageCircle size={18} />
            </button>

            {showReactions && (
              <div className="cb-reaction-popover">
                <div className="cb-reaction-emojis">
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="cb-emoji-btn"
                      onClick={() => {
                        onSendReaction({ emoji });
                        setShowReactions(false);
                      }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                <div className="cb-reaction-phrases">
                  {QUICK_MESSAGES.map((text) => (
                    <button
                      key={text}
                      type="button"
                      className="cb-phrase-btn"
                      onClick={() => {
                        onSendReaction({ message: text });
                        setShowReactions(false);
                      }}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="cb-hand-fan">
            {(viewerSeat?.hand || []).map((card) => {
              const isLegal = isMyPlayTurn ? legalEvaluation.legalIds.has(card.id) : true;
              return (
                <div key={card.id} className="cb-hand-card-wrap">
                  <PlayingCard
                    card={card}
                    size="lg"
                    isTurn={isMyPlayTurn && !isViewerAutoPlay}
                    playable={isLegal}
                    reason={legalEvaluation.illegalReasons[card.id]}
                    onClick={
                      isMyPlayTurn && !isViewerAutoPlay ? (c) => onPlayCard(c.id) : undefined
                    }
                    onIllegalClick={handleIllegalCardClick}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {/* Modals */}
      <ScoreboardModal
        roomState={roomState}
        isOpen={showScoreboard}
        onClose={() => setShowScoreboard(false)}
        onNextRound={onNextRound}
        onPlayAgain={onPlayAgain}
      />

      {showLastTrick && (
        <LastTrickModal
          lastTrick={roomState.lastTrick}
          seats={roomState.seats}
          onClose={() => setShowLastTrick(false)}
        />
      )}
    </div>
  );
}
