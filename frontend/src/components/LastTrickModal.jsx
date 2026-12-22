import React from 'react';
import { History, Trophy, X } from 'lucide-react';
import { PlayingCard } from './PlayingCard.jsx';

export function LastTrickModal({ lastTrick, seats, onClose }) {
  if (!lastTrick) return null;
  const winnerSeat = seats[lastTrick.winnerIndex];

  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div className="cb-modal cb-modal--sm" onClick={(e) => e.stopPropagation()}>
        <div className="cb-modal-header">
          <div className="cb-modal-title-wrap">
            <History size={20} className="cb-gold" />
            <h2>Trick #{lastTrick.trickNumber} Recap</h2>
          </div>
          <button type="button" className="cb-icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="cb-last-trick-banner">
          <Trophy size={16} />
          <span>
            Won by <strong>{winnerSeat?.name}</strong>
          </span>
        </div>

        <div className="cb-last-trick-grid">
          {lastTrick.plays.map((play) => {
            const seat = seats[play.seatIndex];
            const isWinner = play.seatIndex === lastTrick.winnerIndex;
            return (
              <div
                key={play.card.id}
                className={`cb-last-trick-item ${isWinner ? 'cb-last-trick-item--winner' : ''}`}
              >
                <PlayingCard card={play.card} size="sm" playable />
                <span className="cb-last-trick-name">
                  {seat?.avatar} {seat?.name}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
