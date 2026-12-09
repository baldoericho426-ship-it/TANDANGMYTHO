/**
 * Hidden 3-track YouTube IFrame Player API ambient audio controller with
 * throttled, distance- and action-sensitive 3D music & thrill mixing.
 *
 * Tracks (all kept continuously playing once started on first click — volume-only modulation!):
 *   1. Park Background Music (TwJ3RPnqZpY):
 *      - 0% far outside park -> 48-55% baseline inside park grounds
 *      - Drops dramatically (~18%) during Drop Tower SUMMIT HOLD! suspense, then swells to 66% on free-fall/drops/loops!
 *      - Pulls back gently (~38%) on coaster lift chains, lifts with Walk/Fly movement & mascot/gate celebrations
 *      - Ducks cleanly (~22-25%) when near the spinning Grand Carousel
 *   2. Action-Synced Ride Screams (2nZeCOOQRqM):
 *      - Per-ride distanceFactor * actionIntensity * 55% across Bakunawa, Sarimanok & Drop Tower (+ light Diwata waterfall cheers)
 *   3. Action-Synced Carousel Music Zone (EUlD-yt-nXE):
 *      - 0% everywhere else -> gentle 16% music-box idle while boarding, swelling up to 48% in sync with turntable spin!
 */

interface YTPlayerEvent {
  target: YTPlayer;
  data: number;
}

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (volume: number) => void;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTPlayerOptions {
  width: number;
  height: number;
  videoId: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: YTPlayerEvent) => void;
    onStateChange?: (event: YTPlayerEvent) => void;
    onError?: (event: YTPlayerEvent) => void;
  };
}

