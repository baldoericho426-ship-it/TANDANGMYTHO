import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeTerrainBiomeWeights,
  computeTerrainHeight,
  fbm2D,
  ridgedFbm2D,
  simplex2D,
} from './TerrainSystem';

const TEST_SPOKES: [number, number, number, number, number][] = [
  [0, 42, 0, 12, 6.2],
  [0, 14, 0, -32, 5.2],
  [-8, -10, -28, -28, 4.6],
  [8, -10, 26, -24, 4.6],
];

test('simplex2D and fbm2D are deterministic, bounded, and smooth across neighbors', () => {
  const a = simplex2D(12.34, -56.78);
  const b = simplex2D(12.34, -56.78);
  assert.equal(a, b, 'simplex2D must be deterministic');

  let maxDelta = 0;
  for (let x = -40; x <= 40; x += 4) {
    for (let z = -40; z <= 40; z += 4) {
      const v = simplex2D(x * 0.05, z * 0.05);
      const vn = simplex2D((x + 0.5) * 0.05, z * 0.05);
      const f = fbm2D(x * 0.03, z * 0.03, 4);
      const r = ridgedFbm2D(x * 0.02, z * 0.02, 3);
      assert.ok(v >= -1 && v <= 1, `simplex2D out of bounds: ${v}`);
      assert.ok(f >= -1 && f <= 1, `fbm2D out of bounds: ${f}`);
      assert.ok(r >= 0 && r <= 1.001, `ridgedFbm2D out of bounds: ${r}`);
      maxDelta = Math.max(maxDelta, Math.abs(v - vn));
    }
  }
  assert.ok(maxDelta < 0.25, `simplex2D should vary smoothly, got maxDelta=${maxDelta}`);
});

test('computeTerrainHeight preserves flat park interior plazas, Takilya, and urban corridors', () => {
  // Central hub, main avenue, Takilya forecourt
  assert.equal(computeTerrainHeight(0, 0, 1, null), 0);
  assert.equal(computeTerrainHeight(0, 26, 1, null), 0);
  assert.equal(computeTerrainHeight(0, 56, 1, null), 0);
  // Urban flat corridor (urbanFactor = 0)
  assert.equal(computeTerrainHeight(110, 145, 0, null), 0);
  // Twilight Lake carves cleanly below water level
  const lakeCenterY = computeTerrainHeight(-36, 18, 1, null);
  assert.ok(lakeCenterY < -1.4, `Expected carved Twilight Lake basin, got ${lakeCenterY}`);
  // Diwata river corridor carves down to floorY
  const riverY = computeTerrainHeight(26, -12, 1, { dist: 0.4, width: 6.4, floorY: -1.35 });
  assert.ok(riverY < -1.1, `Expected carved Diwata river floor, got ${riverY}`);
});

test('computeTerrainHeight produces smooth rolling hills in outer Laguna perimeter', () => {
  const samples: number[] = [];
  for (let x = -140; x <= 140; x += 20) {
    samples.push(computeTerrainHeight(x, -125, 1, null));
  }
  const minH = Math.min(...samples);
  const maxH = Math.max(...samples);
  assert.ok(maxH - minH > 1.5, `Expected rolling outer hills relief, got range ${minH}..${maxH}`);
  assert.ok(maxH < 25, `Outer hills should remain grounded and realistic, got maxH=${maxH}`);
});

test('computeTerrainBiomeWeights sums to 1 and assigns expected biomes across zones', () => {
  const points: [number, number, number, number][] = [
    [0, 148, 0, 0.01], // SLEX highway -> asphalt dominant
    [0, 92, 0, 0.01], // Parking lot -> asphalt dominant
    [3.1, 24, 0, 0.01], // Walkway verge -> elevated dirt weight
    [-36, 18, -1.2, 0.1], // Lake bed / shoreline -> dirt dominant
    [-90, -110, 5.4, 0.55], // Steep rocky ridge -> rock dominant
    [20, 10, 0, 0.01], // Open park lawn -> grass dominant
  ];

  const results = points.map(([x, z, y, slope]) =>
    computeTerrainBiomeWeights(x, z, y, slope, TEST_SPOKES)
  );

  for (const w of results) {
    const sum = w.grass + w.dirt + w.asphalt + w.rock;
    assert.ok(Math.abs(sum - 1) < 1e-6, `Weights must sum to 1, got ${sum}`);
    assert.ok(w.grass >= 0 && w.dirt >= 0 && w.asphalt >= 0 && w.rock >= 0);
  }

  assert.ok(results[0].asphalt > 0.7, 'SLEX should be asphalt-dominant');
  assert.ok(results[1].asphalt > 0.7, 'Parking lot should be asphalt-dominant');
  assert.ok(results[2].dirt > 0.35, 'Walkway verge should blend earthy dirt');
  assert.ok(results[3].dirt > 0.6, 'Lake bank should be earthy/sandy dirt');
  assert.ok(results[4].rock > 0.5, 'Steep high hills should show rock');
  assert.ok(results[5].grass > 0.65, 'Open lawn should be lush grass');
});
