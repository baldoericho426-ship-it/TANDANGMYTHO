import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampCameraPitch,
  computeCameraRelativeWishDir,
  createInitialPlayerState,
  findNearbyInteractable,
  headingToCompass,
  resolveParkZoneLabel,
  stepPlayerPhysics,
} from './PlayerController';

test('camera-relative movement walks North (-Z) at yaw=0 and East (+X) when strafing right', () => {
  const north = computeCameraRelativeWishDir(0, 1, 0);
  assert.ok(Math.abs(north.wx) < 1e-6);
  assert.ok(Math.abs(north.wz + 1) < 1e-6);

  const east = computeCameraRelativeWishDir(0, 0, 1);
  assert.ok(Math.abs(east.wx - 1) < 1e-6);
  assert.ok(Math.abs(east.wz) < 1e-6);

  // Diagonal input is normalized so diagonal movement is not faster
  const diag = computeCameraRelativeWishDir(0, 1, 1);
  assert.ok(Math.abs(Math.hypot(diag.wx, diag.wz) - 1) < 1e-6);
});

test('sprinting increases speed, drains stamina, and recovers after stopping', () => {
  const walkState = createInitialPlayerState(0, 69, 0);
  const sprintState = createInitialPlayerState(0, 69, 0);

  for (let i = 0; i < 30; i++) {
    stepPlayerPhysics(
      walkState,
      { forward: 1, strafe: 0, turnKey: 0, sprint: false, jumpHeld: false, jumpJustPressed: false },
      0.033,
      0
    );
    stepPlayerPhysics(
      sprintState,
      { forward: 1, strafe: 0, turnKey: 0, sprint: true, jumpHeld: false, jumpJustPressed: false },
      0.033,
      0
    );
  }

  assert.ok(sprintState.z < walkState.z - 2.0, 'Sprinting should cover noticeably more distance');
  assert.ok(sprintState.stamina < 90, 'Sprinting should drain stamina');

  const drained = sprintState.stamina;
  // Rest for 1.5 seconds -> stamina should regenerate
  for (let i = 0; i < 45; i++) {
    stepPlayerPhysics(
      sprintState,
      { forward: 0, strafe: 0, turnKey: 0, sprint: false, jumpHeld: false, jumpJustPressed: false },
      0.033,
      0
    );
  }
  assert.ok(sprintState.stamina > drained + 10, 'Stamina should regenerate after resting');
});

test('jump physics launch player, support coyote time, and land cleanly back on ground', () => {
  const s = createInitialPlayerState(0, 69, 0);
  const ev = stepPlayerPhysics(
    s,
    { forward: 0, strafe: 0, turnKey: 0, sprint: false, jumpHeld: true, jumpJustPressed: true },
    0.016,
    0
  );
  assert.equal(ev.jumped, true);
  assert.equal(s.grounded, false);
  assert.ok(s.vy > 5);

  let landed = false;
  for (let i = 0; i < 80; i++) {
    const step = stepPlayerPhysics(
      s,
      { forward: 0, strafe: 0, turnKey: 0, sprint: false, jumpHeld: true, jumpJustPressed: false },
      0.016,
      0
    );
    if (step.landed) landed = true;
  }
  assert.equal(landed, true);
  assert.equal(s.grounded, true);
  assert.equal(s.y, 0);
});

test('pitch clamp, compass headings, park zone labels, and nearby interactables behave accurately', () => {
  assert.ok(clampCameraPitch(5, 'third') <= 0.65);
  assert.ok(clampCameraPitch(-5, 'first') >= -1.2);

  assert.equal(headingToCompass(0).label, 'N');
  assert.equal(headingToCompass(-Math.PI / 2).label, 'E');
  assert.equal(headingToCompass(Math.PI).label, 'S');
  assert.equal(headingToCompass(Math.PI / 2).label, 'W');

  assert.equal(resolveParkZoneLabel(0, 67), 'MAIN SECURITY CHECKPOINT');
  assert.equal(resolveParkZoneLabel(0, 44), 'WELCOME TO TANDANG MYTHOS ARCH');
  assert.equal(resolveParkZoneLabel(-32, 68), 'WEST PARKING LOT A');
  assert.equal(resolveParkZoneLabel(38, 68), 'EAST PARKING LOT B & BUS BAY');

  const nearTicket = findNearbyInteractable(0.5, 56.0);
  assert.ok(nearTicket && nearTicket.kind === 'ticket');

  const nearScanGate = findNearbyInteractable(0.85, 53.6);
  assert.ok(nearScanGate && nearScanGate.kind === 'scangate' && nearScanGate.laneIndex === 2);
  assert.equal(
    findNearbyInteractable(0.85, 53.6, 10.5, (laneIdx) => laneIdx === 2),
    null
  );

  assert.equal(findNearbyInteractable(80, 80), null);
});
