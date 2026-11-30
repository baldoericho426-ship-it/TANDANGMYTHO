import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createNeutralPlayerPose,
  createNeutralRiderPose,
  dampPlayerPose,
  dampRiderPose,
  evaluatePlayerLocomotionPose,
  evaluateRiderBlendedPose,
  evaluateStaffDutyPulse,
  stepDistanceSyncedGait,
} from './HumanAnimationKinematics';

test('stepDistanceSyncedGait prevents foot sliding when stationary and ignores teleports', () => {
  const res = { gaitDist: 0, moveBlend: 0, actualSpeed: 0 };

  // Walking steadily advances gaitDist strictly by real displacement
  stepDistanceSyncedGait(res, 1.0, 0.0, 0.03, 0.04, 0.033, 1.75);
  assert.ok(Math.abs(res.gaitDist - 1.05) < 1e-6, 'gaitDist should match hypot(0.03, 0.04)');
  assert.ok(res.moveBlend > 0.2, 'moveBlend should ramp up while moving');

  // Standing completely still does NOT advance gaitDist and decays moveBlend smoothly
  const savedPhase = res.gaitDist;
  const prevBlend = res.moveBlend;
  stepDistanceSyncedGait(res, savedPhase, prevBlend, 0, 0, 0.05, 1.75);
  assert.equal(res.gaitDist, savedPhase, 'stationary walker must never advance gaitDist');
  assert.ok(res.moveBlend < prevBlend, 'moveBlend must decay smoothly when stopping');
  assert.ok(res.moveBlend > 0, 'moveBlend must not snap instantaneously to 0 in one frame');

  // Loop-back teleport jump (> 2.4m in 1 frame) must NOT advance gaitDist
  stepDistanceSyncedGait(res, savedPhase, 0.8, 25.0, 0, 0.016, 1.75);
  assert.equal(res.gaitDist, savedPhase, 'teleport wrap must not spin legs');
});

test('evaluatePlayerLocomotionPose differentiates idle, walk, sprint, multi-phase jump, and landing crouch', () => {
  const idle = createNeutralPlayerPose();
  evaluatePlayerLocomotionPose(idle, {
    elapsed: 1.2,
    gaitDist: 0,
    speed: 0,
    walkSpeed: 5.8,
    sprintSpeed: 10.6,
    vy: 0,
    grounded: true,
    isSprinting: false,
    landingCrouch: 0,
    turnRate: 0,
    cameraPitch: 0,
    headLookYaw: 0.25,
  });

  const walk = createNeutralPlayerPose();
  evaluatePlayerLocomotionPose(walk, {
    elapsed: 1.2,
    gaitDist: 0.5,
    speed: 5.8,
    walkSpeed: 5.8,
    sprintSpeed: 10.6,
    vy: 0,
    grounded: true,
    isSprinting: false,
    landingCrouch: 0,
    turnRate: 0,
    cameraPitch: 0,
    headLookYaw: 0,
  });

  const sprint = createNeutralPlayerPose();
  evaluatePlayerLocomotionPose(sprint, {
    elapsed: 1.2,
    gaitDist: 0.5,
    speed: 10.6,
    walkSpeed: 5.8,
    sprintSpeed: 10.6,
    vy: 0,
    grounded: true,
    isSprinting: true,
    landingCrouch: 0,
    turnRate: 1.2,
    cameraPitch: 0,
    headLookYaw: 0,
  });

  assert.ok(sprint.spinePitch > walk.spinePitch, 'sprinting leans torso further forward than walking');
  assert.ok(Math.abs(sprint.spineRoll) > 0.02, 'turning while sprinting produces subtle corner banking');
  assert.ok(Math.abs(walk.spineYaw) > 0.03, 'walking counter-rotates upper torso opposite hips');
  assert.ok(Math.abs(idle.headYaw) > 0.05, 'idle explorer glances gently toward camera direction');

  // Multi-phase jump: ascent vs fall vs landing crouch
  const ascent = createNeutralPlayerPose();
  evaluatePlayerLocomotionPose(ascent, {
    elapsed: 2.0,
    gaitDist: 0.5,
    speed: 4.0,
    walkSpeed: 5.8,
    sprintSpeed: 10.6,
    vy: 6.5,
    grounded: false,
    isSprinting: false,
    landingCrouch: 0,
    turnRate: 0,
    cameraPitch: 0,
    headLookYaw: 0,
  });

  const falling = createNeutralPlayerPose();
  evaluatePlayerLocomotionPose(falling, {
    elapsed: 2.4,
    gaitDist: 0.5,
    speed: 4.0,
    walkSpeed: 5.8,
    sprintSpeed: 10.6,
    vy: -6.5,
    grounded: false,
    isSprinting: false,
    landingCrouch: 0,
    turnRate: 0,
    cameraPitch: 0,
    headLookYaw: 0,
  });

  const landed = createNeutralPlayerPose();
  evaluatePlayerLocomotionPose(landed, {
    elapsed: 2.5,
    gaitDist: 0.5,
    speed: 0,
    walkSpeed: 5.8,
    sprintSpeed: 10.6,
    vy: 0,
    grounded: true,
    isSprinting: false,
    landingCrouch: 0.9,
    turnRate: 0,
    cameraPitch: 0,
    headLookYaw: 0,
  });

  assert.ok(ascent.leftKneeX > falling.leftKneeX + 0.3, 'ascent tucks leading knee deeper than falling reach');
  assert.ok(landed.pelvisY < -0.06, 'landing crouch lowers pelvis to absorb impact');
  assert.ok(landed.leftKneeX > 0.4 && landed.rightKneeX > 0.4, 'landing crouch bends both knees');

  // Damping prevents single-frame pops on sudden state change
  const cur = createNeutralPlayerPose();
  dampPlayerPose(cur, ascent, 0.016, false);
  assert.ok(Math.abs(cur.leftKneeX - ascent.leftKneeX) > 0.3, 'damped transition moves smoothly instead of snapping');
});

