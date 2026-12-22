import React from 'react';
import { getCountryName } from '../../../shared/countries.js';

export function CountryFlag({ code, size = 'sm', showName = false, className = '' }) {
  if (!code) return null;
  const upper = String(code).toUpperCase();
  const lower = upper.toLowerCase();
  const name = getCountryName(upper);

  return (
    <span
      className={`cb-flag-wrap cb-flag-wrap--${size} ${className}`.trim()}
      title={name}
      aria-label={name}
    >
      <span className={`fi fi-${lower} cb-flag-icon`} aria-hidden="true" />
      {showName && <span className="cb-flag-name">{name}</span>}
    </span>
  );
}
