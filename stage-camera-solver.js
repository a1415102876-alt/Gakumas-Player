// Candidate camera solver for staged shots in 3D rooms (no Three.js).
//
// A formation camera is an ideal framing that does not know the room. When the
// room gets in the way, this solver tries nearby framings in order of how far
// they stray from the ideal (orbit around the subject, raise/lower the lens,
// dolly in with a wider lens, the mirrored over-the-shoulder side, caller
// alternatives such as the room's calibrated camera) and scores each:
//   - room shell (walls, floor, ceiling) between the lens and an actor, or no
//     floor under the lens (camera outside the room): candidate rejected;
//   - a prop right in front of the lens: pushed out with the near clip plane
//     (as long as no actor is that close);
//   - a prop near the lens, or glass anywhere: hidden as a whole item for the
//     shot (at most a few);
//   - an opaque prop further into the shot: rejected (viewers would see it vanish);
//   - each correction adds to the cost, and the cheapest candidate wins.
// The camera's motion path can be checked too: every sampled pose of a push-in
// or crane must stay valid with the same hidden items, otherwise the shot
// falls back to a static camera.
//
// All positions are stage units; options are metres (scaled by `scale`).
// raycastAll(origin, direction, far) -> [{ distance, kind: 'shell'|'prop', item?, name?, transparent? }]
// sorted by distance; decals are not reported.

export const CAMERA_SOLVER = Object.freeze({
    orbitDegrees: Object.freeze([10, -10, 20, -20, 30, -30]),
    heightMeters: Object.freeze([0.2, -0.2]),
    pullFractions: Object.freeze([0.85, 0.7, 0.55]),
    maxFovDegrees: 55,
    defaultFovDegrees: 28,
    maxHiddenItems: 3,
    hideNearMeters: 1.6,
    nearClipMaxMeters: 0.6,
    baseNearMeters: 0.1,
    nearClipPadMeters: 0.03,
    actorNearPadMeters: 0.35,
    floorProbeMeters: 3.2,
    chestDropMeters: 0.35,
    shoulderMeters: 0.2,
    epsilonMeters: 0.02,
    weights: Object.freeze({
        orbitPerDegree: 0.04,
        heightPerMeter: 1.5,
        pull: 1.6,
        mirror: 0.6,
        hiddenItem: 0.9,
        transparentItem: 0.3,
        nearClip: 0.15,
        motionDropped: 0.8,
    }),
});

const DEG = Math.PI / 180;

function vec(point) {
    if (Array.isArray(point)) return { x: Number(point[0]) || 0, y: Number(point[1]) || 0, z: Number(point[2]) || 0 };
    return { x: Number(point?.x) || 0, y: Number(point?.y) || 0, z: Number(point?.z) || 0 };
}

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function withAim(pose, position, target, fov) {
    const dx = target.x - position.x;
    const dy = target.y - position.y;
    const dz = target.z - position.z;
    const horizontal = Math.hypot(dx, dz) || 1;
    const focusScale = distance(position, target) / (distance(vec(pose), vec(pose.target)) || 1);
    return {
        ...pose,
        x: position.x,
        y: position.y,
        z: position.z,
        yaw: Math.atan2(dx, dz) / DEG,
        pitch: Math.atan2(dy, horizontal) / DEG,
        target: { ...target },
        fov,
        focusDistance: Number(pose.focusDistance) > 0 ? Number(pose.focusDistance) * focusScale : pose.focusDistance,
    };
}

/** Rotate the lens around the target's vertical axis (degrees, keeping height and distance). */
export function orbitPose(pose, degrees) {
    const target = vec(pose.target);
    const angle = degrees * DEG;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const dx = pose.x - target.x;
    const dz = pose.z - target.z;
    return withAim(pose, { x: target.x + dx * c + dz * s, y: pose.y, z: target.z - dx * s + dz * c }, target, pose.fov);
}

