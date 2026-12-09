import * as THREE from 'three';
import { LightingMood, type RenderQualityPreset } from '../utils/uiState';
import { markDynamicSubtree } from './SceneOptimizer';
import { SHARED_ATMOSPHERE_UNIFORMS } from './texturesAndShaders';

export interface SkyMoodUniforms {
  uTime: { value: number };
  uHorizonCol: { value: THREE.Color };
  uMidCol: { value: THREE.Color };
  uZenithCol: { value: THREE.Color };
  uGlowWarm: { value: THREE.Color };
  uGlowGold: { value: THREE.Color };
  uStarVis: { value: number };
  uMoonVis: { value: number };
}

interface MoodPreset {
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  keyDir: [number, number, number];
  rimColor: number;
  rimIntensity: number;
  rimPos: [number, number, number];
  bounceColor: number;
  bounceIntensity: number;
  exposure: number;
  envIntensity: number;
  fogTint: number;
  fogDensityScale: number;
  beamOpacity: number;
  beamColor: number;
  skyHorizon: number;
  skyMid: number;
  skyZenith: number;
  skyGlowWarm: number;
  skyGlowGold: number;
  starVis: number;
  moonVis: number;
}

const MOOD_PRESETS: Record<LightingMood, MoodPreset> = {
  twilight: {
    hemiSky: 0x567ed6,
    hemiGround: 0x202d1e,
    hemiIntensity: 0.80,
    keyColor: 0xffc67c,
    keyIntensity: 2.75,
    keyDir: [-58, 36, 44],
    rimColor: 0x84acff,
    rimIntensity: 1.08,
    rimPos: [44, 30, -108],
    bounceColor: 0xffb05c,
    bounceIntensity: 0.24,
    exposure: 1.09,
    envIntensity: 0.90,
    fogTint: 0x2c294c, // Dreamy twilight indigo-violet aerial perspective matching horizon glow
    fogDensityScale: 2.45,
    beamOpacity: 0.22,
    beamColor: 0xffcf72,
    skyHorizon: 0x6b3a5e,
    skyMid: 0x1a2d62,
    skyZenith: 0x071130,
    skyGlowWarm: 0xff8947,
    skyGlowGold: 0xffd47a,
    starVis: 0.85,
    moonVis: 0.95,
  },
  golden: {
    hemiSky: 0xffb66c,
    hemiGround: 0x302c1a,
    hemiIntensity: 0.88,
    keyColor: 0xffaa4c,
    keyIntensity: 3.05,
    keyDir: [64, 30, -54],
    rimColor: 0x82a4f8,
    rimIntensity: 1.08,
    rimPos: [-58, 38, 82],
    bounceColor: 0xff9c46,
    bounceIntensity: 0.28,
    exposure: 1.07,
    envIntensity: 0.98,
    fogTint: 0x7a4a44, // Warm golden-hour coral-amber aerial haze dissolving far skyline into sunset
    fogDensityScale: 2.25,
    beamOpacity: 0.24,
    beamColor: 0xffd478,
    skyHorizon: 0xd46346,
    skyMid: 0x4c356b,
    skyZenith: 0x172252,
    skyGlowWarm: 0xff8f40,
    skyGlowGold: 0xffe694,
    starVis: 0.2,
    moonVis: 0.42,
  },
  starlight: {
    hemiSky: 0x3a60b5,
    hemiGround: 0x0e1d18,
    hemiIntensity: 0.64,
    keyColor: 0x9ec4ff,
    keyIntensity: 1.72,
    keyDir: [-52, 70, 42],
    rimColor: 0x6e96ff,
    rimIntensity: 1.08,
    rimPos: [44, 34, -108],
    bounceColor: 0x3456ab,
    bounceIntensity: 0.22,
    exposure: 1.05,
    envIntensity: 0.72,
    fogTint: 0x0e1634, // Deep moonlight sapphire horizon mist
    fogDensityScale: 2.65,
    beamOpacity: 0.24,
    beamColor: 0xffcf70,
    skyHorizon: 0x1c1a3d,
    skyMid: 0x0a1438,
    skyZenith: 0x020616,
    skyGlowWarm: 0x603a78,
    skyGlowGold: 0x8aa6ff,
    starVis: 1.45,
    moonVis: 1.35,
  },
};

