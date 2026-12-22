import React, { useCallback, useEffect, useState } from 'react';
import { Check, Gem, Loader2, Lock, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { VIRTUAL_CURRENCY_NOTICE } from '../../../shared/constants.js';
import { CardBackPreview } from './CardBackPreview.jsx';

export function ShopModal({ onClose, onOpenAuth }) {
  const { user, setUser, refreshUser } = useAuth();
  const [designs, setDesigns] = useState([]);
  const [balance, setBalance] = useState(user?.diamondBalance || 0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest('/api/shop/designs');
      setDesigns(data.designs || []);
      setBalance(data.diamondBalance || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog, user?.playerId]);

  const handlePurchase = async (design) => {
    if (!user) {
      onClose();
      onOpenAuth?.('login');
      return;
    }
    setBusyId(design.id);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest('/api/shop/purchase', {
        method: 'POST',
        body: { designId: design.id },
      });
      setBalance(res.diamondBalance);
      setSuccess(res.message || `${design.name} unlocked!`);
      await loadCatalog();
      await refreshUser();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (design) => {
    if (!user) {
      onClose();
      onOpenAuth?.('login');
      return;
    }
    setBusyId(design.id);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest('/api/shop/equip', {
        method: 'POST',
        body: { designId: design.id },
      });
      setUser((prev) =>
        prev
          ? {
              ...prev,
              equippedCardDesign: res.equippedCardDesign,
              unlockedCardDesigns: res.unlockedCardDesigns,
            }
          : prev
      );
      setSuccess(`${design.name} equipped!`);
      await loadCatalog();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div className="cb-modal cb-modal--xl" onClick={(e) => e.stopPropagation()}>
        <div className="cb-modal-header">
          <div className="cb-modal-title-wrap">
            <Sparkles size={21} className="cb-gold" />
            <h2>Card Back Collection</h2>
          </div>
          <div className="cb-header-actions">
            {user && (
              <span className="cb-diamond-pill">
                <Gem size={14} /> <strong>{balance}</strong>
              </span>
            )}
            <button type="button" className="cb-icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <p className="cb-virtual-note cb-virtual-note--top">{VIRTUAL_CURRENCY_NOTICE}</p>

        {!user && (
          <div className="cb-alert cb-alert--warn">
            Sign in to earn diamonds from verified wins, unlock designs permanently, and equip them at the table.
          </div>
        )}
        {error && <div className="cb-alert cb-alert--error">{error}</div>}
        {success && <div className="cb-alert cb-alert--success">{success}</div>}

        {loading ? (
          <div className="cb-loading-state">
            <Loader2 size={22} className="cb-spin cb-gold" />
            <span>Loading card designs...</span>
          </div>
        ) : (
          <div className="cb-shop-grid">
            {designs.map((design) => {
              const isBusy = busyId === design.id;
              const isEquipped = design.status === 'equipped';
              const isOwned = design.status === 'owned' || isEquipped;
              const canAfford = balance >= design.price;

              return (
                <div
                  key={design.id}
                  className={[
                    'cb-shop-card',
                    isEquipped ? 'cb-shop-card--equipped' : '',
                    design.animated ? 'cb-shop-card--animated' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="cb-shop-preview-wrap">
                    <CardBackPreview designId={design.id} size="lg" />
                    <span
                      className={`cb-status-chip cb-status-chip--${design.status}`}
                    >
                      {isEquipped ? (
                        <>
                          <Check size={12} /> Equipped
                        </>
                      ) : isOwned ? (
                        'Owned'
                      ) : (
                        <>
                          <Lock size={12} /> Locked
                        </>
                      )}
                    </span>
                    {design.animated && (
                      <span className="cb-animated-chip">
                        <Sparkles size={11} /> Animated
                      </span>
                    )}
                  </div>

                  <div className="cb-shop-body">
                    <div className="cb-shop-title-row">
                      <h3>{design.name}</h3>
                      <span className="cb-rarity-tag">{design.rarity}</span>
                    </div>
                    <p>{design.description}</p>

                    <div className="cb-shop-actions">
                      {isEquipped ? (
                        <button type="button" className="cb-btn cb-btn--secondary cb-btn--sm" disabled>
                          <Check size={14} /> Active at Table
                        </button>
                      ) : isOwned ? (
                        <button
                          type="button"
                          className="cb-btn cb-btn--primary cb-btn--sm"
                          disabled={isBusy}
                          onClick={() => handleEquip(design)}
                        >
                          {isBusy ? <Loader2 size={14} className="cb-spin" /> : null}
                          <span>Equip Free</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="cb-btn cb-btn--gold cb-btn--sm"
                          disabled={isBusy || (user && !canAfford)}
                          onClick={() => handlePurchase(design)}
                        >
                          {isBusy ? (
                            <Loader2 size={14} className="cb-spin" />
                          ) : (
                            <Gem size={14} />
                          )}
                          <span>
                            {user ? `Unlock • ${design.price}` : `Sign in • ${design.price}`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