/** Move the lens toward (fraction < 1) or away from the target and adjust the lens so the subject keeps its size. */
export function dollyPose(pose, fraction, { defaultFov = CAMERA_SOLVER.defaultFovDegrees, maxFov = CAMERA_SOLVER.maxFovDegrees } = {}) {
    const target = vec(pose.target);
    const k = Math.min(2, Math.max(0.05, Number(fraction)));
    const fov = Number(pose.fov) > 0 ? Number(pose.fov) : defaultFov;
    const wider = Math.min(maxFov, 2 * Math.atan(Math.tan((fov * DEG) / 2) / k) / DEG);
    const position = {
        x: target.x + (pose.x - target.x) * k,
        y: target.y + (pose.y - target.y) * k,
        z: target.z + (pose.z - target.z) * k,
    };
    return withAim(pose, position, target, wider);
}

/** Raise or lower the lens, still aimed at the same target. */
export function liftPose(pose, units) {
    return withAim(pose, { x: pose.x, y: pose.y + units, z: pose.z }, vec(pose.target), pose.fov);
}

/** Mirror lens and target across the vertical plane through a -> b (the other shoulder). */
export function mirrorPoseAcross(pose, a, b) {
    const from = vec(a);
    const to = vec(b);
    const lx = to.x - from.x;
    const lz = to.z - from.z;
    const length = Math.hypot(lx, lz);
    if (!(length > 1e-9)) return null;
    const ux = lx / length;
    const uz = lz / length;
    const reflect = point => {
        const px = point.x - from.x;
        const pz = point.z - from.z;
        const along = px * ux + pz * uz;
        return { x: from.x + 2 * along * ux - px, y: point.y, z: from.z + 2 * along * uz - pz };
    };
    return withAim(pose, reflect(vec(pose)), reflect(vec(pose.target)), pose.fov);
}

/**
 * Over-the-shoulder cameras may swap to the other shoulder: the mirror line runs
 * from the near (foreground) actor to the subject. `slots` carry stage-unit positions.
 */
export function otsMirrorLine(slots, camera) {
    if (!camera || !/^(ots|fake_ots)$/.test(String(camera.family || '')) || !(slots?.length >= 2)) return null;
    const subject = (camera.subjectSlot && slots.find(slot => slot.id === camera.subjectSlot)) || slots[0];
    const near = slots.find(slot => slot.id !== subject.id);
    return near ? { from: near.position, to: subject.position } : null;
}

/**
 * Candidate framings around `pose`, cheapest first:
 * [{ label, pose, cost }]. `alternatives` are extra [{ label, pose, cost }].
 */
export function cameraCandidates(pose, { scale = 12.5, mirrorLine = null, alternatives = [], options = CAMERA_SOLVER } = {}) {
    const w = options.weights;
    const list = [{ label: 'ideal', pose, cost: 0 }];
    const dollyOptions = { defaultFov: options.defaultFovDegrees, maxFov: options.maxFovDegrees };
    for (const degrees of options.orbitDegrees) {
        list.push({ label: `orbit ${degrees > 0 ? '+' : ''}${degrees}°`, pose: orbitPose(pose, degrees), cost: Math.abs(degrees) * w.orbitPerDegree });
    }
    for (const metres of options.heightMeters) {
        const lifted = liftPose(pose, metres * scale);
        const cost = Math.abs(metres) * w.heightPerMeter;
        list.push({ label: `height ${metres > 0 ? '+' : ''}${metres}m`, pose: lifted, cost });
        for (const degrees of options.orbitDegrees) {
            list.push({
                label: `height ${metres > 0 ? '+' : ''}${metres}m orbit ${degrees > 0 ? '+' : ''}${degrees}°`,
                pose: orbitPose(lifted, degrees),
                cost: cost + Math.abs(degrees) * w.orbitPerDegree,
            });
        }
    }
    for (const fraction of options.pullFractions) {
        const pulled = dollyPose(pose, fraction, dollyOptions);
        const cost = (1 - fraction) * w.pull;
        list.push({ label: `dolly ${Math.round(fraction * 100)}%`, pose: pulled, cost });
        for (const degrees of options.orbitDegrees) {
            list.push({
                label: `dolly ${Math.round(fraction * 100)}% orbit ${degrees > 0 ? '+' : ''}${degrees}°`,
                pose: dollyPose(orbitPose(pose, degrees), fraction, dollyOptions),
                cost: cost + Math.abs(degrees) * w.orbitPerDegree,
            });
        }
    }
    if (mirrorLine?.from && mirrorLine?.to) {
        const mirrored = mirrorPoseAcross(pose, mirrorLine.from, mirrorLine.to);
        if (mirrored) {
            list.push({ label: 'mirror', pose: mirrored, cost: w.mirror });
            for (const fraction of options.pullFractions) {
                list.push({
                    label: `mirror dolly ${Math.round(fraction * 100)}%`,
                    pose: dollyPose(mirrored, fraction, dollyOptions),
                    cost: w.mirror + (1 - fraction) * w.pull,
                });
            }
        }
    }
    for (const alternative of alternatives || []) {
        if (alternative?.pose) list.push({ label: alternative.label || 'alternative', pose: alternative.pose, cost: Number(alternative.cost) || 0 });
    }
    return list.sort((a, b) => a.cost - b.cost);
}

