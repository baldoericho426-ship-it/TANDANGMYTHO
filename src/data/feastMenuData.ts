export type FeastCategoryId =
  | 'all'
  | 'lechon_inasal'
  | 'pancit_lumpia'
  | 'palayok'
  | 'boodle'
  | 'merienda';

export type FeastViewpointId = 'west_stall' | 'east_stall' | 'courtyard' | 'rooftop';

export interface FeastViewpoint {
  id: FeastViewpointId;
  label: string;
  subtitle: string;
  pos: [number, number, number];
  tgt: [number, number, number];
}

export interface FeastMenuItem {
  id: string;
  category: Exclude<FeastCategoryId, 'all'>;
  station: string;
  nameTL: string;
  nameEN: string;
  description: string;
  serving: string;
  pricePhp: number;
  viewpoint: FeastViewpointId;
}

export const FEAST_CATEGORIES: { id: FeastCategoryId; label: string }[] = [
  { id: 'all', label: 'All Dishes' },
  { id: 'lechon_inasal', label: 'Lechon & Grill' },
  { id: 'pancit_lumpia', label: 'Bilao & Lumpia' },
  { id: 'palayok', label: 'Palayok Classics' },
  { id: 'boodle', label: 'Kamayan Boodle' },
  { id: 'merienda', label: 'Halo-Halo & Kakanin' },
];

export const FEAST_VIEWPOINTS: Record<FeastViewpointId, FeastViewpoint> = {
  west_stall: {
    id: 'west_stall',
    label: 'Inspect Lechon & Grill Bay',
    subtitle: 'NW Saffron Marquee · Ihawan & Lechon Kitchen',
    pos: [-3.4, 2.55, 1.35],
    tgt: [-3.7, 1.45, -3.15],
  },
  east_stall: {
    id: 'east_stall',
    label: 'Inspect Palayok & Halo-Halo Bay',
    subtitle: 'NE Cream-Gold Marquee · Palayok & Merienda Kitchen',
    pos: [3.4, 2.55, 1.35],
    tgt: [3.7, 1.45, -3.15],
  },
  courtyard: {
    id: 'courtyard',
    label: 'Sunrise Crest Fiesta Market',
    subtitle: 'Copper-Terracotta Sunburst, 6 Palengke Stalls & Centered Courtyard',
    pos: [0.0, 4.9, 16.5],
    tgt: [0.0, 3.6, 0.5],
  },
  rooftop: {
    id: 'rooftop',
    label: 'Explore Sunrise Crest Mezzanine',
    subtitle: 'U-Shaped Viewing Deck, Sunset Bar, Copper Crest & Stairs',
    pos: [-9.8, 7.8, 9.6],
    tgt: [0.0, 4.8, 0.8],
  },
};

export const FEAST_MENU_ITEMS: FeastMenuItem[] = [
  {
    id: 'lechon-baboy',
    category: 'lechon_inasal',
    station: 'West Veranda Ihawan',
    nameTL: 'Lechon Baboy sa Uling',
    nameEN: 'Slow-Roasted Crispy Whole Lechon Platter',
    description:
      'Spit-roasted over glowing hardwood charcoal until mahogany-crisp, served with garlic liver sarsa and pickled atchara.',
    serving: 'Good for 3–4',
    pricePhp: 540,
    viewpoint: 'west_stall',
  },
  {
    id: 'chicken-inasal',
    category: 'lechon_inasal',
    station: 'West Veranda Ihawan',
    nameTL: 'Chicken Inasal Pecho & Paa',
    nameEN: 'Charcoal-Grilled Annatto Chicken Inasal',
    description:
      'Marinated in calamansi, lemongrass, and ginger, basted with vibrant atsuete oil over hot coals with garlic rice.',
    serving: 'Solo Fiesta Meal',
    pricePhp: 235,
    viewpoint: 'west_stall',
  },
  {
    id: 'pancit-bilao',
    category: 'pancit_lumpia',
    station: 'East Veranda Buffet',
    nameTL: 'Espesyal na Pancit Bilao',
    nameEN: 'Fiesta Canton-Bihon Noodle Bilao',
    description:
      'Woven bamboo bilao lined with fresh banana leaf, brimming with wok-tossed noodles, crisp vegetables, pork, and calamansi.',
    serving: 'Family Bilao · 4–6',
    pricePhp: 460,
    viewpoint: 'east_stall',
  },
  {
    id: 'lumpiang-shanghai',
    category: 'pancit_lumpia',
    station: 'East Veranda Buffet',
    nameTL: 'Lumpiang Shanghai',
    nameEN: 'Golden Crispy Spring Roll Platter',
    description:
      'Hand-rolled seasoned pork and minced carrot spring rolls fried golden-crisp and served with sweet-chili banana dipping sauce.',
    serving: '16 Pieces',
    pricePhp: 265,
    viewpoint: 'east_stall',
  },
  {
    id: 'sinigang-palayok',
    category: 'palayok',
    station: 'East Veranda Palayok',
    nameTL: 'Sinigang na Baboy sa Palayok',
    nameEN: 'Tamarind Pork & Shrimp Clay-Pot Stew',
    description:
      'Simmered hot in an earthen terracotta palayok with ripe tamarind broth, tender pork ribs, kangkong, okra, and tomatoes.',
    serving: 'Clay Pot · 3–4',
    pricePhp: 420,
    viewpoint: 'east_stall',
  },
  {
    id: 'adobo-palayok',
    category: 'palayok',
    station: 'East Veranda Palayok',
    nameTL: 'Adobong Manok at Baboy',
    nameEN: 'Heritage Clay-Pot Braised Adobo',
    description:
      'Slow-braised in cane vinegar, soy glaze, cracked peppercorns, toasted garlic, and bay leaves, finished with farm eggs.',
    serving: 'Clay Pot · 2–3',
    pricePhp: 360,
    viewpoint: 'east_stall',
  },
  {
    id: 'kamayan-boodle',
    category: 'boodle',
    station: 'Open Courtyard Tables',
    nameTL: 'Dap-ay Kamayan Boodle Fight',
    nameEN: 'Grand Banana-Leaf Feast Spread',
    description:
      'Communal banana-leaf spread piled with steamed white rice, crispy lechon slices, inasal skewers, salted duck egg, tomatoes, and spiced vinegar.',
    serving: 'Barkada · 5–6',
    pricePhp: 1290,
    viewpoint: 'courtyard',
  },
  {
    id: 'halo-halo',
    category: 'merienda',
    station: 'East Merienda Bar',
    nameTL: 'Espesyal na Halo-Halo',
    nameEN: 'Ube & Leche Flan Shaved-Ice Parfait',
    description:
      'Tall chilled glass layered with sweet beans, macapuno, sago, gulaman, finely shaved ice, evaporated milk, creamy ube halaya, and caramel leche flan.',
    serving: 'Tall Parfait Glass',
    pricePhp: 185,
    viewpoint: 'east_stall',
  },
  {
    id: 'bibingka-kakanin',
    category: 'merienda',
    station: 'East Merienda Bar',
    nameTL: 'Bibingka at Puto Bumbong',
    nameEN: 'Laguna Clay-Baked Bibingka & Kakanin Tray',
    description:
      'Charcoal-baked rice cake on toasted banana leaf glazed with butter, grated coconut, and salted egg beside violet puto bumbong and kutsinta.',
    serving: 'Fiesta Dessert Tray',
    pricePhp: 210,
    viewpoint: 'east_stall',
  },
];
