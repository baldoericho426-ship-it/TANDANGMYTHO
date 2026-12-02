import * as THREE from 'three';
import type { RideThrillSnapshot } from './RidePassengersSystem';

type ZoneKind = 'hubChimes' | 'fiestaCart' | 'fountain' | 'lakeside' | 'carousel';

interface AudioZoneDef {
  id: string;
  kind: ZoneKind;
  x: number;
  y: number;
  z: number;
  densityRadius: number;
  maxGuests: number; // Guest count that maps to density = 1.0
  minGuestsTrigger: number; // Minimum nearby guests for full dynamic activation
  refDistance: number;
  maxDistance: number;
  rolloff: number;
  baseBedGain: number;
  phaseOffset: number;
}

interface ActiveAudioZone {
  def: AudioZoneDef;
  panner: PannerNode;
  zoneGain: GainNode;
  bedGain: GainNode | null;
  bedFilter: BiquadFilterNode | null;
  smoothedDensity: number;
  nextEventIn: number;
  stepIdx: number;
}

const AUDIO_ZONES: AudioZoneDef[] = [
  {
    id: 'hub-banderita-chimes',
    kind: 'hubChimes',
    x: 0,
    y: 4.5,
    z: -4,
    densityRadius: 19,
    maxGuests: 24,
    minGuestsTrigger: 2,
    refDistance: 12,
    maxDistance: 58,
    rolloff: 1.15,
    baseBedGain: 0.045,
    phaseOffset: 0.2,
  },
  {
    id: 'fountain-west',
    kind: 'fountain',
    x: -10.0,
    y: 2.2,
    z: 27.0,
    densityRadius: 16,
    maxGuests: 12,
    minGuestsTrigger: 1,
    refDistance: 7.5,
    maxDistance: 44,
    rolloff: 1.35,
    baseBedGain: 0.085,
    phaseOffset: 0.0,
  },
  {
    id: 'fountain-east',
    kind: 'fountain',
    x: 10.0,
    y: 2.2,
    z: 27.0,
    densityRadius: 16,
    maxGuests: 12,
    minGuestsTrigger: 1,
    refDistance: 7.5,
    maxDistance: 44,
    rolloff: 1.35,
    baseBedGain: 0.085,
    phaseOffset: 1.7,
  },
  {
    id: 'fiesta-cart-nw',
    kind: 'fiestaCart',
    x: -7.5,
    y: 2.6,
    z: -16.8,
    densityRadius: 16,
    maxGuests: 10,
    minGuestsTrigger: 1,
    refDistance: 8.5,
    maxDistance: 46,
    rolloff: 1.3,
    baseBedGain: 0.018,
    phaseOffset: 0.4,
  },
  {
    id: 'fiesta-cart-ne',
    kind: 'fiestaCart',
    x: 13.8,
    y: 2.6,
    z: -14.2,
    densityRadius: 16,
    maxGuests: 10,
    minGuestsTrigger: 1,
    refDistance: 8.5,
    maxDistance: 46,
    rolloff: 1.3,
    baseBedGain: 0.018,
    phaseOffset: 2.1,
  },
  {
    id: 'fiesta-cart-sw',
    kind: 'fiestaCart',
    x: -15.8,
    y: 2.6,
    z: 8.6,
    densityRadius: 16,
    maxGuests: 10,
    minGuestsTrigger: 1,
    refDistance: 8.5,
    maxDistance: 46,
    rolloff: 1.3,
    baseBedGain: 0.022,
    phaseOffset: 3.6,
  },
  {
    id: 'lakeside-boardwalk',
    kind: 'lakeside',
    x: -25.5,
    y: 1.6,
    z: 16.4,
    densityRadius: 20,
    maxGuests: 10,
    minGuestsTrigger: 1,
    refDistance: 10,
    maxDistance: 52,
    rolloff: 1.2,
    baseBedGain: 0.06,
    phaseOffset: 1.1,
  },
  {
    id: 'carousel-east',
    kind: 'carousel',
    x: 24.5,
    y: 4.0,
    z: 15.5,
    densityRadius: 19,
    maxGuests: 14,
    minGuestsTrigger: 2,
    refDistance: 10,
    maxDistance: 54,
    rolloff: 1.25,
    baseBedGain: 0.02,
    phaseOffset: 0.8,
  },
];

