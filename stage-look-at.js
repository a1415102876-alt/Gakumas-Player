// Layered anatomical look-at solver and temporal smoother (degrees, zero Three.js).
//
// Distributes gaze simultaneously across 5 anatomical layers:
//   chest (Spine2) -> neck (Neck) -> head (Head) -> eye (LeftEye/RightEye) -> body (root yaw)
//
// Yaw is atan2(x, z): 0 looks along +Z, positive yaw turns toward +X.
// Pitch is positive upward. All layer outputs are additive offsets from the actor's
// current facing so a rig applies each layer to its corresponding bone and
// total = chest + neck + head + eye + body.

/** Tight anime-iris eye comfort limits so pupils never clip into eyelids/sclera. */
export const EYE_YAW_COMFORT_DEGREES = 8;
export const EYE_PITCH_COMFORT_DEGREES = 6;
/** Head rotation relative to neck. */
export const HEAD_YAW_LIMIT_DEGREES = 26;
export const HEAD_PITCH_LIMIT_DEGREES = 16;
/** Neck shares the head turn so chin/collar never crease. */
export const NECK_YAW_LIMIT_DEGREES = 16;
export const NECK_PITCH_LIMIT_DEGREES = 10;
/** Upper-torso (Spine2) subtle shoulder follow. */
export const CHEST_YAW_LIMIT_DEGREES = 12;
export const CHEST_PITCH_LIMIT_DEGREES = 5;
/** Root/body follow only engaged past upper-body comfort. */
export const BODY_YAW_FOLLOW_DEGREES = 10;
export const BODY_PITCH_FOLLOW_DEGREES = 3;

/** Natural proportional weights before per-layer clamping (sum <= 1; eyes absorb residual). */
export const LOOK_AT_WEIGHTS = Object.freeze({
    chest: 0.18,
    neck: 0.26,
    head: 0.40,
});

/**
 * Conversational gaze between idols: the posture layers (chest + neck + head +
 * body) cover only `share` of the yaw toward the partner, at most `maxDegrees`,
 * and the eyes add up to their comfort limit on top. Anime staging cheats faces
 * toward the lens instead of turning them into profile; full reach (the
 * default) stays for looks into the camera.
 */
export const ACTOR_GAZE_REACH = Object.freeze({
    share: 0.4,
    maxDegrees: 24,
});

/** Eye-leads-head exponential damping time constants (seconds). */
export const LOOK_AT_TAU = Object.freeze({
    eye: 0.055,
    head: 0.18,
    neck: 0.22,
    chest: 0.30,
    body: 0.36,
});

/** Named anatomical limits. Override per call, or edit these constants. */
export const LOOK_AT_COMFORT = Object.freeze({
    eyeYawDegrees: EYE_YAW_COMFORT_DEGREES,
    eyePitchDegrees: EYE_PITCH_COMFORT_DEGREES,
    headYawDegrees: HEAD_YAW_LIMIT_DEGREES,
    headPitchDegrees: HEAD_PITCH_LIMIT_DEGREES,
    neckYawDegrees: NECK_YAW_LIMIT_DEGREES,
    neckPitchDegrees: NECK_PITCH_LIMIT_DEGREES,
    chestYawDegrees: CHEST_YAW_LIMIT_DEGREES,
    chestPitchDegrees: CHEST_PITCH_LIMIT_DEGREES,
    bodyYawDegrees: BODY_YAW_FOLLOW_DEGREES,
    bodyPitchDegrees: BODY_PITCH_FOLLOW_DEGREES,
});

const LAYERS = Object.freeze(['eye', 'head', 'neck', 'chest', 'body']);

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
 * Proportionally distribute `desired` degrees across chest -> neck -> head -> eye -> body.
 *
 * 1. Chest, neck, and head take smooth proportional shares simultaneously so even
 *    small turns look organic rather than pinning the eyes to a hard edge.
 * 2. Eyes absorb the exact remaining residual up to `eyeLimit`.
 * 3. Any remaining overflow spills smoothly into remaining capacity of
 *    head -> neck -> chest -> body so total matches `desired` whenever reachable.
 */
