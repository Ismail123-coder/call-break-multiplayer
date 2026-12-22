import React from 'react';
import { PLAYER_AVATARS } from '../../../shared/constants.js';

export function AvatarPicker({ value, onChange, avatars = PLAYER_AVATARS }) {
  return (
    <div className="cb-avatar-picker" role="radiogroup" aria-label="Choose avatar">
      {avatars.map((item) => {
        const active = value === item;
        return (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={active}
            className={`cb-avatar-opt ${active ? 'cb-avatar-opt--active' : ''}`}
            onClick={() => onChange(item)}
          >
            {item}
          </button>
        );
      })}
    </div>
  );
}
