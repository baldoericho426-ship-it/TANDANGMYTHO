import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  blenderToThreeCoord,
  DEFAULT_DRACO_DECODER_PATH,
  DEFAULT_DYNAMIC_HERO_URL,
  DEFAULT_STATIC_BAKED_URL,
  HYBRID_CAMERA_PRESETS,
  optimizeBakedStaticRoot,
  optimizeDynamicHeroRoot,
} from './HybridBakedTourEngine.ts';

test('blenderToThreeCoord maps Blender Z-up coordinates to Three.js Y-up 1:1', () => {
  // Blender Welcome Arch camera (18, -76, 21) -> Three.js (18, 21, +76)
  assert.deepEqual(blenderToThreeCoord(18, -76, 21), [18, 21, 76]);
  // Blender Sunrise Hub (0, +25, 0) -> Three.js (0, 0, -25)
  assert.deepEqual(blenderToThreeCoord(0, 25, 0), [0, 0, -25]);
});

test('hybrid tour paths point to local offline-safe Draco decoder and models', () => {
  assert.equal(DEFAULT_DRACO_DECODER_PATH, './draco/gltf/');
  assert.equal(DEFAULT_STATIC_BAKED_URL, './models/park_static_baked.glb');
  assert.equal(DEFAULT_DYNAMIC_HERO_URL, './models/park_dynamic.glb');
  assert.ok(HYBRID_CAMERA_PRESETS.length >= 3);
  assert.equal(HYBRID_CAMERA_PRESETS[0].id, 'frame1');
  assert.equal(HYBRID_CAMERA_PRESETS[1].id, 'frame75');
  assert.equal(HYBRID_CAMERA_PRESETS[2].id, 'frame150');
});

test('optimizeBakedStaticRoot locks origin 1:1 and disables double-tonemapping on unlit materials', () => {
  const root = new THREE.Group();
  root.position.set(10, 20, 30);
  const tex = new THREE.Texture();
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  mesh.castShadow = true;
  root.add(mesh);

  const count = optimizeBakedStaticRoot(root, 16);
  assert.equal(count, 1);
  assert.deepEqual(root.position.toArray(), [0, 0, 0]);
  assert.equal(mesh.castShadow, false);
  assert.equal(mesh.receiveShadow, false);
  assert.equal(mat.toneMapped, false);
  assert.equal(tex.anisotropy, 8);
});

test('optimizeDynamicHeroRoot batches shared-material meshes into 1 draw call at world origin', () => {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ metalness: 0.9, roughness: 0.2, envMapIntensity: 0.5 });
  for (let i = 0; i < 6; i++) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mat);
    mesh.position.set(i * 3, 2, -i);
    root.add(mesh);
  }

  const drawCallCount = optimizeDynamicHeroRoot(root, 8);
  assert.equal(drawCallCount, 1);
  assert.deepEqual(root.position.toArray(), [0, 0, 0]);
  assert.ok(mat.envMapIntensity >= 1.15);
});
