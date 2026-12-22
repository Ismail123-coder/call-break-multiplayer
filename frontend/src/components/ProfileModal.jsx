import React, { useEffect, useState } from 'react';
import {
  Gem,
  History,
  Loader2,
  LogOut,
  Save,
  Trophy,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { CARD_BACK_MAP, VIRTUAL_CURRENCY_NOTICE } from '../../../shared/constants.js';
import { formatScore } from '../../../shared/rules.js';
import { AvatarPicker } from './AvatarPicker.jsx';
import { CountryFlag } from './CountryFlag.jsx';
import { CountryPicker } from './CountryPicker.jsx';
import { CardBackPreview } from './CardBackPreview.jsx';

export function ProfileModal({ onClose, onOpenShop, onOpenAuth }) {
  const { user, setUser, logout } = useAuth();
  const [tab, setTab] = useState('overview'); // 'overview' | 'history' | 'transactions'
  const [profile, setProfile] = useState(user);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(Boolean(user));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const [username, setUsername] = useState(user?.username || '');
  const [avatar, setAvatar] = useState(user?.avatar || '😎');
  const [countryCode, setCountryCode] = useState(user?.countryCode || 'IN');

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest('/api/profile')
      .then((data) => {
        if (cancelled) return;
        setProfile(data.profile);
        setUser(data.profile);
        setTransactions(data.transactions || []);
        setUsername(data.profile.username);
        setAvatar(data.profile.avatar);
        setCountryCode(data.profile.countryCode);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.playerId]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiRequest('/api/profile', {
        method: 'PATCH',
        body: { username, avatar, countryCode },
      });
      setProfile(data.profile);
      setUser(data.profile);
      setSuccess(data.message || 'Profile saved!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    onClose();
  };

  if (!user) {
    return (
      <div className="cb-modal-backdrop" onClick={onClose}>
        <div className="cb-modal cb-modal--sm" onClick={(e) => e.stopPropagation()}>
          <div className="cb-modal-header">
            <div className="cb-modal-title-wrap">
              <User size={20} className="cb-gold" />
              <h2>Player Profile</h2>
            </div>
            <button type="button" className="cb-icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          <p className="cb-form-note">
            Sign in to save your stats, match history, country flag, diamonds, and unlocked card designs.
          </p>
          <div className="cb-modal-footer">
            <button
              type="button"
              className="cb-btn cb-btn--primary"
              onClick={() => {
                onClose();
                onOpenAuth?.('login');
              }}
            >
              Sign In / Sign Up
            </button>
          </div>
        </div>
      </div>
    );
  }

  const equippedDesign = CARD_BACK_MAP[profile?.equippedCardDesign || 'classic-red'];
  const completedMatches = profile?.completedMatches || 0;

  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div className="cb-modal cb-modal--lg" onClick={(e) => e.stopPropagation()}>
        <div className="cb-modal-header">
          <div className="cb-modal-title-wrap">
            <span className="cb-profile-hero-avatar">{profile?.avatar || '😎'}</span>
            <div>
              <div className="cb-profile-hero-name">
                <h2>{profile?.username}</h2>
                <CountryFlag code={profile?.countryCode} size="md" showName />
              </div>
              <div className="cb-profile-hero-meta">
                ID: <code>{profile?.playerId?.slice(0, 8)}</code> •{' '}
                <span className="cb-diamond-inline">
                  <Gem size={13} /> {profile?.diamondBalance ?? 0} Diamonds
                </span>
              </div>
            </div>
          </div>
          <div className="cb-header-actions">
            <button
              type="button"
              className="cb-btn cb-btn--ghost cb-btn--sm"
              onClick={handleLogout}
              title="Sign Out"
            >
              <LogOut size={14} />
              <span className="cb-hide-sm">Sign Out</span>
            </button>
            <button type="button" className="cb-icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="cb-tab-row">
          <button
            type="button"
            className={`cb-tab-btn ${tab === 'overview' ? 'cb-tab-btn--active' : ''}`}
            onClick={() => setTab('overview')}
          >
            <User size={14} /> Profile & Stats
          </button>
          <button
            type="button"
            className={`cb-tab-btn ${tab === 'history' ? 'cb-tab-btn--active' : ''}`}
            onClick={() => setTab('history')}
          >
            <History size={14} /> Match History
          </button>
          <button
            type="button"
            className={`cb-tab-btn ${tab === 'transactions' ? 'cb-tab-btn--active' : ''}`}
            onClick={() => setTab('transactions')}
          >
            <Wallet size={14} /> Diamonds
          </button>
        </div>

        {error && <div className="cb-alert cb-alert--error">{error}</div>}
        {success && <div className="cb-alert cb-alert--success">{success}</div>}

        {loading ? (
          <div className="cb-loading-state">
            <Loader2 size={22} className="cb-spin cb-gold" />
            <span>Loading profile...</span>
          </div>
        ) : tab === 'overview' ? (
          <div className="cb-profile-grid">
            <div className="cb-stats-panel">
              <h3>
                <Trophy size={16} className="cb-gold" /> Personal Statistics
              </h3>
              {completedMatches === 0 ? (
                <div className="cb-empty-card">No matches yet</div>
              ) : (
                <div className="cb-stat-grid">
                  <div className="cb-stat-box">
                    <span className="cb-stat-label">Highest Score</span>
                    <strong className="cb-stat-val cb-gold">
                      {formatScore(profile?.highestScore)}
                    </strong>
                  </div>
                  <div className="cb-stat-box">
                    <span className="cb-stat-label">Matches</span>
                    <strong className="cb-stat-val">{completedMatches}</strong>
                  </div>
                  <div className="cb-stat-box">
                    <span className="cb-stat-label">Wins / Losses</span>
                    <strong className="cb-stat-val">
                      {profile?.wins || 0} / {profile?.losses || 0}
                    </strong>
                  </div>
                  <div className="cb-stat-box">
                    <span className="cb-stat-label">Win Rate</span>
                    <strong className="cb-stat-val cb-pos">
                      {(profile?.winRate || 0).toFixed(1)}%
                    </strong>
                  </div>
                </div>
              )}

              <div className="cb-equipped-card-box">
                <CardBackPreview designId={profile?.equippedCardDesign} size="sm" />
                <div className="cb-equipped-info">
                  <span className="cb-stat-label">Equipped Card Back</span>
                  <strong>{equippedDesign?.name || 'Classic Red'}</strong>
                  <span className="cb-tiny-muted">
                    {profile?.unlockedCardDesigns?.length || 1} unlocked
                  </span>
                </div>
                <button
                  type="button"
                  className="cb-btn cb-btn--gold cb-btn--sm"
                  onClick={() => {
                    onClose();
                    onOpenShop?.();
                  }}
                >
                  Customize
                </button>
              </div>
              <p className="cb-virtual-note">{VIRTUAL_CURRENCY_NOTICE}</p>
            </div>

            <form className="cb-edit-panel" onSubmit={handleSave}>
              <h3>Edit Profile</h3>
              <div>
                <label className="cb-label" htmlFor="profile-username-input">Username</label>
                <input
                  id="profile-username-input"
                  type="text"
                  className="cb-input"
                  minLength={2}
                  maxLength={18}
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div>
                <label className="cb-label" htmlFor="profile-country-picker">Country</label>
                <CountryPicker
                  id="profile-country-picker"
                  value={countryCode}
                  onChange={setCountryCode}
                />
              </div>
              <div>
                <span className="cb-label">Avatar</span>
                <AvatarPicker value={avatar} onChange={setAvatar} />
              </div>
              <button type="submit" className="cb-btn cb-btn--primary" disabled={saving}>
                {saving ? <Loader2 size={15} className="cb-spin" /> : <Save size={15} />}
                <span>Save Changes</span>
              </button>
            </form>
          </div>
        ) : tab === 'history' ? (
          <div className="cb-history-list">
            {(!profile?.matchHistory || profile.matchHistory.length === 0) ? (
              <div className="cb-empty-card">No matches yet — finish a 5-round game to record your first result!</div>
            ) : (
              <div className="cb-score-table-wrap">
                <table className="cb-score-table">
                  <thead>
                    <tr>
                      <th>Match ID</th>
                      <th>Date</th>
                      <th>Final Score</th>
                      <th>Rank</th>
                      <th>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profile.matchHistory.map((m) => (
                      <tr key={m.matchId}>
                        <td><code>{m.matchId.slice(0, 8)}</code></td>
                        <td>{new Date(m.date).toLocaleDateString()}</td>
                        <td className="cb-gold"><strong>{formatScore(m.finalScore)}</strong></td>
                        <td>#{m.rank}</td>
                        <td>
                          <span className={`cb-result-pill cb-result-pill--${m.result}`}>
                            {m.result === 'win' ? 'Win' : 'Loss'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="cb-balance-banner">
              <div className="cb-balance-left">
                <Gem size={22} className="cb-diamond-icon" />
                <div>
                  <span className="cb-stat-label">Diamond Balance</span>
                  <strong className="cb-balance-num">{profile?.diamondBalance ?? 0}</strong>
                </div>
              </div>
              <button
                type="button"
                className="cb-btn cb-btn--gold cb-btn--sm"
                onClick={() => {
                  onClose();
                  onOpenShop?.();
                }}
              >
                Open Card Shop
              </button>
            </div>
            <p className="cb-virtual-note">{VIRTUAL_CURRENCY_NOTICE}</p>

            {transactions.length === 0 ? (
              <div className="cb-empty-card">No diamond transactions yet.</div>
            ) : (
              <div className="cb-tx-list">
                {transactions.map((tx) => (
                  <div key={tx._id || tx.idempotencyKey} className="cb-tx-row">
                    <div>
                      <div className="cb-tx-desc">{tx.description}</div>
                      <div className="cb-tiny-muted">
                        {new Date(tx.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="cb-tx-right">
                      <span className={`cb-tx-amount ${tx.amount >= 0 ? 'cb-pos' : 'cb-neg'}`}>
                        {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} 💎
                      </span>
                      <span className="cb-tiny-muted">Bal: {tx.balanceAfter}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
