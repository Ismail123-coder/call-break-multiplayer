import React from 'react';
import { SUIT_SYMBOLS } from '../../../shared/constants.js';

const SUIT_COLORS = {
  spades: '#0f172a',
  clubs: '#0f172a',
  hearts: '#dc2626',
  diamonds: '#dc2626',
};

const COURT_BADGES = {
  14: 'A',
  13: '♔',
  12: '♕',
  11: '♗',
};

export function PlayingCard({
  card,
  size = 'md',
  playable = true,
  isTurn = false,
  isWinning = false,
  onClick,
  onIllegalClick,
  reason,
}) {
  const color = SUIT_COLORS[card.suit];
  const symbol = SUIT_SYMBOLS[card.suit];
  const isSpade = card.suit === 'spades';
  const courtBadge = COURT_BADGES[card.rank];

  const sizeClass =
    size === 'sm' ? 'cb-card--sm' : size === 'lg' ? 'cb-card--lg' : 'cb-card--md';

  const stateClasses = [
    'cb-card',
    sizeClass,
    isSpade ? 'cb-card--spade' : '',
    isTurn && playable ? 'cb-card--playable' : '',
    isTurn && !playable ? 'cb-card--disabled' : '',
    isWinning ? 'cb-card--winning' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleClick = () => {
    if (!onClick && !onIllegalClick) return;
    if (isTurn && !playable) {
      onIllegalClick?.(reason || 'Cannot play this card right now');
      return;
    }
    if (playable && onClick) {
      onClick(card);
    }
  };

  return (
    <button
      type="button"
      className={stateClasses}
      onClick={handleClick}
      style={{ color }}
      title={isTurn && !playable ? reason : `${card.label}${symbol}`}
      aria-label={`${card.label} of ${card.suit}${isTurn && !playable ? ` (${reason})` : ''}`}
    >
      <div className="cb-card-corner cb-card-corner--tl">
        <span className="cb-card-rank">{card.label}</span>
        <span className="cb-card-suit-sm">{symbol}</span>
      </div>

      <div className="cb-card-center">
        {courtBadge && card.rank < 14 ? (
          <div className="cb-card-court">
            <span className="cb-card-court-icon">{courtBadge}</span>
            <span className="cb-card-suit-lg">{symbol}</span>
          </div>
        ) : (
          <span className={`cb-card-suit-lg ${card.rank === 14 ? 'cb-card-ace' : ''}`}>
            {symbol}
          </span>
        )}
      </div>

      <div className="cb-card-corner cb-card-corner--br">
        <span className="cb-card-rank">{card.label}</span>
        <span className="cb-card-suit-sm">{symbol}</span>
      </div>
    </button>
  );
}

export function CardBack({ count = 0, orientation = 'horizontal', designId = 'classic-red' }) {
  const visibleCount = Math.min(count, 5);
  const safeDesign = designId || 'classic-red';
  return (
    <div className={`cb-cardback-fan cb-cardback-fan--${orientation}`}>
      {Array.from({ length: visibleCount }).map((_, idx) => (
        <div
          key={idx}
          className={`cb-cardback cb-design-back--${safeDesign}`}
          style={{
            transform:
              orientation === 'horizontal'
                ? `translateX(${(idx - (visibleCount - 1) / 2) * 7}px)`
                : `translateY(${(idx - (visibleCount - 1) / 2) * 5}px)`,
          }}
        />
      ))}
    </div>
  );
}
