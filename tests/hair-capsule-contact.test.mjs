import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone, Group } from '../vendor/three/build/three.module.js';
import {
    SecondaryMotion, RECOVERED_PHYSICS_ALGORITHM, resolveCapsuleKeepSide, resolveHairCapsule,
} from '../gakumas-secondary-motion.js';

function close(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
}

test('a 2 mm grazing hit stays on the near side even when the hair rest direction points through the shoulder', () => {
    const point = [0, 0, 0.064];
    const args = [point, 0.01, [-0.1, 0, 0], [0.1, 0, 0], 0.06, 0.052, [0, 0, -0.1]];
    const result = resolveHairCapsule(...args);
    close(result[2] - point[2], 0.002);
    // Clothing keeps its existing anti-tunnelling behaviour.
    close(resolveCapsuleKeepSide(...args)[2], -0.066);
});

test('hair normals follow a tapered capsule and do not move points outside its shell', () => {
    const start = [0, 0, 0], end = [0, 1, 0];
    const project = point => resolveHairCapsule(point, 0.01, start, end, 0.04, 0.08, [0.1, 0.9, 0]);
    const result = project([-0.057, 0.25, 0]);
    close(result[0], -0.06);
    close(result[1], 0.25);
    const outside = [-0.061, 0.25, 0];
    assert.equal(project(outside), outside);
    close(project([0, 1.02, 0])[1], 1.09);
});

test('a centerline contact uses the reference normal, respecting the end caps and sphere limit', () => {
    const a = [0, 0, 0], b = [0, 1, 0], center = [0, 0.5, 0];
    const at = (point, reference) => resolveHairCapsule(point, 0, a, b, 0.1, 0.1, reference);
    assert.deepEqual(at(center, [-1, 0, 0]), [-0.1, 0.5, 0]);
    assert.deepEqual(at(center, a), [0.1, 0.5, 0]);
    assert.deepEqual(at(b, [0, 2, 0]), [0, 1.1, 0]);
    assert.deepEqual(resolveHairCapsule(a, 0, a, a, 0.1, 0.1, [0, 0, -1]), [0, 0, -0.1]);
});

function makeRig() {
    const model = new Group();
    const root = new Bone(), tip = new Bone(), shoulder = new Bone();
    root.name = 'LeftBackHair1_S';
    tip.name = 'LeftBackHair2_S_End';
    shoulder.name = 'LeftShoulder';
    model.add(root, shoulder);
    root.add(tip);
    tip.position.set(0, -0.2, 0);
    shoulder.position.set(0, -0.16, 0.061);
    model.updateMatrixWorld(true);
    const motion = new SecondaryMotion({
        physicsAlgorithm: RECOVERED_PHYSICS_ALGORITHM,
        springs: [{ bone: root.name, part: 'hair', damping: 0.98, mass: 0, spring: 0,
            stiffness: 0, particleRadius: 0.01, collisionMask: 8 }],
        colliders: [{ bone: shoulder.name, space: 'pmxLocal', kind: 'capsule', type: 1,
            offsetA: [-0.1, 0, 0], offsetB: [0.1, 0, 0], radiusA: 0.05, radiusB: 0.05, collisionMask: 8 }],
    });
    motion.bind([root, tip, shoulder].map(bone => ({
        bone, position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone(),
    })));
    motion.update(1 / 60);
    return motion;
}

test('the recovered solver resolves a moving back hair tip without flipping it or adding an impulse', () => {
    const motion = makeRig();
    const spring = motion.springs[0];
    // The tip has swung to the far side of its original pose and only just
    // grazes the shoulder. The segment length is still exactly 20 cm.
    spring.nativePosition = [0, -0.16, 0.12];
    motion.restoreBeforeAnimation();
    motion.update(1 / 60);
    assert.equal(motion.runtime.staticCollisionHits, 1);
    assert.ok(motion.runtime.maxCollisionCorrection < 0.002);
    assert.ok(spring.current[2] > 0.12);
    close(Math.hypot(...spring.current), 0.2);
    const previous = spring.current;
    motion.restoreBeforeAnimation();
    motion.update(1 / 60);
    assert.ok(Math.hypot(...spring.current.map((x, i) => x - previous[i])) < 0.001);
    motion.reset();
    motion.update(1 / 60);
    close(spring.current[2], 0);
});
