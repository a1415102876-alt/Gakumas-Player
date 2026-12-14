import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cameraCandidates,
    describeSolve,
    dollyPose,
    mirrorPoseAcross,
    orbitPose,
    solveCameraPose,
} from '../stage-camera-solver.js';

const SCALE = 12.5;
const m = value => value * SCALE;

// Axis-aligned boxes in stage units; reports every face crossing along the ray
// (entry and exit), like DoubleSide meshes, sorted by distance.
function boxRaycastAll(boxes) {
    return (origin, dir, far) => {
        const hits = [];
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
            for (const t of [tMin, tMax]) {
                if (t >= 0 && t <= far) hits.push({ distance: t, kind: box.kind, item: box.item || null, name: box.name, transparent: Boolean(box.transparent) });
            }
        }
        return hits.sort((a, b) => a.distance - b.distance);
    };
}

const cube = (name, kind, [x0, y0, z0], [x1, y1, z1], extra = {}) => ({
    name, kind, min: { x: m(x0), y: m(y0), z: m(z0) }, max: { x: m(x1), y: m(y1), z: m(z1) }, ...extra,
});
const floor = cube('Geo_floor0', 'shell', [-4, -0.2, -4], [4, 0, 4]);
const HEAD = { x: 0, y: m(1.42), z: 0 };
const ideal = { x: 0, y: m(1.42), z: m(2.25), yaw: 180, pitch: 0, fov: 30, focusDistance: m(2.25), target: { ...HEAD } };

test('a clear room keeps the ideal framing after one check', () => {
    const result = solveCameraPose({ pose: ideal, heads: [HEAD], raycastAll: boxRaycastAll([floor]), scale: SCALE });
    assert.equal(result.reason, 'clear');
    assert.equal(result.pose, ideal);
    assert.equal(result.evaluated, 1);
    assert.equal(describeSolve(result), '直接可用');
});

test('a camera outside the room or behind a wall is rejected in favour of a nearby framing', () => {
    // Wall plane just in front of the lens, only straight ahead (narrow), so an orbit clears it.
    const wall = cube('Geo_wall0', 'shell', [-0.25, 0, 2.0], [0.25, 3, 2.1]);
    const result = solveCameraPose({ pose: ideal, heads: [HEAD], raycastAll: boxRaycastAll([floor, wall]), scale: SCALE });
    assert.equal(result.reason, 'adjusted');
    assert.match(result.candidate, /orbit|dolly/);
    assert.deepEqual(result.hide, []);
    // No floor at all: every candidate is outside the room.
    const none = solveCameraPose({ pose: ideal, heads: [HEAD], raycastAll: boxRaycastAll([]), scale: SCALE });
    assert.equal(none.reason, 'blocked');
    assert.equal(none.failure.reason, 'outside');
    assert.match(describeSolve(none), /镜头在房间外/);
});

test('a prop right in front of the lens is pushed out with the near clip plane', () => {
    const plant = cube('Geo_leaf', 'prop', [-0.6, 0, 1.9], [0.6, 2, 2.1], { item: 'plant0' });
    const result = solveCameraPose({ pose: ideal, heads: [HEAD], raycastAll: boxRaycastAll([floor, plant]), scale: SCALE });
    assert.equal(result.reason, 'clipped');
    assert.deepEqual(result.hide, []);
    // Near plane lands just past the plant's far face (~0.35 m from the lens, slanted chest ray) + pad.
    assert.ok(result.nearClip > m(0.38) && result.nearClip < m(0.4), String(result.nearClip / SCALE));
    assert.match(describeSolve(result, key => key, SCALE), /^近裁剪 0\.3\dm$/);
    // A leaf inside the camera's own 0.1 m near plane is never drawn: nothing to do.
    const leaf = cube('Geo_leaf', 'prop', [-0.6, 0, 2.18], [0.6, 2, 2.2], { item: 'leaf' });
    const inside = solveCameraPose({ pose: ideal, heads: [HEAD], raycastAll: boxRaycastAll([floor, leaf]), scale: SCALE });
    assert.equal(inside.reason, 'clear');
    assert.equal(inside.nearClip, null);
});

test('a prop near the lens is hidden when the near clip would cut an actor', () => {
    // Over-the-shoulder: a foreground actor 0.7 m from the lens limits the near clip to 0.35 m.
    const shelf = cube('Geo_shelf', 'prop', [-1.2, 0, 1.4], [1.2, 2, 1.6], { item: 'shelfA' });
    const fgHead = { x: m(0.3), y: m(1.42), z: m(1.55) };
    const result = solveCameraPose({
        pose: ideal, heads: [HEAD, fgHead], raycastAll: boxRaycastAll([floor, shelf]), scale: SCALE,
        options: { orbitDegrees: [], heightMeters: [], pullFractions: [] },
    });
    assert.equal(result.reason, 'hidden');
    assert.deepEqual(result.hide, ['shelfA']);
    assert.equal(result.nearClip, null);
    assert.match(describeSolve(result, key => `<${key}>`), /藏了 1 件：<shelfA>/);
});

test('an opaque prop deep in the shot is not hidden; glass anywhere is', () => {
    const desk = cube('Geo_desk', 'prop', [-1.2, 0, 0.3], [1.2, 2, 0.5], { item: 'desk' });
    const fixed = { orbitDegrees: [], heightMeters: [], pullFractions: [] };
    const opaque = solveCameraPose({ pose: ideal, heads: [HEAD], raycastAll: boxRaycastAll([floor, desk]), scale: SCALE, options: fixed });
    assert.equal(opaque.reason, 'blocked');
    assert.equal(opaque.failure.reason, 'prop-in-shot');
    const glass = { ...desk, item: 'glass', transparent: true };
    const seeThrough = solveCameraPose({ pose: ideal, heads: [HEAD], raycastAll: boxRaycastAll([floor, glass]), scale: SCALE, options: fixed });
    assert.equal(seeThrough.reason, 'hidden');
    assert.deepEqual(seeThrough.hide, ['glass']);
});

