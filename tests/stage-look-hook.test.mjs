import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone, Euler, MathUtils, Object3D, Quaternion } from '../vendor/three/build/three.module.js';
import { applyFormationPoses, installLookFrameHook } from '../staging-hookup.js';

const LOOK = Object.freeze({
    yaw: { eye: 4, head: 14, neck: 8, chest: 4, body: 6, total: 36 },
    pitch: { eye: -2, head: -6, neck: -3, chest: -1, body: 0, total: -12 },
});

function bone(name, parent) {
    const node = new Bone();
    node.name = name;
    parent.add(node);
    return node;
}

function yawQuat(degrees) {
    return new Quaternion().setFromEuler(new Euler(0, MathUtils.degToRad(degrees), 0, 'YXZ'));
}

function angle(a, b) {
    return 2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))) * 180 / Math.PI;
}

/** Minimal LivePortrait stand-in: an animation that writes the head absolutely, and a draw that records the pose. */
function makePlayer({ animate = true } = {}) {
    const model = new Object3D();
    const hips = bone('Hips', model);
    const chest = bone('Spine2', hips);
    const neck = bone('Neck', chest);
    const head = bone('Head', neck);
    bone('LeftEye', head);
    bone('RightEye', head);
    const player = {
        model,
        gakumasHeadBone: head,
        chest,
        neck,
        time: 0,
        animate,
        draws: [],
        updateFrame(step) {
            this.time += step;
            if (this.animate) head.quaternion.copy(yawQuat(Math.sin(this.time * 3) * 5));
        },
        renderFrame() {
            this.draws.push({ head: head.quaternion.clone(), root: model.quaternion.clone(), neck: neck.quaternion.clone() });
        },
    };
    return player;
}

function frame(player, step = 1 / 60) {
    player.updateFrame(step);
    player.renderFrame();
    return player.draws.at(-1);
}

test('look offsets exist only while drawing; between frames the rig holds the animated pose', () => {
    const player = makePlayer();
    installLookFrameHook(player, () => LOOK);
    for (let i = 0; i < 120; i += 1) frame(player);
    player.updateFrame(1 / 60);
    const clean = yawQuat(Math.sin(player.time * 3) * 5);
    assert.ok(angle(player.gakumasHeadBone.quaternion, clean) < 1e-4, "head is clean after update");
    player.renderFrame();
    const drawn = player.draws.at(-1);
    assert.ok(angle(drawn.head, clean) > 10, 'head carries the look offset in the draw');
    assert.ok(angle(player.gakumasHeadBone.quaternion, clean) < 1e-4, "head is restored after the draw");
    assert.ok(Math.abs(player.model.quaternion.y) < 1e-9, 'model root is restored after the draw');
});

test('a pose written between frames (motion switch / mixer restore) is not corrupted', () => {
    const player = makePlayer({ animate: false });
    installLookFrameHook(player, () => LOOK);
    for (let i = 0; i < 120; i += 1) frame(player);
    // Something outside updateFrame writes a fresh pose (e.g. AnimationAction.play
    // restoring the original state). The next frame must start from it exactly.
    const fresh = yawQuat(-20);
    player.gakumasHeadBone.quaternion.copy(fresh);
    player.updateFrame(1 / 60);
    assert.ok(angle(player.gakumasHeadBone.quaternion, fresh) < 1e-4);
});

test('the per-frame head motion stays smooth (no alternating spikes) while the look converges', () => {
    const player = makePlayer({ animate: false });
    installLookFrameHook(player, () => LOOK);
    const deltas = [];
    let previous = null;
    for (let i = 0; i < 90; i += 1) {
        const drawn = frame(player);
        if (previous) deltas.push(angle(previous, drawn.head));
        previous = drawn.head;
    }
    for (let i = 1; i < deltas.length; i += 1) {
        assert.ok(deltas[i] <= deltas[i - 1] + 1e-6, `frame ${i}: ${deltas[i]} after ${deltas[i - 1]}`);
    }
});

test('body follow eases on the model root instead of snapping', () => {
    const player = makePlayer({ animate: false });
    installLookFrameHook(player, () => LOOK);
    const first = frame(player);
    const firstYaw = angle(first.root, new Quaternion());
    assert.ok(firstYaw > 0 && firstYaw < 1, `first frame body yaw ${firstYaw}`);
    for (let i = 0; i < 180; i += 1) frame(player);
    const settled = angle(player.draws.at(-1).root, new Quaternion());
    assert.ok(Math.abs(settled - LOOK.yaw.body) < 0.05, `settled body yaw ${settled}`);
});

test('clearing the target eases back to neutral, then stops touching the rig', () => {
    const player = makePlayer({ animate: false });
    let target = LOOK;
    installLookFrameHook(player, () => target);
    for (let i = 0; i < 180; i += 1) frame(player);
    const looked = angle(player.draws.at(-1).head, new Quaternion());
    target = null;
    const next = angle(frame(player).head, new Quaternion());
    assert.ok(next > looked * 0.8, `no snap: ${next} vs ${looked}`);
    for (let i = 0; i < 600; i += 1) frame(player);
    assert.ok(angle(player.draws.at(-1).head, new Quaternion()) < 1e-3);
    assert.ok(angle(player.draws.at(-1).root, new Quaternion()) < 1e-3);
});

test('applyFormationPoses places the station yaw without baking in the body-follow target', () => {
    const poses = [];
    const player = { model: {}, setActorPose: pose => poses.push(pose), setShotFrame() {}, setPresentationActive() {} };
    const director = { entries: new Map([['hume', { player, view: { show() {}, setOrder() {} } }]]) };
    const placed = { slots: [{ id: 'center', yaw: 12, position: { x: 0, y: 0, z: 0 } }] };
    applyFormationPoses(director, placed, ['hume'], { hume: { yaw: { body: 9 }, pitch: { body: 0 } } });
    assert.equal(poses[0].yaw, 12);
});

test('a look at another idol turns the head partway and lets the eyes lead (no profile turn)', async () => {
    const { solveActorLook } = await import('../staging-hookup.js');
    const { ACTOR_GAZE_REACH } = await import('../stage-look-at.js');
    // duo_side_by_side: stations 15 deg inward, partner 75 deg further round.
    const origin = { x: -0.45, y: 1.42, z: 0 };
    const partner = { x: 0.45, y: 1.42, z: 0 };
    const facingYaw = 90 - 75;
    const look = solveActorLook({ origin, facingYaw, target: partner, atActor: true });
    const posture = look.yaw.chest + look.yaw.neck + look.yaw.head + look.yaw.body;
    assert.ok(Math.abs(posture - ACTOR_GAZE_REACH.maxDegrees) < 1e-9, `posture ${posture}`);
    assert.ok(look.yaw.head < 13 && look.yaw.head > 8, `head ${look.yaw.head}`);
    assert.equal(look.yaw.body, 0);
    assert.equal(look.yaw.eye, 8);
    // Small turns keep the share proportional instead of the cap.
    const small = solveActorLook({ origin, facingYaw: 0, targetYaw: 20, targetPitch: 0, atActor: true });
    const smallPosture = small.yaw.chest + small.yaw.neck + small.yaw.head;
    assert.ok(Math.abs(smallPosture - 20 * ACTOR_GAZE_REACH.share) < 1e-9);
    // Camera looks still reach the lens exactly.
    const camera = solveActorLook({ origin, facingYaw: 0, targetYaw: 35, targetPitch: 0 });
    assert.ok(Math.abs(camera.yaw.total - 35) < 1e-9);
});
