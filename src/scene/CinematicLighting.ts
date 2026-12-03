import * as THREE from 'three';
import { LightingMood, type RenderQualityPreset } from '../utils/uiState';
import { markDynamicSubtree } from './SceneOptimizer';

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
    hemiSky: 0x6288d4,
    hemiGround: 0x263a24,
    hemiIntensity: 1.12,
    keyColor: 0xffce8c,
    keyIntensity: 2.08,
    keyDir: [-54, 48, 48],
    rimColor: 0x86a8f2,
    rimIntensity: 0.78,
    rimPos: [44, 30, -108],
    bounceColor: 0xffb366,
    bounceIntensity: 0.24,
    exposure: 1.06,
    envIntensity: 0.72,
    fogTint: 0x161f3b,
    fogDensityScale: 0.88,
    beamOpacity: 0.16,
    beamColor: 0xffd27a,
    skyHorizon: 0x6b3a5e,
    skyMid: 0x1a2d62,
    skyZenith: 0x071130,
    skyGlowWarm: 0xff8947,
    skyGlowGold: 0xffd47a,
    starVis: 0.85,
    moonVis: 0.95,
  },
  golden: {
    hemiSky: 0xffb873,
    hemiGround: 0x38361f,
    hemiIntensity: 1.24,
    keyColor: 0xffae52,
    keyIntensity: 2.42,
    keyDir: [64, 32, -54],
    rimColor: 0x7fa0f5,
    rimIntensity: 0.82,
    rimPos: [-58, 38, 82],
    bounceColor: 0xff9d4d,
    bounceIntensity: 0.3,
    exposure: 1.05,
    envIntensity: 0.84,
    fogTint: 0x42262c,
    fogDensityScale: 0.82,
    beamOpacity: 0.22,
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
    hemiSky: 0x3b5eb0,
    hemiGround: 0x10241b,
    hemiIntensity: 0.92,
    keyColor: 0x8db6ff,
    keyIntensity: 1.22,
    keyDir: [-52, 72, 42],
    rimColor: 0x6990ff,
    rimIntensity: 0.86,
    rimPos: [44, 34, -108],
    bounceColor: 0x3556a8,
    bounceIntensity: 0.22,
    exposure: 1.02,
    envIntensity: 0.52,
    fogTint: 0x070e24,
    fogDensityScale: 0.98,
    beamOpacity: 0.22,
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
  private shadowMapRes = 1024;
  private qualityPreset: RenderQualityPreset = 'high';
  private eco = false;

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
    this.key.shadow.mapSize.set(1024, 1024);
    Object.assign(this.key.shadow.camera, {
      near: 10,
      far: 200,
      left: -52,
      right: 52,
      top: 52,
      bottom: -52,
    });
    this.key.shadow.bias = -0.00034;
    this.key.shadow.normalBias = 0.028;
    this.key.shadow.radius = 1.5;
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
          : 1024;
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
      this.key.shadow.bias = -0.00022;
      this.key.shadow.normalBias = 0.018;
      this.key.shadow.radius = safeSize >= 4096 ? 1.15 : 1.35;
    } else {
      this.key.shadow.bias = -0.00034;
      this.key.shadow.normalBias = 0.028;
      this.key.shadow.radius = 1.5;
    }
    this.key.shadow.needsUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;
  }

  public getShadowResolution(): number {
    return this.shadowMapRes;
  }

  private applySkyTargetsImmediate() {
    if (!this.skyUniforms) return;
    const p = MOOD_PRESETS[this.mood];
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
      // Welcome to Tandang Mythos Arch — subtle golden halo wash flanking the sunburst
      { pos: [-5.1, 0.4, 44.0], rot: [0.06, 0, -0.14], scale: [3.2, 14.5, 3.2], color: 0xffd275 },
      { pos: [5.1, 0.4, 44.0], rot: [0.06, 0, 0.14], scale: [3.2, 14.5, 3.2], color: 0xffd275 },
      // Sunrise Hub Pavilion — soft skyward cupola crest aura & delicate flanking colonnade uplights
      { pos: [0, 11.4, -24.0], rot: [0, 0, 0], scale: [4.8, 19.5, 4.8], color: 0xffe18c },
      { pos: [-3.4, 0.8, -19.5], rot: [-0.08, 0, -0.1], scale: [1.9, 9.5, 1.9], color: 0xffcf78 },
      { pos: [3.4, 0.8, -19.5], rot: [-0.08, 0, 0.1], scale: [1.9, 9.5, 1.9], color: 0xffcf78 },
      // Tore ng Gintong Susi — soaring vertical golden key spire sky-beacon
      { pos: [16.0, 36.8, -34.0], rot: [0, 0, 0], scale: [4.8, 22.0, 4.8], color: 0xffe494 },
      // Dap-ay Feast Hall — soft warm claraboya cupola fiesta glow
      { pos: [0, 8.2, -2.5], rot: [0, 0, 0], scale: [4.4, 11.5, 4.4], color: 0xffc670 },
      // Bakunawa Coaster — crimson-amber volcanic rim shaft
      { pos: [-34.0, 4.0, -20.0], rot: [0.08, 0, 0.12], scale: [6.8, 19.0, 6.8], color: 0xff6e38 },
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
    isWalkMode: boolean
  ) {
    const p = MOOD_PRESETS[this.mood];
    const k = 1 - Math.exp(-3.4 * Math.min(dt, 0.05));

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

    // Blend mood fog tint seamlessly with active weather fog density/color
    if (this.scene.fog instanceof THREE.FogExp2) {
      const targetDensity = weatherFogDensity * p.fogDensityScale;
      this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, targetDensity, k);
      this.scene.fog.color.lerpColors(weatherFogColor, this.targetFogCol, 0.62);
    }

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

    // Volumetric light beam uniforms
    if (this.beamMat && !this.eco) {
      this.beamMat.uniforms.uTime.value = t;
      this.beamOpacityCur = THREE.MathUtils.lerp(this.beamOpacityCur, p.beamOpacity, k);
      this.beamMat.uniforms.uOpacity.value = this.beamOpacityCur;
      this.beamColorCur.lerp(this.targetBeamCol, k);
      this.beamMat.uniforms.uTint.value.copy(this.beamColorCur);
    }

    // Tight texel-snapped shadow frustum tracking matched to active shadowMapRes (1024px High / 2048-4096px Ultra)
    let shadowChanged = false;
    if (!this.isSoftwareGl && !this.eco && this.key.castShadow) {
      const isUltra = this.qualityPreset === 'ultra';
      const wantExtent = isWalkMode ? (isUltra ? 30 : 26) : (isUltra ? 62 : 52);
      const targetCx = isWalkMode && focusCenter ? focusCenter.x : 0;
      const targetCz = isWalkMode && focusCenter ? focusCenter.z : 4;

      const sk = 1 - Math.exp(-5.0 * Math.min(dt, 0.05));
      this.shadowExtentCur = THREE.MathUtils.lerp(this.shadowExtentCur, wantExtent, sk);
      this.shadowCenterCur.x = THREE.MathUtils.lerp(this.shadowCenterCur.x, targetCx, sk);
      this.shadowCenterCur.z = THREE.MathUtils.lerp(this.shadowCenterCur.z, targetCz, sk);

      // Snap center to active shadow texel grid so shadow edges stay rock-steady with zero pixel crawl
      const snap = ((this.shadowExtentCur * 2) / this.shadowMapRes) * 4;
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
