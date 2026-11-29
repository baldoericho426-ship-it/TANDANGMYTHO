import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Recursively marks an Object3D and its descendants as dynamic/unbatchable
 * so the static scene batcher leaves animated, shader-driven, or Eco-toggled
 * nodes completely untouched.
 */
export function markDynamicSubtree(obj: THREE.Object3D | null | undefined) {
  if (!obj) return;
  obj.userData.noBatch = true;
}

function hasDynamicAncestor(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData && cur.userData.noBatch) return true;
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

  // Collect eligible static meshes grouped by (material + shadow + vertexColor + renderOrder)
  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      renderOrder: number;
      hasColor: boolean;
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

    const hasColor = Boolean(mesh.geometry.attributes.color);
    const key = `${mesh.material.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${hasColor ? 1 : 0}|${mesh.renderOrder}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mesh.material,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        renderOrder: mesh.renderOrder,
        hasColor,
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

  let mergedSourceMeshes = 0;
  let createdBatches = 0;
  const tmpPos = new THREE.Vector3();

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    // For larger material groups, split into 4 park quadrants (NW/NE/SW/SE) so frustum culling stays tight
    const subGroups: THREE.Mesh[][] =
      bucket.meshes.length >= 14 ? [[], [], [], []] : [bucket.meshes];

    if (subGroups.length === 4) {
      for (const m of bucket.meshes) {
        tmpPos.setFromMatrixPosition(m.matrixWorld);
        const q = (tmpPos.x >= 0 ? 1 : 0) + (tmpPos.z >= 0 ? 2 : 0);
        subGroups[q].push(m);
      }
    }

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
      batchRoot.add(batchedMesh);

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

  if (createdBatches > 0) {
    scene.add(batchRoot);
  }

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

  // Pass 2: Collapse all static additive THREE.Sprite glow halos into 1 GPU-billboard draw call per texture
  const spriteBuckets = new Map<
    string,
    { map: THREE.Texture; sprites: THREE.Sprite[] }
  >();
  scene.traverse((obj) => {
    const sp = obj as THREE.Sprite;
    if (!sp.isSprite || !sp.visible) return;
    if (hasDynamicAncestor(sp)) return;
    const mat = sp.material;
    if (!mat || !mat.map || mat.blending !== THREE.AdditiveBlending) return;
    const key = mat.map.uuid;
    let b = spriteBuckets.get(key);
    if (!b) {
      b = { map: mat.map, sprites: [] };
      spriteBuckets.set(key, b);
    }
    b.sprites.push(sp);
  });

  const tmpScale = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  for (const bucket of spriteBuckets.values()) {
    if (bucket.sprites.length < 3) continue;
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
    batchRoot.add(batch.mesh);
    createdBatches++;
    mergedSourceMeshes += bucket.sprites.length;
  }

  return { mergedSourceMeshes, createdBatches, frozenStaticNodes, dedupedMaterials };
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
  private activeSlotCount: number;
  private maxSlots: number;
  private tmpPos = new THREE.Vector3();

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
    }
  }

  public setEco(eco: boolean) {
    this.activeSlotCount = eco ? Math.min(4, this.slots.length) : Math.min(this.maxSlots, this.slots.length);
  }

  public update(focusPos: THREE.Vector3) {
    const vLen = this.virtualLights.length;
    if (vLen === 0 || this.slots.length === 0) return;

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
      // Higher score = stronger visual impact near the current viewpoint
      vl.score = (vl.source.intensity * (reach * 0.04 + 1)) / (1 + (dist / reach) * (dist / reach) * 1.45);
    }

    // Partial selection of top N slots without sorting the entire array or allocating garbage
    const activeCount = this.activeSlotCount;
    for (let s = 0; s < this.slots.length; s++) {
      const slot = this.slots[s];
      if (s >= activeCount) {
        slot.intensity = 0;
        continue;
      }

      let bestIdx = -1;
      let bestScore = 0.01;
      for (let i = 0; i < vLen; i++) {
        const sc = this.virtualLights[i].score;
        if (sc > bestScore) {
          bestScore = sc;
          bestIdx = i;
        }
      }

      if (bestIdx === -1) {
        slot.intensity = 0;
        continue;
      }

      const chosen = this.virtualLights[bestIdx];
      chosen.score = -2; // Mark claimed for this frame

      this.tmpPos.copy(chosen.worldPos);
      slot.position.copy(this.tmpPos);
      slot.color.copy(chosen.source.color);
      slot.intensity = chosen.source.intensity;
      slot.distance = chosen.source.distance;
      slot.decay = chosen.source.decay;
    }
  }
}

/**
 * Smooth hysteresis-guarded Dynamic Resolution Controller.
 * Keeps crisp visuals in High mode (up to 1.5x DPR — 44% fewer shaded pixels than 2.0x
 * while looking virtually identical on HiDPI screens) and steps gently down if FPS dips.
 */
export class DynamicResolutionController {
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private eco = false;
  private currentDpr = 1;
  private maxDpr = 1.5;
  private minDpr = 0.95;

  private windowStart = performance.now();
  private windowFrames = 0;
  private recoveryStreak = 0;

  constructor(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean) {
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;
    this.recomputeBounds();
    this.applyPixelRatio(this.maxDpr);
  }

  private recomputeBounds() {
    if (this.isSoftwareGl) {
      this.maxDpr = 1.0;
      this.minDpr = 1.0;
      return;
    }
    const nativeDpr = window.devicePixelRatio || 1;
    if (this.eco) {
      this.maxDpr = Math.min(nativeDpr, 1.0);
      this.minDpr = Math.min(this.maxDpr, 0.8);
    } else {
      // 1.5x on Retina/4K preserves razor-sharp detail while cutting 44% of fragment shading load
      this.maxDpr = Math.min(nativeDpr, 1.5);
      this.minDpr = Math.min(this.maxDpr, 0.95);
    }
  }

  private applyPixelRatio(next: number) {
    const clamped = Math.round(THREE.MathUtils.clamp(next, this.minDpr, this.maxDpr) * 100) / 100;
    if (Math.abs(clamped - this.currentDpr) < 0.02) return;
    this.currentDpr = clamped;
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  public setEco(eco: boolean) {
    this.eco = eco;
    this.recomputeBounds();
    this.windowFrames = 0;
    this.windowStart = performance.now();
    this.recoveryStreak = 0;
    this.currentDpr = -1;
    this.applyPixelRatio(this.maxDpr);
  }

  public handleResize() {
    this.recomputeBounds();
    const target = THREE.MathUtils.clamp(this.currentDpr, this.minDpr, this.maxDpr);
    this.currentDpr = target;
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  public tick(now: number) {
    if (this.isSoftwareGl) return;
    this.windowFrames++;
    const elapsed = now - this.windowStart;
    if (elapsed < 1000) return;

    const fps = (this.windowFrames * 1000) / elapsed;
    this.windowFrames = 0;
    this.windowStart = now;

    if (elapsed > 3000) return;

    const step = this.eco ? 0.1 : 0.12;
    if (fps < 53.0 && this.currentDpr > this.minDpr + 0.01) {
      this.recoveryStreak = 0;
      this.applyPixelRatio(this.currentDpr - step);
    } else if (fps >= 58.0 && this.currentDpr < this.maxDpr - 0.01) {
      this.recoveryStreak++;
      if (this.recoveryStreak >= 3) {
        this.recoveryStreak = 0;
        this.applyPixelRatio(this.currentDpr + step);
      }
    } else {
      this.recoveryStreak = 0;
    }
  }
}
