import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import { LiveCrowd, crowdPersonYaw, hasUnbakedCrowdRotations, resolveCrowdLookAtTarget } from '../gakumas-live-crowd.js';
import { crowdClipTime } from '../gakumas-live-crowd-pose.js';

test('long crowd timeline clips repeat their shorter motion instead of freezing', () => {
    const segment = { duration: 31.333, clipIn: 0, skipDuration: 0.15, speed: 1 };
    const clip = { duration: 3.9667, loop: false };
    for (const liveTime of [30, 40, 50]) {
        const local = liveTime - 19.333;
        const sample = crowdClipTime(segment, clip, local);
        assert.ok(sample >= 0 && sample < clip.duration);
    }
    assert.notEqual(crowdClipTime(segment, clip, 10), clip.duration);
    assert.equal(crowdClipTime({ ...segment, duration: 2 }, clip, 1), 1.15);
});

test('LiveCrowd builds instanced audience and updates penlight timeline colours', () => {
    const data = {
        people: Array.from({ length: 8 }, (_, index) => [index, 0, 5, 0, 1, 1, 1, index]),
        rig: {bones:["Reference", "Reference/Hips", "Reference/Hips/Spine"], hand:2, inverseBind:[0,1,2].map(() => new THREE.Matrix4().toArray()), clips:{pose:{duration:1,loop:false,tracks:[]}}, segments:[{start:0,duration:10,clipIn:0,speed:1,skipDuration:0,maxDelay:0,delayRandomSeed:0,hidePenlight:0,clips:["pose"]}]},
        variants: [{
            joint:[0,1,2], position: [0, 0, 0, 0, 1, 0, 0, 0, 1],
            normal: [0, 1, 0, 0, 1, 0, 0, 1, 0],
            uv: [0, 0, 1, 0, 0, 1], color: [], index: [0, 1, 2],
        }],
        penlight: { position: [0, 0, 0, 0, 0.1, 0, 0, 0, 0.2],
            normal: [0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [], index: [0, 1, 2] },
        penlightColors: [{ start: 1, end: 3, colors: [[2, 1, 0.5], [0.5, 1, 2]] }],
    };
    const crowd = new LiveCrowd(data);
    assert.equal(crowd.group.children.length, 2);
    assert.equal(crowd.group.children[0].count, 8);
    assert.equal(crowd.lightPeople.length, data.people.length);
    assert.equal(crowd.group.children[0].material.isMeshBasicMaterial, true);
    assert.equal(crowd.group.children[1].material.side, THREE.DoubleSide);
    assert.equal(crowd.group.children[1].material.vertexColors, false);
    crowd.update(2);
    assert.ok(crowd.penlightMesh.instanceMatrix.version > 0);
    assert.ok(crowd.poses[0].palette.every(matrix => matrix.elements.every(Number.isFinite)));
    assert.equal(crowd.penlightGripZ, 0);
    const active = crowd.colorAt(2, 1);
    assert.ok(active.some(value => value > 0));
    assert.equal(crowd.colorAt(4, 1), null);
});

test('LiveCrowd handles a crowd without penlight colour clips', () => {
    const crowd = new LiveCrowd({
        people: [], variants: [], penlight: { position: [], normal: [], uv: [], index: [] }, penlightColors: [],
    });
    crowd.update(10);
    assert.equal(crowd.group.children.length, 0);
});

function minimalCrowdFixture(people, lookAtTarget) {
    return {
        people,
        ...(lookAtTarget ? { lookAtTarget } : {}),
        rig: {
            bones: ['Reference', 'Reference/Hips', 'Reference/Hips/Spine'],
            hand: 2,
            inverseBind: [0, 1, 2].map(() => new THREE.Matrix4().toArray()),
            clips: { pose: { duration: 1, loop: false, tracks: [] } },
            segments: [{
                start: 0, duration: 10, clipIn: 0, speed: 1,
                skipDuration: 0, maxDelay: 0, delayRandomSeed: 0, hidePenlight: 0, clips: ['pose'],
            }],
        },
        variants: [{
            joint: [0, 1, 2],
            position: [0, 0, 0, 0, 1, 0, 0, 0, 1],
            normal: [0, 1, 0, 0, 1, 0, 0, 1, 0],
            uv: [0, 0, 1, 0, 0, 1],
            color: [],
            index: [0, 1, 2],
        }],
        penlight: {
            position: [0, 0, 0, 0, 0.1, 0, 0, 0, 0.2],
            normal: [0, 1, 0, 0, 1, 0, 0, 1, 0],
            uv: [],
            index: [0, 1, 2],
        },
        penlightColors: [],
    };
}

test('LiveCrowd preserves baked multi-direction rotations facing the stage', () => {
    // 360-degree baked arena centred at (0, 0, 16) using Unity (rx, ry) forward vectors.
    const people = [
        [0, 0, 47, 0, -1, 1, 1, 1],    // south floor -> faces -Z
        [0, 0, -15, 0, 1, 1, 1, 2],    // north stand -> faces +Z
        [-31, 0, 16, -1, 0, 1, 1, 3],  // left stand  -> faces +X
        [31, 0, 16, 1, 0, 1, 1, 4],    // right stand -> faces -X
    ];
    assert.equal(hasUnbakedCrowdRotations(people), false);
    const crowd = new LiveCrowd(minimalCrowdFixture(people, [0, 0, 0]));
    const expected = [
        [0, -1],
        [0, 1],
        [1, 0],
        [-1, 0],
    ];
    crowd.lightPeople.forEach((entry, index) => {
        const fwd = new THREE.Vector3(0, 0, 1).transformDirection(entry.matrix);
        assert.ok(Math.abs(fwd.x - expected[index][0]) < 1e-5, `person ${index} fwd.x=${fwd.x}`);
        assert.ok(Math.abs(fwd.z - expected[index][1]) < 1e-5, `person ${index} fwd.z=${fwd.z}`);
    });
});

test('LiveCrowd aims unbaked uniform (0, 1) audience toward lookAtTarget instead of backwards', () => {
    const people = [
        [0, 0, 30, 0, 1, 1, 1, 1],
        [-30, 0, 16, 0, 1, 1, 1, 2],
        [30, 0, 16, 0, 1, 1, 1, 3],
        [0, 0, -20, 0, 1, 1, 1, 4],
    ];
    assert.equal(hasUnbakedCrowdRotations(people), true);

    // Explicit lookAtTarget for a 360-degree stage at (0, 4, 16)
    const arenaCrowd = new LiveCrowd(minimalCrowdFixture(people, [0, 4, 16]));
    arenaCrowd.lightPeople.forEach((entry, index) => {
        const [x, , z] = people[index];
        const fwd = new THREE.Vector3(0, 0, 1).transformDirection(entry.matrix);
        const toStage = new THREE.Vector3(-x, 0, 16 - z).normalize();
        assert.ok(fwd.dot(toStage) > 0.999, `arena person ${index} dot=${fwd.dot(toStage)}`);
    });

    // Legacy fallback without lookAtTarget: front-stage layout faces (0, 0, 0)
    const frontPeople = [
        [0, 0, 30, 0, 1, 1, 1, 1],
        [-25, 0, 25, 0, 1, 1, 1, 2],
        [25, 0, 25, 0, 1, 1, 1, 3],
    ];
    assert.deepEqual(resolveCrowdLookAtTarget(frontPeople), [0, 0, 0]);
    const frontCrowd = new LiveCrowd(minimalCrowdFixture(frontPeople));
    frontCrowd.lightPeople.forEach((entry, index) => {
        const [x, , z] = frontPeople[index];
        const fwd = new THREE.Vector3(0, 0, 1).transformDirection(entry.matrix);
        const toStage = new THREE.Vector3(-x, 0, -z).normalize();
        assert.ok(fwd.dot(toStage) > 0.999, `front person ${index} dot=${fwd.dot(toStage)}`);
    });

    // Legacy fallback without lookAtTarget: 360-degree arena infers centre Z
    const surroundPeople = [
        [0, 0, 50, 0, 1, 1, 1, 1],
        [0, 0, -18, 0, 1, 1, 1, 2],
    ];
    assert.deepEqual(resolveCrowdLookAtTarget(surroundPeople), [0, 0, 16]);
    assert.ok(Math.abs(crowdPersonYaw([0, 0, 30, 0, 1], [0, 0, 0]) - Math.PI) < 1e-5);
});
