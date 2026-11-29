import * as THREE from 'three';
import { markDynamicSubtree } from './SceneOptimizer';

export type WeatherState = 'calm' | 'breezy' | 'storm';

export interface WindUniforms {
  uWindTime: { value: number };
  uWindStrength: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uGustStrength: { value: number };
}

export interface TreeWindOptions {
  /** Base local Y where sway starts (0 for ground-rooted trunks/palms/reeds, -2.2 for centered icosahedron canopies) */
  baseY?: number;
  /** Vertical height normalization span */
  heightSpan?: number;
  /** Primary directional sway amplitude multiplier */
  swayAmp?: number;
  /** High-frequency leaf/frond rustle flutter amplitude */
  flutterAmp?: number;
  /** Unique cache key suffix */
  tag: string;
}

export interface LanternWindOptions {
  /** Maximum angular pendulum sway scale */
  swayScale?: number;
  /** Unique cache key suffix */
  tag: string;
}

interface WeatherPreset {
  strength: number;
  speed: number;
  gust: number;
  fogDensity: number;
  fogColor: number;
  keyIntensity: number;
  mistSpeedMul: number;
  rainOpacity: number;
}

const WEATHER_PRESETS: Record<WeatherState, WeatherPreset> = {
  calm: {
    strength: 0.34,
    speed: 1.0,
    gust: 0.24,
    fogDensity: 0.0032,
    fogColor: 0x09132b,
    keyIntensity: 1.65,
    mistSpeedMul: 1.0,
    rainOpacity: 0.0,
  },
  breezy: {
    strength: 0.92,
    speed: 1.68,
    gust: 0.65,
    fogDensity: 0.0038,
    fogColor: 0x0a1632,
    keyIntensity: 1.52,
    mistSpeedMul: 1.85,
    rainOpacity: 0.0,
  },
  storm: {
    strength: 1.72,
    speed: 2.55,
    gust: 1.22,
    fogDensity: 0.0058,
    fogColor: 0x060c1f,
    keyIntensity: 1.18,
    mistSpeedMul: 3.1,
    rainOpacity: 0.38,
  },
};

/**
 * Injects GPU vertex-shader wind displacement into any MeshStandardMaterial or MeshBasicMaterial
 * (supports both InstancedMesh and standard Mesh). Displaces in world space along uWindDir
 * using travelling valley gust waves + organic high-frequency foliage flutter.
 */
