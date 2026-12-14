// Deterministic, composable camera motion & transition presets (zero Three.js).
//
// Every motion operates as a relative offset or interpolation on top of a base
// camera pose `{ x, y, z, target: { x, y, z }, fov, focusDistance }` in stage
// world units (metres * scale). That lets any formation camera combine freely
// with any slow, dramatic, or transition motion.

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const clamp01 = v => Math.min(1, Math.max(0, Number(v) || 0));
const lerp = (a, b, t) => a + (b - a) * t;

const easeOutCubic = t => 1 - (1 - t) ** 3;
const easeOutQuart = t => 1 - (1 - t) ** 4;
const easeOutExpo = t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeInOutSine = t => -(Math.cos(Math.PI * t) - 1) / 2;
const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
const easeInOutQuart = t => (t < 0.5 ? 8 * t * t * t * t : 1 - ((-2 * t + 2) ** 4) / 2);

export const CAMERA_MOTIONS = Object.freeze({
    none: Object.freeze({
        id: 'none',
        label: '静止 (无运镜)',
        category: 'static',
        duration: 0,
        loop: false,
    }),
    push_in_slow: Object.freeze({
        id: 'push_in_slow',
        label: '缓慢推镜 (Push-In)',
        category: 'slow',
        duration: 3.5,
        loop: false,
    }),
    pull_out_slow: Object.freeze({
        id: 'pull_out_slow',
        label: '缓慢拉远 (Pull-Out)',
        category: 'slow',
        duration: 3.8,
        loop: false,
    }),
    crane_reveal: Object.freeze({
        id: 'crane_reveal',
        label: '高机位缓降 (Crane Reveal)',
        category: 'slow',
        duration: 2.8,
        loop: false,
    }),
    handheld_breathe: Object.freeze({
        id: 'handheld_breathe',
        label: '轻微手持呼吸 (Handheld)',
        category: 'slow',
        duration: 6.0,
        loop: true,
    }),
    snap_zoom_in: Object.freeze({
        id: 'snap_zoom_in',
        label: '急推冲击 (Snap Zoom)',
        category: 'fast',
        duration: 0.28,
        loop: false,
    }),
    impact_shake: Object.freeze({
        id: 'impact_shake',
        label: '冲击微震 (Impact Shake)',
        category: 'fast',
        duration: 0.38,
        loop: false,
    }),
    dolly_zoom: Object.freeze({
        id: 'dolly_zoom',
        label: '希区柯克变焦 (Dolly-Zoom)',
        category: 'fast',
        duration: 1.4,
        loop: false,
    }),
    glide_cut: Object.freeze({
        id: 'glide_cut',
        label: '缓动轨移切机位 (Glide Cut)',
        category: 'transition',
        duration: 0.9,
        loop: false,
    }),
    whip_pan: Object.freeze({
        id: 'whip_pan',
        label: '甩镜切人 (Whip Pan)',
        category: 'transition',
        duration: 0.24,
        loop: false,
    }),
});

export const CAMERA_MOTION_IDS = Object.freeze(Object.keys(CAMERA_MOTIONS));

export function getCameraMotion(id) {
    const key = String(id || 'none').trim().toLowerCase();
    return CAMERA_MOTIONS[key] || CAMERA_MOTIONS.none;
}

export function listCameraMotions(category = '') {
    const filter = String(category || '').trim().toLowerCase();
    return CAMERA_MOTION_IDS
        .map(id => CAMERA_MOTIONS[id])
        .filter(item => !filter || item.category === filter);
}

function clonePose(pose) {
    if (!pose) return null;
    return {
        ...pose,
        target: pose.target ? { x: pose.target.x, y: pose.target.y, z: pose.target.z } : null,
    };
}

