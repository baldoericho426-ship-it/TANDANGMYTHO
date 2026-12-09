import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  markDynamicSubtree,
  markLocalBatchRoot,
  optimizeStaticScene,
} from './SceneOptimizer';

test('optimizeStaticScene consolidates differently colored untextured meshes via vertex colors and merges static glass', () => {
  const scene = new THREE.Scene();

  // 8 differently colored untextured standard meshes with identical roughness/metalness
  const colors = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0xff00ff, 0x00ffff, 0xffffff, 0x884422];
  for (let i = 0; i < colors.length; i++) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.2, 1.2),
      new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.75, metalness: 0.0 })
    );
    m.position.set(i * 2, 1, 0);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
  }

  // 4 static depthWrite:false architectural glass panes sharing one material
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xdff4ff,
    roughness: 0.1,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glassMat);
    g.position.set(i * 3, 2, -5);
    scene.add(g);
  }

  // Tiny decorative mesh (< 0.45m radius) should lose castShadow and merge with non-shadow peers
  const tinyA = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.12, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xcc8844, roughness: 0.75, metalness: 0.0 })
  );
  tinyA.castShadow = true;
  tinyA.position.set(0, 0.5, 4);
  const tinyB = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.14, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x336699, roughness: 0.75, metalness: 0.0 })
  );
  tinyB.castShadow = false;
  tinyB.position.set(1, 0.5, 4);
  scene.add(tinyA, tinyB);

  const stats = optimizeStaticScene(scene);

  // 8 hero boxes -> 1 batch, 4 glass panes -> 1 batch, 2 tiny boxes -> 1 batch = 14 source meshes into 3 batches!
  assert.equal(stats.mergedSourceMeshes, 14);
  assert.equal(stats.createdBatches, 3);

  let remainingMeshes = 0;
  let vcBatchFound = false;
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      remainingMeshes++;
      const mesh = o as THREE.Mesh;
      if (mesh.geometry.attributes.color && mesh.castShadow) {
        vcBatchFound = true;
      }
    }
  });
  assert.equal(remainingMeshes, 3);
  assert.equal(vcBatchFound, true);
});

test('markLocalBatchRoot merges rigid animated assemblies in local space while preserving nested noBatch sub-pivots', () => {
  const scene = new THREE.Scene();

  // Simulated Carousel Turntable (outer local batch root)
  const turntable = new THREE.Group();
  turntable.position.set(41, 1, 18);
  turntable.rotation.y = 0.5;
  markLocalBatchRoot(turntable);

  // 6 static rigid turntable deck/pole parts
  for (let i = 0; i < 6; i++) {
    const part = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 3, 6),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.85 })
    );
    part.position.set(Math.cos(i) * 4, 1.5, Math.sin(i) * 4);
    turntable.add(part);
  }

  // Nested animated creature (its own local batch root!) with 5 sculpted parts + 1 animated rider (noBatch)
  const creature = new THREE.Group();
  creature.position.set(4, 1, 0);
  markLocalBatchRoot(creature);
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.5, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xaa2200 + i * 0x002211, roughness: 0.5, metalness: 0.0 })
    );
    seg.position.set(i * 0.3, 0.2, 0);
    creature.add(seg);
  }

  const riderPivot = new THREE.Group();
  riderPivot.position.set(0, 1.2, 0);
  markDynamicSubtree(riderPivot);
  const riderMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.6, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x2266dd, roughness: 0.7 })
  );
  riderPivot.add(riderMesh);
  creature.add(riderPivot);

  turntable.add(creature);
  scene.add(turntable);

  const stats = optimizeStaticScene(scene);

  // 6 turntable poles -> 1 local batch on turntable; 5 creature segments -> 1 local batch on creature!
  assert.equal(stats.mergedDynamicMeshes, 11);
  assert.equal(stats.createdDynamicBatches, 2);

  // Rider inside noBatch pivot must remain completely intact!
  assert.equal(riderPivot.children.length, 1);
  assert.equal(riderPivot.children[0], riderMesh);

  // Rotating turntable and bobbing creature still work independently
  turntable.rotation.y = 1.25;
  creature.position.y = 1.65;
  scene.updateMatrixWorld(true);
  assert.ok(creature.matrixWorld.elements[13] > 2.5);
});