export function applyTreeWindShader(
  mat: THREE.Material,
  uniforms: WindUniforms,
  opts: TreeWindOptions
) {
  const baseY = (opts.baseY ?? 0).toFixed(3);
  const invSpan = (1 / Math.max(0.25, opts.heightSpan ?? 4.0)).toFixed(4);
  const swayAmp = (opts.swayAmp ?? 0.52).toFixed(4);
  const flutterAmp = (opts.flutterAmp ?? 0.085).toFixed(4);

  mat.customProgramCacheKey = () => `tandang-tree-wind-${opts.tag}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uGustStrength = uniforms.uGustStrength;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
uniform float uWindTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uGustStrength;`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 wpWind = vec4( transformed, 1.0 );
vec4 wpAnchor = vec4( 0.0, 0.0, 0.0, 1.0 );
#ifdef USE_INSTANCING
  wpWind = instanceMatrix * wpWind;
  wpAnchor = instanceMatrix * wpAnchor;
#endif
wpWind = modelMatrix * wpWind;
wpAnchor = modelMatrix * wpAnchor;

float hFactor = clamp( ( transformed.y - (${baseY}) ) * ${invSpan}, 0.0, 1.5 );
float flex = hFactor * hFactor;
float phaseWave = dot( wpAnchor.xz, uWindDir ) * 0.085 - uWindTime * 1.45;
float gustWave = 0.55 + 0.45 * sin( dot( wpAnchor.xz, uWindDir ) * 0.032 - uWindTime * 0.65 );
float primarySway = sin( phaseWave ) * 0.62 + sin( phaseWave * 2.13 + wpAnchor.x * 0.17 ) * 0.38;
float steadyLean = ( 0.34 + 0.66 * gustWave ) * uWindStrength;
float push = ( steadyLean * 0.55 + primarySway * ( 0.45 + uGustStrength * 0.55 ) ) * uWindStrength * ${swayAmp} * flex;

vec2 crossDir = vec2( -uWindDir.y, uWindDir.x );
float crossSway = cos( phaseWave * 1.37 + wpAnchor.z * 0.19 ) * uWindStrength * ${swayAmp} * 0.28 * flex;

// High-frequency vertex-level leaf & frond flutter
float leafRustle = sin( uWindTime * 5.2 + wpWind.x * 2.1 + wpWind.z * 1.9 + wpWind.y * 1.4 ) * ${flutterAmp} * uWindStrength * hFactor;

wpWind.xz += uWindDir * ( push + leafRustle ) + crossDir * ( crossSway + leafRustle * 0.6 );
wpWind.y -= abs( push ) * 0.14;

vec4 mvPosition = viewMatrix * wpWind;
gl_Position = projectionMatrix * mvPosition;`
    );
  };
  mat.needsUpdate = true;
}

/**
 * Injects GPU vertex-shader 3D pendulum wind sway for hanging Capiz lanterns
 * whose geometry pivots cleanly around local origin (0, 0, 0) at the top hanging hook.
 */
export function applyLanternWindShader(
  mat: THREE.Material,
  uniforms: WindUniforms,
  opts: LanternWindOptions
) {
  const swayScale = (opts.swayScale ?? 1.0).toFixed(4);

  mat.customProgramCacheKey = () => `tandang-lantern-wind-${opts.tag}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uGustStrength = uniforms.uGustStrength;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
uniform float uWindTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uGustStrength;`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 wpLan = vec4( transformed, 1.0 );
vec4 wpPivot = vec4( 0.0, 0.0, 0.0, 1.0 );
#ifdef USE_INSTANCING
  wpLan = instanceMatrix * wpLan;
  wpPivot = instanceMatrix * wpPivot;
#endif
wpLan = modelMatrix * wpLan;
wpPivot = modelMatrix * wpPivot;

vec3 relL = wpLan.xyz - wpPivot.xyz;
float lanPh = wpPivot.x * 0.73 + wpPivot.z * 0.61;
float wWave = dot( wpPivot.xz, uWindDir ) * 0.09 - uWindTime * 1.85;
float gustL = 0.55 + 0.45 * sin( dot( wpPivot.xz, uWindDir ) * 0.038 - uWindTime * 0.72 );
float swingMain = ( 0.22 * gustL + 0.78 * sin( wWave + lanPh ) * ( 0.65 + 0.35 * sin( uWindTime * 3.1 + lanPh * 1.9 ) ) ) * uWindStrength * 0.24 * ${swayScale};
float swingCross = cos( wWave * 1.28 + lanPh * 1.4 ) * uWindStrength * 0.11 * ${swayScale};

// Rigid-body-like pendulum arc keeping cord firmly anchored at top hook (relL = 0)
float hangDepth = max( 0.0, -relL.y );
vec2 crossD = vec2( -uWindDir.y, uWindDir.x );
vec2 horizShift = ( uWindDir * swingMain + crossD * swingCross ) * hangDepth;
float liftArc = min( hangDepth * 0.42, ( dot( horizShift, horizShift ) ) / max( 0.18, 2.0 * hangDepth ) );
wpLan.xz += horizShift;
wpLan.y += liftArc;

vec4 mvPosition = viewMatrix * wpLan;
gl_Position = projectionMatrix * mvPosition;`
    );
  };
  mat.needsUpdate = true;
}

export class WindWeatherController {
  public readonly uniforms: WindUniforms = {
    uWindTime: { value: 0 },
    uWindStrength: { value: WEATHER_PRESETS.calm.strength },
    uWindDir: { value: new THREE.Vector2(0.86, 0.51) },
    uGustStrength: { value: WEATHER_PRESETS.calm.gust },
  };

