import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWayfinderBlade,
  PARK_MONUMENT_SPECS,
  WAYFINDER_POST_SPECS,
} from './ParkInfillBuilder';
import {
  buildDirectoryLines,
  computeDirectoryArrow,
  PARK_SECURITY_PERIMETER_SPANS,
  WAYFINDING_TOTEM_SPECS,
} from './ParkGatesParkingBuilder';
import {
  computeParkStreetLampLayout,
  minPathClearance,
  PARK_PLAZA_CIRCLES,
  PARK_SPOKES,
  ptDistToSeg,
} from './parkPathLayout';
import { TICKET_GANTRY_SIGN_SPEC } from './TicketBoothBuilder';

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

test('Every wayfinder blade physically points straight at its true 3D landmark target', () => {
  let bladeCount = 0;

  for (const post of WAYFINDER_POST_SPECS) {
    for (const blade of post.blades) {
      bladeCount++;
      const [tx, tz] = blade.target;
      const { angle, right } = computeWayfinderBlade(post.x, post.z, tx, tz);

      // In Three.js right-handed Y-up coordinates, local (+1, 0, 0) rotated around +Y by `angle`
      // points along (cos(angle), 0, -sin(angle)); local (-1, 0, 0) points along (-cos(angle), 0, sin(angle)).
      const sign = right ? 1 : -1;
      const tipDirX = sign * Math.cos(angle);
      const tipDirZ = -sign * Math.sin(angle);

      const dx = tx - post.x;
      const dz = tz - post.z;
      const len = Math.hypot(dx, dz);
      const expX = dx / len;
      const expZ = dz / len;

      const dot = Math.max(-1, Math.min(1, tipDirX * expX + tipDirZ * expZ));
      const angularErr = Math.acos(dot);

      assert.ok(
        angularErr < 1e-6,
        `Wayfinder "${blade.label}" at (${post.x}, ${post.z}) missed target (${tx}, ${tz}) by ${angularErr.toFixed(6)} rad`
      );
    }
  }

  assert.equal(bladeCount, 12, 'Expected all 12 wayfinder blades to be verified');

  // Regression check: SUNRISE HUB blade at (4.9, 34.0) must point North (-Z) toward Sunrise Hub (0, -24), NOT South toward entrance
  const eastEntrancePost = WAYFINDER_POST_SPECS.find((p) => p.x === 4.9 && p.z === 34.0);
  assert.ok(eastEntrancePost, 'East entrance wayfinder post should exist');
  const sunriseBlade = eastEntrancePost.blades.find((b) => b.label === 'SUNRISE HUB');
  assert.ok(sunriseBlade, 'SUNRISE HUB blade should exist on east entrance post');
  const { angle, right } = computeWayfinderBlade(
    eastEntrancePost.x,
    eastEntrancePost.z,
    sunriseBlade.target[0],
    sunriseBlade.target[1]
  );
  const tipZ = -(right ? 1 : -1) * Math.sin(angle);
  assert.ok(tipZ < -0.95, `SUNRISE HUB blade must point North (-Z), got tipZ=${tipZ.toFixed(3)}`);
});

test('Every directory totem arrow (front & back faces) matches exact relative viewer bearing', () => {
  const arrowAngles: Record<string, number> = {
    '↑': 0,
    '↗': Math.PI / 4,
    '→': Math.PI / 2,
    '↘': (3 * Math.PI) / 4,
    '↓': Math.PI,
    '↙': (-3 * Math.PI) / 4,
    '←': -Math.PI / 2,
    '↖': -Math.PI / 4,
  };

  for (const totem of WAYFINDING_TOTEM_SPECS) {
    for (const isBack of [false, true]) {
      const lines = buildDirectoryLines(totem, isBack);
      assert.equal(lines.length, totem.entries.length);

      totem.entries.forEach((entry, idx) => {
        if (!entry.target) {
          assert.equal(lines[idx], `★ ${entry.label}`);
          return;
        }
        const arrow = computeDirectoryArrow(
          totem.x,
          totem.z,
          totem.yaw,
          isBack,
          entry.target[0],
          entry.target[1]
        );
        assert.equal(lines[idx], `${arrow} ${entry.label}`);

        const s = isBack ? -1 : 1;
        const fwdX = -Math.sin(totem.yaw) * s;
        const fwdZ = -Math.cos(totem.yaw) * s;
        const rgtX = Math.cos(totem.yaw) * s;
        const rgtZ = -Math.sin(totem.yaw) * s;
        const dx = entry.target[0] - totem.x;
        const dz = entry.target[1] - totem.z;
        const trueBearing = Math.atan2(dx * rgtX + dz * rgtZ, dx * fwdX + dz * fwdZ);
        const arrowBearing = arrowAngles[arrow];
        assert.ok(arrowBearing !== undefined, `Unknown arrow symbol ${arrow}`);

        const diff = Math.abs(normalizeAngle(trueBearing - arrowBearing));
        assert.ok(
          diff <= Math.PI / 8 + 1e-6,
          `Totem at (${totem.x}, ${totem.z}) back=${isBack} "${entry.label}" arrow ${arrow} off by ${((diff * 180) / Math.PI).toFixed(1)}°`
        );
      });
    }
  }
});