test('evaluateRiderBlendedPose is continuous across old 0.2 thrill/brace thresholds', () => {
  const below = createNeutralRiderPose();
  const above = createNeutralRiderPose();

  evaluateRiderBlendedPose(below, 4.0, 1.1, 0.19, 0.0, 0.0, 0.0);
  evaluateRiderBlendedPose(above, 4.0, 1.1, 0.21, 0.0, 0.0, 0.0);

  const armDiff = Math.abs(above.lArmX - below.lArmX);
  assert.ok(armDiff < 0.08, `rider arm angle must blend smoothly across 0.2 threshold (got delta=${armDiff.toFixed(4)})`);

  // Damping guarantees smooth transition even under an abrupt 0 -> 1 thrill spike
  const cur = createNeutralRiderPose();
  const fullThrill = createNeutralRiderPose();
  evaluateRiderBlendedPose(fullThrill, 4.0, 1.1, 1.0, 0.0, 0.0, 0.12);
  dampRiderPose(cur, fullThrill, 0.016);
  assert.ok(Math.abs(cur.lArmX - (-0.82)) < 0.35, 'single-frame damped rider step must not snap');
});

test('evaluateStaffDutyPulse produces smooth active windows and calm rest pauses', () => {
  const samples: number[] = [];
  for (let i = 0; i <= 100; i++) {
    samples.push(evaluateStaffDutyPulse((i / 100) * 6.5, 0, 6.5, 0.5));
  }
  const hasActive = samples.some((v) => v > 0.95);
  const hasRest = samples.some((v) => v < 0.01);
  assert.ok(hasActive, 'staff duty pulse must reach full active gesture');
  assert.ok(hasRest, 'staff duty pulse must include natural calm rest pauses');

  for (let i = 1; i < samples.length; i++) {
    assert.ok(
      Math.abs(samples[i] - samples[i - 1]) < 0.25,
      'staff duty envelope must transition smoothly without sharp steps'
    );
  }
});
