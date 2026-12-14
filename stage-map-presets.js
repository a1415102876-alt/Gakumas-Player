// Map station presets for Staging v2 (no Three.js).
//
// A preset is a formation anchor on one 3D map plus the staging choices that
// were tested there. The anchor is stored twice:
//   - `anchor.stage`: metres in the stage frame of the layout it was made in
//     (the frame Staging v2 places formations in; the layout's calibrated
//     station is the origin, +Z faces the default camera);
//   - `anchor.scene`: exported glTF scene coordinates (metres, reflected Unity
//     X), the same frame as stage-placement records, so the point survives a
//     change of the map's default layout.
// Per-slot offsets are metres in the anchor's local frame, so they rotate with it.

export const MAP_PRESET_STORAGE_KEY = 'gakumas.staging.mapPresets.v1';
export const MAP_PRESET_FORMAT = 'gakumas-staging-map-preset';
export const MAP_PRESET_VERSION = 1;

const DEG = Math.PI / 180;

function finite(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function vec3(value) {
    return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
}

function rotateY([x, y, z], angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [x * c + z * s, y, -x * s + z * c];
}

export function wrapDegrees(degrees) {
    let value = finite(degrees) % 360;
    if (value > 180) value -= 360;
    if (value <= -180) value += 360;
    return Object.is(value, -0) ? 0 : value;
}

function validRoot(root) {
    return Boolean(root) && vec3(root.position) && Number.isFinite(root.rotationY)
        && Number.isFinite(root.scale) && root.scale > 0;
}

/** Stage units -> glTF scene metres (inverse of the stage root transform). */
export function stagePointToScene(point, root) {
    return rotateY(point.map((value, i) => (value - root.position[i]) / root.scale), -root.rotationY);
}

/** glTF scene metres -> stage units. */
export function scenePointToStage(point, root) {
    return rotateY(point, root.rotationY).map((value, i) => value * root.scale + root.position[i]);
}

/** Stage-frame anchor (metres) -> scene position + yaw. */
export function anchorToScene(anchor, root) {
    const units = [finite(anchor?.x), finite(anchor?.y), finite(anchor?.z)].map(value => value * root.scale);
    return {
        position: stagePointToScene(units, root),
        yawDegrees: wrapDegrees(finite(anchor?.yaw) - root.rotationY / DEG),
    };
}

/** Scene position + yaw -> stage-frame anchor (metres). */
export function anchorFromScene(scene, root) {
    const [x, y, z] = scenePointToStage(scene.position, root).map(value => value / root.scale);
    return { x, y, z, yaw: wrapDegrees(finite(scene.yawDegrees) + root.rotationY / DEG) };
}

function sameRoot(a, b, epsilon = 1e-5) {
    return validRoot(a) && validRoot(b)
        && Math.abs(a.scale - b.scale) < epsilon
        && Math.abs(a.rotationY - b.rotationY) < epsilon
        && a.position.every((value, i) => Math.abs(value - b.position[i]) < epsilon);
}

function cleanOffset(offset = {}) {
    return { x: finite(offset.x), y: finite(offset.y), z: finite(offset.z), yaw: wrapDegrees(offset.yaw) };
}

function offsetIsZero(offset) {
    return ['x', 'y', 'z', 'yaw'].every(key => Math.abs(offset[key]) < 1e-9);
}

export function buildMapPreset({
    id,
    name,
    createdAt,
    background,
    sceneId,
    layoutId,
    root,
    anchor,
    staging = {},
    slotOffsets = {},
    clearance = null,
}) {
    if (!validRoot(root)) throw new Error('场景变换无效，请等场景载入完成');
    const stageAnchor = {
        x: finite(anchor?.x),
        y: finite(anchor?.y),
        z: finite(anchor?.z),
        yaw: wrapDegrees(anchor?.yaw),
    };
    const offsets = {};
    for (const [slotId, offset] of Object.entries(slotOffsets || {})) {
        const clean = cleanOffset(offset);
        if (!offsetIsZero(clean)) offsets[slotId] = clean;
    }
    const record = {
        format: MAP_PRESET_FORMAT,
        version: MAP_PRESET_VERSION,
        id: String(id || ''),
        name: String(name || '').trim(),
        createdAt: String(createdAt || ''),
        background: String(background || ''),
        sceneId: String(sceneId || ''),
        layoutId: String(layoutId || ''),
        coordinateSystem: 'anchor.stage: stage frame metres; anchor.scene: glTF, reflected Unity X, metres',
        anchor: { stage: stageAnchor, scene: anchorToScene(stageAnchor, root) },
        staging: {
            actorCount: Math.min(3, Math.max(1, Math.round(finite(staging.actorCount, 2)))),
            relationship: String(staging.relationship || ''),
            formationId: String(staging.formationId || ''),
            cameraId: String(staging.cameraId || ''),
            speakerSlot: String(staging.speakerSlot || ''),
            lookMode: String(staging.lookMode || 'partner'),
        },
        slotOffsets: offsets,
        root: JSON.parse(JSON.stringify(root)),
        clearance: clearance ? JSON.parse(JSON.stringify(clearance)) : null,
    };
    if (!isMapPreset(record)) throw new Error('站位预设不完整');
    return JSON.parse(JSON.stringify(record));
}

export function isMapPreset(record) {
    return record?.format === MAP_PRESET_FORMAT && record.version === MAP_PRESET_VERSION
        && ['id', 'name', 'background', 'sceneId', 'layoutId'].every(key => typeof record[key] === 'string' && record[key].length > 0)
        && ['x', 'y', 'z', 'yaw'].every(key => Number.isFinite(record.anchor?.stage?.[key]))
        && vec3(record.anchor?.scene?.position) && Number.isFinite(record.anchor?.scene?.yawDegrees)
        && validRoot(record.root)
        && typeof record.staging?.formationId === 'string' && record.staging.formationId.length > 0
        && record.slotOffsets && typeof record.slotOffsets === 'object';
}

/**
 * Stage-frame anchor for `record` under the stage's current root transform.
 * Uses the stored stage anchor when the layout is unchanged, else converts the
 * scene point. Returns { anchor, converted }.
 */
export function presetAnchorForRoot(record, root) {
    if (!validRoot(root) || sameRoot(record.root, root)) return { anchor: { ...record.anchor.stage }, converted: false };
    return { anchor: anchorFromScene(record.anchor.scene, root), converted: true };
}

/** Slot position offset (anchor-local metres) rotated into the stage frame. */
export function rotateSlotOffset(offset, anchorYawDegrees) {
    const [x, , z] = rotateY([finite(offset?.x), 0, finite(offset?.z)], finite(anchorYawDegrees) * DEG);
    return { x, y: finite(offset?.y), z, yaw: finite(offset?.yaw) };
}

/** Inverse of rotateSlotOffset for a stage-frame delta. */
export function localSlotOffset(delta, anchorYawDegrees) {
    const [x, , z] = rotateY([finite(delta?.x), 0, finite(delta?.z)], -finite(anchorYawDegrees) * DEG);
    return { x, y: finite(delta?.y), z, yaw: finite(delta?.yaw) };
}

export function readMapPresets(storage) {
    const raw = storage?.getItem?.(MAP_PRESET_STORAGE_KEY);
    if (!raw) return [];
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new Error('本机站位预设已损坏'); }
    return Array.isArray(parsed) ? parsed.filter(isMapPreset) : [];
}

export function saveMapPreset(storage, record) {
    if (!isMapPreset(record)) throw new Error('站位预设不完整');
    const records = readMapPresets(storage).filter(entry => entry.id !== record.id);
    records.push(record);
    storage.setItem(MAP_PRESET_STORAGE_KEY, JSON.stringify(records));
    return records;
}

export function deleteMapPreset(storage, id) {
    const records = readMapPresets(storage).filter(entry => entry.id !== id);
    storage.setItem(MAP_PRESET_STORAGE_KEY, JSON.stringify(records));
    return records;
}

/** Accept one preset, an array, or { presets: [...] } from an imported JSON file. */
export function parseMapPresetImport(text) {
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.presets) ? parsed.presets : [parsed]);
    return list.filter(isMapPreset);
}
