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
  { id: 'map', label: 'Interactive Map' },
  { id: 'concept', label: 'Concept & Story' },
  { id: 'rides', label: 'Mythical Rides' },
  { id: 'facilities', label: 'Layout & Facilities' },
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#070A16]/76"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="panel-surface relative w-full max-w-5xl max-h-[90vh] rounded-2xl flex flex-col overflow-hidden text-[#FAF3E3]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#D4AF37]/20 flex items-center justify-between gap-3 bg-[#1E0E1A]/90">
          <div className="min-w-0">
            <h2
              id="guide-title"
              className="font-myth text-base sm:text-lg font-semibold text-[#FAF3E3] tracking-wide truncate"
            >
              Tandang Mythos · Park Guide
            </h2>
            <p className="text-xs text-[#C6B7A9] truncate mt-0.5">
              San Pedro Edition — Interactive Map, Concept Proposal, Rides &amp; Facilities
            </p>
          </div>
          <button
            id="btn-close-guide"
            type="button"
            aria-label="Close Park Guide"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-[#2A1320] hover:bg-[#4A1426] border border-[#D4AF37]/28 flex items-center justify-center text-[#C6B7A9] hover:text-[#F2D28B] transition-colors shrink-0 cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Tab Bar */}
        <div
          className="px-5 py-2.5 border-b border-[#D4AF37]/16 bg-[#160D17]/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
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
                className={`px-3 h-8 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#4A1426] text-[#F2D28B] border border-[#D4AF37]/50'
                    : 'text-[#C6B7A9] hover:text-[#FAF3E3] border border-transparent'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div id="guide-body" className="guide-scroll flex-1 overflow-y-auto p-4 sm:p-6">
          {activeTab === 'map' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 rounded-xl bg-[#0F231A] border border-[#D4AF37]/26 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-xs">
                  <span className="text-[#C6B7A9]">
                    Nearest to camera:{' '}
                    <strong id="near-lbl" className="font-semibold text-[#F2D28B]">
                      {nearNode.name}
                    </strong>
                  </span>
                  <span className="text-[11px] text-[#C6B7A9]/75">
                    Select any node to preview &amp; jump
                  </span>
                </div>

                <svg
                  viewBox="0 0 600 540"
                  className="w-full h-auto rounded-lg border border-[#D4AF37]/22 bg-[#0B1913]"
                >
                  <rect
                    x="20"
                    y="18"
                    width="560"
                    height="504"
                    rx="32"
                    fill="#143324"
                    stroke="rgba(212,175,55,0.34)"
                    strokeWidth="1.5"
                  />
                  <ellipse
                    cx="105"
                    cy="272"
                    rx="52"
                    ry="28"
                    fill="#1C3766"
                    stroke="rgba(126,167,232,0.42)"
                  />
                  <path
                    d="M418,205 C424,170 498,166 520,204 C538,234 514,278 468,274 C432,270 415,240 418,205Z"
                    fill="#157A94"
                    stroke="rgba(130,224,238,0.52)"
                  />
                  <g stroke="#D4AF37" strokeOpacity="0.58" strokeLinecap="round" fill="none">
                    <line x1="300" y1="274" x2="300" y2="512" strokeWidth="13" />
                    <line x1="300" y1="274" x2="300" y2="112" strokeWidth="10" />
                    <line x1="300" y1="274" x2="174" y2="126" strokeWidth="8" />
                    <line x1="300" y1="274" x2="110" y2="222" strokeWidth="8" />
                    <line x1="300" y1="274" x2="416" y2="118" strokeWidth="8" />
                    <line x1="300" y1="274" x2="472" y2="218" strokeWidth="8" />
                    <line x1="300" y1="274" x2="462" y2="334" strokeWidth="9" />
                    <line x1="300" y1="274" x2="136" y2="422" strokeWidth="8" />
                    <line x1="300" y1="274" x2="446" y2="442" strokeWidth="8" />
                    <line x1="136" y1="422" x2="194" y2="484" strokeWidth="7" />
                    <line x1="300" y1="274" x2="88" y2="304" strokeWidth="6" />
                    <line x1="446" y1="442" x2="516" y2="398" strokeWidth="6" />
                    <circle
                      cx="300"
                      cy="274"
                      r="74"
                      strokeWidth="10"
                      fill="#2B131C"
                      fillOpacity="0.72"
                    />
                  </g>

                  {/* Static architectural camera-location ring */}
                  <g
                    id="svg-pulse"
                    transform={`translate(${nearNode.sx},${nearNode.sy})`}
                    pointerEvents="none"
                  >
                    <circle
                      r="17"
                      fill="none"
                      stroke="#F2D28B"
                      strokeOpacity="0.88"
                      strokeWidth="1.6"
                      strokeDasharray="4 3"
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
                          r={isR ? 12 : 9.5}
                          fill="#240A10"
                          stroke={isSel ? '#F2D28B' : n.color}
                          strokeWidth={isSel ? 2.6 : 1.8}
                        />
                        <circle r={isR ? 4.5 : 3.5} fill={n.color} />
                        <rect
                          x="-46"
                          y={isR ? 14 : 12}
                          width="92"
                          height="16"
                          rx="4"
                          fill="rgba(26,12,20,0.92)"
                          stroke={isSel ? '#D4AF37' : 'rgba(212,175,55,0.32)'}
                          strokeWidth="1"
                        />
                        <text
                          y={isR ? 25 : 23}
                          textAnchor="middle"
                          fill={isSel ? '#F2D28B' : '#FAF3E3'}
                          fontSize="8.5"
                          fontWeight="600"
                        >
                          {n.short}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="lg:col-span-5 space-y-3.5">
                <div className="rounded-xl bg-[#24111D] border border-[#D4AF37]/25 p-4 space-y-2.5">
                  <span className="block text-[11px] font-mono uppercase tracking-wider text-[#D4AF37]">
                    {selNode.kind}
                  </span>
                  <h3 className="font-myth text-lg font-semibold text-[#FAF3E3]">
                    {selNode.name}
                  </h3>
                  <p className="text-xs text-[#FAF3E3]/90 leading-relaxed">{selNode.descTL}</p>
                  <p className="text-xs text-[#C6B7A9] leading-relaxed">{selNode.descEN}</p>
                  <div className="pt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onFlyToNode(selNode)}
                      className="flex-1 px-3.5 h-9 rounded-lg bg-[#D4AF37] hover:bg-[#F2D28B] text-[#240A10] font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Fly to in 3D
                    </button>
                    {selNode.pov && (
                      <button
                        type="button"
                        onClick={() => onEnterPov(selNode.pov!)}
                        className="flex-1 px-3.5 h-9 rounded-lg bg-[#341525] hover:bg-[#4A1426] border border-[#D4AF37]/30 text-[#FAF3E3] font-medium text-xs transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Ride POV
                      </button>
                    )}
                    {selNode.id === 'plaza' && (
                      <button
                        type="button"
                        onClick={onOpenFeastMenu}
                        className="flex-1 px-3.5 h-9 rounded-lg bg-[#341525] hover:bg-[#4A1426] border border-[#D4AF37]/30 text-[#FAF3E3] font-medium text-xs transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Feast Menu
                      </button>
                    )}
                    {selNode.id === 'takilya' && (
                      <button
                        type="button"
                        onClick={onOpenTicketBooth}
                        className="flex-1 px-3.5 h-9 rounded-lg bg-[#341525] hover:bg-[#4A1426] border border-[#D4AF37]/30 text-[#FAF3E3] font-medium text-xs transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Open Ticket Counter
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-[#13261E] border border-[#D4AF37]/22 p-4 text-xs text-[#C6B7A9] space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F2D28B]">
                    Sunrise Hub-and-Spoke Layout
                  </p>
                  <p className="leading-relaxed">
                    5 Mythical Rides and 7 Facilities (including Takilya Ticket Booth Plaza and 3
                    Restrooms). The dashed gold ring marks the node nearest your active 3D camera.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'concept' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#2A111E] border border-[#D4AF37]/28 p-5">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#D4AF37] mb-1">
                  Deliverable 1 · Theme Park Concept Proposal
                </p>
                <h3 className="font-myth text-xl sm:text-2xl font-semibold text-[#FAF3E3]">
                  {CONCEPT.name}
                </h3>
                <p className="text-sm text-[#F2D28B] font-medium mt-2">{CONCEPT.tagTL}</p>
                <p className="text-xs text-[#C6B7A9] mt-1">{CONCEPT.tagEN}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-[#24111D] border border-[#D4AF37]/20 p-4 space-y-3">
                  <h4 className="font-myth text-sm font-semibold text-[#FAF3E3]">
                    Tema ng Parke (Filipino Mythology)
                  </h4>
                  <p className="text-xs text-[#FAF3E3]/88 leading-relaxed">{CONCEPT.theme}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#D4AF37]/16">
                    {CONCEPT.markets.map(([group, desc]) => (
                      <div
                        key={group}
                        className="rounded-lg bg-[#190D18] border border-[#D4AF37]/18 p-2.5"
                      >
                        <p className="text-xs font-semibold text-[#F2D28B]">{group}</p>
                        <p className="text-[11px] text-[#C6B7A9] mt-0.5 leading-relaxed">{desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-[#24111D] border border-[#D4AF37]/20 p-4 space-y-3">
                  <h4 className="font-myth text-sm font-semibold text-[#FAF3E3]">
                    Logo Concept &amp; Brand Palette
                  </h4>
                  <p className="text-xs text-[#FAF3E3]/88 leading-relaxed">{CONCEPT.logo}</p>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {CONCEPT.palette.map((p) => (
                      <div
                        key={p.hex}
                        className="rounded-lg bg-[#190D18] border border-[#D4AF37]/18 p-2.5 text-center"
                      >
                        <div
                          className="w-full h-9 rounded-md border border-white/15 mb-2"
                          style={{ background: p.hex }}
                        />
                        <p className="text-[11px] font-semibold text-[#FAF3E3]">{p.name}</p>
                        <p className="text-[10px] font-mono text-[#D4AF37] mt-0.5">{p.hex}</p>
                        <p className="text-[10px] text-[#C6B7A9]">{p.role}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#13261E] border border-[#D4AF37]/24 p-4 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="font-myth text-sm sm:text-base font-semibold text-[#FAF3E3]">
                    Koneksyon sa Lungsod ng San Pedro
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      const archNode = ALL_NODES.find((n) => n.id === 'arch');
                      if (archNode) onFlyToNode(archNode);
                    }}
                    className="px-3 h-8 rounded-lg bg-[#341525] hover:bg-[#4A1426] border border-[#D4AF37]/32 text-[#F2D28B] text-xs font-medium cursor-pointer transition-colors"
                  >
                    Locate Welcome Arch
                  </button>
                </div>
                <p className="text-xs sm:text-sm text-[#FAF3E3]/88 leading-relaxed">
                  {CONCEPT.connection}
                </p>
              </div>
            </div>
          )}

          {activeTab === 'rides' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#24111D] border border-[#D4AF37]/22 overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[560px]">
                  <thead className="bg-[#1B0D18] text-[#C6B7A9] uppercase text-[10px] tracking-wider border-b border-[#D4AF37]/18">
                    <tr>
                      <th className="p-3 font-semibold">#</th>
                      <th className="p-3 font-semibold">Ride Name</th>
                      <th className="p-3 font-semibold">Ride Type</th>
                      <th className="p-3 font-semibold">Thrill Level</th>
                      <th className="p-3 font-semibold">Target Riders</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D4AF37]/12">
                    {ATTRACTIONS.map((a) => (
                      <tr key={a.id} className="hover:bg-[#321524]/60">
                        <td className="p-3 font-mono font-semibold text-[#D4AF37] tabular-nums">
                          0{a.num}
                        </td>
                        <td className="p-3 font-semibold text-[#FAF3E3]">{a.name}</td>
                        <td className="p-3 text-[#C6B7A9]">{a.type}</td>
                        <td className="p-3 font-medium text-[#F2D28B]">{a.thrill}</td>
                        <td className="p-3 text-[#C6B7A9]">{a.riders}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {ATTRACTIONS.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl bg-[#24111D] border border-[#D4AF37]/20 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-[#D4AF37]">
                          RIDE 0{a.num} · {a.loc}
                        </span>
                        <span className="font-medium text-[#C6B7A9]">{a.thrill}</span>
                      </div>
                      <h4 className="font-myth text-base font-semibold text-[#FAF3E3]">
                        {a.name}
                      </h4>
                      <p className="text-xs text-[#F2D28B]/90">
                        {a.type} · {a.riders}
                      </p>
                      <p className="text-xs text-[#FAF3E3]/88 leading-relaxed">{a.descTL}</p>
                      <p className="text-[11px] text-[#C6B7A9] leading-relaxed">{a.descEN}</p>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const node = ALL_NODES.find((n) => n.id === a.id);
                          if (node) onFlyToNode(node);
                        }}
                        className="flex-1 h-8 rounded-lg bg-[#D4AF37] hover:bg-[#F2D28B] text-[#240A10] font-semibold text-xs transition-colors cursor-pointer"
                      >
                        Fly to Ride
                      </button>
                      <button
                        type="button"
                        onClick={() => onEnterPov(a.id)}
                        className="flex-1 h-8 rounded-lg bg-[#341525] hover:bg-[#4A1426] border border-[#D4AF37]/30 text-[#FAF3E3] font-medium text-xs transition-colors cursor-pointer"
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
              <div className="rounded-xl bg-[#13261E] border border-[#D4AF37]/24 p-4 space-y-1.5">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#D4AF37]">
                  Deliverable 2 · Layout Strategy
                </p>
                <h3 className="font-myth text-base sm:text-lg font-semibold text-[#FAF3E3]">
                  Sunrise Hub-and-Spoke Layout
                </h3>
                <p className="text-xs sm:text-sm text-[#FAF3E3]/88 leading-relaxed">
                  {CONCEPT.layoutNote}
                </p>
              </div>

              <div className="rounded-xl bg-[#24111D] border border-[#D4AF37]/22 overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[600px]">
                  <thead className="bg-[#1B0D18] text-[#C6B7A9] uppercase text-[10px] tracking-wider border-b border-[#D4AF37]/18">
                    <tr>
                      <th className="p-3 font-semibold">Facility</th>
                      <th className="p-3 font-semibold">Name in Park</th>
                      <th className="p-3 font-semibold">Location &amp; Purpose</th>
                      <th className="p-3 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D4AF37]/12">
                    {FACILITIES.map((f) => (
                      <tr key={f.id} className="hover:bg-[#321524]/60">
                        <td className="p-3 font-medium text-[#C6B7A9]">{f.req}</td>
                        <td className="p-3 font-semibold text-[#FAF3E3]">{f.name}</td>
                        <td className="p-3 text-[#FAF3E3]/84">
                          <strong className="font-semibold text-[#F2D28B]">{f.loc}:</strong>{' '}
                          {f.purpose}
                        </td>
                        <td className="p-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {f.id === 'takilya' && (
                              <button
                                type="button"
                                onClick={onOpenTicketBooth}
                                className="px-2.5 h-8 rounded-lg bg-[#341525] hover:bg-[#4A1426] border border-[#D4AF37]/30 text-[#F2D28B] font-medium text-xs whitespace-nowrap transition-colors cursor-pointer"
                              >
                                Tickets
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const node = ALL_NODES.find((n) => n.id === f.id);
                                if (node) onFlyToNode(node);
                              }}
                              className="px-2.5 h-8 rounded-lg bg-[#D4AF37] hover:bg-[#F2D28B] text-[#240A10] font-semibold text-xs whitespace-nowrap transition-colors cursor-pointer"
                            >
                              Locate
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
