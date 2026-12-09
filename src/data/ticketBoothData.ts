export type TicketTierId = 'day-pass' | 'barkada-pack' | 'vip-susi';

export type PaymentMethodId = 'cash' | 'ewallet' | 'card';

export interface TicketTier {
  id: TicketTierId;
  name: string;
  subtitle: string;
  pricePhp: number;
  unitLabel: string;
  guestsPerUnit: number;
  perks: string[];
}

export interface PaymentMethodOption {
  id: PaymentMethodId;
  label: string;
  detail: string;
}

export interface IssuedParkPass {
  serial: string;
  tierId: TicketTierId;
  tierName: string;
  quantity: number;
  totalGuests: number;
  totalPhp: number;
  paymentLabel: string;
  issuedAt: string;
}

export const TICKET_TIERS: TicketTier[] = [
  {
    id: 'day-pass',
    name: 'General Admission Day Pass',
    subtitle: 'Full access to all 5 Mythical Rides & Twilight Plaza',
    pricePhp: 450,
    unitLabel: 'per guest',
    guestsPerUnit: 1,
    perks: [
      'Unlimited access to Sarimanok, Bakunawa, Gintong Susi, Diwata & Carousel',
      'Full access to Dap-ay Feast Hall & Sunrise Hub Courtyard',
    ],
  },
  {
    id: 'barkada-pack',
    name: 'Barkada 4-Pack Bundle',
    subtitle: 'Group savings pass for 4 guests with Agimat discount',
    pricePhp: 1550,
    unitLabel: 'per bundle of 4',
    guestsPerUnit: 4,
    perks: [
      'Admits 4 guests together through the brass turnstile lanes',
      '10% souvenir voucher at Tindahan ng Agimat before South Exit',
    ],
  },
  {
    id: 'vip-susi',
    name: 'Gintong Susi VIP Express',
    subtitle: 'Priority ride boarding & commemorative Golden Key pass',
    pricePhp: 850,
    unitLabel: 'per guest',
    guestsPerUnit: 1,
    perks: [
      'Express boarding privileges on all 5 attractions',
      'Commemorative Gintong Susi lanyard & twilight lantern pass',
    ],
  },
];

export const PAYMENT_METHODS: PaymentMethodOption[] = [
  { id: 'cash', label: 'Cash', detail: 'Pay Philippine Pesos directly at Takilya counter' },
  { id: 'ewallet', label: 'GCash / Maya', detail: 'Instant QR tap at window scanner' },
  { id: 'card', label: 'Card', detail: 'Tap Visa, Mastercard, or BancNet' },
];

export function formatPhp(amount: number): string {
  return `₱${amount.toLocaleString('en-PH')}`;
}

export function generatePassSerial(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const a = chars[Math.floor(Math.random() * chars.length)];
  const b = chars[Math.floor(Math.random() * chars.length)];
  return `TM-SP-${num}${a}${b}`;
}
