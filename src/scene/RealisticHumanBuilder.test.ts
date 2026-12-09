import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCrowdHumanGeometries,
  getDetailedHumanGeometries,
  getSeatedRiderGeometries,
  inspectGeometryHealth,
} from './RealisticHumanBuilder';

describe('RealisticHumanBuilder anatomical geometry integrity', () => {
  it('generates valid, NaN-free sculpted crowd geometries with realistic human proportions', () => {
    const crowd = getCrowdHumanGeometries();
    const entries = Object.entries(crowd);
    assert.ok(entries.length >= 10);

    for (const [name, geo] of entries) {
      const report = inspectGeometryHealth(geo);
      assert.ok(report.vertexCount > 0, `${name} should have vertices`);
      assert.equal(report.hasNaN, false, `${name} must not contain NaN vertices`);
      assert.equal(report.hasNormals, true, `${name} must have smooth normals`);
    }

    // Anatomical torso must be wider left-to-right than front-to-back (not a cylinder or cube)
    const torso = inspectGeometryHealth(crowd.torso);
    assert.ok(torso.width > torso.depth * 1.2, 'torso should have oval human chest width > depth');
    assert.ok(torso.height > 0.45 && torso.height < 0.7, 'torso height should match ~0.56m human scale');

    // Head should include neck below center and realistic proportions
    const head = inspectGeometryHealth(crowd.head);
    assert.ok(head.minY < -0.14, 'head geometry should include sculpted neck extending below cranium');
    assert.ok(head.height > 0.24 && head.height < 0.42, 'head+neck height should be anatomical');

    // Leg should reach down to shoe sole around -0.82m and project forward (+Z) for the shoe
    const leg = inspectGeometryHealth(crowd.leg);
    assert.ok(leg.minY <= -0.78, 'leg with sneaker should extend to grounded sole height');
    assert.ok(leg.depth > leg.width * 1.1, 'leg geometry should include forward-projecting shoe');

    // Lean triangle budgets for 140 instanced park guests
    assert.ok(torso.triangleCount < 600, 'crowd torso should stay GPU-friendly');
    assert.ok(leg.triangleCount < 700, 'crowd leg should stay GPU-friendly');
  });

  it('generates single-mesh merged seated rider geometries to slash draw calls', () => {
    const seated = getSeatedRiderGeometries();
    for (const [name, geo] of Object.entries(seated)) {
      const report = inspectGeometryHealth(geo);
      assert.ok(report.vertexCount > 0, `seated.${name} should have vertices`);
      assert.equal(report.hasNaN, false, `seated.${name} must be finite`);
      assert.equal(report.hasNormals, true, `seated.${name} must have normals`);
    }

    const leg = inspectGeometryHealth(seated.seatedLeg);
    assert.ok(leg.depth > 0.35, 'seated leg should extend forward at thigh and bend down at knee');
  });

  it('generates articulated 2-segment detailed hero/guard geometries with outward-facing normals', () => {
    const detailed = getDetailedHumanGeometries();
    for (const [name, geo] of Object.entries(detailed)) {
      const report = inspectGeometryHealth(geo);
      assert.ok(report.vertexCount > 0, `detailed.${name} should have vertices`);
      assert.equal(report.hasNaN, false, `detailed.${name} must be finite`);
      assert.equal(report.hasNormals, true, `detailed.${name} must have normals`);
    }

    // Verify cylindrical/lathe limbs have outward-facing XZ normals (not inverted inside-out winding!)
    for (const limbName of ['torso', 'upperArm', 'forearm', 'thigh', 'calf'] as const) {
      const geo = detailed[limbName];
      const pos = geo.getAttribute('position');
      const norm = geo.getAttribute('normal');
      let outward = 0;
      let total = 0;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        if (px * px + pz * pz < 1e-5) continue;
        total++;
        if (px * norm.getX(i) + pz * norm.getZ(i) > 0) outward++;
      }
      assert.ok(
        outward / Math.max(1, total) > 0.85,
        `detailed.${limbName} should have outward-facing radial normals (${outward}/${total})`
      );
    }
  });
});
