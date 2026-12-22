import React, { useCallback, useEffect, useState } from 'react';
import { Globe, Loader2, MapPin, RefreshCw, Trophy, X } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { formatScore } from '../../../shared/rules.js';
import { CountryFlag } from './CountryFlag.jsx';
import { CountryPicker } from './CountryPicker.jsx';

export function LeaderboardModal({ onClose }) {
  const { user, leaderboardVersion } = useAuth();
  const [scope, setScope] = useState('global'); // 'global' | 'country'
  const [countryCode, setCountryCode] = useState(user?.countryCode || 'IN');
  const [sortBy, setSortBy] = useState('highestScore'); // 'highestScore' | 'wins' | 'winRate'
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchBoard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ scope, sortBy, limit: '50' });
      if (scope === 'country') {
        params.set('countryCode', countryCode || 'IN');
      }
      const res = await apiRequest(`/api/leaderboard?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [scope, countryCode, sortBy]);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard, leaderboardVersion]);

  const currentRank = data?.currentPlayerRank;
  const entries = data?.entries || [];

  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div className="cb-modal cb-modal--xl" onClick={(e) => e.stopPropagation()}>
        <div className="cb-modal-header">
          <div className="cb-modal-title-wrap">
            <Trophy size={21} className="cb-gold" />
            <h2>Leaderboard Rankings</h2>
          </div>
          <div className="cb-header-actions">
            <button
              type="button"
              className="cb-icon-btn"
              onClick={fetchBoard}
              disabled={loading}
              title="Refresh Rankings"
            >
              <RefreshCw size={16} className={loading ? 'cb-spin' : ''} />
            </button>
            <button type="button" className="cb-icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="cb-lb-controls">
          <div className="cb-tab-row cb-tab-row--compact">
            <button
              type="button"
              className={`cb-tab-btn ${scope === 'global' ? 'cb-tab-btn--active' : ''}`}
              onClick={() => setScope('global')}
            >
              <Globe size={14} /> Global
            </button>
            <button
              type="button"
              className={`cb-tab-btn ${scope === 'country' ? 'cb-tab-btn--active' : ''}`}
              onClick={() => setScope('country')}
            >
              <MapPin size={14} /> Country
            </button>
          </div>

          {scope === 'country' && (
            <div className="cb-lb-country-select">
              <CountryPicker
                id="lb-country-picker"
                value={countryCode}
                onChange={setCountryCode}
              />
            </div>
          )}

          <div className="cb-sort-pills">
            {[
              { id: 'highestScore', label: 'Highest Score' },
              { id: 'wins', label: 'Wins' },
              { id: 'winRate', label: 'Win Rate' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`cb-pill-btn ${sortBy === opt.id ? 'cb-pill-btn--active' : ''}`}
                onClick={() => setSortBy(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {data && (
          <div className="cb-lb-meta">
            <span>
              {data.scope === 'country'
                ? `${data.countryName} rankings`
                : 'Global rankings'}{' '}
              • {data.totalRankedPlayers} ranked player
              {data.totalRankedPlayers === 1 ? '' : 's'}
            </span>
            {sortBy === 'winRate' && (
              <span className="cb-badge-gold">
                Min {data.minMatchesForWinRate} matches for Win Rate
              </span>
            )}
          </div>
        )}

        {error && <div className="cb-alert cb-alert--error">{error}</div>}

        {currentRank && (
          <div className="cb-my-rank-banner">
            <span className="cb-my-rank-label">Your Rank</span>
            <div className="cb-my-rank-main">
              <strong>
                {currentRank.badge ? `${currentRank.badge.emoji} ` : ''}#{currentRank.rank}
              </strong>
              <span>{currentRank.avatar} {currentRank.username}</span>
              <CountryFlag code={currentRank.countryCode} size="sm" showName />
            </div>
            <div className="cb-my-rank-stats">
              <span>{formatScore(currentRank.highestScore)} pts</span>
              <span>{currentRank.wins} wins</span>
              <span>{currentRank.winRate.toFixed(1)}%</span>
            </div>
          </div>
        )}

        {loading ? (
          <div className="cb-loading-state">
            <Loader2 size={22} className="cb-spin cb-gold" />
            <span>Loading leaderboard...</span>
          </div>
        ) : entries.length === 0 ? (
          <div className="cb-empty-card">
            {sortBy === 'winRate'
              ? `No players qualify yet (minimum ${data?.minMatchesForWinRate || 3} completed matches required).`
              : 'No matches yet — play a completed 5-round match to claim the #1 spot!'}
          </div>
        ) : (
          <div className="cb-score-table-wrap">
            <table className="cb-score-table cb-lb-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Player</th>
                  <th>Country</th>
                  <th>Highest Score</th>
                  <th>Wins</th>
                  <th>Win Rate</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr
                    key={entry.playerId}
                    className={[
                      entry.isCurrentPlayer ? 'cb-lb-row--me' : '',
                      entry.rank <= 3 ? `cb-lb-row--top${entry.rank}` : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <td className="cb-lb-rank">
                      {entry.badge ? (
                        <span className={`cb-rank-badge cb-rank-badge--${entry.badge.tier}`}>
                          {entry.badge.emoji} #{entry.rank}
                        </span>
                      ) : (
                        <span>#{entry.rank}</span>
                      )}
                    </td>
                    <td>
                      <div className="cb-lb-player-cell">
                        <span className="cb-lb-avatar">{entry.avatar}</span>
                        <span className="cb-lb-username">
                          {entry.username}
                          {entry.isCurrentPlayer && (
                            <span className="cb-you-chip">You</span>
                          )}
                        </span>
                      </div>
                    </td>
                    <td>
                      <CountryFlag code={entry.countryCode} size="sm" showName />
                    </td>
                    <td className="cb-gold">
                      <strong>{formatScore(entry.highestScore)}</strong>
                    </td>
                    <td>{entry.wins}</td>
                    <td className="cb-pos">{entry.winRate.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
