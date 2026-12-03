export type Vec3Tuple = [number, number, number];

export type RideId = 'sarimanok' | 'bakunawa' | 'gintongsusi' | 'diwata' | 'carousel';

export type NavMode = 'scroll' | 'explore' | 'walk' | 'pov';

export type GuideTab = 'map' | 'concept' | 'rides' | 'facilities';

export interface PaletteColor {
  name: string;
  hex: string;
  role: string;
}

export interface ConceptData {
  name: string;
  tagTL: string;
  tagEN: string;
  theme: string;
  markets: [string, string][];
  logo: string;
  palette: PaletteColor[];
  connection: string;
  layoutNote: string;
}

export interface AttractionData {
  id: RideId;
  num: number;
  name: string;
  short: string;
  type: string;
  thrill: string;
  riders: string;
  loc: string;
  color: string;
  sx: number;
  sy: number;
  world: Vec3Tuple;
  pin: Vec3Tuple;
  viewPos: Vec3Tuple;
  viewTgt: Vec3Tuple;
  descTL: string;
  descEN: string;
}

export interface FacilityData {
  id: string;
  req: string;
  name: string;
  short: string;
  loc: string;
  color: string;
  sx: number;
  sy: number;
  world: Vec3Tuple;
  pin: Vec3Tuple | null;
  viewPos: Vec3Tuple;
  viewTgt: Vec3Tuple;
  purpose: string;
  en: string;
}

export interface MapNode {
  id: string;
  name: string;
  short: string;
  kind: string;
  color: string;
  sx: number;
  sy: number;
  world: Vec3Tuple;
  pin: Vec3Tuple | null;
  viewPos: Vec3Tuple;
  viewTgt: Vec3Tuple;
  pov: RideId | null;
  descTL: string;
  descEN: string;
}

export interface TourStop {
  short: string;
  tag: string;
  title: string;
  pov: RideId | null;
  pos: Vec3Tuple;
  tgt: Vec3Tuple;
  tl: string;
  en: string;
}

export interface LoreCardState {
  badge: string;
  tag: string;
  title: string;
  tl: string;
  en: string;
  pov: RideId | null;
  nav: boolean;
}

export const CONCEPT: ConceptData = {
  name: 'Tandang Mythos (San Pedro Edition)',
  tagTL: '"Buksan ang tarangkahan ng alamat at liparin ang saya sa tahanan ng Gintong Tandang!"',
  tagEN: '"Unlock the gateway to Philippine legends and soar into mythical adventure!"',
  theme:
    'Filipino Mythology — Isang mahiwagang kaharian na hango sa Kambal na Tandang, Gintong Susi, at Sampaguita sa sikat na Welcome Arch ng San Pedro, pinagsama sa mga alamat ng Pilipinas tulad ng Sarimanok, Bakunawa, at mga Diwata.',
  markets: [
    ['Pamilya', 'Weekend bonding, Dap-ay Feast Hall dining, at pampamilyang rides tulad ng Grand Carousel at River Rapids.'],
    ['Barkada & Gen Z', 'Thrill-seekers para sa Bakunawa Coaster, Sarimanok Flying Coaster, Drop Tower, at twilight photo spots.'],
    ['School Field Trips', 'Educational Philippine folklore & San Pedro cultural heritage immersion.'],
    ['Local & Foreign Tourists', 'World-class showcase ng mitolohiyang Pilipino sa Gateway to Laguna.'],
  ],
  logo:
    'Isang matikas na Gintong Tandang na nakabuka ang makukulay na pakpak (inspired by Sarimanok), may dalawang gintong susi sa ilalim, at nakapalibot ang puting bulaklak ng sampaguita.',
  palette: [
    { name: 'Royal Maroon', hex: '#6B1426', role: 'Heritage & Pavilions' },
    { name: 'Antique Gold', hex: '#D4AF37', role: 'Gintong Susi & Sun' },
    { name: 'Forest Green', hex: '#1B4332', role: 'Valley & Sampaguita' },
  ],
  connection:
    'Ang arko ng San Pedro ay kilala sa dalawang tandang (rooster) at gintong susi na sumisimbolo kay San Pedro Apostol at sa lungsod bilang Gateway to Laguna. Sa Tandang Mythos, binibigyan ng malikhaing buhay ang mga simbolong ito sa mundo ng mitolohiyang Pilipino: ang Kambal na Tandang ang nagsisilbing tagapagbantay ng tarangkahan at ng Gintong Susi na nagbubukas ng lagusan patungo sa kaharian ng mga alamat.',
  layoutNote:
    'Gumagamit ang parke ng Sunrise Hub-and-Spoke Layout kung saan nasa gitna ang Central Plaza at kumakalat ang mga daan patungo sa limang rides tulad ng sinag ng araw. Tinitiyak ng disenyong ito ang maayos na crowd flow, madaling paghahanap ng mga pasilidad, mabilis na pag-responde ng first aid, at mataas na benta ng souvenirs bago lumabas ang mga bisita.',
};

