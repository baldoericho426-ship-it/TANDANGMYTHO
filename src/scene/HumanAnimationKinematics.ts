/**
 * Shared Pure-Math Human Animation Kinematics & Pose-Damping Kernel
 *
 * Zero per-frame heap allocations (mutates pre-allocated structs in place).
 * Drives natural, realistic everyday human motion across:
 *   - Walkable Player Explorer (walk, sprint, multi-phase jump/land, breathing idle)
 *   - Instanced Park Crowd Guests (displacement-synced gait, smooth state blending, seated poses)
 *   - Uniformed Security Guards & Takilya Cashiers (articulated elbows, breathing, duty pauses)
 *   - Seated Ride Passengers (continuous thrill/brace/wave/G-force pose blending)
 */

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

/** Frame-rate independent exponential damping (safe for dt = 0 or lag spikes). */
export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  if (dt <= 0) return current;
  const clampedDt = dt > 0.1 ? 0.1 : dt;
  return current + (target - current) * (1 - Math.exp(-lambda * clampedDt));
}

/** Shortest signed angle difference wrapped into [-PI, +PI]. */
export function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/* ============================================================================
 *  1. DISPLACEMENT-SYNCED GAIT TRACKER (ZERO FOOT-SLIDING / SKATING)
 * ========================================================================== */

export interface GaitStepResult {
  gaitDist: number;
  moveBlend: number;
  actualSpeed: number;
}

/**
 * Advances walking gait phase strictly from real world-space ground displacement.
 * Teleports (e.g., routine loop-back wraps > maxTeleportDist) are ignored so legs
 * never spin wildly on wrap-around, and stopped/blocked walkers smoothly decay
 * moveBlend to 0 without popping.
 */
export function stepDistanceSyncedGait(
  out: GaitStepResult,
  prevGaitDist: number,
  prevMoveBlend: number,
  dx: number,
  dz: number,
  dt: number,
  nominalWalkSpeed = 1.75,
  maxTeleportDist = 2.4
): GaitStepResult {
  const safeDt = dt > 0.0005 ? Math.min(dt, 0.1) : 0.016;
  const dist = Math.hypot(dx, dz);

  if (dist > maxTeleportDist) {
    // Teleport / loop wrap: keep phase steady and gently settle blend
    out.gaitDist = prevGaitDist;
    out.actualSpeed = 0;
    out.moveBlend = dampValue(prevMoveBlend, 0, 10, safeDt);
    return out;
  }

  const speed = dist / safeDt;
  // Deadzone suppresses micro-jitter from pairwise crowd separation pushes
  const effectiveDist = dist > 0.0018 ? dist : 0;
  out.gaitDist = prevGaitDist + effectiveDist;
  out.actualSpeed = effectiveDist > 0 ? speed : 0;

  const targetBlend = effectiveDist > 0 ? clamp01(speed / Math.max(0.25, nominalWalkSpeed)) : 0;
  // Faster engage when starting to step, smooth settle when stopping
  const blendRate = targetBlend > prevMoveBlend ? 12.0 : 9.5;
  out.moveBlend = dampValue(prevMoveBlend, targetBlend, blendRate, safeDt);
  return out;
}

/* ============================================================================
 *  2. WALKABLE PLAYER EXPLORER BIOMECHANICS (WALK, SPRINT, JUMP, IDLE)
 * ========================================================================== */

export interface PlayerPoseChannels {
  pelvisY: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  headPitch: number;
  headYaw: number;
  leftHipX: number;
  rightHipX: number;
  leftKneeX: number;
  rightKneeX: number;
  leftShoulderX: number;
  rightShoulderX: number;
  leftShoulderZ: number;
  rightShoulderZ: number;
  leftElbowX: number;
  rightElbowX: number;
}

export function createNeutralPlayerPose(): PlayerPoseChannels {
  return {
    pelvisY: 0,
    spinePitch: 0,
    spineYaw: 0,
    spineRoll: 0,
    headPitch: 0,
    headYaw: 0,
    leftHipX: 0,
    rightHipX: 0,
    leftKneeX: 0.05,
    rightKneeX: 0.05,
    leftShoulderX: -0.04,
    rightShoulderX: -0.04,
    leftShoulderZ: -0.055,
    rightShoulderZ: 0.055,
    leftElbowX: -0.18,
    rightElbowX: -0.18,
  };
}