function distributeAxis(desired, limits, reach = null) {
    const sign = Math.sign(desired) || 0;
    const magnitude = Math.abs(desired);
    if (magnitude <= 1e-9) {
        return { eye: 0, head: 0, neck: 0, chest: 0, body: 0, reached: 0 };
    }
    if (reach) return distributePartialAxis(sign, magnitude, limits, reach);

    // Gentle ramp for chest/neck on tiny micro-glances (< 4 deg) so micro-saccades
    // stay mostly in eyes + subtle head nod.
    const torsoRamp = Math.min(1, magnitude / 6);
    let chest = Math.min(limits.chest, magnitude * LOOK_AT_WEIGHTS.chest * torsoRamp);
    let neck = Math.min(limits.neck, magnitude * LOOK_AT_WEIGHTS.neck * (0.5 + 0.5 * torsoRamp));
    let head = Math.min(limits.head, magnitude * LOOK_AT_WEIGHTS.head);
    let eye = 0;
    let body = 0;

    let remaining = Math.max(0, magnitude - (chest + neck + head));

    // Eyes take up to their comfort limit first.
    const eyeAdd = Math.min(limits.eye, remaining);
    eye += eyeAdd;
    remaining -= eyeAdd;

    // Spill any remaining angle into spare capacity: head -> neck -> chest -> body.
    if (remaining > 1e-9) {
        const headSpare = Math.min(Math.max(0, limits.head - head), remaining);
        head += headSpare;
        remaining -= headSpare;
    }
    if (remaining > 1e-9) {
        const neckSpare = Math.min(Math.max(0, limits.neck - neck), remaining);
        neck += neckSpare;
        remaining -= neckSpare;
    }
    if (remaining > 1e-9) {
        const chestSpare = Math.min(Math.max(0, limits.chest - chest), remaining);
        chest += chestSpare;
        remaining -= chestSpare;
    }
    if (remaining > 1e-9) {
        const bodyAdd = Math.min(limits.body, remaining);
        body += bodyAdd;
        remaining -= bodyAdd;
    }

    const reached = eye + head + neck + chest + body;
    return {
        eye: sign * eye,
        head: sign * head,
        neck: sign * neck,
        chest: sign * chest,
        body: sign * body,
        reached,
    };
}

function normalizedReach(reach) {
    if (!reach || typeof reach !== 'object') return null;
    const share = Number.isFinite(reach.share) ? Math.min(1, Math.max(0, reach.share)) : 1;
    const maxDegrees = Number.isFinite(reach.maxDegrees) ? Math.max(0, reach.maxDegrees) : Infinity;
    if (share >= 1 && maxDegrees === Infinity) return null;
    return { share, maxDegrees };
}

/**
 * Partial-reach split: posture (chest/neck/head, spilling into body only when
 * those layers clip) turns `min(magnitude * share, maxDegrees)`, split by
 * LOOK_AT_WEIGHTS; eyes add up to their limit beyond the posture.
 */
function distributePartialAxis(sign, magnitude, limits, reach) {
    const posture = Math.min(magnitude * reach.share, reach.maxDegrees);
    const weightSum = LOOK_AT_WEIGHTS.chest + LOOK_AT_WEIGHTS.neck + LOOK_AT_WEIGHTS.head;
    let chest = Math.min(limits.chest, posture * LOOK_AT_WEIGHTS.chest / weightSum);
    let neck = Math.min(limits.neck, posture * LOOK_AT_WEIGHTS.neck / weightSum);
    let head = Math.min(limits.head, posture * LOOK_AT_WEIGHTS.head / weightSum);
    let body = 0;
    let short = Math.max(0, posture - (chest + neck + head));
    for (const layer of ['head', 'neck', 'chest', 'body']) {
        if (short <= 1e-9) break;
        const current = { head, neck, chest, body }[layer];
        const add = Math.min(Math.max(0, limits[layer] - current), short);
        if (layer === 'head') head += add;
        else if (layer === 'neck') neck += add;
        else if (layer === 'chest') chest += add;
        else body += add;
        short -= add;
    }
    const turned = chest + neck + head + body;
    const eye = Math.min(limits.eye, Math.max(0, magnitude - turned));
    return {
        eye: sign * eye,
        head: sign * head,
        neck: sign * neck,
        chest: sign * chest,
        body: sign * body,
        reached: turned + eye,
    };
}

function packAxis(split) {
    const total = split.eye + split.head + split.neck + split.chest + split.body;
    return {
        eye: split.eye,
        head: split.head,
        neck: split.neck,
        chest: split.chest,
        body: split.body,
        total,
    };
}

