import test from 'node:test';
import assert from 'node:assert/strict';
import {
    FORMATION_CAMERA,
    FORMATION_IDS,
    FORMATION_SPACING,
    forwardFromYaw,
    getFormation,
    listFormations,
    placeFormation,
    resolveFormationForMedium,
} from '../stage-formation.js';

function assertClose(actual, expected, epsilon = 1e-6) {
    assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} is not within ${epsilon} of ${expected}`);
}

function distance(a, b) {
    return Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
}

function slot(formation, id) {
    const found = formation.slots.find(entry => entry.id === id);
    assert.ok(found, `missing slot ${id}`);
    return found;
}

/** 1 when `from` looks at `to` along the ground plane. */
function looksAt(from, to) {
    const forward = forwardFromYaw(from.yaw);
    const dx = to.position.x - from.position.x;
    const dz = to.position.z - from.position.z;
    return (forward.x * dx + forward.z * dz) / Math.hypot(dx, dz);
}

test('single stands at the origin facing +Z', () => {
    const formation = getFormation('single');
    assert.equal(formation.actorCount, 1);
    assert.deepEqual(formation.media, ['3d', '2d']);
    const center = slot(formation, 'center');
    assert.deepEqual(center.position, { x: 0, y: 0, z: 0 });
    assert.equal(center.yaw, 0);
    assert.deepEqual(forwardFromYaw(center.yaw), { x: 0, y: 0, z: 1 });
    assert.deepEqual(formation.cameras.map(camera => camera.id), [
        'telephoto_closeup',
        'medium_bust',
        'oblique_medium',
        'side_half_body',
        'slight_low_angle',
        'slight_high_angle',
    ]);
    assert.equal(formation.defaultCameraId, 'telephoto_closeup');
    const closeup = formation.cameras[0];
    assert.equal(closeup.framing, 'telephoto close-up');
    assert.equal(closeup.dof.intent, 'background_blur');
    assert.equal(closeup.dof.focus, 'subject');
    const side = formation.cameras.find(camera => camera.id === 'side_half_body');
    assert.equal(side.orbitYawDegrees, FORMATION_CAMERA.sideHalfYawDegrees);
    assert.ok(Math.abs(side.orbitYawDegrees) > 45);
    const low = formation.cameras.find(camera => camera.id === 'slight_low_angle');
    const high = formation.cameras.find(camera => camera.id === 'slight_high_angle');
    assert.equal(low.orbitPitchDegrees, FORMATION_CAMERA.lowAnglePitchDegrees);
    assert.equal(high.orbitPitchDegrees, FORMATION_CAMERA.highAnglePitchDegrees);
    assert.ok(low.orbitPitchDegrees < 0);
    assert.ok(high.orbitPitchDegrees > 0);
});

test('duo side by side is 0.9 m apart with a 15° inward toe', () => {
    const formation = getFormation('duo_side_by_side');
    assert.deepEqual(formation.media, ['3d', '2d']);
    const left = slot(formation, 'left');
    const right = slot(formation, 'right');
    assertClose(distance(left, right), FORMATION_SPACING.duoSideBySideMeters);
    assert.equal(left.yaw, FORMATION_SPACING.duoInwardToeDegrees);
    assert.equal(right.yaw, -FORMATION_SPACING.duoInwardToeDegrees);
    assert.ok(forwardFromYaw(left.yaw).z > 0.9);
    assert.ok(forwardFromYaw(right.yaw).z > 0.9);
    assert.ok(forwardFromYaw(left.yaw).x > 0);
    assert.ok(forwardFromYaw(right.yaw).x < 0);
    assert.deepEqual(formation.cameras.map(camera => camera.id), [
        'dual_medium',
        'oblique_front_side',
        'telephoto_closeup_left',
        'telephoto_closeup_right',
    ]);
    const oblique = formation.cameras.find(camera => camera.id === 'oblique_front_side');
    assert.equal(oblique.orbitYawDegrees, FORMATION_CAMERA.obliqueYawDegrees);
    assert.ok(oblique.orbitYawDegrees > FORMATION_CAMERA.fakeOtsYawLimitDegrees);
    assert.ok(oblique.orbitYawDegrees < 60);
    assert.equal(formation.cameras.find(camera => camera.id === 'telephoto_closeup_left').dof.intent, 'background_blur');
});

test('duo face to face stands 0.9 m apart facing each other', () => {
    const formation = getFormation('duo_face_to_face');
    assert.deepEqual(formation.media, ['3d']);
    const left = slot(formation, 'left');
    const right = slot(formation, 'right');
    assertClose(distance(left, right), FORMATION_SPACING.duoFaceToFaceMeters);
    assert.equal(left.position.z, 0);
    assert.equal(right.position.z, 0);
    assert.ok(looksAt(left, right) > 0.999);
    assert.ok(looksAt(right, left) > 0.999);
    assert.equal(left.yaw, 90);
    assert.equal(right.yaw, -90);
    const ids = formation.cameras.map(camera => camera.id);
    assert.ok(ids.includes('ots_on_left_medium'));
    assert.ok(ids.includes('ots_on_right_medium'));
    assert.ok(ids.includes('ots_on_left_close'));
    assert.ok(ids.includes('ots_on_right_close'));
    assert.equal(formation.cameras.find(camera => camera.id === 'ots_on_left_medium').subjectSlot, 'left');
    assert.equal(formation.cameras.find(camera => camera.id === 'ots_on_right_close').dof.intent, 'background_blur');
    assert.match(formation.cameras.find(camera => camera.id === 'ots_on_left_close').framing, /close-up/);
});

test('duo front-back is 1.2 m deep and the front actor backs onto the one behind', () => {
    const formation = getFormation('duo_front_back');
    assert.deepEqual(formation.media, ['3d']);
    const front = slot(formation, 'front');
    const back = slot(formation, 'back');
    assertClose(distance(front, back), FORMATION_SPACING.duoFrontBackMeters);
    assert.ok(front.position.z > back.position.z);
    assert.equal(front.yaw, 0);
    assert.equal(back.yaw, 0);
    const forward = forwardFromYaw(front.yaw);
    const dx = back.position.x - front.position.x;
    const dz = back.position.z - front.position.z;
    const towardBack = (dx * -forward.x + dz * -forward.z) / Math.hypot(dx, dz);
    assert.ok(towardBack > 0.999);
    const depth = formation.cameras.find(camera => camera.id === 'depth_two_shot');
    assert.equal(depth.framing.includes('depth two-shot'), true);
    assert.equal(depth.dof.intent, 'foreground_blur_background_focus');
    assert.equal(depth.dof.focus, 'background');
    assert.equal(formation.defaultCameraId, 'depth_two_shot');
    assert.equal(formation.cameras.find(camera => camera.id === 'telephoto_closeup_front').dof.intent, 'background_blur');
});

test('trio circle is an equilateral triangle of radius 0.9 m facing the center', () => {
    const formation = getFormation('trio_circle');
    assert.deepEqual(formation.media, ['3d']);
    const radius = FORMATION_SPACING.trioCircleRadiusMeters;
    const expectedSide = radius * Math.sqrt(3);
    assert.equal(formation.slots.length, 3);
    for (const actor of formation.slots) {
        assertClose(Math.hypot(actor.position.x, actor.position.z), radius);
        const forward = forwardFromYaw(actor.yaw);
        const inward = -actor.position.x * forward.x + -actor.position.z * forward.z;
        assert.ok(inward / radius > 0.999);
    }
    const [front, right, left] = formation.slots;
    assert.equal(front.id, 'front');
    assert.ok(front.position.z > right.position.z);
    assert.ok(front.position.z > left.position.z);
    assert.ok(right.position.x > 0);
    assert.ok(left.position.x < 0);
    assertClose(distance(front, right), expectedSide);
    assertClose(distance(right, left), expectedSide);
    assertClose(distance(left, front), expectedSide);
    assert.equal(formation.defaultCameraId, 'trio_wide');
    assert.deepEqual(
        formation.cameras.filter(camera => camera.family === 'orbit').map(camera => camera.subjectSlot),
        ['front', 'right', 'left'],
    );
    assert.match(formation.cameras.find(camera => camera.id === 'orbit_ots_on_front').framing, /over-the-shoulder/);
});

test('trio one-vs-two is an inverted triangle with the groups facing each other', () => {
    const formation = getFormation('trio_one_vs_two');
    assert.deepEqual(formation.media, ['3d']);
    const single = slot(formation, 'single');
    const pairLeft = slot(formation, 'pair_left');
    const pairRight = slot(formation, 'pair_right');
    assert.ok(single.position.z > pairLeft.position.z);
    assertClose(single.position.z - pairLeft.position.z, FORMATION_SPACING.trioOneVsTwoDepthMeters);
    assertClose(distance(pairLeft, pairRight), FORMATION_SPACING.trioOneVsTwoWidthMeters);
    assert.equal(pairLeft.position.z, pairRight.position.z);
    const midpoint = {
        position: {
            x: (pairLeft.position.x + pairRight.position.x) / 2,
            z: pairLeft.position.z,
        },
    };
    assert.ok(looksAt(single, midpoint) > 0.999);
    assert.ok(looksAt(pairLeft, single) > 0.999);
    assert.ok(looksAt(pairRight, single) > 0.999);
    const low = formation.cameras.find(camera => camera.id === 'pair_pov_low_on_single');
    assert.equal(low.orbitPitchDegrees, FORMATION_CAMERA.lowAnglePitchDegrees);
    assert.match(low.framing, /low angle/);
    assert.equal(low.subjectSlot, 'single');
    assert.match(formation.cameras.find(camera => camera.id === 'ots_on_pair').framing, /pair/);
    assert.equal(formation.cameras.find(camera => camera.id === 'ots_on_pair_left').subjectSlot, 'pair_left');
});

test('staggered duo has 1 m of depth and three-quarter faces looking at each other', () => {
    const formation = getFormation('duo_staggered');
    assert.deepEqual(formation.media, ['3d', '2d']);
    const left = slot(formation, 'left_front');
    const right = slot(formation, 'right_back');
    assert.ok(left.position.z > right.position.z);
    assert.ok(left.position.x < right.position.x);
    assertClose(left.position.z - right.position.z, FORMATION_SPACING.duoStaggeredDepthMeters);
    assertClose(right.position.x - left.position.x, FORMATION_SPACING.duoStaggeredWidthMeters);
    assert.ok(looksAt(left, right) > 0.999);
    assert.ok(looksAt(right, left) > 0.999);
    assert.ok(Math.abs(right.yaw) > 30 && Math.abs(right.yaw) < 60);
    assert.ok(left.yaw > 110 && left.yaw < 160);
    const fake = formation.cameras.filter(camera => camera.family === 'fake_ots');
    assert.equal(fake.length, 2);
    assert.ok(FORMATION_CAMERA.fakeOtsYawDegrees <= FORMATION_CAMERA.fakeOtsYawLimitDegrees);
    for (const camera of fake) {
        assert.ok(Math.abs(camera.orbitYawDegrees) <= FORMATION_CAMERA.fakeOtsYawLimitDegrees);
        assert.equal(Math.abs(camera.orbitYawDegrees), FORMATION_CAMERA.fakeOtsYawDegrees);
        assert.match(camera.framing, /fake over-the-shoulder/);
    }
    assert.equal(formation.defaultCameraId, 'depth_dual_medium');
});

test('trio V faces the camera in either row arrangement', () => {
    const toe = FORMATION_SPACING.trioVInwardToeDegrees;
    const oneFront = getFormation('trio_v_shape');
    const twoFront = getFormation('trio-v-shape', { variant: 'two_front' });
    assert.equal(oneFront.variant, 'one_front');
    assert.equal(twoFront.variant, 'two_front');
    assert.deepEqual(oneFront.media, ['3d', '2d']);
    assert.equal(twoFront.id, 'trio_v_shape');

    const front = slot(oneFront, 'front');
    const backLeft = slot(oneFront, 'back_left');
    const backRight = slot(oneFront, 'back_right');
    assert.ok(front.position.z > backLeft.position.z);
    assertClose(front.position.z - backLeft.position.z, FORMATION_SPACING.trioVDepthMeters);
    assertClose(distance(backLeft, backRight), FORMATION_SPACING.trioVWidthMeters);
    assert.equal(front.yaw, 0);
    assert.equal(backLeft.yaw, toe);
    assert.equal(backRight.yaw, -toe);

    const frontLeft = slot(twoFront, 'front_left');
    const frontRight = slot(twoFront, 'front_right');
    const back = slot(twoFront, 'back');
    assert.ok(frontLeft.position.z > back.position.z);
    assert.ok(frontRight.position.z > back.position.z);
    assertClose(distance(frontLeft, frontRight), FORMATION_SPACING.trioVWidthMeters);
    assert.equal(frontLeft.yaw, toe);
    assert.equal(frontRight.yaw, -toe);
    assert.equal(back.yaw, 0);

    for (const formation of [oneFront, twoFront]) {
        for (const actor of formation.slots) assert.ok(Math.abs(actor.yaw) <= toe);
        assert.equal(formation.defaultCameraId, 'trio_front_wide');
        const closeups = formation.cameras.filter(camera => camera.family === 'closeup');
        assert.equal(closeups.length, 3);
        for (const camera of closeups) {
            assert.equal(camera.dof.intent, 'background_blur');
            assert.match(camera.framing, /background blur/);
        }
    }
});

test('every formation publishes poses and camera intents', () => {
    assert.equal(listFormations().length, FORMATION_IDS.length);
    for (const formation of listFormations()) {
        assert.equal(formation.actorCount, formation.slots.length);
        assert.ok(formation.slots.length >= 1 && formation.slots.length <= 3);
        assert.ok(formation.cameras.some(camera => camera.id === formation.defaultCameraId));
        for (const actor of formation.slots) {
            assert.equal(actor.position.y, 0);
            assert.ok(Number.isFinite(actor.position.x));
            assert.ok(Number.isFinite(actor.position.z));
            assert.ok(Number.isFinite(actor.yaw));
        }
        for (const camera of formation.cameras) {
            assert.ok(camera.id);
            assert.ok(camera.framing);
            assert.ok(camera.dof && camera.dof.intent);
        }
    }
});

test('2D and 3D catalogs fall back across the medium boundary', () => {
    const three = listFormations('3d').map(formation => formation.id);
    const two = listFormations('2D').map(formation => formation.id);
    assert.deepEqual(three, [
        'single',
        'duo_side_by_side',
        'duo_face_to_face',
        'duo_front_back',
        'trio_circle',
        'trio_one_vs_two',
        'duo_staggered',
        'trio_v_shape',
        'trio_row',
    ]);
    assert.deepEqual(two, ['single', 'duo_side_by_side', 'duo_staggered', 'trio_v_shape', 'trio_row']);
    assert.equal(listFormations('stage').length, 0);

    assert.equal(resolveFormationForMedium('single', '2d').fallbackFrom, null);
    assert.equal(resolveFormationForMedium('duo_side_by_side', '3d').id, 'duo_side_by_side');

    assert.equal(resolveFormationForMedium('duo_face_to_face', '2d').id, 'duo_staggered');
    assert.equal(resolveFormationForMedium('duo_face_to_face', '2d').fallbackFrom, 'duo_face_to_face');
    assert.equal(resolveFormationForMedium('duo_front_back', '2d').id, 'duo_staggered');
    assert.equal(resolveFormationForMedium('duo_front_back', '2d').fallbackFrom, 'duo_front_back');
    assert.equal(resolveFormationForMedium('trio_circle', '2d').id, 'trio_v_shape');
    assert.equal(resolveFormationForMedium('trio_circle', '2d').fallbackFrom, 'trio_circle');
    assert.equal(resolveFormationForMedium('trio_one_vs_two', '2d').id, 'trio_v_shape');
    assert.equal(resolveFormationForMedium('trio_one_vs_two', '2d').fallbackFrom, 'trio_one_vs_two');

    assert.equal(resolveFormationForMedium('duo_staggered', '3d').id, 'duo_staggered');
    assert.equal(resolveFormationForMedium('duo_staggered', '3d').fallbackFrom, null);
    assert.equal(resolveFormationForMedium('trio_v_shape', '3d').id, 'trio_v_shape');
    assert.equal(resolveFormationForMedium('trio_v_shape', '3d').fallbackFrom, null);

    for (const id of FORMATION_IDS) {
        for (const medium of ['2d', '3d']) {
            const resolved = resolveFormationForMedium(id, medium);
            assert.ok(resolved.formation.media.includes(medium));
            if (resolved.fallbackFrom) assert.equal(resolved.fallbackFrom, id);
        }
    }
});

test('placeFormation rebases poses onto a scene anchor without changing spacing', () => {
    const formation = getFormation('duo_side_by_side');
    const stayed = placeFormation(formation, { x: 0, y: 0, z: 0, yaw: 0 });
    assert.deepEqual(stayed.slots[0].position, formation.slots[0].position);
    assert.equal(stayed.slots[0].yaw, formation.slots[0].yaw);

    const anchor = { x: 10, y: 1, z: -3, yaw: 90 };
    const placed = placeFormation(formation, anchor);
    const left = formation.slots[0];
    const radians = anchor.yaw * Math.PI / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    assertClose(placed.slots[0].position.x, anchor.x + left.position.x * cos + left.position.z * sin);
    assertClose(placed.slots[0].position.y, anchor.y);
    assertClose(placed.slots[0].position.z, anchor.z - left.position.x * sin + left.position.z * cos);
    assertClose(placed.slots[0].yaw, left.yaw + anchor.yaw);
    assertClose(distance(placed.slots[0], placed.slots[1]), FORMATION_SPACING.duoSideBySideMeters);
    assert.equal(formation.slots[0].position.x < 0, true);
});

test('unknown formations and mediums are rejected', () => {
    assert.throws(() => getFormation('line'), /Unknown formation/);
    assert.throws(() => resolveFormationForMedium('single', 'vr'), /Unknown medium/);
    assert.equal(getFormation('DUO-FACE-TO-FACE').id, 'duo_face_to_face');
});
