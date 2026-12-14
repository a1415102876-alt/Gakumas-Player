// Room clearance probes for staged actors (no Three.js; the caller supplies a raycaster).
//
// An idol is approximated by a vertical body column (radius ~0.2 m, ankle to
// crown). Each check casts short rays against the room geometry:
//   - side rays at several body heights, both outward from the body axis and
//     inward from the column edge, so front-face-only meshes are hit whichever
//     side the actor stands on;
//   - top-down rays over the footprint that catch horizontal parts (desk tops,
//     chair seats, railings) a sideways ray would slide along;
//   - one floor ray that reports how far the feet float above or sink into
//     the ground.
// All inputs are stage units; heights and results are reported in metres.
//
// raycast(origin, direction, far) -> { distance, name, point? } | null

export const ACTOR_CLEARANCE = Object.freeze({
    radiusMeters: 0.2,
    bodyHeightsMeters: Object.freeze([0.15, 0.45, 0.8, 1.1, 1.4]),
    crownMeters: 1.55,
    footClearMeters: 0.1,
    directions: 12,
    footprintSamples: 8,
    floorProbeFromMeters: 0.6,
    floorProbeDepthMeters: 1.6,
    floorToleranceMeters: 0.04,
    minActorGapMeters: 0.42,
});

function finite(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function point(base) {
    return { x: finite(base?.x), y: finite(base?.y), z: finite(base?.z) };
}

function add(a, b, k = 1) {
    return { x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k };
}

function ringDirection(index, count) {
    const angle = (index / count) * Math.PI * 2;
    return { x: Math.sin(angle), y: 0, z: Math.cos(angle) };
}

function validHit(hit, far) {
    const distance = Number(hit?.distance);
    return Number.isFinite(distance) && distance >= 0 && distance <= far + 1e-9;
}

/**
 * Probe one actor standing at `base` (feet, stage units).
 * Returns { clear, hits: [{ name, minHeight, maxHeight, kind, points }], floor }.
 * floor = { offsetMeters, name } (positive = feet above the floor) or null when no floor was found.
 */
export function probeActorClearance(raycast, base, { scale = 12.5, ...overrides } = {}) {
    const options = { ...ACTOR_CLEARANCE, ...overrides };
    const unit = finite(scale, 12.5) > 0 ? finite(scale, 12.5) : 12.5;
    const feet = point(base);
    const radius = options.radiusMeters * unit;
    const byName = new Map();
    const record = (hit, heightMeters, kind) => {
        const name = String(hit.name || '(未命名网格)');
        const entry = byName.get(name) || { name, minHeight: Infinity, maxHeight: -Infinity, kinds: new Set(), points: [] };
        entry.minHeight = Math.min(entry.minHeight, heightMeters);
        entry.maxHeight = Math.max(entry.maxHeight, heightMeters);
        entry.kinds.add(kind);
        if (hit.point && entry.points.length < 24) entry.points.push(point(hit.point));
        byName.set(name, entry);
    };

    if (typeof raycast !== 'function') return { clear: true, hits: [], floor: null, unchecked: true };

    for (const heightMeters of options.bodyHeightsMeters) {
        const axis = add(feet, { x: 0, y: heightMeters * unit, z: 0 });
        for (let i = 0; i < options.directions; i += 1) {
            const dir = ringDirection(i, options.directions);
            const outward = raycast(axis, dir, radius);
            if (validHit(outward, radius)) {
                record(outward, heightMeters, 'side');
                continue;
            }
            const edge = add(axis, dir, radius);
            const inward = raycast(edge, { x: -dir.x, y: 0, z: -dir.z }, radius);
            if (validHit(inward, radius)) record(inward, heightMeters, 'side');
        }
    }

    const crown = options.crownMeters * unit;
    const columnDepth = (options.crownMeters - options.footClearMeters) * unit;
    const down = { x: 0, y: -1, z: 0 };
    const footprint = [{ x: 0, y: 0, z: 0 }];
    for (let i = 0; i < options.footprintSamples; i += 1) {
        footprint.push(add({ x: 0, y: 0, z: 0 }, ringDirection(i, options.footprintSamples), radius * 0.75));
    }
    for (const offset of footprint) {
        const top = add(add(feet, offset), { x: 0, y: crown, z: 0 });
        const hit = raycast(top, down, columnDepth);
        if (validHit(hit, columnDepth)) record(hit, (crown - hit.distance) / unit, 'top');
    }

    let floor = null;
    const floorFrom = options.floorProbeFromMeters * unit;
    const floorHit = raycast(add(feet, { x: 0, y: floorFrom, z: 0 }), down, options.floorProbeDepthMeters * unit);
    if (validHit(floorHit, options.floorProbeDepthMeters * unit)) {
        floor = { offsetMeters: (floorHit.distance - floorFrom) / unit, name: String(floorHit.name || '') };
    }

    const hits = [...byName.values()].map(entry => ({
        name: entry.name,
        minHeight: entry.minHeight,
        maxHeight: entry.maxHeight,
        kind: entry.kinds.has('side') && entry.kinds.has('top') ? 'side+top' : [...entry.kinds][0],
        points: entry.points,
    })).sort((a, b) => a.minHeight - b.minHeight);
    const floorOk = floor && Math.abs(floor.offsetMeters) <= options.floorToleranceMeters;
    return { clear: hits.length === 0 && Boolean(floorOk), hits, floor };
}

/** Pairs of actors whose feet are closer than `minGapMeters` (stage-unit positions). */
export function actorOverlaps(actors, { scale = 12.5, minGapMeters = ACTOR_CLEARANCE.minActorGapMeters } = {}) {
    const unit = finite(scale, 12.5) > 0 ? finite(scale, 12.5) : 12.5;
    const out = [];
    for (let i = 0; i < actors.length; i += 1) {
        for (let j = i + 1; j < actors.length; j += 1) {
            const a = point(actors[i].position);
            const b = point(actors[j].position);
            const gapMeters = Math.hypot(a.x - b.x, a.z - b.z) / unit;
            if (gapMeters < minGapMeters) out.push({ a: actors[i].id, b: actors[j].id, gapMeters });
        }
    }
    return out;
}

/** Short Chinese lines for one actor's probe result. */
export function describeClearance(id, result, { floorToleranceMeters = ACTOR_CLEARANCE.floorToleranceMeters } = {}) {
    if (!result || result.unchecked) return [`${id}：未检测（场景未载入）`];
    const lines = [];
    for (const hit of result.hits) {
        const range = Math.abs(hit.maxHeight - hit.minHeight) < 0.01
            ? `${hit.minHeight.toFixed(2)}m`
            : `${hit.minHeight.toFixed(2)}–${hit.maxHeight.toFixed(2)}m`;
        lines.push(`${id}：穿模 ${hit.name}（离地 ${range}${hit.kind === 'top' ? '，上方压入' : ''}）`);
    }
    if (!result.floor) lines.push(`${id}：脚下没有地面`);
    else if (result.floor.offsetMeters > floorToleranceMeters) lines.push(`${id}：脚底悬空 ${(result.floor.offsetMeters * 100).toFixed(0)}cm`);
    else if (result.floor.offsetMeters < -floorToleranceMeters) lines.push(`${id}：脚陷入地面 ${(-result.floor.offsetMeters * 100).toFixed(0)}cm`);
    if (!lines.length) lines.push(`${id}：无穿模`);
    return lines;
}
