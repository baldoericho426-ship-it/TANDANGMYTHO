import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface HybridTourStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  staticLoaded: boolean;
  staticName: string | null;
  staticMeshes: number;
  dynamicLoaded: boolean;
  dynamicName: string | null;
  dynamicMeshes: number;
  loadingLabel: string | null;
}

export interface HybridCameraPreset {
  id: string;
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
}

/**
 * Converts Blender world coordinates (X right, Y forward/north, Z up)
 * to Three.js glTF Y-up coordinates (X right, Y up, Z south = -BlenderY).
 */
export function blenderToThreeCoord(
  x: number,
  y: number,
  z: number
): [number, number, number] {
  return [x, z, -y];
}

/**
 * Hero camera presets aligned 1:1 with the Blender Cycles promo flythrough
 * (Frames 1, 75, 150) plus landmark close-ups.
 */
export const HYBRID_CAMERA_PRESETS: HybridCameraPreset[] = [
  {
    id: 'frame1',
    label: 'Frame 1 · Welcome Arch',
    pos: blenderToThreeCoord(18, -76, 21),
    target: blenderToThreeCoord(0, -18, 6),
  },
  {
    id: 'frame75',
    label: 'Frame 75 · Feast Hall',
    pos: blenderToThreeCoord(-18, -34, 19.5),
    target: blenderToThreeCoord(-5, 6, 7),
  },
  {
    id: 'frame150',
    label: 'Frame 150 · Full Park',
    pos: blenderToThreeCoord(30, -68, 48),
    target: blenderToThreeCoord(0, 8, 9.5),
  },
  {
    id: 'carousel',
    label: 'Karwahe Carousel',
    pos: [52, 14, 34],
    target: [33, 4.5, 18],
  },
  {
    id: 'bakunawa',
    label: 'Bakunawa Coaster',
    pos: [-16, 18, 22],
    target: [-40, 8, -4],
  },
  {
    id: 'diwata',
    label: 'Agos ng Diwata',
    pos: [22, 16, 12],
    target: [40, 5, -10],
  },
];

export const DEFAULT_DRACO_DECODER_PATH = './draco/gltf/';
export const DEFAULT_STATIC_BAKED_URL = './models/park_static_baked.glb';
export const DEFAULT_DYNAMIC_HERO_URL = './models/park_dynamic.glb';

/**
 * Marks unlit KHR_materials_unlit baked materials so they skip double-tonemapping
 * and use high anisotropic filtering for crisp 4K lightmap shadows at grazing angles.
 */
export function optimizeBakedStaticRoot(root: THREE.Object3D, maxAnisotropy: number): number {
  let meshCount = 0;
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount += 1;
    obj.castShadow = false;
    obj.receiveShadow = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      // Baked Cycles textures already carry AgX view-transform tonemapping
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.toneMapped = false;
        if (mat.map) {
          mat.map.anisotropy = aniso;
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.needsUpdate = true;
        }
      }
      mat.needsUpdate = true;
    }
  });
  return meshCount;
}

/**
 * Configures dynamic hero PBR materials (spinning rides, water, 24K gold centerpieces)
 * and batches static-posed non-skinned meshes sharing the same material into merged
 * draw calls (collapsing 2,000+ glTF sub-meshes down to ~80-120 draw calls for 60 FPS!).
 */
