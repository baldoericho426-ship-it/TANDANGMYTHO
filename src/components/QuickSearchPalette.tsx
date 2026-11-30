import { useEffect, useMemo, useRef, useState } from 'react';
import type { FeastViewpoint } from '../data/feastMenuData';
import type { MapNode, RideId } from '../data/parkData';
import {
  buildSearchEntries,
  filterSearchEntries,
  type SearchEntry,
  type SearchEntryCategory,
} from '../utils/uiState';

interface QuickSearchPaletteProps {
  open: boolean;
  onClose: () => void;
  onFlyToNode: (node: MapNode) => void;
  onSelectStop: (index: number) => void;
  onEnterPov: (rideId: RideId) => void;
  onFocusFeastViewpoint: (vp: FeastViewpoint) => void;
}

const CATEGORIES: ('All' | SearchEntryCategory)[] = [
  'All',
  'Ride',
  'Landmark',
  'Tour Stop',
  'Dining',
];

export function QuickSearchPalette({
  open,
  onClose,
  onFlyToNode,
  onSelectStop,
  onEnterPov,
  onFocusFeastViewpoint,
}: QuickSearchPaletteProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | SearchEntryCategory>('All');
  const [highlightIdx, setHighlightIdx] = useState(0);

  const allEntries = useMemo(() => buildSearchEntries(), []);

  const results = useMemo(() => {
    const byCat =
      category === 'All'
        ? allEntries
        : allEntries.filter((e) => e.category === category);
    return filterSearchEntries(byCat, query);
  }, [allEntries, category, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCategory('All');
    setHighlightIdx(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, category]);

  const executeEntry = (entry: SearchEntry) => {
    onClose();
    if (entry.feastViewpoint) {
      onFocusFeastViewpoint(entry.feastViewpoint);
    } else if (entry.node) {
      onFlyToNode(entry.node);
    } else if (entry.stopIndex !== undefined) {
      onSelectStop(entry.stopIndex);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Landmark Search"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-3 sm:px-6 bg-[#070A16]/72"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="panel-surface w-full max-w-xl rounded-xl overflow-hidden flex flex-col max-h-[72vh]">
        {/* Search Input Row */}
        <div className="px-4 py-3 border-b border-[#D4AF37]/20 flex items-center gap-3 bg-[#1E0E1A]/85">
          <svg
            className="w-4 h-4 text-[#D4AF37] shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="7" />
            <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setHighlightIdx((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setHighlightIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && results[highlightIdx]) {
                e.preventDefault();
                executeEntry(results[highlightIdx]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Jump to any ride, landmark, tour stop, or dining spot..."
            className="flex-1 min-w-0 bg-transparent text-sm text-[#FAF3E3] placeholder:text-[#C6B7A9]/70 focus:outline-none"
          />
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#160D17] border border-[#D4AF37]/24 font-mono text-[10px] text-[#C6B7A9]">
            Esc
          </kbd>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-4 py-2 border-b border-[#D4AF37]/16 bg-[#160D17]/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 h-7 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#4A1426] text-[#F2D28B] border border-[#D4AF37]/50'
                    : 'text-[#C6B7A9] hover:text-[#FAF3E3] border border-transparent'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Filtered Results */}
        <div className="flex-1 overflow-y-auto guide-scroll p-2 space-y-0.5">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#C6B7A9]">
              No matching park destinations found.
            </div>
          ) : (
            results.map((entry, idx) => {
              const highlighted = idx === highlightIdx;
              return (
                <div
                  key={entry.id}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg transition-colors ${
                    highlighted ? 'bg-[#351526]' : 'hover:bg-[#271220]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => executeEntry(entry)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[#FAF3E3] truncate">
                        {entry.title}
                      </span>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#D4AF37]/85 shrink-0">
                        {entry.category}
                      </span>
                    </div>
                    <span className="block text-[11px] text-[#C6B7A9] truncate mt-0.5">
                      {entry.subtitle}
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {entry.povRide && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEnterPov(entry.povRide!);
                        }}
                        className="px-2.5 h-7 rounded-md bg-[#2A1320] hover:bg-[#D4AF37] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-[11px] font-medium text-[#F2D28B] hover:text-[#240A10] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Ride POV
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => executeEntry(entry)}
                      className="px-2.5 h-7 rounded-md bg-[#2A1320] hover:bg-[#4A1426] border border-[#D4AF37]/25 text-[11px] font-medium text-[#FAF3E3] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Go
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Legend */}
        <div className="px-4 py-2 border-t border-[#D4AF37]/16 bg-[#160D17]/85 flex items-center justify-between text-[11px] text-[#C6B7A9]">
          <span>
            <kbd className="font-mono text-[#F2D28B]">↑↓</kbd> Navigate &middot;{' '}
            <kbd className="font-mono text-[#F2D28B]">Enter</kbd> Jump
          </span>
          <span className="font-mono tabular-nums">{results.length} destinations</span>
        </div>
      </div>
    </div>
  );
}
