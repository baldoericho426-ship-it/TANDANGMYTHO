import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  ALL_VEHICLE_KINDS,
  VEHICLE_DIMENSIONS,
  VehicleDesignKind,
  buildBakedStaticVehicleGroup,
  buildCombinedLightsGeometry,
  getVehiclePrototype,
} from './RealisticVehicleBuilder';
import { DynamicPointLightPool } from './SceneOptimizer';

function assertFiniteGeometry(geo: THREE.BufferGeometry, label: string) {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  assert.ok(pos && pos.count >= 3, `${label} must have valid position vertices`);
  assert.ok(norm && norm.count === pos.count, `${label} must have matching normals`);
  for (let i = 0; i < pos.array.length; i++) {
    assert.ok(Number.isFinite(pos.array[i]), `${label} position[${i}] must be finite`);
    assert.ok(Number.isFinite(norm.array[i]), `${label} normal[${i}] must be finite`);
  }
}

test('all 12 vehicle designs build valid, NaN-free, tire-grounded multi-part geometries', () => {
  assert.equal(ALL_VEHICLE_KINDS.length, 12);

  for (const kind of ALL_VEHICLE_KINDS) {
    const proto = getVehiclePrototype(kind, { includeRider: true });
    assertFiniteGeometry(proto.bodyGeo, `${kind}.body`);
    assertFiniteGeometry(proto.glassGeo, `${kind}.glass`);
    assertFiniteGeometry(proto.trimGeo, `${kind}.trim`);
    assertFiniteGeometry(proto.chromeGeo, `${kind}.chrome`);
    assertFiniteGeometry(proto.headlightGeo, `${kind}.headlight`);
    assertFiniteGeometry(proto.taillightGeo, `${kind}.taillight`);

    // Tires in trimGeo must sit flush at y = 0 on the road surface
    proto.trimGeo.computeBoundingBox();
    const minY = proto.trimGeo.boundingBox!.min.y;
    assert.ok(
      Math.abs(minY) < 0.025,
      `${kind} tires should rest flush on y=0 road surface, got minY=${minY.toFixed(4)}`
    );

    // Headlights must sit near front (+Z) and taillights near rear (-Z)
    proto.headlightGeo.computeBoundingBox();
    proto.taillightGeo.computeBoundingBox();
    assert.ok(
      proto.headlightGeo.boundingBox!.max.z > 0.5,
      `${kind} headlights must face forward (+Z)`
    );
    assert.ok(
      proto.taillightGeo.boundingBox!.min.z < -0.5,
      `${kind} taillights must face backward (-Z)`
    );

    // Combined vertex-colored lights geometry must preserve exact vertex count of headlight + taillight
    const combinedLights = buildCombinedLightsGeometry(proto, true);
    assertFiniteGeometry(combinedLights, `${kind}.combinedLights`);
    const expectedVerts =
      proto.headlightGeo.getAttribute('position').count +
      proto.taillightGeo.getAttribute('position').count;
    assert.equal(combinedLights.getAttribute('position').count, expectedVerts);
    assert.equal(combinedLights.getAttribute('color').count, expectedVerts);
    combinedLights.dispose();
  }
});

test('moving street motorcycles include helmeted rider geometry while parked motorcycles do not', () => {
  const motos: VehicleDesignKind[] = ['scooter', 'sportbike', 'cruiser'];
  for (const kind of motos) {
    assert.equal(VEHICLE_DIMENSIONS[kind].isMoto, true);
    const moving = getVehiclePrototype(kind, { includeRider: true });
    const parked = getVehiclePrototype(kind, { includeRider: false });

    const movingBodyVerts = moving.bodyGeo.getAttribute('position').count;
    const parkedBodyVerts = parked.bodyGeo.getAttribute('position').count;
    const movingTrimVerts = moving.trimGeo.getAttribute('position').count;
    const parkedTrimVerts = parked.trimGeo.getAttribute('position').count;

    assert.ok(
      movingBodyVerts > parkedBodyVerts,
      `${kind} moving variant should add helmet geometry (${movingBodyVerts} vs ${parkedBodyVerts})`
    );
    assert.ok(
      movingTrimVerts > parkedTrimVerts,
      `${kind} moving variant should add rider torso/limbs (${movingTrimVerts} vs ${parkedTrimVerts})`
    );
  }
});

test('buildBakedStaticVehicleGroup merges all 12 designs into exactly 5 world-space meshes with zero lost detail', () => {
  const placements = ALL_VEHICLE_KINDS.map((kind, i) => ({
    kind,
    x: i * 6,
    y: 0.15,
    z: 10,
    yaw: i * 0.2,
    roll: VEHICLE_DIMENSIONS[kind].isMoto ? 0.1 : 0,
    colorHex: 0x224466 + i * 0x110503,
  }));

  const group = buildBakedStaticVehicleGroup(placements, { lightsOn: false, includeRider: false });
  assert.equal(group.children.length, 5, 'Should emit exactly 5 merged material channels');

  const bodyMesh = group.children[0] as THREE.Mesh;
  assert.ok(bodyMesh.isMesh);
  assert.ok(bodyMesh.geometry.getAttribute('color'), 'Baked body mesh must have per-vertex paint colors');
  assertFiniteGeometry(bodyMesh.geometry, 'baked.body');

  // Verify exact total body vertex count matches sum of all 12 prototypes (zero detail lost)
  const expectedBodyVerts = ALL_VEHICLE_KINDS.reduce(
    (sum, kind) => sum + getVehiclePrototype(kind, { includeRider: false }).bodyGeo.getAttribute('position').count,
    0
  );
  assert.equal(bodyMesh.geometry.getAttribute('position').count, expectedBodyVerts);
});

test('DynamicPointLightPool smoothly tracks closest lights without losing active slots', () => {
  const scene = new THREE.Scene();
  for (let i = 0; i < 10; i++) {
    const pl = new THREE.PointLight(0xffcc66, 20, 40, 0.7);
    pl.position.set(i * 15, 5, 0);
    scene.add(pl);
  }

  const pool = new DynamicPointLightPool(scene, 4);
  pool.update(new THREE.Vector3(0, 2, 0), 0.016);
  pool.update(new THREE.Vector3(4, 2, 0), 0.016);

  const activeLights: THREE.PointLight[] = [];
  scene.traverse((o) => {
    if ((o as THREE.PointLight).isPointLight) {
      activeLights.push(o as THREE.PointLight);
    }
  });
  assert.equal(activeLights.length, 4, 'Should collapse 10 point lights into 4 hardware slots');
  assert.ok(
    activeLights.every((l) => l.intensity > 0),
    'All 4 hardware light slots should be smoothly illuminated'
  );
});
