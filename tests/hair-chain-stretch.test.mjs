import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Bone } from '../vendor/three/build/three.module.js';
import { SecondaryMotion, constrainHairLink } from '../gakumas-secondary-motion.js';

const profile = JSON.parse(readFileSync(new URL('../secondary-motion-profiles/ssmk-cstm-0009.json', import.meta.url)));
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

test('an overstretched hair link keeps the segment length and its side of the strand', () => {
    const origin = [2, 0, 3];
    const inner = [2, -1, 3];
    for (const sign of [-1, 1]) {
        const result = constrainHairLink(origin, [2 + sign, 0, 3], 1, inner, 0.5);
        assert.ok(Math.abs(distance(result, origin) - 1) < 1e-8);
        assert.ok(Math.abs(distance(result, inner) - 0.5) < 1e-8);
        assert.ok((result[0] - origin[0]) * sign > 0);
    }
});

test('slack links stay free, and unreachable or collinear contacts stay finite', () => {
    const origin = [0, 0, 0];
    const tail = [0, -1, 0];
    assert.equal(constrainHairLink(origin, tail, 1, [0.1, -1, 0], 0.2), tail);
    assert.equal(constrainHairLink(origin, tail, 1, origin, 0.1), tail);
    assert.deepEqual(constrainHairLink(origin, tail, 1, [5, 0, 0], 0.1), [1, 0, 0]);
    const opposite = constrainHairLink(origin, tail, 1, [0, 1, 0], 1);
    assert.ok(Math.abs(distance(opposite, origin) - 1) < 1e-8);
    assert.ok(Math.abs(distance(opposite, [0, 1, 0]) - 1) < 1e-8);
});

// ssmk-001 at 36.6 s: the two level-14 child particles end up on opposite
// sides of a shoulder. Start them apart to isolate the post-contact pass.
function makeRig(enabled, worldScale, withHand = false) {
    const bones = [new Bone()];
    bones[0].name = 'Hips';
    bones[0].scale.setScalar(worldScale);
    const parts = ['RightBackHair', 'RightHair'];
    for (const [index, part] of parts.entries()) {
        let parent = bones[0];
        for (let i = 1; i <= 3; i++) {
            const bone = new Bone();
            bone.name = part + i + '_S';
            const offset = i === 1 ? index * 0.04 : i === 3 ? (index ? 0.05 : -0.05) : 0;
            bone.position.set(offset, -0.08, 0);
            parent.add(bone);
            bones.push(bone);
            parent = bone;
        }
    }
    const records = profile.nativeChainGeometry.records.filter(r =>
        r.sourceBone === 'RightBackHair3_S' && r.targetBone === 'RightHair3_S');
    const hand = new Bone();
    const colliders = [];
    if (withHand) {
        hand.name = 'LeftHand';
        hand.position.set(0.04, -0.25, 0.1);
        bones[0].add(hand);
        bones.push(hand);
        colliders.push({
            bone: hand.name, space: 'pmxLocal', kind: 'capsule', type: 1, collisionMask: 8,
            offsetA: [-0.05, 0, 0], offsetB: [0.05, 0, 0], radiusA: 0.05, radiusB: 0.05,
        });
    }
    const solver = new SecondaryMotion({
        ...profile, drivers: [], colliders,
        springs: profile.springs.filter(s => bones.some(b => b.name === s.bone)),
        nativeChainGeometry: { records },
        hairChainStretchByDepth: enabled ? profile.hairChainStretchByDepth : undefined,
    });
    solver.worldScale = worldScale;
    solver.bind(bones.map(bone => ({
        bone, quaternion: bone.quaternion.clone(), position: bone.position.clone(), scale: bone.scale.clone(),
    })));
    solver.reset();
    return { solver, hand };
}

function probe(enabled, worldScale = 12.5) {
    const { solver } = makeRig(enabled, worldScale);
    solver.update(1 / 60);
    const { source, target } = solver.nativeChainLinks[0];
    for (const item of [source, target]) {
        assert.ok(Math.abs(distance(item.nativeAnchor, item.nativePosition) - item.restLength) < 1e-6);
        assert.deepEqual(item.previous, item.current);
    }
    return distance(source.current, target.current) / worldScale;
}

test('Solo1 brings the split strands together only when opted in, at either scene scale', () => {
    assert.ok(probe(false) > 0.12);
    const gap = probe(true);
    assert.ok(gap > 0.04 && gap < 0.06);
    assert.ok(Math.abs(probe(true, 1) - gap) < 1e-6);
});

test('a hand sweeping through the gap does not flip a strand across the capsule in one tick', () => {
    const { solver, hand } = makeRig(true, 1, true);
    const { source, target } = solver.nativeChainLinks[0];
    let last;
    let peak = 0;
    for (let frame = 0; frame < 16; frame++) {
        solver.restoreBeforeAnimation();
        hand.position.z = 0.1 - frame * 0.018;
        solver.update(1 / 60);
        const point = target.current;
        const x = Math.max(-0.01, Math.min(0.09, point[0]));
        // The hand radius is 50 mm, and the strand has a 25 mm contact shell.
        assert.ok(distance(point, [x, hand.position.y, hand.position.z]) >= 0.074);
        assert.ok(distance(point, source.current) < 0.06);
        if (last) peak = Math.max(peak, distance(point, last));
        last = [...point];
    }
    assert.ok(peak > 0.01 && peak < 0.065, `peak step was ${peak} m`);
});
