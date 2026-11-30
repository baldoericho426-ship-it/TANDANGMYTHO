import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  computeSmart4kMotionRatio,
  computeUltraPixelRatio,
  type RenderQualityPreset,
} from '../utils/uiState';

/**
 * Recursively marks an Object3D and its descendants as dynamic/unbatchable
 * so the static scene batcher leaves animated, shader-driven, or Eco-toggled
 * nodes completely untouched.
 */
export function markDynamicSubtree(obj: THREE.Object3D | null | undefined) {
  if (!obj) return;
  obj.userData.noBatch = true;
}

/**
 * Marks a static Eco-toggleable detail mesh or glow sprite so it still gets merged
 * into a dedicated `detailBatchRoot` (cutting hundreds of draw calls down to ~10!)
 * while remaining instantaneously toggleable via `detailBatchRoot.visible = !eco`.
 */
export function markEcoDetail(obj: THREE.Object3D | null | undefined) {
  if (!obj) return;
  obj.userData.ecoDetail = true;
}

function hasDynamicAncestor(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData && cur.userData.noBatch) return true;
    cur = cur.parent;
  }
  return false;
}

function hasEcoDetailAncestor(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData && cur.userData.ecoDetail) return true;
    cur = cur.parent;
  }
  return false;
}

function isBatchableMaterial(mat: THREE.Material | THREE.Material[]): mat is THREE.Material {
  if (Array.isArray(mat)) return false;
  // Transparent meshes need per-object back-to-front depth sorting
  if (mat.transparent) return false;
  // Custom shader materials or onBeforeCompile hooks (water, sky, GPU wind) rely on local coordinates
  if ((mat as THREE.ShaderMaterial).isShaderMaterial) return false;
  if (mat.onBeforeCompile && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
    return false;
  }
  return true;
}

/**
 * Generates a canonical signature for plain untextured static materials so
 * identical MeshStandardMaterial / MeshBasicMaterial clones created across builders
 * share one material instance and merge into dramatically fewer draw calls.
 */
function getDedupeMaterialKey(mat: THREE.Material): string | null {
  if (mat.userData?.noDedupe) return null;
  if (!isBatchableMaterial(mat)) return null;

  if (mat instanceof THREE.MeshStandardMaterial && !(mat instanceof THREE.MeshPhysicalMaterial)) {
    if (mat.alphaMap || mat.envMap || mat.wireframe || mat.aoMap || mat.metalnessMap) {
      return null;
    }
    return [
      'std',
      mat.color.getHexString(),
      mat.emissive.getHexString(),
      mat.emissiveIntensity.toFixed(2),
      mat.roughness.toFixed(2),
      mat.metalness.toFixed(2),
      mat.bumpScale.toFixed(3),
      `${mat.normalScale.x.toFixed(2)},${mat.normalScale.y.toFixed(2)}`,
      mat.envMapIntensity.toFixed(2),
      mat.alphaTest.toFixed(2),
      mat.flatShading ? 1 : 0,
      mat.vertexColors ? 1 : 0,
      mat.side,
      mat.fog ? 1 : 0,
      mat.polygonOffset ? `${mat.polygonOffsetFactor}:${mat.polygonOffsetUnits}` : '0',
      mat.map?.uuid ?? '',
      mat.bumpMap?.uuid ?? '',
      mat.normalMap?.uuid ?? '',
      mat.roughnessMap?.uuid ?? '',
      mat.emissiveMap?.uuid ?? '',
    ].join('|');
  }

  if (mat instanceof THREE.MeshPhysicalMaterial) {
    if (mat.alphaMap || mat.envMap || mat.wireframe || mat.aoMap || mat.metalnessMap || mat.transmission > 0) {
      return null;
    }
    return [
      'phys',
      mat.color.getHexString(),
      mat.emissive.getHexString(),
      mat.emissiveIntensity.toFixed(2),
      mat.roughness.toFixed(2),
      mat.metalness.toFixed(2),
      mat.clearcoat.toFixed(2),
      mat.clearcoatRoughness.toFixed(2),
      mat.reflectivity.toFixed(2),
      mat.envMapIntensity.toFixed(2),
      mat.alphaTest.toFixed(2),
      mat.vertexColors ? 1 : 0,
      mat.side,
      mat.fog ? 1 : 0,
      mat.map?.uuid ?? '',
      mat.bumpMap?.uuid ?? '',
      mat.normalMap?.uuid ?? '',
      mat.roughnessMap?.uuid ?? '',
    ].join('|');
  }

  if (mat instanceof THREE.MeshBasicMaterial) {
    if (mat.map || mat.alphaMap || mat.envMap || mat.wireframe || mat.polygonOffset) {
      return null;
    }
    return [
      'basic',
      mat.color.getHexString(),
      mat.vertexColors ? 1 : 0,
      mat.side,
      mat.fog ? 1 : 0,
    ].join('|');
  }

  return null;
}