test('Zero street lamp posts block any cobblestone spoke, circular plaza, or pier junction, and every lamp is illuminated and symmetrically paired', () => {
  const { lamps, pairs } = computeParkStreetLampLayout(PARK_SPOKES, PARK_PLAZA_CIRCLES);
  assert.ok(lamps.length >= 40, `Expected full park lighting grid, got ${lamps.length} lamps`);
  assert.ok(pairs.length >= 20, `Expected festoon spans across clear lamps, got ${pairs.length} pairs`);

  for (let i = 0; i < lamps.length; i++) {
    const lamp = lamps[i];
    assert.equal(
      lamp.halo,
      true,
      `Street lamp #${i} at (${lamp.x.toFixed(2)}, ${lamp.z.toFixed(2)}) must have an active illuminated glow halo`
    );

    const { spokeMargin, plazaMargin } = minPathClearance(
      lamp.x,
      lamp.z,
      PARK_SPOKES,
      PARK_PLAZA_CIRCLES
    );
    assert.ok(
      spokeMargin >= 0.44,
      `Street lamp #${i} at (${lamp.x.toFixed(2)}, ${lamp.z.toFixed(2)}) encroaches on a spoke walkway (margin=${spokeMargin.toFixed(2)}m)`
    );
    assert.ok(
      plazaMargin >= 0.14,
      `Street lamp #${i} at (${lamp.x.toFixed(2)}, ${lamp.z.toFixed(2)}) stands inside a circular plaza (margin=${plazaMargin.toFixed(2)}m)`
    );
  }

  // Verify strict left-right mirror symmetry (-x, z) across the Central Sunrise Plaza ring,
  // Main Entrance Avenue, and SE/SW diagonal spokes (all non-queue lamps outside the South Exit spoke).
  const symmetricZoneLamps = lamps.filter((l) => !l.isQueue && l.z < 36.5);
  assert.equal(
    symmetricZoneLamps.length,
    28,
    `Expected 8 plaza ring + 8 main avenue + 12 SE/SW diagonal lamps, got ${symmetricZoneLamps.length}`
  );
  for (const lamp of symmetricZoneLamps) {
    const mirror = symmetricZoneLamps.find(
      (other) => Math.abs(other.x + lamp.x) < 1e-4 && Math.abs(other.z - lamp.z) < 1e-4
    );
    assert.ok(
      mirror,
      `Lamp at (${lamp.x.toFixed(2)}, ${lamp.z.toFixed(2)}) is missing its exact left-right mirror partner at (${(-lamp.x).toFixed(2)}, ${lamp.z.toFixed(2)})`
    );
  }

  // Every festoon pair must only connect lamps that actually exist in the cleared lamps list
  const lampSet = new Set(lamps);
  for (const pair of pairs) {
    assert.ok(lampSet.has(pair.a) && lampSet.has(pair.b), 'Festoon cable must attach to existing lamps');
  }
});

test('All wayfinder posts and directory totems stay completely clear of walkways and plazas', () => {
  for (const wf of WAYFINDER_POST_SPECS) {
    const { spokeMargin, plazaMargin } = minPathClearance(wf.x, wf.z, PARK_SPOKES, PARK_PLAZA_CIRCLES);
    assert.ok(
      spokeMargin >= 0.4,
      `Wayfinder post at (${wf.x}, ${wf.z}) encroaches on a walkway (margin=${spokeMargin.toFixed(2)}m)`
    );
    assert.ok(
      plazaMargin >= 0.25,
      `Wayfinder post at (${wf.x}, ${wf.z}) stands inside a plaza (margin=${plazaMargin.toFixed(2)}m)`
    );
  }

  for (const totem of WAYFINDING_TOTEM_SPECS) {
    const { spokeMargin, plazaMargin } = minPathClearance(
      totem.x,
      totem.z,
      PARK_SPOKES,
      PARK_PLAZA_CIRCLES
    );
    assert.ok(
      spokeMargin >= 0.4,
      `Directory totem at (${totem.x}, ${totem.z}) encroaches on a walkway (margin=${spokeMargin.toFixed(2)}m)`
    );
    assert.ok(
      plazaMargin >= 0.25,
      `Directory totem at (${totem.x}, ${totem.z}) stands inside a plaza (margin=${plazaMargin.toFixed(2)}m)`
    );
  }
});