export const ATTRACTIONS: AttractionData[] = [
  {
    id: 'sarimanok',
    num: 1,
    name: 'Lipad ng Sarimanok',
    short: 'R1: Sarimanok',
    type: 'Suspended Flying Coaster',
    thrill: 'High',
    riders: 'Barkada, Teens, Thrill-seekers',
    loc: 'Top Left Wing (Thrill Zone)',
    color: '#F5CB5C',
    sx: 174,
    sy: 126,
    world: [-24, 20, -28],
    pin: [-24, 26.5, -28],
    viewPos: [-8, 26.5, -8],
    viewTgt: [-24, 20, -28],
    descTL:
      'Sasakay ang mga bisita sa nakabiting upuan na nagbibigay ng pakiramdam na parang lumilipad sa likod ng mahiwagang Tandang at Sarimanok. Dumadaan ang riles sa ibabaw ng mga makukulay na puno at palamuti sa itaas ng Sunrise Hub.',
    descEN:
      'Elevated pale-gold curved monorail on slender white pillars sweeping above the misty hills with 4 swinging Sarimanok carriages.',
  },
  {
    id: 'bakunawa',
    num: 2,
    name: 'Tilaok Laban sa Bakunawa',
    short: 'R2: Bakunawa',
    type: 'Indoor/Outdoor Roller Coaster',
    thrill: 'Extreme',
    riders: 'Barkada, Adrenaline Junkies',
    loc: 'Left Wing (Thrill Zone)',
    color: '#FF6B2B',
    sx: 110,
    sy: 222,
    world: [-34, 8, -4],
    pin: [-34, 18.2, -4],
    viewPos: [-14, 16, 17],
    viewTgt: [-34, 8.2, -4],
    descTL:
      'Isang mabilis na roller coaster na may madilim na tunnel at matinding pagliko. Tutulungan ng mga sakay ang Gintong Tandang na makarating sa tuktok upang tumilaok at gisingin ang araw bago ito lamunin ni Bakunawa.',
    descEN:
      'Fiery-orange illuminated coaster with sweeping hills, a full central vertical loop above the twilight lake, and a red-eyed Bakunawa cavern.',
  },
  {
    id: 'gintongsusi',
    num: 3,
    name: 'Tore ng Gintong Susi',
    short: 'R3: Gintong Susi',
    type: 'Drop Tower',
    thrill: 'High',
    riders: 'Teens, Adults',
    loc: 'Top Right Wing (Thrill Zone)',
    color: '#FFE58F',
    sx: 416,
    sy: 118,
    world: [16, 18, -34],
    pin: [16, 45.4, -34],
    viewPos: [0, 23, -8],
    viewTgt: [16, 19, -34],
    descTL:
      'Isang mataas na tore na hinulma mula sa disenyo ng gintong susi sa Welcome Arch ng San Pedro. Dahan-dahang iaakyat hanggang tuktok kung saan matatanaw ang buong parke bago biglang ihulog pababa.',
    descEN:
      '38-meter illuminated tubular steel gyro-drop tower with warm-gold mast lighting, visible copper magnetic brakes, a grounded loading pavilion, and a single upright Golden Skeleton Key crown.',
  },
  {
    id: 'diwata',
    num: 4,
    name: 'Agos ng Diwata at Sampaguita',
    short: 'R4: Diwata Rapids',
    type: 'River Rapids / Water Ride',
    thrill: 'Moderate',
    riders: 'Pamilya, Barkada',
    loc: 'Upper Right Wing (Nature & Water Zone)',
    color: '#2DF3FF',
    sx: 472,
    sy: 218,
    world: [34, 4, -14],
    pin: [34, 13.5, -14],
    viewPos: [16, 17, 6],
    viewTgt: [34, 4.5, -14],
    descTL:
      'Pampamilyang water raft ride na nagbibigay ng preskong karanasan. Babagtasin ng bilog na balsa ang mabilis na agos na napapalibutan ng nagliliwanag na puting sampaguita at kuweba ng mga diwata ng tubig.',
    descEN:
      'Bioluminescent cyan river rapids with 3 cascading waterfalls, mist spray, 3 glowing purple/emerald/gold Diwata caves, and giant Sampaguita blossoms.',
  },
  {
    id: 'carousel',
    num: 5,
    name: 'Karwahe ng Kambal na Tandang',
    short: 'R5: Carousel',
    type: 'Grand Mythical Carousel',
    thrill: 'Mild / Family',
    riders: 'Mga Bata, Pamilya, Seniors',
    loc: 'Lower Right Wing (Family Zone)',
    color: '#FF9E64',
    sx: 462,
    sy: 334,
    world: [26, 4.5, 14],
    pin: [26, 13.5, 14],
    viewPos: [11, 11, 29],
    viewTgt: [26, 4.5, 14],
    descTL:
      'Pampamilyang carousel na pinangungunahan ng Kambal na Gintong Tandang kasama ang marangal na Tikbalang, Batang Bakunawa, hiyas na Sarimanok, kumikinang na Ibong Adarna, at dalawang maharlikang karwahe na gawa sa antik na ginto at pelus na maroon.',
    descEN:
      'Royal Maroon & Antique Cream double-lit carousel led by the Twin Golden Roosters alongside a Philippine mythical menagerie—Noble Tikbalang, Baby Bakunawa, Jeweled Sarimanok, Radiant Ibong Adarna, and two family royal carriages—crafted in unified antique gold and royal maroon velvet.',
  },
];

