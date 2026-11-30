import { FEAST_VIEWPOINTS, type FeastViewpoint } from '../data/feastMenuData';
import {
  ALL_NODES,
  ATTRACTIONS,
  type MapNode,
  type NavMode,
  type RideId,
  TOUR_STOPS,
  type Vec3Tuple,
} from '../data/parkData';
import type { WeatherState } from '../scene/WindWeatherSystem';

export type LightingMood = 'twilight' | 'golden' | 'starlight';

export type ControlDrawerTab = 'scene' | 'camera' | 'display' | 'shortcuts';

export interface LightingMoodMeta {
  id: LightingMood;
  label: string;
  short: string;
  swatch: string;
  description: string;
}

export const LIGHTING_MOODS: LightingMoodMeta[] = [
  {
    id: 'twilight',
    label: 'Twilight',
    short: 'Twilight',
    swatch: '#C9A45C',
    description: 'Deep dusk sky with warm lantern accents and amber rim light.',
  },
  {
    id: 'golden',
    label: 'Golden Hour',
    short: 'Golden',
    swatch: '#D98B38',
    description: 'Low sunset beams, warm horizon haze, and soft bronze highlights.',
  },
  {
    id: 'starlight',
    label: 'Starlight',
    short: 'Starlight',
    swatch: '#6B8CC7',
    description: 'Midnight sky where lanterns, rides, and river rapids stand out.',
  },
];

export const WEATHER_OPTIONS: { id: WeatherState; label: string }[] = [
  { id: 'calm', label: 'Calm' },
  { id: 'breezy', label: 'Breezy' },
  { id: 'storm', label: 'Storm' },
];

export const NAV_MODES: { id: NavMode; label: string; short: string }[] = [
  { id: 'scroll', label: 'Guided Tour', short: 'Tour' },
  { id: 'explore', label: 'Free Orbit', short: 'Explore' },
  { id: 'walk', label: 'Walk Park', short: 'Walk' },
  { id: 'pov', label: 'Ride POV', short: 'Ride' },
];

export function getNavModeIndex(mode: NavMode): number {
  const idx = NAV_MODES.findIndex((m) => m.id === mode);
  return idx >= 0 ? idx : 0;
}

export interface JoystickVector {
  /** Horizontal input in [-1, 1], right positive */
  x: number;
  /** Forward input in [-1, 1], up/forward positive */
  y: number;
  /** Normalized deflection magnitude in [0, 1] */
  magnitude: number;
  /** True when pushed near outer rim for smooth auto-sprint */
  sprint: boolean;
  /** Clamped visual puck offset in pixels */
  puckX: number;
  puckY: number;
}

/**
 * Computes deadzone-filtered, radially clamped analog movement vector from
 * pointer delta relative to the joystick center.
 */
export function computeJoystickVector(
  dx: number,
  dy: number,
  maxRadius: number,
  deadzone = 0.14,
  sprintThreshold = 0.8
): JoystickVector {
  const safeRadius = Math.max(1, maxRadius);
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) {
    return { x: 0, y: 0, magnitude: 0, sprint: false, puckX: 0, puckY: 0 };
  }

  const clampedDist = Math.min(dist, safeRadius);
  const nx = dx / dist;
  const ny = dy / dist;
  const puckX = nx * clampedDist;
  const puckY = ny * clampedDist;
  const rawMag = clampedDist / safeRadius;

  if (rawMag <= deadzone) {
    return { x: 0, y: 0, magnitude: 0, sprint: false, puckX, puckY };
  }

  const scaledMag = Math.min(1, (rawMag - deadzone) / Math.max(0.01, 1 - deadzone));
  // Screen Y increases downward, whereas Walk Mode forward input is +Y
  return {
    x: nx * scaledMag,
    y: -ny * scaledMag,
    magnitude: scaledMag,
    sprint: rawMag >= sprintThreshold,
    puckX,
    puckY,
  };
}

/* =========================================================================
   SAVED CAMERA VIEWPOINTS (localStorage persisted)
   ========================================================================= */
export interface SavedViewpoint {
  id: string;
  name: string;
  pos: Vec3Tuple;
  tgt: Vec3Tuple;
  createdAt: number;
}

const VIEWPOINTS_STORAGE_KEY = 'tandang_mythos_saved_viewpoints_v1';

export function loadSavedViewpoints(): SavedViewpoint[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(VIEWPOINTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is SavedViewpoint =>
        v &&
        typeof v.id === 'string' &&
        typeof v.name === 'string' &&
        Array.isArray(v.pos) &&
        v.pos.length === 3 &&
        Array.isArray(v.tgt) &&
        v.tgt.length === 3
    );
  } catch {
    return [];
  }
}

export function persistSavedViewpoints(viewpoints: SavedViewpoint[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(VIEWPOINTS_STORAGE_KEY, JSON.stringify(viewpoints));
  } catch {
    // Ignore storage quota or privacy-mode failures cleanly
  }
}

