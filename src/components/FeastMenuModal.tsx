import { useEffect, useState } from 'react';
import {
  FEAST_CATEGORIES,
  FEAST_MENU_ITEMS,
  FEAST_VIEWPOINTS,
  FeastCategoryId,
  FeastViewpoint,
  FeastViewpointId,
} from '../data/feastMenuData';

interface FeastMenuModalProps {
  open: boolean;
  onClose: () => void;
  onFocusViewpoint: (viewpoint: FeastViewpoint) => void;
}

export function FeastMenuModal({ open, onClose, onFocusViewpoint }: FeastMenuModalProps) {
  const [category, setCategory] = useState<FeastCategoryId>('all');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filteredItems =
    category === 'all'
      ? FEAST_MENU_ITEMS
      : FEAST_MENU_ITEMS.filter((item) => item.category === category);

  const handleInspect = (vpId: FeastViewpointId) => {
    onFocusViewpoint(FEAST_VIEWPOINTS[vpId]);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="feast-menu-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-gold/45 bg-[#180a0e] text-amber-50 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-gold/25 flex items-start justify-between gap-4 bg-[#220d13]">
          <div className="min-w-0">
            <p className="text-xs text-gold-bright/90 tracking-wide">
              Central Plaza · Filipino Heritage Dining Court
            </p>
            <h2
              id="feast-menu-title"
              className="font-myth text-lg sm:text-2xl font-bold gold-text mt-0.5 text-balance"
            >
              Dap-ay Feast Hall Menu
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feast menu"
            className="w-9 h-9 rounded-lg border border-gold/35 bg-[#2d1219] hover:bg-maroon-light text-gold-bright flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* 3D Camera Inspection Shortcuts + Category Tabs */}
        <div className="px-5 py-3 border-b border-gold/15 bg-[#1d0c11] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-amber-100/75">
              Inspect 3D feast stalls and courtyard tables up close:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {(Object.values(FEAST_VIEWPOINTS) as FeastViewpoint[]).map((vp) => (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => onFocusViewpoint(vp)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-gold-bright to-gold text-maroon-deep hover:brightness-110 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {vp.label}
                </button>
              ))}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filipino food categories"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            {FEAST_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-maroon-light text-gold-bright border border-gold/65'
                      : 'bg-[#251016] text-amber-100/75 border border-gold/15 hover:text-gold-bright hover:border-gold/35'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Menu Grid */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredItems.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-gold/20 bg-[#210d13] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-myth text-sm sm:text-base font-bold text-gold-pale">
                    {item.nameTL}
                  </h3>
                  <span className="font-mono text-sm font-bold text-gold-bright tabular-nums shrink-0">
                    ₱{item.pricePhp.toLocaleString('en-PH')}
                  </span>
                </div>
                <p className="text-xs font-medium text-amber-200/85">
                  {item.nameEN}
                </p>
                <p className="text-xs text-amber-50/75 leading-relaxed">
                  {item.description}
                </p>
              </div>

              <div className="pt-2.5 border-t border-gold/15 flex items-center justify-between gap-2 text-xs text-amber-100/65">
                <span className="truncate">
                  {item.station} · {item.serving}
                </span>
                <button
                  type="button"
                  onClick={() => handleInspect(item.viewpoint)}
                  className="text-xs font-semibold text-gold-bright hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  View in 3D
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
