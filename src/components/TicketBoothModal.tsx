import { useEffect, useState } from 'react';
import {
  formatPhp,
  generatePassSerial,
  IssuedParkPass,
  PAYMENT_METHODS,
  PaymentMethodId,
  TICKET_TIERS,
  TicketTierId,
} from '../data/ticketBoothData';

interface TicketBoothModalProps {
  open: boolean;
  activePass: IssuedParkPass | null;
  onClose: () => void;
  onIssuePass: (pass: IssuedParkPass) => void;
  onEnterPark: () => void;
  onInspectBooth: () => void;
}

export function TicketBoothModal({
  open,
  activePass,
  onClose,
  onIssuePass,
  onEnterPark,
  onInspectBooth,
}: TicketBoothModalProps) {
  const [selectedTierId, setSelectedTierId] = useState<TicketTierId>('day-pass');
  const [quantity, setQuantity] = useState<number>(1);
  const [paymentId, setPaymentId] = useState<PaymentMethodId>('ewallet');
  const [justIssued, setJustIssued] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    setJustIssued(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectedTier = TICKET_TIERS.find((t) => t.id === selectedTierId) || TICKET_TIERS[0];
  const selectedPayment =
    PAYMENT_METHODS.find((m) => m.id === paymentId) || PAYMENT_METHODS[0];
  const totalPhp = selectedTier.pricePhp * quantity;
  const totalGuests = selectedTier.guestsPerUnit * quantity;

  const handlePayAndIssue = () => {
    const now = new Date();
    const issuedAt = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const pass: IssuedParkPass = {
      serial: generatePassSerial(),
      tierId: selectedTier.id,
      tierName: selectedTier.name,
      quantity,
      totalGuests,
      totalPhp,
      paymentLabel: selectedPayment.label,
      issuedAt,
    };
    onIssuePass(pass);
    setJustIssued(true);
  };

  const showReceipt = justIssued && activePass !== null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="takilya-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/78"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-gold/45 bg-[#180a0e] text-amber-50 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-gold/25 flex items-start justify-between gap-4 bg-[#220d13]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-gold-bright/90">
              <span>Main Approach Plaza</span>
              <span aria-hidden="true">·</span>
              <span>Windows 1 &amp; 2</span>
              <span aria-hidden="true">·</span>
              <span>Brass Turnstiles Open</span>
            </div>
            <h2
              id="takilya-modal-title"
              className="font-myth text-lg sm:text-2xl font-bold gold-text mt-1 text-balance"
            >
              Takilya ng San Pedro · Park Ticket Counter
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onInspectBooth}
              className="hidden sm:inline-flex px-3 py-2 rounded-lg border border-gold/35 bg-[#2d1219] hover:bg-maroon-light text-xs font-semibold text-gold-bright transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              View 3D Plaza
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ticket counter"
              className="w-9 h-9 rounded-lg border border-gold/35 bg-[#2d1219] hover:bg-maroon-light text-gold-bright flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {showReceipt && activePass ? (
            <div className="space-y-5">
              {/* Gilded Official Issued Park Pass Stub */}
              <div className="rounded-xl border border-gold/60 bg-[#220e14] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gold/25 pb-4">
                  <div>
                    <p className="text-xs font-semibold text-emerald-300">
                      Turnstile Gate Unlocked · Admitted
                    </p>
                    <h3 className="font-myth text-xl font-bold gold-text mt-0.5">
                      {activePass.tierName}
                    </h3>
                    <p className="text-xs text-amber-100/75 mt-1">
                      Present this pass at any of the 4 brass turnstiles before Tarangkahan ng San
                      Pedro.
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="block text-[11px] text-amber-100/65">Pass Serial</span>
                    <span className="font-mono text-base font-bold text-gold-bright tabular-nums">
                      {activePass.serial}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <span className="block text-amber-100/60">Guests Admitted</span>
                    <span className="mt-0.5 block font-semibold text-amber-50 tabular-nums">
                      {activePass.totalGuests} {activePass.totalGuests === 1 ? 'Guest' : 'Guests'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-amber-100/60">Amount Paid</span>
                    <span className="mt-0.5 block font-semibold text-gold-bright tabular-nums">
                      {formatPhp(activePass.totalPhp)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-amber-100/60">Payment Method</span>
                    <span className="mt-0.5 block font-semibold text-amber-50">
                      {activePass.paymentLabel}
                    </span>
                  </div>
                  <div>
                    <span className="block text-amber-100/60">Issued At</span>
                    <span className="mt-0.5 block font-semibold text-amber-50 tabular-nums">
                      {activePass.issuedAt}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setJustIssued(false)}
                  className="px-4 py-2.5 rounded-lg border border-gold/35 bg-[#251016] hover:bg-maroon-light text-xs font-semibold text-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Buy Another Pass
                </button>
                <button
                  type="button"
                  onClick={onEnterPark}
                  className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-gold-bright via-gold to-[#B98D26] text-maroon-deep text-xs sm:text-sm font-bold hover:brightness-110 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Walk Through Turnstiles &amp; Enter Park
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Active Pass Banner if Returning Visitor */}
              {activePass && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-emerald-400/35 bg-[#12261e] text-xs">
                  <div className="text-emerald-100">
                    <span className="font-semibold text-emerald-300">Active Pass Ready</span>
                    <span className="mx-2 text-emerald-300/60" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums">{activePass.serial}</span>
                    <span className="mx-2 text-emerald-300/60" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      {activePass.tierName} ({activePass.totalGuests}{' '}
                      {activePass.totalGuests === 1 ? 'guest' : 'guests'})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onEnterPark}
                    className="px-3 py-1.5 rounded-lg bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-300/45 text-emerald-100 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Enter Gate Now
                  </button>
                </div>
              )}

              {/* Step 1: Pass Tier Selection */}
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-amber-50">1. Choose Park Pass</h3>
                  <span className="text-xs text-amber-100/65">All prices in Philippine Peso</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {TICKET_TIERS.map((tier) => {
                    const active = tier.id === selectedTierId;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedTierId(tier.id)}
                        className={`text-left p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 cursor-pointer ${
                          active
                            ? 'border-gold bg-[#2a1017] text-amber-50'
                            : 'border-gold/20 bg-[#1e0c11] text-amber-100/80 hover:border-gold/45'
                        }`}
                      >
                        <div>
                          <span className="block font-myth text-sm font-bold text-gold-bright leading-snug">
                            {tier.name}
                          </span>
                          <p className="text-xs text-amber-100/75 mt-1 leading-relaxed">
                            {tier.subtitle}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-gold/15 flex items-baseline justify-between gap-2">
                          <span className="text-lg font-bold text-gold-bright tabular-nums">
                            {formatPhp(tier.pricePhp)}
                          </span>
                          <span className="text-[11px] text-amber-100/65">{tier.unitLabel}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <ul className="pt-1 space-y-1 text-xs text-amber-100/80">
                  {selectedTier.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2">
                      <span className="text-gold-bright font-bold" aria-hidden="true">
                        —
                      </span>
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Step 2: Quantity & Payment Method */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-gold/15">
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-amber-50">
                    2. Quantity ({selectedTier.guestsPerUnit > 1 ? 'Bundles' : 'Guests'})
                  </label>
                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-gold/25 bg-[#1e0c11]">
                    <div className="text-xs text-amber-100/80">
                      <span className="font-semibold text-amber-50 tabular-nums">
                        {totalGuests} {totalGuests === 1 ? 'Guest' : 'Guests'}
                      </span>
                      <span className="mx-1.5 text-amber-100/50" aria-hidden="true">
                        ·
                      </span>
                      <span className="tabular-nums">
                        {quantity} × {formatPhp(selectedTier.pricePhp)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        disabled={quantity <= 1}
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="w-8 h-8 rounded-lg border border-gold/35 bg-[#2a1017] hover:bg-maroon-light disabled:opacity-40 text-gold-bright font-bold text-sm flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        −
                      </button>
                      <span className="w-7 text-center text-sm font-bold text-amber-50 tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        disabled={quantity >= 6}
                        onClick={() => setQuantity((q) => Math.min(6, q + 1))}
                        className="w-8 h-8 rounded-lg border border-gold/35 bg-[#2a1017] hover:bg-maroon-light disabled:opacity-40 text-gold-bright font-bold text-sm flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-sm font-semibold text-amber-50">
                    3. Payment Method
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Payment method"
                    className="grid grid-cols-3 gap-1.5"
                  >
                    {PAYMENT_METHODS.map((pm) => {
                      const active = pm.id === paymentId;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setPaymentId(pm.id)}
                          className={`px-2.5 py-2.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-maroon-light text-gold-bright border-gold/70'
                              : 'bg-[#1e0c11] text-amber-100/75 border-gold/20 hover:border-gold/45 hover:text-gold-bright'
                          }`}
                        >
                          {pm.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-amber-100/65">{selectedPayment.detail}</p>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Checkout Action Bar */}
        {!showReceipt && (
          <div className="px-5 py-4 border-t border-gold/25 bg-[#220d13] flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="block text-[11px] text-amber-100/65">
                Total Due · {totalGuests} {totalGuests === 1 ? 'Guest' : 'Guests'} ·{' '}
                {selectedPayment.label}
              </span>
              <span className="font-myth text-xl font-bold text-gold-bright tabular-nums">
                {formatPhp(totalPhp)}
              </span>
            </div>

            <button
              type="button"
              onClick={handlePayAndIssue}
              className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-gold-bright via-gold to-[#B98D26] text-maroon-deep text-xs sm:text-sm font-bold hover:brightness-110 active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Pay {formatPhp(totalPhp)} &amp; Issue Pass
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
