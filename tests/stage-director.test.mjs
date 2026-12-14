import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATION_CAMERA } from '../stage-formation.js';
import { cameraFeaturingSpeaker, selectStaging } from '../stage-director.js';
import { getFormation } from '../stage-formation.js';

test('one actor is always the single, with the telephoto as the opening camera', () => {
    for (const relationship of ['talking', 'front_back', 'one_vs_two', 'address_camera', '']) {
        for (const medium of ['3d', '2d']) {
            const staging = selectStaging({ medium, actorCount: 1, relationship });
            assert.equal(staging.ok, true);
            assert.equal(staging.formationId, 'single');
            assert.equal(staging.cameraId, 'telephoto_closeup');
            assert.equal(staging.fallbackFrom, null);
            assert.equal(staging.formationChanged, true);
        }
    }
});

test('two actors pick side by side, face to face, or front-back from the relationship', () => {
    const side = selectStaging({ medium: '3d', actorCount: 2, relationship: 'producer' });
    assert.equal(side.formationId, 'duo_side_by_side');
    assert.equal(side.cameraId, 'dual_medium');
    assert.equal(side.relationship, 'address_camera');
    assert.equal(selectStaging({ medium: '2d', actorCount: 2 }).formationId, 'duo_side_by_side');

    const talking = selectStaging({ medium: '3D', actorCount: 2, relationship: 'each other' });
    assert.equal(talking.formationId, 'duo_face_to_face');
    assert.equal(talking.cameraId, 'ots_on_left_medium');
    assert.equal(talking.fallbackFrom, null);

    const flatTalking = selectStaging({ medium: '2d', actorCount: 2, relationship: 'talking' });
    assert.equal(flatTalking.formationId, 'duo_staggered');
    assert.equal(flatTalking.fallbackFrom, 'duo_face_to_face');
    assert.equal(flatTalking.cameraId, 'depth_dual_medium');

    const depth = selectStaging({ medium: '3d', actorCount: 2, relationship: 'front-back' });
    assert.equal(depth.formationId, 'duo_front_back');
    assert.equal(depth.cameraId, 'depth_two_shot');

    const flatDepth = selectStaging({ medium: '2d', actorCount: 2, relationship: 'front_back' });
    assert.equal(flatDepth.formationId, 'duo_staggered');
    assert.equal(flatDepth.fallbackFrom, 'duo_front_back');
});

test('three actors pick the circle, the V, or one-versus-two', () => {
    const circle = selectStaging({ medium: '3d', actorCount: 3, relationship: 'conversation' });
    assert.equal(circle.formationId, 'trio_circle');
    assert.equal(circle.cameraId, 'trio_wide');
    assert.equal(circle.fallbackFrom, null);

    const flat = selectStaging({ medium: '2d', actorCount: 3 });
    assert.equal(flat.formationId, 'trio_v_shape');
    assert.equal(flat.variant, 'one_front');
    assert.equal(flat.fallbackFrom, 'trio_circle');
    assert.equal(flat.cameraId, 'trio_front_wide');

    const versus = selectStaging({ medium: '3d', actorCount: 3, relationship: '1v2' });
    assert.equal(versus.formationId, 'trio_one_vs_two');
    assert.equal(versus.cameraId, 'ots_on_pair');
    assert.equal(versus.relationship, 'one_vs_two');

    const flatVersus = selectStaging({ medium: '2d', actorCount: 3, relationship: 'one vs two' });
    assert.equal(flatVersus.formationId, 'trio_v_shape');
    assert.equal(flatVersus.fallbackFrom, 'trio_one_vs_two');

    const present = selectStaging({ medium: '2d', actorCount: 3, relationship: 'address_camera' });
    assert.equal(present.formationId, 'trio_v_shape');
    assert.equal(present.fallbackFrom, null);

    const presentOnStage = selectStaging({ medium: '3d', actorCount: 3, relationship: 'to camera' });
    assert.equal(presentOnStage.formationId, 'trio_v_shape');
    assert.equal(presentOnStage.fallbackFrom, null);
});

