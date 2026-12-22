import React from 'react';
import { Bot, Clock, Crown, PlayCircle, UserMinus, WifiOff } from 'lucide-react';
import { CardBack } from './PlayingCard.jsx';
import { CountryFlag } from './CountryFlag.jsx';
import { formatScore } from '../../../shared/rules.js';

export function PlayerSeat({
  seat,
  position, // 'bottom' | 'left' | 'top' | 'right'
  isTurn,
  isDealer,
  isViewer,
  turnRemainingSeconds = null,
  canManageSeat,
  onReplaceWithBot,
  reaction,
}) {
  if (!seat || !seat.occupied) {
    return (
      <div className={`cb-seat cb-seat--${position} cb-seat--empty`}>
        <span>Open Seat</span>
      </div>
    );
  }

  const bidDisplay = seat.bid !== null && seat.bid !== undefined ? seat.bid : '–';
  const metBid = seat.bid !== null && seat.tricksWon >= seat.bid;
  const showTimer =
    isTurn && !seat.isBot && !seat.autoPlay && typeof turnRemainingSeconds === 'number';
  const isUrgent = showTimer && turnRemainingSeconds <= 10;

  return (
    <div
      className={[
        'cb-seat',
        `cb-seat--${position}`,
        isTurn ? 'cb-seat--active' : '',
        !seat.connected && !seat.isBot ? 'cb-seat--disconnected' : '',
        seat.autoPlay ? 'cb-seat--autoplay' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {reaction && (
        <div className={`cb-reaction-bubble cb-reaction-bubble--${position}`}>
          {reaction.emoji ? <span className="cb-reaction-emoji">{reaction.emoji}</span> : null}
          {reaction.text ? <span className="cb-reaction-text">{reaction.text}</span> : null}
        </div>
      )}

      {!isViewer && seat.cardCount > 0 && (
        <div className="cb-seat-cards">
          <CardBack
            count={seat.cardCount}
            orientation={position === 'left' || position === 'right' ? 'vertical' : 'horizontal'}
            designId={seat.equippedCardDesign}
          />
          <span className="cb-card-count-pill">{seat.cardCount}</span>
        </div>
      )}

      <div className="cb-seat-card">
        <div className="cb-seat-avatar" style={{ borderColor: seat.color || '#10b981' }}>
          <span>{seat.avatar || '🃏'}</span>
          {isDealer && (
            <span className="cb-dealer-chip" title="Dealer">
              D
            </span>
          )}
        </div>

        <div className="cb-seat-info">
          <div className="cb-seat-name-row">
            <span className="cb-seat-name">
              {seat.name}
              {isViewer ? ' (You)' : ''}
            </span>
            {seat.countryCode && !seat.isBot && (
              <CountryFlag code={seat.countryCode} size="xs" />
            )}
            {seat.isBot && <Bot size={13} className="cb-icon-bot" title="AI Bot" />}
            {seat.isHost && !seat.isBot && (
              <Crown size={13} className="cb-icon-host" title="Room Host" />
            )}
            {!seat.connected && !seat.isBot && (
              <WifiOff size={13} className="cb-icon-offline" title="Disconnected" />
            )}
          </div>

          <div className="cb-seat-stats">
            <span
              className={`cb-stat-pill ${metBid ? 'cb-stat-pill--met' : ''}`}
              title="Tricks Won / Bid"
            >
              Tricks: <strong>{seat.tricksWon}</strong>/{bidDisplay}
            </span>
            <span className="cb-stat-score" title="Total Score">
              {formatScore(seat.totalScore)} pts
            </span>
            {showTimer && (
              <span
                className={`cb-timer-chip ${isUrgent ? 'cb-timer-chip--urgent' : ''}`}
                title="Remaining time to move"
              >
                <Clock size={11} />
                {turnRemainingSeconds}s
              </span>
            )}
            {seat.autoPlay && !seat.isBot && (
              <span className="cb-autoplay-chip" title="Automatic play active">
                <PlayCircle size={11} /> Auto
              </span>
            )}
          </div>
        </div>

        {canManageSeat && !seat.connected && !seat.isBot && !isViewer && (
          <button
            type="button"
            className="cb-seat-replace-btn"
            onClick={() => onReplaceWithBot(seat.seatIndex)}
            title="Replace disconnected player with a Bot"
          >
            <UserMinus size={13} />
            <span>Bot</span>
          </button>
        )}
      </div>
    </div>
  );
}