/**
 * Check one lens position. Returns
 * { valid, reason, blockers: Map(item -> { farFromLens, transparent, name }), actorLimit }.
 * actorLimit: how far the near plane may go before it cuts an actor (stage units).
 */
export function inspectCameraPose(raycastAll, pose, { heads = [], scale = 12.5, options = CAMERA_SOLVER } = {}) {
    const lens = vec(pose);
    const unit = scale;
    const epsilon = options.epsilonMeters * unit;
    const blockers = new Map();
    // Every actor stays in front of the lens (a dolly must not pass the
    // over-the-shoulder foreground actor or end up inside someone).
    const aim = vec(pose.target);
    const aimLength = distance(aim, lens);
    if (aimLength > 1e-9) {
        for (const headPoint of heads) {
            const head = vec(headPoint);
            const depth = ((head.x - lens.x) * (aim.x - lens.x) + (head.y - lens.y) * (aim.y - lens.y) + (head.z - lens.z) * (aim.z - lens.z)) / aimLength;
            if (depth < options.actorNearPadMeters * unit) return { valid: false, reason: 'actor-behind', blockers, actorLimit: 0 };
        }
    }
    const floor = (raycastAll(lens, { x: 0, y: -1, z: 0 }, options.floorProbeMeters * unit) || [])[0];
    if (!floor) return { valid: false, reason: 'outside', blockers, actorLimit: 0 };
    let actorLimit = Infinity;
    for (const headPoint of heads) {
        const head = vec(headPoint);
        actorLimit = Math.min(actorLimit, distance(head, lens) - options.actorNearPadMeters * unit);
        // Head, chest and both shoulders (sideways as seen from the lens).
        const chestY = head.y - options.chestDropMeters * unit;
        const sideX = lens.z - head.z;
        const sideZ = head.x - lens.x;
        const side = Math.hypot(sideX, sideZ) > 1e-9 ? options.shoulderMeters * unit / Math.hypot(sideX, sideZ) : 0;
        const samples = [
            head,
            { x: head.x, y: chestY, z: head.z },
            { x: head.x + sideX * side, y: chestY, z: head.z + sideZ * side },
            { x: head.x - sideX * side, y: chestY, z: head.z - sideZ * side },
        ];
        for (const sample of samples) {
            const dx = lens.x - sample.x;
            const dy = lens.y - sample.y;
            const dz = lens.z - sample.z;
            const length = Math.hypot(dx, dy, dz);
            if (!(length > epsilon)) continue;
            const hits = raycastAll(sample, { x: dx / length, y: dy / length, z: dz / length }, length) || [];
            for (const hit of hits) {
                const at = Number(hit?.distance);
                if (!Number.isFinite(at) || at < 0 || at >= length - epsilon) continue;
                if (hit.kind !== 'prop' || !hit.item) {
                    return { valid: false, reason: 'shell', blocker: String(hit.name || ''), blockers, actorLimit };
                }
                const farFromLens = length - at;
                const known = blockers.get(hit.item);
                blockers.set(hit.item, {
                    farFromLens: Math.max(known?.farFromLens || 0, farFromLens),
                    transparent: (known ? known.transparent : true) && Boolean(hit.transparent),
                    name: known?.name || String(hit.name || ''),
                });
            }
        }
    }
    return { valid: true, reason: 'ok', blockers, actorLimit: Math.max(0, actorLimit) };
}

