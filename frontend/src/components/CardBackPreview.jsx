import React from 'react';
import { DEFAULT_CARD_DESIGN } from '../../../shared/constants.js';

export function CardBackPreview({ designId = DEFAULT_CARD_DESIGN, size = 'md', className = '' }) {
  const safeId = designId || DEFAULT_CARD_DESIGN;
  return (
    <div
      className={`cb-design-back cb-design-back--${safeId} cb-design-back--${size} ${className}`.trim()}
      aria-hidden="true"
    >
      <div className="cb-design-back-inner">
        <span className="cb-design-back-emblem">♠</span>
      </div>
    </div>
  );
}
