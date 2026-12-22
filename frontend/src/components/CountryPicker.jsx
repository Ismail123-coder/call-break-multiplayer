import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { COUNTRIES, getCountryName } from '../../../shared/countries.js';
import { CountryFlag } from './CountryFlag.jsx';

export function CountryPicker({ value, onChange, disabled = false, id = 'country-picker' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
    );
  }, [query]);

  const handleSelect = (code) => {
    onChange(code);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="cb-country-picker">
      <button
        id={id}
        type="button"
        disabled={disabled}
        className="cb-input cb-country-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="cb-country-selected">
          <CountryFlag code={value || 'IN'} size="sm" />
          <span>{getCountryName(value || 'IN')}</span>
          <span className="cb-country-code-tag">{(value || 'IN').toUpperCase()}</span>
        </span>
        <ChevronDown size={16} className={open ? 'cb-rotate-180' : ''} />
      </button>

      {open && (
        <div className="cb-country-dropdown">
          <div className="cb-country-search-wrap">
            <Search size={14} className="cb-country-search-icon" />
            <input
              type="text"
              className="cb-country-search"
              placeholder="Search country name or code..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </div>
          <div className="cb-country-list" role="listbox">
            {filtered.length === 0 ? (
              <div className="cb-country-empty">No countries match "{query}"</div>
            ) : (
              filtered.map((country) => {
                const selected = country.code === (value || '').toUpperCase();
                return (
                  <button
                    key={country.code}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`cb-country-option ${selected ? 'cb-country-option--active' : ''}`}
                    onClick={() => handleSelect(country.code)}
                  >
                    <span className="cb-country-option-left">
                      <CountryFlag code={country.code} size="sm" />
                      <span>{country.name}</span>
                    </span>
                    <span className="cb-country-option-right">
                      <span className="cb-country-code-tag">{country.code}</span>
                      {selected && <Check size={14} className="cb-gold" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
