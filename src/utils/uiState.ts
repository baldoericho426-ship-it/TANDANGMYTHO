import type { NavMode } from '../data/parkData';
import type { WeatherState } from '../scene/WindWeatherSystem';

export type LightingMood = 'twilight' | 'golden' | 'starlight';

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
    label: 'Twilight Fiesta',
    short: 'Twilight',
    swatch: '#D4AF37',
    description: 'Cobalt dusk sky with warm fiesta lanterns & amber rim light',
  },
  {
    id: 'golden',
    label: 'Golden Hour',
    short: 'Golden',
    swatch: '#F59E0B',
    description: 'Low sunset sunbeams, rose horizon haze & warm bronze highlights',
  },
  {
    id: 'starlight',
    label: 'Starlight Gala',
    short: 'Starlight',
    swatch: '#60A5FA',
    description: 'Deep midnight sky where glowing lanterns, lava & rapids pop',
  },
];

export const WEATHER_OPTIONS: { id: WeatherState; label: string }[] = [
  { id: 'calm', label: 'Calm' },
  { id: 'breezy', label: 'Breezy' },
  { id: 'storm', label: 'Storm' },
];

export const NAV_MODES: { id: NavMode; label: string; short: string }[] = [
  { id: 'scroll', label: 'Scenic Tour', short: 'Tour' },
  { id: 'explore', label: 'Free Explore', short: 'Explore' },
  { id: 'walk', label: 'Play / Walk', short: 'Walk' },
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
