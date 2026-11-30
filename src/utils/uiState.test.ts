import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSearchEntries,
  computeJoystickVector,
  filterSearchEntries,
  getNavModeIndex,
  KEYBOARD_SHORTCUTS,
  LIGHTING_MOODS,
  NAV_MODES,
} from './uiState';

test('getNavModeIndex resolves all 4 navigation modes cleanly', () => {
  assert.equal(getNavModeIndex('scroll'), 0);
  assert.equal(getNavModeIndex('explore'), 1);
  assert.equal(getNavModeIndex('walk'), 2);
  assert.equal(getNavModeIndex('pov'), 3);
  assert.equal(NAV_MODES.length, 4);
  assert.equal(LIGHTING_MOODS.length, 3);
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