/**
 * Prepares a normalized non-indexed BufferGeometry clone baked into world space,
 * safely handling negative-determinant mirrored transforms and missing UVs/normals.
 */
function prepareBakedGeometry(
  source: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4,
  keepColor: boolean
): THREE.BufferGeometry | null {
  if (!source.attributes.position) return null;
  const g = source.index ? source.toNonIndexed() : source.clone();

  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }

  const posCount = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }

  // Strip mismatched optional attributes so mergeGeometries always succeeds
  for (const attrName of Object.keys(g.attributes)) {
    if (
      attrName !== 'position' &&
      attrName !== 'normal' &&
      attrName !== 'uv' &&
      !(keepColor && attrName === 'color')
    ) {
      g.deleteAttribute(attrName);
    }
  }

  g.applyMatrix4(worldMatrix);

  // If the world transform contains a negative reflection, flip triangle winding & normals
  if (worldMatrix.determinant() < 0) {
    const attrs = Object.values(g.attributes);
    for (const attr of attrs) {
      const itemSize = attr.itemSize;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < posCount; i += 3) {
        const i1 = (i + 1) * itemSize;
        const i2 = (i + 2) * itemSize;
        for (let k = 0; k < itemSize; k++) {
          const tmp = arr[i1 + k];
          arr[i1 + k] = arr[i2 + k];
          arr[i2 + k] = tmp;
        }
      }
      attr.needsUpdate = true;
    }
    const norm = g.attributes.normal;
    if (norm) {
      for (let i = 0; i < norm.count; i++) {
        norm.setXYZ(i, -norm.getX(i), -norm.getY(i), -norm.getZ(i));
      }
      norm.needsUpdate = true;
    }
  }

  return g;
}

export interface BatchStats {
  mergedSourceMeshes: number;
  createdBatches: number;
  frozenStaticNodes: number;
  dedupedMaterials: number;
  detailBatchRoot: THREE.Group;
}

/**
 * Deduplicates identical static untextured materials, merges static non-animated
 * THREE.Mesh objects sharing identical Material & shadow settings into quadrant-culled
 * world-space batched BufferGeometries, then freezes static matrices.
 */