test('a speaker change keeps the formation and switches the camera', () => {
    const opened = selectStaging({
        medium: '3d',
        actorCount: 2,
        relationship: 'talking',
        speaker: 'left',
    });
    assert.equal(opened.cameraId, 'ots_on_left_medium');
    assert.equal(opened.speakerChanged, false);

    const reverse = selectStaging({
        medium: '3d',
        actorCount: 2,
        relationship: 'talking',
        formation: opened.formationId,
        camera: opened.cameraId,
        speaker: 'right',
        previousSpeaker: 'left',
    });
    assert.equal(reverse.formationId, 'duo_face_to_face');
    assert.equal(reverse.formationChanged, false);
    assert.equal(reverse.speakerChanged, true);
    assert.equal(reverse.cameraId, 'ots_on_right_medium');
    assert.equal(reverse.camera.size, opened.camera.size);

    const close = selectStaging({
        medium: '3d',
        actorCount: 2,
        formation: 'duo_face_to_face',
        camera: 'ots_on_left_close',
        speaker: 1,
        previousSpeaker: 0,
    });
    assert.equal(close.formationId, 'duo_face_to_face');
    assert.equal(close.relationship, null);
    assert.equal(close.cameraId, 'ots_on_right_close');
    assert.equal(close.camera.subjectSlot, 'right');
});

test('a speaker change cuts to that actor inside the current formation', () => {
    const side = selectStaging({
        medium: '2d',
        actorCount: 2,
        relationship: 'address_camera',
        formation: 'duo_side_by_side',
        camera: 'dual_medium',
        speaker: 'right',
        previousSpeaker: 'left',
    });
    assert.equal(side.formationChanged, false);
    assert.equal(side.cameraId, 'telephoto_closeup_right');
    assert.equal(side.camera.dof.intent, 'background_blur');

    const circle = selectStaging({
        medium: '3d',
        actorCount: 3,
        relationship: 'talking',
        formation: 'trio_circle',
        camera: 'trio_wide',
        speaker: 'right',
        previousSpeaker: 'front',
    });
    assert.equal(circle.formationId, 'trio_circle');
    assert.equal(circle.cameraId, 'orbit_ots_on_right');

    const staggered = selectStaging({
        medium: '2d',
        actorCount: 2,
        relationship: 'talking',
        formation: 'duo_face_to_face',
        camera: 'ots_on_left_medium',
        speaker: 'right',
        previousSpeaker: 'left',
    });
    assert.equal(staggered.formationId, 'duo_staggered');
    assert.equal(staggered.formationChanged, false);
    assert.equal(staggered.fallbackFrom, 'duo_face_to_face');
    assert.equal(staggered.cameraId, 'fake_ots_on_right_back');
    assert.ok(Math.abs(staggered.camera.orbitYawDegrees) <= FORMATION_CAMERA.fakeOtsYawLimitDegrees);

    const versus = selectStaging({
        medium: '3d',
        actorCount: 3,
        relationship: 'one_vs_two',
        formation: 'trio_one_vs_two',
        camera: 'ots_on_pair',
        speaker: 'single',
        previousSpeaker: 'pair_left',
    });
    assert.equal(versus.formationChanged, false);
    assert.equal(versus.cameraId, 'between_pair_to_single');
    assert.equal(versus.camera.family, 'between_pair');

    const pair = selectStaging({
        medium: '3d',
        actorCount: 3,
        formation: 'trio_one_vs_two',
        camera: versus.cameraId,
        speaker: 'pair_right',
        previousSpeaker: 'single',
    });
    assert.equal(pair.formationId, 'trio_one_vs_two');
    assert.equal(pair.cameraId, 'ots_on_pair_right');

    const depth = selectStaging({
        medium: '3d',
        actorCount: 2,
        relationship: 'front_back',
        formation: 'duo_front_back',
        camera: 'depth_two_shot',
        speaker: 'front',
        previousSpeaker: 'back',
    });
    assert.equal(depth.formationChanged, false);
    assert.equal(depth.cameraId, 'telephoto_closeup_front');

    const v = selectStaging({
        medium: '2d',
        actorCount: 3,
        formation: 'trio_v_shape',
        camera: 'trio_front_wide',
        speaker: 'back_left',
        previousSpeaker: 'front',
        variant: 'one_front',
    });
    assert.equal(v.formationId, 'trio_v_shape');
    assert.equal(v.cameraId, 'telephoto_closeup_back_left');
    assert.equal(v.camera.dof.intent, 'background_blur');
});

