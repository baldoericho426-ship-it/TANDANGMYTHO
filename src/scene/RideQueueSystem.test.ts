import test from 'node:test';
import assert from 'node:assert/strict';
import { RideId } from '../data/parkData';
import { ParkCollisionWorld } from './CollisionSystem';
import { findNearbyInteractable, PLAYER_RADIUS } from './PlayerController';
import {
  RIDE_QUEUE_LIST,
  RIDE_QUEUE_SPECS,
  RideCycleInfo,
  RideQueueStateMachine,
} from './RideQueueSystem';

const ALL_RIDE_IDS: RideId[] = ['carousel', 'bakunawa', 'sarimanok', 'gintongsusi', 'diwata'];

test('all 5 rides define 4 well-spaced queue slots and clear entry/exit points', () => {
  assert.equal(RIDE_QUEUE_LIST.length, 5);
  const world = new ParkCollisionWorld();

  for (const rideId of ALL_RIDE_IDS) {
    const spec = RIDE_QUEUE_SPECS[rideId];
    assert.ok(spec, `Missing RideQueueSpec for ${rideId}`);
    assert.equal(spec.slots.length, 4, `${rideId} should have 4 queue slots`);

    for (let i = 0; i < spec.slots.length - 1; i++) {
      const [ax, az] = spec.slots[i];
      const [bx, bz] = spec.slots[i + 1];
      const spacing = Math.hypot(ax - bx, az - bz);
      assert.ok(
        spacing >= 0.9 && spacing <= 1.6,
        `${rideId} slot ${i}->${i + 1} spacing ${spacing.toFixed(2)}m out of realistic range`
      );
    }

    // Queue tail should trigger the Walk Mode "Line Up" prompt for the exact matching ride
    const tail = spec.slots[spec.slots.length - 1];
    const nearby = findNearbyInteractable(tail[0], tail[1]);
    assert.ok(nearby && nearby.kind === 'ride' && nearby.rideId === rideId, `Expected ${rideId} prompt at queue tail`);

    // Exit platform should be unobstructed by static park walls/columns
    const probe = { x: spec.exitPoint[0], z: spec.exitPoint[1] };
    world.resolveAgent2D(probe, PLAYER_RADIUS, 0, true);
    const pushDist = Math.hypot(probe.x - spec.exitPoint[0], probe.z - spec.exitPoint[1]);
    assert.ok(
      pushDist < 0.35,
      `${rideId} exit platform (${spec.exitPoint[0]}, ${spec.exitPoint[1]}) overlaps collider (pushed ${pushDist.toFixed(2)}m)`
    );
  }
});

test('RideQueueStateMachine waits for ride stop at Slot 0, animates 3 boarding stages, rides, and auto-disembarks on station stop', () => {
  const sm = new RideQueueStateMachine();
  const entry = sm.joinQueue('bakunawa');
  assert.equal(sm.getActivity(), 'queued');
  assert.equal(sm.getActiveRide(), 'bakunawa');
  assert.equal(sm.getPlayerSlot(), 3);
  assert.deepEqual([entry.x, entry.z], [...RIDE_QUEUE_SPECS.bakunawa.slots[3]]);

  const operatingCycle: RideCycleInfo = {
    isBoardingNow: false,
    isStoppedAtStation: false,
    phaseLabel: 'FREE COAST',
    speedKmh: 76,
    altitudeM: 14.2,
    gForce: 2.3,
  };
  const stoppedCycle: RideCycleInfo = {
    isBoardingNow: true,
    isStoppedAtStation: true,
    phaseLabel: 'STOPPED · BOARDING',
    speedKmh: 0,
    altitudeM: 2.4,
    gForce: 1.0,
  };

  let waveCount = 0;
  const boardingStages = new Set<string>();
  let sawRiding = false;
  let rideTicks = 0;
  let maxProgress = 0;
  let completedExit: { x: number; z: number } | null = null;

  // Simulate full queue -> stopped boarding -> moving ride -> return & stop -> exit
  for (let i = 0; i < 1200; i++) {
    let cycle = operatingCycle;
    if (sm.getActivity() === 'queued' && sm.getPlayerSlot() === 0) {
      // Wait 12 ticks (0.6s) while ride is still moving before it stops at the station
      cycle = i % 200 < 12 ? operatingCycle : stoppedCycle;
    } else if (sm.getActivity() === 'boarding') {
      cycle = stoppedCycle;
    } else if (sm.getActivity() === 'riding') {
      rideTicks++;
      // Ride runs for 18s (360 ticks) then pulls into station and stops!
      cycle = rideTicks >= 360 ? stoppedCycle : operatingCycle;
    }

    const res = sm.step(0.05, cycle);
    if (res.advancedWaveRide) waveCount++;
    if (res.activity === 'boarding' && res.hud?.boardingStageLabel) {
      boardingStages.add(res.hud.boardingStageLabel);
    }
    if (res.justBoarded) sawRiding = true;
    if (res.hud && res.hud.activity === 'riding') {
      maxProgress = Math.max(maxProgress, res.hud.tripProgress);
    }
    if (res.justCompletedRide) {
      completedExit = { x: res.targetX, z: res.targetZ };
      break;
    }
  }

  assert.equal(waveCount, 4, 'Should advance 3 slots (3->2->1->0) plus 1 boarding wave');
  assert.ok(boardingStages.has('Walking to Ride'), 'Should animate Walking to Ride stage');
  assert.ok(boardingStages.has('Climbing Into Seat'), 'Should animate Climbing Into Seat stage');
  assert.ok(boardingStages.has('Seated · Buckling In'), 'Should animate Seated · Buckling In stage');
  assert.equal(sawRiding, true, 'Should physically board into the stopped ride');
  assert.ok(maxProgress >= 0.7, 'Should progress through the ride circuit before disembarking');
  assert.ok(completedExit, 'Should automatically disembark once the ride stops back at station');
  assert.deepEqual(
    [completedExit.x, completedExit.z],
    [...RIDE_QUEUE_SPECS.bakunawa.exitPoint],
    'Should step onto the ride exit platform'
  );
  assert.equal(sm.getActivity(), 'walking');
  assert.equal(sm.getActiveRide(), null);
});