test('360-degree security perimeter seals all sides and ticket/checkpoint flanks with zero unguarded gaps while keeping guest lanes open', () => {
  const byId = new Map(PARK_SECURITY_PERIMETER_SPANS.map((s) => [s.id, s]));

  // 1. Verify continuous corner-to-corner linkage along the entire straight rectilinear outer perimeter
  const chainedPairs: [string, string][] = [
    ['sw-plaza-flank', 'sw-south-link'],
    ['sw-south-link', 'exit-east-corridor'],
    ['exit-west-corridor', 'south-west-outer'],
    ['south-west-outer', 'west-perimeter'],
    ['west-perimeter', 'north-perimeter'],
    ['north-perimeter', 'east-perimeter'],
    ['east-perimeter', 'south-east-outer'],
    ['south-east-outer', 'se-plaza-flank'],
  ];
  for (const [aId, bId] of chainedPairs) {
    const a = byId.get(aId);
    const b = byId.get(bId);
    assert.ok(a && b, `Missing perimeter span ${aId} or ${bId}`);
    const gap = Math.hypot(a.x2 - b.x1, a.z2 - b.z1);
    assert.ok(gap < 1e-4, `Perimeter gap of ${gap.toFixed(3)}m between ${aId} and ${bId}`);
  }

  // 2. Verify straight Main Security Checkpoint front wing walls connect piers (±5.8) straight into flank walls (±10.8)
  const secW = byId.get('sec-west-wing');
  const secE = byId.get('sec-east-wing');
  const flankW = byId.get('sw-plaza-flank');
  const flankE = byId.get('se-plaza-flank');
  assert.ok(secW && secE && flankW && flankE);
  assert.equal(secW.x1, -10.8);
  assert.equal(secW.x2, -5.8);
  assert.equal(secE.x1, 5.8);
  assert.equal(secE.x2, 10.8);
  // Straight north-south flank walls (zero diagonal slant & strictly clear of Lot A/B at ±12.5!)
  assert.equal(flankW.x1, flankW.x2);
  assert.equal(flankE.x1, flankE.x2);
  assert.ok(Math.abs(flankW.x1) < 12.0 && Math.abs(flankE.x1) < 12.0, 'Flank walls must stay clear of Parking Lots A/B (±12.5)');

  // 3. Verify flush Ticket Booth side barriers seal both Twin Ticket Kiosks (±7.35) cleanly to flanks (±10.8)
  const tkW = byId.get('ticket-west-side');
  const tkE = byId.get('ticket-east-side');
  assert.ok(tkW && tkE);
  assert.equal(tkW.x1, -10.8);
  assert.equal(tkW.x2, -7.35);
  assert.equal(tkE.x1, 7.35);
  assert.equal(tkE.x2, 10.8);

  // 4. Verify outward anti-climb overhang leans outward away from park center (0, 0) on every outer boundary wall
  for (const span of PARK_SECURITY_PERIMETER_SPANS) {
    if (!span.isOuterRing || span.id.startsWith('exit-')) continue;
    const dx = span.x2 - span.x1;
    const dz = span.z2 - span.z1;
    const len = Math.hypot(dx, dz);
    const nx = (dz / len) * span.outwardSign;
    const nz = (-dx / len) * span.outwardSign;
    const mx = (span.x1 + span.x2) * 0.5;
    const mz = (span.z1 + span.z2) * 0.5;
    assert.ok(
      mx * nx + mz * nz > 0,
      `Anti-climb overhang on ${span.id} leans inward instead of outward!`
    );
  }

  // 5. Verify legitimate guest entry/queue/exit waypoints stay cleanly clear of all perimeter walls
  const guestWaypoints: [number, number][] = [
    [-3.0, 65.2], // West Metal Detector lane
    [3.0, 65.2], // East Metal Detector lane
    [-5.5, 57.5], // West Ticket queue front
    [5.5, 57.5], // East Ticket queue front
    [-2.55, 53.35], // Lane 0 turnstile
    [2.55, 53.35], // Lane 3 turnstile
    [-22.0, 42.0], // South Exit monitored one-way gate
    [-20.6, 49.6], // South Exit enclosed corridor
    [8.1, 61.8], // Forecourt directory totem
  ];
  for (const [gx, gz] of guestWaypoints) {
    for (const span of PARK_SECURITY_PERIMETER_SPANS) {
      const d = ptDistToSeg(gx, gz, span.x1, span.z1, span.x2, span.z2);
      assert.ok(
        d >= 0.85,
        `Guest waypoint (${gx}, ${gz}) too close (${d.toFixed(2)}m) to security wall ${span.id}`
      );
    }
  }
});

