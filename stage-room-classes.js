// Room mesh classes for camera occlusion handling (no Three.js).
//
// Exported Gakumas rooms keep the Unity hierarchy in `userData.unity.path`:
//   stg-parts/<room variant>/Geo_*                  room shell (walls, floor,
//                                                    ceiling, windows; one wall
//                                                    mesh often covers all four)
//   cmn-parts/<group>/.../mdl_env_cmn-parts_*/Geo_*  one furniture prefab (item)
//   cmn-parts/tableware/mdl_env_cmn-parts_*          small props
// Meshes without a path are either projected decals (flat, transparent; they
// never block a shot) or unknown geometry, which is treated as shell.
//
// Only props may be hidden for a shot, and only as whole items, so a shelf
// disappears with the books standing on it ("riders") instead of leaving them
// floating. Items larger than a piece of furniture count as shell, since
// removing them would open a hole in the room.

export const ROOM_CLASS_LIMITS = Object.freeze({
    propMaxSpanMeters: 2.5,
    propMaxHeightMeters: 2.6,
    riderPadMeters: 0.05,
});

const ITEM_SEGMENT = /^mdl_env_cmn-parts_/i;
// Prefabs set into the room shell: hiding them would open a hole in a wall.
const SHELL_ITEM = /door|window|pillar|stair/i;

/** Classify one Unity hierarchy path: { kind: 'shell'|'prop'|'unknown', item, group }. */
export function parseRoomPath(path) {
    const parts = String(path || '').split('/').map(part => part.trim()).filter(Boolean);
    if (!parts.length) return { kind: 'unknown', item: null, group: null };
    const top = parts[0].toLowerCase();
    if (top === 'stg-parts') return { kind: 'shell', item: null, group: parts.slice(0, 2).join('/') };
    if (top === 'cmn-parts') {
        const index = parts.findIndex(part => ITEM_SEGMENT.test(part));
        // No prefab node: the mesh's parent node stands for the item.
        const end = index >= 0 ? index + 1 : (parts.length >= 3 ? parts.length - 1 : 0);
        if (end) {
            const item = parts.slice(0, end).join('/');
            const group = parts.slice(0, end - 1).join('/');
            if (SHELL_ITEM.test(parts[end - 1])) return { kind: 'shell', item: null, group };
            return { kind: 'prop', item, group };
        }
    }
    return { kind: 'unknown', item: null, group: null };
}

function finite(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function validBox(box) {
    return Boolean(box?.min && box?.max)
        && ['x', 'y', 'z'].every(axis => Number.isFinite(box.min[axis]) && Number.isFinite(box.max[axis]) && box.max[axis] >= box.min[axis]);
}

function unionBox(a, b) {
    if (!validBox(a)) return validBox(b) ? { min: { ...b.min }, max: { ...b.max } } : null;
    if (!validBox(b)) return a;
    return {
        min: { x: Math.min(a.min.x, b.min.x), y: Math.min(a.min.y, b.min.y), z: Math.min(a.min.z, b.min.z) },
        max: { x: Math.max(a.max.x, b.max.x), y: Math.max(a.max.y, b.max.y), z: Math.max(a.max.z, b.max.z) },
    };
}

function boxVolume(box) {
    return (box.max.x - box.min.x) * (box.max.y - box.min.y) * (box.max.z - box.min.z);
}

/** Item `inner` stands on or inside `outer` (centre within the padded footprint, base not below it). */
function ridesOn(inner, outer, pad) {
    const cx = (inner.min.x + inner.max.x) / 2;
    const cz = (inner.min.z + inner.max.z) / 2;
    return cx >= outer.min.x - pad && cx <= outer.max.x + pad
        && cz >= outer.min.z - pad && cz <= outer.max.z + pad
        && inner.min.y >= outer.min.y - pad
        && inner.max.y <= outer.max.y + pad * 4
        && boxVolume(inner) < boxVolume(outer);
}

/**
 * entries: [{ id, path, decal?, box: { min, max } }] (world-space AABB in stage units).
 * Returns {
 *   meshes: Map(id -> { kind: 'shell'|'prop'|'decal', item }),
 *   items:  Map(item -> { key, group, box, ids, riders }),
 * }
 */
export function classifyRoomEntries(entries, { scale = 12.5, ...overrides } = {}) {
    const limits = { ...ROOM_CLASS_LIMITS, ...overrides };
    const unit = finite(scale, 12.5) > 0 ? finite(scale, 12.5) : 12.5;
    const meshes = new Map();
    const items = new Map();
    for (const entry of entries || []) {
        if (entry?.decal) {
            meshes.set(entry.id, { kind: 'decal', item: null });
            continue;
        }
        const parsed = parseRoomPath(entry?.path);
        if (parsed.kind !== 'prop') {
            meshes.set(entry.id, { kind: 'shell', item: null });
            continue;
        }
        const item = items.get(parsed.item) || { key: parsed.item, group: parsed.group, box: null, ids: [], riders: [] };
        item.box = unionBox(item.box, entry.box);
        item.ids.push(entry.id);
        items.set(parsed.item, item);
        meshes.set(entry.id, { kind: 'prop', item: parsed.item });
    }

    // Size guard: anything larger than furniture stays in the room.
    for (const [key, item] of [...items]) {
        const box = item.box;
        const tooBig = !validBox(box)
            || Math.max(box.max.x - box.min.x, box.max.z - box.min.z) > limits.propMaxSpanMeters * unit
            || box.max.y - box.min.y > limits.propMaxHeightMeters * unit;
        if (!tooBig) continue;
        for (const id of item.ids) meshes.set(id, { kind: 'shell', item: null });
        items.delete(key);
    }

    const pad = limits.riderPadMeters * unit;
    const list = [...items.values()];
    for (const outer of list) {
        for (const inner of list) {
            if (inner !== outer && ridesOn(inner.box, outer.box, pad)) outer.riders.push(inner.key);
        }
    }
    return { meshes, items };
}

/** Items to hide for `keys`, with everything standing on them (transitively). */
export function expandHiddenItems(keys, items) {
    const out = new Set();
    const stack = [...(keys || [])];
    while (stack.length) {
        const key = stack.pop();
        if (out.has(key) || !items?.has?.(key)) continue;
        out.add(key);
        stack.push(...items.get(key).riders);
    }
    return [...out];
}

/** Short label for an item key (the prefab name without the Unity prefix/suffix). */
export function itemLabel(key) {
    const last = String(key || '').split('/').pop() || '';
    return last.replace(ITEM_SEGMENT, '').replace(/\s+Variant(\s*\(\d+\))?$/i, '') || last;
}
