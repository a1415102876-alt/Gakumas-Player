// Room-aware guard for Staging v2 formation cameras.
//
// Formation cameras stand at a fixed distance along the formation axis and do
// not know the room. In cramped 3D rooms (e.g. the sandbox Home classroom, whose
// TV sits ~1.8 m in front of the calibrated actor station) that distance can put
// the lens behind scene geometry, so the frame shows the back of the TV instead
// of the idol. Each beat checks the line of sight from every actor's head to the
// camera; when the room blocks it, a single actor returns to the scene's
// calibrated layout camera (the original Beat framing), and groups pull the lens
// in toward the target until the line clears.
//
// Pure helpers: the caller supplies `raycast(origin, direction, far)` returning
// the nearest blocking hit distance (or null), all in the same world units.

const DEFAULT_MIN_PULL = 0.35;

function vec(point) {
    if (Array.isArray(point)) return { x: Number(point[0]) || 0, y: Number(point[1]) || 0, z: Number(point[2]) || 0 };
    return { x: Number(point?.x) || 0, y: Number(point?.y) || 0, z: Number(point?.z) || 0 };
}

/**
 * Check every head -> camera segment. Returns `{ blocked, minFraction }` where
 * minFraction is the smallest hit distance / segment length among blocked rays.
 */
export function cameraLineOfSight(raycast, heads, cameraPosition, { epsilon = 0 } = {}) {
    if (typeof raycast !== 'function' || !heads?.length || !cameraPosition) return { blocked: false, minFraction: 1 };
    const cam = vec(cameraPosition);
    let blocked = false;
    let minFraction = 1;
    for (const headPoint of heads) {
        const head = vec(headPoint);
        const dx = cam.x - head.x;
        const dy = cam.y - head.y;
        const dz = cam.z - head.z;
        const length = Math.hypot(dx, dy, dz);
        if (!(length > 1e-6)) continue;
        const hit = raycast(head, { x: dx / length, y: dy / length, z: dz / length }, length);
        if (Number.isFinite(hit) && hit >= 0 && hit < length - epsilon) {
            blocked = true;
            minFraction = Math.min(minFraction, hit / length);
        }
    }
    return { blocked, minFraction };
}

/** Formation-style camera pose (x/y/z, yaw/pitch, target, fov) from a stage cameraView(). */
export function cameraPoseFromView(view, focusPoint = null) {
    if (!view?.position || !view?.target) return null;
    const position = vec(view.position);
    const target = vec(view.target);
    const dx = target.x - position.x;
    const dy = target.y - position.y;
    const dz = target.z - position.z;
    const horizontal = Math.hypot(dx, dz) || 1;
    const focus = focusPoint ? vec(focusPoint) : target;
    return {
        ...position,
        yaw: Math.atan2(dx, dz) * 180 / Math.PI,
        pitch: Math.atan2(dy, horizontal) * 180 / Math.PI,
        target,
        fov: Number(view.fov) > 0 ? Number(view.fov) : null,
        focusDistance: Math.hypot(focus.x - position.x, focus.y - position.y, focus.z - position.z),
    };
}

/** Move the camera toward its target: fraction 1 keeps the pose, 0 lands on the target. */
export function pullCameraPose(pose, fraction) {
    if (!pose?.target) return pose;
    const k = Math.min(1, Math.max(0, Number(fraction)));
    const target = vec(pose.target);
    const moved = {
        x: target.x + (pose.x - target.x) * k,
        y: target.y + (pose.y - target.y) * k,
        z: target.z + (pose.z - target.z) * k,
    };
    const focusDistance = Number(pose.focusDistance) > 0 ? Number(pose.focusDistance) * k : pose.focusDistance;
    return { ...pose, ...moved, focusDistance };
}

/**
 * Keep the formation pose when its line of sight is clear. Otherwise:
 *  - single actor: the room's calibrated layout camera (`roomView`);
 *  - groups: pull the lens toward the target in front of the first hit, and
 *    fall back to the room camera when that still does not clear.
 * Returns `{ pose, reason }` with reason 'clear' | 'room' | 'pulled' | 'blocked' | 'unchecked'.
 */
export function resolveUnblockedCameraPose({
    pose,
    heads,
    raycast,
    roomView = null,
    single = false,
    margin = 0,
    minPull = DEFAULT_MIN_PULL,
} = {}) {
    if (!pose || typeof raycast !== 'function' || !heads?.length) return { pose, reason: 'unchecked' };
    const sight = cameraLineOfSight(raycast, heads, pose);
    if (!sight.blocked) return { pose, reason: 'clear' };
    const roomPose = roomView ? cameraPoseFromView(roomView, single ? heads[0] : null) : null;
    if (single && roomPose) return { pose: roomPose, reason: 'room' };
    const distance = Math.hypot(pose.x - vec(pose.target).x, pose.y - vec(pose.target).y, pose.z - vec(pose.target).z);
    const marginFraction = distance > 0 ? Math.max(0, Number(margin) || 0) / distance : 0;
    const pull = sight.minFraction - marginFraction;
    if (pull >= minPull) {
        const pulled = pullCameraPose(pose, pull);
        if (!cameraLineOfSight(raycast, heads, pulled).blocked) return { pose: pulled, reason: 'pulled' };
    }
    if (roomPose) return { pose: roomPose, reason: 'room' };
    return { pose, reason: 'blocked' };
}
