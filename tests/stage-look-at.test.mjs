import test from 'node:test';
import assert from 'node:assert/strict';

import {
    BODY_PITCH_FOLLOW_DEGREES,
    BODY_YAW_FOLLOW_DEGREES,
    CHEST_PITCH_LIMIT_DEGREES,
    CHEST_YAW_LIMIT_DEGREES,
    EYE_PITCH_COMFORT_DEGREES,
    EYE_YAW_COMFORT_DEGREES,
    HEAD_PITCH_LIMIT_DEGREES,
    HEAD_YAW_LIMIT_DEGREES,
    LOOK_AT_COMFORT,
    LOOK_AT_TAU,
    NECK_PITCH_LIMIT_DEGREES,
    NECK_YAW_LIMIT_DEGREES,
    createLookAtState,
    lookDirection,
    solveLayeredLookAt,
    stepLookAtState,
    wrapDegrees,
} from '../stage-look-at.js';

function assertClose(actual, expected, tolerance = 1e-6) {
    assert.ok(
        Math.abs(actual - expected) <= tolerance,
        `expected ${expected} ± ${tolerance}, got ${actual}`,
    );
}

test('anatomical comfort constants are exposed and tunable', () => {
    assert.equal(LOOK_AT_COMFORT.eyeYawDegrees, EYE_YAW_COMFORT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.eyePitchDegrees, EYE_PITCH_COMFORT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.headYawDegrees, HEAD_YAW_LIMIT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.headPitchDegrees, HEAD_PITCH_LIMIT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.neckYawDegrees, NECK_YAW_LIMIT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.neckPitchDegrees, NECK_PITCH_LIMIT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.chestYawDegrees, CHEST_YAW_LIMIT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.chestPitchDegrees, CHEST_PITCH_LIMIT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.bodyYawDegrees, BODY_YAW_FOLLOW_DEGREES);
    assert.equal(LOOK_AT_COMFORT.bodyPitchDegrees, BODY_PITCH_FOLLOW_DEGREES);
});

test('small and medium turns recruit chest, neck, head, and eyes simultaneously with zero error', () => {
    const result = solveLayeredLookAt({ facingYaw: 0, targetYaw: 35, targetPitch: 10 });
    assert.equal(result.clamped, false);
    assert.equal(result.behind, false);
    assert.ok(result.yaw.chest > 0 && result.yaw.chest <= CHEST_YAW_LIMIT_DEGREES);
    assert.ok(result.yaw.neck > 0 && result.yaw.neck <= NECK_YAW_LIMIT_DEGREES);
    assert.ok(result.yaw.head > 0 && result.yaw.head <= HEAD_YAW_LIMIT_DEGREES);
    assert.ok(result.yaw.eye > 0 && result.yaw.eye <= EYE_YAW_COMFORT_DEGREES);
    assert.equal(result.yaw.body, 0);
    assertClose(result.yaw.total, 35);
    assertClose(result.pitch.total, 10);
});

test('negative angles mirror symmetrically across all 5 layers', () => {
    const pos = solveLayeredLookAt({ facingYaw: 0, targetYaw: 42, targetPitch: 14 });
    const neg = solveLayeredLookAt({ facingYaw: 0, targetYaw: -42, targetPitch: -14 });
    for (const layer of ['eye', 'head', 'neck', 'chest', 'body', 'total']) {
        assertClose(neg.yaw[layer], -pos.yaw[layer]);
        assertClose(neg.pitch[layer], -pos.pitch[layer]);
    }
});

test('body root follow engages only after upper body (eye+head+neck+chest) is exhausted', () => {
    const upperMax = EYE_YAW_COMFORT_DEGREES + HEAD_YAW_LIMIT_DEGREES + NECK_YAW_LIMIT_DEGREES + CHEST_YAW_LIMIT_DEGREES;
    const atEdge = solveLayeredLookAt({ facingYaw: 0, targetYaw: upperMax });
    assert.equal(atEdge.yaw.body, 0);
    assert.equal(atEdge.clamped, false);
    assertClose(atEdge.yaw.total, upperMax);

    const pastEdge = solveLayeredLookAt({ facingYaw: 0, targetYaw: upperMax + 6 });
    assertClose(pastEdge.yaw.body, 6);
    assert.equal(pastEdge.clamped, false);
    assertClose(pastEdge.yaw.total, upperMax + 6);

    const clamped = solveLayeredLookAt({ facingYaw: 0, targetYaw: upperMax + BODY_YAW_FOLLOW_DEGREES + 20 });
    assertClose(clamped.yaw.body, BODY_YAW_FOLLOW_DEGREES);
    assert.equal(clamped.clamped, true);
    assertClose(clamped.yaw.total, upperMax + BODY_YAW_FOLLOW_DEGREES);
});

test('targets directly behind the actor softly relax gaze instead of straining backward', () => {
    const behind = solveLayeredLookAt({ facingYaw: 0, targetYaw: 165 });
    assert.equal(behind.behind, true);
    assert.equal(behind.clamped, true);
    assert.equal(behind.yaw.total, 0);
    assert.equal(behind.yaw.head, 0);
    assert.equal(behind.yaw.eye, 0);
});

test('world target direction and facing wrap cleanly across +-180 deg', () => {
    assertClose(wrapDegrees(190), -170);
    assertClose(wrapDegrees(-190), 170);
    const dir = lookDirection({ x: 0, y: 1.4, z: 0 }, { x: 1, y: 1.4, z: 1 });
    assertClose(dir.yaw, 45);
    assertClose(dir.pitch, 0);

    const result = solveLayeredLookAt({
        origin: { x: 0, y: 1.4, z: 0 },
        facingYaw: 170,
        target: { x: -1, y: 1.4, z: -1 }, // -135 deg -> +55 deg from 170
    });
    assertClose(result.desired.yaw, 55);
    assertClose(result.yaw.total, 55);
});

test('comfort override replaces named defaults per call', () => {
    const result = solveLayeredLookAt(
        { facingYaw: 0, targetYaw: 20 },
        { eyeYawDegrees: 5, headYawDegrees: 10, neckYawDegrees: 0, chestYawDegrees: 0, bodyYawDegrees: 0 },
    );
    assertClose(result.yaw.eye, 5);
    assertClose(result.yaw.head, 10);
    assert.equal(result.yaw.neck, 0);
    assert.equal(result.yaw.chest, 0);
    assert.equal(result.clamped, true);
    assertClose(result.yaw.total, 15);
});

test('stepLookAtState implements eye-leads-head exponential damping', () => {
    const target = solveLayeredLookAt({ facingYaw: 0, targetYaw: 40 });
    let state = createLookAtState();
    state = stepLookAtState(state, target, 0.05);

    const eyeFrac = state.yaw.eye / target.yaw.eye;
    const headFrac = state.yaw.head / target.yaw.head;
    const chestFrac = state.yaw.chest / target.yaw.chest;

    assert.ok(LOOK_AT_TAU.eye < LOOK_AT_TAU.head && LOOK_AT_TAU.head < LOOK_AT_TAU.chest);
    assert.ok(eyeFrac > headFrac, `expected eyes (${eyeFrac}) to lead head (${headFrac})`);
    assert.ok(headFrac > chestFrac, `expected head (${headFrac}) to lead chest (${chestFrac})`);

    // Converges cleanly over ~2 seconds
    for (let i = 0; i < 120; i += 1) {
        state = stepLookAtState(state, target, 1 / 60);
    }
    assertClose(state.yaw.total, target.yaw.total, 0.05);
});
