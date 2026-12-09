import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { RideId } from '../data/parkData';
import {
  buildRideBoardingWaypoints,
  computePolylineLength,
  ELEVATED_PLATFORM_STAGING,
  evaluateHopOffRidePose,
  evaluateHopOnRidePose,
  getRideDeckReferencePoint,
  HopPoseOutput,
  PolylineSample,
  samplePolylineAtDistance,
} from './RideBoardingKinematics';
import { ParkCrowdSystem } from './ParkCrowdSystem';
import { ParkCollisionWorld } from './CollisionSystem';

const ALL_RIDES: RideId[] = ['carousel', 'bakunawa', 'sarimanok', 'gintongsusi', 'diwata'];

function makeHopOut(): HopPoseOutput {
  return {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    hipY: 0.82,
    useSeatedLegs: false,
    leftLegX: 0,
    rightLegX: 0,
    leftLegZ: 0,
    rightLegZ: 0,
    leftKneeX: 0,
    rightKneeX: 0,
    leftArmX: 0,
    rightArmX: 0,
    leftArmZ: 0.08,
    rightArmZ: -0.08,
    leftElbowX: 0,
    rightElbowX: 0,
    torsoPitch: 0,
    torsoRoll: 0,
    headPitch: 0,
    headYaw: 0,
    airborneFactor: 0,
  };
}

test('all 5 rides build NaN-free grounded 3D boarding paths with proper elevation and Carousel pillar clearance', () => {
  const sample: PolylineSample = {
    x: 0,
    y: 0,
    z: 0,
    dirX: 0,
    dirY: 0,
    dirZ: 1,
    yaw: 0,
    isClimbingStairs: false,
  };

  for (const rideId of ALL_RIDES) {
    const deckRef = getRideDeckReferencePoint(rideId);
    const start = { x: deckRef.x + 2.5, y: 0.12, z: deckRef.z + 2.5 };
    const seat = { x: deckRef.x - 1.1, y: deckRef.y + 0.65, z: deckRef.z - 0.6 };

    const path = buildRideBoardingWaypoints(rideId, start, seat, false);
    assert.ok(path.length >= 2, `${rideId} must produce at least 2 waypoints`);
    const len = computePolylineLength(path);
    assert.ok(Number.isFinite(len) && len > 0.5, `${rideId} path length must be positive and finite`);

    for (let k = 0; k <= 20; k++) {
      samplePolylineAtDistance(path, (k / 20) * len, sample);
      assert.ok(
        Number.isFinite(sample.x) && Number.isFinite(sample.y) && Number.isFinite(sample.z),
        `${rideId} sampled NaN coordinate at step ${k}`
      );
    }

    // Elevated stations must climb to their real deck height (> 3.2m);
    // Sarimanok uses a low ground-accessible railway switch boarding siding (y ~ 1.05m)
    if (rideId === 'bakunawa' || rideId === 'gintongsusi') {
      const topY = path[path.length - 1].y;
      assert.ok(topY >= 3.2, `${rideId} ground boarding path must climb to elevated station (>= 3.2m), got ${topY}`);
      const staging = ELEVATED_PLATFORM_STAGING[rideId];
      assert.ok(staging && staging.length >= 2, `${rideId} must define elevated platform staging slots`);
    } else if (rideId === 'sarimanok') {
      const topY = path[path.length - 1].y;
      assert.ok(
        topY >= 0.9 && topY <= 1.6,
        `sarimanok ground boarding path must climb to low boarding siding (0.9..1.6m), got ${topY}`
      );
      const staging = ELEVATED_PLATFORM_STAGING[rideId];
      assert.ok(staging && staging.length >= 2, `sarimanok must define siding platform staging slots`);
    }
  }

  // Grand Carousel perimeter walk must NEVER cut through the solid center column at (41, 18) even for far-side seats!
  const carouselStart = { x: 33.15, y: 0.12, z: 13.36 };
  const farSeat = { x: 46.8, y: 1.9, z: 21.8 }; // opposite side of (41, 18)
  const carouselPath = buildRideBoardingWaypoints('carousel', carouselStart, farSeat, false);
  const cLen = computePolylineLength(carouselPath);
  for (let k = 0; k <= 30; k++) {
    samplePolylineAtDistance(carouselPath, (k / 30) * cLen, sample);
    const distFromCenter = Math.hypot(sample.x - 41, sample.z - 18);
    assert.ok(
      distFromCenter >= 4.4,
      `Carousel boarding path clipped central column: r=${distFromCenter.toFixed(2)}m at step ${k}`
    );
  }
});