/**
 * Orchestrates cinema-grade 3-point + hemisphere + volumetric light-shaft lighting,
 * smooth lighting mood transitions (Twilight / Golden Hour / Starlight), and
 * texel-snapped dynamic shadow frustum tracking for razor-sharp shadows in Walk Mode.
 */
export class CinematicLightingController {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private hemi: THREE.HemisphereLight;
  private key: THREE.DirectionalLight;
  private rim: THREE.DirectionalLight;
  private skyUniforms: SkyMoodUniforms | null = null;
  private isSoftwareGl: boolean;

  private mood: LightingMood = 'twilight';
  private beamMat: THREE.ShaderMaterial | null = null;
  private beamMesh: THREE.InstancedMesh | null = null;
  private beamOpacityCur = MOOD_PRESETS.twilight.beamOpacity;
  private beamColorCur = new THREE.Color(MOOD_PRESETS.twilight.beamColor);

  private targetHemiSky = new THREE.Color(MOOD_PRESETS.twilight.hemiSky);
  private targetHemiGnd = new THREE.Color(MOOD_PRESETS.twilight.hemiGround);
  private targetKeyCol = new THREE.Color(MOOD_PRESETS.twilight.keyColor);
  private targetRimCol = new THREE.Color(MOOD_PRESETS.twilight.rimColor);
  private targetBeamCol = new THREE.Color(MOOD_PRESETS.twilight.beamColor);
  private targetFogCol = new THREE.Color(MOOD_PRESETS.twilight.fogTint);
  private targetSkyH = new THREE.Color(MOOD_PRESETS.twilight.skyHorizon);
  private targetSkyM = new THREE.Color(MOOD_PRESETS.twilight.skyMid);
  private targetSkyZ = new THREE.Color(MOOD_PRESETS.twilight.skyZenith);
  private targetGlowW = new THREE.Color(MOOD_PRESETS.twilight.skyGlowWarm);
  private targetGlowG = new THREE.Color(MOOD_PRESETS.twilight.skyGlowGold);

  private keyDirCur = new THREE.Vector3(...MOOD_PRESETS.twilight.keyDir);
  private keyDirTarget = new THREE.Vector3(...MOOD_PRESETS.twilight.keyDir);
  private rimPosTarget = new THREE.Vector3(...MOOD_PRESETS.twilight.rimPos);
  private shadowExtentCur = 52;
  private shadowCenterCur = new THREE.Vector3(0, 0, 8);
  private shadowMapRes = 2048;
  private qualityPreset: RenderQualityPreset = 'high';
  private eco = false;
  private moodSettled = false;
  private lastWeatherKeyScale = -1;
  private lastWeatherFogDensity = -1;
  private lastWeatherFogHex = -1;
  private lastAltFogScale = -1;
  private readonly _fogBlendCol = new THREE.Color();

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    isSoftwareGl: boolean
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.isSoftwareGl = isSoftwareGl;

    const p = MOOD_PRESETS.twilight;
    this.hemi = new THREE.HemisphereLight(
      p.hemiSky,
      p.hemiGround,
      p.hemiIntensity + p.bounceIntensity * 0.45
    );
    scene.add(this.hemi);

    this.key = new THREE.DirectionalLight(p.keyColor, p.keyIntensity);
    this.key.position.set(...p.keyDir);
    this.key.castShadow = !isSoftwareGl;
    this.key.shadow.mapSize.set(2048, 2048);
    Object.assign(this.key.shadow.camera, {
      near: 10,
      far: 200,
      left: -52,
      right: 52,
      top: 52,
      bottom: -52,
    });
    this.key.shadow.bias = -0.00018;
    this.key.shadow.normalBias = 0.018;
    this.key.shadow.radius = 2.2;
    scene.add(this.key);
    scene.add(this.key.target);