test('Slot 0 player never boards while a ride is still moving and boards immediately once stopped', () => {
  const sm = new RideQueueStateMachine();
  sm.joinQueue('sarimanok', 0);

  const movingCycle: RideCycleInfo = {
    isBoardingNow: false,
    isStoppedAtStation: false,
    phaseLabel: 'SKY GLIDE',
    speedKmh: 28,
    altitudeM: 17.4,
    gForce: 1.1,
  };

  // Even after 8 seconds while moving, the player must remain safely queued at Slot 0!
  for (let i = 0; i < 160; i++) {
    const res = sm.step(0.05, movingCycle);
    assert.equal(res.activity, 'queued', 'Must not board a moving ride');
  }

  // Once the ride physically comes to a 0 km/h stop at the station, boarding begins within 0.5s
  const stoppedCycle: RideCycleInfo = {
    isBoardingNow: true,
    isStoppedAtStation: true,
    phaseLabel: 'STOPPED · BOARDING',
    speedKmh: 0,
    altitudeM: 17.4,
    gForce: 1.0,
  };
  let startedBoarding = false;
  for (let i = 0; i < 15; i++) {
    const res = sm.step(0.05, stoppedCycle);
    if (res.activity === 'boarding') {
      startedBoarding = true;
      break;
    }
  }
  assert.equal(startedBoarding, true, 'Should begin boarding animation once ride stops at station');
});

test('leaveOrDisembark safely exits mid-queue behind the tail and mid-ride onto the exit platform', () => {
  const sm = new RideQueueStateMachine();
  sm.joinQueue('sarimanok');
  const queueExit = sm.leaveOrDisembark();
  assert.ok(queueExit);
  assert.equal(sm.getActivity(), 'walking');
  const tail = RIDE_QUEUE_SPECS.sarimanok.slots[3];
  assert.ok(Math.hypot(queueExit.x - tail[0], queueExit.z - tail[1]) > 0.8, 'Leaving line should step cleanly behind the tail mat');

  // Now board and exit mid-ride
  sm.joinQueue('gintongsusi', 0);
  const boardingCycle: RideCycleInfo = {
    isBoardingNow: true,
    isStoppedAtStation: true,
    phaseLabel: 'STOPPED · BOARDING',
    speedKmh: 0,
    altitudeM: 2.0,
    gForce: 1.0,
  };
  for (let i = 0; i < 80 && sm.getActivity() !== 'riding'; i++) {
    sm.step(0.05, boardingCycle);
  }
  assert.equal(sm.getActivity(), 'riding');

  const rideExit = sm.leaveOrDisembark();
  assert.ok(rideExit);
  assert.deepEqual([rideExit.x, rideExit.z], [...RIDE_QUEUE_SPECS.gintongsusi.exitPoint]);
  assert.equal(sm.getActivity(), 'walking');
});