interface YTNamespace {
  Player: new (element: HTMLElement | string, options: YTPlayerOptions) => YTPlayer;
  PlayerState?: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YouTubeAudioTrackSpec {
  id: 'bgm' | 'ambience' | 'carousel';
  videoId: string;
  maxVolume: number; // 0..100
}

export const PARK_AUDIO_TRACKS: readonly YouTubeAudioTrackSpec[] = [
  { id: 'bgm', videoId: 'TwJ3RPnqZpY', maxVolume: 66 },
  { id: 'ambience', videoId: '2nZeCOOQRqM', maxVolume: 55 },
  { id: 'carousel', videoId: 'EUlD-yt-nXE', maxVolume: 48 },
] as const;

export type ActivePovRideKind =
  | 'none'
  | 'bakunawa'
  | 'sarimanok'
  | 'gintongsusi'
  | 'carousel'
  | 'diwata';

/**
 * Reusable zero-GC camera + live 3D ride/motion action snapshot pushed from the 3D engine.
 */
export interface SpatialAudioSample {
  camX: number;
  camY: number;
  camZ: number;
  activePovRide: ActivePovRideKind;
  hasLiveVehicles: boolean;
  bakunawaX: number;
  bakunawaY: number;
  bakunawaZ: number;
  bakunawaAction: number; // 0..1 (0.05 lift/station -> 1.0 drops/loops/turns)
  bakunawaLiftTension: number; // 0..1 (1.0 on LIFT CHAIN / BOARDING -> gentle suspense dip)
  sarimanokX: number;
  sarimanokY: number;
  sarimanokZ: number;
  sarimanokAction: number; // 0..1 (0.05 climb -> 1.0 dives/fast banks)
  towerX: number;
  towerY: number;
  towerZ: number;
  towerAction: number; // 0..1 (0.0 load/ascend/hold -> 1.0 free-fall -> smooth brake fade)
  towerSuspense: number; // 0..1 (1.0 during SUMMIT HOLD! -> dramatic quiet before the drop!)
  diwataX: number;
  diwataY: number;
  diwataZ: number;
  diwataAction: number; // 0..1 live rapids waterfall & splash intensity
  carouselSpinNorm: number; // 0..1 live carousel turntable spin speed (0 boarding -> 1 cruising)
  cameraSpeedNorm: number; // 0..1 player walk/sprint or camera sweep motion energy
  celebrationPulse: number; // 0..1 brief uplifting swell on mascot greet / turnstile pass
}

// Park grounds interior volume box (inside Welcome Arch gates & attraction perimeter)
const PARK_BOUNDS = {
  minX: -62,
  maxX: 62,
  minY: 0,
  maxY: 42,
  minZ: -47,
  maxZ: 50,
} as const;
const BGM_BASE_VOLUME = 50; // Cozy park grounds baseline when strolling calmly
const BGM_MAX_THRILL_VOLUME = 66; // Exciting cinematic swell during active drops, loops, & sweeps
const BGM_SUSPENSE_FLOOR = 18; // Dramatic quiet right before Drop Tower free-fall latch release
const BGM_CAROUSEL_DUCK_VOLUME = 23; // Cleanly ducks main BGM when Carousel waltz is spinning
const BGM_FADE_OUTSIDE_DIST = 34; // 0m outside = full park BGM, >=34m outside = 0%

// Static 3D anchors for thrill rides & Diwata rapids
const BAKUNAWA_ANCHOR: readonly [number, number, number] = [-43.5, 8, -2.5];
const SARIMANOK_ANCHOR: readonly [number, number, number] = [-32, 20, -32.5];
const TOWER_UPPER_ANCHOR: readonly [number, number, number] = [23, 18, -38.5];
const TOWER_BASE_ANCHOR: readonly [number, number, number] = [23, 6, -38.5];
const DIWATA_ANCHOR: readonly [number, number, number] = [37.2, 4, -20.0];

const SCREAM_MAX_VOLUME = 55;
const DIWATA_CHEER_MAX_FACTOR = 0.42; // Lighter splash cheers (~23% max) vs. 55% coasters/drop tower
const SCREAM_ANCHOR_NEAR_DIST = 10; // <= 10m from ride -> distanceFactor = 1.0
const SCREAM_ANCHOR_FAR_DIST = 32; // >= 32m (Central Plaza, Entrance, Carousel) -> distanceFactor = 0.0
const SCREAM_VEHICLE_NEAR_DIST = 6;
const SCREAM_VEHICLE_FAR_DIST = 22; // Live train/gondola proximity stays 0.0 from Feast Hall & Central Plaza

// Grand Carousel Music Zone (center [41, 4.5, 18] in East Family Wing)
const CAROUSEL_ANCHOR: readonly [number, number, number] = [41, 4.5, 18];
const CAROUSEL_IDLE_VOLUME = 16; // Soft whimsical music-box idle while boarding/stopped
const CAROUSEL_SPIN_MAX_VOLUME = 48; // Full festive waltz while spinning & galloping
const CAROUSEL_NEAR_DIST = 11.5; // <= 11.5m (or Carousel POV) -> full carousel zone
const CAROUSEL_FAR_DIST = 23.0; // >= 23.0m (Sari, Central Plaza, Feast Hall, Entrance) -> 0%

const VOLUME_THROTTLE_MS = 120; // 100-150ms throttle window for smooth, zero-lag updates
const VOLUME_DELTA_THRESHOLD = 2;

const YT_STATE_ENDED = 0;
const YT_STATE_PLAYING = 1;
const YT_STATE_BUFFERING = 3;

function smoothstep01(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function rideDistanceFactor(
  camX: number,
  camY: number,
  camZ: number,
  anchorDist: number,
  hasLiveVehicle: boolean,
  vehX: number,
  vehY: number,
  vehZ: number
): number {
  let factor = smoothstep01(
    (SCREAM_ANCHOR_FAR_DIST - anchorDist) / (SCREAM_ANCHOR_FAR_DIST - SCREAM_ANCHOR_NEAR_DIST)
  );
  if (hasLiveVehicle) {
    const vehDist = Math.hypot(camX - vehX, camY - vehY, camZ - vehZ);
    const vehFactor = smoothstep01(
      (SCREAM_VEHICLE_FAR_DIST - vehDist) / (SCREAM_VEHICLE_FAR_DIST - SCREAM_VEHICLE_NEAR_DIST)
    );
    if (vehFactor > factor) factor = vehFactor;
  }
  return factor;
}

/**
 * Pure distance- and action-sensitive volume evaluator for all three park audio streams.
 * Returns integer YouTube volumes:
 *   - bgm: 0..66 (0 outside park; dynamically dips on Drop Tower summit suspense & lift hills,
 *                 swells on active drops/loops/splashes/movement, ducks cleanly near spinning Carousel)
 *   - ambience: 0..55 (per-ride distanceFactor * actionIntensity * 55 across thrill rides)
 *   - carousel: 0..48 (0 outside Carousel zone; gentle 16% while boarding -> 48% while spinning!)
 */
export function computeDynamicParkAudioVolumes(sample: SpatialAudioSample): {
  bgm: number;
  ambience: number;
  carousel: number;
} {
  const { camX, camY, camZ } = sample;

  // 1. Action-Synced Carousel Music Zone (syncs to turntable spin: 16% idle -> 48% cruising)
  let carouselDistFactor = 0;
  if (sample.activePovRide === 'carousel') {
    carouselDistFactor = 1;
  } else {
    const cDist = Math.hypot(
      camX - CAROUSEL_ANCHOR[0],
      camY - CAROUSEL_ANCHOR[1],
      camZ - CAROUSEL_ANCHOR[2]
    );
    carouselDistFactor = smoothstep01(
      (CAROUSEL_FAR_DIST - cDist) / (CAROUSEL_FAR_DIST - CAROUSEL_NEAR_DIST)
    );
  }
  const spinNorm = clamp01(sample.carouselSpinNorm);
  const carouselActiveVol =
    CAROUSEL_IDLE_VOLUME + (CAROUSEL_SPIN_MAX_VOLUME - CAROUSEL_IDLE_VOLUME) * spinNorm;
  const carousel = Math.round(carouselDistFactor * carouselActiveVol);

  // 2. Per-Ride 3D Proximity & Live Action Factors
  const bakunawaDistFactor =
    sample.activePovRide === 'bakunawa'
      ? 1
      : rideDistanceFactor(
          camX,
          camY,
          camZ,
          Math.hypot(
            camX - BAKUNAWA_ANCHOR[0],
            camY - BAKUNAWA_ANCHOR[1],
            camZ - BAKUNAWA_ANCHOR[2]
          ),
          sample.hasLiveVehicles,
          sample.bakunawaX,
          sample.bakunawaY,
          sample.bakunawaZ
        );

  const sarimanokDistFactor =
    sample.activePovRide === 'sarimanok'
      ? 1
      : rideDistanceFactor(
          camX,
          camY,
          camZ,
          Math.hypot(
            camX - SARIMANOK_ANCHOR[0],
            camY - SARIMANOK_ANCHOR[1],
            camZ - SARIMANOK_ANCHOR[2]
          ),
          sample.hasLiveVehicles,
          sample.sarimanokX,
          sample.sarimanokY,
          sample.sarimanokZ
        );

  const towerAnchorDist = Math.min(
    Math.hypot(
      camX - TOWER_UPPER_ANCHOR[0],
      camY - TOWER_UPPER_ANCHOR[1],
      camZ - TOWER_UPPER_ANCHOR[2]
    ),
    Math.hypot(
      camX - TOWER_BASE_ANCHOR[0],
      camY - TOWER_BASE_ANCHOR[1],
      camZ - TOWER_BASE_ANCHOR[2]
    )
  );
  const towerDistFactor =
    sample.activePovRide === 'gintongsusi'
      ? 1
      : rideDistanceFactor(
          camX,
          camY,
          camZ,
          towerAnchorDist,
          sample.hasLiveVehicles,
          sample.towerX,
          sample.towerY,
          sample.towerZ
        );

  const diwataDistFactor =
    sample.activePovRide === 'diwata'
      ? 1
      : rideDistanceFactor(
          camX,
          camY,
          camZ,
          Math.hypot(
            camX - DIWATA_ANCHOR[0],
            camY - DIWATA_ANCHOR[1],
            camZ - DIWATA_ANCHOR[2]
          ),
          sample.hasLiveVehicles,
          sample.diwataX,
          sample.diwataY,
          sample.diwataZ
        );

  const bakunawaEnergy = bakunawaDistFactor * clamp01(sample.bakunawaAction);
  const sarimanokEnergy = sarimanokDistFactor * clamp01(sample.sarimanokAction);
  const towerEnergy = towerDistFactor * clamp01(sample.towerAction);
  const diwataEnergy = diwataDistFactor * clamp01(sample.diwataAction);

  // 3. Action-Synced Ride Screams: distanceFactor * actionIntensity * 55%
  const screamFactor = Math.max(
    bakunawaEnergy,
    sarimanokEnergy,
    towerEnergy,
    diwataEnergy * DIWATA_CHEER_MAX_FACTOR
  );
  const ambience = Math.round(screamFactor * SCREAM_MAX_VOLUME);

  // 4. Action-Sensitive Park Background Music (0% outside -> dynamic suspense/thrill/motion mix inside)
  const bx =
    camX < PARK_BOUNDS.minX
      ? PARK_BOUNDS.minX - camX
      : camX > PARK_BOUNDS.maxX
        ? camX - PARK_BOUNDS.maxX
        : 0;
  const by =
    camY < PARK_BOUNDS.minY
      ? PARK_BOUNDS.minY - camY
      : camY > PARK_BOUNDS.maxY
        ? camY - PARK_BOUNDS.maxY
        : 0;
  const bz =
    camZ < PARK_BOUNDS.minZ
      ? PARK_BOUNDS.minZ - camZ
      : camZ > PARK_BOUNDS.maxZ
        ? camZ - PARK_BOUNDS.maxZ
        : 0;
  const outsideDist = Math.hypot(bx, by, bz);
  const bgmInsideFactor = smoothstep01(1 - outsideDist / BGM_FADE_OUTSIDE_DIST);

  if (bgmInsideFactor <= 0) {
    return { bgm: 0, ambience, carousel };
  }

  // Compute live musical energy vs. cinematic suspense inside the park
  const peakThrillEnergy = Math.max(bakunawaEnergy, sarimanokEnergy, towerEnergy);
  const motionLift = clamp01(sample.cameraSpeedNorm) * 6.5;
  const celebrationLift = clamp01(sample.celebrationPulse) * 7.5;
  const diwataAdventureLift = diwataEnergy * 9.0;
  const thrillSwell = peakThrillEnergy * (BGM_MAX_THRILL_VOLUME - BGM_BASE_VOLUME);

  // Start from calm baseline (50%) + lively boosts (capped at 66%)
  let dynamicParkBgm = Math.min(
    BGM_MAX_THRILL_VOLUME,
    BGM_BASE_VOLUME + Math.max(thrillSwell, diwataAdventureLift) + motionLift + celebrationLift
  );

  // Coaster lift-chain tension: subtly pull music back (~38%) while climbing so the drop swell hits harder!
  const liftTension = bakunawaDistFactor * clamp01(sample.bakunawaLiftTension);
  if (liftTension > 0) {
    dynamicParkBgm =
      dynamicParkBgm * (1 - liftTension * 0.55) + 38 * (liftTension * 0.55);
  }

  // Drop Tower SUMMIT HOLD! suspense: dramatically hush music down to ~18% right before release!
  const towerSuspense = towerDistFactor * clamp01(sample.towerSuspense);
  if (towerSuspense > 0) {
    dynamicParkBgm =
      dynamicParkBgm * (1 - towerSuspense) + BGM_SUSPENSE_FLOOR * towerSuspense;
  }

  // Apply park gate entry fade
  const gatedBgm = dynamicParkBgm * bgmInsideFactor;

  // Duck main park BGM cleanly near the Carousel (stronger duck when the carousel is actively spinning!)
  const carouselDuckBlend = carouselDistFactor * (0.45 + 0.55 * spinNorm);
  const duckedBgm = Math.min(gatedBgm, BGM_CAROUSEL_DUCK_VOLUME);
  const bgm = Math.round(gatedBgm * (1 - carouselDuckBlend) + duckedBgm * carouselDuckBlend);

  return { bgm, ambience, carousel };
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API requires a browser environment.'));
  }

  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }

  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // Ignore errors from any prior external ready hook
        }
      }
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YouTube IFrame API loaded without YT.Player.'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame Player API script.'));
      };
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