function basisOf(pose) {
    const tx = Number(pose.target?.x) || 0;
    const ty = Number(pose.target?.y) || 0;
    const tz = Number(pose.target?.z) || 0;
    const dx = pose.x - tx;
    const dy = pose.y - ty;
    const dz = pose.z - tz;
    const dist = Math.hypot(dx, dy, dz) || 1;
    // Outward unit vector (target -> camera).
    const ox = dx / dist;
    const oy = dy / dist;
    const oz = dz / dist;
    // Camera right vector: forward × up, where forward = -outward.
    let rx = -oz;
    let rz = ox;
    const rLen = Math.hypot(rx, rz);
    if (rLen > 1e-5) {
        rx /= rLen;
        rz /= rLen;
    } else {
        rx = 1;
        rz = 0;
    }
    // Camera up vector: right × forward.
    const fx = -ox, fy = -oy, fz = -oz;
    const ux = -rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy;
    return { tx, ty, tz, dx, dy, dz, dist, ox, oy, oz, rx, rz, ux, uy, uz };
}

function interpolatePose(from, to, t) {
    const out = clonePose(to);
    out.x = lerp(from.x, to.x, t);
    out.y = lerp(from.y, to.y, t);
    out.z = lerp(from.z, to.z, t);
    if (from.target && to.target) {
        out.target = {
            x: lerp(from.target.x, to.target.x, t),
            y: lerp(from.target.y, to.target.y, t),
            z: lerp(from.target.z, to.target.z, t),
        };
    }
    const fovA = Number(from.fov) > 0 ? Number(from.fov) : 28;
    const fovB = Number(to.fov) > 0 ? Number(to.fov) : 28;
    out.fov = lerp(fovA, fovB, t);
    if (Number(from.focusDistance) > 0 && Number(to.focusDistance) > 0) {
        out.focusDistance = lerp(from.focusDistance, to.focusDistance, t);
    }
    return out;
}

/**
 * Evaluate a camera motion preset at `elapsedSec` seconds.
 * Returns `{ pose, progress, finished }`.
 */
