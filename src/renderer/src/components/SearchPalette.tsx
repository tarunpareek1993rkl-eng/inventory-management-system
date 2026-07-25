import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Truck, User } from 'lucide-react';
import type { SearchResultItem } from '@shared/types';
import { api } from '../api/client';

/**
 * Global search (Ctrl+K). Searches driver name, driver ID, mobile, licence,
 * Aadhaar, vehicle number, engine and chassis in one pass and jumps straight to
 * the matching history screen.
 */
export function SearchPalette({ onClose }: { onClose: () => void }): React.ReactElement {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [active, setActive] = useState(0);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (term.trim().length < 2) {
      setResults([]);
      return undefined;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        setResults(await api.search.global(term, 25));
        setActive(0);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [term]);

  const open = (item: SearchResultItem): void => {
    onClose();
    navigate(item.type === 'DRIVER' ? `/history?driver=${item.id}` : `/history?vehicle=${item.id}`);
  };

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape') onClose();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((value) => Math.min(value + 1, results.length - 1));
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((value) => Math.max(0, value - 1));
    }
    if (event.key === 'Enter' && results[active]) open(results[active]);
  };

  return (
    <div className="search-palette no-print" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="search-panel" onKeyDown={onKeyDown}>
        <input
          ref={inputRef}
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Search by driver name, driver ID, mobile, licence, Aadhaar or vehicle number..."
        />
        <div className="search-results">
          {searching ? <div className="search-result muted">Searching...</div> : null}
          {!searching && term.trim().length >= 2 && results.length === 0 ? (
            <div className="search-result muted">No matching driver or vehicle.</div>
          ) : null}
          {results.map((item, index) => (
            <div
              key={`${item.type}-${item.id}`}
              className={`search-result${index === active ? ' active' : ''}`}
              onMouseEnter={() => setActive(index)}
              onClick={() => open(item)}
            >
              {item.type === 'DRIVER' ? <User size={16} /> : <Truck size={16} />}
              <div>
                <div className="title">{item.title}</div>
                <div className="sub">{item.subtitle}</div>
              </div>
              <div className="extra">{item.extra}</div>
            </div>
          ))}
          {term.trim().length < 2 ? (
            <div className="search-result muted">Type at least two characters to search.</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
