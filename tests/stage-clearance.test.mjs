import test from 'node:test';
import assert from 'node:assert/strict';
import { actorOverlaps, describeClearance, probeActorClearance } from '../stage-clearance.js';

const SCALE = 12.5;

// Axis-aligned boxes in stage units; returns the nearest entry hit (slab method).
// A ray that starts inside a box exits through its far face (like a DoubleSide mesh).
function boxRaycast(boxes) {
    return (origin, dir, far) => {
        let best = null;
        for (const box of boxes) {
            let tMin = -Infinity;
            let tMax = Infinity;
            for (const axis of ['x', 'y', 'z']) {
                const o = origin[axis];
                const d = dir[axis];
                if (Math.abs(d) < 1e-12) {
                    if (o < box.min[axis] || o > box.max[axis]) { tMin = Infinity; break; }
                    continue;
                }
                const t1 = (box.min[axis] - o) / d;
                const t2 = (box.max[axis] - o) / d;
                tMin = Math.max(tMin, Math.min(t1, t2));
                tMax = Math.min(tMax, Math.max(t1, t2));
            }
            if (tMin > tMax || tMax < 0) continue;
            const t = tMin >= 0 ? tMin : tMax;
            if (t <= far && (!best || t < best.distance)) best = { distance: t, name: box.name };
        }
        return best;
    };
}

const m = value => value * SCALE;
const floor = { name: 'Geo_floor', min: { x: m(-10), y: m(-0.2), z: m(-10) }, max: { x: m(10), y: 0, z: m(10) } };
const desk = { name: 'Geo_desk01', min: { x: m(0.1), y: m(0.68), z: m(-0.4) }, max: { x: m(1.1), y: m(0.72), z: m(0.4) } };
const wall = { name: 'Geo_wall', min: { x: m(-3), y: 0, z: m(0.12) }, max: { x: m(3), y: m(3), z: m(0.3) } };

test('an actor standing on an open floor is clear', () => {
    const result = probeActorClearance(boxRaycast([floor]), { x: 0, y: 0, z: 0 }, { scale: SCALE });
    assert.equal(result.clear, true);
    assert.deepEqual(result.hits, []);
    assert.ok(Math.abs(result.floor.offsetMeters) < 1e-9);
    assert.deepEqual(describeClearance('fktn', result), ['fktn：无穿模']);
});

test('a desk top inside the body column is caught by the top-down rays', () => {
    const result = probeActorClearance(boxRaycast([floor, desk]), { x: 0, y: 0, z: 0 }, { scale: SCALE });
    assert.equal(result.clear, false);
    const hit = result.hits.find(entry => entry.name === 'Geo_desk01');
    assert.ok(hit, 'desk reported');
    assert.equal(hit.kind, 'top');
    assert.ok(Math.abs(hit.minHeight - 0.72) < 1e-6);
    assert.match(describeClearance('fktn', result)[0], /穿模 Geo_desk01/);
});

test('a wall through the body is caught by side rays from either side', () => {
    const result = probeActorClearance(boxRaycast([floor, wall]), { x: 0, y: 0, z: 0 }, { scale: SCALE });
    const hit = result.hits.find(entry => entry.name === 'Geo_wall');
    assert.ok(hit);
    assert.ok(hit.kind.includes('side'));
    assert.ok(hit.minHeight <= 0.15 && hit.maxHeight >= 1.4);
    // Standing behind the wall (inside it) still reports it.
    const inside = probeActorClearance(boxRaycast([floor, wall]), { x: 0, y: 0, z: m(0.2) }, { scale: SCALE });
    assert.ok(inside.hits.some(entry => entry.name === 'Geo_wall'));
});

test('floating and sunken feet are reported against the floor', () => {
    const floating = probeActorClearance(boxRaycast([floor]), { x: 0, y: m(0.1), z: 0 }, { scale: SCALE });
    assert.ok(Math.abs(floating.floor.offsetMeters - 0.1) < 1e-9);
    assert.equal(floating.clear, false);
    assert.match(describeClearance('a', floating).join(), /悬空 10cm/);
    const sunk = probeActorClearance(boxRaycast([floor]), { x: 0, y: m(-0.08), z: 0 }, { scale: SCALE });
    assert.match(describeClearance('a', sunk).join(), /陷入地面 8cm/);
    const void_ = probeActorClearance(boxRaycast([]), { x: 0, y: 0, z: 0 }, { scale: SCALE });
    assert.equal(void_.floor, null);
    assert.match(describeClearance('a', void_).join(), /没有地面/);
});

test('actors closer than the minimum gap are reported as overlapping', () => {
    const overlaps = actorOverlaps([
        { id: 'a', position: { x: 0, y: 0, z: 0 } },
        { id: 'b', position: { x: m(0.3), y: 0, z: 0 } },
        { id: 'c', position: { x: m(2), y: 0, z: 0 } },
    ], { scale: SCALE });
    assert.equal(overlaps.length, 1);
    assert.deepEqual([overlaps[0].a, overlaps[0].b], ['a', 'b']);
    assert.ok(Math.abs(overlaps[0].gapMeters - 0.3) < 1e-9);
});