/**
 * Solve a natural 5-layer anatomical look-at.
 *
 * Pass either absolute `targetYaw` / `targetPitch`, or a `target` position
 * (and optional `origin`). `facingYaw` / `facingPitch` are the actor's current
 * facing in that same space.
 *
 * @param {{
 *   facingYaw?: number,
 *   facingPitch?: number,
 *   targetYaw?: number,
 *   targetPitch?: number,
 *   origin?: { x?: number, y?: number, z?: number },
 *   target?: { x?: number, y?: number, z?: number },
 *   behindThresholdDegrees?: number,
 *   yawReach?: { share?: number, maxDegrees?: number },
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
    const rawYawOffset = wrapDegrees(direction.yaw - facingYaw);
    const rawPitchOffset = wrapDegrees(direction.pitch - facingPitch);

    // If the target is almost directly behind the actor (> 135 deg), softly relax gaze
    // toward neutral rather than straining neck/eyes backward awkwardly.
    const behindThreshold = Number.isFinite(input.behindThresholdDegrees) ? input.behindThresholdDegrees : 135;
    const behind = Math.abs(rawYawOffset) > behindThreshold;
    const yawOffset = behind ? 0 : rawYawOffset;
    const pitchOffset = behind ? 0 : rawPitchOffset;

    const ranges = comfort ? {
        eyeYawDegrees: axisLimit(comfort, 'eyeYawDegrees'),
        eyePitchDegrees: axisLimit(comfort, 'eyePitchDegrees'),
        headYawDegrees: axisLimit(comfort, 'headYawDegrees'),
        headPitchDegrees: axisLimit(comfort, 'headPitchDegrees'),
        neckYawDegrees: axisLimit(comfort, 'neckYawDegrees'),
        neckPitchDegrees: axisLimit(comfort, 'neckPitchDegrees'),
        chestYawDegrees: axisLimit(comfort, 'chestYawDegrees'),
        chestPitchDegrees: axisLimit(comfort, 'chestPitchDegrees'),
        bodyYawDegrees: axisLimit(comfort, 'bodyYawDegrees'),
        bodyPitchDegrees: axisLimit(comfort, 'bodyPitchDegrees'),
    } : LOOK_AT_COMFORT;

    const yaw = distributeAxis(yawOffset, {
        eye: ranges.eyeYawDegrees,
        head: ranges.headYawDegrees,
        neck: ranges.neckYawDegrees,
        chest: ranges.chestYawDegrees,
        body: ranges.bodyYawDegrees,
    }, normalizedReach(input.yawReach));
    const pitch = distributeAxis(pitchOffset, {
        eye: ranges.eyePitchDegrees,
        head: ranges.headPitchDegrees,
        neck: ranges.neckPitchDegrees,
        chest: ranges.chestPitchDegrees,
        body: ranges.bodyPitchDegrees,
    });

    return {
        units: 'deg',
        yaw: packAxis(yaw),
        pitch: packAxis(pitch),
        clamped: behind || yaw.reached + 1e-9 < Math.abs(yawOffset) || pitch.reached + 1e-9 < Math.abs(pitchOffset),
        behind,
        desired: { yaw: rawYawOffset, pitch: rawPitchOffset },
    };
}

/** Create a zeroed temporal smoother state matching solveLayeredLookAt's axis layout. */
export function createLookAtState() {
    return {
        yaw: { eye: 0, head: 0, neck: 0, chest: 0, body: 0, total: 0 },
        pitch: { eye: 0, head: 0, neck: 0, chest: 0, body: 0, total: 0 },
    };
}

/**
 * Advance a temporal look-at state toward `targetLook` by `dt` seconds using
 * eye-leads-head exponential damping (frame-rate independent).
 */
export function stepLookAtState(state, targetLook, dt = 1 / 60, tau = LOOK_AT_TAU) {
    const current = state || createLookAtState();
    const goal = targetLook || createLookAtState();
    const step = Math.min(Math.max(Number(dt) || 0, 0), 0.25);
    const next = createLookAtState();

    for (const axis of ['yaw', 'pitch']) {
        let total = 0;
        for (const layer of LAYERS) {
            const cur = Number(current[axis]?.[layer]) || 0;
            const tgt = Number(goal[axis]?.[layer]) || 0;
            const t = Number(tau?.[layer]) || LOOK_AT_TAU[layer];
            const alpha = step <= 0 ? 0 : (t <= 1e-5 ? 1 : 1 - Math.exp(-step / t));
            const val = cur + (tgt - cur) * alpha;
            next[axis][layer] = Math.abs(val) < 1e-4 && Math.abs(tgt) < 1e-4 ? 0 : val;
            total += next[axis][layer];
        }
        next[axis].total = total;
    }
    return next;
}