export const FACILITIES: FacilityData[] = [
  {
    id: 'takilya',
    req: 'Ticket Booth & Turnstiles',
    name: 'Takilya ng San Pedro (Ticket Booth)',
    short: 'Ticket Booth',
    loc: 'South Approach Forecourt (Before Entrance Arch)',
    color: '#F5CB5C',
    sx: 300,
    sy: 512,
    world: [0, 3.2, 55.2],
    pin: [0, 6.8, 55.2],
    viewPos: [10.5, 6.8, 67.5],
    viewTgt: [0, 2.8, 53.5],
    purpose:
      'Dalawang Bahay-na-Bato ticket kiosk bago ang arko kung saan pumipila at nagbabayad ang mga bisita bago dumaan sa brass turnstiles.',
    en: 'Twin Bahay-na-Bato ticket kiosks with uniformed cashiers, rate boards, velvet-rope queues, and 4 mechanical brass turnstiles before the entrance arch.',
  },
  {
    id: 'arch',
    req: 'Main Entrance Landmark',
    name: 'Tarangkahan ng San Pedro',
    short: 'Entrance Arch',
    loc: 'Bottom Center',
    color: '#FFF2C9',
    sx: 300,
    sy: 472,
    world: [0, 5, 44],
    pin: [0, 14.2, 44],
    viewPos: [8, 11.5, 66],
    viewTgt: [0, 5.5, 44],
    purpose:
      'Hango mismo sa Welcome Arch ng San Pedro na may kambal na tandang; pangunahing tarangkahan kasunod ng Takilya ticket plaza.',
    en: 'San Pedro Welcome Arch guarded by twin sculpted white roosters (Kambal na Tandang) and illuminated golden keys.',
  },
  {
    id: 'klinika',
    req: 'First Aid / Info Booth',
    name: 'Klinika ng Babaylan & Info Hub',
    short: 'Klinika & Info',
    loc: 'Bottom Right',
    color: '#FB7185',
    sx: 446,
    sy: 442,
    world: [28, 2.5, 33],
    pin: [28, 7.2, 33],
    viewPos: [14, 9.5, 45],
    viewTgt: [28, 2.5, 33],
    purpose:
      'Nakapuwesto malapit sa entrance para sa agarang serbisyong medikal, lost-and-found, at gabay sa mga bisita.',
    en: 'Warm-lit medical first-aid pavilion, lost-and-found desk, and visitor info booth near the entrance.',
  },
  {
    id: 'plaza',
    req: 'Food Court',
    name: 'Dap-ay Feast Hall',
    short: 'Dap-ay Plaza',
    loc: 'Central Plaza (Center Hub)',
    color: '#FFCE73',
    sx: 300,
    sy: 274,
    world: [0, 3.5, 0],
    pin: [0, 11.8, 5.95],
    viewPos: [0.0, 5.4, 17.5],
    viewTgt: [0.0, 3.9, 0.5],
    purpose:
      'Dalawang-palapag na "Sunrise Crest" festival market na may 11-blade copper-terracotta sunburst crown, makukulay na fiesta banderitas, 6 nagliliwanag na palengke stalls na may nagtitinda, at bukas na U-shaped mezzanine viewing deck na may Sunset Bar.',
    en: 'Two-tier "Sunrise Crest" festival market centered in the plaza, crowned by a front-center 11-blade copper-terracotta sunburst fan, slatted-wood and standing-seam copper wing canopies, fiesta banderitas, 6 open-front palengke stalls, and a walkable U-shaped viewing mezzanine.',
  },
  {
    id: 'sari',
    req: 'Official Park Mascot',
    name: 'Sari · Little Sarimanok',
    short: 'Meet Sari!',
    loc: 'Welcome Arch Court (NE Meet & Greet)',
    color: '#20D3C2',
    sx: 336,
    sy: 448,
    world: [5.9, 1.48, 39.6],
    pin: [5.9, 3.2, 39.6],
    viewPos: [1.4, 2.25, 41.0],
    viewTgt: [5.9, 1.38, 39.6],
    purpose:
      'Opisyal na batang Sarimanok mascot ng Tandang Mythos sa Welcome Arch Court na nakasuot ng habing Maranao scarf at gintong susi ng San Pedro — handang kumaway at makipag-picture sa mga bisita!',
    en: 'Official young Sarimanok mascot of Tandang Mythos greeting guests inside the Tarangkahan Welcome Arch Court wearing a woven Maranao okir scarf and miniature Golden Key of San Pedro — click or walk up and press E to say hi!',
  },
  {
    id: 'agimat',
    req: 'Souvenir Shop',
    name: 'Tindahan ng Agimat',
    short: 'Agimat Shop',
    loc: 'Bottom Left (Beside Exit)',
    color: '#D4AF37',
    sx: 136,
    sy: 422,
    world: [-28, 2.5, 33],
    pin: [-28, 7.6, 33],
    viewPos: [-14, 9.5, 45],
    viewTgt: [-28, 2.5, 33],
    purpose:
      'Estratehikong nakadikit sa labasan upang mapadaan ang mga bisita bago umuwi para sa mga keychain, t-shirt, at agimat souvenirs.',
    en: 'Warm glowing souvenir shop with striped awning strategically placed beside the South Exit Gate.',
  },
  {
    id: 'restrooms',
    req: 'Restrooms',
    name: 'Main & Extra Restrooms (3 Units)',
    short: 'WC Main',
    loc: 'Central Plaza, Left Wing, & Right Wing',
    color: '#38BDF8',
    sx: 374,
    sy: 288,
    world: [17.2, 1.5, 3.4],
    pin: null,
    viewPos: [7.5, 8.5, 11.5],
    viewTgt: [17.2, 1.5, 3.4],
    purpose:
      'Tatlong estratehikong lokasyon upang hindi na kailangang maglakad nang malayo mula sa anumang ride.',
    en: 'Three compact restroom pavilions placed at Central Plaza, Left Wing, and Right Wing.',
  },
  {
    id: 'exit',
    req: 'Exit',
    name: 'South Exit Gate',
    short: 'South Exit',
    loc: 'Bottom Left',
    color: '#A3E635',
    sx: 194,
    sy: 484,
    world: [-22, 2, 42],
    pin: null,
    viewPos: [-12, 9.5, 56],
    viewTgt: [-22, 2.2, 42],
    purpose:
      'Hiwalay sa Entrance upang maiwasan ang pagsisikip ng tao sa pagpasok at paglabas ng parke.',
    en: 'Dedicated South Exit Gate beside Tindahan ng Agimat to keep crowd dispersal smooth.',
  },
  {
    id: 'solar-grid',
    req: 'Backup Energy / Microgrid',
    name: 'Solar Backup Microgrid & BESS',
    short: 'Solar Grid',
    loc: 'SE Back-of-House · Parking Canopies · NW UPS',
    color: '#34D399',
    sx: 526,
    sy: 486,
    world: [52.0, 2.2, 41.5],
    pin: null,
    viewPos: [40.5, 11.2, 56.5],
    viewTgt: [52.0, 2.2, 41.5],
    purpose:
      'Nakatagong solar power microgrid at LiFePO4 battery bank sa likod ng Klinika ng Babaylan, may karagdagang solar carport canopy sa Lot A & Lot B at emergency ride-evacuation UPS sa likod ng Bakunawa upang manatiling may kuryente sa oras ng brownout.',
    en: 'Back-of-house solar microgrid with dual LiFePO4 BESS battery banks, hybrid inverter/ATS skid, and acoustic standby generator behind Klinika, paired with Lot A/B solar parking shade canopies and a NW Thrill Zone emergency ride-evacuation UPS.',
  },
];