interface ManagedTrackPlayer {
  spec: YouTubeAudioTrackSpec;
  player: YTPlayer | null;
  ready: boolean;
  started: boolean;
  targetVolume: number;
  smoothedVolume: number;
  lastSentVolume: number;
}

export class ParkAmbientAudio {
  private container: HTMLDivElement | null = null;
  private tracks: ManagedTrackPlayer[] = PARK_AUDIO_TRACKS.map((spec) => ({
    spec,
    player: null,
    ready: false,
    started: false,
    targetVolume: 0,
    smoothedVolume: 0,
    lastSentVolume: -1,
  }));
  private enabled = false;
  private hasStartedPlayback = false;
  private initStarted = false;
  private disposed = false;
  private lastVolumeUpdateMs = -Infinity;

  public isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Begins loading the YouTube IFrame API and mounting all 3 hidden player iframes
   * ahead of the user's first click so audio starts immediately with zero delay.
   */
  public preload() {
    if (this.disposed || this.initStarted) return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    this.initStarted = true;

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (this.disposed) return;
        this.mountPlayers(YT);
      })
      .catch(() => {
        // Allow retry on next user click if offline or temporarily blocked
        this.initStarted = false;
      });
  }

  /**
   * HUD Mute/Unmute master override for all 3 YouTube players.
   * Once playback starts on the first click/unmute, players keep running continuously
   * and are cleanly muted/unmuted with zero re-buffering lag.
   */
  public setEnabled(enabled: boolean) {
    if (this.disposed) return;
    this.enabled = enabled;
    if (enabled) {
      this.hasStartedPlayback = true;
      if (!this.initStarted) {
        this.preload();
      }
    }

    for (const track of this.tracks) {
      if (!track.ready || !track.player) continue;
      this.applyTrackState(track, enabled);
    }
  }

  /**
   * Throttled dynamic spatial & 3D action-sensitive volume updater called from the engine loop.
   * Updates at most once every 120ms with fast-attack / smooth-release volume envelopes and
   * NEVER calls playVideo/pauseVideo — only setVolume() when volume changes by >= 2% (or crosses 0%).
   * Respects HUD Mute override strictly.
   */
  public updateFromCamera(sample: SpatialAudioSample, nowMs: number) {
    if (this.disposed) return;
    const elapsedMs = nowMs - this.lastVolumeUpdateMs;
    if (elapsedMs < VOLUME_THROTTLE_MS) return;
    const dtSec =
      this.lastVolumeUpdateMs === -Infinity ? 0.12 : Math.min(0.4, Math.max(0.05, elapsedMs * 0.001));
    this.lastVolumeUpdateMs = nowMs;

    const vols = computeDynamicParkAudioVolumes(sample);
    const desired = [vols.bgm, vols.ambience, vols.carousel];

    for (let i = 0; i < this.tracks.length; i++) {
      const track = this.tracks[i];
      const nextTarget = desired[i];
      track.targetVolume = nextTarget;

      // Asymmetric studio-style envelope: fast responsive attack on drops/swells, smooth release on fades
      const rising = nextTarget > track.smoothedVolume;
      const rate = i === 1 ? (rising ? 14.0 : 4.2) : rising ? 6.5 : 3.8;
      const alpha = 1 - Math.exp(-rate * dtSec);
      track.smoothedVolume =
        track.lastSentVolume < 0
          ? nextTarget
          : track.smoothedVolume + (nextTarget - track.smoothedVolume) * alpha;
      if (nextTarget === 0 && track.smoothedVolume < 0.6) {
        track.smoothedVolume = 0;
      }
    }

    // HUD Mute overrides everything — keep smoothed targets updated for next unmute, never touch muted players
    if (!this.enabled) return;

    for (let i = 0; i < this.tracks.length; i++) {
      const track = this.tracks[i];
      if (!track.ready || !track.player) continue;
      const nextVol = Math.round(track.smoothedVolume);
      const delta = Math.abs(nextVol - track.lastSentVolume);
      const hitZeroEdge = nextVol === 0 && track.lastSentVolume !== 0;
      const leftZeroEdge = nextVol > 0 && track.lastSentVolume === 0;
      if (track.lastSentVolume < 0 || delta >= VOLUME_DELTA_THRESHOLD || hitZeroEdge || leftZeroEdge) {
        try {
          track.player.setVolume(nextVol);
          track.lastSentVolume = nextVol;
        } catch {
          // Ignore transient YouTube IFrame bridge errors
        }
      }
    }
  }

  /**
   * Ensures all 3 tracks are running continuously inside a fresh user gesture in case
   * browser autoplay policies blocked playback when onReady fired asynchronously.
   */
  public ensurePlayingFromGesture() {
    if (this.disposed || !this.enabled) return;
    if (!this.initStarted) {
      this.preload();
      return;
    }

    for (const track of this.tracks) {
      if (!track.ready || !track.player) continue;
      try {
        const state = track.player.getPlayerState();
        if (state !== YT_STATE_PLAYING && state !== YT_STATE_BUFFERING) {
          this.applyTrackState(track, true);
        }
      } catch {
        // Ignore transient YouTube IFrame bridge errors
      }
    }
  }

  private mountPlayers(YT: YTNamespace) {
    if (this.disposed || this.container || !document.body) return;

    // Off-screen non-zero container keeps all 3 hidden players active without browser display:none throttling
    const host = document.createElement('div');
    host.id = 'tandang-yt-audio-host';
    host.setAttribute('aria-hidden', 'true');
    host.style.position = 'fixed';
    host.style.left = '-9999px';
    host.style.top = '-9999px';
    host.style.width = '240px';
    host.style.height = '360px';
    host.style.opacity = '0.001';
    host.style.pointerEvents = 'none';
    host.style.overflow = 'hidden';
    host.style.zIndex = '-1';
    document.body.appendChild(host);
    this.container = host;

    const origin =
      typeof window !== 'undefined' && window.location && window.location.origin
        ? window.location.origin
        : undefined;

    for (const track of this.tracks) {
      const slot = document.createElement('div');
      slot.id = `tandang-yt-player-${track.spec.id}`;
      host.appendChild(slot);

      const playerVars: Record<string, string | number> = {
        autoplay: 0,
        controls: 0,
        disablekb: 1,
        enablejsapi: 1,
        fs: 0,
        iv_load_policy: 3,
        loop: 1,
        modestbranding: 1,
        playlist: track.spec.videoId,
        playsinline: 1,
        rel: 0,
      };
      if (origin && origin !== 'null') {
        playerVars.origin = origin;
      }

      track.player = new YT.Player(slot, {
        width: 200,
        height: 112,
        videoId: track.spec.videoId,
        playerVars,
        events: {
          onReady: (ev) => {
            if (this.disposed) return;
            track.player = ev.target;
            track.ready = true;
            this.applyTrackState(track, this.enabled);
          },
          onStateChange: (ev) => {
            if (this.disposed) return;
            // Failsafe infinite loop in case YouTube playlist loop stalls on ENDED
            if (ev.data === YT_STATE_ENDED && this.hasStartedPlayback) {
              try {
                const vol = Math.round(track.smoothedVolume);
                ev.target.setVolume(vol);
                track.lastSentVolume = vol;
                if (this.enabled) {
                  ev.target.unMute();
                } else {
                  ev.target.mute();
                }
                ev.target.seekTo(0, true);
                ev.target.playVideo();
              } catch {
                // Ignore transient player state errors
              }
            }
          },
        },
      });
    }
  }

  private applyTrackState(track: ManagedTrackPlayer, enabled: boolean) {
    const p = track.player;
    if (!p) return;
    try {
      if (enabled) {
        track.smoothedVolume = track.targetVolume;
        const vol = Math.round(track.smoothedVolume);
        p.setVolume(vol);
        track.lastSentVolume = vol;
        p.unMute();
        // Start playback once and keep running continuously so subsequent volume changes never re-buffer
        const state = track.started ? p.getPlayerState() : -1;
        if (!track.started || (state !== YT_STATE_PLAYING && state !== YT_STATE_BUFFERING)) {
          p.playVideo();
          track.started = true;
        }
      } else {
        // Mute cleanly while keeping already-started streams warmed up (zero lag on unmute)
        p.mute();
      }
    } catch {
      // Ignore transient YouTube IFrame bridge errors
    }
  }

  public dispose() {
    this.disposed = true;
    this.enabled = false;
    this.hasStartedPlayback = false;

    for (const track of this.tracks) {
      if (track.player) {
        try {
          track.player.mute();
          track.player.pauseVideo();
          track.player.destroy();
        } catch {
          // Ignore already destroyed players
        }
        track.player = null;
      }
      track.ready = false;
      track.started = false;
      track.lastSentVolume = -1;
    }

    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
  }
}
