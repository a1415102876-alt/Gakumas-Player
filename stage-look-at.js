// Layered look-at, in degrees. This does not rotate a model.
//
// StageAttentionController still yaws the whole model root (about ±26°). A later
// pass can call solveLayeredLookAt with the other actor's position and apply
// `body` as a small root yaw, leaving `head` and `eye` for a rig. No bone names
// are assumed here. See the hookup note in stage-director.js.
//
// Yaw is atan2(x, z): 0 looks along +Z, positive yaw turns toward +X.
// Pitch is positive upward. Contributions are offsets from the actor's current
// facing, and a later rig adds them (total = eye + head + body).

/** Eyes alone cover yaw inside this many degrees of the current facing. */
export const EYE_YAW_COMFORT_DEGREES = 12;
/** Eyes alone cover pitch inside this many degrees of level gaze. */
export const EYE_PITCH_COMFORT_DEGREES = 8;
/** Head yaw past the eye comfort edge, relative to the body. */
export const HEAD_YAW_LIMIT_DEGREES = 40;
/** Head pitch past the eye comfort edge, relative to the body. */
export const HEAD_PITCH_LIMIT_DEGREES = 24;
/** Slight shoulder / body yaw once the head is at its limit. */
export const BODY_YAW_FOLLOW_DEGREES = 10;
/** Slight body pitch once the head is at its limit. */
export const BODY_PITCH_FOLLOW_DEGREES = 4;

/** Named comfort ranges. Override per call, or edit these constants. */
export const LOOK_AT_COMFORT = Object.freeze({
    eyeYawDegrees: EYE_YAW_COMFORT_DEGREES,
    eyePitchDegrees: EYE_PITCH_COMFORT_DEGREES,
    headYawDegrees: HEAD_YAW_LIMIT_DEGREES,
    headPitchDegrees: HEAD_PITCH_LIMIT_DEGREES,
    bodyYawDegrees: BODY_YAW_FOLLOW_DEGREES,
    bodyPitchDegrees: BODY_PITCH_FOLLOW_DEGREES,
});

/** Wrap degrees into (-180, 180]. Non-finite input becomes 0. */
export function wrapDegrees(degrees) {
    if (!Number.isFinite(degrees)) return 0;
    let value = degrees % 360;
    if (value > 180) value -= 360;
    if (value <= -180) value += 360;
    return value;
}

function radiansToDegrees(radians) {
    return radians * 180 / Math.PI;
}

/**
 * Direction from `origin` to `target`, in degrees.
 * A coincident pair returns yaw 0, pitch 0.
 * @param {{ x?: number, y?: number, z?: number }} [origin]
 * @param {{ x?: number, y?: number, z?: number }} target
 */
export function lookDirection(origin = {}, target = {}) {
    const x = (Number(target.x) || 0) - (Number(origin.x) || 0);
    const y = (Number(target.y) || 0) - (Number(origin.y) || 0);
    const z = (Number(target.z) || 0) - (Number(origin.z) || 0);
    const horizontal = Math.hypot(x, z);
    if (horizontal === 0 && y === 0) return { yaw: 0, pitch: 0 };
    return {
        yaw: wrapDegrees(radiansToDegrees(Math.atan2(x, z))),
        pitch: wrapDegrees(radiansToDegrees(Math.atan2(y, horizontal))),
    };
}

function axisLimit(comfort, key) {
    const value = comfort?.[key];
    return Number.isFinite(value) ? Math.max(0, value) : LOOK_AT_COMFORT[key];
}

/**
 * Split one axis. Eyes take the offset while it stays inside the comfort
 * range. Past that, the head turns by the overflow so the eyes sit on the
 * comfort boundary. The body stays at 0 until the head limit is exhausted,
 * then adds only the leftover, capped by the slight-follow limit.
 */
function splitAxis(desired, eyeLimit, headLimit, bodyLimit) {
    const sign = Math.sign(desired) || 0;
    const magnitude = Math.abs(desired);
    if (magnitude <= eyeLimit) {
        return { eye: desired, head: 0, body: 0, reached: magnitude };
    }
    const pastEyes = magnitude - eyeLimit;
    if (pastEyes <= headLimit) {
        return { eye: sign * eyeLimit, head: sign * pastEyes, body: 0, reached: magnitude };
    }
    const body = Math.min(bodyLimit, pastEyes - headLimit);
    return {
        eye: sign * eyeLimit,
        head: sign * headLimit,
        body: sign * body,
        reached: eyeLimit + headLimit + body,
    };
}

function packAxis(split) {
    const total = split.eye + split.head + split.body;
    return { eye: split.eye, head: split.head, body: split.body, total };
}

/**
 * Solve a layered look-at.
 *
 * Pass either absolute `targetYaw` / `targetPitch`, or a `target` position
 * (and optional `origin`). `facingYaw` / `facingPitch` are the actor's current
 * facing in that same space. For a target already expressed in the actor's
 * local frame, leave the facing at 0.
 *
 * Yaw and pitch are solved independently. `clamped` is true when the body
 * follow still cannot cover the target; eyes stay inside the comfort range
 * either way.
 *
 * @param {{
 *   facingYaw?: number,
 *   facingPitch?: number,
 *   targetYaw?: number,
 *   targetPitch?: number,
 *   origin?: { x?: number, y?: number, z?: number },
 *   target?: { x?: number, y?: number, z?: number },
 * }} [input]
 * @param {Partial<typeof LOOK_AT_COMFORT>} [comfort]
 */
export function solveLayeredLookAt(input = {}, comfort) {
    const facingYaw = Number.isFinite(input.facingYaw) ? input.facingYaw : 0;
    const facingPitch = Number.isFinite(input.facingPitch) ? input.facingPitch : 0;
    const direction = input.target && typeof input.target === 'object'
        ? lookDirection(input.origin, input.target)
        : {
            yaw: Number.isFinite(input.targetYaw) ? input.targetYaw : 0,
            pitch: Number.isFinite(input.targetPitch) ? input.targetPitch : 0,
        };
    const yawOffset = wrapDegrees(direction.yaw - facingYaw);
    const pitchOffset = wrapDegrees(direction.pitch - facingPitch);
    const ranges = comfort ? {
        eyeYawDegrees: axisLimit(comfort, 'eyeYawDegrees'),
        eyePitchDegrees: axisLimit(comfort, 'eyePitchDegrees'),
        headYawDegrees: axisLimit(comfort, 'headYawDegrees'),
        headPitchDegrees: axisLimit(comfort, 'headPitchDegrees'),
        bodyYawDegrees: axisLimit(comfort, 'bodyYawDegrees'),
        bodyPitchDegrees: axisLimit(comfort, 'bodyPitchDegrees'),
    } : LOOK_AT_COMFORT;
    const yaw = splitAxis(yawOffset, ranges.eyeYawDegrees, ranges.headYawDegrees, ranges.bodyYawDegrees);
    const pitch = splitAxis(pitchOffset, ranges.eyePitchDegrees, ranges.headPitchDegrees, ranges.bodyPitchDegrees);
    return {
        units: 'deg',
        yaw: packAxis(yaw),
        pitch: packAxis(pitch),
        clamped: yaw.reached + 1e-9 < Math.abs(yawOffset) || pitch.reached + 1e-9 < Math.abs(pitchOffset),
        desired: { yaw: yawOffset, pitch: pitchOffset },
    };
}