export const EXTRA_MAP_NODES: MapNode[] = [
  {
    id: 'sunrise',
    name: 'Sunrise Hub Pavilion',
    short: 'Sunrise Hub',
    kind: 'Center Hub Monument',
    color: '#FFD275',
    sx: 300,
    sy: 112,
    world: [0, 6, -24],
    pin: [0, 16.0, -24],
    viewPos: [10.5, 11.8, -7.5],
    viewTgt: [0, 6.4, -24],
    pov: null,
    descTL:
      'Bukas na Filipino heritage neoclassical rotunda sa sentro ng Sunrise Hub—may inlaid compass floor, uplit na haligi, at 9-ray bronze-gold sunrise crest sa tuktok ng cupola.',
    descEN:
      'Walkable open-air Filipino heritage neoclassical rotunda with an inlaid marble-and-brass compass floor, warm column uplighting, and a sculpted 9-ray bronze-gold sun crest crowning the dome cupola.',
  },
  {
    id: 'wc-left',
    name: 'Extra Restrooms (Left Wing)',
    short: 'WC Left',
    kind: 'Restrooms · Unit 2 of 3',
    color: '#38BDF8',
    sx: 88,
    sy: 304,
    world: [-18.2, 1.5, 2.2],
    pin: null,
    viewPos: [-12, 8.5, -9],
    viewTgt: [-18.2, 1.5, 2.2],
    pov: null,
    descTL: 'Palikuran sa Left Wing malapit sa Tilaok Laban sa Bakunawa at Thrill Zone.',
    descEN: 'West wing restroom pavilion serving Thrill Zone coaster guests.',
  },
  {
    id: 'wc-right',
    name: 'Extra Restrooms (Right Wing)',
    short: 'WC Right',
    kind: 'Restrooms · Unit 3 of 3',
    color: '#38BDF8',
    sx: 516,
    sy: 398,
    world: [36.6, 1.5, 20.5],
    pin: null,
    viewPos: [25, 8.5, 11],
    viewTgt: [36.6, 1.5, 20.5],
    pov: null,
    descTL: 'Palikuran sa Right Wing malapit sa Grand Carousel at Klinika ng Babaylan.',
    descEN: 'East wing restroom pavilion serving Family & Nature Zone guests.',
  },
];

