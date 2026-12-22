import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Bot,
  Gem,
  LogIn,
  PlusCircle,
  Spade,
  Sparkles,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { AvatarPicker } from './AvatarPicker.jsx';
import { CountryFlag } from './CountryFlag.jsx';
import { VIRTUAL_CURRENCY_NOTICE } from '../../../shared/constants.js';

export function HomeScreen({
  connected,
  errorMsg,
  onCreateRoom,
  onJoinRoom,
  onOpenRules,
  onOpenAuth,
  onOpenProfile,
  onOpenLeaderboard,
  onOpenShop,
}) {
  const { user, loading: authLoading } = useAuth();
  const [name, setName] = useState(() => localStorage.getItem('callbreak_name') || '');
  const [avatar, setAvatar] = useState(() => localStorage.getItem('callbreak_avatar') || '😎');
  const [roomCode, setRoomCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase();
  });
  const [inviteInfo, setInviteInfo] = useState(null);

  useEffect(() => {
    const trimmed = roomCode.trim().toUpperCase();
    if (trimmed.length !== 6) {
      setInviteInfo(null);
      return;
    }

    let cancelled = false;
    fetch(`/api/room/${trimmed}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setInviteInfo(data);
      })
      .catch(() => {
        if (!cancelled) setInviteInfo(null);
      });

    return () => {
      cancelled = true;
    };
  }, [roomCode]);

  const persistProfile = () => {
    if (user) {
      return {
        playerName: user.username,
        avatar: user.avatar,
        countryCode: user.countryCode,
      };
    }
    const clean = name.trim() || 'Player';
    localStorage.setItem('callbreak_name', clean);
    localStorage.setItem('callbreak_avatar', avatar);
    return { playerName: clean, avatar };
  };

  const handleCreatePrivate = (e) => {
    e.preventDefault();
    onCreateRoom({ ...persistProfile(), fillWithBots: false });
  };

  const handlePlayBots = () => {
    onCreateRoom({ ...persistProfile(), fillWithBots: true });
  };

  const handleJoin = (e) => {
    e.preventDefault();
    onJoinRoom({ roomCode: roomCode.trim().toUpperCase(), ...persistProfile() });
  };

  return (
    <div className="cb-home">
      <div className="cb-home-card">
        {/* Top Account & Navigation Strip */}
        <div className="cb-home-topbar">
          {!authLoading && user ? (
            <button
              type="button"
              className="cb-account-chip"
              onClick={onOpenProfile}
              title="View Profile & Stats"
            >
              <span className="cb-account-avatar">{user.avatar}</span>
              <span className="cb-account-name">{user.username}</span>
              <CountryFlag code={user.countryCode} size="xs" />
              <span className="cb-diamond-mini" title={VIRTUAL_CURRENCY_NOTICE}>
                <Gem size={12} /> {user.diamondBalance ?? 0}
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="cb-btn cb-btn--secondary cb-btn--sm"
              onClick={() => onOpenAuth('login')}
            >
              <LogIn size={14} />
              <span>Sign In / Register</span>
            </button>
          )}

          <div className="cb-home-nav-icons">
            <button
              type="button"
              className="cb-icon-btn"
              onClick={onOpenLeaderboard}
              title="Leaderboard Rankings"
              aria-label="Leaderboard"
            >
              <Trophy size={16} className="cb-gold" />
            </button>
            <button
              type="button"
              className="cb-icon-btn"
              onClick={onOpenShop}
              title="Card Back Shop"
              aria-label="Card Back Shop"
            >
              <Sparkles size={16} className="cb-gold" />
            </button>
            <button
              type="button"
              className="cb-icon-btn"
              onClick={user ? onOpenProfile : () => onOpenAuth('login')}
              title={user ? 'Player Profile' : 'Sign In'}
              aria-label="Profile"
            >
              <User size={16} />
            </button>
          </div>
        </div>

        <div className="cb-brand">
          <div className="cb-brand-badge">
            <Spade size={26} />
          </div>
          <div>
            <h1>Call Break Royal</h1>
            <p>4-Player Multiplayer • 5 Rounds • Smart AI Bots</p>
          </div>
        </div>

        {errorMsg && <div className="cb-alert cb-alert--error">{errorMsg}</div>}

        {user ? (
          <div className="cb-signed-banner">
            <div className="cb-signed-left">
              <span className="cb-signed-avatar">{user.avatar}</span>
              <div>
                <div className="cb-signed-name">
                  {user.username} <CountryFlag code={user.countryCode} size="xs" showName />
                </div>
                <div className="cb-signed-meta">
                  {user.completedMatches === 0
                    ? 'No matches yet'
                    : `${user.wins}W / ${user.losses}L • ${user.winRate.toFixed(1)}% WR`}
                </div>
              </div>
            </div>
            <span className="cb-diamond-pill">
              <Gem size={13} /> <strong>{user.diamondBalance ?? 0}</strong>
            </span>
          </div>
        ) : (
          <div className="cb-profile-box">
            <label className="cb-label" htmlFor="player-name-input">
              Guest Name & Avatar
            </label>
            <input
              id="player-name-input"
              type="text"
              className="cb-input"
              placeholder="Enter your name..."
              maxLength={18}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <AvatarPicker
              value={avatar}
              onChange={setAvatar}
              avatars={['😎', '👑', '🦁', '🦊', '🎴', '🃏', '🔥', '💎']}
            />
          </div>
        )}

        <div className="cb-home-actions">
          <button
            type="button"
            className="cb-btn cb-btn--primary cb-btn--lg"
            disabled={!connected}
            onClick={handleCreatePrivate}
          >
            <PlusCircle size={18} />
            <span>Create Room & Invite Friends</span>
          </button>

          <button
            type="button"
            className="cb-btn cb-btn--secondary cb-btn--lg"
            disabled={!connected}
            onClick={handlePlayBots}
          >
            <Bot size={18} />
            <span>Play Solo vs 3 Smart Bots</span>
          </button>
        </div>

        <div className="cb-home-feature-row">
          <button
            type="button"
            className="cb-btn cb-btn--ghost cb-btn--sm"
            onClick={onOpenLeaderboard}
          >
            <Trophy size={14} className="cb-gold" />
            <span>Leaderboard</span>
          </button>
          <button
            type="button"
            className="cb-btn cb-btn--ghost cb-btn--sm"
            onClick={onOpenShop}
          >
            <Sparkles size={14} className="cb-gold" />
            <span>Card Shop</span>
          </button>
          <button
            type="button"
            className="cb-btn cb-btn--ghost cb-btn--sm"
            onClick={user ? onOpenProfile : () => onOpenAuth('signup')}
          >
            <User size={14} />
            <span>{user ? 'Profile' : 'Sign Up'}</span>
          </button>
        </div>

        <div className="cb-divider">
          <span>OR JOIN WITH INVITE CODE</span>
        </div>

        <form className="cb-join-form" onSubmit={handleJoin}>
          <input
            type="text"
            className="cb-input cb-input--code"
            placeholder="6-LETTER CODE"
            maxLength={6}
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
          />
          <button
            type="submit"
            className="cb-btn cb-btn--gold"
            disabled={!connected || roomCode.trim().length < 4}
          >
            <Users size={16} />
            <span>Join Table</span>
          </button>
        </form>

        {inviteInfo?.exists && (
          <div className="cb-invite-preview">
            Room <strong>{inviteInfo.code}</strong> found —{' '}
            {inviteInfo.players.map((p) => p.name).join(', ')} (
            {inviteInfo.openSeats > 0
              ? `${inviteInfo.openSeats} open seat${inviteInfo.openSeats > 1 ? 's' : ''}`
              : inviteInfo.botSeats > 0
                ? `${inviteInfo.botSeats} bot seat replaceable`
                : 'Full'}
            )
          </div>
        )}

        <div className="cb-home-footer">
          <span className={`cb-conn-status ${connected ? 'cb-conn--on' : 'cb-conn--off'}`}>
            <span className="cb-conn-dot" />
            {connected ? 'Server Online' : 'Connecting...'}
          </span>

          <button type="button" className="cb-link-btn" onClick={onOpenRules}>
            <BookOpen size={15} />
            <span>How to Play</span>
          </button>
        </div>
      </div>
    </div>
  );
}
