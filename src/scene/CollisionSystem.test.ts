import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  DAP_AY_TABLES,
  getDapAyStools,
  PARK_BENCHES,
  ParkCollisionWorld,
} from './CollisionSystem';
import { ParkCrowdSystem } from './ParkCrowdSystem';

test('all 8 park benches are solid oriented boxes for pedestrians', () => {
  const world = new ParkCollisionWorld();
  const radius = 0.36;

  for (const b of PARK_BENCHES) {
    const cx = b.x + Math.sin(b.yaw) * 0.08;
    const cz = b.z + Math.cos(b.yaw) * 0.08;
    const agent = { x: cx, z: cz };
    const hit = world.resolveAgent2D(agent, radius);
    assert.equal(hit, true, `Bench at (${b.x}, ${b.z}) must push agent out`);

    // Transform resolved agent into bench local coordinates to confirm zero penetration
    const dx = agent.x - cx;
    const dz = agent.z - cz;
    const cosY = Math.cos(b.yaw);
    const sinY = Math.sin(b.yaw);
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    const halfW = 1.86 * 0.5;
    const halfD = 0.78 * 0.5;
    const clampedX = Math.max(-halfW, Math.min(halfW, lx));
    const clampedZ = Math.max(-halfD, Math.min(halfD, lz));
    const clearance = Math.hypot(lx - clampedX, lz - clampedZ);
    assert.ok(
      clearance >= radius - 1e-3,
      `Agent still inside bench at (${b.x}, ${b.z}): clearance=${clearance.toFixed(3)}`
    );
    assert.equal(world.resolveAgent2D(agent, radius), false);
  }
});

test('all 11 Dap-ay dining tables and 22 wooden stools are solid for pedestrians', () => {
  const world = new ParkCollisionWorld();
  const radius = 0.36;

  for (const [tx, tz] of DAP_AY_TABLES) {
    const agent = { x: tx + 0.1, z: tz - 0.1 };
    const hit = world.resolveAgent2D(agent, radius);
    assert.equal(hit, true, `Table at (${tx}, ${tz}) must be solid`);
    const d = Math.hypot(agent.x - tx, agent.z - tz);
    assert.ok(d >= 0.82 + radius - 1e-3, `Agent penetrated table (${tx}, ${tz}): d=${d.toFixed(3)}`);
  }

  const stools = getDapAyStools();
  assert.equal(stools.length, 22);
  for (const s of stools) {
    // Approach each stool from its outer side (away from its table)
    const outX = s.x - s.tableX;
    const outZ = s.z - s.tableZ;
    const outLen = Math.hypot(outX, outZ) || 1;
    const agent = { x: s.x + (outX / outLen) * 0.12, z: s.z + (outZ / outLen) * 0.12 };
    const hit = world.resolveAgent2D(agent, radius);
    assert.equal(hit, true, `Stool at (${s.x.toFixed(2)}, ${s.z.toFixed(2)}) must be solid`);
    const d = Math.hypot(agent.x - s.x, agent.z - s.z);
    assert.ok(d >= 0.36 + radius - 1e-2, `Agent penetrated stool: d=${d.toFixed(3)}`);
  }
});

test('oriented box and 2-pass corner resolution leave zero penetration', () => {
  const world = new ParkCollisionWorld();
  // Create a tight 90-degree corner far outside existing park colliders
  world.addBox(80, 1.5, 80, 2.0, 3.0, 0.5, true);
  world.addBox(81, 1.5, 81, 0.5, 3.0, 2.0, true);
  world.addOrientedBox(-80, 1.5, -80, 2.4, 3.0, 0.8, Math.PI / 4, true);

  const cornerAgent = { x: 80.5, z: 80.35 };
  world.resolveAgent2D(cornerAgent, 0.4);
  // Running a second resolve should report no remaining penetration
  const stillPenetrating = world.resolveAgent2D(cornerAgent, 0.4);
  assert.equal(stillPenetrating, false, 'Corner agent should have zero remaining penetration');

  const rotAgent = { x: -80.1, z: -80.05 };
  assert.equal(world.resolveAgent2D(rotAgent, 0.4), true);
  assert.equal(world.resolveAgent2D(rotAgent, 0.4), false);
});

