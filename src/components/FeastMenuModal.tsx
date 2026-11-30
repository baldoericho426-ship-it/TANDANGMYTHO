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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#070A16]/76"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="panel-surface w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl text-[#FAF3E3] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#D4AF37]/20 flex items-start justify-between gap-4 bg-[#1E0E1A]/90">
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#D4AF37]">
              Central Plaza · Filipino Heritage Dining Court
            </p>
            <h2
              id="feast-menu-title"
              className="font-myth text-lg sm:text-xl font-semibold text-[#FAF3E3] mt-0.5 text-balance"
            >
              Dap-ay Feast Hall Menu
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feast menu"
            className="w-9 h-9 rounded-lg border border-[#D4AF37]/28 bg-[#2A1320] hover:bg-[#4A1426] text-[#C6B7A9] hover:text-[#F2D28B] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* 3D Camera Inspection Shortcuts + Category Tabs */}
        <div className="px-5 py-3 border-b border-[#D4AF37]/16 bg-[#160D17]/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#C6B7A9]">
              Inspect 3D feast stalls and courtyard tables:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.values(FEAST_VIEWPOINTS) as FeastViewpoint[]).map((vp) => (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => onFocusViewpoint(vp)}
                  className="px-3 h-8 rounded-lg text-xs font-medium bg-[#2E1422] hover:bg-[#D4AF37] text-[#F2D28B] hover:text-[#240A10] border border-[#D4AF37]/30 hover:border-[#D4AF37] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {vp.label}
                </button>
              ))}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filipino food categories"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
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
                  className={`px-3 h-8 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#4A1426] text-[#F2D28B] border border-[#D4AF37]/50'
                      : 'text-[#C6B7A9] hover:text-[#FAF3E3] border border-transparent'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Menu Grid */}
        <div className="p-5 overflow-y-auto guide-scroll grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredItems.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-[#D4AF37]/20 bg-[#24111D] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-myth text-sm sm:text-base font-semibold text-[#FAF3E3]">
                    {item.nameTL}
                  </h3>
                  <span className="font-mono text-sm font-semibold text-[#F2D28B] tabular-nums shrink-0">
                    &#8369;{item.pricePhp.toLocaleString('en-PH')}
                  </span>
                </div>
                <p className="text-xs font-medium text-[#D4AF37]">{item.nameEN}</p>
                <p className="text-xs text-[#C6B7A9] leading-relaxed">{item.description}</p>
              </div>

              <div className="pt-2.5 border-t border-[#D4AF37]/16 flex items-center justify-between gap-2 text-xs text-[#C6B7A9]">
                <span className="truncate">
                  {item.station} · {item.serving}
                </span>
                <button
                  type="button"
                  onClick={() => handleInspect(item.viewpoint)}
                  className="text-xs font-medium text-[#F2D28B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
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