export function evaluateCameraMotion(motionId, basePose, elapsedSec = 0, options = {}) {
    if (!basePose) return { pose: null, progress: 1, finished: true };
    const motion = getCameraMotion(motionId);
    const scale = Number(options.scale) > 0 ? Number(options.scale) : 12.5;
    const tSec = Math.max(0, Number(elapsedSec) || 0);
    const baseFov = Number(basePose.fov) > 0 ? Number(basePose.fov) : 28;

    if (motion.id === 'none' || motion.duration <= 0) {
        return { pose: clonePose(basePose), progress: 1, finished: true };
    }

    const rawProgress = motion.loop
        ? (tSec % motion.duration) / motion.duration
        : clamp01(tSec / motion.duration);
    const finished = !motion.loop && tSec >= motion.duration;

    // Transitions (fromPose -> basePose)
    if (motion.id === 'glide_cut' || motion.id === 'whip_pan') {
        const from = options.fromPose || basePose;
        const eased = motion.id === 'whip_pan' ? easeInOutQuart(rawProgress) : easeInOutCubic(rawProgress);
        const pose = interpolatePose(from, basePose, eased);
        // Whip pan adds a brief slight mid-motion FOV kick for kinetic feel.
        if (motion.id === 'whip_pan') {
            pose.fov = (Number(pose.fov) || baseFov) + Math.sin(rawProgress * Math.PI) * 2.5;
        }
        return { pose, progress: rawProgress, finished };
    }

    const b = basisOf(basePose);
    const pose = clonePose(basePose);
    pose.fov = baseFov;

    if (motion.id === 'push_in_slow') {
        const e = easeOutCubic(rawProgress);
        const factor = lerp(1.0, 0.88, e);
        pose.x = b.tx + b.dx * factor;
        pose.y = b.ty + b.dy * factor;
        pose.z = b.tz + b.dz * factor;
        pose.fov = Math.max(10, baseFov - 2.0 * e);
        if (Number(basePose.focusDistance) > 0) pose.focusDistance = basePose.focusDistance * factor;
        return { pose, progress: rawProgress, finished };
    }

    if (motion.id === 'pull_out_slow') {
        const e = easeInOutSine(rawProgress);
        const factor = lerp(1.0, 1.15, e);
        pose.x = b.tx + b.dx * factor;
        pose.y = b.ty + b.dy * factor;
        pose.z = b.tz + b.dz * factor;
        pose.fov = baseFov + 1.5 * e;
        if (Number(basePose.focusDistance) > 0) pose.focusDistance = basePose.focusDistance * factor;
        return { pose, progress: rawProgress, finished };
    }

    if (motion.id === 'crane_reveal') {
        const e = easeOutQuart(rawProgress);
        const rem = 1 - e;
        pose.y = basePose.y + 0.35 * scale * rem;
        // Start slightly farther back and ease into final framing.
        const factor = lerp(1.06, 1.0, e);
        pose.x = b.tx + b.dx * factor;
        pose.z = b.tz + b.dz * factor;
        if (pose.target) pose.target.y = b.ty + 0.08 * scale * rem;
        return { pose, progress: rawProgress, finished };
    }

    if (motion.id === 'handheld_breathe') {
        const w = tSec;
        const sx = (Math.sin(w * 1.1) * 0.6 + Math.sin(w * 2.3 + 1.2) * 0.4) * 0.009 * scale;
        const sy = (Math.sin(w * 0.85 + 0.7) * 0.7 + Math.cos(w * 1.9) * 0.3) * 0.008 * scale;
        pose.x += b.rx * sx + b.ux * sy;
        pose.y += b.uy * sy;
        pose.z += b.rz * sx + b.uz * sy;
        if (pose.target) {
            pose.target.x += b.rx * sx * 0.35;
            pose.target.y += sy * 0.35;
            pose.target.z += b.rz * sx * 0.35;
        }
        return { pose, progress: rawProgress, finished: false };
    }

    if (motion.id === 'snap_zoom_in') {
        const e = easeOutExpo(rawProgress);
        const factor = lerp(1.0, 0.82, e);
        pose.x = b.tx + b.dx * factor;
        pose.y = b.ty + b.dy * factor;
        pose.z = b.tz + b.dz * factor;
        pose.fov = Math.max(10, baseFov - 3.5 * e);
        if (Number(basePose.focusDistance) > 0) pose.focusDistance = basePose.focusDistance * factor;
        return { pose, progress: rawProgress, finished };
    }

    if (motion.id === 'impact_shake') {
        // High-frequency damped shake (decays cleanly to 0 at end).
        const env = (1 - rawProgress) ** 2;
        const amp = 0.028 * scale * env;
        const sx = Math.sin(tSec * 58) * amp;
        const sy = Math.cos(tSec * 73 + 0.8) * amp * 0.85;
        pose.x += b.rx * sx + b.ux * sy;
        pose.y += b.uy * sy;
        pose.z += b.rz * sx + b.uz * sy;
        if (pose.target) {
            pose.target.x += b.rx * sx * 0.65;
            pose.target.y += sy * 0.65;
            pose.target.z += b.rz * sx * 0.65;
        }
        return { pose, progress: rawProgress, finished };
    }

    if (motion.id === 'dolly_zoom') {
        // Hitchcock Vertigo effect: step back while narrowing FOV so subject height
        // stays constant (`dist * tan(fov/2) == const`) while background compresses.
        const e = easeOutCubic(rawProgress);
        const factor = lerp(1.0, 1.48, e);
        pose.x = b.tx + b.dx * factor;
        pose.y = b.ty + b.dy * factor;
        pose.z = b.tz + b.dz * factor;
        const halfHeight = Math.tan((baseFov * 0.5) * DEG_TO_RAD);
        pose.fov = Math.max(8, 2 * Math.atan(halfHeight / factor) * RAD_TO_DEG);
        if (Number(basePose.focusDistance) > 0) pose.focusDistance = basePose.focusDistance * factor;
        return { pose, progress: rawProgress, finished };
    }

    return { pose, progress: rawProgress, finished };
}
