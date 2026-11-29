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
}

/**
 * Merges static non-animated THREE.Mesh objects sharing identical Material & shadow settings
 * into world-space batched BufferGeometries (spatially split into 4 park quadrants for large
 * material buckets so offscreen halves still frustum-cull cleanly), then freezes static matrices.
 */
export function optimizeStaticScene(scene: THREE.Scene): BatchStats {
  scene.updateMatrixWorld(true);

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
    // Keep Light / Sprite / InstancedMesh transforms clean (static ones can also freeze safely)
    if (obj.matrixAutoUpdate) {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
      frozenStaticNodes++;
    }
  });

  return { mergedSourceMeshes, createdBatches, frozenStaticNodes };
}

/**
 * Smooth hysteresis-guarded Dynamic Resolution Controller.
 * Keeps crisp visuals in High mode (up to 1.75x DPR) and steps pixel ratio gently down
 * only when sustained FPS dips below 54 FPS, then recovers smoothly once headroom returns.
 */
export class DynamicResolutionController {
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private eco = false;
  private currentDpr = 1;
  private maxDpr = 1.75;
  private minDpr = 1.0;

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
      this.minDpr = Math.min(this.maxDpr, 0.85);
    } else {
      // 1.75x on Retina/4K looks indistinguishable from 2.0x while cutting 24% of shaded pixels
      this.maxDpr = Math.min(nativeDpr, 1.75);
      this.minDpr = Math.min(this.maxDpr, 1.0);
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
    // Reset to ceiling for the newly chosen quality mode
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
    if (elapsed < 1200) return;

    const fps = (this.windowFrames * 1000) / elapsed;
    this.windowFrames = 0;
    this.windowStart = now;

    // Skip spurious drops caused by tab switching / background throttling
    if (elapsed > 3000) return;

    const step = this.eco ? 0.1 : 0.15;
    if (fps < 53.5 && this.currentDpr > this.minDpr + 0.01) {
      this.recoveryStreak = 0;
      this.applyPixelRatio(this.currentDpr - step);
    } else if (fps >= 58.5 && this.currentDpr < this.maxDpr - 0.01) {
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