test('evaluateHopOnRidePose produces continuous crouch anticipation, parabolic apex, and exact seat landing', () => {
  const deck = { x: 10, y: 4.25, z: 20 };
  const seat = { x: 11.15, y: 4.78, z: 20.1 };
  const out = makeHopOut();

  // Start of crouch on deck
  evaluateHopOnRidePose(0, deck, seat, 1.2, false, out);
  assert.ok(Math.abs(out.x - deck.x) < 1e-4 && Math.abs(out.z - deck.z) < 1e-4);
  assert.ok(out.hipY >= 0.8, 'Should start standing upright on deck');
  assert.equal(out.useSeatedLegs, false);

  // Peak crouch anticipation around u = 0.11
  evaluateHopOnRidePose(0.11, deck, seat, 1.2, false, out);
  assert.ok(out.hipY < 0.75, `Crouch anticipation should lower hips, got hipY=${out.hipY}`);
  assert.ok(out.torsoPitch > 0.15, 'Crouch should pitch torso forward');

  // Parabolic airborne hop apex around u = 0.47
  evaluateHopOnRidePose(0.47, deck, seat, 1.2, true, out);
  const linearFeetY = (deck.y + (seat.y - 0.45)) * 0.5;
  assert.ok(out.airborneFactor > 0.9, `Mid-hop airborneFactor should peak near 1, got ${out.airborneFactor}`);
  assert.ok(out.y > linearFeetY + 0.45, 'Airborne straddle hop Y must rise > 0.45m above linear chord');

  // Final touchdown settled inside the exact seat (pelvis at out.y + out.hipY == seat.y)
  evaluateHopOnRidePose(1.0, deck, seat, 1.2, false, out);
  assert.ok(
    Math.hypot(out.x - seat.x, out.y + out.hipY - seat.y, out.z - seat.z) < 1e-3,
    'Pelvis must land flush at exact seatPos'
  );
  assert.equal(out.useSeatedLegs, true, 'Must finish in seated leg configuration');
});

test('evaluateHopOffRidePose transitions smoothly from seated in vehicle to standing on exit deck with hop arc', () => {
  const seat = { x: -53.2, y: 4.95, z: 2.0 };
  const deck = { x: -54.45, y: 4.3, z: 2.0 };
  const out = makeHopOut();

  evaluateHopOffRidePose(0, seat, deck, 0.0, false, out);
  assert.ok(
    Math.hypot(out.x - seat.x, out.y + out.hipY - seat.y, out.z - seat.z) < 1e-3,
    'Must start with pelvis seated flush at seatPos'
  );
  assert.equal(out.useSeatedLegs, true);

  evaluateHopOffRidePose(0.4, seat, deck, 0.0, false, out);
  assert.ok(out.airborneFactor > 0.8, `Hop-off must lift clearly over sidewall, got airborneFactor=${out.airborneFactor}`);

  evaluateHopOffRidePose(1.0, seat, deck, 0.0, false, out);
  assert.ok(Math.hypot(out.x - deck.x, out.y - deck.y, out.z - deck.z) < 1e-3);
  assert.equal(out.useSeatedLegs, false);
  assert.ok(out.hipY >= 0.8, 'Must recover to standing hip height on deck');
});

test('ParkCrowdSystem NPCs transition through real walk -> hop-in and hop-out states when rides stop', () => {
  const scene = new THREE.Scene();
  const world = new ParkCollisionWorld();
  const glowGold = new THREE.SpriteMaterial({ color: 0xffd275 });
  const glowWhite = new THREE.SpriteMaterial({ color: 0xffffff });
  const crowd = new ParkCrowdSystem(scene, glowGold, glowWhite);

  const seenStates = new Set<string>();
  const dt = 1 / 30;
  // Simulate rides running then stopping at station for 4.5s
  for (let f = 0; f < 160; f++) {
    const t = f * dt;
    const stopped = f >= 10 && f <= 145;
    crowd.update(
      dt,
      t,
      {
        carousel: stopped,
        bakunawa: stopped,
        sarimanok: stopped,
        gintongsusi: stopped,
        diwata: stopped,
      },
      world
    );
    for (const a of crowd.getAgentDiagnostics()) {
      if (a.role === 'queuer') {
        seenStates.add(a.state);
      }
      assert.ok(Number.isFinite(a.x) && Number.isFinite(a.z), 'Agent coordinates must stay finite');
    }
  }

  assert.ok(seenStates.has('queueBoard'), 'NPCs must enter queueBoard walking toward ride');
  assert.ok(seenStates.has('queueHopIn'), 'NPCs must perform queueHopIn hop-on animation');
  assert.ok(seenStates.has('queueHopOut'), 'NPCs must perform queueHopOut hop-off animation');
  assert.ok(seenStates.has('queueClimbStairs'), 'Ground NPCs must climb real station stairs on elevated rides');
  assert.ok(seenStates.has('queueExitWalk'), 'Disembarking NPCs must walk back out cleanly');
});