test('the same speaker keeps the current camera', () => {
    const held = selectStaging({
        medium: '3d',
        actorCount: 1,
        formation: 'single',
        camera: 'side_half_body',
        speaker: 'center',
        previousSpeaker: 'center',
    });
    assert.equal(held.formationChanged, false);
    assert.equal(held.speakerChanged, false);
    assert.equal(held.cameraChanged, false);
    assert.equal(held.cameraId, 'side_half_body');
});

test('count and relationship changes select a new formation and its default camera', () => {
    const relationship = selectStaging({
        medium: '3d',
        actorCount: 2,
        relationship: 'talking',
        formation: 'duo_side_by_side',
        camera: 'telephoto_closeup_left',
        speaker: 'right',
        previousSpeaker: 'left',
    });
    assert.equal(relationship.formationId, 'duo_face_to_face');
    assert.equal(relationship.formationChanged, true);
    assert.equal(relationship.speakerChanged, false);
    assert.equal(relationship.cameraId, 'ots_on_left_medium');

    const count = selectStaging({
        medium: '3d',
        actorCount: 1,
        formation: 'duo_face_to_face',
        camera: 'ots_on_left_medium',
        speaker: 'center',
        previousSpeaker: 'left',
    });
    assert.equal(count.formationId, 'single');
    assert.equal(count.formationChanged, true);
    assert.equal(count.cameraId, 'telephoto_closeup');

    const v = selectStaging({
        medium: '2d',
        actorCount: 3,
        relationship: 'talking',
        variant: '2 front 1 back',
    });
    assert.equal(v.formationId, 'trio_v_shape');
    assert.equal(v.variant, 'two_front');
    assert.ok(v.formation.slots.some(entry => entry.id === 'front_left'));
});

test('invalid medium and actor count do not invent a formation', () => {
    assert.equal(selectStaging({ medium: 'vr', actorCount: 2 }).reason, 'medium');
    assert.equal(selectStaging({ medium: '3d', actorCount: 0 }).reason, 'actor-count');
    assert.equal(selectStaging({ medium: '3d', actorCount: 4 }).reason, 'actor-count');
    assert.equal(selectStaging({ actorCount: 2 }).ok, false);
    const ignored = selectStaging({
        medium: '3d',
        actorCount: 2,
        relationship: 'talking',
        formation: 'not-a-formation',
    });
    assert.equal(ignored.formationId, 'duo_face_to_face');
    assert.equal(ignored.formationChanged, true);
});

test('a slot-based camera from the script is turned toward whoever speaks', () => {
    const trio = getFormation('trio_circle');
    const camera = id => trio.cameras.find(entry => entry.id === id);
    // Close on the left slot while the front slot speaks → same kind of shot on the front slot.
    assert.equal(cameraFeaturingSpeaker(trio, camera('between_two_to_left'), 'front').id, 'between_two_to_front');
    assert.equal(cameraFeaturingSpeaker(trio, camera('orbit_ots_on_right'), 'left').id, 'orbit_ots_on_left');
    // The speaker only as a blurred shoulder → a shot that features her.
    assert.equal(cameraFeaturingSpeaker(trio, camera('ots_over_front_to_pair'), 'front').subjectSlot, 'front');
    // Already on the speaker, a wide, or a pair shot that includes her: unchanged.
    assert.equal(cameraFeaturingSpeaker(trio, camera('between_two_to_left'), 'left').id, 'between_two_to_left');
    assert.equal(cameraFeaturingSpeaker(trio, camera('trio_wide'), 'left').id, 'trio_wide');
    assert.equal(cameraFeaturingSpeaker(trio, camera('ots_over_front_to_pair'), 'left').id, 'ots_over_front_to_pair');
    // No speaker (narration): unchanged.
    assert.equal(cameraFeaturingSpeaker(trio, camera('between_two_to_left'), null).id, 'between_two_to_left');
    // Two actors: close OTS on the other one becomes the speaker's close OTS.
    const duo = getFormation('duo_face_to_face');
    const left = duo.cameras.find(entry => entry.id === 'ots_on_left_close');
    const turned = cameraFeaturingSpeaker(duo, left, duo.slots.find(slot => slot.id !== left.subjectSlot).id);
    assert.notEqual(turned.subjectSlot, left.subjectSlot);
    assert.equal(turned.size, left.size);
});