/**
 * Decide near clip vs hidden items for the inspections of one shot (its base
 * pose plus sampled motion poses). Returns { valid, reason, hide, nearClip, transparentHidden }.
 */
export function settleBlockers(inspections, { scale = 12.5, options = CAMERA_SOLVER } = {}) {
    const unit = scale;
    const merged = new Map();
    let actorLimit = Infinity;
    for (const inspection of inspections) {
        if (!inspection.valid) return { valid: false, reason: inspection.reason, blocker: inspection.blocker, hide: [], nearClip: null };
        actorLimit = Math.min(actorLimit, inspection.actorLimit);
        for (const [item, info] of inspection.blockers) {
            const known = merged.get(item);
            merged.set(item, {
                farFromLens: Math.max(known?.farFromLens || 0, info.farFromLens),
                transparent: (known ? known.transparent : true) && info.transparent,
                name: known?.name || info.name,
            });
        }
    }
    const clipLimit = Math.min(options.nearClipMaxMeters * unit, actorLimit);
    const pad = options.nearClipPadMeters * unit;
    const hide = [];
    let nearClip = null;
    let transparentHidden = 0;
    for (const [item, info] of merged) {
        // Already inside the camera's own near plane: never drawn.
        if (info.farFromLens <= options.baseNearMeters * unit) continue;
        if (info.farFromLens + pad <= clipLimit) {
            nearClip = Math.max(nearClip || 0, info.farFromLens + pad);
        } else if (info.transparent || info.farFromLens <= options.hideNearMeters * unit) {
            hide.push(item);
            if (info.transparent) transparentHidden += 1;
        } else {
            return { valid: false, reason: 'prop-in-shot', blocker: info.name || item, hide: [], nearClip: null };
        }
    }
    if (hide.length > options.maxHiddenItems) {
        return { valid: false, reason: 'too-many-props', hide: [], nearClip: null };
    }
    return { valid: true, reason: 'ok', hide, nearClip, transparentHidden };
}

/**
 * Pick the cheapest workable framing.
 *   pose         ideal formation pose (stage units, with target and fov)
 *   heads        actor head points that must stay visible
 *   raycastAll   see the header
 *   path(pose)   optional: extra poses the camera passes through during the shot
 *   mirrorLine   optional { from, to } for the other-shoulder candidate
 *   alternatives optional [{ label, pose, cost }]
 *   defaultFov   the camera's lens when `pose.fov` is null (degrees)
 * Returns { pose, reason, candidate, hide, nearClip, motionDropped, cost, evaluated }
 * reason: 'clear' | 'adjusted' | 'hidden' | 'clipped' | 'alternative' | 'blocked' | 'unchecked'.
 */
