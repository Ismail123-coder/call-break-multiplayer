import React, { useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Link2,
  LogOut,
  Play,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { CountryFlag } from './CountryFlag.jsx';

export function Lobby({
  roomState,
  errorMsg,
  onAddBot,
  onRemoveSeat,
  onUpdateSettings,
  onStartGame,
  onLeaveRoom,
}) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const inviteUrl = `${window.location.origin}/?room=${roomState.code}`;
  const emptyCount = roomState.seats.filter((s) => !s.occupied).length;

  const copyText = async (text, setter) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 1800);
    } catch {
      // fallback ignored
    }
  };

  return (
    <div className="cb-lobby">
      <div className="cb-lobby-card">
        <div className="cb-lobby-header">
          <div>
            <span className="cb-eyebrow">5-ROUND PRIVATE TABLE</span>
            <h2>Invite Your Friends</h2>
          </div>
          <button type="button" className="cb-btn cb-btn--ghost" onClick={onLeaveRoom}>
            <LogOut size={16} />
            <span>Leave</span>
          </button>
        </div>

        {errorMsg && <div className="cb-alert cb-alert--error">{errorMsg}</div>}

        <div className="cb-invite-box">
          <div className="cb-invite-code-block">
            <span className="cb-invite-label">ROOM CODE</span>
            <div className="cb-invite-code-row">
              <strong className="cb-invite-code">{roomState.code}</strong>
              <button
                type="button"
                className="cb-btn cb-btn--sm"
                onClick={() => copyText(roomState.code, setCopiedCode)}
              >
                {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            className="cb-btn cb-btn--gold"
            onClick={() => copyText(inviteUrl, setCopiedLink)}
          >
            {copiedLink ? <Check size={16} /> : <Link2 size={16} />}
            <span>{copiedLink ? 'Invite Link Copied!' : 'Copy Invite Link'}</span>
          </button>
        </div>

        <div className="cb-lobby-seats">
          {roomState.seats.map((seat) => {
            const isViewer = seat.seatIndex === roomState.viewerSeatIndex;
            return (
              <div
                key={seat.seatIndex}
                className={`cb-lobby-seat ${seat.occupied ? 'cb-lobby-seat--filled' : ''}`}
              >
                {seat.occupied ? (
                  <>
                    <div className="cb-lobby-seat-left">
                      <span className="cb-lobby-avatar">{seat.avatar}</span>
                      <div>
                        <div className="cb-lobby-seat-name">
                          {seat.name}
                          {isViewer ? ' (You)' : ''}{' '}
                          {seat.countryCode && !seat.isBot && (
                            <CountryFlag code={seat.countryCode} size="xs" />
                          )}
                        </div>
                        <div className="cb-lobby-seat-tag">
                          {seat.isBot ? (
                            <>
                              <Bot size={12} /> Smart AI Bot
                            </>
                          ) : seat.isHost ? (
                            <>
                              <Crown size={12} /> Table Host
                            </>
                          ) : (
                            <>
                              <UserCheck size={12} /> Ready
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {roomState.isHost && !seat.isHost && (
                      <button
                        type="button"
                        className="cb-icon-btn cb-icon-btn--danger"
                        onClick={() => onRemoveSeat(seat.seatIndex)}
                        title={seat.isBot ? 'Remove Bot' : 'Remove Player'}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </>
                ) : (
                  <div className="cb-lobby-seat-empty">
                    <span>Seat {seat.seatIndex + 1} — Waiting for friend...</span>
                    {roomState.isHost && (
                      <button
                        type="button"
                        className="cb-btn cb-btn--sm cb-btn--secondary"
                        onClick={() => onAddBot(seat.seatIndex)}
                      >
                        <Plus size={14} />
                        <span>Add Bot</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="cb-lobby-settings">
          <div className="cb-setting-row">
            <div>
              <strong>Match Length</strong>
              <p>Standard 5-round Call Break tournament</p>
            </div>
            <span className="cb-badge-gold">5 Rounds</span>
          </div>

          <label className="cb-setting-row cb-setting-toggle">
            <div>
              <strong>No-Spade / No-Honor Redeal</strong>
              <p>Allow redeal if a player gets 0 Spades or no J/Q/K/A</p>
            </div>
            <input
              type="checkbox"
              disabled={!roomState.isHost}
              checked={roomState.settings.allowRedeal}
              onChange={(e) => onUpdateSettings({ allowRedeal: e.target.checked })}
            />
          </label>
        </div>

        <div className="cb-lobby-footer">
          {roomState.isHost ? (
            <button type="button" className="cb-btn cb-btn--primary cb-btn--lg" onClick={onStartGame}>
              <Play size={18} />
              <span>
                {emptyCount > 0
                  ? `Start 5-Round Game (+${emptyCount} Bot${emptyCount > 1 ? 's' : ''})`
                  : 'Start 5-Round Game'}
              </span>
            </button>
          ) : (
            <div className="cb-waiting-note">
              Waiting for the host to start the 5-round game...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