// Pentatonic Capiz & bamboo chime frequencies (D major pentatonic)
const CHIME_SCALE_HZ = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98];

// Warm Filipino Rondalla / Kundiman 3/4 folk melody patterns (in Hz)
const FIESTA_PATTERNS_HZ: number[][] = [
  [392.0, 493.88, 587.33, 659.25, 587.33, 493.88, 440.0, 554.37, 659.25, 587.33, 493.88, 440.0],
  [329.63, 440.0, 523.25, 659.25, 587.33, 523.25, 493.88, 587.33, 659.25, 523.25, 440.0, 392.0],
  [293.66, 369.99, 440.0, 587.33, 554.37, 440.0, 392.0, 493.88, 587.33, 493.88, 440.0, 369.99],
];

// Whimsical Carousel music-box waltz motif (in Hz)
const CAROUSEL_WALTZ_HZ = [
  523.25, 659.25, 783.99, 659.25, 783.99, 1046.5, 880.0, 698.46, 587.33, 659.25, 783.99, 587.33,
];

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  // Paul Kellet's pink noise filter approximation
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
    b6 = white * 0.115926;
  }
  // Smooth loop crossfade on last 1024 samples so looping is click-free
  const fade = Math.min(1024, Math.floor(length * 0.05));
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    data[length - fade + i] = data[length - fade + i] * (1 - k) + data[i] * k;
  }
  return buffer;
}