test('ParkCrowdSystem walkers have zero obstacle penetrations and zero 30Hz jitter over 360 frames', () => {
  const scene = new THREE.Scene();
  const world = new ParkCollisionWorld();

  // Register key plaza/entrance/infill solid colliders matching runtime builders
  for (const kx of [-5.6, 5.6]) {
    world.addBox(kx, 2.6, 55.2, 3.56, 5.2, 3.36, true); // Takilya ticket kiosks
  }
  for (const hx of [-3.4, -1.7, 0.0, 1.7, 3.4]) {
    world.addBox(hx, 0.65, 53.35, 0.42, 1.3, 1.32, true); // Brass turnstile housings
  }
  for (const dx of [-3, -1, 1, 3]) {
    for (const side of [-0.48, 0.48]) {
      world.addBox(dx + side, 1.18, 65.2, 0.12, 2.36, 0.62, true); // Metal detector side pillars
    }
  }
  // Wayfinding totems & signposts (cleanly on landscaped shoulders off all cobblestone spokes)
  world.addCylinder(8.1, 61.8, 0.52, 0, 2.9, true);
  world.addCylinder(-5.4, 16.4, 0.52, 0, 2.9, true);
  world.addCylinder(14.0, 25.2, 0.52, 0, 2.9, true);
  world.addCylinder(-15.4, 27.4, 0.52, 0, 2.9, true);
  world.addCylinder(-4.9, 34.0, 0.44, 0, 3.4, true);
  world.addCylinder(4.9, 34.0, 0.44, 0, 3.4, true);
  world.addCylinder(-9.2, -14.8, 0.44, 0, 3.4, true);
  world.addCylinder(13.0, 11.4, 0.44, 0, 3.4, true);

  const glowGold = new THREE.SpriteMaterial({ color: 0xffd275 });
  const glowWhite = new THREE.SpriteMaterial({ color: 0xffffff });
  const crowd = new ParkCrowdSystem(scene, glowGold, glowWhite);

  const dt = 1 / 60;
  // Warm up 5 frames so any initial spawn jitter settles cleanly
  for (let f = 0; f < 5; f++) {
    crowd.update(dt, f * dt, false, world);
  }

  const agents = crowd.getAgentDiagnostics();
  const prevX = agents.map((a) => a.x);
  const prevZ = agents.map((a) => a.z);
  const prevDx = new Float64Array(agents.length);
  const prevDz = new Float64Array(agents.length);
  const reversalStreak = new Int32Array(agents.length);

  let penetrationCount = 0;
  let maxReversalStreak = 0;

  for (let f = 5; f < 365; f++) {
    crowd.update(dt, f * dt, false, world);

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.role !== 'stroller' && a.role !== 'routine') continue;

      // 1. Verify zero penetration into ANY solid bench, stool, table, kiosk, or wall
      const probe = { x: a.x, z: a.z };
      const penetrated = world.resolveAgent2D(probe, 0.34);
      if (penetrated) {
        const err = Math.hypot(probe.x - a.x, probe.z - a.z);
        if (err > 0.025) {
          penetrationCount++;
        }
      }

      // 2. Detect 30Hz vibration / back-and-forth glitching on consecutive walking frames
      const dx = a.x - prevX[i];
      const dz = a.z - prevZ[i];
      const len = Math.hypot(dx, dz);
      const prevLen = Math.hypot(prevDx[i], prevDz[i]);

      if (len < 1.5 && len > 0.004 && prevLen > 0.004) {
        const dot = (dx * prevDx[i] + dz * prevDz[i]) / (len * prevLen);
        if (dot < -0.5) {
          reversalStreak[i]++;
          if (reversalStreak[i] > maxReversalStreak) {
            maxReversalStreak = reversalStreak[i];
          }
        } else {
          reversalStreak[i] = 0;
        }
      } else {
        reversalStreak[i] = 0;
      }

      prevX[i] = a.x;
      prevZ[i] = a.z;
      prevDx[i] = dx;
      prevDz[i] = dz;
    }
  }

  assert.equal(
    penetrationCount,
    0,
    `Expected zero solid obstacle penetrations across 360 frames, got ${penetrationCount}`
  );
  assert.ok(
    maxReversalStreak <= 2,
    `Detected walking vibration/glitching: max consecutive 180-deg direction reversals = ${maxReversalStreak}`
  );
});
