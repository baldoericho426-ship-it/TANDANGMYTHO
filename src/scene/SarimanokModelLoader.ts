import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { SarimanokGliderMaterials } from './ManokSculptor';
import { markDynamicSubtree } from './SceneOptimizer';

export interface SarimanokGliderModelAsset {
  body: THREE.Object3D;
  wingL: THREE.Object3D;
  wingR: THREE.Object3D;
  tail: THREE.Object3D;
}

export interface CarouselRoosterModelAssets {
  tandang: THREE.Object3D | null;
  sarimanok: THREE.Object3D | null;
  pavilion: THREE.Object3D | null;
  kalesa: THREE.Object3D | null;
  tikbalang: THREE.Object3D | null;
  bakunawa: THREE.Object3D | null;
  adarna: THREE.Object3D | null;
}

export interface BakunawaTunnelInstance {
  root: THREE.Group;
  eyes: THREE.Mesh[];
  lavaMaterials: THREE.MeshStandardMaterial[];
  exteriorMaterials: THREE.MeshStandardMaterial[];
}

export interface SariMascotModelAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

export interface ParkPersonRigAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

export interface BakunawaCoasterAssets {
  track: THREE.Object3D | null;
  leadCar: THREE.Object3D | null;
  coachCar: THREE.Object3D | null;
  tailCar: THREE.Object3D | null;
  eclipseMonument: THREE.Object3D | null;
  stationPavilion: THREE.Object3D | null;
  volcanicBrazier: THREE.Object3D | null;
}

export interface SarimanokFullAssets {
  trackPortals: THREE.Object3D | null;
  station: THREE.Object3D | null;
  bogie: THREE.Object3D | null;
  swingChariot: THREE.Object3D | null;
  hoistCable: THREE.Mesh | null;
}

export interface FeastHallBlenderAssets {
  hallMain: THREE.Object3D | null;
  diningTable: THREE.Object3D | null;
  solihiyaChair: THREE.Object3D | null;
  highTopTable: THREE.Object3D | null;
  barStool: THREE.Object3D | null;
  goldenTandangMonument: THREE.Object3D | null;
}

export interface DiwataBlenderAssets {
  canyonTerrain: THREE.Object3D | null;
  shrineArch: THREE.Object3D | null;
  footbridge: THREE.Object3D | null;
  grottoPortal: THREE.Object3D | null;
  sampaguitaBlossom: THREE.Object3D | null;
  sampaguitaLanternPost: THREE.Object3D | null;
  rapidsBoulder: THREE.Object3D | null;
  entryPortal: THREE.Object3D | null;
  raft: THREE.Object3D | null;
  dock: THREE.Object3D | null;
}

export interface ParkVillageBlenderAssets {
  tindahanAgimat: THREE.Object3D | null;
  klinikaHub: THREE.Object3D | null;
  restroomPavilion: THREE.Object3D | null;
  entranceFountain: THREE.Object3D | null;
  tandangPhotoArch: THREE.Object3D | null;
  sampaguitaMoonPhotoArch: THREE.Object3D | null;
  sampaguitaMonumentBase: THREE.Object3D | null;
  lakesideSelfieArch: THREE.Object3D | null;
  cartSorbetes: THREE.Object3D | null;
  cartKakanin: THREE.Object3D | null;
  cartInihawGrill: THREE.Object3D | null;
  gazeboBahayKubo: THREE.Object3D | null;
}

export interface SarimanokV2VehicleInstance {
  mt: THREE.Group;
  sw: THREE.Group;
  lWing: THREE.Group;
  rWing: THREE.Group;
  tail: THREE.Group;
  cableL: THREE.Mesh;
  cableR: THREE.Mesh;
  cableC: THREE.Mesh;
  cableMat: THREE.MeshStandardMaterial;
  drumL: THREE.Object3D | null;
  drumR: THREE.Object3D | null;
  wheels: THREE.Object3D[];
  latchL: THREE.Object3D | null;
  latchR: THREE.Object3D | null;
  harnessL: THREE.Object3D | null;
  harnessR: THREE.Object3D | null;
  hangingFish: THREE.Object3D | null;
}

export interface GintongSusiBlenderAssets {
  tower: THREE.Object3D | null;
  outerGondola: THREE.Object3D | null;
  innerCarriage: THREE.Object3D | null;
  catchCar: THREE.Object3D | null;
}

let cachedPromise: Promise<SarimanokGliderModelAsset | null> | null = null;
let cachedSarimanokFullPromise: Promise<SarimanokFullAssets> | null = null;
let cachedFeastHallPromise: Promise<FeastHallBlenderAssets> | null = null;
let cachedWelcomeArchPromise: Promise<THREE.Object3D | null> | null = null;
let cachedSunriseHubPromise: Promise<THREE.Object3D | null> | null = null;
let cachedParkPathwaysPromise: Promise<THREE.Object3D | null> | null = null;
let cachedParkVillagePromise: Promise<ParkVillageBlenderAssets> | null = null;
let cachedDiwataAssetsPromise: Promise<DiwataBlenderAssets> | null = null;
let cachedGintongSusiPromise: Promise<GintongSusiBlenderAssets> | null = null;
let cachedArchRoosterPromise: Promise<THREE.Object3D | null> | null = null;
let cachedCarouselModelsPromise: Promise<CarouselRoosterModelAssets> | null = null;
let cachedBakunawaTunnelPromise: Promise<THREE.Object3D | null> | null = null;
let cachedBakunawaCoasterPromise: Promise<BakunawaCoasterAssets> | null = null;
let cachedSariMascotPromise: Promise<SariMascotModelAsset | null> | null = null;
let cachedParkPersonRigPromise: Promise<ParkPersonRigAsset | null> | null = null;

const MODEL_ASSET_VERSION = 'v55';