test('a motion path that crosses a wall falls back to a static camera', () => {
    // Wall 0.2 m behind the lens: a pull-out would go through it.
    const wall = cube('Geo_wall1', 'shell', [-4, 0, 2.45], [4, 3, 2.5]);
    const pullOut = pose => [dollyPose(pose, 1.15)];
    const result = solveCameraPose({
        pose: ideal, heads: [HEAD], raycastAll: boxRaycastAll([floor, wall]), scale: SCALE, path: pullOut,
        options: { orbitDegrees: [], heightMeters: [], pullFractions: [] },
    });
    assert.equal(result.reason, 'clear');
    assert.equal(result.motionDropped, true);
    assert.match(describeSolve(result), /运镜改静止/);
});

test('alternatives and the mirrored shoulder are offered as candidates', () => {
    const near = { x: 0, y: 0, z: m(1) };
    const mirrored = mirrorPoseAcross({ ...ideal, x: m(0.5), target: { x: m(-0.1), y: HEAD.y, z: 0 } }, near, { x: 0, y: 0, z: 0 });
    assert.ok(Math.abs(mirrored.x + m(0.5)) < 1e-9);
    assert.ok(Math.abs(mirrored.target.x - m(0.1)) < 1e-9);
    const roomPose = { ...ideal, z: m(1.5) };
    const list = cameraCandidates(ideal, { scale: SCALE, mirrorLine: { from: near, to: HEAD }, alternatives: [{ label: 'room', pose: roomPose, cost: 0.9 }] });
    assert.equal(list[0].label, 'ideal');
    assert.ok(list.some(entry => entry.label === 'mirror'));
    assert.ok(list.some(entry => entry.label === 'room' && entry.pose === roomPose));
    // A wall right across the ideal and every orbit/dolly, but not the room camera.
    const wall = cube('Geo_wall0', 'shell', [-4, 0, 1.6], [4, 3, 1.7]);
    const result = solveCameraPose({
        pose: ideal, heads: [HEAD], raycastAll: boxRaycastAll([floor, wall]), scale: SCALE,
        alternatives: [{ label: '房间机位', pose: roomPose, cost: 0.9 }],
        options: { pullFractions: [] },
    });
    assert.equal(result.reason, 'alternative');
    assert.equal(result.pose, roomPose);
    assert.equal(describeSolve(result), '改用房间机位');
});

test('a dolly never passes the over-the-shoulder foreground actor', () => {
    // Foreground head 0.9 m in front of the lens, subject 2.25 m away; a wall
    // blocks everything but dollies, and the 55% dolly would put the lens past
    // the foreground actor, so only the 85% dolly is acceptable.
    const fgHead = { x: m(0.25), y: HEAD.y, z: m(1.35) };
    const wall = cube('Geo_wall0', 'shell', [-4, 0, 2.0], [4, 3, 2.1]);
    const result = solveCameraPose({
        pose: ideal, heads: [HEAD, fgHead], raycastAll: boxRaycastAll([floor, wall]), scale: SCALE,
        options: { orbitDegrees: [], heightMeters: [], pullFractions: [0.85, 0.55] },
    });
    assert.equal(result.candidate, 'dolly 85%');
    const tooFar = solveCameraPose({
        pose: ideal, heads: [HEAD, fgHead], raycastAll: boxRaycastAll([floor, wall]), scale: SCALE,
        options: { orbitDegrees: [], heightMeters: [], pullFractions: [0.55] },
    });
    assert.equal(tooFar.reason, 'blocked');
    assert.match(describeSolve(tooFar), /镜头越过演员|墙体遮挡/);
});

test('pose helpers keep the subject framing', () => {
    const orbited = orbitPose(ideal, 90);
    assert.ok(Math.abs(orbited.x - m(2.25)) < 1e-9 && Math.abs(orbited.z) < 1e-9);
    assert.ok(Math.abs(orbited.yaw + 90) < 1e-9);
    const closer = dollyPose(ideal, 0.6);
    assert.ok(Math.abs(closer.z - m(1.35)) < 1e-9);
    // tan(fov/2) grows as the distance shrinks, so the subject keeps its size.
    assert.ok(Math.abs(Math.tan(closer.fov * Math.PI / 360) - Math.tan(30 * Math.PI / 360) / 0.6) < 1e-9);
    assert.ok(Math.abs(closer.focusDistance - m(1.35)) < 1e-9);
    assert.equal(dollyPose(ideal, 0.3).fov, 55, 'capped at the widest lens');
    // A pose without fov keeps the camera's lens: the solver widens the caller's lens, not 28°.
    const wall = cube('Geo_wall0', 'shell', [-4, 0, 1.8], [4, 3, 2.0]);
    const lensless = { ...ideal, fov: null };
    const solved = solveCameraPose({
        pose: lensless, heads: [HEAD], raycastAll: boxRaycastAll([floor, wall]), scale: SCALE, defaultFov: 40,
        options: { orbitDegrees: [], heightMeters: [] },
    });
    assert.equal(solved.candidate, 'dolly 70%');
    assert.ok(Math.abs(Math.tan(solved.pose.fov * Math.PI / 360) - Math.tan(20 * Math.PI / 180) / 0.7) < 1e-9);
});