  private state: WeatherState = 'calm';
  private speedSmoothed = WEATHER_PRESETS.calm.speed;
  private mistMulSmoothed = WEATHER_PRESETS.calm.mistSpeedMul;
  private rainAlphaSmoothed = 0;
  private fogColorCurrent = new THREE.Color(WEATHER_PRESETS.calm.fogColor);
  private fogColorTarget = new THREE.Color(WEATHER_PRESETS.calm.fogColor);
  private eco = false;

  // Slanted twilight monsoon rain streaks (active only in 'storm' state)
  private rainMesh: THREE.InstancedMesh | null = null;
  private rainMat: THREE.MeshBasicMaterial | null = null;
  private rainDrops: { x: number; y: number; z: number; sp: number; len: number }[] = [];
  private _d = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    this.buildStormRain(scene);
  }

  private buildStormRain(scene: THREE.Scene) {
    const count = 260;
    const geo = new THREE.CylinderGeometry(0.014, 0.014, 1.35, 3);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xaad4ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    mesh.visible = false;
    markDynamicSubtree(mesh);

    for (let i = 0; i < count; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 130,
        y: Math.random() * 44,
        z: (Math.random() - 0.5) * 125,
        sp: 26 + Math.random() * 14,
        len: 0.75 + Math.random() * 0.65,
      });
    }
    scene.add(mesh);
    this.rainMesh = mesh;
    this.rainMat = mat;
  }

  public getWeather(): WeatherState {
    return this.state;
  }

  public setWeather(next: WeatherState) {
    this.state = next;
    this.fogColorTarget.setHex(WEATHER_PRESETS[next].fogColor);
  }

  public setEcoMode(eco: boolean) {
    this.eco = eco;
    if (eco && this.rainMesh) {
      this.rainMesh.visible = false;
    }
  }

  public getMistSpeedMultiplier(): number {
    return this.mistMulSmoothed;
  }

  /** Normalized wind intensity (0 = calm, ~0.5 = breezy, 1.0 = storm) for ambient audio & secondary effects */
  public getNormalizedWind(): number {
    return THREE.MathUtils.clamp((this.uniforms.uWindStrength.value - 0.25) / 1.5, 0, 1);
  }

  /**
   * Analytical CPU counterpart to applyLanternWindShader so glowing Capiz halo sprites
   * track the GPU-displaced hanging lantern shells with zero drift.
   */
  public sampleLanternOffset(
    wx: number,
    wz: number,
    hangDepth: number,
    out: THREE.Vector3,
    swayScale = 1.0
  ) {
    const dirX = this.uniforms.uWindDir.value.x;
    const dirZ = this.uniforms.uWindDir.value.y;
    const wt = this.uniforms.uWindTime.value;
    const ws = this.uniforms.uWindStrength.value;

    const lanPh = wx * 0.73 + wz * 0.61;
    const dotPos = wx * dirX + wz * dirZ;
    const wWave = dotPos * 0.09 - wt * 1.85;
    const gustL = 0.55 + 0.45 * Math.sin(dotPos * 0.038 - wt * 0.72);
    const swingMain =
      (0.22 * gustL +
        0.78 * Math.sin(wWave + lanPh) * (0.65 + 0.35 * Math.sin(wt * 3.1 + lanPh * 1.9))) *
      ws *
      0.24 *
      swayScale;
    const swingCross = Math.cos(wWave * 1.28 + lanPh * 1.4) * ws * 0.11 * swayScale;

    const hx = (dirX * swingMain - dirZ * swingCross) * hangDepth;
    const hz = (dirZ * swingMain + dirX * swingCross) * hangDepth;
    const liftArc = Math.min(hangDepth * 0.42, (hx * hx + hz * hz) / Math.max(0.18, 2 * hangDepth));
    out.set(hx, liftArc, hz);
  }

  private fogDensitySmoothed = WEATHER_PRESETS.calm.fogDensity;
  private keyScaleSmoothed = 1.0;

  public getAtmosphereState() {
    return {
      fogDensity: this.fogDensitySmoothed,
      fogColor: this.fogColorCurrent,
      keyScale: this.keyScaleSmoothed,
    };
  }

  public update(
    t: number,
    dt: number,
    scene: THREE.Scene,
    duskKey: THREE.DirectionalLight,
    externalLighting = false
  ) {
    const target = WEATHER_PRESETS[this.state];
    const k = Math.min(1, dt * 1.8);

    // Smoothly transition wind strength, speed, gusts & environmental mood
    const ecoScale = this.eco ? 0.68 : 1.0;
    this.uniforms.uWindStrength.value = THREE.MathUtils.lerp(
      this.uniforms.uWindStrength.value,
      target.strength * ecoScale,
      k
    );
    this.uniforms.uGustStrength.value = THREE.MathUtils.lerp(
      this.uniforms.uGustStrength.value,
      target.gust * ecoScale,
      k
    );
    this.speedSmoothed = THREE.MathUtils.lerp(this.speedSmoothed, target.speed, k);
    this.mistMulSmoothed = THREE.MathUtils.lerp(this.mistMulSmoothed, target.mistSpeedMul, k);

    // Smoothly integrate wind phase (never jumps when switching weather!)
    this.uniforms.uWindTime.value += dt * this.speedSmoothed;

    // Gentle organic wind-angle veer around prevailing monsoon heading
    const windAng = 0.54 + Math.sin(t * 0.14) * 0.22 + Math.cos(t * 0.07) * 0.12;
    this.uniforms.uWindDir.value.set(Math.cos(windAng), Math.sin(windAng));

    this.fogDensitySmoothed = THREE.MathUtils.lerp(this.fogDensitySmoothed, target.fogDensity, k);
    this.fogColorCurrent.lerp(this.fogColorTarget, k);
    const targetKeyScale = target.keyIntensity / WEATHER_PRESETS.calm.keyIntensity;
    this.keyScaleSmoothed = THREE.MathUtils.lerp(this.keyScaleSmoothed, targetKeyScale, k);

    // Weather-reactive Twilight Fog & Dusk Key Light mood (when not blended by CinematicLightingController)
    if (!externalLighting) {
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.density = this.fogDensitySmoothed;
        scene.fog.color.copy(this.fogColorCurrent);
      }
      duskKey.intensity = THREE.MathUtils.lerp(duskKey.intensity, target.keyIntensity, k);
    }

    // Slanted Twilight Monsoon Rain Streaks during Storm weather
    const targetRain = this.eco ? 0 : target.rainOpacity;
    this.rainAlphaSmoothed = THREE.MathUtils.lerp(this.rainAlphaSmoothed, targetRain, k);
    if (this.rainMesh && this.rainMat) {
      const showRain = this.rainAlphaSmoothed > 0.015;
      this.rainMesh.visible = showRain;
      if (showRain) {
        this.rainMat.opacity = this.rainAlphaSmoothed;
        const dirX = this.uniforms.uWindDir.value.x;
        const dirZ = this.uniforms.uWindDir.value.y;
        const windDrift = this.uniforms.uWindStrength.value * 5.2;
        const tiltZ = -dirX * 0.24;
        const tiltX = dirZ * 0.24;

        for (let i = 0; i < this.rainDrops.length; i++) {
          const d = this.rainDrops[i];
          d.y -= d.sp * dt;
          d.x += dirX * windDrift * dt;
          d.z += dirZ * windDrift * dt;
          if (d.y < 0.2) {
            d.y = 38 + Math.random() * 10;
            d.x = (Math.random() - 0.5) * 130;
            d.z = (Math.random() - 0.5) * 125;
          }
          this._d.position.set(d.x, d.y, d.z);
          this._d.rotation.set(tiltX, 0, tiltZ);
          this._d.scale.set(1, d.len, 1);
          this._d.updateMatrix();
          this.rainMesh.setMatrixAt(i, this._d.matrix);
        }
        this.rainMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
