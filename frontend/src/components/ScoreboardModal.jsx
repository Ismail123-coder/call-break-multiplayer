import React from 'react';
import { Award, Play, RotateCcw, Trophy, X } from 'lucide-react';
import { GAME_PHASES, TOTAL_ROUNDS } from '../../../shared/constants.js';
import { formatScore } from '../../../shared/rules.js';

export function ScoreboardModal({
  roomState,
  isOpen,
  onClose,
  onNextRound,
  onPlayAgain,
}) {
  if (!isOpen && roomState.phase !== GAME_PHASES.ROUND_END && roomState.phase !== GAME_PHASES.GAME_OVER) {
    return null;
  }

  const isRoundEnd = roomState.phase === GAME_PHASES.ROUND_END;
  const isGameOver = roomState.phase === GAME_PHASES.GAME_OVER;
  const totalRounds = roomState.settings?.totalRounds || TOTAL_ROUNDS;

  const rankedSeats = [...roomState.seats].sort((a, b) => b.totalScore - a.totalScore);
  const humanCount = roomState.seats.filter((s) => s.occupied && !s.isBot).length;
  const canAdvanceRound = roomState.isHost || humanCount <= 1;

  return (
    <div
      className="cb-modal-backdrop"
      onClick={!isRoundEnd && !isGameOver ? onClose : undefined}
    >
      <div className="cb-modal cb-modal--lg" onClick={(e) => e.stopPropagation()}>
        <div className="cb-modal-header">
          <div className="cb-modal-title-wrap">
            {isGameOver ? (
              <Trophy size={22} className="cb-gold" />
            ) : (
              <Award size={20} className="cb-gold" />
            )}
            <h2>
              {isGameOver
                ? 'Final Results — 5 Rounds Complete!'
                : isRoundEnd
                  ? `Round ${roomState.roundNumber} of ${totalRounds} Complete`
                  : `5-Round Scorecard (Round ${roomState.roundNumber}/${totalRounds})`}
            </h2>
          </div>
          {!isRoundEnd && !isGameOver && (
            <button type="button" className="cb-icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </div>

        {isGameOver && (
          <div className="cb-podium">
            {rankedSeats.map((seat, idx) => (
              <div
                key={seat.seatIndex}
                className={`cb-podium-card ${idx === 0 ? 'cb-podium-card--winner' : ''}`}
              >
                <div className="cb-podium-rank">
                  {idx === 0 ? '🏆 1st' : idx === 1 ? '🥈 2nd' : idx === 2 ? '🥉 3rd' : '4th'}
                </div>
                <div className="cb-podium-avatar">{seat.avatar}</div>
                <div className="cb-podium-name">{seat.name}</div>
                <div className="cb-podium-score">{formatScore(seat.totalScore)} pts</div>
              </div>
            ))}
          </div>
        )}

        <div className="cb-score-table-wrap">
          <table className="cb-score-table">
            <thead>
              <tr>
                <th>Round</th>
                {roomState.seats.map((seat) => (
                  <th key={seat.seatIndex}>
                    <div className="cb-th-player">
                      <span>{seat.avatar}</span>
                      <span>{seat.name}</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: totalRounds }).map((_, idx) => {
                const roundNum = idx + 1;
                const hist = roomState.roundHistory[idx];
                return (
                  <tr key={roundNum} className={roundNum === roomState.roundNumber ? 'cb-row-current' : ''}>
                    <td className="cb-td-round">R{roundNum}</td>
                    {roomState.seats.map((seat) => {
                      const entry = hist?.seats?.[seat.seatIndex];
                      if (!entry) {
                        return (
                          <td key={seat.seatIndex} className="cb-td-empty">
                            —
                          </td>
                        );
                      }
                      const positive = entry.roundScore >= 0;
                      return (
                        <td key={seat.seatIndex}>
                          <div className="cb-score-cell">
                            <span
                              className={`cb-score-delta ${positive ? 'cb-pos' : 'cb-neg'}`}
                            >
                              {positive ? `+${formatScore(entry.roundScore)}` : formatScore(entry.roundScore)}
                            </span>
                            <span className="cb-score-detail">
                              Won {entry.tricksWon} / Bid {entry.bid}
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                {roomState.seats.map((seat) => (
                  <td key={seat.seatIndex} className="cb-td-total">
                    {formatScore(seat.totalScore)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>

        {(isRoundEnd || isGameOver) && (
          <div className="cb-modal-footer">
            {isRoundEnd && (
              canAdvanceRound ? (
                <button type="button" className="cb-btn cb-btn--primary" onClick={onNextRound}>
                  <Play size={16} />
                  <span>Start Round {roomState.roundNumber + 1}</span>
                </button>
              ) : (
                <div className="cb-waiting-note">Waiting for the host to start Round {roomState.roundNumber + 1}...</div>
              )
            )}

            {isGameOver && (
              roomState.isHost ? (
                <button type="button" className="cb-btn cb-btn--primary" onClick={onPlayAgain}>
                  <RotateCcw size={16} />
                  <span>Play Again (5 Rounds)</span>
                </button>
              ) : (
                <div className="cb-waiting-note">Waiting for the host to start a rematch...</div>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