export interface PlayerLocomotionInput {
  elapsed: number;
  gaitDist: number;
  speed: number;
  walkSpeed: number;
  sprintSpeed: number;
  vy: number;
  grounded: boolean;
  isSprinting: boolean;
  landingCrouch: number; // 0..1 impulse decaying after touchdown
  turnRate: number; // rad/s body yaw turn rate for subtle banking
  cameraPitch: number;
  headLookYaw: number; // relative yaw between camera & body facing
}

/**
 * Evaluates anatomically grounded target joint angles for the 3rd-person player avatar.
 * Coordinate convention inside `model` (rotated 180° around Y so local +Z is forward):
 * - Negative hip/shoulder rotation.x swings limb FORWARD (+Z)
 * - Positive knee rotation.x bends shin BACKWARD (-Z)
 * - Negative elbow rotation.x bends forearm FORWARD (+Z)
 * - Positive spinePitch leans chest FORWARD (+Z)
 */
export function evaluatePlayerLocomotionPose(
  out: PlayerPoseChannels,
  inp: PlayerLocomotionInput
): PlayerPoseChannels {
  const t = inp.elapsed;
  const moveBlend = clamp01((inp.speed - 0.12) / Math.max(0.5, inp.walkSpeed * 0.72));
  const sprintBlend = inp.isSprinting
    ? clamp01((inp.speed - inp.walkSpeed * 0.8) / Math.max(0.5, inp.sprintSpeed - inp.walkSpeed * 0.8))
    : 0;

  // --- A. Everyday Breathing & Relaxed Idle Stance ---
  const breath = Math.sin(t * 2.15);
  const weightShift = Math.sin(t * 0.85);
  const idlePelvisY = breath * 0.007;
  const idleSpinePitch = 0.015 + breath * 0.014;
  const idleSpineYaw = weightShift * 0.028;
  const idleSpineRoll = weightShift * 0.018;
  const idleLeftHipX = 0.025 + weightShift * 0.02;
  const idleRightHipX = -0.025 - weightShift * 0.02;
  const idleLeftKneeX = 0.06 + Math.max(0, weightShift) * 0.04;
  const idleRightKneeX = 0.06 + Math.max(0, -weightShift) * 0.04;
  const idleLeftShoulderX = -0.04 + breath * 0.022;
  const idleRightShoulderX = -0.04 - breath * 0.022;
  const idleLeftShoulderZ = -0.055 - breath * 0.01;
  const idleRightShoulderZ = 0.055 + breath * 0.01;
  const idleLeftElbowX = -0.18 - breath * 0.02;
  const idleRightElbowX = -0.18 - breath * 0.02;

  // --- B. Grounded Walk / Sprint Gait (Distance-Synced, Natural Heel-Strike & Swing Flex) ---
  // Stride phase (~3.15 rad per meter walked -> crisp natural 1.98m full left-right cycle)
  const phase = inp.gaitDist * (3.18 - sprintBlend * 0.28);
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);

  const hipAmp = 0.44 + sprintBlend * 0.42; // ~25° walk, ~49° sprint
  const walkLeftHipX = -sinP * hipAmp - sprintBlend * 0.08;
  const walkRightHipX = sinP * hipAmp - sprintBlend * 0.08;

  // Asymmetric knee flexion: straight-ish during stance, crisp flexion on swing-through
  const leftSwingBell = Math.max(0, Math.cos(phase - 0.28));
  const rightSwingBell = Math.max(0, Math.cos(phase + Math.PI - 0.28));
  const leftStanceCushion = Math.max(0, -Math.sin(phase - 0.35)) * 0.14;
  const rightStanceCushion = Math.max(0, Math.sin(phase - 0.35)) * 0.14;
  const kneePeak = 0.54 + sprintBlend * 0.62;
  const walkLeftKneeX = 0.05 + Math.pow(leftSwingBell, 1.3) * kneePeak + leftStanceCushion;
  const walkRightKneeX = 0.05 + Math.pow(rightSwingBell, 1.3) * kneePeak + rightStanceCushion;

  // Natural double-frequency vertical COM arc (slight dip on contact, lift at mid-stance)
  const strideArc = Math.abs(sinP) * (0.026 + sprintBlend * 0.034) - 0.012;
  const walkPelvisY = strideArc;

  // Counter-rotating torso & subtle acceleration/sprint lean + corner bank
  const walkSpinePitch = 0.055 + sprintBlend * 0.16 + Math.abs(cosP) * 0.015;
  const walkSpineYaw = -sinP * (0.085 + sprintBlend * 0.095);
  const bankRoll = clamp(inp.turnRate * 0.095, -0.15, 0.15);
  const walkSpineRoll = sinP * 0.025 + bankRoll;

  // Natural counter-swinging arms with athletic elbow drive on forward swing & sprint
  const armAmp = 0.36 + sprintBlend * 0.46;
  const walkLeftShoulderX = sinP * armAmp - sprintBlend * 0.08;
  const walkRightShoulderX = -sinP * armAmp - sprintBlend * 0.08;
  const walkLeftShoulderZ = -0.06 - sprintBlend * 0.04;
  const walkRightShoulderZ = 0.06 + sprintBlend * 0.04;

  const leftArmFwd = Math.max(0, -sinP);
  const rightArmFwd = Math.max(0, sinP);
  const walkLeftElbowX = -0.22 - leftArmFwd * (0.28 + sprintBlend * 0.34) - sprintBlend * 0.56;
  const walkRightElbowX = -0.22 - rightArmFwd * (0.28 + sprintBlend * 0.34) - sprintBlend * 0.56;

  // Blend Idle <-> Locomotion smoothly by moveBlend
  let pelvisY = idlePelvisY + (walkPelvisY - idlePelvisY) * moveBlend;
  let spinePitch = idleSpinePitch + (walkSpinePitch - idleSpinePitch) * moveBlend;
  let spineYaw = idleSpineYaw + (walkSpineYaw - idleSpineYaw) * moveBlend;
  let spineRoll = idleSpineRoll + (walkSpineRoll - idleSpineRoll) * moveBlend;
  let leftHipX = idleLeftHipX + (walkLeftHipX - idleLeftHipX) * moveBlend;
  let rightHipX = idleRightHipX + (walkRightHipX - idleRightHipX) * moveBlend;
  let leftKneeX = idleLeftKneeX + (walkLeftKneeX - idleLeftKneeX) * moveBlend;
  let rightKneeX = idleRightKneeX + (walkRightKneeX - idleRightKneeX) * moveBlend;
  let leftShoulderX = idleLeftShoulderX + (walkLeftShoulderX - idleLeftShoulderX) * moveBlend;
  let rightShoulderX = idleRightShoulderX + (walkRightShoulderX - idleRightShoulderX) * moveBlend;
  let leftShoulderZ = idleLeftShoulderZ + (walkLeftShoulderZ - idleLeftShoulderZ) * moveBlend;
  let rightShoulderZ = idleRightShoulderZ + (walkRightShoulderZ - idleRightShoulderZ) * moveBlend;
  let leftElbowX = idleLeftElbowX + (walkLeftElbowX - idleLeftElbowX) * moveBlend;
  let rightElbowX = idleRightElbowX + (walkRightElbowX - idleRightElbowX) * moveBlend;

  // --- C. Multi-Phase Airborne Pose (Takeoff Tuck -> Apex Poise -> Fall Reach) ---
  if (!inp.grounded) {
    // riseFactor: +1 at strong ascent, 0 at apex, -1 during fast descent
    const riseFactor = clamp(inp.vy / 6.5, -1, 1);
    const ascentW = clamp01(riseFactor);
    const fallW = clamp01(-riseFactor);
    const apexW = 1 - Math.abs(riseFactor);

    // Takeoff: leading knee drives up, trailing leg extends behind
    // Apex: balanced mid-air tuck
    // Fall: legs reach gently downward anticipating touchdown, arms lift slightly for balance
    pelvisY = 0.02 * ascentW;
    spinePitch = 0.1 * ascentW + 0.04 * apexW - 0.04 * fallW;
    spineYaw = 0.06 * ascentW;
    spineRoll = bankRoll * 0.6;

    leftHipX = -0.46 * ascentW - 0.22 * apexW - 0.1 * fallW;
    rightHipX = 0.24 * ascentW - 0.06 * apexW + 0.08 * fallW;
    leftKneeX = 0.82 * ascentW + 0.56 * apexW + 0.26 * fallW;
    rightKneeX = 0.34 * ascentW + 0.44 * apexW + 0.22 * fallW;

    leftShoulderX = -0.45 * ascentW - 0.28 * apexW - 0.68 * fallW;
    rightShoulderX = 0.24 * ascentW - 0.28 * apexW - 0.62 * fallW;
    leftShoulderZ = -0.16 * ascentW - 0.26 * apexW - 0.34 * fallW;
    rightShoulderZ = 0.16 * ascentW + 0.26 * apexW + 0.34 * fallW;
    leftElbowX = -0.78 * ascentW - 0.52 * apexW - 0.36 * fallW;
    rightElbowX = -0.58 * ascentW - 0.52 * apexW - 0.36 * fallW;
  }

  // --- D. Anatomical Landing Impact Absorption (Knee-Bend Crouch, Zero Cartoon Stretch) ---
  const crouch = clamp01(inp.landingCrouch);
  if (crouch > 0.001) {
    pelvisY -= crouch * 0.125;
    spinePitch += crouch * 0.16;
    leftHipX -= crouch * 0.26;
    rightHipX -= crouch * 0.26;
    leftKneeX += crouch * 0.52;
    rightKneeX += crouch * 0.52;
    leftShoulderX -= crouch * 0.22;
    rightShoulderX -= crouch * 0.22;
    leftShoulderZ -= crouch * 0.12;
    rightShoulderZ += crouch * 0.12;
    leftElbowX -= crouch * 0.25;
    rightElbowX -= crouch * 0.25;
  }

  // --- E. Natural Head Look Tracking (Glances gently toward camera look direction) ---
  const idleGlance = (1 - moveBlend) * Math.sin(t * 0.65) * 0.12;
  const clampedLookYaw = clamp(inp.headLookYaw, -0.52, 0.52) * (0.45 + 0.35 * (1 - moveBlend));
  const headYaw = clampedLookYaw + idleGlance - spineYaw * 0.55;
  const headPitch = clamp(-inp.cameraPitch * 0.36, -0.32, 0.32) - spinePitch * 0.45;

  out.pelvisY = pelvisY;
  out.spinePitch = spinePitch;
  out.spineYaw = spineYaw;
  out.spineRoll = spineRoll;
  out.headPitch = headPitch;
  out.headYaw = headYaw;
  out.leftHipX = leftHipX;
  out.rightHipX = rightHipX;
  out.leftKneeX = leftKneeX;
  out.rightKneeX = rightKneeX;
  out.leftShoulderX = leftShoulderX;
  out.rightShoulderX = rightShoulderX;
  out.leftShoulderZ = leftShoulderZ;
  out.rightShoulderZ = rightShoulderZ;
  out.leftElbowX = leftElbowX;
  out.rightElbowX = rightElbowX;
  return out;
}

