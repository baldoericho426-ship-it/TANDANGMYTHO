import * as THREE from 'three';
import { LightingMood } from '../utils/uiState';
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
    hemiSky: 0x5678c8,
    hemiGround: 0x1b3a28,
    hemiIntensity: 1.32,
    keyColor: 0x99bbf5,
    keyIntensity: 1.38,
    keyDir: [-46, 68, 56],
    rimColor: 0xff944d,
    rimIntensity: 1.28,
    rimPos: [38, 26, -112],
    bounceColor: 0x4b74c9,
    bounceIntensity: 0.28,
    exposure: 1.04,
    envIntensity: 0.36,
    fogTint: 0x0b1634,
    fogDensityScale: 1.0,
    beamOpacity: 0.17,
    beamColor: 0xffd27a,
    skyHorizon: 0x452866,
    skyMid: 0x132459,
    skyZenith: 0x050c29,
    skyGlowWarm: 0xff7a42,
    skyGlowGold: 0xffcc6e,
    starVis: 1.0,
    moonVis: 1.0,
  },
  golden: {
    hemiSky: 0xffb36b,
    hemiGround: 0x34341e,
    hemiIntensity: 1.38,
    keyColor: 0xffb55c,
    keyIntensity: 1.72,
    keyDir: [64, 34, -58],
    rimColor: 0x7c98f2,
    rimIntensity: 0.85,
    rimPos: [-58, 38, 82],
    bounceColor: 0xff9d4d,
    bounceIntensity: 0.32,
    exposure: 1.02,
    envIntensity: 0.42,
    fogTint: 0x3b222a,
    fogDensityScale: 0.92,
    beamOpacity: 0.24,
    beamColor: 0xffd478,
    skyHorizon: 0xc95b42,
    skyMid: 0x483266,
    skyZenith: 0x151e4a,
    skyGlowWarm: 0xff8a3d,
    skyGlowGold: 0xffe48f,
    starVis: 0.22,
    moonVis: 0.45,
  },
  starlight: {
    hemiSky: 0x33529c,
    hemiGround: 0x0e211a,
    hemiIntensity: 0.94,
    keyColor: 0x749ce8,
    keyIntensity: 1.05,
    keyDir: [-52, 74, 42],
    rimColor: 0x5c85ff,
    rimIntensity: 0.88,
    rimPos: [44, 34, -108],
    bounceColor: 0x2f4d9c,
    bounceIntensity: 0.22,
    exposure: 1.0,
    envIntensity: 0.28,
    fogTint: 0x050b1d,
    fogDensityScale: 1.08,
    beamOpacity: 0.24,
    beamColor: 0xffcf70,
    skyHorizon: 0x1a1738,
    skyMid: 0x091233,
    skyZenith: 0x020514,
    skyGlowWarm: 0x5c3673,
    skyGlowGold: 0x829eff,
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
  private shadowExtentCur = 64;
  private shadowCenterCur = new THREE.Vector3(0, 0, 4);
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
    this.key.shadow.mapSize.set(2048, 2048);
    Object.assign(this.key.shadow.camera, {
      near: 12,
      far: 215,
      left: -64,
      right: 64,
      top: 64,
      bottom: -64,
    });
    this.key.shadow.bias = -0.00038;
    this.key.shadow.normalBias = 0.024;
    this.key.shadow.radius = 2.6;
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
    this.eco = eco;
    if (this.beamMesh) {
      this.beamMesh.visible = !eco;
    }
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
      // Sunrise Hub Pavilion — theatrical golden skyward solar crown shafts
      { pos: [0, 8.8, -24.0], rot: [0, 0, 0], scale: [7.4, 24.0, 7.4], color: 0xffe18c },
      { pos: [-4.2, 1.0, -20.5], rot: [-0.14, 0, -0.18], scale: [3.0, 16.0, 3.0], color: 0xffc668 },
      { pos: [4.2, 1.0, -20.5], rot: [-0.14, 0, 0.18], scale: [3.0, 16.0, 3.0], color: 0xffc668 },
      // Tore ng Gintong Susi — soaring golden key sky-beacon
      { pos: [19.8, 36.0, -25.2], rot: [0, 0, 0], scale: [5.4, 22.0, 5.4], color: 0xffe494 },
      // Dap-ay Feast Hall — warm cupola fiesta glow
      { pos: [0, 7.8, -2.0], rot: [0, 0, 0], scale: [5.6, 13.0, 5.6], color: 0xffbe64 },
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

    // Tight texel-snapped shadow frustum tracking in Walk Mode (2x sharper shadows right around the player!)
    if (!this.isSoftwareGl && !this.eco && this.key.castShadow) {
      const wantExtent = isWalkMode ? 32 : 64;
      const targetCx = isWalkMode && focusCenter ? focusCenter.x : 0;
      const targetCz = isWalkMode && focusCenter ? focusCenter.z : 4;

      const sk = 1 - Math.exp(-5.0 * Math.min(dt, 0.05));
      this.shadowExtentCur = THREE.MathUtils.lerp(this.shadowExtentCur, wantExtent, sk);
      this.shadowCenterCur.x = THREE.MathUtils.lerp(this.shadowCenterCur.x, targetCx, sk);
      this.shadowCenterCur.z = THREE.MathUtils.lerp(this.shadowCenterCur.z, targetCz, sk);

      // Snap center to ~0.5m increments so shadow edges stay rock-steady with zero pixel crawl
      const snap = this.shadowExtentCur * 2 / 2048 * 8;
      const sx = Math.round(this.shadowCenterCur.x / snap) * snap;
      const sz = Math.round(this.shadowCenterCur.z / snap) * snap;

      this.key.target.position.set(sx, 0, sz);
      this.key.position.set(sx + this.keyDirCur.x, this.keyDirCur.y, sz + this.keyDirCur.z);

      const cam = this.key.shadow.camera;
      if (Math.abs(cam.right - this.shadowExtentCur) > 0.25) {
        cam.left = -this.shadowExtentCur;
        cam.right = this.shadowExtentCur;
        cam.top = this.shadowExtentCur;
        cam.bottom = -this.shadowExtentCur;
        cam.updateProjectionMatrix();
      }
    } else {
      this.key.target.position.set(0, 0, 4);
      this.key.position.copy(this.keyDirCur);
    }
  }
}