    this.rim = new THREE.DirectionalLight(p.rimColor, p.rimIntensity);
    this.rim.position.set(...p.rimPos);
    scene.add(this.rim);

    this.buildVolumetricLightBeams(scene);
  }

  public getKeyLight(): THREE.DirectionalLight {
    return this.key;
  }

  public attachSkyUniforms(uniforms: SkyMoodUniforms) {
    this.skyUniforms = uniforms;
    this.applySkyTargetsImmediate();
  }

  public getMood(): LightingMood {
    return this.mood;
  }

  public setMood(next: LightingMood) {
    this.mood = next;
    const p = MOOD_PRESETS[next];
    this.targetHemiSky.setHex(p.hemiSky);
    this.targetHemiGnd.setHex(p.hemiGround);
    this.targetKeyCol.setHex(p.keyColor);
    this.targetRimCol.setHex(p.rimColor);
    this.targetBeamCol.setHex(p.beamColor);
    this.targetFogCol.setHex(p.fogTint);
    this.targetSkyH.setHex(p.skyHorizon);
    this.targetSkyM.setHex(p.skyMid);
    this.targetSkyZ.setHex(p.skyZenith);
    this.targetGlowW.setHex(p.skyGlowWarm);
    this.targetGlowG.setHex(p.skyGlowGold);
    this.keyDirTarget.set(...p.keyDir);
    this.rimPosTarget.set(...p.rimPos);
    this.moodSettled = false;
  }

  public setEco(eco: boolean) {
    this.setQualityPreset(eco ? 'eco' : 'high');
  }

  public setQualityPreset(preset: RenderQualityPreset, smart4k = true) {
    this.qualityPreset = preset;
    this.eco = preset === 'eco';
    if (this.beamMesh) {
      this.beamMesh.visible = !this.eco;
    }
    if (!this.isSoftwareGl && preset !== 'eco') {
      const maxTex = this.renderer.capabilities.maxTextureSize || 4096;
      const targetShadowSize =
        preset === 'ultra'
          ? smart4k
            ? 2048
            : maxTex >= 8192
              ? 4096
              : 2048
          : 2048;
      this.setShadowResolution(targetShadowSize);
    }
  }

  public setShadowResolution(size: number) {
    const safeSize = Math.max(512, Math.min(4096, size));
    if (this.shadowMapRes === safeSize) return;
    this.shadowMapRes = safeSize;
    this.key.shadow.mapSize.set(safeSize, safeSize);
    if (this.key.shadow.map) {
      this.key.shadow.map.dispose();
      this.key.shadow.map = null;
    }
    if (safeSize >= 2048) {
      this.key.shadow.bias = -0.00018;
      this.key.shadow.normalBias = 0.018;
      this.key.shadow.radius = safeSize >= 4096 ? 1.65 : 2.2;
    } else {
      this.key.shadow.bias = -0.00032;
      this.key.shadow.normalBias = 0.026;
      this.key.shadow.radius = 1.85;
    }
    this.key.shadow.needsUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;
  }

  public getShadowResolution(): number {
    return this.shadowMapRes;
  }

  private applySkyTargetsImmediate() {
    const p = MOOD_PRESETS[this.mood];
    SHARED_ATMOSPHERE_UNIFORMS.uSkyHorizon.value.setHex(p.skyHorizon);
    SHARED_ATMOSPHERE_UNIFORMS.uSkyZenith.value.setHex(p.skyZenith);
    SHARED_ATMOSPHERE_UNIFORMS.uSunColor.value.setHex(p.keyColor);
    SHARED_ATMOSPHERE_UNIFORMS.uSunDir.value.set(...p.keyDir).normalize();
    SHARED_ATMOSPHERE_UNIFORMS.uMoonVis.value = p.moonVis;
    SHARED_ATMOSPHERE_UNIFORMS.uFogColor.value.setHex(p.fogTint);
    if (!this.skyUniforms) return;
    this.skyUniforms.uHorizonCol.value.setHex(p.skyHorizon);
    this.skyUniforms.uMidCol.value.setHex(p.skyMid);
    this.skyUniforms.uZenithCol.value.setHex(p.skyZenith);
    this.skyUniforms.uGlowWarm.value.setHex(p.skyGlowWarm);
    this.skyUniforms.uGlowGold.value.setHex(p.skyGlowGold);
    this.skyUniforms.uStarVis.value = p.starVis;
    this.skyUniforms.uMoonVis.value = p.moonVis;
  }

  /**
   * Builds 1-draw-call Fresnel-softened volumetric light shafts across the park's
   * hero landmarks (Welcome Arch, Sunrise Hub, Tore ng Gintong Susi, Feast Hall,
   * Bakunawa crater, and Carousel dome) for cinema-grade depth with near-zero GPU cost.
   */
  private buildVolumetricLightBeams(scene: THREE.Scene) {
    // Open-ended tapered light cone with local origin at base (y = 0..1)
    const coneGeo = new THREE.CylinderGeometry(0.18, 1.0, 1.0, 12, 1, true);
    coneGeo.translate(0, 0.5, 0);

    const beamSpecs: {
      pos: [number, number, number];
      rot: [number, number, number];
      scale: [number, number, number];
      color: number;
    }[] = [
      // Welcome to Tandang Mythos Arch — warm golden uplight shafts framing the twin rooster guardians & arch crest
      { pos: [-7.5, 2.4, 45.9], rot: [0.04, 0, -0.10], scale: [2.4, 10.5, 2.4], color: 0xffcf72 },
      { pos: [7.5, 2.4, 45.9], rot: [0.04, 0, 0.10], scale: [2.4, 10.5, 2.4], color: 0xffcf72 },
      { pos: [-5.1, 0.4, 44.0], rot: [0.06, 0, -0.14], scale: [3.0, 14.0, 3.0], color: 0xffd275 },
      { pos: [5.1, 0.4, 44.0], rot: [0.06, 0, 0.14], scale: [3.0, 14.0, 3.0], color: 0xffd275 },
      // Sunrise Hub Pavilion — soft skyward cupola crest aura & delicate flanking colonnade uplights
      { pos: [0, 11.4, -24.0], rot: [0, 0, 0], scale: [4.8, 19.5, 4.8], color: 0xffe18c },
      { pos: [-3.4, 0.8, -19.5], rot: [-0.08, 0, -0.1], scale: [1.9, 9.5, 1.9], color: 0xffcf78 },
      { pos: [3.4, 0.8, -19.5], rot: [-0.08, 0, 0.1], scale: [1.9, 9.5, 1.9], color: 0xffcf78 },
      // Tore ng Gintong Susi — soaring vertical golden key spire sky-beacon
      { pos: [16.0, 36.8, -34.0], rot: [0, 0, 0], scale: [4.8, 22.0, 4.8], color: 0xffe494 },
      // Dap-ay Feast Hall — soft warm claraboya cupola fiesta glow
      { pos: [0, 8.2, -2.5], rot: [0, 0, 0], scale: [4.4, 11.5, 4.4], color: 0xffc670 },
      // Bakunawa Coaster — crimson-amber volcanic crater rim shaft + glowing dragon-jaw breath haze
      { pos: [-43.25, 3.6, -14.1], rot: [0.06, 0, 0.10], scale: [6.4, 19.5, 6.4], color: 0xff6228 },
      { pos: [-37.2, 3.8, -13.95], rot: [0.04, 0, -0.78], scale: [3.2, 10.5, 3.2], color: 0xff7832 },
      // Agos ng Diwata — cool bioluminescent lagoon mist shaft
      { pos: [36.0, 2.5, -14.0], rot: [-0.05, 0, -0.1], scale: [6.4, 15.5, 6.4], color: 0x4ceeff },
      // Karwahe Carousel — warm carnival spire uplift
      { pos: [26.0, 7.5, 11.5], rot: [0, 0, 0], scale: [5.0, 13.5, 5.0], color: 0xffcf78 },
    ];

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: MOOD_PRESETS.twilight.beamOpacity },
        uTint: { value: new THREE.Color(MOOD_PRESETS.twilight.beamColor) },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vInstColor;
        void main() {
          vUv = uv;
          #ifdef USE_INSTANCING_COLOR
            vInstColor = instanceColor;
          #else
            vInstColor = vec3(1.0);
          #endif
          vec4 localPos = vec4(position, 1.0);
          mat3 nMat = mat3(modelViewMatrix);
          #ifdef USE_INSTANCING
            localPos = instanceMatrix * localPos;
            nMat = mat3(modelViewMatrix * instanceMatrix);
          #endif
          vec4 mvPos = modelViewMatrix * localPos;
          vNormalView = normalize(nMat * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uTint;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vInstColor;
        void main() {
          // Soft grazing-edge Fresnel attenuation so cones never look like hard geometry edges
          float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float edgeSoft = pow(smoothstep(0.08, 0.78, ndv), 1.65);
          // Smooth bottom-to-top atmospheric dissipation
          float vFade = smoothstep(0.0, 0.22, vUv.y) * pow(1.0 - vUv.y, 1.85);
          // Gentle subtle animated air-haze shimmer
          float shimmer = 0.88 + 0.12 * sin(uTime * 0.85 + vUv.x * 12.566 + vUv.y * 5.0);
          float alpha = edgeSoft * vFade * shimmer * uOpacity;
          if (alpha < 0.003) discard;
          vec3 col = mix(vInstColor, uTint, 0.28);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
    });

    const mesh = new THREE.InstancedMesh(coneGeo, mat, beamSpecs.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    beamSpecs.forEach((b, i) => {
      dummy.position.set(...b.pos);
      dummy.rotation.set(...b.rot);
      dummy.scale.set(...b.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setHex(b.color);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    markDynamicSubtree(mesh);
    scene.add(mesh);

    this.beamMat = mat;
    this.beamMesh = mesh;
  }

  public update(
    t: number,
    dt: number,
    weatherKeyScale: number,
    weatherFogDensity: number,
    weatherFogColor: THREE.Color,
    focusCenter: THREE.Vector3 | null,
    isWalkMode: boolean,
    exploreCamDist = 60,
    camHeightY = 22
  ) {
    const p = MOOD_PRESETS[this.mood];
    const k = 1 - Math.exp(-3.4 * Math.min(dt, 0.05));
    // Camera-altitude-aware atmospheric perspective:
    //  - Street-level Walk / Low Explore (y <= 14m): full cinematic GTA-style depth haze past ~70m
    //    that cleanly hides far LOD transitions while keeping foreground 0-45m razor-sharp.
    //  - High aerial Overview / Tour (y >= 58m): gently relaxes fog density (0.56x) so the entire
    //    theme park stays vibrant and crisp from above while the outer horizon still melts softly!
    const altT = THREE.MathUtils.clamp((camHeightY - 14) / 44, 0, 1);
    const altFogScale = isWalkMode ? 1.04 : THREE.MathUtils.lerp(1.0, 0.56, altT * altT * (3 - 2 * altT));

    const fogHex = weatherFogColor.getHex();
    const weatherChanged =
      Math.abs(weatherKeyScale - this.lastWeatherKeyScale) > 0.001 ||
      Math.abs(weatherFogDensity - this.lastWeatherFogDensity) > 0.00001 ||
      Math.abs(altFogScale - this.lastAltFogScale) > 0.004 ||
      fogHex !== this.lastWeatherFogHex;

    if (!this.moodSettled || weatherChanged) {
      this.lastWeatherKeyScale = weatherKeyScale;
      this.lastWeatherFogDensity = weatherFogDensity;
      this.lastAltFogScale = altFogScale;
      this.lastWeatherFogHex = fogHex;

      // Smoothly damp lights + environment + exposure
      this.hemi.color.lerp(this.targetHemiSky, k);
      this.hemi.groundColor.lerp(this.targetHemiGnd, k);
      this.hemi.intensity = THREE.MathUtils.lerp(
        this.hemi.intensity,
        p.hemiIntensity + p.bounceIntensity * 0.45,
        k
      );

      this.key.color.lerp(this.targetKeyCol, k);
      this.key.intensity = THREE.MathUtils.lerp(this.key.intensity, p.keyIntensity * weatherKeyScale, k);
      this.keyDirCur.lerp(this.keyDirTarget, k);

      this.rim.color.lerp(this.targetRimCol, k);
      this.rim.intensity = THREE.MathUtils.lerp(this.rim.intensity, p.rimIntensity, k);
      this.rim.position.lerp(this.rimPosTarget, k);

      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
        this.renderer.toneMappingExposure,
        p.exposure,
        k
      );
      this.scene.environmentIntensity = THREE.MathUtils.lerp(
        this.scene.environmentIntensity,
        p.envIntensity,
        k
      );

      // Blend mood aerial-perspective horizon tint seamlessly with active weather & altitude fog density
      if (this.scene.fog instanceof THREE.FogExp2) {
        const targetDensity = THREE.MathUtils.clamp(
          weatherFogDensity * p.fogDensityScale * altFogScale,
          0.0024,
          0.011
        );
        this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, targetDensity, k);
        this._fogBlendCol.lerpColors(weatherFogColor, this.targetFogCol, 0.78);
        this.scene.fog.color.lerp(this._fogBlendCol, k);
        SHARED_ATMOSPHERE_UNIFORMS.uFogColor.value.copy(this.scene.fog.color);
        SHARED_ATMOSPHERE_UNIFORMS.uFogDensity.value = this.scene.fog.density;
      }

      // Sync shared atmosphere uniforms for all water shaders & dynamic sky dome scattering
      SHARED_ATMOSPHERE_UNIFORMS.uSkyHorizon.value.lerp(this.targetSkyH, k);
      SHARED_ATMOSPHERE_UNIFORMS.uSkyZenith.value.lerp(this.targetSkyZ, k);
      SHARED_ATMOSPHERE_UNIFORMS.uSunColor.value.copy(this.key.color);
      SHARED_ATMOSPHERE_UNIFORMS.uSunDir.value.copy(this.keyDirCur).normalize();
      SHARED_ATMOSPHERE_UNIFORMS.uMoonVis.value = THREE.MathUtils.lerp(
        SHARED_ATMOSPHERE_UNIFORMS.uMoonVis.value,
        p.moonVis,
        k
      );

      // Update sky dome uniforms smoothly
      if (this.skyUniforms) {
        this.skyUniforms.uHorizonCol.value.lerp(this.targetSkyH, k);
        this.skyUniforms.uMidCol.value.lerp(this.targetSkyM, k);
        this.skyUniforms.uZenithCol.value.lerp(this.targetSkyZ, k);
        this.skyUniforms.uGlowWarm.value.lerp(this.targetGlowW, k);
        this.skyUniforms.uGlowGold.value.lerp(this.targetGlowG, k);
        this.skyUniforms.uStarVis.value = THREE.MathUtils.lerp(this.skyUniforms.uStarVis.value, p.starVis, k);
        this.skyUniforms.uMoonVis.value = THREE.MathUtils.lerp(this.skyUniforms.uMoonVis.value, p.moonVis, k);
      }

      // Volumetric light beam color/opacity transition
      if (this.beamMat && !this.eco) {
        this.beamOpacityCur = THREE.MathUtils.lerp(this.beamOpacityCur, p.beamOpacity, k);
        this.beamMat.uniforms.uOpacity.value = this.beamOpacityCur;
        this.beamColorCur.lerp(this.targetBeamCol, k);
        this.beamMat.uniforms.uTint.value.copy(this.beamColorCur);
      }

      if (
        !weatherChanged &&
        this.keyDirCur.distanceToSquared(this.keyDirTarget) < 1e-4 &&
        Math.abs(this.key.intensity - p.keyIntensity * weatherKeyScale) < 0.002 &&
        Math.abs(this.renderer.toneMappingExposure - p.exposure) < 0.001 &&
        Math.abs(this.beamOpacityCur - p.beamOpacity) < 0.001
      ) {
        this.moodSettled = true;
      }
    }

    // Volumetric light beam shimmer time always advances
    if (this.beamMat && !this.eco) {
      this.beamMat.uniforms.uTime.value = t;
    }

    // Tight texel-snapped shadow frustum tracking: adapts smoothly for BOTH Walk Mode AND close-up Explore Mode
    // zoom-ins (e.g. inspecting Sari or the Welcome Arch) so close-range shadows reach crisp ~2cm texel precision!
    let shadowChanged = false;
    if (!this.isSoftwareGl && !this.eco && this.key.castShadow) {
      const isUltra = this.qualityPreset === 'ultra';
      const closeZoomNorm = !isWalkMode && focusCenter
        ? THREE.MathUtils.clamp((38 - exploreCamDist) / 26, 0, 1)
        : 0;
      const parkExtent = isUltra ? 62 : 54;
      const closeExtent = isUltra ? 24 : 22;
      const wantExtent = isWalkMode
        ? closeExtent
        : THREE.MathUtils.lerp(parkExtent, closeExtent, closeZoomNorm);
      const targetCx = focusCenter
        ? isWalkMode
          ? focusCenter.x
          : THREE.MathUtils.lerp(0, focusCenter.x, closeZoomNorm)
        : 0;
      const targetCz = focusCenter
        ? isWalkMode
          ? focusCenter.z
          : THREE.MathUtils.lerp(6, focusCenter.z, closeZoomNorm)
        : 6;

      const sk = 1 - Math.exp(-5.0 * Math.min(dt, 0.05));
      this.shadowExtentCur = THREE.MathUtils.lerp(this.shadowExtentCur, wantExtent, sk);
      this.shadowCenterCur.x = THREE.MathUtils.lerp(this.shadowCenterCur.x, targetCx, sk);
      this.shadowCenterCur.z = THREE.MathUtils.lerp(this.shadowCenterCur.z, targetCz, sk);

      // Snap center to active shadow texel grid so shadow edges stay rock-steady with zero pixel crawl
      const snap = ((this.shadowExtentCur * 2) / this.shadowMapRes) * 2;
      const sx = Math.round(this.shadowCenterCur.x / snap) * snap;
      const sz = Math.round(this.shadowCenterCur.z / snap) * snap;

      const nextPosX = sx + this.keyDirCur.x;
      const nextPosY = this.keyDirCur.y;
      const nextPosZ = sz + this.keyDirCur.z;

      if (
        Math.abs(this.key.target.position.x - sx) > 0.01 ||
        Math.abs(this.key.target.position.z - sz) > 0.01 ||
        Math.abs(this.key.position.x - nextPosX) > 0.04 ||
        Math.abs(this.key.position.y - nextPosY) > 0.04 ||
        Math.abs(this.key.position.z - nextPosZ) > 0.04
      ) {
        shadowChanged = true;
      }

      this.key.target.position.set(sx, 0, sz);
      this.key.position.set(nextPosX, nextPosY, nextPosZ);

      const cam = this.key.shadow.camera;
      if (Math.abs(cam.right - this.shadowExtentCur) > 0.25) {
        cam.left = -this.shadowExtentCur;
        cam.right = this.shadowExtentCur;
        cam.top = this.shadowExtentCur;
        cam.bottom = -this.shadowExtentCur;
        cam.updateProjectionMatrix();
        shadowChanged = true;
      }
    } else {
      this.key.target.position.set(0, 0, 4);
      this.key.position.copy(this.keyDirCur);
    }

    return shadowChanged;
  }
}