/** Exponentially damps every channel of a PlayerPoseChannels state toward targets. */
export function dampPlayerPose(
  cur: PlayerPoseChannels,
  target: PlayerPoseChannels,
  dt: number,
  grounded: boolean
): void {
  const limbRate = grounded ? 15.0 : 10.5;
  const spineRate = 12.0;
  const headRate = 9.0;

  cur.pelvisY = dampValue(cur.pelvisY, target.pelvisY, 16.0, dt);
  cur.spinePitch = dampValue(cur.spinePitch, target.spinePitch, spineRate, dt);
  cur.spineYaw = dampValue(cur.spineYaw, target.spineYaw, spineRate, dt);
  cur.spineRoll = dampValue(cur.spineRoll, target.spineRoll, spineRate, dt);
  cur.headPitch = dampValue(cur.headPitch, target.headPitch, headRate, dt);
  cur.headYaw = dampValue(cur.headYaw, target.headYaw, headRate, dt);
  cur.leftHipX = dampValue(cur.leftHipX, target.leftHipX, limbRate, dt);
  cur.rightHipX = dampValue(cur.rightHipX, target.rightHipX, limbRate, dt);
  cur.leftKneeX = dampValue(cur.leftKneeX, target.leftKneeX, limbRate, dt);
  cur.rightKneeX = dampValue(cur.rightKneeX, target.rightKneeX, limbRate, dt);
  cur.leftShoulderX = dampValue(cur.leftShoulderX, target.leftShoulderX, limbRate, dt);
  cur.rightShoulderX = dampValue(cur.rightShoulderX, target.rightShoulderX, limbRate, dt);
  cur.leftShoulderZ = dampValue(cur.leftShoulderZ, target.leftShoulderZ, limbRate, dt);
  cur.rightShoulderZ = dampValue(cur.rightShoulderZ, target.rightShoulderZ, limbRate, dt);
  cur.leftElbowX = dampValue(cur.leftElbowX, target.leftElbowX, limbRate, dt);
  cur.rightElbowX = dampValue(cur.rightElbowX, target.rightElbowX, limbRate, dt);
}