/* =========================================================================
   QUICK SEARCH & INSTANT JUMP DIRECTORY
   ========================================================================= */
export type SearchEntryCategory = 'Ride' | 'Landmark' | 'Tour Stop' | 'Dining';

export interface SearchEntry {
  id: string;
  title: string;
  subtitle: string;
  category: SearchEntryCategory;
  keywords: string;
  node?: MapNode;
  stopIndex?: number;
  povRide?: RideId;
  feastViewpoint?: FeastViewpoint;
}

export function buildSearchEntries(): SearchEntry[] {
  const entries: SearchEntry[] = [];

  for (const ride of ATTRACTIONS) {
    const node = ALL_NODES.find((n) => n.id === ride.id);
    entries.push({
      id: `ride:${ride.id}`,
      title: ride.name,
      subtitle: `${ride.type} · ${ride.thrill} Thrill`,
      category: 'Ride',
      keywords: `${ride.name} ${ride.short} ${ride.type} ${ride.thrill} ${ride.loc} ride pov`.toLowerCase(),
      node,
      povRide: ride.id,
    });
  }

  for (const node of ALL_NODES) {
    if (node.pov) continue; // Rides already added above
    entries.push({
      id: `node:${node.id}`,
      title: node.name,
      subtitle: node.kind,
      category: 'Landmark',
      keywords: `${node.name} ${node.short} ${node.kind} ${node.descEN}`.toLowerCase(),
      node,
    });
  }

  TOUR_STOPS.forEach((stop, index) => {
    entries.push({
      id: `stop:${index}`,
      title: `Stop ${String(index + 1).padStart(2, '0')} · ${stop.title}`,
      subtitle: stop.tag,
      category: 'Tour Stop',
      keywords: `${stop.title} ${stop.short} ${stop.tag} tour stop ${index + 1}`.toLowerCase(),
      stopIndex: index,
      povRide: stop.pov ?? undefined,
    });
  });

  for (const vp of Object.values(FEAST_VIEWPOINTS)) {
    entries.push({
      id: `feast:${vp.id}`,
      title: vp.label,
      subtitle: `Dap-ay Feast Hall · ${vp.subtitle}`,
      category: 'Dining',
      keywords: `${vp.label} ${vp.subtitle} food feast dining dap-ay`.toLowerCase(),
      feastViewpoint: vp,
    });
  }

  return entries;
}

export function filterSearchEntries(entries: SearchEntry[], query: string): SearchEntry[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return entries;
  const terms = normalized.split(/\s+/).filter(Boolean);
  return entries.filter((entry) =>
    terms.every(
      (term) =>
        entry.title.toLowerCase().includes(term) ||
        entry.subtitle.toLowerCase().includes(term) ||
        entry.category.toLowerCase().includes(term) ||
        entry.keywords.includes(term)
    )
  );
}

/* =========================================================================
   KEYBOARD & GESTURE SHORTCUTS REFERENCE
   ========================================================================= */
export interface ShortcutGroup {
  group: string;
  items: { keys: string[]; action: string }[];
}

export const KEYBOARD_SHORTCUTS: ShortcutGroup[] = [
  {
    group: 'Global',
    items: [
      { keys: ['/', '⌘K'], action: 'Quick search & jump to any landmark' },
      { keys: ['M'], action: 'Toggle Park Guide & Interactive Map' },
      { keys: ['H'], action: 'Hide or restore HUD (Cinema view)' },
      { keys: ['?'], action: 'Open keyboard shortcuts reference' },
      { keys: ['Esc'], action: 'Close panel, unlock pointer, or exit POV' },
    ],
  },
  {
    group: 'Guided Tour',
    items: [
      { keys: ['←', '→'], action: 'Previous / next tour stop' },
      { keys: ['↑', '↓'], action: 'Step backward / forward along tour' },
      { keys: ['Scroll'], action: 'Scrub smoothly along park spline' },
    ],
  },
  {
    group: 'Free Orbit',
    items: [
      { keys: ['Drag'], action: 'Orbit camera around park focus' },
      { keys: ['Right Drag'], action: 'Pan camera across park grounds' },
      { keys: ['Scroll'], action: 'Zoom in and out' },
    ],
  },
  {
    group: 'Walk Mode',
    items: [
      { keys: ['W', 'A', 'S', 'D'], action: 'Walk forward, back, and strafe' },
      { keys: ['Shift'], action: 'Sprint (uses stamina)' },
      { keys: ['Space'], action: 'Jump' },
      { keys: ['V'], action: 'Switch 3rd-person / 1st-person view' },
      { keys: ['E'], action: 'Interact with nearby ride or booth' },
      { keys: ['Q', 'E'], action: 'Turn camera left / right' },
    ],
  },
];
