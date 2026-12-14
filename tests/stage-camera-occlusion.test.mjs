import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cameraLineOfSight,
    cameraPoseFromView,
    pullCameraPose,
    resolveUnblockedCameraPose,
} from '../stage-camera-occlusion.js';

// Sandbox Home classroom in stage units (scale 12.5): idol head at the origin
// station, a TV plane 22.57 units in front of it, the v2 medium_bust camera at
// 28.13 units and the calibrated generic-medium room camera at 18.5 units.
const HEAD = { x: 0, y: 17.75, z: 0 };
const TV_Z = 22.57;
const tvRaycast = (origin, direction, far) => {
    if (!(direction.z > 1e-6)) return null;
    const hit = (TV_Z - origin.z) / direction.z;
    return hit >= 0 && hit <= far ? hit : null;
};
const formationPose = {
    x: 0, y: 17.75, z: 28.13, yaw: 180, pitch: 0, fov: null, focusDistance: 28.13,
    target: { x: 0, y: 17.75, z: 0 },
};
const roomView = { position: [0, 13.8, 18.5], target: [0, 13.8, 0], up: [0, 1, 0], fov: 43.602819, near: 1.25, far: 12500 };

test('a TV between the idol and the formation camera blocks the line of sight', () => {
    const sight = cameraLineOfSight(tvRaycast, [HEAD], formationPose);
    assert.equal(sight.blocked, true);
    assert.ok(Math.abs(sight.minFraction - TV_Z / 28.13) < 1e-6);
    assert.equal(cameraLineOfSight(tvRaycast, [HEAD], { x: 0, y: 13.8, z: 18.5 }).blocked, false);
});

test('single actor falls back to the calibrated room camera when blocked', () => {
    const { pose, reason } = resolveUnblockedCameraPose({
        pose: formationPose, heads: [HEAD], raycast: tvRaycast, roomView, single: true, margin: 3.125,
    });
    assert.equal(reason, 'room');
    assert.deepEqual([pose.x, pose.y, pose.z], [0, 13.8, 18.5]);
    assert.deepEqual(pose.target, { x: 0, y: 13.8, z: 0 });
    assert.equal(pose.fov, 43.602819);
    assert.ok(Math.abs(Math.abs(pose.yaw) - 180) < 1e-9);
    assert.ok(Math.abs(pose.focusDistance - Math.hypot(18.5, 3.95)) < 1e-9);
});

test('a clear line of sight keeps the formation framing', () => {
    const { pose, reason } = resolveUnblockedCameraPose({
        pose: formationPose, heads: [HEAD], raycast: () => null, roomView, single: true,
    });
    assert.equal(reason, 'clear');
    assert.equal(pose, formationPose);
});

test('groups pull the lens in front of the blocker instead of jumping to the room camera', () => {
    const heads = [{ x: -6, y: 17.75, z: 0 }, { x: 6, y: 17.75, z: 0 }];
    const { pose, reason } = resolveUnblockedCameraPose({
        pose: formationPose, heads, raycast: tvRaycast, roomView, single: false, margin: 3.125,
    });
    assert.equal(reason, 'pulled');
    assert.ok(pose.z < TV_Z && pose.z > 10);
    assert.equal(cameraLineOfSight(tvRaycast, heads, pose).blocked, false);
});

test('no raycaster or no heads leaves the pose unchecked', () => {
    assert.equal(resolveUnblockedCameraPose({ pose: formationPose, heads: [HEAD] }).reason, 'unchecked');
    assert.equal(resolveUnblockedCameraPose({ pose: formationPose, heads: [], raycast: tvRaycast }).reason, 'unchecked');
});

test('pose helpers', () => {
    const view = cameraPoseFromView(roomView);
    assert.ok(Math.abs(Math.abs(view.yaw) - 180) < 1e-9);
    assert.equal(view.pitch, 0);
    const half = pullCameraPose(formationPose, 0.5);
    assert.ok(Math.abs(half.z - 14.065) < 1e-9);
    assert.ok(Math.abs(half.focusDistance - 14.065) < 1e-9);
});