export const ALL_NODES: MapNode[] = [
  ...ATTRACTIONS.map((a) => ({
    id: a.id,
    name: a.name,
    short: a.short,
    kind: `Ride ${a.num} · ${a.thrill}`,
    color: a.color,
    sx: a.sx,
    sy: a.sy,
    world: a.world,
    pin: a.pin,
    viewPos: a.viewPos,
    viewTgt: a.viewTgt,
    pov: a.id,
    descTL: a.descTL,
    descEN: a.descEN,
  })),
  ...FACILITIES.map((f) => ({
    id: f.id,
    name: f.name,
    short: f.short,
    kind: f.req,
    color: f.color,
    sx: f.sx,
    sy: f.sy,
    world: f.world,
    pin: f.pin,
    viewPos: f.viewPos,
    viewTgt: f.viewTgt,
    pov: null,
    descTL: f.purpose,
    descEN: f.en,
  })),
  ...EXTRA_MAP_NODES,
];

export const TOUR_STOPS: TourStop[] = [
  {
    short: 'Overview',
    tag: 'Twilight Panorama',
    title: 'Grand Twilight Overview',
    pov: null,
    pos: [0, 44, 86],
    tgt: [0, 6, -4],
    tl: 'Maligayang pagdating sa Tandang Mythos: San Pedro Edition—isang mahiwagang kaharian ng mitolohiyang Pilipino sa gitna ng maulap na kabundukan.',
    en: 'Welcome to Tandang Mythos: San Pedro Edition—built on the Sunrise Hub-and-Spoke layout beneath glowing twilight skies.',
  },
  {
    short: 'Takilya',
    tag: 'Ticket Booth · Pay to Enter',
    title: 'Takilya ng San Pedro (Ticket Booth)',
    pov: null,
    pos: [10.5, 6.8, 67.5],
    tgt: [0, 2.8, 53.5],
    tl: 'Bago pumasok sa Tarangkahan ng San Pedro, dito pumipila at nagbabayad ng park pass ang mga bisita sa kambal na Bahay-na-Bato takilya bago dumaan sa brass turnstiles.',
    en: 'Twin Bahay-na-Bato ticket kiosks with cashiers, velvet-rope queues, and rotating brass turnstiles where guests pay before entering the Welcome Arch.',
  },
  {
    short: 'Arch',
    tag: 'Gateway Landmark',
    title: 'Tarangkahan ng San Pedro',
    pov: null,
    pos: [7.5, 10.5, 58.5],
    tgt: [0, 5.5, 44],
    tl: 'Hango sa Welcome Arch ng San Pedro—binabantayan ng Kambal na Tandang at Gintong Susi patungo sa kaharian ng mga alamat.',
    en: 'San Pedro Welcome Arch guarded by twin sculpted white roosters (Kambal na Tandang) and illuminated golden keys.',
  },
  {
    short: 'Plaza',
    tag: 'Central Hub · Sunrise Crest Market',
    title: 'Dap-ay Sunrise Crest & Hub',
    pov: null,
    pos: [0.0, 5.4, 17.2],
    tgt: [0.0, 4.0, 0.4],
    tl: 'Dalawang-palapag na "Sunrise Crest" festival market sa gitna ng Central Plaza na may copper-terracotta 11-blade sunburst crown, makukulay na banderitas, 6 nagliliwanag na palengke stalls na may nagtitinda, at bukas na U-shaped mezzanine viewing deck na nakatanaw sa Sunrise Hub Pavilion.',
    en: 'Two-tier "Sunrise Crest" festival market centered on Central Plaza, crowned by a front-center copper-terracotta 11-blade sunburst fan, slatted-wood wing canopies, fiesta banderitas, 6 open-front palengke stalls with animated sellers, and a walkable U-shaped mezzanine framing Sunrise Hub.',
  },
  {
    short: 'Bakunawa',
    tag: 'Ride 2 · Extreme',
    title: 'Tilaok Laban sa Bakunawa',
    pov: 'bakunawa',
    pos: [-14, 16, 17],
    tgt: [-34, 8.2, -4],
    tl: ATTRACTIONS[1].descTL,
    en: ATTRACTIONS[1].descEN,
  },
  {
    short: 'Sarimanok',
    tag: 'Ride 1 · High Thrill',
    title: 'Lipad ng Sarimanok',
    pov: 'sarimanok',
    pos: [-8, 26.5, -8],
    tgt: [-24, 20, -28],
    tl: ATTRACTIONS[0].descTL,
    en: ATTRACTIONS[0].descEN,
  },
  {
    short: 'Gintong Susi',
    tag: 'Ride 3 · High Thrill',
    title: 'Tore ng Gintong Susi',
    pov: 'gintongsusi',
    pos: [0, 23, -8],
    tgt: [16, 19, -34],
    tl: ATTRACTIONS[2].descTL,
    en: ATTRACTIONS[2].descEN,
  },
  {
    short: 'Diwata',
    tag: 'Ride 4 · Moderate',
    title: 'Agos ng Diwata at Sampaguita',
    pov: 'diwata',
    pos: [16, 17, 6],
    tgt: [34, 4.5, -14],
    tl: ATTRACTIONS[3].descTL,
    en: ATTRACTIONS[3].descEN,
  },
  {
    short: 'Carousel',
    tag: 'Ride 5 · Family',
    title: 'Karwahe ng Kambal na Tandang',
    pov: 'carousel',
    pos: [11, 11, 29],
    tgt: [26, 4.5, 14],
    tl: ATTRACTIONS[4].descTL,
    en: ATTRACTIONS[4].descEN,
  },
  {
    short: 'Facilities',
    tag: 'Souvenirs · First Aid · Exit',
    title: 'Tindahan ng Agimat & Klinika ng Babaylan',
    pov: null,
    pos: [0, 22, 60],
    tgt: [0, 2.5, 34],
    tl: 'Nasa kaliwa ang Tindahan ng Agimat katabi ng South Exit Gate, at nasa kanan ang Klinika ng Babaylan para sa agarang serbisyo.',
    en: 'Striped-awning souvenir shop beside the separate South Exit Gate balanced by the First Aid & Info Hub.',
  },
];
