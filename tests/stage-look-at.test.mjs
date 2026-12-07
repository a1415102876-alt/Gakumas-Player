import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BODY_PITCH_FOLLOW_DEGREES,
    BODY_YAW_FOLLOW_DEGREES,
    EYE_PITCH_COMFORT_DEGREES,
    EYE_YAW_COMFORT_DEGREES,
    HEAD_PITCH_LIMIT_DEGREES,
    HEAD_YAW_LIMIT_DEGREES,
    LOOK_AT_COMFORT,
    lookDirection,
    solveLayeredLookAt,
    wrapDegrees,
} from '../stage-look-at.js';

function assertClose(actual, expected, epsilon = 1e-6) {
    assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} is not within ${epsilon} of ${expected}`);
}

test('comfort constants are the tunable ranges the solver reads', () => {
    assert.equal(LOOK_AT_COMFORT.eyeYawDegrees, EYE_YAW_COMFORT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.eyePitchDegrees, EYE_PITCH_COMFORT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.headYawDegrees, HEAD_YAW_LIMIT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.headPitchDegrees, HEAD_PITCH_LIMIT_DEGREES);
    assert.equal(LOOK_AT_COMFORT.bodyYawDegrees, BODY_YAW_FOLLOW_DEGREES);
    assert.equal(LOOK_AT_COMFORT.bodyPitchDegrees, BODY_PITCH_FOLLOW_DEGREES);
    assert.equal(EYE_YAW_COMFORT_DEGREES, 12);
    assert.equal(EYE_PITCH_COMFORT_DEGREES, 8);
    assert.equal(HEAD_YAW_LIMIT_DEGREES, 40);
    assert.equal(HEAD_PITCH_LIMIT_DEGREES, 24);
    assert.equal(BODY_YAW_FOLLOW_DEGREES, 10);
    assert.equal(BODY_PITCH_FOLLOW_DEGREES, 4);
});

test('a target inside the eye comfort range moves the eyes only', () => {
    const solved = solveLayeredLookAt({ targetYaw: 5, targetPitch: -3 });
    assert.equal(solved.units, 'deg');
    assert.deepEqual(solved.yaw, { eye: 5, head: 0, body: 0, total: 5 });
    assert.deepEqual(solved.pitch, { eye: -3, head: 0, body: 0, total: -3 });
    assert.equal(solved.clamped, false);

    const edge = solveLayeredLookAt({ targetYaw: EYE_YAW_COMFORT_DEGREES, targetPitch: EYE_PITCH_COMFORT_DEGREES });
    assert.deepEqual(edge.yaw, { eye: 12, head: 0, body: 0, total: 12 });
    assert.deepEqual(edge.pitch, { eye: 8, head: 0, body: 0, total: 8 });
    assert.equal(edge.clamped, false);
});

test('past the eye range, the head brings the eyes back to the comfort boundary', () => {
    const solved = solveLayeredLookAt({ targetYaw: 25, targetPitch: 0 });
    assert.deepEqual(solved.yaw, { eye: 12, head: 13, body: 0, total: 25 });
    assert.deepEqual(solved.pitch, { eye: 0, head: 0, body: 0, total: 0 });
    assert.equal(solved.clamped, false);

    const negative = solveLayeredLookAt({ targetYaw: -(EYE_YAW_COMFORT_DEGREES + 5) });
    assert.deepEqual(negative.yaw, { eye: -12, head: -5, body: 0, total: -17 });
    assert.equal(negative.yaw.body, 0);

    const headEdge = solveLayeredLookAt({ targetYaw: EYE_YAW_COMFORT_DEGREES + HEAD_YAW_LIMIT_DEGREES });
    assert.deepEqual(headEdge.yaw, { eye: 12, head: 40, body: 0, total: 52 });
    assert.equal(headEdge.clamped, false);
});

test('the body follows only after the head reaches its limit', () => {
    const solved = solveLayeredLookAt({
        targetYaw: EYE_YAW_COMFORT_DEGREES + HEAD_YAW_LIMIT_DEGREES + 6,
    });
    assert.deepEqual(solved.yaw, { eye: 12, head: 40, body: 6, total: 58 });
    assert.equal(solved.clamped, false);
    assert.ok(solved.yaw.body <= BODY_YAW_FOLLOW_DEGREES);

    const full = solveLayeredLookAt({
        targetYaw: EYE_YAW_COMFORT_DEGREES + HEAD_YAW_LIMIT_DEGREES + BODY_YAW_FOLLOW_DEGREES,
    });
    assert.deepEqual(full.yaw, { eye: 12, head: 40, body: 10, total: 62 });
    assert.equal(full.clamped, false);

    const past = solveLayeredLookAt({ targetYaw: 80 });
    assert.deepEqual(past.yaw, { eye: 12, head: 40, body: 10, total: 62 });
    assert.equal(past.clamped, true);
    assert.equal(past.desired.yaw, 80);
    assert.ok(Math.abs(past.yaw.eye) <= EYE_YAW_COMFORT_DEGREES);
    assert.ok(Math.abs(past.yaw.head) <= HEAD_YAW_LIMIT_DEGREES);
    assert.ok(Math.abs(past.yaw.body) <= BODY_YAW_FOLLOW_DEGREES);
});

test('pitch uses the same cascade, including a slight body follow', () => {
    const eyes = solveLayeredLookAt({ targetPitch: -4 });
    assert.deepEqual(eyes.pitch, { eye: -4, head: 0, body: 0, total: -4 });
    assert.equal(eyes.yaw.body, 0);

    const head = solveLayeredLookAt({ targetPitch: EYE_PITCH_COMFORT_DEGREES + 10 });
    assert.deepEqual(head.pitch, { eye: 8, head: 10, body: 0, total: 18 });

    const body = solveLayeredLookAt({
        targetPitch: EYE_PITCH_COMFORT_DEGREES + HEAD_PITCH_LIMIT_DEGREES + 1,
    });
    assert.deepEqual(body.pitch, { eye: 8, head: 24, body: 1, total: 33 });
    assert.equal(body.clamped, false);

    const past = solveLayeredLookAt({ targetPitch: 90 });
    assert.equal(past.pitch.eye, EYE_PITCH_COMFORT_DEGREES);
    assert.equal(past.pitch.head, HEAD_PITCH_LIMIT_DEGREES);
    assert.equal(past.pitch.body, BODY_PITCH_FOLLOW_DEGREES);
    assert.equal(past.pitch.total, 36);
    assert.equal(past.clamped, true);
});

test('yaw and pitch recruit independently', () => {
    const solved = solveLayeredLookAt({ targetYaw: 5, targetPitch: 20 });
    assert.deepEqual(solved.yaw, { eye: 5, head: 0, body: 0, total: 5 });
    assert.deepEqual(solved.pitch, { eye: 8, head: 12, body: 0, total: 20 });
    assert.equal(solved.clamped, false);
});

test('facing and a world target are measured in the same degrees', () => {
    const local = solveLayeredLookAt({ facingYaw: 20, targetYaw: 25 });
    assert.deepEqual(local.yaw, { eye: 5, head: 0, body: 0, total: 5 });

    const wrapped = solveLayeredLookAt({ facingYaw: 170, targetYaw: -170 });
    assert.equal(wrapped.desired.yaw, 20);
    assert.deepEqual(wrapped.yaw, { eye: 12, head: 8, body: 0, total: 20 });

    assert.equal(wrapDegrees(180), 180);
    assert.equal(wrapDegrees(-180), 180);
    assert.equal(wrapDegrees(190), -170);
    assert.equal(wrapDegrees(-190), 170);

    const ahead = lookDirection({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    assert.deepEqual(ahead, { yaw: 0, pitch: 0 });
    const diagonal = lookDirection(undefined, { x: 1, y: 0, z: 1 });
    assertClose(diagonal.yaw, 45);
    assertClose(diagonal.pitch, 0);

    const fromVector = solveLayeredLookAt({ target: { x: 1, y: 0, z: 1 } });
    assertClose(fromVector.desired.yaw, 45);
    assert.equal(fromVector.yaw.eye, EYE_YAW_COMFORT_DEGREES);
    assertClose(fromVector.yaw.head, 45 - EYE_YAW_COMFORT_DEGREES);
    assert.equal(fromVector.yaw.body, 0);
    assert.equal(fromVector.clamped, false);

    const samePlace = solveLayeredLookAt({ target: { x: 0, y: 0, z: 0 }, origin: { x: 0, y: 0, z: 0 } });
    assert.deepEqual(samePlace.yaw, { eye: 0, head: 0, body: 0, total: 0 });
    assert.equal(samePlace.clamped, false);
});

test('a comfort override replaces the named defaults for that call', () => {
    const solved = solveLayeredLookAt({ targetYaw: 20 }, { eyeYawDegrees: 30 });
    assert.deepEqual(solved.yaw, { eye: 20, head: 0, body: 0, total: 20 });
    const untouched = solveLayeredLookAt({ targetYaw: 20 });
    assert.equal(untouched.yaw.eye, EYE_YAW_COMFORT_DEGREES);
    assert.equal(untouched.yaw.head, 8);
});
