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
import {
  getSunriseHubBalustradeSegments,
  getSunriseHubColumnPositions,
  sampleSunriseHubWalkY,
  SUNRISE_HUB_SPEC,
} from './SunriseHubBuilder';
import { FEAST_HALL_SPEC, sampleFeastHallWalkY } from './FeastHallBuilder';
import { computeSpeedGateWingOBB, SPEED_GATE_WING_SPEC } from './TicketBoothBuilder';
import { METAL_DETECTOR_SPEC } from './ParkGatesParkingBuilder';
import { PLAYER_RADIUS } from './PlayerController';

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

test('all 4 Dap-ay dining tables and 16 wooden dining chairs are solid for pedestrians', () => {
  const world = new ParkCollisionWorld();
  const radius = 0.36;

  assert.equal(DAP_AY_TABLES.length, 4);
  for (const [tx, tz] of DAP_AY_TABLES) {
    const agent = { x: tx + 0.1, z: tz - 0.1 };
    const hit = world.resolveAgent2D(agent, radius);
    assert.equal(hit, true, `Table at (${tx}, ${tz}) must be solid`);
    const d = Math.hypot(agent.x - tx, agent.z - tz);
    assert.ok(
      d >= FEAST_HALL_SPEC.tableRadius + radius - 1e-3,
      `Agent penetrated table (${tx}, ${tz}): d=${d.toFixed(3)}`
    );
  }

  const chairs = getDapAyStools();
  assert.equal(chairs.length, 16);
  for (const s of chairs) {
    // Approach each dining chair from its outer side (away from its table)
    const outX = s.x - s.tableX;
    const outZ = s.z - s.tableZ;
    const outLen = Math.hypot(outX, outZ) || 1;
    const agent = { x: s.x + (outX / outLen) * 0.12, z: s.z + (outZ / outLen) * 0.12 };
    const hit = world.resolveAgent2D(agent, radius);
    assert.equal(hit, true, `Chair at (${s.x.toFixed(2)}, ${s.z.toFixed(2)}) must be solid`);
    const d = Math.hypot(agent.x - s.x, agent.z - s.z);
    assert.ok(d >= 0.34 + radius - 1e-2, `Agent penetrated dining chair: d=${d.toFixed(3)}`);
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
  for (const dx of METAL_DETECTOR_SPEC.laneCentersX) {
    for (const side of [-METAL_DETECTOR_SPEC.panelOffsetX, METAL_DETECTOR_SPEC.panelOffsetX]) {
      world.addBox(
        dx + side,
        1.18,
        METAL_DETECTOR_SPEC.z,
        METAL_DETECTOR_SPEC.panelWidth,
        METAL_DETECTOR_SPEC.panelHeight,
        METAL_DETECTOR_SPEC.panelDepth,
        true
      );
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
    crowd.update(dt, f * dt, {}, world);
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
    crowd.update(dt, f * dt, {}, world);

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

test('Sunrise Hub Pavilion is walkable through all 4 cardinal portals while columns and balustrades remain solid', () => {
  const world = new ParkCollisionWorld();
  const radius = 0.36;
  const { centerX, centerZ, terraceY } = SUNRISE_HUB_SPEC;

  // 1. Center compass floor and all 4 cardinal entrance paths must be completely unobstructed
  const openPaths: [number, number][] = [
    [centerX, centerZ], // Center of compass floor
    [centerX, centerZ + 4.92], // South grand portal midpoint
    [centerX, centerZ - 4.92], // North portal midpoint
    [centerX + 4.92, centerZ], // East portal midpoint
    [centerX - 4.92, centerZ], // West portal midpoint
    [centerX, centerZ + 6.0], // South staircase midpoint
  ];
  for (const [px, pz] of openPaths) {
    const probe = { x: px, z: pz };
    const hit = world.resolveAgent2D(probe, radius);
    assert.equal(hit, false, `Cardinal walk path at (${px.toFixed(2)}, ${pz.toFixed(2)}) must remain open`);
  }

  // 2. All 12 neoclassical columns must be solid
  const cols = getSunriseHubColumnPositions();
  assert.equal(cols.length, 12);
  for (const col of cols) {
    const probe = { x: col.x + 0.05, z: col.z - 0.04 };
    assert.equal(world.resolveAgent2D(probe, radius), true, `Column ${col.index} must be solid`);
    const dist = Math.hypot(probe.x - col.x, probe.z - col.z);
    assert.ok(
      dist >= SUNRISE_HUB_SPEC.columnCollisionRadius + radius - 1e-3,
      `Agent penetrated column ${col.index}: dist=${dist.toFixed(3)}`
    );
  }

  // 3. All 8 non-entrance carved stone balustrades must be solid
  const bals = getSunriseHubBalustradeSegments();
  assert.equal(bals.length, 8);
  for (const bal of bals) {
    const probe = { x: bal.cx, z: bal.cz };
    assert.equal(world.resolveAgent2D(probe, radius), true, `Balustrade bay ${bal.bayIndex} must be solid`);
    assert.equal(world.resolveAgent2D(probe, radius), false, `Balustrade bay ${bal.bayIndex} must resolve cleanly`);
  }

  // 4. Walkable stair/terrace elevation smoothly climbs from 0.0m plaza to 0.66m compass terrace
  assert.equal(sampleSunriseHubWalkY(centerX, centerZ + 7.2, 0), 0);
  const midStairY = sampleSunriseHubWalkY(centerX, centerZ + 5.84, 0);
  assert.ok(midStairY > 0.15 && midStairY < terraceY - 0.1, `Mid-stair elevation should ramp smoothly, got ${midStairY}`);
  assert.equal(sampleSunriseHubWalkY(centerX, centerZ, 0), terraceY);
  assert.equal(sampleSunriseHubWalkY(centerX + 3.2, centerZ - 2.1, 0), terraceY);
});

test('Dap-ay Sunrise Crest central portal and courtyard are walkable while all 6 palengke bays and front palms stay solid', () => {
  const world = new ParkCollisionWorld();
  const radius = 0.36;

  // 1. Open central promenade, 4.50m central fiesta portal, and side aisles around interior dining tables stay unobstructed
  const openSpots: [number, number][] = [
    [0, 5.4], // Wide open south courtyard forecourt inside U-wings
    [0, 2.0], // Mid-courtyard promenade between North & South table rows
    [0, -2.4], // Central fiesta portal south threshold
    [0, -4.5], // Center of 4.50m rear portal looking straight toward Sunrise Hub
    [0, -6.3], // North exit threshold toward Sunrise Hub
    [-4.65, -0.25], // Clear customer lane in front of West Sisig & Bulalo stall
    [4.65, -0.25], // Clear customer lane in front of East Kwek-Kwek & Grill stall
    [-4.65, 4.3], // Clear customer lane in front of SW Seafood Paluto stall
    [4.65, 4.3], // Clear customer lane in front of SE Samalamig & Kakanin stall
  ];
  for (const [px, pz] of openSpots) {
    const probe = { x: px, z: pz };
    assert.equal(
      world.resolveAgent2D(probe, radius),
      false,
      `Walkable courtyard/portal spot (${px.toFixed(2)}, ${pz.toFixed(2)}) must stay unobstructed`
    );
  }

  // 2. All 4 interior courtyard dining tables sit cleanly inside the U-shaped market wings (z in [-2.75, 6.52])
  for (const [tx, tz] of DAP_AY_TABLES) {
    assert.ok(
      tz > -1.0 && tz < 5.0,
      `Courtyard dining table (${tx}, ${tz}) must sit cleanly inside the U-courtyard`
    );
  }

  // 3. All 6 open-front Sunrise Crest palengke stall bays & 2 corner prep alcoves are solid at ground level
  assert.equal(FEAST_HALL_SPEC.stalls.length, 6);
  for (const stall of FEAST_HALL_SPEC.stalls) {
    const cx = (stall.bayMinX + stall.bayMaxX) * 0.5;
    const cz = (stall.bayMinZ + stall.bayMaxZ) * 0.5;
    const probe = { x: cx, z: cz };
    assert.equal(world.resolveAgent2D(probe, radius), true, `Palengke stall bay ${stall.id} must be solid`);
    assert.equal(world.resolveAgent2D(probe, radius), false, `Palengke stall bay ${stall.id} must resolve cleanly`);
  }

  // 4. Former front lamp post spots stay unobstructed and 2 front tropical palm planters remain solid
  assert.equal(FEAST_HALL_SPEC.heritageLamps.length, 0);
  for (const [lx, lz] of [
    [-5.25, 8.1],
    [5.25, 8.1],
    [-2.35, 8.45],
    [2.35, 8.45],
  ] as const) {
    const probe = { x: lx, z: lz };
    assert.equal(
      world.resolveAgent2D(probe, radius),
      false,
      `Former front lamp spot (${lx}, ${lz}) must stay unobstructed`
    );
  }
  for (const [px, pz] of FEAST_HALL_SPEC.frontPalms) {
    const probe = { x: px + 0.05, z: pz - 0.04 };
    assert.equal(world.resolveAgent2D(probe, radius), true, `Front palm planter at (${px}, ${pz}) must be solid`);
    assert.equal(world.resolveAgent2D(probe, radius), false, `Front palm planter at (${px}, ${pz}) must resolve cleanly`);
  }

  // 5. Unified patterned terracotta courtyard (0.025m) smoothly ramps down to the plaza at outer edges
  assert.equal(sampleFeastHallWalkY(0, 9.6, 0), 0);
  assert.equal(sampleFeastHallWalkY(0, -7.5, 0), 0);
  assert.equal(sampleFeastHallWalkY(0, 5.4, 0), FEAST_HALL_SPEC.courtyardPad.floorY);
  assert.equal(sampleFeastHallWalkY(0, -4.5, 0), FEAST_HALL_SPEC.courtyardPad.floorY);
  const southEdgeY = sampleFeastHallWalkY(0, FEAST_HALL_SPEC.courtyardPad.maxZ + 0.15, 0);
  assert.ok(
    southEdgeY > 0.005 && southEdgeY < FEAST_HALL_SPEC.courtyardPad.floorY - 0.005,
    `South courtyard ramp should interpolate smoothly, got ${southEdgeY}`
  );
});

test('Dap-ay Sunrise Crest U-shaped mezzanine viewing deck & NW exterior stairs support multi-level walking and height-aware collisions', () => {
  const world = new ParkCollisionWorld();
  const radius = 0.42;
  const mez = FEAST_HALL_SPEC.mezzanine;
  const st = FEAST_HALL_SPEC.rooftopStair;
  const stairMidX = (st.minX + st.maxX) * 0.5;
  const portalMidZ = (mez.stairPortalMinZ + mez.stairPortalMaxZ) * 0.5;

  // 1. NW Exterior staircase smoothly climbs from 0.025m courtyard to 3.10m mezzanine top landing
  const bottomY = sampleFeastHallWalkY(stairMidX, st.startZ, 0, 0);
  const midStairZ = (st.startZ + st.topRunZ) * 0.5;
  const midY = sampleFeastHallWalkY(stairMidX, midStairZ, 0, 1.2);
  const landingY = sampleFeastHallWalkY(stairMidX, portalMidZ, 0, 2.8);
  assert.ok(Math.abs(bottomY - st.bottomY) < 1e-4, `Stair bottom should be ${st.bottomY}, got ${bottomY}`);
  assert.ok(
    midY > st.bottomY + 1.0 && midY < st.topY - 1.0,
    `Mid-stair elevation should interpolate smoothly, got ${midY}`
  );
  assert.equal(landingY, st.topY, 'Top landing must reach exact mezzanine elevation');

  // 2. Central portal has two distinct walkable levels: 0.025m at ground, 3.10m on North mezzanine bridge;
  //    open-sky courtyard center (0, 2.0) stays at ground level even when currentY is high!
  assert.equal(sampleFeastHallWalkY(0, -4.5, 0, 0.025), FEAST_HALL_SPEC.courtyardPad.floorY);
  assert.equal(sampleFeastHallWalkY(0, -4.5, 0, mez.floorY), mez.floorY);
  assert.equal(sampleFeastHallWalkY(-6.4, 1.85, 0, mez.floorY), mez.floorY); // West mezzanine wing
  assert.equal(sampleFeastHallWalkY(6.4, 1.85, 0, mez.floorY), mez.floorY); // East mezzanine wing
  assert.equal(sampleFeastHallWalkY(0, 2.0, 0, mez.floorY), FEAST_HALL_SPEC.courtyardPad.floorY); // Open-sky courtyard cutout!

  // 3. Mezzanine walkers (agentY = 3.10m) clear the ground palengke bays & stroll across NW portal, North bridge, West & East wings!
  const mezWalkable: [number, number][] = [
    [stairMidX, portalMidZ], // Top landing of NW exterior stairs
    [-7.41, portalMidZ], // Open NW mezzanine rail stair entry portal
    [-4.2, -4.1], // West half of North bridge directly above Ihawan bay
    [0, -4.1], // Center North bridge in front of Sunset Bar
    [4.2, -4.1], // East half of North bridge directly above Palayok bay
    [-6.65, 1.85], // West mezzanine wing promenade
    [6.65, 1.85], // East mezzanine wing promenade
  ];
  for (const [px, pz] of mezWalkable) {
    const probe = { x: px, z: pz };
    assert.equal(
      world.resolveAgent2D(probe, radius, mez.floorY),
      false,
      `Mezzanine spot (${px.toFixed(2)}, ${pz.toFixed(2)}) must be clear at y=${mez.floorY}`
    );
  }

  // 4. U-shaped outer & inner mezzanine safety railings, Sunset Bar, canopy columns & high-top tables solidly contain walkers
  const mezSolidTargets: [string, number, number][] = [
    ['North outer mezzanine rail', 0, mez.outerMinZ + 0.07],
    ['East outer mezzanine rail', mez.outerMaxX - 0.07, 1.0],
    ['West outer mezzanine rail (north of stair portal)', mez.outerMinX + 0.07, -5.45],
    ['West outer mezzanine rail (south of stair portal)', mez.outerMinX + 0.07, 1.0],
    ['SW front end-cap balcony rail', -6.4, mez.outerMaxZ - 0.07],
    ['SE front end-cap balcony rail', 6.4, mez.outerMaxZ - 0.07],
    ['Inner North courtyard balcony rail', 0, mez.innerMinZ - 0.07],
    ['Inner West courtyard balcony rail', mez.innerMinX + 0.07, 1.85],
    ['Inner East courtyard balcony rail', mez.innerMaxX - 0.07, 1.85],
    ['North Sunset Bar counter', mez.sunsetBar.cx, mez.sunsetBar.cz],
    ['Mezzanine high-top table', mez.highTopTables[0][0], mez.highTopTables[0][1]],
  ];
  for (const [label, sx, sz] of mezSolidTargets) {
    const probe = { x: sx, z: sz };
    assert.equal(
      world.resolveAgent2D(probe, radius, mez.floorY),
      true,
      `${label} at (${sx}, ${sz}) must block mezzanine walkers`
    );
    assert.equal(
      world.resolveAgent2D(probe, radius, mez.floorY),
      false,
      `${label} at (${sx}, ${sz}) must resolve cleanly`
    );
  }

  // 5. Ground walkers (agentY = 0) still pass cleanly beneath the North inner & outer mezzanine rails at the central portal!
  assert.equal(world.resolveAgent2D({ x: 0, z: mez.innerMinZ - 0.07 }, 0.36, 0), false);
  assert.equal(world.resolveAgent2D({ x: 0, z: mez.outerMinZ + 0.07 }, 0.36, 0), false);
});

test('motorized bi-parting speed-gate glass wings block closed lanes seamlessly and open cleanly for walk players', () => {
  const world = new ParkCollisionWorld();
  const { housingXs, turnstileZ, cabinetWidth, cabinetHeight, cabinetDepth, openAngleRad } =
    SPEED_GATE_WING_SPEC;

  // Register the 5 exact cabinet colliders matching TicketBoothBuilder
  for (const hx of housingXs) {
    world.addBox(hx, cabinetHeight * 0.5, turnstileZ, cabinetWidth, cabinetHeight, cabinetDepth, true);
  }

  // Allocate all 8 dynamic glass wing OBBs (2 per lane x 4 lanes) initialized closed (openAngle = 0)
  const lanes: { laneX: number; leftCabX: number; rightCabX: number; leftIdx: number; rightIdx: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const leftCabX = housingXs[i];
    const rightCabX = housingXs[i + 1];
    const leftObb = computeSpeedGateWingOBB(leftCabX, 1, 0);
    const rightObb = computeSpeedGateWingOBB(rightCabX, -1, 0);
    const leftIdx = world.allocDynamicOrientedBox(
      leftObb.cx,
      leftObb.cy,
      leftObb.cz,
      leftObb.sx,
      leftObb.sy,
      leftObb.sz,
      leftObb.yaw,
      true,
      true
    );
    const rightIdx = world.allocDynamicOrientedBox(
      rightObb.cx,
      rightObb.cy,
      rightObb.cz,
      rightObb.sx,
      rightObb.sy,
      rightObb.sz,
      rightObb.yaw,
      true,
      true
    );
    lanes.push({ laneX: (leftCabX + rightCabX) * 0.5, leftCabX, rightCabX, leftIdx, rightIdx });
  }

  const expectedStopZ =
    turnstileZ + SPEED_GATE_WING_SPEC.pivotOffsetZ + SPEED_GATE_WING_SPEC.wingThickness * 0.5 + PLAYER_RADIUS;

  // 1. CLOSED (openAngle = 0): Walk, full sprint (0.53m/frame substepped <= 0.18m), and jumping cannot pass ANY lane
  for (const lane of lanes) {
    const pos = { x: lane.laneX, z: 54.4 };
    for (let frame = 0; frame < 30; frame++) {
      // Simulate full sprint (10.6 m/s at worst-case dt=0.05s -> 0.53m/frame) with 0.18m anti-tunneling substeps
      const substeps = Math.ceil(0.53 / 0.18);
      for (let s = 0; s < substeps; s++) {
        pos.z -= 0.53 / substeps;
        world.resolveAgent2D(pos, PLAYER_RADIUS, 0, true);
      }
    }
    assert.ok(
      pos.z >= expectedStopZ - 0.005,
      `Closed lane x=${lane.laneX} leaked player to z=${pos.z.toFixed(4)} (expected >= ${expectedStopZ.toFixed(4)})`
    );

    // Mid-air jump (y = 1.35m) must also remain cleanly blocked up to the gantry soffit
    const jumpPos = { x: lane.laneX, z: 53.15 };
    assert.equal(world.resolveAgent2D(jumpPos, PLAYER_RADIUS, 1.35, true), true);
    assert.ok(jumpPos.z >= expectedStopZ - 0.005);

    // NPC pedestrians (isPlayer = false) stay unaffected by playerOnly glass wings so crowd routine never snags
    assert.equal(world.resolveAgent2D({ x: lane.laneX, z: 52.98 }, 0.36, 0, false), false);
  }

  // 2. MID-SWING (openAngle = 0.55 rad): Partially open glass leaves still block the lane center accurately
  for (const lane of lanes) {
    const lMid = computeSpeedGateWingOBB(lane.leftCabX, 1, 0.55);
    const rMid = computeSpeedGateWingOBB(lane.rightCabX, -1, 0.55);
    world.updateDynamicOrientedBox(lane.leftIdx, lMid.cx, lMid.cz, lMid.yaw, true);
    world.updateDynamicOrientedBox(lane.rightIdx, rMid.cx, rMid.cz, rMid.yaw, true);
    assert.equal(
      world.resolveAgent2D({ x: lane.laneX, z: 52.82 }, PLAYER_RADIUS, 0, true),
      true,
      `Half-open wings in lane x=${lane.laneX} should still physically block center passage`
    );
  }

  // 3. FULLY OPEN (openAngle = 1.55 rad): Walk player glides smoothly through all 4 lanes with zero hits/snagging
  for (const lane of lanes) {
    const lOpen = computeSpeedGateWingOBB(lane.leftCabX, 1, openAngleRad);
    const rOpen = computeSpeedGateWingOBB(lane.rightCabX, -1, openAngleRad);
    world.updateDynamicOrientedBox(lane.leftIdx, lOpen.cx, lOpen.cz, lOpen.yaw, true);
    world.updateDynamicOrientedBox(lane.rightIdx, rOpen.cx, rOpen.cz, rOpen.yaw, true);

    for (const latOffset of [-0.1, 0, 0.1]) {
      for (let z = 54.4; z >= 51.2; z -= 0.05) {
        const probe = { x: lane.laneX + latOffset, z };
        const hit = world.resolveAgent2D(probe, PLAYER_RADIUS, 0, true);
        assert.equal(
          hit,
          false,
          `Open lane x=${lane.laneX} (offset=${latOffset}) snagged player at z=${z.toFixed(2)}`
        );
      }
    }
  }
});

test('all 4 walk-through metal detector arches allow Walk Mode players straight through while mullions and X-ray tunnels stay solid', () => {
  const world = new ParkCollisionWorld();
  const md = METAL_DETECTOR_SPEC;

  // Register exact metal detector arches, seam mullions, and flanking X-ray tunnels
  for (const dx of md.laneCentersX) {
    for (const side of [-md.panelOffsetX, md.panelOffsetX]) {
      world.addBox(dx + side, 1.18, md.z, md.panelWidth, md.panelHeight, md.panelDepth, true);
    }
  }
  for (const mx of md.mullionXs) {
    world.addBox(mx, 1.22, md.z, md.mullionColliderWidth, 2.4, md.mullionDepth, true);
  }
  for (const s of [-1, 1]) {
    world.addBox(s * md.xrayColliderCenterX, 1.15, 65.25, md.xrayColliderWidth, 2.3, md.xrayColliderDepth, true);
  }

  // 1. Walk Mode player (PLAYER_RADIUS = 0.30) passes smoothly through every standard 0.84m metal detector arch
  for (const laneX of md.laneCentersX) {
    for (const latOffset of [-0.1, 0, 0.1]) {
      for (let z = 67.0; z >= 63.4; z -= 0.05) {
        const probe = { x: laneX + latOffset, z };
        assert.equal(
          world.resolveAgent2D(probe, PLAYER_RADIUS, 0, true),
          false,
          `Metal detector lane x=${laneX} (offset=${latOffset}) blocked walk player at z=${z.toFixed(2)}`
        );
      }
    }
  }

  // 2. Seam mullions, narrow gaps between arches, and flanking X-ray baggage scanner tunnels remain solid
  for (const mx of md.mullionXs) {
    assert.equal(world.resolveAgent2D({ x: mx, z: md.z }, PLAYER_RADIUS, 0, true), true);
    assert.equal(world.resolveAgent2D({ x: mx - 0.28, z: md.z }, PLAYER_RADIUS, 0, true), true);
    assert.equal(world.resolveAgent2D({ x: mx + 0.28, z: md.z }, PLAYER_RADIUS, 0, true), true);
  }
  for (const s of [-1, 1]) {
    assert.equal(world.resolveAgent2D({ x: s * 4.55, z: md.z }, PLAYER_RADIUS, 0, true), true);
  }
});