/* ============================================================================
 *  3. CONTINUOUS SEATED RIDE PASSENGER BLENDER (ZERO THRESHOLD SNAPPING)
 * ========================================================================== */

export interface RiderPoseChannels {
  lArmX: number;
  lArmZ: number;
  rArmX: number;
  rArmZ: number;
  torsoX: number;
  torsoZ: number;
  headX: number;
  headY: number;
  lLegX: number;
  rLegX: number;
  mouthY: number;
}

export function createNeutralRiderPose(): RiderPoseChannels {
  return {
    lArmX: -0.82,
    lArmZ: 0.14,
    rArmX: -0.82,
    rArmZ: -0.14,
    torsoX: 0,
    torsoZ: 0,
    headX: 0,
    headY: 0,
    lLegX: 0,
    rLegX: 0,
    mouthY: 0.22,
  };
}

/**
 * Evaluates a continuous, branch-free blended target pose for seated ride passengers.
 * Eliminates the old `if (thrill > 0.2)` / `else if (brace > 0.2)` single-frame pops!
 */
export function evaluateRiderBlendedPose(
  out: RiderPoseChannels,
  t: number,
  ph: number,
  thrill: number,
  brace: number,
  waveWeight: number,
  leanZ: number
): RiderPoseChannels {
  const wThrill = smoothstep(0.05, 0.95, thrill);
  const wBrace = smoothstep(0.05, 0.95, brace) * (1 - wThrill * 0.72);
  const wWave = clamp01(waveWeight) * (1 - wThrill) * (1 - wBrace);
  const sumActive = wThrill + wBrace + wWave;
  const norm = sumActive > 1 ? 1 / sumActive : 1;
  const kThrill = wThrill * norm;
  const kBrace = wBrace * norm;
  const kWave = wWave * norm;
  const kRelax = Math.max(0, 1 - (kThrill + kBrace + kWave));

  // 1. Relaxed cruising pose (everyday natural posture + breathing)
  const breath = Math.sin(t * 2.3 + ph);
  const relLArmX = -0.8 + breath * 0.07;
  const relRArmX = -0.8 - breath * 0.07;
  const relLArmZ = 0.12;
  const relRArmZ = -0.12;
  const relTorsoX = breath * 0.035;
  const relHeadX = -0.02 + Math.sin(t * 1.4 + ph) * 0.04;
  const relHeadY = Math.sin(t * 1.15 + ph) * 0.26;
  const relMouthY = 0.22;

  // 2. Tense brace pose (gripping lap bar / harness during climbs, summit hold, magnetic brakes)
  const microTension = Math.sin(t * 11.0 + ph) * 0.025;
  const brLArmX = -1.04;
  const brRArmX = -1.04;
  const brLArmZ = 0.2;
  const brRArmZ = -0.2;
  const brTorsoX = 0.14 + microTension;
  const brHeadX = 0.16;
  const brHeadY = Math.sin(t * 1.7 + ph) * 0.34;
  const brMouthY = 0.28;

  // 3. Friendly family carousel wave (left holds pole/reins, right waves smoothly with pauses)
  const waveEnv = evaluateStaffDutyPulse(t, ph * 0.7, 5.4, 0.58);
  const wvLArmX = -0.94;
  const wvLArmZ = 0.12;
  const wvRArmX = -0.84 - waveEnv * (1.28 - Math.sin(t * 4.8 + ph) * 0.18);
  const wvRArmZ = -0.14 + waveEnv * (0.42 + Math.sin(t * 4.8 + ph) * 0.26);
  const wvTorsoX = Math.sin(t * 2.1 + ph) * 0.045;
  const wvHeadX = -0.04;
  const wvHeadY = Math.sin(t * 1.2 + ph) * 0.32;
  const wvMouthY = 0.3;

  // 4. High-G thrill / airtime / free-fall (arms thrown up progressively, shouting, subtle leg kick)
  const cheerWave = Math.sin(t * 8.5 + ph) * 0.2;
  const thLArmX = -2.55 + cheerWave;
  const thRArmX = -2.55 - cheerWave;
  const thLArmZ = -0.36;
  const thRArmZ = 0.36;
  const thTorsoX = -0.16 + Math.sin(t * 7.5 + ph) * 0.06;
  const thHeadX = -0.18 + Math.sin(t * 8.0 + ph) * 0.06;
  const thHeadY = Math.sin(t * 3.4 + ph) * 0.18;
  const kick = Math.sin(t * 8.2 + ph) * 0.18;
  const thLLegX = -0.12 + kick;
  const thRLegX = -0.12 - kick;
  const thMouthY = 1.05 + Math.sin(t * 11.0 + ph) * 0.18;

  out.lArmX = kRelax * relLArmX + kBrace * brLArmX + kWave * wvLArmX + kThrill * thLArmX;
  out.rArmX = kRelax * relRArmX + kBrace * brRArmX + kWave * wvRArmX + kThrill * thRArmX;
  out.lArmZ = kRelax * relLArmZ + kBrace * brLArmZ + kWave * wvLArmZ + kThrill * thLArmZ;
  out.rArmZ = kRelax * relRArmZ + kBrace * brRArmZ + kWave * wvRArmZ + kThrill * thRArmZ;
  out.torsoX = kRelax * relTorsoX + kBrace * brTorsoX + kWave * wvTorsoX + kThrill * thTorsoX;
  out.torsoZ = leanZ + kWave * Math.sin(t * 1.6 + ph) * 0.04;
  out.headX = kRelax * relHeadX + kBrace * brHeadX + kWave * wvHeadX + kThrill * thHeadX;
  out.headY = kRelax * relHeadY + kBrace * brHeadY + kWave * wvHeadY + kThrill * thHeadY;
  out.lLegX = kThrill * thLLegX;
  out.rLegX = kThrill * thRLegX;
  out.mouthY = kRelax * relMouthY + kBrace * brMouthY + kWave * wvMouthY + kThrill * thMouthY;
  return out;
}