export function solveCameraPose({
    pose,
    heads = [],
    raycastAll,
    scale = 12.5,
    path = null,
    mirrorLine = null,
    alternatives = [],
    defaultFov = 0,
    options: overrides = {},
} = {}) {
    if (!pose?.target || typeof raycastAll !== 'function' || !heads?.length) {
        return { pose, reason: 'unchecked', candidate: 'ideal', hide: [], nearClip: null, motionDropped: false, cost: 0, evaluated: 0 };
    }
    const options = { ...CAMERA_SOLVER, ...overrides, weights: { ...CAMERA_SOLVER.weights, ...(overrides.weights || {}) } };
    // A pose without fov keeps the camera's current lens; dollies must widen that one.
    if (Number(defaultFov) > 0) options.defaultFovDegrees = Number(defaultFov);
    const unit = Number(scale) > 0 ? Number(scale) : 12.5;
    const w = options.weights;
    const candidates = cameraCandidates(pose, { scale: unit, mirrorLine, alternatives, options });
    const inspect = candidatePose => inspectCameraPose(raycastAll, candidatePose, { heads, scale: unit, options });
    let best = null;
    let evaluated = 0;
    let firstFailure = null;
    for (const candidate of candidates) {
        if (best && candidate.cost >= best.cost) break;
        evaluated += 1;
        const base = inspect(candidate.pose);
        if (!base.valid) {
            firstFailure ||= { candidate: candidate.label, reason: base.reason, blocker: base.blocker };
            continue;
        }
        let settled = null;
        let motionDropped = false;
        const extra = typeof path === 'function' ? (path(candidate.pose) || []) : [];
        if (extra.length) {
            settled = settleBlockers([base, ...extra.map(inspect)], { scale: unit, options });
            if (!settled.valid) motionDropped = true;
        }
        if (!settled?.valid) settled = settleBlockers([base], { scale: unit, options });
        if (!settled.valid) {
            firstFailure ||= { candidate: candidate.label, reason: settled.reason, blocker: settled.blocker };
            continue;
        }
        const cost = candidate.cost
            + (settled.hide.length - settled.transparentHidden) * w.hiddenItem
            + settled.transparentHidden * w.transparentItem
            + (settled.nearClip ? w.nearClip : 0)
            + (motionDropped ? w.motionDropped : 0);
        if (!best || cost < best.cost) best = { candidate, settled, motionDropped, cost };
    }
    if (!best) {
        return {
            pose,
            reason: 'blocked',
            candidate: 'ideal',
            hide: [],
            nearClip: null,
            motionDropped: false,
            cost: Infinity,
            evaluated,
            failure: firstFailure,
        };
    }
    const { candidate, settled } = best;
    const isAlternative = (alternatives || []).some(entry => entry?.pose === candidate.pose);
    const reason = isAlternative ? 'alternative'
        : candidate.label !== 'ideal' ? 'adjusted'
            : settled.hide.length ? 'hidden'
                : settled.nearClip ? 'clipped'
                    : 'clear';
    return {
        pose: candidate.pose,
        reason,
        candidate: candidate.label,
        hide: settled.hide,
        nearClip: settled.nearClip,
        motionDropped: best.motionDropped,
        cost: best.cost,
        evaluated,
    };
}

/** Chinese summary of a solver result for status lines and tables. */
export function describeSolve(result, labelItem = key => key, scale = 0) {
    if (!result) return '未检测';
    const parts = [];
    if (result.reason === 'clear') parts.push('直接可用');
    else if (result.reason === 'unchecked') parts.push('未检测');
    else if (result.reason === 'blocked') {
        const why = {
            outside: '镜头在房间外',
            shell: '墙体遮挡',
            'actor-behind': '镜头越过演员',
            'prop-in-shot': '画面中有遮挡物',
            'too-many-props': '遮挡物太多',
        }[result.failure?.reason] || '无可用机位';
        parts.push(`不可用（${why}${result.failure?.blocker ? `：${result.failure.blocker}` : ''}）`);
    } else if (result.reason === 'alternative') parts.push(`改用${result.candidate}`);
    else if (result.reason === 'adjusted') parts.push(`微调（${result.candidate}）`);
    if (result.hide?.length) parts.push(`藏了 ${result.hide.length} 件：${result.hide.map(labelItem).join('、')}`);
    if (result.nearClip) parts.push(scale > 0 ? `近裁剪 ${(result.nearClip / scale).toFixed(2)}m` : '近裁剪');
    if (result.motionDropped) parts.push('运镜改静止');
    return parts.join('，');
}