function resolveModelUrl(filename: string): string {
  const base =
    (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}models/${filename}?${MODEL_ASSET_VERSION}`;
}

function loadSingleNamedModel(
  filename: string,
  nodeName: string,
  maxAniso: number
): Promise<THREE.Object3D | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const loader = new GLTFLoader();
  const url = resolveModelUrl(filename);
  return new Promise<THREE.Object3D | null>((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        const target = root.getObjectByName(nodeName) ?? root;
        configureLoadedTextures(target, maxAniso);
        resolve(target);
      },
      undefined,
      (err) => {
        console.warn(
          `[SarimanokModelLoader] Failed to load ${filename}; falling back to procedural builder.`,
          err
        );
        resolve(null);
      }
    );
  });
}

/**
 * Loads the Blender-sculpted standing Pearl-White & Champagne-Gold Welcome Arch
 * Guardian Rooster (`public/models/arch_rooster.glb`, feet grounded at y = 0, +X forward).
 */
export function loadArchRoosterModel(maxAniso = 4): Promise<THREE.Object3D | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!cachedArchRoosterPromise) {
    cachedArchRoosterPromise = loadSingleNamedModel('arch_rooster.glb', 'Arch_Rooster', maxAniso);
  }
  return cachedArchRoosterPromise;
}

/**
 * Loads the Blender 5.3 Tore ng Gintong Susi (Golden Key Gyro-Drop Tower) asset suite:
 * - `gintong_susi_tower.glb` (45m octagonal seismic base, Royal Burgundy operator booth, bolted steel mast, copper brake fins & Baroque 24K Golden Key crown spire)
 * - `gintong_susi_gondola.glb` (12-seat panoramic outer gondola, inner guide carriage & catch-car)
 */
export function loadGintongSusiAssets(maxAniso = 4): Promise<GintongSusiBlenderAssets> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ tower: null, outerGondola: null, innerCarriage: null, catchCar: null });
  }
  if (!cachedGintongSusiPromise) {
    const loadScene = (filename: string) =>
      new Promise<THREE.Object3D | null>((resolve) => {
        const loader = new GLTFLoader();
        loader.load(
          resolveModelUrl(filename),
          (gltf) => {
            configureLoadedTextures(gltf.scene, maxAniso);
            resolve(gltf.scene);
          },
          undefined,
          (err) => {
            console.warn(`[SarimanokModelLoader] Failed to load ${filename}; using fallback.`, err);
            resolve(null);
          }
        );
      });
    cachedGintongSusiPromise = Promise.all([
      loadSingleNamedModel('gintong_susi_tower.glb', 'GintongSusi_Tower_Root', maxAniso),
      loadScene('gintong_susi_gondola.glb'),
    ]).then(([tower, gondRoot]) => ({
      tower,
      outerGondola: gondRoot?.getObjectByName('GintongSusi_OuterGondola') ?? null,
      innerCarriage: gondRoot?.getObjectByName('GintongSusi_InnerCarriage') ?? null,
      catchCar: gondRoot?.getObjectByName('GintongSusi_CatchCar') ?? null,
    }));
  }
  return cachedGintongSusiPromise;
}

/**
 * Loads the Blender-sculpted seamless smooth-union Park Pathway & Plaza Network
 * (`public/models/park_pathways.glb`): crowned Piedra China flagstones, recessed Laguna basalt
 * drainage gutters, 3D beveled volcanic-adobe curbs, inlaid Sunrise Plaza sunburst compass,
 * flush brass curb step lights, and 4 winding natural flagstone garden trails.
 */
export function loadParkPathwaysModel(maxAniso = 4): Promise<THREE.Object3D | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!cachedParkPathwaysPromise) {
    cachedParkPathwaysPromise = loadSingleNamedModel(
      'park_pathways.glb',
      'Park_Pathways_Root',
      maxAniso
    );
  }
  return cachedParkPathwaysPromise;
}

/**
 * Loads all 3 Blender 5.3 Heritage Village & Infill Kits in parallel:
 * - `park_buildings.glb`: Tindahan ng Agimat, Klinika & Info Hub, Restroom Pavilion
 * - `park_fountains_photoops.glb`: Baroque Entrance Fountain, Golden Tandang Selfie Arch, Sampaguita Monument Base, Lakeside Floral Selfie Arch
 * - `park_carts_gazebos.glb`: Sorbetes Cart, Kakanin Stall, Inihaw Grill Cart, Woven Nipa Bahay Kubo Gazebo
 */
export function loadParkVillageAssets(maxAniso = 4): Promise<ParkVillageBlenderAssets> {
  if (typeof window === 'undefined') {
    return Promise.resolve({
      tindahanAgimat: null,
      klinikaHub: null,
      restroomPavilion: null,
      entranceFountain: null,
      tandangPhotoArch: null,
      sampaguitaMoonPhotoArch: null,
      sampaguitaMonumentBase: null,
      lakesideSelfieArch: null,
      cartSorbetes: null,
      cartKakanin: null,
      cartInihawGrill: null,
      gazeboBahayKubo: null,
    });
  }
  if (!cachedParkVillagePromise) {
    const loadScene = (filename: string) =>
      new Promise<THREE.Object3D | null>((resolve) => {
        const loader = new GLTFLoader();
        loader.load(
          resolveModelUrl(filename),
          (gltf) => {
            configureLoadedTextures(gltf.scene, maxAniso);
            resolve(gltf.scene);
          },
          undefined,
          (err) => {
            console.warn(`[SarimanokModelLoader] Failed to load ${filename}; using fallback.`, err);
            resolve(null);
          }
        );
      });

    cachedParkVillagePromise = Promise.all([
      loadScene('park_buildings.glb'),
      loadScene('park_fountains_photoops.glb'),
      loadScene('park_carts_gazebos.glb'),
    ]).then(([bld, fnt, cg]) => ({
      tindahanAgimat: bld?.getObjectByName('Building_TindahanAgimat') ?? null,
      klinikaHub: bld?.getObjectByName('Building_KlinikaHub') ?? null,
      restroomPavilion: bld?.getObjectByName('Building_RestroomPavilion') ?? null,
      entranceFountain: fnt?.getObjectByName('Prop_EntranceFountain') ?? null,
      tandangPhotoArch: fnt?.getObjectByName('Prop_TandangPhotoArch') ?? null,
      sampaguitaMoonPhotoArch: fnt?.getObjectByName('Prop_SampaguitaMoonPhotoArch') ?? null,
      sampaguitaMonumentBase: fnt?.getObjectByName('Prop_SampaguitaMonumentBase') ?? null,
      lakesideSelfieArch: fnt?.getObjectByName('Prop_LakesideSelfieArch') ?? null,
      cartSorbetes: cg?.getObjectByName('Cart_Sorbetes') ?? null,
      cartKakanin: cg?.getObjectByName('Cart_Kakanin') ?? null,
      cartInihawGrill: cg?.getObjectByName('Cart_InihawGrill') ?? null,
      gazeboBahayKubo: cg?.getObjectByName('Gazebo_BahayKubo') ?? null,
    }));
  }
  return cachedParkVillagePromise;
}

/**
 * Loads the complete Blender 5.3 Grand Carousel asset suite in parallel:
 * - `carousel_pavilion.glb` (2-tier flared Parol canopy, 3D rounding boards, carved mirror hub, Kulintang organ & 6 animated clockwork pivots)
 * - `carousel_menagerie.glb` (Royal Kalesa Carriage, Noble Tikbalang Steed, Baby Bakunawa Dragon, Radiant Ibong Adarna)
 * - `carousel_tandang.glb` (Slots 0 & 4: Kambal na Tandang 24K Gold Festival Rooster)
 * - `carousel_sarimanok.glb` (Slot 5: Jeweled Maranao Sarimanok with hanging ruby fish)
 */
export function loadCarouselRoosterModels(maxAniso = 4): Promise<CarouselRoosterModelAssets> {
  if (typeof window === 'undefined') {
    return Promise.resolve({
      tandang: null,
      sarimanok: null,
      pavilion: null,
      kalesa: null,
      tikbalang: null,
      bakunawa: null,
      adarna: null,
    });
  }
  if (!cachedCarouselModelsPromise) {
    const menagerieScenePromise = new Promise<THREE.Object3D | null>((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        resolveModelUrl('carousel_menagerie.glb'),
        (gltf) => {
          configureLoadedTextures(gltf.scene, maxAniso);
          resolve(gltf.scene);
        },
        undefined,
        (err) => {
          console.warn(
            '[SarimanokModelLoader] Failed to load carousel_menagerie.glb; falling back to procedural mounts.',
            err
          );
          resolve(null);
        }
      );
    });

    cachedCarouselModelsPromise = Promise.all([
      loadSingleNamedModel('carousel_tandang.glb', 'Carousel_KambalTandang', maxAniso),
      loadSingleNamedModel('carousel_sarimanok.glb', 'Carousel_Sarimanok', maxAniso),
      loadSingleNamedModel('carousel_pavilion.glb', 'Carousel_Pavilion_Root', maxAniso),
      menagerieScenePromise,
    ]).then(([tandang, sarimanok, pavilion, menagerieRoot]) => ({
      tandang,
      sarimanok,
      pavilion,
      kalesa: menagerieRoot?.getObjectByName('Carousel_RoyalKalesa') ?? null,
      tikbalang: menagerieRoot?.getObjectByName('Carousel_Tikbalang') ?? null,
      bakunawa: menagerieRoot?.getObjectByName('Carousel_BabyBakunawa') ?? null,
      adarna: menagerieRoot?.getObjectByName('Carousel_IbongAdarna') ?? null,
    }));
  }
  return cachedCarouselModelsPromise;
}

/**
 * Loads the Blender-sculpted high-detail Bakunawa Crimson Dragon Head & Volcanic
 * Basalt Pass-Through Tunnel (`public/models/bakunawa_tunnel.glb`), mathematically
 * carved and fitted to the Bakunawa roller coaster spline around world (-43.25, 0, -14.10).
 */
export function loadBakunawaTunnelModel(maxAniso = 4): Promise<THREE.Object3D | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!cachedBakunawaTunnelPromise) {
    cachedBakunawaTunnelPromise = loadSingleNamedModel(
      'bakunawa_tunnel.glb',
      'Bakunawa_Tunnel_Root',
      maxAniso
    );
  }
  return cachedBakunawaTunnelPromise;
}

/**
 * Loads the Blender-sculpted Tilaok Laban sa Bakunawa Golden War-Rooster (Manok)
 * 3-variant Coaster Train (`bakunawa_coaster_train.glb`) and Heritage Coaster
 * Setpieces (`bakunawa_setpieces.glb`: Eclipse Moon Astrolabe, Heritage Boarding
 * Station Pavilion with hinged air-gates, and Volcanic Dragon-Claw Braziers).
 */
export function loadBakunawaCoasterAssets(maxAniso = 4): Promise<BakunawaCoasterAssets> {
  if (typeof window === 'undefined') {
    return Promise.resolve({
      track: null,
      leadCar: null,
      coachCar: null,
      tailCar: null,
      eclipseMonument: null,
      stationPavilion: null,
      volcanicBrazier: null,
    });
  }
  if (!cachedBakunawaCoasterPromise) {
    const loadScene = (filename: string) =>
      new Promise<THREE.Object3D | null>((resolve) => {
        const loader = new GLTFLoader();
        loader.load(
          resolveModelUrl(filename),
          (gltf) => {
            configureLoadedTextures(gltf.scene, maxAniso);
            resolve(gltf.scene);
          },
          undefined,
          (err) => {
            console.warn(`[SarimanokModelLoader] Failed to load ${filename}; using fallback.`, err);
            resolve(null);
          }
        );
      });

    cachedBakunawaCoasterPromise = Promise.all([
      loadScene('bakunawa_track.glb'),
      loadScene('bakunawa_coaster_train.glb'),
      loadScene('bakunawa_setpieces.glb'),
    ]).then(([trackScene, trainScene, setScene]) => ({
      track: trackScene?.getObjectByName('Bakunawa_Track_Root') ?? trackScene ?? null,
      leadCar: trainScene?.getObjectByName('Manok_LeadCar') ?? null,
      coachCar: trainScene?.getObjectByName('Manok_CoachCar') ?? null,
      tailCar: trainScene?.getObjectByName('Manok_TailCar') ?? null,
      eclipseMonument: setScene?.getObjectByName('Bakunawa_Eclipse_Monument') ?? null,
      stationPavilion: setScene?.getObjectByName('Bakunawa_Station_Pavilion') ?? null,
      volcanicBrazier: setScene?.getObjectByName('Bakunawa_Volcanic_Brazier') ?? null,
    }));
  }
  return cachedBakunawaCoasterPromise;
}

/**
 * Loads the Blender-sculpted, skeletal-rigged & multi-animation Sari mascot
 * (`public/models/sari_mascot.glb`) containing 5 cute NLA animation clips:
 * `Idle_Bounce`, `Cute_Wave`, `Happy_Hop_Cheer`, `Selfie_Peace_Pose`, and `Playful_Twirl_Dance`.
 */
export function loadSariMascotModel(maxAniso = 4): Promise<SariMascotModelAsset | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!cachedSariMascotPromise) {
    const loader = new GLTFLoader();
    const url = resolveModelUrl('sari_mascot.glb');
    cachedSariMascotPromise = new Promise<SariMascotModelAsset | null>((resolve) => {
      loader.load(
        url,
        (gltf) => {
          configureLoadedTextures(gltf.scene, maxAniso);
          resolve({
            scene: gltf.scene,
            animations: gltf.animations ?? [],
          });
        },
        undefined,
        (err) => {
          console.warn(
            '[SarimanokModelLoader] Failed to load sari_mascot.glb; falling back to procedural Sari mascot.',
            err
          );
          resolve(null);
        }
      );
    });
  }
  return cachedSariMascotPromise;
}

export function cloneSariMascotScene(asset: SariMascotModelAsset): THREE.Object3D {
  return SkeletonUtils.clone(asset.scene);
}

/**
 * Loads the optimized 23-bone rigged animated park guest model (`park_person_rig.glb`)
 * featuring 5 named material slots (Skin, Hair, Top, Bottom, Shoes) for per-guest randomization
 * and a baked seamless `Walk` animation clip.
 */
export function loadParkPersonRigModel(maxAniso = 4): Promise<ParkPersonRigAsset | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!cachedParkPersonRigPromise) {
    const loader = new GLTFLoader();
    const url = resolveModelUrl('park_person_rig.glb');
    cachedParkPersonRigPromise = new Promise<ParkPersonRigAsset | null>((resolve) => {
      loader.load(
        url,
        (gltf) => {
          configureLoadedTextures(gltf.scene, maxAniso);
          resolve({
            scene: gltf.scene,
            animations: gltf.animations ?? [],
          });
        },
        undefined,
        (err) => {
          console.warn(
            '[SarimanokModelLoader] Failed to load park_person_rig.glb; falling back to procedural crowd.',
            err
          );
          resolve(null);
        }
      );
    });
  }
  return cachedParkPersonRigPromise;
}

export function cloneParkPersonRigScene(asset: ParkPersonRigAsset): THREE.Object3D {
  return SkeletonUtils.clone(asset.scene);
}

export function instantiateBakunawaTunnelFromModel(
  asset: THREE.Object3D
): BakunawaTunnelInstance {
  const root = new THREE.Group();
  const clone = asset.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);

  const eyes: THREE.Mesh[] = [];
  const lavaMaterials: THREE.MeshStandardMaterial[] = [];
  const exteriorMaterials: THREE.MeshStandardMaterial[] = [];
  let sharedEyeMat: THREE.MeshStandardMaterial | null = null;

  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const name = obj.name;
      const isEye = name.startsWith('Bakunawa_Eye_');
      const isPupil = name.startsWith('Bakunawa_Pupil');
      const isMagma = name.startsWith('Bakunawa_Magma');
      const isTunnel = name.startsWith('Bakunawa_Volcanic_Tunnel');

      // Main dragon head and volcanic basalt mountain cast bold cinematic shadows; inner magma & tiny eyes skip shadow pass
      obj.castShadow = !isEye && !isPupil && !isMagma;
      obj.receiveShadow = !isEye && !isPupil && !isMagma;

      const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = rawMats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        // Clone material so runtime mood/lava/eye animations stay isolated to this instance
        if (isEye) {
          if (!sharedEyeMat) {
            sharedEyeMat = m.clone();
            sharedEyeMat.side = THREE.FrontSide;
            sharedEyeMat.emissive.setHex(0xff5208);
            sharedEyeMat.emissiveIntensity = 2.4;
            sharedEyeMat.roughness = 0.12;
            sharedEyeMat.metalness = 0.08;
            sharedEyeMat.envMapIntensity = 1.25;
            sharedEyeMat.needsUpdate = true;
          }
          return sharedEyeMat;
        }
        const mat = m.clone();
        mat.side = isTunnel ? THREE.DoubleSide : THREE.FrontSide;

        if (isMagma || mat.name === 'Mat_Bakunawa_Magma') {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = 2.35;
          mat.envMapIntensity = 0.7;
          if (!lavaMaterials.includes(mat)) lavaMaterials.push(mat);
        } else if (mat.name === 'Mat_Bakunawa_Head') {
          // Balanced PBR calibration: sculptural AO is softly baked in albedo, so keep GPU aoMap gentle (0.42)
          // while letting sky PMREM & directional/volcanic lights carve crisp highlights on crimson scales & horns
          mat.envMapIntensity = 1.15;
          if (mat.normalMap) mat.normalScale.set(1.22, 1.22);
          if (mat.aoMap) mat.aoMapIntensity = 0.42;
          if (mat.emissiveMap) {
            mat.emissive.setHex(0xffffff);
            mat.emissiveIntensity = 1.45;
          }
          exteriorMaterials.push(mat);
        } else if (mat.name === 'Mat_Bakunawa_Volcanic_Basalt') {
          mat.envMapIntensity = 0.92;
          if (mat.normalMap) mat.normalScale.set(1.25, 1.25);
          if (mat.aoMap) mat.aoMapIntensity = 0.48;
          if (mat.emissiveMap) {
            mat.emissive.setHex(0xffffff);
            mat.emissiveIntensity = 0.95;
          }
          exteriorMaterials.push(mat);
        } else if (isPupil || mat.name === 'Mat_Bakunawa_Pupil') {
          mat.roughness = 0.08;
          mat.metalness = 0.18;
          mat.envMapIntensity = 1.1;
        }
        mat.needsUpdate = true;
        return mat;
      });

      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
      if (isEye) {
        eyes.push(obj);
      }
    }

    // Static monumental landmark — freeze local matrices to skip redundant per-frame matrix updates
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });

  markDynamicSubtree(clone);
  root.add(clone);
  markDynamicSubtree(root);
  return { root, eyes, lavaMaterials, exteriorMaterials };
}

export function instantiateArchRoosterFromModel(
  asset: THREE.Object3D,
  scale: number
): THREE.Group {
  const g = new THREE.Group();
  const clone = asset.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat instanceof THREE.MeshStandardMaterial) {
          // Harmonize Arch guardian roosters seamlessly with the bright lit Welcome Arch stonework:
          // - Avoid double-darkening (sculptural AO is already baked into Base Color, so keep GPU aoMap gentle)
          // - Wrap plumage in full sky/lantern PMREM reflections (1.25)
          // - Add subtle mood-tinted plaza bounce via emissiveMap so shadowed sides never look muddy/disconnected
          mat.envMapIntensity = 1.25;
          if (mat.normalMap) {
            mat.normalScale.set(1.15, 1.15);
          }
          if (mat.roughnessMap && !mat.aoMap) {
            mat.aoMap = mat.roughnessMap;
            mat.aoMapIntensity = 0.22;
          }
          if (mat.map) {
            mat.emissiveMap = mat.map;
            mat.emissive.setHex(0xffe2bc);
            mat.emissiveIntensity = 0.16;
            mat.userData.archRoosterBounceMat = true;
          }
          mat.needsUpdate = true;
        }
      }
    }
    // Arch guardians are static sculptures — freeze child local matrices so Three.js skips per-frame updates
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });
  markDynamicSubtree(clone);
  g.add(clone);
  g.scale.setScalar(scale);
  markDynamicSubtree(g);
  return g;
}

export function instantiateCarouselMountFromModel(asset: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  const clone = asset.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      // Carousel mounts ride directly underneath the opaque Grand Carousel dome where directional
      // sunlight cannot reach them; skipping shadow-map passes saves GPU cost with zero visual loss.
      obj.castShadow = false;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat instanceof THREE.MeshStandardMaterial) {
          // Showcase carousel lighting calibration: gleaming 24K gold hardware, lustrous lacquered plumage,
          // and plush Royal Burgundy velvet under the pavilion canopy!
          if (mat.name.includes('CapizGlow')) {
            mat.emissive.setHex(0xffd07a);
            mat.emissiveIntensity = 1.95;
            mat.envMapIntensity = 1.1;
          } else if (mat.metalness > 0.55) {
            mat.envMapIntensity = 1.65;
            mat.roughness = Math.min(mat.roughness, 0.24);
          } else if (mat.name.includes('RoyalVelvet')) {
            mat.envMapIntensity = 0.85;
            mat.roughness = 0.78;
          } else {
            mat.envMapIntensity = 1.28;
            mat.roughness = Math.min(mat.roughness, 0.30);
          }
          mat.needsUpdate = true;
        }
      }
    }
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });
  markDynamicSubtree(clone);
  g.add(clone);
  return g;
}

function configureLoadedTextures(root: THREE.Object3D, maxAniso: number): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.envMapIntensity = mat.name.includes('CarraraMarble')
          ? 1.32
          : Math.min(mat.envMapIntensity ?? 0.9, 0.92);
        for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) {
          if (tex) {
            tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
          }
        }
      }
    }
  });
}

/**
 * Loads the Blender-sculpted high-detail Lipad ng Sarimanok glider model
 * (`public/models/sarimanok_glider.glb`) once and caches its 4 articulated parts:
 * - `Sarimanok_Body` (origin at sw local (0, 0, 0))
 * - `Sarimanok_Wing_L` (pivot at sw local (-0.46, -1.66, 0.24))
 * - `Sarimanok_Wing_R` (pivot at sw local (+0.46, -1.66, 0.24))
 * - `Sarimanok_Tail` (pivot at sw local (0, -1.78, -0.94))
 */
export function loadSarimanokGliderModel(
  maxAniso = 4
): Promise<SarimanokGliderModelAsset | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (cachedPromise) return cachedPromise;

  const base =
    (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const url = `${normalizedBase}models/sarimanok_glider.glb`;

  const loader = new GLTFLoader();
  cachedPromise = new Promise<SarimanokGliderModelAsset | null>((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        const body = root.getObjectByName('Sarimanok_Body');
        const wingL = root.getObjectByName('Sarimanok_Wing_L');
        const wingR = root.getObjectByName('Sarimanok_Wing_R');
        const tail = root.getObjectByName('Sarimanok_Tail');

        if (!body || !wingL || !wingR || !tail) {
          console.warn(
            '[SarimanokModelLoader] Missing expected articulated nodes in sarimanok_glider.glb; falling back to procedural builder.'
          );
          resolve(null);
          return;
        }

        configureLoadedTextures(root, maxAniso);
        resolve({ body, wingL, wingR, tail });
      },
      undefined,
      (err) => {
        console.warn(
          '[SarimanokModelLoader] Failed to load sarimanok_glider.glb; falling back to procedural builder.',
          err
        );
        resolve(null);
      }
    );
  });

  return cachedPromise;
}

const SKIP_GLIDER_SHADOW_MATS = new Set([
  'Mat_Eye_Iris',
  'Mat_Eye_DarkRim',
  'Mat_Claw_Horn',
  'Mat_Sarimanok_Orb',
  'Mat_Fish_Isda',
  'Mat_Comb_Flesh',
  'Mat_Beak_Keratin',
  'Mat_Leg_Scales',
]);

function cloneWithCarriageAccents(
  source: THREE.Object3D,
  mats: SarimanokGliderMaterials,
  resetOrigin: boolean
): THREE.Object3D {
  const clone = source.clone(true);
  if (resetOrigin) {
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
  }
  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const rawName = Array.isArray(obj.material) ? obj.material[0]?.name : obj.material?.name;
    // Skip shadow-map passes for tiny non-silhouette glider sub-parts while preserving main silhouette shadow
    obj.castShadow = !rawName || !SKIP_GLIDER_SHADOW_MATS.has(rawName);
    obj.receiveShadow = true;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => remapAccentMaterial(m, mats));
    } else if (obj.material) {
      obj.material = remapAccentMaterial(obj.material, mats);
    }
  });
  // Parent glider pivots (sw, lWing, rWing, tail) are marked markLocalBatchRoot in TandangMythosEngine,
  // so leaving clone un-tagged lets SceneOptimizer Pass 3 merge compatible sub-primitives in local space!
  return clone;
}

function remapAccentMaterial(
  mat: THREE.Material,
  mats: SarimanokGliderMaterials
): THREE.Material {
  if (mat.name === 'Mat_Sarimanok_Accent') return mats.accent;
  if (mat.name === 'Mat_Sarimanok_Orb') return mats.orb;
  return mat;
}

/**
 * Instantiates one complete articulated Blender-sculpted Sarimanok glider into
 * the carriage's swinging gondola (`sw`), returning the pivoted `lWing`, `rWing`,
 * and `tail` groups expected by `RidePhysicsSystem`.
 */
export function instantiateSarimanokFromModel(
  asset: SarimanokGliderModelAsset,
  sw: THREE.Group,
  mats: SarimanokGliderMaterials
): { lWing: THREE.Group; rWing: THREE.Group; tail: THREE.Group } {
  const bodyNode = cloneWithCarriageAccents(asset.body, mats, true);
  sw.add(bodyNode);

  const lWing = new THREE.Group();
  lWing.position.set(-0.46, -1.66, 0.24);
  lWing.add(cloneWithCarriageAccents(asset.wingL, mats, true));
  sw.add(lWing);

  const rWing = new THREE.Group();
  rWing.position.set(0.46, -1.66, 0.24);
  rWing.add(cloneWithCarriageAccents(asset.wingR, mats, true));
  sw.add(rWing);

  const tail = new THREE.Group();
  tail.position.set(0, -1.78, -0.94);
  tail.add(cloneWithCarriageAccents(asset.tail, mats, true));
  sw.add(tail);

  return { lWing, rWing, tail };
}

/**
 * Loads the complete Blender 5.3 Lipad ng Sarimanok asset suite in parallel:
 * - `sarimanok_track_and_portals.glb` (spline-locked inverted box-girder oval, 6 A-frame bents, 3 Celestial Rings)
 * - `sarimanok_station.glb` (open-sky Maranao Torogan 4-bay vertical sky-winch station with animated cradles/gates/bridges)
 * - `sarimanok_glider_v2.glb` (articulated rail bogie + spoked wheels + winch drums + latches + sculpted Sarimanok chariot + braided hoist cable)
 */
export function loadSarimanokFullAssets(maxAniso = 4): Promise<SarimanokFullAssets> {
  if (typeof window === 'undefined') {
    return Promise.resolve({
      trackPortals: null,
      station: null,
      bogie: null,
      swingChariot: null,
      hoistCable: null,
    });
  }
  if (cachedSarimanokFullPromise) return cachedSarimanokFullPromise;

  const trackPromise = loadSingleNamedModel(
    'sarimanok_track_and_portals.glb',
    'Sarimanok_TrackAndPortals',
    maxAniso
  );
  const stationPromise = loadSingleNamedModel(
    'sarimanok_station.glb',
    'Sarimanok_Station_Root',
    maxAniso
  );

  const gliderV2Promise = new Promise<{
    bogie: THREE.Object3D | null;
    swingChariot: THREE.Object3D | null;
    hoistCable: THREE.Mesh | null;
  }>((resolve) => {
    const loader = new GLTFLoader();
    loader.load(
      resolveModelUrl('sarimanok_glider_v2.glb'),
      (gltf) => {
        const root = gltf.scene;
        configureLoadedTextures(root, maxAniso);
        const bogie = root.getObjectByName('Sarimanok_Bogie') ?? null;
        const swingChariot = root.getObjectByName('Sarimanok_SwingChariot') ?? null;
        const rawCable = root.getObjectByName('Sarimanok_HoistCable');
        let hoistCable: THREE.Mesh | null = null;
        if (rawCable instanceof THREE.Mesh) {
          hoistCable = rawCable;
        } else if (rawCable) {
          rawCable.traverse((c) => {
            if (!hoistCable && c instanceof THREE.Mesh) hoistCable = c;
          });
        }
        resolve({ bogie, swingChariot, hoistCable });
      },
      undefined,
      (err) => {
        console.warn('[SarimanokModelLoader] Failed to load sarimanok_glider_v2.glb.', err);
        resolve({ bogie: null, swingChariot: null, hoistCable: null });
      }
    );
  });

  cachedSarimanokFullPromise = Promise.all([trackPromise, stationPromise, gliderV2Promise]).then(
    ([trackPortals, station, gv2]) => ({
      trackPortals,
      station,
      bogie: gv2.bogie,
      swingChariot: gv2.swingChariot,
      hoistCable: gv2.hoistCable,
    })
  );
  return cachedSarimanokFullPromise;
}

const SKIP_V2_SHADOW_MESH_PREFIXES = [
  'Bird_Eye',
  'Fish_Chain',
  'Latch_Lamp',
  'Wheel_Spoke',
  'Drum_Rib',
];

/**
 * Instantiates one complete Blender 5.3 Sarimanok rail bogie + sky-winch + braided hoist cables
 * + sculpted articulated Sarimanok winged bird-chariot with per-bird jewel feather tinting.
 */
export function instantiateSarimanokV2Vehicle(
  assets: SarimanokFullAssets,
  accentHex: number,
  emissiveHex: number
): SarimanokV2VehicleInstance | null {
  if (!assets.bogie || !assets.swingChariot) return null;

  const mt = new THREE.Group();
  mt.name = 'Sarimanok_VehicleMount';

  // 1. Clone Mechanical Rail Bogie (4 animated spoked road wheels, grooved gold winch drums, docking latches)
  const bogieClone = assets.bogie.clone(true);
  bogieClone.position.set(0, 0, 0);
  bogieClone.rotation.set(0, 0, 0);
  bogieClone.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !SKIP_V2_SHADOW_MESH_PREFIXES.some((p) => o.name.startsWith(p));
      o.receiveShadow = true;
    }
  });
  mt.add(bogieClone);

  const wheels: THREE.Object3D[] = [];
  for (const wName of ['BogieWheel_FL', 'BogieWheel_FR', 'BogieWheel_RL', 'BogieWheel_RR']) {
    const w = bogieClone.getObjectByName(wName);
    if (w) wheels.push(w);
  }
  const drumL = bogieClone.getObjectByName('WinchDrum_L') ?? null;
  const drumR = bogieClone.getObjectByName('WinchDrum_R') ?? null;
  const latchL = bogieClone.getObjectByName('BogieLatch_L') ?? null;
  const latchR = bogieClone.getObjectByName('BogieLatch_R') ?? null;

  // 2. Build Braided Stainless-Steel Wire-Rope Hoist Cables with Independent UV Scroll Material
  let cableGeo: THREE.BufferGeometry;
  let cableMat: THREE.MeshStandardMaterial;
  if (assets.hoistCable && assets.hoistCable.material instanceof THREE.MeshStandardMaterial) {
    cableGeo = assets.hoistCable.geometry;
    cableMat = assets.hoistCable.material.clone();
    // Clone textures so each bird's braided cable scrolls & scales seamlessly along its live drop length
    const cloneWrapTex = (src: THREE.Texture | null): THREE.Texture | null => {
      if (!src) return null;
      const t = src.clone();
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 4);
      t.needsUpdate = true;
      return t;
    };
    cableMat.map = cloneWrapTex(cableMat.map);
    cableMat.normalMap = cloneWrapTex(cableMat.normalMap);
    cableMat.roughnessMap = cloneWrapTex(cableMat.roughnessMap);
    cableMat.metalnessMap = cloneWrapTex(cableMat.metalnessMap);
    cableMat.emissive.setHex(0x283240);
    cableMat.emissiveIntensity = 0.28;
    cableMat.needsUpdate = true;
  } else {
    cableGeo = new THREE.CylinderGeometry(0.024, 0.024, 1.0, 10);
    cableMat = new THREE.MeshStandardMaterial({
      color: 0xdce4ee,
      metalness: 0.9,
      roughness: 0.24,
      emissive: 0x26303d,
      emissiveIntensity: 0.28,
    });
  }

  const cableL = new THREE.Mesh(cableGeo, cableMat);
  cableL.position.set(-0.21, -0.34, -0.22);
  cableL.visible = false;
  mt.add(cableL);

  const cableR = new THREE.Mesh(cableGeo, cableMat);
  cableR.position.set(0.21, -0.34, -0.22);
  cableR.visible = false;
  mt.add(cableR);

  const cableC = new THREE.Mesh(cableGeo, cableMat);
  cableC.position.set(0, -0.34, 0.08);
  cableC.scale.set(0.72, 1, 0.72);
  cableC.visible = false;
  mt.add(cableC);

  // 3. Clone Articulated Sculpted Sarimanok Winged Bird-Chariot with Per-Bird Jewel Plumage Tinting!
  const sw = new THREE.Group();
  sw.name = 'Sarimanok_SwingPivot';
  sw.position.y = -0.34;
  mt.add(sw);

  const chariotClone = assets.swingChariot.clone(true);
  chariotClone.position.set(0, 0, 0);
  chariotClone.rotation.set(0, 0, 0);

  let tintedJewelMat: THREE.MeshStandardMaterial | null = null;
  let tintedGlowMat: THREE.MeshStandardMaterial | null = null;

  chariotClone.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = !SKIP_V2_SHADOW_MESH_PREFIXES.some((p) => o.name.startsWith(p));
    o.receiveShadow = true;

    const remap = (m: THREE.Material): THREE.Material => {
      if (m instanceof THREE.MeshStandardMaterial) {
        if (m.name === 'Mat_Glider_Jewel') {
          if (!tintedJewelMat) {
            tintedJewelMat = m.clone();
            tintedJewelMat.color.setHex(accentHex);
            tintedJewelMat.emissive.setHex(emissiveHex);
            tintedJewelMat.emissiveIntensity = 0.22;
            tintedJewelMat.needsUpdate = true;
          }
          return tintedJewelMat;
        }
        if (m.name === 'Mat_Glider_JewelGlow') {
          if (!tintedGlowMat) {
            tintedGlowMat = m.clone();
            tintedGlowMat.color.setHex(accentHex);
            tintedGlowMat.emissive.setHex(emissiveHex);
            tintedGlowMat.emissiveIntensity = 1.65;
            tintedGlowMat.needsUpdate = true;
          }
          return tintedGlowMat;
        }
      }
      return m;
    };

    if (Array.isArray(o.material)) {
      o.material = o.material.map(remap);
    } else if (o.material) {
      o.material = remap(o.material);
    }
  });
  sw.add(chariotClone);

  const findGroup = (name: string): THREE.Group => {
    const found = chariotClone.getObjectByName(name);
    if (found instanceof THREE.Group) return found;
    if (found) {
      // Wrap non-Group Object3D or return as Group-compatible Object3D
      return found as unknown as THREE.Group;
    }
    const fallback = new THREE.Group();
    chariotClone.add(fallback);
    return fallback;
  };

  const lWing = findGroup('Glider_Wing_L');
  const rWing = findGroup('Glider_Wing_R');
  const tail = findGroup('Glider_Tail');
  const harnessL = chariotClone.getObjectByName('Glider_Harness_L') ?? null;
  const harnessR = chariotClone.getObjectByName('Glider_Harness_R') ?? null;
  const hangingFish = chariotClone.getObjectByName('Hanging_Fish') ?? null;

  return {
    mt,
    sw,
    lWing,
    rWing,
    tail,
    cableL,
    cableR,
    cableC,
    cableMat,
    drumL,
    drumR,
    wheels,
    latchL,
    latchR,
    harnessL,
    harnessR,
    hangingFish,
  };
}

/**
 * Loads the Blender 5.3 Dap-ay Sunrise Crest Feast Hall architecture, handcrafted Narra/solihiya
 * dining furniture & Golden Tandang Rooster monument (`feast_hall_main.glb` + `feast_hall_furniture.glb`).
 */
export function loadFeastHallAssets(maxAniso = 4): Promise<FeastHallBlenderAssets> {
  if (typeof window === 'undefined') {
    return Promise.resolve({
      hallMain: null,
      diningTable: null,
      solihiyaChair: null,
      highTopTable: null,
      barStool: null,
      goldenTandangMonument: null,
    });
  }
  if (cachedFeastHallPromise) return cachedFeastHallPromise;

  const hallPromise = loadSingleNamedModel('feast_hall_main.glb', 'FeastHall_Main_Root', maxAniso);
  const furnPromise = new Promise<{
    diningTable: THREE.Object3D | null;
    solihiyaChair: THREE.Object3D | null;
    highTopTable: THREE.Object3D | null;
    barStool: THREE.Object3D | null;
    goldenTandangMonument: THREE.Object3D | null;
  }>((resolve) => {
    const loader = new GLTFLoader();
    loader.load(
      resolveModelUrl('feast_hall_furniture.glb'),
      (gltf) => {
        const root = gltf.scene;
        configureLoadedTextures(root, maxAniso);
        resolve({
          diningTable: root.getObjectByName('Feast_DiningTable') ?? null,
          solihiyaChair: root.getObjectByName('Feast_SolihiyaChair') ?? null,
          highTopTable: root.getObjectByName('Feast_HighTopTable') ?? null,
          barStool: root.getObjectByName('Feast_BarStool') ?? null,
          goldenTandangMonument: root.getObjectByName('Golden_Tandang_Monument') ?? null,
        });
      },
      undefined,
      (err) => {
        console.warn('[SarimanokModelLoader] Failed to load feast_hall_furniture.glb.', err);
        resolve({
          diningTable: null,
          solihiyaChair: null,
          highTopTable: null,
          barStool: null,
          goldenTandangMonument: null,
        });
      }
    );
  });

  cachedFeastHallPromise = Promise.all([hallPromise, furnPromise]).then(([hallMain, f]) => ({
    hallMain,
    diningTable: f.diningTable,
    solihiyaChair: f.solihiyaChair,
    highTopTable: f.highTopTable,
    barStool: f.barStool,
    goldenTandangMonument: f.goldenTandangMonument,
  }));
  return cachedFeastHallPromise;
}

/**
 * Loads the Blender 5.3 San Pedro, Laguna Heritage Welcome Arch (`welcome_arch_san_pedro.glb`)
 * featuring authentic 3D curving Art-Deco civic serif typography ("WELCOME / SAN PEDRO" front,
 * "SAN PEDRO / TANDANG MYTHOS" rear), tapered pylons, Keys of St. Peter & twin sculpted roosters.
 */
export function loadWelcomeArchModel(maxAniso = 4): Promise<THREE.Object3D | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (cachedWelcomeArchPromise) return cachedWelcomeArchPromise;
  cachedWelcomeArchPromise = loadSingleNamedModel(
    'welcome_arch_san_pedro.glb',
    'WelcomeArch_SanPedro_Root',
    maxAniso
  );
  return cachedWelcomeArchPromise;
}

/**
 * Loads the Blender 5.3 Celestial Dawn Observatory Rotunda (`sunrise_hub.glb`) for the
 * Sunrise Hub Pavilion: 12 fluted ivory-limestone entasis columns, inlaid marble & brass
 * compass floor, royal burgundy ribbed meridian dome, glowing capiz clerestory drum,
 * animated suspended Sun-and-Moon Orrery chandelier, and crowning golden Armillary Spire.
 */
export function loadSunriseHubModel(maxAniso = 4): Promise<THREE.Object3D | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (cachedSunriseHubPromise) return cachedSunriseHubPromise;
  cachedSunriseHubPromise = loadSingleNamedModel(
    'sunrise_hub.glb',
    'SunriseHub_Observatory_Root',
    maxAniso
  );
  return cachedSunriseHubPromise;
}

/**
 * Loads the Blender 5.3 Agos ng Diwata at Sampaguita asset suite in parallel:
 * - `diwata_sanctuary_kit.glb` (Diwata Sanctuary Shrine Arch, Bamboo Footbridge, Crystal Cave Grotto, Giant Sampaguita Blossom)
 * - `diwata_raft.glb` (4-seat sculpted Sampaguita whitewater rapid raft)
 * - `diwata_dock.glb` (Dark-Pinoy Bahay-na-Bato timber rapids boarding dock)
 */
export function loadDiwataRapidsAssets(maxAniso = 4): Promise<DiwataBlenderAssets> {
  if (typeof window === 'undefined') {
    return Promise.resolve({
      canyonTerrain: null,
      shrineArch: null,
      footbridge: null,
      grottoPortal: null,
      sampaguitaBlossom: null,
      sampaguitaLanternPost: null,
      rapidsBoulder: null,
      entryPortal: null,
      raft: null,
      dock: null,
    });
  }
  if (cachedDiwataAssetsPromise) return cachedDiwataAssetsPromise;

  const terrainPromise = loadSingleNamedModel(
    'diwata_canyon_terrain.glb',
    'Diwata_CanyonTerrain_Root',
    maxAniso
  );

  const kitPromise = new Promise<{
    shrineArch: THREE.Object3D | null;
    footbridge: THREE.Object3D | null;
    grottoPortal: THREE.Object3D | null;
    sampaguitaBlossom: THREE.Object3D | null;
    sampaguitaLanternPost: THREE.Object3D | null;
    rapidsBoulder: THREE.Object3D | null;
    entryPortal: THREE.Object3D | null;
  }>((resolve) => {
    const loader = new GLTFLoader();
    loader.load(
      resolveModelUrl('diwata_sanctuary_kit.glb'),
      (gltf) => {
        const root = gltf.scene;
        configureLoadedTextures(root, maxAniso);
        resolve({
          shrineArch: root.getObjectByName('Diwata_ShrineArch') ?? null,
          footbridge: root.getObjectByName('Diwata_Footbridge') ?? null,
          grottoPortal: root.getObjectByName('Diwata_Grotto_Portal') ?? null,
          sampaguitaBlossom: root.getObjectByName('Diwata_Sampaguita_Blossom') ?? null,
          sampaguitaLanternPost: root.getObjectByName('Diwata_Sampaguita_LanternPost') ?? null,
          rapidsBoulder: root.getObjectByName('Diwata_Rapids_Boulder') ?? null,
          entryPortal: root.getObjectByName('Diwata_EntryPortal') ?? null,
        });
      },
      undefined,
      (err) => {
        console.warn('[SarimanokModelLoader] Failed to load diwata_sanctuary_kit.glb.', err);
        resolve({
          shrineArch: null,
          footbridge: null,
          grottoPortal: null,
          sampaguitaBlossom: null,
          sampaguitaLanternPost: null,
          rapidsBoulder: null,
          entryPortal: null,
        });
      }
    );
  });

  const raftPromise = loadSingleNamedModel('diwata_raft.glb', 'Diwata_Raft_Root', maxAniso);
  const dockPromise = loadSingleNamedModel('diwata_dock.glb', 'Diwata_Dock_Root', maxAniso);

  cachedDiwataAssetsPromise = Promise.all([terrainPromise, kitPromise, raftPromise, dockPromise]).then(
    ([canyonTerrain, kit, raft, dock]) => ({
      canyonTerrain,
      shrineArch: kit.shrineArch,
      footbridge: kit.footbridge,
      grottoPortal: kit.grottoPortal,
      sampaguitaBlossom: kit.sampaguitaBlossom,
      sampaguitaLanternPost: kit.sampaguitaLanternPost,
      rapidsBoulder: kit.rapidsBoulder,
      entryPortal: kit.entryPortal,
      raft,
      dock,
    })
  );
  return cachedDiwataAssetsPromise;
}