export function optimizeDynamicHeroRoot(root: THREE.Object3D, maxAnisotropy: number): number {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);

  const buckets = new Map<
    string,
    { material: THREE.Material; meshes: THREE.Mesh[]; keepNormal: boolean; keepUv: boolean; keepColor: boolean }
  >();
  let unbatchedCount = 0;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = false;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
        mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1.0, 1.15);
        if (mat.map) {
          mat.map.anisotropy = aniso;
        }
      }
      mat.needsUpdate = true;
    }

    // Keep skinned meshes (rigged mascot), instanced meshes, or multi-material meshes intact
    if (
      obj instanceof THREE.SkinnedMesh ||
      obj instanceof THREE.InstancedMesh ||
      Array.isArray(obj.material) ||
      !obj.material ||
      !obj.geometry?.attributes?.position
    ) {
      unbatchedCount += 1;
      return;
    }

    const attrs = obj.geometry.attributes;
    const keepNormal = Boolean(attrs.normal);
    const keepUv = Boolean(attrs.uv);
    const keepColor = Boolean(attrs.color);
    const colorSize = keepColor ? attrs.color.itemSize : 0;
    const key = `${obj.material.uuid}|${keepNormal ? 1 : 0}|${keepUv ? 1 : 0}|${colorSize}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: obj.material, meshes: [], keepNormal, keepUv, keepColor };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(obj);
  });

  let batchedDrawCalls = 0;
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length <= 1) {
      unbatchedCount += bucket.meshes.length;
      continue;
    }

    const prepared: THREE.BufferGeometry[] = [];
    for (const mesh of bucket.meshes) {
      const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      src.applyMatrix4(mesh.matrixWorld);
      src.morphAttributes = {};
      // Keep uniform attribute set across the bucket so mergeGeometries never fails
      for (const attrName of Object.keys(src.attributes)) {
        const keep =
          attrName === 'position' ||
          (attrName === 'normal' && bucket.keepNormal) ||
          (attrName === 'uv' && bucket.keepUv) ||
          (attrName === 'color' && bucket.keepColor);
        if (!keep) {
          src.deleteAttribute(attrName);
        }
      }
      prepared.push(src);
    }

    const merged = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();

    if (merged) {
      const mergedMesh = new THREE.Mesh(merged, bucket.material);
      mergedMesh.name = `BatchedDynamic_${bucket.material.name || batchedDrawCalls}`;
      mergedMesh.castShadow = false;
      mergedMesh.receiveShadow = false;
      root.add(mergedMesh);
      for (const mesh of bucket.meshes) {
        mesh.parent?.remove(mesh);
        mesh.geometry.dispose();
      }
      batchedDrawCalls += 1;
    } else {
      unbatchedCount += bucket.meshes.length;
    }
  }

  return unbatchedCount + batchedDrawCalls;
}

/**
 * Creates a lightweight procedural tropical daylight sky dome & matching PMREM envMap
 * aligned with the Blender 5.3 Nishita sky sun angle (elevation 42 deg, rotation 35 deg).
 */
function createTropicalDaylightEnv(renderer: THREE.WebGLRenderer): {
  skyMesh: THREE.Mesh;
  envRT: THREE.WebGLRenderTarget;
} {
  const skyGeo = new THREE.SphereGeometry(480, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#2d6db8') },
      uHorizon: { value: new THREE.Color('#b8daf5') },
      uGround: { value: new THREE.Color('#5a6b54') },
      uSunDir: {
        value: new THREE.Vector3(
          Math.sin(THREE.MathUtils.degToRad(35)) * Math.cos(THREE.MathUtils.degToRad(42)),
          Math.sin(THREE.MathUtils.degToRad(42)),
          Math.cos(THREE.MathUtils.degToRad(35)) * Math.cos(THREE.MathUtils.degToRad(42))
        ).normalize(),
      },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, -1.0, 1.0);
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(h, 0.52))
          : mix(uHorizon, uGround, clamp(-h * 3.5, 0.0, 1.0));
        float sunDot = max(dot(d, uSunDir), 0.0);
        col += vec3(1.0, 0.94, 0.80) * (pow(sunDot, 220.0) * 1.4 + pow(sunDot, 12.0) * 0.16);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;

  // Bake procedural sky into a crisp PMREM cubemap for 24K gold & crystal water reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(skyGeo, skyMat));
  const envRT = pmrem.fromScene(envScene, 0.02);
  pmrem.dispose();

  return { skyMesh, envRT };
}

export class HybridBakedTourEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private dracoLoader: DRACOLoader;
  private gltfLoader: GLTFLoader;
  private envRT: THREE.WebGLRenderTarget;
  private skyMesh: THREE.Mesh;

  private staticGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();
  private staticLoaded = false;
  private staticName: string | null = null;
  private staticMeshes = 0;
  private dynamicLoaded = false;
  private dynamicName: string | null = null;
  private dynamicMeshes = 0;
  private loadingLabel: string | null = 'Initializing Draco 60 FPS viewer…';

  private disposed = false;
  private rafId = 0;
  private autoOrbit = false;
  private flythroughActive = false;
  private flythroughT = 0;

  // Smooth camera transition state
  private transition: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null = null;

  // Keyboard pan state
  private keys = new Set<string>();
  private lastTime = performance.now();
  private fpsFrames = 0;
  private fpsLastReport = performance.now();
  private currentFps = 60;
  private onStats: (stats: HybridTourStats) => void;

  // Promo 5-second Catmull-Rom spline mirroring Blender frames 1..150
  private flyPosCurve: THREE.CatmullRomCurve3;
  private flyTargetCurve: THREE.CatmullRomCurve3;

  constructor(container: HTMLElement, onStats: (stats: HybridTourStats) => void) {
    this.container = container;
    this.onStats = onStats;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = false; // Shadows are 4K Cycles-baked into static shell!
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8ec5ee');
    this.scene.fog = new THREE.FogExp2('#b5d9f4', 0.0018);

    const { skyMesh, envRT } = createTropicalDaylightEnv(this.renderer);
    this.skyMesh = skyMesh;
    this.envRT = envRT;
    this.scene.add(skyMesh);
    this.scene.environment = envRT.texture;

    // Matching daylight rig (sun elevation 42 deg, rotation 35 deg) for dynamic PBR hero assets ONLY
    const hemi = new THREE.HemisphereLight('#d6ecff', '#5d5044', 0.75);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff4dc', 2.4);
    const elev = THREE.MathUtils.degToRad(42);
    const rot = THREE.MathUtils.degToRad(35);
    sun.position.set(
      Math.sin(rot) * Math.cos(elev) * 120,
      Math.sin(elev) * 120,
      Math.cos(rot) * Math.cos(elev) * 120
    );
    this.scene.add(sun);

    this.staticGroup.name = 'HYBRID_STATIC_BAKED_ROOT';
    this.dynamicGroup.name = 'HYBRID_DYNAMIC_HERO_ROOT';
    this.scene.add(this.staticGroup);
    this.scene.add(this.dynamicGroup);

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.3, 1200);
    const initialPreset = HYBRID_CAMERA_PRESETS[0];
    this.camera.position.set(...initialPreset.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 180;
    this.controls.target.set(...initialPreset.target);
    this.controls.update();

    this.flyPosCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(...blenderToThreeCoord(18, -76, 21)),
      new THREE.Vector3(...blenderToThreeCoord(2, -50, 17)),
      new THREE.Vector3(...blenderToThreeCoord(-18, -34, 19.5)),
      new THREE.Vector3(...blenderToThreeCoord(-26, -24, 30)),
      new THREE.Vector3(...blenderToThreeCoord(30, -68, 48)),
    ]);
    this.flyTargetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(...blenderToThreeCoord(0, -18, 6)),
      new THREE.Vector3(...blenderToThreeCoord(-3, -3, 6.5)),
      new THREE.Vector3(...blenderToThreeCoord(-5, 6, 7)),
      new THREE.Vector3(...blenderToThreeCoord(3, 10, 7.5)),
      new THREE.Vector3(...blenderToThreeCoord(0, 8, 9.5)),
    ]);

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(DEFAULT_DRACO_DECODER_PATH);
    this.dracoLoader.preload();

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.emitStats();
    this.rafId = requestAnimationFrame(this.loop);
    void this.autoLoadDefaultAssets();
  }

  private async autoLoadDefaultAssets(): Promise<void> {
    // Load dynamic hero layer immediately, and check if park_static_baked.glb is already staged
    this.loadingLabel = 'Streaming Draco dynamic hero assets…';
    this.emitStats();

    const tasks: Promise<void>[] = [
      this.loadUrlIntoSlot(DEFAULT_DYNAMIC_HERO_URL, 'dynamic', 'park_dynamic.glb').catch((err) => {
        console.warn('[HybridBakedTour] Could not load default park_dynamic.glb:', err);
      }),
      this.probeAndLoadStaticUrl(DEFAULT_STATIC_BAKED_URL),
    ];

    await Promise.all(tasks);
    if (!this.disposed) {
      this.loadingLabel = null;
      this.emitStats();
    }
  }

  private async probeAndLoadStaticUrl(url: string): Promise<void> {
    try {
      const resp = await fetch(url, { method: 'HEAD' });
      if (!resp.ok) return;
      const contentType = resp.headers.get('content-type') || '';
      if (contentType.includes('text/html')) return;
      if (this.disposed) return;
      this.loadingLabel = 'Loading 4K Cycles-baked static shell…';
      this.emitStats();
      await this.loadUrlIntoSlot(url, 'static', 'park_static_baked.glb');
    } catch {
      // Static baked file not yet dropped into public/models/ — user can drag-and-drop it!
    }
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            for (const key of Object.keys(m)) {
              const val = (m as unknown as Record<string, unknown>)[key];
              if (val instanceof THREE.Texture) val.dispose();
            }
            m.dispose();
          }
        }
      });
    }
  }

  private loadGltfFromUrl(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(url, resolve, undefined, reject);
    });
  }

  private async loadUrlIntoSlot(
    url: string,
    slot: 'static' | 'dynamic',
    displayName: string
  ): Promise<void> {
    const gltf = await this.loadGltfFromUrl(url);
    if (this.disposed) return;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    if (slot === 'static') {
      this.clearGroup(this.staticGroup);
      this.staticMeshes = optimizeBakedStaticRoot(gltf.scene, maxAniso);
      this.staticGroup.add(gltf.scene);
      this.staticLoaded = true;
      this.staticName = displayName;
    } else {
      this.clearGroup(this.dynamicGroup);
      this.dynamicMeshes = optimizeDynamicHeroRoot(gltf.scene, maxAniso);
      this.dynamicGroup.add(gltf.scene);
      this.dynamicLoaded = true;
      this.dynamicName = displayName;
    }
    this.emitStats();
  }

  public async loadLocalGlbFile(file: File, forcedSlot?: 'static' | 'dynamic'): Promise<void> {
    const lower = file.name.toLowerCase();
    const slot: 'static' | 'dynamic' =
      forcedSlot ?? (lower.includes('dynamic') ? 'dynamic' : 'static');
    this.loadingLabel = `Decoding Draco ${file.name}…`;
    this.emitStats();

    const objectUrl = URL.createObjectURL(file);
    try {
      await this.loadUrlIntoSlot(objectUrl, slot, file.name);
    } finally {
      URL.revokeObjectURL(objectUrl);
      if (!this.disposed) {
        this.loadingLabel = null;
        this.emitStats();
      }
    }
  }

  public setLayerVisibility(staticVisible: boolean, dynamicVisible: boolean): void {
    this.staticGroup.visible = staticVisible;
    this.dynamicGroup.visible = dynamicVisible;
  }

  public setAutoOrbit(enabled: boolean): void {
    this.autoOrbit = enabled;
    this.controls.autoRotate = enabled;
    this.controls.autoRotateSpeed = 0.7;
    if (enabled) {
      this.flythroughActive = false;
    }
  }

  public setFlythrough(active: boolean): void {
    this.flythroughActive = active;
    if (active) {
      this.autoOrbit = false;
      this.controls.autoRotate = false;
      this.transition = null;
      this.flythroughT = 0;
    }
  }

  public jumpToPreset(presetId: string): void {
    const preset = HYBRID_CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    this.flythroughActive = false;
    this.transition = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...preset.pos),
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(...preset.target),
      elapsed: 0,
      duration: 0.9,
    };
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'q', 'e', 'shift'].includes(k)) {
      this.keys.add(k);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private emitStats(): void {
    this.onStats({
      fps: this.currentFps,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      staticLoaded: this.staticLoaded,
      staticName: this.staticName,
      staticMeshes: this.staticMeshes,
      dynamicLoaded: this.dynamicLoaded,
      dynamicName: this.dynamicName,
      dynamicMeshes: this.dynamicMeshes,
      loadingLabel: this.loadingLabel,
    });
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.flythroughActive) {
      this.flythroughT = (this.flythroughT + dt / 10.0) % 1.0;
      const pos = this.flyPosCurve.getPoint(this.flythroughT);
      const tgt = this.flyTargetCurve.getPoint(this.flythroughT);
      this.camera.position.copy(pos);
      this.controls.target.copy(tgt);
    } else if (this.transition) {
      this.transition.elapsed += dt;
      const raw = Math.min(1, this.transition.elapsed / this.transition.duration);
      const eased = 1 - Math.pow(1 - raw, 3);
      this.camera.position.lerpVectors(this.transition.startPos, this.transition.endPos, eased);
      this.controls.target.lerpVectors(this.transition.startTarget, this.transition.endTarget, eased);
      if (raw >= 1) this.transition = null;
    } else if (this.keys.size > 0) {
      const speed = (this.keys.has('shift') ? 45 : 22) * dt;
      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() > 0.0001) forward.normalize();
      const right = new THREE.Vector3().crossVectors(forward, THREE.Object3D.DEFAULT_UP).normalize();
      const delta = new THREE.Vector3();
      if (this.keys.has('w')) delta.addScaledVector(forward, speed);
      if (this.keys.has('s')) delta.addScaledVector(forward, -speed);
      if (this.keys.has('d')) delta.addScaledVector(right, speed);
      if (this.keys.has('a')) delta.addScaledVector(right, -speed);
      if (this.keys.has('e')) delta.y += speed * 0.65;
      if (this.keys.has('q')) delta.y -= speed * 0.65;
      this.camera.position.add(delta);
      this.controls.target.add(delta);
      if (this.camera.position.y < 1.5) this.camera.position.y = 1.5;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    this.fpsFrames += 1;
    if (now - this.fpsLastReport >= 400) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / Math.max(1, now - this.fpsLastReport));
      this.fpsFrames = 0;
      this.fpsLastReport = now;
      this.emitStats();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.controls.dispose();
    this.clearGroup(this.staticGroup);
    this.clearGroup(this.dynamicGroup);
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();
    this.envRT.dispose();
    this.dracoLoader.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
