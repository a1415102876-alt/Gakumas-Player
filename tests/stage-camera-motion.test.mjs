import test from 'node:test';
import assert from 'node:assert/strict';

import {
    CAMERA_MOTIONS,
    CAMERA_MOTION_IDS,
    evaluateCameraMotion,
    getCameraMotion,
    listCameraMotions,
} from '../stage-camera-motion.js';

const BASE = {
    x: 0,
    y: 17.5,
    z: 25,
    target: { x: 0, y: 17.5, z: 0 },
    fov: 28,
    focusDistance: 25,
};

function distToTarget(pose) {
    return Math.hypot(
        pose.x - pose.target.x,
        pose.y - pose.target.y,
        pose.z - pose.target.z,
    );
}

test('catalog exposes all slow, fast, and transition motions', () => {
    assert.ok(CAMERA_MOTION_IDS.length >= 10);
    assert.ok(listCameraMotions('slow').length >= 4);
    assert.ok(listCameraMotions('fast').length >= 3);
    assert.ok(listCameraMotions('transition').length >= 2);
    assert.equal(getCameraMotion('unknown_id').id, 'none');
});

test('push_in_slow moves closer and narrows fov; pull_out_slow moves farther', () => {
    const pushEnd = evaluateCameraMotion('push_in_slow', BASE, 3.5);
    assert.equal(pushEnd.finished, true);
    assert.ok(distToTarget(pushEnd.pose) < distToTarget(BASE));
    assert.ok(pushEnd.pose.fov < BASE.fov);

    const pullEnd = evaluateCameraMotion('pull_out_slow', BASE, 3.8);
    assert.equal(pullEnd.finished, true);
    assert.ok(distToTarget(pullEnd.pose) > distToTarget(BASE));
    assert.ok(pullEnd.pose.fov > BASE.fov);
});

test('snap_zoom_in reaches most of its travel rapidly', () => {
    const quick = evaluateCameraMotion('snap_zoom_in', BASE, 0.10);
    const full = evaluateCameraMotion('snap_zoom_in', BASE, 0.28);
    const totalDelta = distToTarget(BASE) - distToTarget(full.pose);
    const earlyDelta = distToTarget(BASE) - distToTarget(quick.pose);
    assert.ok(earlyDelta / totalDelta > 0.75, 'snap_zoom_in should front-load motion');
    assert.equal(full.finished, true);
});

test('impact_shake displaces mid-motion and settles cleanly to base pose at end', () => {
    const mid = evaluateCameraMotion('impact_shake', BASE, 0.05);
    assert.ok(Math.hypot(mid.pose.x - BASE.x, mid.pose.y - BASE.y) > 0.01);
    const end = evaluateCameraMotion('impact_shake', BASE, 0.38);
    assert.equal(end.finished, true);
    assert.ok(Math.abs(end.pose.x - BASE.x) < 1e-6);
    assert.ok(Math.abs(end.pose.y - BASE.y) < 1e-6);
});

test('dolly_zoom preserves subject screen height (dist * tan(fov/2) == const)', () => {
    const baseHeight = distToTarget(BASE) * Math.tan((BASE.fov * 0.5) * Math.PI / 180);
    for (const t of [0.3, 0.7, 1.4]) {
        const res = evaluateCameraMotion('dolly_zoom', BASE, t);
        const h = distToTarget(res.pose) * Math.tan((res.pose.fov * 0.5) * Math.PI / 180);
        assert.ok(Math.abs(h - baseHeight) < 1e-4, `height drifted at t=${t}: ${h} vs ${baseHeight}`);
    }
});

test('handheld_breathe loops indefinitely without finishing', () => {
    const r = evaluateCameraMotion('handheld_breathe', BASE, 12.3);
    assert.equal(r.finished, false);
    assert.ok(Number.isFinite(r.pose.x) && Number.isFinite(r.pose.y) && Number.isFinite(r.pose.z));
});

test('glide_cut and whip_pan interpolate smoothly from fromPose to basePose', () => {
    const from = { ...BASE, x: -12, z: 20, fov: 22 };
    for (const id of ['glide_cut', 'whip_pan']) {
        const start = evaluateCameraMotion(id, BASE, 0, { fromPose: from });
        assert.ok(Math.abs(start.pose.x - from.x) < 1e-6);
        const end = evaluateCameraMotion(id, BASE, CAMERA_MOTIONS[id].duration, { fromPose: from });
        assert.equal(end.finished, true);
        assert.ok(Math.abs(end.pose.x - BASE.x) < 1e-6);
        assert.ok(Math.abs(end.pose.fov - BASE.fov) < 1e-6);
    }
});
