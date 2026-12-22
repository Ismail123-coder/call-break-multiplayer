import React from 'react';
import { BookOpen, X } from 'lucide-react';

export function RulesModal({ onClose }) {
  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div className="cb-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cb-modal-header">
          <div className="cb-modal-title-wrap">
            <BookOpen size={20} className="cb-gold" />
            <h2>Call Break Rules (5 Rounds)</h2>
          </div>
          <button type="button" className="cb-icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="cb-rules-content">
          <section>
            <h3>1. Deck & Trump</h3>
            <p>
              4 players receive 13 cards each from a standard 52-card deck.{' '}
              <strong>Spades (♠) is always the permanent trump suit</strong>, beating any card of
              Hearts, Clubs, or Diamonds.
            </p>
          </section>

          <section>
            <h3>2. Bidding (Calling)</h3>
            <p>
              Before tricks begin, each player calls a bid (1–13) representing the minimum number of
              tricks they aim to win in the round. If enabled, a player dealt{' '}
              <strong>no Spades</strong> or <strong>no face cards/Aces</strong> can request a
              redeal.
            </p>
          </section>

          <section>
            <h3>3. Playing Tricks (Must Follow & Must Beat)</h3>
            <ul>
              <li>You must follow the led suit if you hold any card of that suit.</li>
              <li>
                <strong>Must Play Higher:</strong> If following suit (and no Spade has beaten it
                yet), you must play a higher card than the current winner if you have one.
              </li>
              <li>
                <strong>Must Trump:</strong> If void in the led suit, you must play a Spade (and
                overtrump with a higher Spade if one is already on the table, if possible).
              </li>
              <li>If void in both the led suit and higher Spades, you may discard any card.</li>
            </ul>
          </section>

          <section>
            <h3>4. Scoring Across 5 Rounds</h3>
            <ul>
              <li>
                <strong>Made your bid</strong> (<code>Tricks ≥ Bid</code>): Score ={' '}
                <code>Bid + 0.1 × (Extra Tricks)</code>. Example: Bid 3, Won 5 → <strong>+3.2</strong>.
              </li>
              <li>
                <strong>Missed your bid</strong> (<code>Tricks &lt; Bid</code>): Score ={' '}
                <code>-Bid</code>. Example: Bid 4, Won 3 → <strong>-4</strong>.
              </li>
              <li>Highest cumulative total after <strong>5 rounds</strong> wins the match!</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