test('Ticket entry gantry arch sign has 1:1 aspect ratio with zero stretch and right-hand pass scanners align 1-to-1 with all 4 entry lanes', () => {
  const planeAspect = TICKET_GANTRY_SIGN_SPEC.planeWidth / TICKET_GANTRY_SIGN_SPEC.planeHeight;
  const canvasAspect = TICKET_GANTRY_SIGN_SPEC.canvasWidth / TICKET_GANTRY_SIGN_SPEC.canvasHeight;
  const aspectErr = Math.abs(planeAspect / canvasAspect - 1);
  assert.ok(
    aspectErr < 0.01,
    `Gantry arch sign aspect mismatch (${planeAspect.toFixed(3)} plane vs ${canvasAspect.toFixed(3)} canvas)`
  );
  assert.ok(
    TICKET_GANTRY_SIGN_SPEC.clearHeadroomY >= 2.8,
    `Gantry arch headroom too low (${TICKET_GANTRY_SIGN_SPEC.clearHeadroomY}m)`
  );
  assert.equal(TICKET_GANTRY_SIGN_SPEC.laneCentersX.length, 4);
  assert.equal(TICKET_GANTRY_SIGN_SPEC.scannerHousingXs.length, 4);

  // Every entry lane's pass scanner cabinet must sit cleanly on the guest's right (+0.85m)
  TICKET_GANTRY_SIGN_SPEC.laneCentersX.forEach((laneX, idx) => {
    const housingX = TICKET_GANTRY_SIGN_SPEC.scannerHousingXs[idx];
    assert.ok(
      Math.abs(housingX - laneX - 0.85) < 1e-6,
      `Lane ${idx + 1} scanner housing at x=${housingX} must sit +0.85m right of lane center x=${laneX}`
    );
  });
});

test('Sculpted garden monuments stay cleanly clear of every walkway, curb, plaza, and street lamp', () => {
  const { lamps } = computeParkStreetLampLayout();
  const curbHalfAllowance = 0.22;
  const lampRadius = 0.35;

  for (const mon of PARK_MONUMENT_SPECS) {
    for (let i = 0; i < PARK_SPOKES.length; i++) {
      const [x1, z1, x2, z2, w] = PARK_SPOKES[i];
      const gap = ptDistToSeg(mon.x, mon.z, x1, z1, x2, z2) - (w * 0.5 + curbHalfAllowance) - mon.outerRadius;
      assert.ok(
        gap >= 1.5,
        `${mon.id} at (${mon.x}, ${mon.z}) encroaches on spoke #${i} (curb gap ${gap.toFixed(2)}m < 1.50m)`
      );
    }

    for (let i = 0; i < PARK_PLAZA_CIRCLES.length; i++) {
      const [cx, cz, cr] = PARK_PLAZA_CIRCLES[i];
      const gap = Math.hypot(mon.x - cx, mon.z - cz) - cr - mon.outerRadius;
      assert.ok(
        gap >= 1.5,
        `${mon.id} at (${mon.x}, ${mon.z}) encroaches on plaza #${i} (gap ${gap.toFixed(2)}m < 1.50m)`
      );
    }

    for (const lamp of lamps) {
      const gap = Math.hypot(mon.x - lamp.x, mon.z - lamp.z) - lampRadius - mon.outerRadius;
      assert.ok(
        gap >= 1.2,
        `${mon.id} at (${mon.x}, ${mon.z}) too close to street lamp (${lamp.x.toFixed(1)}, ${lamp.z.toFixed(1)}) (gap ${gap.toFixed(2)}m)`
      );
    }
  }
});