export function dampRiderPose(cur: RiderPoseChannels, target: RiderPoseChannels, dt: number): void {
  const rate = 8.5;
  cur.lArmX = dampValue(cur.lArmX, target.lArmX, rate, dt);
  cur.lArmZ = dampValue(cur.lArmZ, target.lArmZ, rate, dt);
  cur.rArmX = dampValue(cur.rArmX, target.rArmX, rate, dt);
  cur.rArmZ = dampValue(cur.rArmZ, target.rArmZ, rate, dt);
  cur.torsoX = dampValue(cur.torsoX, target.torsoX, 7.5, dt);
  cur.torsoZ = dampValue(cur.torsoZ, target.torsoZ, 7.5, dt);
  cur.headX = dampValue(cur.headX, target.headX, 9.0, dt);
  cur.headY = dampValue(cur.headY, target.headY, 9.0, dt);
  cur.lLegX = dampValue(cur.lLegX, target.lLegX, 8.0, dt);
  cur.rLegX = dampValue(cur.rLegX, target.rLegX, 8.0, dt);
  cur.mouthY = dampValue(cur.mouthY, target.mouthY, 10.0, dt);
}

/* ============================================================================
 *  4. NATURAL EVERYDAY STAFF RHYTHM-AND-PAUSE ENVELOPE
 * ========================================================================== */

/**
 * Generates a smooth trapezoidal 0..1 envelope with organic ease-in/out and calm
 * observant pauses between actions (eliminating non-stop robotic sine waving).
 */
export function evaluateStaffDutyPulse(
  t: number,
  phase: number,
  cyclePeriod = 6.5,
  activeRatio = 0.54
): number {
  const period = Math.max(0.5, cyclePeriod);
  const u = (((t + phase) % period) + period) % period / period;
  const active = clamp(activeRatio, 0.15, 0.92);
  const ramp = Math.min(0.14, active * 0.35);

  if (u < ramp) {
    return smoothstep(0, ramp, u);
  }
  if (u < active - ramp) {
    return 1;
  }
  if (u < active) {
    return 1 - smoothstep(active - ramp, active, u);
  }
  return 0;
}