export class ParkAmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private breezeGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private zones: ActiveAudioZone[] = [];
  private rideThrillBus: Record<
    'bakunawa' | 'tower' | 'sarimanok' | 'diwata',
    { panner: PannerNode; gain: GainNode; cooldown: number }
  > | null = null;
  private loopingSources: AudioBufferSourceNode[] = [];
  private enabled = false;
  private disposed = false;
  private densityTimer = 0;

  // Scratch vectors for zero-GC listener orientation updates
  private _forward = new THREE.Vector3();
  private _up = new THREE.Vector3();

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean) {
    if (this.disposed) return;
    this.enabled = enabled;

    if (enabled) {
      if (!this.ctx) {
        this.initAudioGraph();
      }
      if (this.ctx && this.masterGain) {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.72, now, 0.18);
      }
    } else if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.14);
    }
  }

  private initAudioGraph() {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Gentle master compressor & gain bus so overlapping zones never clip
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.015;
    compressor.release.value = 0.25;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);
    this.masterGain = masterGain;

    this.noiseBuffer = createPinkNoiseBuffer(ctx, 3.2);

    // Subtle Park-Wide Twilight Night Breeze Bed
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = this.noiseBuffer;
    breezeSrc.loop = true;
    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = 340;
    breezeFilter.Q.value = 0.7;
    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.028;
    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(masterGain);
    breezeSrc.start();
    this.loopingSources.push(breezeSrc);
    this.breezeGain = breezeGain;

    // Build all localized 3D Spatial Zones
    AUDIO_ZONES.forEach((def) => {
      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = def.refDistance;
      panner.maxDistance = def.maxDistance;
      panner.rolloffFactor = def.rolloff;
      this.setPannerPosition(panner, def.x, def.y, def.z);

      const zoneGain = ctx.createGain();
      zoneGain.gain.value = 0.85;
      zoneGain.connect(panner);
      panner.connect(masterGain);

      let bedGain: GainNode | null = null;
      let bedFilter: BiquadFilterNode | null = null;

      if (def.kind === 'fountain') {
        // Dual-layer sculpted fountain water cascade bed (bright spray + warm basin flow)
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1150;
        filter.Q.value = 0.85;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 320;

        const gain = ctx.createGain();
        gain.gain.value = def.baseBedGain;

        src.connect(hp);
        hp.connect(filter);
        filter.connect(gain);
        gain.connect(zoneGain);
        src.start(0, def.phaseOffset % 2.4);
        this.loopingSources.push(src);

        bedGain = gain;
        bedFilter = filter;
      } else if (def.kind === 'hubChimes') {
        // Warm low-mid plaza crowd murmur & banderita wind rustle bed
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 520;
        filter.Q.value = 1.1;

        const gain = ctx.createGain();
        gain.gain.value = def.baseBedGain * 0.5;

        src.connect(filter);
        filter.connect(gain);
        gain.connect(zoneGain);
        src.start(0, 0.7);
        this.loopingSources.push(src);

        bedGain = gain;
        bedFilter = filter;
      } else if (def.kind === 'lakeside') {
        // Gentle Twilight Lake lapping water bed
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        filter.Q.value = 1.4;

        const gain = ctx.createGain();
        gain.gain.value = def.baseBedGain;

        src.connect(filter);
        filter.connect(gain);
        gain.connect(zoneGain);
        src.start(0, 1.3);
        this.loopingSources.push(src);

        bedGain = gain;
        bedFilter = filter;
      } else if (def.kind === 'fiestaCart' && def.id === 'fiesta-cart-sw') {
        // Subtle warm charcoal grill crackle/sizzle bed near Fiesta Inihaw Grill Cart
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 2600;

        const gain = ctx.createGain();
        gain.gain.value = 0.008;

        src.connect(filter);
        filter.connect(gain);
        gain.connect(zoneGain);
        src.start(0, 0.3);
        this.loopingSources.push(src);

        bedGain = gain;
        bedFilter = filter;
      }

      this.zones.push({
        def,
        panner,
        zoneGain,
        bedGain,
        bedFilter,
        smoothedDensity: 0.25,
        nextEventIn: 0.35 + (def.phaseOffset % 0.9),
        stepIdx: Math.floor(def.phaseOffset * 3) % 12,
      });
    });

    // Moving 3D Spatial Panner Buses for Fast Ride Passenger Shouting & Cheers
    const mkRideBus = (refDist: number, maxDist: number) => {
      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = refDist;
      panner.maxDistance = maxDist;
      panner.rolloffFactor = 1.15;
      const gain = ctx.createGain();
      gain.gain.value = 0.85;
      gain.connect(panner);
      panner.connect(masterGain);
      return { panner, gain, cooldown: 0.2 };
    };
    this.rideThrillBus = {
      bakunawa: mkRideBus(14, 72),
      tower: mkRideBus(16, 82),
      sarimanok: mkRideBus(12, 64),
      diwata: mkRideBus(11, 58),
    };
  }

  private setPannerPosition(panner: PannerNode, x: number, y: number, z: number) {
    if (panner.positionX) {
      panner.positionX.value = x;
      panner.positionY.value = y;
      panner.positionZ.value = z;
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(x, y, z);
    }
  }

  private syncListener(camera: THREE.PerspectiveCamera) {
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    const p = camera.position;

    camera.getWorldDirection(this._forward);
    this._up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    if (listener.positionX) {
      listener.positionX.setTargetAtTime(p.x, now, 0.03);
      listener.positionY.setTargetAtTime(p.y, now, 0.03);
      listener.positionZ.setTargetAtTime(p.z, now, 0.03);
      listener.forwardX.setTargetAtTime(this._forward.x, now, 0.03);
      listener.forwardY.setTargetAtTime(this._forward.y, now, 0.03);
      listener.forwardZ.setTargetAtTime(this._forward.z, now, 0.03);
      listener.upX.setTargetAtTime(this._up.x, now, 0.03);
      listener.upY.setTargetAtTime(this._up.y, now, 0.03);
      listener.upZ.setTargetAtTime(this._up.z, now, 0.03);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(p.x, p.y, p.z);
      listener.setOrientation(
        this._forward.x,
        this._forward.y,
        this._forward.z,
        this._up.x,
        this._up.y,
        this._up.z
      );
    }
  }

  // Synthesize a single crystalline bamboo & Capiz-shell banderita wind chime shimmer
  private playWindChime(zone: ActiveAudioZone, intensity: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const baseFreq = CHIME_SCALE_HZ[(zone.stepIdx + Math.floor(Math.random() * 3)) % CHIME_SCALE_HZ.length];
    zone.stepIdx = (zone.stepIdx + 1) % CHIME_SCALE_HZ.length;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(baseFreq, now);
    // Slight inharmonic shell overtone (2.015x) mimics shimmering Capiz shells in a breeze
    osc2.frequency.setValueAtTime(baseFreq * 2.015, now);

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.24;

    const peak = (0.042 + 0.068 * intensity) * (0.8 + Math.random() * 0.4);
    const dur = 1.15 + Math.random() * 0.75;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc1.connect(env);
    osc2.connect(osc2Gain);
    osc2Gain.connect(env);
    env.connect(zone.zoneGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.05);
    osc2.stop(now + dur + 0.05);
  }

  // Synthesize a bubbly upward-chirping fountain water droplet
  private playWaterBubble(zone: ActiveAudioZone, intensity: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const bp = this.ctx.createBiquadFilter();

    const fStart = 360 + Math.random() * 520;
    const fEnd = fStart * (1.45 + Math.random() * 0.45);
    const dur = 0.065 + Math.random() * 0.075;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fEnd, now + dur);

    bp.type = 'bandpass';
    bp.frequency.value = fEnd;
    bp.Q.value = 2.5;

    const peak = (0.032 + 0.048 * intensity) * (0.7 + Math.random() * 0.5);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(bp);
    bp.connect(env);
    env.connect(zone.zoneGain);

    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  // Synthesize faint nostalgic Filipino Rondalla plucked-string fiesta note + light kalutang tap
  private playFiestaPluck(zone: ActiveAudioZone, intensity: number, patternIdx: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const pat = FIESTA_PATTERNS_HZ[patternIdx % FIESTA_PATTERNS_HZ.length];
    const freq = pat[zone.stepIdx % pat.length];
    const isDownbeat = zone.stepIdx % 3 === 0;
    zone.stepIdx = (zone.stepIdx + 1) % pat.length;

    const osc = this.ctx.createOscillator();
    const lpf = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    // Warm nylon-string / bandurria timbre via low-passed sawtooth/triangle blend
    osc.type = isDownbeat ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(1600 + intensity * 700, now);
    lpf.frequency.exponentialRampToValueAtTime(520, now + 0.35);

    const peak = (isDownbeat ? 0.046 : 0.032) * (0.45 + 0.85 * intensity);
    const dur = isDownbeat ? 0.58 : 0.36;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(lpf);
    lpf.connect(env);
    env.connect(zone.zoneGain);

    osc.start(now);
    osc.stop(now + dur + 0.03);

    // Subtle warm bass guitar root on waltz beat 1 when guests gather
    if (isDownbeat && intensity > 0.2) {
      const bass = this.ctx.createOscillator();
      const bEnv = this.ctx.createGain();
      bass.type = 'sine';
      bass.frequency.setValueAtTime(freq * 0.5, now);
      bEnv.gain.setValueAtTime(0.0001, now);
      bEnv.gain.linearRampToValueAtTime(0.038 * intensity, now + 0.015);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
      bass.connect(bEnv);
      bEnv.connect(zone.zoneGain);
      bass.start(now);
      bass.stop(now + 0.52);
    }
  }

  // Synthesize twilight lakeside cricket chirp or gentle pier bamboo chime
  private playLakesideAccent(zone: ActiveAudioZone, intensity: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Quiet serene twilight cricket trill (soft high-frequency double pulse)
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    const f = 3750 + Math.random() * 480;
    osc.frequency.setValueAtTime(f, now);

    const peak = 0.014 * (1.15 - intensity * 0.35);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.018);
    env.gain.linearRampToValueAtTime(0.0001, now + 0.075);
    env.gain.linearRampToValueAtTime(peak * 0.85, now + 0.115);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc.connect(env);
    env.connect(zone.zoneGain);
    osc.start(now);
    osc.stop(now + 0.22);

    // When guests stroll near the boardwalk, add a gentle wooden pier wind chime
    if (intensity > 0.22 && Math.random() < 0.45) {
      this.playWindChime(zone, intensity * 0.65);
    }
  }

  // Synthesize whimsical distant Grand Carousel music-box calliope note
  private playCarouselNote(zone: ActiveAudioZone, intensity: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const freq = CAROUSEL_WALTZ_HZ[zone.stepIdx % CAROUSEL_WALTZ_HZ.length];
    zone.stepIdx = (zone.stepIdx + 1) % CAROUSEL_WALTZ_HZ.length;

    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    const env = this.ctx.createGain();

    osc.type = 'sine';
    overtone.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    overtone.frequency.setValueAtTime(freq * 2, now);
    oGain.gain.value = 0.16;

    const peak = (0.022 + 0.048 * intensity);
    const dur = 0.62;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(env);
    overtone.connect(oGain);
    oGain.connect(env);
    env.connect(zone.zoneGain);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + dur + 0.04);
    overtone.stop(now + dur + 0.04);
  }

  public update(
    camera: THREE.PerspectiveCamera,
    t: number,
    dt: number,
    countGuestsInRadius: (x: number, z: number, radius: number) => number,
    eco: boolean,
    thrills?: RideThrillSnapshot | null,
    windLevel = 0
  ) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;

    this.syncListener(camera);
    const now = this.ctx.currentTime;
    const wNorm = THREE.MathUtils.clamp(windLevel, 0, 1);

    // Weather-reactive breeze bed modulation (calm dusk zephyr -> rushing storm wind)
    if (this.breezeGain) {
      const bWave =
        0.022 + wNorm * 0.082 + (0.01 + wNorm * 0.028) * Math.sin(t * (0.35 + wNorm * 0.65));
      this.breezeGain.gain.setTargetAtTime(bWave, now, 0.25);
    }

    // Re-sample live guest density at ~4 Hz (zero allocations, silky smooth audio response)
    this.densityTimer += dt;
    const sampleNow = this.densityTimer >= 0.25;
    if (sampleNow) {
      this.densityTimer = 0;
    }

    const camPos = camera.position;

    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i];
      const def = z.def;

      if (sampleNow) {
        const guests = countGuestsInRadius(def.x, def.z, def.densityRadius);
        const norm = THREE.MathUtils.clamp(guests / def.maxGuests, 0, 1);
        // Smooth exponential ramp so crowd flow feels organic
        z.smoothedDensity = THREE.MathUtils.lerp(z.smoothedDensity, norm, 0.24);

        // Update continuous ambient beds based on real-time guest density
        if (z.bedGain && z.bedFilter) {
          if (def.kind === 'fountain') {
            const targetGain = def.baseBedGain * (0.72 + 0.55 * z.smoothedDensity);
            z.bedGain.gain.setTargetAtTime(targetGain, now, 0.28);
            z.bedFilter.frequency.setTargetAtTime(980 + z.smoothedDensity * 520, now, 0.28);
          } else if (def.kind === 'hubChimes') {
            // Plaza warmth & banderita wind swells noticeably when guests gather in the hub
            const targetGain = def.baseBedGain * (0.25 + 1.15 * z.smoothedDensity);
            z.bedGain.gain.setTargetAtTime(targetGain, now, 0.32);
            z.bedFilter.frequency.setTargetAtTime(420 + z.smoothedDensity * 340, now, 0.32);
          } else if (def.kind === 'lakeside') {
            const lap = 0.72 + 0.28 * Math.sin(t * 0.65 + def.phaseOffset);
            z.bedGain.gain.setTargetAtTime(def.baseBedGain * lap, now, 0.3);
            z.bedFilter.frequency.setTargetAtTime(340 + lap * 180, now, 0.3);
          } else if (def.kind === 'fiestaCart') {
            // Faint Inihaw grill sizzle increases gently when guests are near
            z.bedGain.gain.setTargetAtTime(0.004 + 0.022 * z.smoothedDensity, now, 0.3);
          }
        }
      }

      // Skip scheduling discrete one-shot synthesis when camera is beyond max hearing radius
      const dist = Math.hypot(camPos.x - def.x, camPos.y - def.y, camPos.z - def.z);
      if (dist > def.maxDistance * 1.15) continue;

      z.nextEventIn -= dt;
      if (z.nextEventIn > 0) continue;

      const d = z.smoothedDensity;
      const ecoSlowdown = eco ? 1.45 : 1.0;

      if (def.kind === 'hubChimes') {
        // Trigger crystalline banderita & Capiz wind chimes dynamically with hub crowd density + wind gusts
        const chimeEnergy = THREE.MathUtils.clamp(d + wNorm * 0.48, 0, 1);
        if (chimeEnergy > 0.06 || Math.random() < 0.35 + wNorm * 0.35) {
          this.playWindChime(z, chimeEnergy);
          // Occasional double-chime harmonic flutter when hub is bustling or gusty
          if (chimeEnergy > 0.35 && !eco && Math.random() < 0.45 + wNorm * 0.25) {
            this.playWindChime(z, chimeEnergy * 0.72);
          }
        }
        z.nextEventIn =
          THREE.MathUtils.lerp(2.2, 0.42, chimeEnergy) *
          (0.75 + Math.random() * 0.5) *
          ecoSlowdown;
      } else if (def.kind === 'fountain') {
        // Bubbling fountain water droplets intensify cleanly when visitors are in the entrance courts
        this.playWaterBubble(z, d);
        if (d > 0.25 && !eco && Math.random() < 0.4) {
          this.playWaterBubble(z, d * 0.8);
        }
        z.nextEventIn = THREE.MathUtils.lerp(0.52, 0.16, d) * (0.65 + Math.random() * 0.7) * ecoSlowdown;
      } else if (def.kind === 'fiestaCart') {
        // Faint fiesta rondalla melody triggers dynamically based on nearby guest density
        if (d > 0.08) {
          const patIdx = def.id === 'fiesta-cart-nw' ? 0 : def.id === 'fiesta-cart-ne' ? 1 : 2;
          this.playFiestaPluck(z, d, patIdx);
        }
        z.nextEventIn = (0.42 + (1 - d) * 0.12) * ecoSlowdown;
      } else if (def.kind === 'lakeside') {
        this.playLakesideAccent(z, d);
        z.nextEventIn = (1.1 + Math.random() * 1.4) * ecoSlowdown;
      } else if (def.kind === 'carousel') {
        if (d > 0.08) {
          this.playCarouselNote(z, d);
        }
        z.nextEventIn = 0.44 * ecoSlowdown;
      }
    }

    // Dynamic 3D Spatial Ride Thrill Shouts & Excited Crowd Cheers
    if (this.rideThrillBus && thrills) {
      const bus = this.rideThrillBus;
      // 1. Bakunawa Roller Coaster fast dives & inversions
      this.setPannerPosition(
        bus.bakunawa.panner,
        thrills.bakunawa.pos.x,
        thrills.bakunawa.pos.y,
        thrills.bakunawa.pos.z
      );
      bus.bakunawa.cooldown -= dt;
      if (thrills.bakunawa.intensity > 0.45 && bus.bakunawa.cooldown <= 0) {
        const dist = camPos.distanceTo(thrills.bakunawa.pos);
        if (dist < 78) {
          this.playRiderThrillShout(
            bus.bakunawa.gain,
            thrills.bakunawa.inverted ? 'scream' : 'whoop',
            thrills.bakunawa.intensity,
            eco ? 1 : 2
          );
        }
        bus.bakunawa.cooldown = (thrills.bakunawa.inverted ? 0.65 : 1.15) * (eco ? 1.4 : 1.0);
      }

      // 2. Drop Tower free-fall scream chorus
      this.setPannerPosition(
        bus.tower.panner,
        thrills.tower.pos.x,
        thrills.tower.pos.y,
        thrills.tower.pos.z
      );
      bus.tower.cooldown -= dt;
      if (thrills.tower.phase === 'FREE-FALL DROP!' && bus.tower.cooldown <= 0) {
        const dist = camPos.distanceTo(thrills.tower.pos);
        if (dist < 88) {
          this.playRiderThrillShout(
            bus.tower.gain,
            'scream',
            thrills.tower.intensity,
            eco ? 2 : 3
          );
        }
        bus.tower.cooldown = 0.42 * (eco ? 1.45 : 1.0);
      }

      // 3. Lipad ng Sarimanok soaring sky-bank cheers
      this.setPannerPosition(
        bus.sarimanok.panner,
        thrills.sarimanok.pos.x,
        thrills.sarimanok.pos.y,
        thrills.sarimanok.pos.z
      );
      bus.sarimanok.cooldown -= dt;
      if (thrills.sarimanok.intensity > 0.4 && bus.sarimanok.cooldown <= 0) {
        const dist = camPos.distanceTo(thrills.sarimanok.pos);
        if (dist < 68) {
          this.playRiderThrillShout(bus.sarimanok.gain, 'whoop', thrills.sarimanok.intensity * 0.85, 1);
        }
        bus.sarimanok.cooldown = 1.65 * (eco ? 1.4 : 1.0);
      }

      // 4. Agos ng Diwata Rapids waterfall splash cheers
      this.setPannerPosition(
        bus.diwata.panner,
        thrills.diwata.pos.x,
        thrills.diwata.pos.y,
        thrills.diwata.pos.z
      );
      bus.diwata.cooldown -= dt;
      if (thrills.diwata.intensity > 0.45 && bus.diwata.cooldown <= 0) {
        const dist = camPos.distanceTo(thrills.diwata.pos);
        if (dist < 62) {
          this.playRiderThrillShout(bus.diwata.gain, 'whoop', thrills.diwata.intensity * 0.8, 1);
        }
        bus.diwata.cooldown = 1.8 * (eco ? 1.4 : 1.0);
      }
    }
  }

  // Procedural formant-filtered rider cheering ("WOOHOO!") and thrill shouting ("AAAAAH!")
  private playRiderThrillShout(
    dest: GainNode,
    kind: 'scream' | 'whoop',
    intensity: number,
    voices: number
  ) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    for (let v = 0; v < voices; v++) {
      const startOff = v * (0.04 + Math.random() * 0.06);
      const t0 = now + startOff;
      const dur = kind === 'scream' ? 0.55 + Math.random() * 0.35 : 0.36 + Math.random() * 0.22;

      // Pitch contour: joyful rising-falling vocal arc for "Woohoo!" or high-energy "Aaaah!" glide
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const basePitch =
        kind === 'scream'
          ? 340 + Math.random() * 260 // Mixed adult/youth crowd scream pitch range
          : 280 + Math.random() * 190;

      if (kind === 'scream') {
        osc.frequency.setValueAtTime(basePitch * 0.92, t0);
        osc.frequency.exponentialRampToValueAtTime(basePitch * 1.24, t0 + dur * 0.32);
        osc.frequency.exponentialRampToValueAtTime(basePitch * 0.88, t0 + dur);
      } else {
        osc.frequency.setValueAtTime(basePitch * 0.85, t0);
        osc.frequency.exponentialRampToValueAtTime(basePitch * 1.48, t0 + dur * 0.45);
        osc.frequency.exponentialRampToValueAtTime(basePitch * 1.12, t0 + dur);
      }

      // Dual parallel vocal vowel formant filters ("Ah" = 780Hz / 1380Hz, "Oo-Oh" = 480Hz / 1020Hz)
      const f1 = this.ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(kind === 'scream' ? 760 + Math.random() * 120 : 460, t0);
      if (kind === 'whoop') {
        f1.frequency.exponentialRampToValueAtTime(720, t0 + dur * 0.65);
      }
      f1.Q.value = 4.2;

      const f2 = this.ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(kind === 'scream' ? 1360 + Math.random() * 240 : 980, t0);
      f2.Q.value = 5.0;

      const env = this.ctx.createGain();
      const peak = (kind === 'scream' ? 0.052 : 0.044) * intensity * (0.75 + Math.random() * 0.35);
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peak, t0 + 0.045);
      env.gain.setValueAtTime(peak * 0.85, t0 + dur * 0.65);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(f1);
      osc.connect(f2);
      f1.connect(env);
      f2.connect(env);
      env.connect(dest);

      osc.start(t0);
      osc.stop(t0 + dur + 0.04);
    }

    // Add a soft airy crowd-cheer breath burst layered underneath screams
    if (kind === 'scream' && this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      bp.Q.value = 1.6;
      const nEnv = this.ctx.createGain();
      const dur = 0.62;
      nEnv.gain.setValueAtTime(0.0001, now);
      nEnv.gain.linearRampToValueAtTime(0.055 * intensity, now + 0.08);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      nSrc.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(dest);
      nSrc.start(now, Math.random() * 1.5);
      nSrc.stop(now + dur + 0.03);
    }
  }

  /**
   * Plays a crisp celebratory brass-bell arpeggio + gentle turnstile latch click
   * whenever the player pays for a pass at Takilya ng San Pedro.
   */
  public playTicketChime() {
    if (this.disposed) return;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime + 0.02;
    const dest = this.masterGain || this.ctx.destination;

    // 3-note warm D-major pentatonic welcome chime
    const notes = [587.33, 880.0, 1174.66];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t0 = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.11, t0 + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.52);

      osc.connect(env);
      env.connect(dest);
      osc.start(t0);
      osc.stop(t0 + 0.56);
    });

    // Subtle mechanical brass turnstile click
    const clickOsc = this.ctx.createOscillator();
    clickOsc.type = 'sine';
    clickOsc.frequency.setValueAtTime(240, now + 0.24);
    clickOsc.frequency.exponentialRampToValueAtTime(95, now + 0.3);
    const clickEnv = this.ctx.createGain();
    clickEnv.gain.setValueAtTime(0.0001, now + 0.24);
    clickEnv.gain.linearRampToValueAtTime(0.07, now + 0.248);
    clickEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);
    clickOsc.connect(clickEnv);
    clickEnv.connect(dest);
    clickOsc.start(now + 0.24);
    clickOsc.stop(now + 0.32);
  }

  /**
   * Plays a cheerful, playful young Sarimanok bird chirp + golden sparkle arpeggio
   * whenever the guest greets Sari the park mascot.
   */
  public playMascotChirp() {
    if (this.disposed) return;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime + 0.015;
    const dest = this.masterGain || this.ctx.destination;

    // Two playful ascending melodic bird-chirp glides ("chirp-chirp!")
    const chirps = [
      { delay: 0.0, f0: 980, f1: 1580, dur: 0.13 },
      { delay: 0.15, f0: 1180, f1: 1960, dur: 0.16 },
    ];
    for (const ch of chirps) {
      const t0 = now + ch.delay;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(ch.f0, t0);
      osc.frequency.exponentialRampToValueAtTime(ch.f1, t0 + ch.dur * 0.72);
      osc.frequency.exponentialRampToValueAtTime(ch.f1 * 0.92, t0 + ch.dur);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + ch.dur + 0.04);

      osc.connect(env);
      env.connect(dest);
      osc.start(t0);
      osc.stop(t0 + ch.dur + 0.05);
    }

    // Soft bright golden chime sparkle on top
    const sparkle = [1318.5, 1567.98, 2093.0];
    sparkle.forEach((freq, i) => {
      if (!this.ctx) return;
      const t0 = now + 0.24 + i * 0.055;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.065, t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
      osc.connect(env);
      env.connect(dest);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });
  }

  /**
   * Subtle pitch-varied cobblestone footstep tap for Player Walk Mode.
   */
  public playFootstep(sprinting = false) {
    if (this.disposed || !this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.masterGain || this.ctx.destination;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = (sprinting ? 148 : 122) * (0.92 + Math.random() * 0.16);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.055);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(sprinting ? 0.055 : 0.036, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.068);
  }

  /**
   * Soft whoosh/thud cue for player jumping and landing.
   */
  public playJumpCue(isLand: boolean) {
    if (this.disposed || !this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.masterGain || this.ctx.destination;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    if (isLand) {
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.exponentialRampToValueAtTime(46, now + 0.09);
    } else {
      osc.frequency.setValueAtTime(155, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.09);
    }
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(isLand ? 0.065 : 0.042, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(env);
    env.connect(dest);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public dispose() {
    this.disposed = true;
    this.enabled = false;
    for (const src of this.loopingSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped sources
      }
    }
    this.loopingSources = [];
    this.zones = [];
    this.rideThrillBus = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.breezeGain = null;
    this.noiseBuffer = null;
  }
}