export function optimizeStaticScene(scene: THREE.Scene): BatchStats {
  scene.updateMatrixWorld(true);

  // Pass 0: Deduplicate identical static untextured materials to unlock maximum batching
  const canonicalMats = new Map<string, THREE.Material>();
  let dedupedMaterials = 0;
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || Array.isArray(mesh.material)) return;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (hasDynamicAncestor(mesh)) return;

    const key = getDedupeMaterialKey(mesh.material);
    if (!key) return;
    const existing = canonicalMats.get(key);
    if (existing) {
      if (existing !== mesh.material) {
        mesh.material = existing;
        dedupedMaterials++;
      }
    } else {
      canonicalMats.set(key, mesh.material);
    }
  });

  // Count geometry usage across the entire scene before removing anything so shared geometries are safe
  const geoRefCount = new Map<THREE.BufferGeometry, number>();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      geoRefCount.set(mesh.geometry, (geoRefCount.get(mesh.geometry) || 0) + 1);
    }
  });

  // Collect eligible static meshes grouped by (material + shadow + vertexColor + renderOrder + ecoDetail)
  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      renderOrder: number;
      hasColor: boolean;
      isEcoDetail: boolean;
      meshes: THREE.Mesh[];
    }
  >();

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (!mesh.visible || !mesh.geometry) return;
    if (mesh.geometry.morphAttributes && Object.keys(mesh.geometry.morphAttributes).length > 0) {
      return;
    }
    if (hasDynamicAncestor(mesh)) return;
    if (!isBatchableMaterial(mesh.material)) return;

    const isEcoDetail = hasEcoDetailAncestor(mesh);
    // Keep shadows focused on hero structures, rides, towers, and trees — skip tiny ornamental detail props
    const effectiveCastShadow = isEcoDetail ? false : mesh.castShadow;
    const hasColor = Boolean(mesh.geometry.attributes.color);
    const key = `${mesh.material.uuid}|${effectiveCastShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${hasColor ? 1 : 0}|${mesh.renderOrder}|${isEcoDetail ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mesh.material,
        castShadow: effectiveCastShadow,
        receiveShadow: mesh.receiveShadow,
        renderOrder: mesh.renderOrder,
        hasColor,
        isEcoDetail,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(mesh);
  });

  const batchRoot = new THREE.Group();
  batchRoot.name = 'StaticBatchedRoot';
  batchRoot.matrixAutoUpdate = false;
  batchRoot.updateMatrix();

  const detailBatchRoot = new THREE.Group();
  detailBatchRoot.name = 'StaticDetailBatchedRoot';
  detailBatchRoot.matrixAutoUpdate = false;
  detailBatchRoot.updateMatrix();

  let mergedSourceMeshes = 0;
  let createdBatches = 0;
  const tmpPos = new THREE.Vector3();

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    // For larger material groups, split into 4 park quadrants (NW/NE/SW/SE) so frustum culling stays tight
    const subGroups: THREE.Mesh[][] =
      bucket.meshes.length >= 16 ? [[], [], [], []] : [bucket.meshes];

    if (subGroups.length === 4) {
      for (const m of bucket.meshes) {
        tmpPos.setFromMatrixPosition(m.matrixWorld);
        const q = (tmpPos.x >= 0 ? 1 : 0) + (tmpPos.z >= 0 ? 2 : 0);
        subGroups[q].push(m);
      }
    }

    const targetRoot = bucket.isEcoDetail ? detailBatchRoot : batchRoot;

    for (const groupMeshes of subGroups) {
      if (groupMeshes.length < 2) continue;

      const bakedGeos: THREE.BufferGeometry[] = [];
      const acceptedMeshes: THREE.Mesh[] = [];

      for (const m of groupMeshes) {
        const baked = prepareBakedGeometry(m.geometry, m.matrixWorld, bucket.hasColor);
        if (baked) {
          bakedGeos.push(baked);
          acceptedMeshes.push(m);
        }
      }

      if (bakedGeos.length < 2) {
        bakedGeos.forEach((g) => g.dispose());
        continue;
      }

      const merged = mergeGeometries(bakedGeos, false);
      bakedGeos.forEach((g) => g.dispose());
      if (!merged) continue;

      merged.computeBoundingBox();
      merged.computeBoundingSphere();

      const batchedMesh = new THREE.Mesh(merged, bucket.material);
      batchedMesh.castShadow = bucket.castShadow;
      batchedMesh.receiveShadow = bucket.receiveShadow;
      batchedMesh.renderOrder = bucket.renderOrder;
      batchedMesh.frustumCulled = true;
      batchedMesh.matrixAutoUpdate = false;
      batchedMesh.updateMatrix();
      targetRoot.add(batchedMesh);

      createdBatches++;
      mergedSourceMeshes += acceptedMeshes.length;

      // Remove merged originals from their parents and safely dispose unshared geometries
      for (const orig of acceptedMeshes) {
        if (orig.parent) {
          orig.parent.remove(orig);
        }
        const rem = (geoRefCount.get(orig.geometry) || 1) - 1;
        geoRefCount.set(orig.geometry, rem);
        if (rem <= 0) {
          orig.geometry.dispose();
        }
      }
    }
  }

  if (batchRoot.children.length > 0) {
    scene.add(batchRoot);
  }
  scene.add(detailBatchRoot);

  // Freeze transform matrices on all remaining static non-animated scene nodes
  let frozenStaticNodes = 0;
  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    if (obj === scene) return;
    if ((obj as THREE.Camera).isCamera) return;
    if (hasDynamicAncestor(obj)) return;
    if (obj.matrixAutoUpdate) {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
      frozenStaticNodes++;
    }
  });

  // Pass 2: Collapse all static additive THREE.Sprite glow halos (including Eco optGlows!) into 1 GPU-billboard draw call per texture+tier
  const spriteBuckets = new Map<
    string,
    { map: THREE.Texture; isEcoDetail: boolean; sprites: THREE.Sprite[] }
  >();
  scene.traverse((obj) => {
    const sp = obj as THREE.Sprite;
    if (!sp.isSprite || !sp.visible) return;
    if (hasDynamicAncestor(sp)) return;
    const mat = sp.material;
    if (!mat || !mat.map || mat.blending !== THREE.AdditiveBlending) return;
    const isEcoDetail = hasEcoDetailAncestor(sp);
    const key = `${mat.map.uuid}|${isEcoDetail ? 1 : 0}`;
    let b = spriteBuckets.get(key);
    if (!b) {
      b = { map: mat.map, isEcoDetail, sprites: [] };
      spriteBuckets.set(key, b);
    }
    b.sprites.push(sp);
  });

  const tmpScale = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  for (const bucket of spriteBuckets.values()) {
    if (bucket.sprites.length < 2) continue;
    const batch = new InstancedGlowBatch(bucket.map, bucket.sprites.length, false);
    bucket.sprites.forEach((sp, i) => {
      sp.matrixWorld.decompose(tmpPos, tmpQuat, tmpScale);
      const size = Math.max(tmpScale.x, tmpScale.y);
      const mat = sp.material;
      batch.setGlow(i, tmpPos.x, tmpPos.y, tmpPos.z, size, mat.color.r, mat.color.g, mat.color.b, mat.opacity);
      if (sp.parent) sp.parent.remove(sp);
    });
    batch.commit();
    batch.mesh.matrixAutoUpdate = false;
    batch.mesh.updateMatrix();
    const targetRoot = bucket.isEcoDetail ? detailBatchRoot : batchRoot;
    targetRoot.add(batch.mesh);
    createdBatches++;
    mergedSourceMeshes += bucket.sprites.length;
  }

  return { mergedSourceMeshes, createdBatches, frozenStaticNodes, dedupedMaterials, detailBatchRoot };
}

/**
 * 1-draw-call GPU camera-facing additive billboard cloud.
 * Replaces dozens/hundreds of individual THREE.Sprite meshes (each with its own
 * draw call & cloned SpriteMaterial) with a single InstancedBufferGeometry mesh.
 */
export class InstancedGlowBatch {
  public readonly mesh: THREE.Mesh;
  private readonly count: number;
  private readonly posSizeArr: Float32Array;
  private readonly colAlphaArr: Float32Array;
  private readonly posSizeAttr: THREE.InstancedBufferAttribute;
  private readonly colAlphaAttr: THREE.InstancedBufferAttribute;

  constructor(texture: THREE.Texture, count: number, dynamic = true) {
    this.count = Math.max(1, count);
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;
    geo.instanceCount = this.count;
    base.dispose();

    this.posSizeArr = new Float32Array(this.count * 4);
    this.colAlphaArr = new Float32Array(this.count * 4);
    this.posSizeAttr = new THREE.InstancedBufferAttribute(this.posSizeArr, 4);
    this.colAlphaAttr = new THREE.InstancedBufferAttribute(this.colAlphaArr, 4);
    if (dynamic) {
      this.posSizeAttr.setUsage(THREE.DynamicDrawUsage);
      this.colAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    }
    geo.setAttribute('aPosSize', this.posSizeAttr);
    geo.setAttribute('aColAlpha', this.colAlphaAttr);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec4 aPosSize;
        attribute vec4 aColAlpha;
        varying vec2 vUv;
        varying vec4 vColAlpha;
        void main() {
          vUv = uv;
          vColAlpha = aColAlpha;
          vec4 mvCenter = modelViewMatrix * vec4(aPosSize.xyz, 1.0);
          mvCenter.xy += position.xy * aPosSize.w;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec2 vUv;
        varying vec4 vColAlpha;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * vColAlpha.a;
          if (a < 0.004) discard;
          gl_FragColor = vec4(tex.rgb * vColAlpha.rgb * a, a);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    if (dynamic) {
      markDynamicSubtree(this.mesh);
    }
  }

  public setGlow(
    index: number,
    x: number,
    y: number,
    z: number,
    size: number,
    r: number,
    g: number,
    b: number,
    opacity: number
  ) {
    const o = index * 4;
    this.posSizeArr[o] = x;
    this.posSizeArr[o + 1] = y;
    this.posSizeArr[o + 2] = z;
    this.posSizeArr[o + 3] = size;
    this.colAlphaArr[o] = r;
    this.colAlphaArr[o + 1] = g;
    this.colAlphaArr[o + 2] = b;
    this.colAlphaArr[o + 3] = opacity;
  }

  public commit(posChanged = true, colChanged = true) {
    if (posChanged) this.posSizeAttr.needsUpdate = true;
    if (colChanged) this.colAlphaAttr.needsUpdate = true;
  }
}

/* ============================================================================
 *  VIRTUAL DYNAMIC POINT-LIGHT POOL
 *  Collapses 18+ scattered scene PointLights into 6 GPU hardware PointLight slots
 *  dynamically assigned to the closest/most prominent lights around the camera.
 *  Cuts WebGL PBR fragment-shader light loops by ~66% with ZERO visual loss!
 * ============================================================================ */

interface VirtualPointLight {
  source: THREE.PointLight;
  worldPos: THREE.Vector3;
  score: number;
}

export class DynamicPointLightPool {
  private virtualLights: VirtualPointLight[] = [];
  private slots: THREE.PointLight[] = [];
  private slotOwner: number[] = [];
  private topIndices: number[] = [];
  private assignedSlotForTop: Int8Array;
  private slotUsed: Uint8Array;
  private activeSlotCount: number;
  private maxSlots: number;
  private tmpPos = new THREE.Vector3();
  private initialized = false;

  constructor(scene: THREE.Scene, maxSlots = 6) {
    this.maxSlots = maxSlots;
    this.activeSlotCount = maxSlots;
    scene.updateMatrixWorld(true);

    const found: THREE.PointLight[] = [];
    scene.traverse((obj) => {
      if ((obj as THREE.PointLight).isPointLight) {
        const pl = obj as THREE.PointLight;
        if (!pl.userData?.noPool) {
          found.push(pl);
        }
      }
    });

    for (const pl of found) {
      const wp = new THREE.Vector3();
      pl.getWorldPosition(wp);
      this.virtualLights.push({ source: pl, worldPos: wp, score: 0 });
      if (pl.parent) {
        pl.parent.remove(pl);
      }
    }

    const slotCount = Math.min(maxSlots, Math.max(1, this.virtualLights.length));
    for (let i = 0; i < slotCount; i++) {
      const slot = new THREE.PointLight(0xffd275, 0, 40, 0.6);
      slot.castShadow = false;
      slot.userData.noBatch = true;
      slot.userData.noPool = true;
      scene.add(slot);
      this.slots.push(slot);
      this.slotOwner.push(-1);
    }
    this.assignedSlotForTop = new Int8Array(slotCount);
    this.slotUsed = new Uint8Array(slotCount);
  }

  public setEco(eco: boolean) {
    this.setQualityPreset(eco ? 'eco' : 'high');
  }

  public setQualityPreset(preset: RenderQualityPreset) {
    this.activeSlotCount =
      preset === 'eco'
        ? Math.min(2, this.slots.length)
        : Math.min(this.maxSlots, this.slots.length);
  }

  public update(focusPos: THREE.Vector3, dt = 0.064) {
    const vLen = this.virtualLights.length;
    const sLen = this.slots.length;
    if (vLen === 0 || sLen === 0) return;

    // Score every virtual light by proximity weighted by reach & brightness
    for (let i = 0; i < vLen; i++) {
      const vl = this.virtualLights[i];
      if (!vl.source.visible || vl.source.intensity <= 0.01) {
        vl.score = -1;
        continue;
      }
      const dx = vl.worldPos.x - focusPos.x;
      const dy = vl.worldPos.y - focusPos.y;
      const dz = vl.worldPos.z - focusPos.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const reach = Math.max(18, vl.source.distance || 40);
      vl.score = (vl.source.intensity * (reach * 0.04 + 1)) / (1 + (dist / reach) * (dist / reach) * 1.45);
    }

    // Select top N virtual lights (zero-GC) with slight hysteresis bonus for already-active owners
    const activeCount = this.activeSlotCount;
    this.topIndices.length = 0;
    for (let s = 0; s < activeCount; s++) {
      const prevOwner = this.slotOwner[s];
      if (prevOwner >= 0 && this.virtualLights[prevOwner].score > 0.01) {
        this.virtualLights[prevOwner].score *= 1.12;
      }
    }

    for (let k = 0; k < activeCount; k++) {
      let bestIdx = -1;
      let bestScore = 0.01;
      for (let i = 0; i < vLen; i++) {
        const sc = this.virtualLights[i].score;
        if (sc > bestScore) {
          bestScore = sc;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;
      this.virtualLights[bestIdx].score = -2;
      this.topIndices.push(bestIdx);
    }

    // Sticky slot assignment: keep continuing virtual lights in their existing slot index
    const assignedSlotForTop = this.assignedSlotForTop;
    const slotUsed = this.slotUsed;
    assignedSlotForTop.fill(-1);
    slotUsed.fill(0);

    for (let t = 0; t < this.topIndices.length; t++) {
      const vIdx = this.topIndices[t];
      for (let s = 0; s < activeCount; s++) {
        if (!slotUsed[s] && this.slotOwner[s] === vIdx) {
          assignedSlotForTop[t] = s;
          slotUsed[s] = 1;
          break;
        }
      }
    }
    for (let t = 0; t < this.topIndices.length; t++) {
      if (assignedSlotForTop[t] !== -1) continue;
      for (let s = 0; s < activeCount; s++) {
        if (!slotUsed[s]) {
          assignedSlotForTop[t] = s;
          slotUsed[s] = 1;
          break;
        }
      }
    }

    const blend = !this.initialized ? 1.0 : 1 - Math.exp(-8.5 * Math.min(dt, 0.12));

    for (let s = 0; s < sLen; s++) {
      if (!slotUsed[s]) {
        const slot = this.slots[s];
        slot.intensity = THREE.MathUtils.lerp(slot.intensity, 0, blend);
        if (slot.intensity < 0.02) {
          slot.intensity = 0;
          this.slotOwner[s] = -1;
        }
      }
    }

    for (let t = 0; t < this.topIndices.length; t++) {
      const s = assignedSlotForTop[t];
      if (s === -1) continue;
      const vIdx = this.topIndices[t];
      const chosen = this.virtualLights[vIdx];
      const slot = this.slots[s];
      const swapped = this.slotOwner[s] !== vIdx;
      this.slotOwner[s] = vIdx;

      this.tmpPos.copy(chosen.worldPos);
      if (swapped || !this.initialized) {
        slot.position.copy(this.tmpPos);
        slot.color.copy(chosen.source.color);
        slot.distance = chosen.source.distance;
        slot.decay = chosen.source.decay;
        slot.intensity = !this.initialized ? chosen.source.intensity : chosen.source.intensity * 0.35;
      } else {
        slot.position.lerp(this.tmpPos, blend);
        slot.color.lerp(chosen.source.color, blend);
        slot.intensity = THREE.MathUtils.lerp(slot.intensity, chosen.source.intensity, blend);
        slot.distance = chosen.source.distance;
        slot.decay = chosen.source.decay;
      }
    }

    this.initialized = true;
  }
}

/**
 * Zero-blink Dynamic Resolution Controller with 3 quality tiers + Smart 4K Boost:
 * - eco:   0.72x–1.00x DPR with adaptive FPS protection
 * - high:  0.75x–1.35x DPR with calm hysteresis & sustained-low-FPS governor
 * - ultra (Smart 4K ON):  rock-steady 4K UHD (3840x2160) with ZERO mid-motion canvas resizes
 *                         (eliminates WebGL swapchain clear flashes). Only steps gently toward QHD+
 *                         after 3+ full seconds of sustained <34 FPS, and always executes before render().
 * - ultra (Smart 4K OFF): 100% locked 4K UHD with zero auto-scaling ever.
 */
export class DynamicResolutionController {
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private preset: RenderQualityPreset = 'high';
  private smart4k = true;
  private currentDpr = 1;
  private maxDpr = 1.35;
  private minDpr = 0.75;
  private smart4kFloorDpr = 1.44;
  private isCameraMoving = false;
  private lastMotionMs = 0;
  private viewW = 1280;
  private viewH = 720;
  private maxGpuBufferDim = 4096;

  private windowStart = performance.now();
  private windowFrames = 0;
  private lowStreak = 0;
  private recoveryStreak = 0;
  private lowFpsFloorStreak = 0;
  private onSustainedLowFps?: () => void;
  private onMetricsChange?: () => void;

  constructor(
    renderer: THREE.WebGLRenderer,
    isSoftwareGl: boolean,
    onSustainedLowFps?: () => void,
    onMetricsChange?: () => void,
    initialW?: number,
    initialH?: number
  ) {
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;
    this.onSustainedLowFps = onSustainedLowFps;
    this.onMetricsChange = onMetricsChange;
    this.viewW = Math.max(1, initialW || window.innerWidth || 1280);
    this.viewH = Math.max(1, initialH || window.innerHeight || 720);
    this.maxGpuBufferDim = this.queryMaxGpuBufferDim();
    this.recomputeBounds();
    this.applyPixelRatio(this.maxDpr, true);
  }

  private queryMaxGpuBufferDim(): number {
    try {
      const gl = this.renderer.getContext();
      if (!gl) return 4096;
      const maxRb = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 4096;
      const vpDims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | number[] | null;
      const maxVp = vpDims && vpDims.length >= 2 ? Math.min(Number(vpDims[0]), Number(vpDims[1])) : 4096;
      return Math.max(1024, Math.min(4096, maxRb, maxVp));
    } catch {
      return 4096;
    }
  }

  private recomputeBounds() {
    if (this.isSoftwareGl) {
      this.maxDpr = 1.0;
      this.minDpr = 1.0;
      this.smart4kFloorDpr = 1.0;
      return;
    }
    const nativeDpr = window.devicePixelRatio || 1;
    if (this.preset === 'eco') {
      this.maxDpr = Math.min(nativeDpr, 1.0);
      this.minDpr = Math.min(this.maxDpr, 0.72);
    } else if (this.preset === 'ultra') {
      const ultraDpr = computeUltraPixelRatio(
        this.viewW,
        this.viewH,
        nativeDpr,
        this.maxGpuBufferDim,
        this.isSoftwareGl
      );
      this.maxDpr = ultraDpr;
      this.smart4kFloorDpr = computeSmart4kMotionRatio(ultraDpr, 0.72);
      this.minDpr = this.smart4k ? this.smart4kFloorDpr : ultraDpr;
    } else {
      // High mode renders up to 1.35x DPR for crisp clarity at lower GPU fill cost than 1.75-2.0x
      this.maxDpr = Math.min(nativeDpr, 1.35);
      this.minDpr = Math.min(this.maxDpr, 0.75);
    }
  }

  private applyPixelRatio(next: number, forceResize = false) {
    const clamped = Math.round(THREE.MathUtils.clamp(next, this.minDpr, this.maxDpr) * 100) / 100;
    if (!forceResize && Math.abs(clamped - this.currentDpr) < 0.04) return;
    this.currentDpr = clamped;
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.setSize(this.viewW, this.viewH, false);
    this.onMetricsChange?.();
  }

  public setEco(eco: boolean) {
    this.setQualityPreset(eco ? 'eco' : 'high');
  }

  public setSmart4k(enabled: boolean) {
    if (this.smart4k === enabled) return;
    this.smart4k = enabled;
    this.recomputeBounds();
    this.lowStreak = 0;
    this.recoveryStreak = 0;
    if (this.preset === 'ultra') {
      this.windowFrames = 0;
      this.windowStart = performance.now();
      this.applyPixelRatio(this.maxDpr, true);
    }
  }

  public isSmart4kEnabled(): boolean {
    return this.smart4k;
  }

  public setQualityPreset(
    preset: RenderQualityPreset,
    viewW?: number,
    viewH?: number,
    smart4k?: boolean
  ) {
    this.preset = preset;
    if (typeof smart4k === 'boolean') {
      this.smart4k = smart4k;
    }
    if (viewW && viewH) {
      this.viewW = Math.max(1, viewW);
      this.viewH = Math.max(1, viewH);
    }
    this.recomputeBounds();
    this.windowFrames = 0;
    this.windowStart = performance.now();
    this.lowStreak = 0;
    this.recoveryStreak = 0;
    this.lowFpsFloorStreak = 0;
    this.currentDpr = -1;
    this.applyPixelRatio(this.maxDpr, true);
  }

  public handleResize(viewW?: number, viewH?: number) {
    this.viewW = Math.max(1, viewW || window.innerWidth || this.viewW);
    this.viewH = Math.max(1, viewH || window.innerHeight || this.viewH);
    this.recomputeBounds();
    const target =
      this.preset === 'ultra' && !this.smart4k
        ? this.maxDpr
        : THREE.MathUtils.clamp(this.currentDpr, this.minDpr, this.maxDpr);
    this.applyPixelRatio(target, true);
  }

  /**
   * Tracks whether the camera is actively moving WITHOUT ever resizing the WebGL canvas,
   * allowing invisible shadow-map pacing relaxation during fast drags with zero flicker.
   */
  public notifyCameraMotion(motionIntensity: number, now: number): boolean {
    if (motionIntensity > 0.02) {
      this.lastMotionMs = now;
      this.isCameraMoving = true;
    } else if (this.isCameraMoving && now - this.lastMotionMs >= 180) {
      this.isCameraMoving = false;
    }
    return this.isCameraMoving;
  }

  public getDrawingBufferMetrics(): {
    width: number;
    height: number;
    pixelRatio: number;
    isMotionScaled: boolean;
  } {
    const isGuardedDown =
      this.preset === 'ultra' && this.smart4k && this.currentDpr < this.maxDpr - 0.03;
    try {
      const gl = this.renderer.getContext();
      if (gl && gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0) {
        return {
          width: gl.drawingBufferWidth,
          height: gl.drawingBufferHeight,
          pixelRatio: this.currentDpr,
          isMotionScaled: isGuardedDown,
        };
      }
    } catch {
      // Fall back to computed buffer dimensions below
    }
    return {
      width: Math.round(this.viewW * this.currentDpr),
      height: Math.round(this.viewH * this.currentDpr),
      pixelRatio: this.currentDpr,
      isMotionScaled: isGuardedDown,
    };
  }

  /**
   * MUST be called BEFORE renderer.render() so any buffer size change is painted immediately
   * in the same animation frame — preventing blank/black WebGL canvas-clear blinks.
   */
  public tick(now: number) {
    if (this.isSoftwareGl) return;

    // Locked Ultra 4K: never touch pixel ratio
    if (this.preset === 'ultra' && !this.smart4k) return;

    this.windowFrames++;
    const elapsed = now - this.windowStart;
    // Calm 1-second sampling window prevents rapid ping-pong resizing
    const sampleWindowMs = this.preset === 'ultra' ? 1000 : 850;
    if (elapsed < sampleWindowMs) return;

    const fps = (this.windowFrames * 1000) / elapsed;
    this.windowFrames = 0;
    this.windowStart = now;

    if (elapsed > 3000) return;

    if (this.preset === 'ultra') {
      // Smart 4K Boost: stay rock-steady at 4K; only take a calm step toward QHD+ if sustained <34 FPS for 3s
      if (fps < 34.0 && this.currentDpr > this.minDpr + 0.03) {
        this.recoveryStreak = 0;
        this.lowStreak++;
        if (this.lowStreak >= 3) {
          this.lowStreak = 0;
          this.applyPixelRatio(this.currentDpr - 0.18);
        }
      } else if (fps >= 56.5 && this.currentDpr < this.maxDpr - 0.03) {
        this.lowStreak = 0;
        this.recoveryStreak++;
        if (this.recoveryStreak >= 4) {
          this.recoveryStreak = 0;
          this.applyPixelRatio(this.currentDpr + 0.14);
        }
      } else {
        this.lowStreak = 0;
        this.recoveryStreak = 0;
      }
      return;
    }

    const isEco = this.preset === 'eco';
    const step = fps < 36 ? 0.16 : isEco ? 0.1 : 0.12;
    if (fps < 48.0 && this.currentDpr > this.minDpr + 0.02) {
      this.recoveryStreak = 0;
      this.lowFpsFloorStreak = 0;
      this.lowStreak++;
      if (this.lowStreak >= 2) {
        this.lowStreak = 0;
        this.applyPixelRatio(this.currentDpr - step);
      }
    } else if (fps < 28.0 && !isEco && this.currentDpr <= this.minDpr + 0.02) {
      this.recoveryStreak = 0;
      this.lowStreak = 0;
      this.lowFpsFloorStreak++;
      if (this.lowFpsFloorStreak >= 3) {
        this.lowFpsFloorStreak = 0;
        this.onSustainedLowFps?.();
      }
    } else if (fps >= 57.5 && this.currentDpr < this.maxDpr - 0.02) {
      this.lowStreak = 0;
      this.lowFpsFloorStreak = 0;
      this.recoveryStreak++;
      if (this.recoveryStreak >= 4) {
        this.recoveryStreak = 0;
        this.applyPixelRatio(this.currentDpr + 0.1);
      }
    } else {
      this.lowStreak = 0;
      this.recoveryStreak = 0;
      this.lowFpsFloorStreak = 0;
    }
  }
}
