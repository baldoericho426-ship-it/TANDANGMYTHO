import React from 'react';
import {
  ALL_NODES,
  ATTRACTIONS,
  CONCEPT,
  FACILITIES,
  GuideTab,
  MapNode,
  RideId,
} from '../data/parkData';

interface ParkGuideModalProps {
  open: boolean;
  activeTab: GuideTab;
  selectedMapId: string;
  nearestMapId: string;
  onClose: () => void;
  onTabChange: (tab: GuideTab) => void;
  onSelectMapNode: (id: string) => void;
  onFlyToNode: (node: MapNode) => void;
  onEnterPov: (rideId: RideId) => void;
  onOpenFeastMenu: () => void;
  onOpenTicketBooth: () => void;
}

const TABS: { id: GuideTab; label: string }[] = [
  { id: 'map', label: '1. Interactive Map' },
  { id: 'concept', label: '2. Concept & Story' },
  { id: 'rides', label: '3. 5 Mythical Rides' },
  { id: 'facilities', label: '4. Layout & Facilities' },
];

export const ParkGuideModal: React.FC<ParkGuideModalProps> = ({
  open,
  activeTab,
  selectedMapId,
  nearestMapId,
  onClose,
  onTabChange,
  onSelectMapNode,
  onFlyToNode,
  onEnterPov,
  onOpenFeastMenu,
  onOpenTicketBooth,
}) => {
  if (!open) return null;

  const nearNode = ALL_NODES.find((n) => n.id === nearestMapId) || ALL_NODES[0];
  const selNode = ALL_NODES.find((n) => n.id === selectedMapId) || ALL_NODES[0];

  return (
    <div
      id="guide-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-black/78"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-glass relative w-full max-w-5xl max-h-[92vh] rounded-3xl flex flex-col overflow-hidden text-amber-50">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-gold/25 flex items-center justify-between gap-3 bg-maroon-deep/75">
          <div className="min-w-0">
            <h2
              id="guide-title"
              className="font-myth text-sm sm:text-lg font-bold gold-text tracking-wider truncate"
            >
              Tandang Mythos: San Pedro Edition
            </h2>
            <p className="text-[10px] sm:text-xs text-amber-100/75 truncate">
              Interactive Park Map, Concept Proposal, 5 Mythical Rides &amp; Facilities Guide
            </p>
          </div>
          <button
            id="btn-close-guide"
            type="button"
            aria-label="Close Park Guide"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white/5 hover:bg-maroon-light border border-gold/35 flex items-center justify-center text-gold-bright transition shrink-0 cursor-pointer"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Tab Bar */}
        <div
          className="px-3 sm:px-6 py-2.5 border-b border-gold/20 bg-black/25 flex items-center gap-2 overflow-x-auto no-scrollbar"
          role="tablist"
        >
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(t.id)}
                className={
                  active
                    ? 'tab-btn px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border bg-gradient-to-r from-maroon-light to-maroon text-gold-bright border-gold/70 shadow transition cursor-pointer'
                    : 'tab-btn px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border bg-white/5 text-amber-100/80 border-gold/20 hover:text-gold-bright transition cursor-pointer'
                }
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div id="guide-body" className="guide-scroll flex-1 overflow-y-auto p-4 sm:p-6">
          {activeTab === 'map' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 rounded-2xl bg-[#0D2118]/90 border border-gold/35 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px]">
                  <span className="flex items-center gap-2 text-gold-pale font-semibold">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyanbio animate-ping" />
                    Nearest:{' '}
                    <strong id="near-lbl" className="text-gold-bright">
                      {nearNode.name}
                    </strong>
                  </span>
                  <span className="text-[10px] text-amber-100/65">
                    Click any node to preview &amp; fly
                  </span>
                </div>

                <svg
                  viewBox="0 0 600 540"
                  className="w-full h-auto rounded-xl border border-gold/25 bg-[#091812]"
                >
                  <rect
                    x="20"
                    y="18"
                    width="560"
                    height="504"
                    rx="44"
                    fill="#133424"
                    stroke="#D4AF37"
                    strokeOpacity="0.32"
                    strokeWidth="2"
                  />
                  <ellipse
                    cx="105"
                    cy="272"
                    rx="52"
                    ry="28"
                    fill="#1E3C72"
                    stroke="#7EA7E8"
                    strokeOpacity="0.45"
                  />
                  <path
                    d="M418,205 C424,170 498,166 520,204 C538,234 514,278 468,274 C432,270 415,240 418,205Z"
                    fill="#1698B8"
                    opacity="0.86"
                    stroke="#99FCFF"
                  />
                  <g stroke="#D4AF37" strokeOpacity="0.72" strokeLinecap="round" fill="none">
                    <line x1="300" y1="274" x2="300" y2="512" strokeWidth="15" />
                    <line x1="300" y1="274" x2="300" y2="112" strokeWidth="12" />
                    <line x1="300" y1="274" x2="174" y2="126" strokeWidth="9" />
                    <line x1="300" y1="274" x2="110" y2="222" strokeWidth="9" />
                    <line x1="300" y1="274" x2="416" y2="118" strokeWidth="9" />
                    <line x1="300" y1="274" x2="472" y2="218" strokeWidth="9" />
                    <line x1="300" y1="274" x2="462" y2="334" strokeWidth="10" />
                    <line x1="300" y1="274" x2="136" y2="422" strokeWidth="9" />
                    <line x1="300" y1="274" x2="446" y2="442" strokeWidth="9" />
                    <line x1="136" y1="422" x2="194" y2="484" strokeWidth="8" />
                    <line x1="300" y1="274" x2="88" y2="304" strokeWidth="7" />
                    <line x1="446" y1="442" x2="516" y2="398" strokeWidth="7" />
                    <circle
                      cx="300"
                      cy="274"
                      r="74"
                      strokeWidth="11"
                      fill="#2B141A"
                      fillOpacity="0.58"
                    />
                  </g>

                  <g
                    id="svg-pulse"
                    transform={`translate(${nearNode.sx},${nearNode.sy})`}
                    pointerEvents="none"
                  >
                    <circle
                      r="15"
                      fill="none"
                      stroke="#2DF3FF"
                      strokeWidth="2.6"
                      className="svg-pulse"
                    />
                  </g>

                  {ALL_NODES.map((n) => {
                    const isSel = n.id === selNode.id;
                    const isR = !!n.pov;
                    return (
                      <g
                        key={n.id}
                        className="svg-node"
                        transform={`translate(${n.sx},${n.sy})`}
                        onClick={() => onSelectMapNode(n.id)}
                      >
                        <circle
                          r={isR ? 13 : 10}
                          fill="#240A10"
                          stroke={n.color}
                          strokeWidth={isSel ? 3.2 : 2}
                        />
                        <circle r={isR ? 5.2 : 4} fill={n.color} />
                        <rect
                          x="-45"
                          y={isR ? 15 : 13}
                          width="90"
                          height="15"
                          rx="7.5"
                          fill="rgba(16,8,14,0.9)"
                          stroke={isSel ? '#FFD275' : 'rgba(212,175,55,0.45)'}
                        />
                        <text
                          y={isR ? 25.5 : 23.5}
                          textAnchor="middle"
                          fill="#FFF4D4"
                          fontSize="8.4"
                          fontWeight="700"
                        >
                          {n.short}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="lg:col-span-5 space-y-3">
                <div className="rounded-2xl bg-maroon-deep/75 border border-gold/40 p-4 space-y-2.5">
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-forest/80 text-gold-pale border border-gold/35">
                    {selNode.kind}
                  </span>
                  <h3 className="font-myth text-base sm:text-lg font-bold gold-text">
                    {selNode.name}
                  </h3>
                  <p className="text-xs text-amber-50/90 leading-relaxed">{selNode.descTL}</p>
                  <p className="text-[11px] text-amber-100/70 italic leading-relaxed">
                    {selNode.descEN}
                  </p>
                  <div className="pt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onFlyToNode(selNode)}
                      className="flex-1 px-3.5 py-2 rounded-xl bg-gradient-to-r from-gold-bright to-gold text-maroon-deep font-bold text-xs hover:brightness-110 transition cursor-pointer"
                    >
                      Fly to in 3D
                    </button>
                    {selNode.pov && (
                      <button
                        type="button"
                        onClick={() => onEnterPov(selNode.pov!)}
                        className="flex-1 px-3.5 py-2 rounded-xl bg-gradient-to-r from-maroon-light to-maroon border border-gold/65 text-gold-bright font-bold text-xs hover:brightness-110 transition cursor-pointer"
                      >
                        Ride POV
                      </button>
                    )}
                    {selNode.id === 'plaza' && (
                      <button
                        type="button"
                        onClick={onOpenFeastMenu}
                        className="flex-1 px-3.5 py-2 rounded-xl bg-gradient-to-r from-maroon-light to-maroon border border-gold/65 text-gold-bright font-bold text-xs hover:brightness-110 transition cursor-pointer"
                      >
                        Feast Menu
                      </button>
                    )}
                    {selNode.id === 'takilya' && (
                      <button
                        type="button"
                        onClick={onOpenTicketBooth}
                        className="flex-1 px-3.5 py-2 rounded-xl bg-gradient-to-r from-maroon-light to-maroon border border-gold/65 text-gold-bright font-bold text-xs hover:brightness-110 transition cursor-pointer"
                      >
                        Open Ticket Counter
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-forest/35 border border-gold/25 p-3.5 text-[11px] text-amber-100/85 space-y-1.5">
                  <p className="font-bold text-gold-bright uppercase tracking-wider text-[10px]">
                    Sunrise Hub-and-Spoke Legend
                  </p>
                  <p>
                    5 Mythical Rides + 7 Facilities (including Takilya Ticket Booth Plaza &amp; 3
                    Restrooms). Cyan pulse tracks your live 3D camera.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'concept' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-gradient-to-r from-maroon/80 via-maroon-deep/90 to-forest/70 border border-gold/45 p-5">
                <p className="text-[10px] uppercase tracking-[0.2em] text-gold-bright font-bold mb-1">
                  Deliverable 1 · Theme Park Concept Proposal
                </p>
                <h3 className="font-myth text-xl sm:text-2xl font-bold gold-text">{CONCEPT.name}</h3>
                <p className="text-sm sm:text-base text-gold-pale font-semibold mt-2">
                  {CONCEPT.tagTL}
                </p>
                <p className="text-xs text-amber-100/75 italic mt-1">{CONCEPT.tagEN}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white/[0.04] border border-gold/25 p-4 space-y-3">
                  <h4 className="font-myth text-sm font-bold text-gold-bright">
                    Tema ng Parke (Filipino Mythology)
                  </h4>
                  <p className="text-xs text-amber-50/90 leading-relaxed">{CONCEPT.theme}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-gold/15">
                    {CONCEPT.markets.map(([group, desc]) => (
                      <div
                        key={group}
                        className="rounded-xl bg-maroon-deep/65 border border-gold/20 p-2.5"
                      >
                        <p className="text-xs font-bold text-gold-bright">{group}</p>
                        <p className="text-[11px] text-amber-100/75 mt-0.5">{desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-white/[0.04] border border-gold/25 p-4 space-y-3">
                  <h4 className="font-myth text-sm font-bold text-gold-bright">
                    Logo Concept &amp; Brand Palette
                  </h4>
                  <p className="text-xs text-amber-50/90 leading-relaxed">{CONCEPT.logo}</p>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {CONCEPT.palette.map((p) => (
                      <div
                        key={p.hex}
                        className="rounded-xl bg-black/30 border border-gold/25 p-2 text-center"
                      >
                        <div
                          className="w-full h-10 rounded-lg border border-white/20 mb-1.5"
                          style={{ background: p.hex }}
                        />
                        <p className="text-[11px] font-bold text-gold-pale">{p.name}</p>
                        <p className="text-[9px] font-mono text-gold">{p.hex}</p>
                        <p className="text-[9px] text-amber-100/65">{p.role}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-forest/35 border border-gold/35 p-4 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="font-myth text-sm sm:text-base font-bold gold-text">
                    Koneksyon sa Lungsod ng San Pedro
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      const archNode = ALL_NODES.find((n) => n.id === 'arch');
                      if (archNode) onFlyToNode(archNode);
                    }}
                    className="px-3 py-1 rounded-xl bg-maroon-light border border-gold/55 text-gold-bright text-[11px] font-semibold cursor-pointer hover:brightness-110 transition"
                  >
                    Locate Welcome Arch
                  </button>
                </div>
                <p className="text-xs sm:text-sm text-amber-50/90 leading-relaxed">
                  {CONCEPT.connection}
                </p>
              </div>
            </div>
          )}

          {activeTab === 'rides' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white/[0.04] border border-gold/30 overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[560px]">
                  <thead className="bg-maroon/75 text-gold-bright uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="p-3">#</th>
                      <th className="p-3">Ride Name</th>
                      <th className="p-3">Ride Type</th>
                      <th className="p-3">Thrill Level</th>
                      <th className="p-3">Target Riders</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gold/15">
                    {ATTRACTIONS.map((a) => (
                      <tr key={a.id} className="hover:bg-white/[0.03]">
                        <td className="p-3 font-bold text-gold">{a.num}</td>
                        <td className="p-3 font-bold text-gold-pale">{a.name}</td>
                        <td className="p-3 text-amber-100/85">{a.type}</td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-maroon-deep border border-gold/40 text-gold-bright">
                            {a.thrill}
                          </span>
                        </td>
                        <td className="p-3 text-amber-100/80">{a.riders}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ATTRACTIONS.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-2xl bg-maroon-deep/65 border border-gold/30 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-gold-bright uppercase tracking-wider">
                          Ride {a.num} · {a.loc}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-forest text-gold-pale border border-gold/30">
                          {a.thrill}
                        </span>
                      </div>
                      <h4 className="font-myth text-base font-bold gold-text">{a.name}</h4>
                      <p className="text-[11px] font-semibold text-amber-200/90">
                        {a.type} · {a.riders}
                      </p>
                      <p className="text-xs text-amber-50/90 leading-relaxed">{a.descTL}</p>
                      <p className="text-[11px] text-amber-100/70 italic">{a.descEN}</p>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const node = ALL_NODES.find((n) => n.id === a.id);
                          if (node) onFlyToNode(node);
                        }}
                        className="flex-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-gold-bright to-gold text-maroon-deep font-bold text-xs hover:brightness-110 transition cursor-pointer"
                      >
                        Fly to Ride
                      </button>
                      <button
                        type="button"
                        onClick={() => onEnterPov(a.id)}
                        className="flex-1 px-3 py-1.5 rounded-xl bg-maroon-light border border-gold/60 text-gold-bright font-bold text-xs hover:brightness-110 transition cursor-pointer"
                      >
                        Ride POV
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'facilities' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-forest/40 border border-gold/35 p-4 space-y-1.5">
                <p className="text-[10px] uppercase tracking-[0.2em] text-gold-bright font-bold">
                  Deliverable 2 · Layout Strategy
                </p>
                <h3 className="font-myth text-base sm:text-lg font-bold gold-text">
                  Sunrise Hub-and-Spoke Layout
                </h3>
                <p className="text-xs sm:text-sm text-amber-50/90 leading-relaxed">
                  {CONCEPT.layoutNote}
                </p>
              </div>

              <div className="rounded-2xl bg-white/[0.04] border border-gold/30 overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[600px]">
                  <thead className="bg-maroon/75 text-gold-bright uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="p-3">Required Facility</th>
                      <th className="p-3">Name in Park</th>
                      <th className="p-3">Location &amp; Operational Purpose</th>
                      <th className="p-3 text-right">3D Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gold/15">
                    {FACILITIES.map((f) => (
                      <tr key={f.id} className="hover:bg-white/[0.03]">
                        <td className="p-3 font-semibold text-amber-100/85">{f.req}</td>
                        <td className="p-3 font-bold text-gold-pale">{f.name}</td>
                        <td className="p-3 text-amber-50/85">
                          <strong className="text-gold-bright">{f.loc}:</strong> {f.purpose}
                        </td>
                        <td className="p-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {f.id === 'takilya' && (
                              <button
                                type="button"
                                onClick={onOpenTicketBooth}
                                className="px-3 py-1.5 rounded-xl bg-maroon-light border border-gold/60 text-gold-bright font-bold text-[11px] whitespace-nowrap hover:brightness-110 transition cursor-pointer"
                              >
                                Buy Tickets
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const node = ALL_NODES.find((n) => n.id === f.id);
                                if (node) onFlyToNode(node);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-gold-bright to-gold text-maroon-deep font-bold text-[11px] whitespace-nowrap hover:brightness-110 transition cursor-pointer"
                            >
                              Locate in 3D
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
