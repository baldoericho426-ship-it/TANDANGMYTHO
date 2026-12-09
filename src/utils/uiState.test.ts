import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSearchEntries,
  classifyResolutionTier,
  computeJoystickVector,
  computeSmart4kMotionRatio,
  computeUltraPixelRatio,
  filterSearchEntries,
  getNavModeIndex,
  KEYBOARD_SHORTCUTS,
  LIGHTING_MOODS,
  NAV_MODES,
  RENDER_QUALITY_PRESETS,
} from './uiState';

test('getNavModeIndex resolves all 4 navigation modes cleanly', () => {
  assert.equal(getNavModeIndex('scroll'), 0);
  assert.equal(getNavModeIndex('explore'), 1);
  assert.equal(getNavModeIndex('walk'), 2);
  assert.equal(getNavModeIndex('pov'), 3);
  assert.equal(NAV_MODES.length, 4);
  assert.equal(LIGHTING_MOODS.length, 3);
  assert.deepEqual(
    RENDER_QUALITY_PRESETS.map((p) => p.id),
    ['eco', 'high', 'ultra']
  );
});

test('computeUltraPixelRatio supersamples 1080p to true 4K and respects GPU/software limits', () => {
  // Standard 1080p desktop monitor -> 2.0x supersampling (3840x2160)
  assert.equal(computeUltraPixelRatio(1920, 1080, 1, 4096, false), 2);
  // 1440p monitor -> 1.5x supersampling (3840x2160)
  assert.equal(computeUltraPixelRatio(2560, 1440, 1, 4096, false), 1.5);
  // Small laptop pane (1280x720) -> 3.0x cap (3840x2160)
  assert.equal(computeUltraPixelRatio(1280, 720, 1, 4096, false), 3);
  // Constrained GPU max renderbuffer (2048px) clamps safely without exceeding GPU limit
  const clamped = computeUltraPixelRatio(1920, 1080, 1, 2048, false);
  assert.ok(clamped * 1920 <= 2048.5);
  assert.ok(clamped >= 1.0);
  // Software WebGL stays clamped at 1.0x for stability
  assert.equal(computeUltraPixelRatio(1920, 1080, 2, 4096, true), 1);
});

test('computeSmart4kMotionRatio yields crisp QHD+ motion scale and respects 1.0x floor', () => {
  assert.equal(computeSmart4kMotionRatio(2.0), 1.44);
  assert.equal(computeSmart4kMotionRatio(1.5), 1.08);
  assert.equal(computeSmart4kMotionRatio(1.0), 1.0);
  assert.equal(computeSmart4kMotionRatio(2.0, 0.56), 1.12);
});

test('classifyResolutionTier labels 4K, 1440p, 1080p, 720p, and SD accurately', () => {
  assert.equal(classifyResolutionTier(3840, 2160), '4K UHD');
  assert.equal(classifyResolutionTier(2560, 1440), '1440p QHD');
  assert.equal(classifyResolutionTier(1920, 1080), '1080p Full HD');
  assert.equal(classifyResolutionTier(1280, 720), '720p HD');
  assert.equal(classifyResolutionTier(960, 540), 'SD');
});

test('computeJoystickVector filters small deadzone tremors to zero', () => {
  const res = computeJoystickVector(3, -4, 48); // dist = 5, rawMag ~ 0.104 < 0.14
  assert.equal(res.x, 0);
  assert.equal(res.y, 0);
  assert.equal(res.magnitude, 0);
  assert.equal(res.sprint, false);
});

test('computeJoystickVector maps upward screen drag to positive forward Y and triggers sprint at outer rim', () => {
  const walk = computeJoystickVector(0, -24, 48); // 50% upward
  assert.ok(walk.y > 0.35 && walk.y < 0.55);
  assert.equal(walk.sprint, false);

  const sprint = computeJoystickVector(0, -60, 48); // clamped to 48px
  assert.equal(sprint.y, 1);
  assert.equal(sprint.x, 0);
  assert.equal(sprint.puckY, -48);
  assert.equal(sprint.sprint, true);
});

test('computeJoystickVector clamps diagonal input to unit circle', () => {
  const diag = computeJoystickVector(100, -100, 48);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-6);
  assert.ok(Math.abs(Math.hypot(diag.puckX, diag.puckY) - 48) < 1e-6);
  assert.equal(diag.sprint, true);
});

test('buildSearchEntries and filterSearchEntries locate rides, facilities, and dining viewpoints', () => {
  const entries = buildSearchEntries();
  assert.ok(entries.length >= 20);

  const bakunawa = filterSearchEntries(entries, 'bakunawa');
  assert.ok(bakunawa.some((e) => e.category === 'Ride' && e.povRide === 'bakunawa'));

  const takilya = filterSearchEntries(entries, 'ticket');
  assert.ok(takilya.some((e) => e.node?.id === 'takilya'));

  const dining = filterSearchEntries(entries, 'feast');
  assert.ok(dining.some((e) => e.category === 'Dining'));

  assert.equal(filterSearchEntries(entries, '   ').length, entries.length);
  assert.ok(KEYBOARD_SHORTCUTS.length >= 4);
});
