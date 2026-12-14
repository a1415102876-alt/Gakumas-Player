// Playback spots for 3D Beat scenes, from the map presets made in staging-preview.
//
// Each preset is a formation anchor on one map. A map with one preset uses it as
// the default formation position; a map with several lets the script choose with
// the Beat `spot` attribute (first preset when none is given). Presets made on a
// layout variant of a map (e.g. hallexterior-00-01) also serve the map's other
// variants, since variants share the glTF scene frame; a variant's own presets win.
// No Three.js here: the protocol, prompts and playback all import this.

import { presetAnchorForRoot } from './stage-map-presets.js?v=20261208-location-spots-v1';
import { STAGE_LOCATION_PRESET_RECORDS } from './stage-location-presets-data.js?v=20261208-location-spots-v1';

const TIME = /-(morning|noon|evening|night|other)$/u;

/** AI-facing location names (routing aliases) for maps whose presets have several spots. */
const LOCATION_LABELS = Object.freeze({
    'env_3d_adv_classroom': '制作人课室',
    'env_3d_adv_councilroom': '学生会室',
    'env_3d_adv_courtyard': '中庭长椅',
    'env_3d_adv_danceroom': '舞蹈练习室',
    'env_3d_adv_dormterrace': '宿舍门口',
    'env_3d_adv_hallexterior': '礼堂外',
});

function clean(value) {
    return String(value || '').trim().replace(/^['"]|['"]$/gu, '').replace(/\.png$/iu, '');
}

/** env_3d_adv_X-00-00(-time) or 3d-adv-X-00-00(-time) -> env_3d_adv_X-00-00. */
export function sceneFamily(value) {
    const token = clean(value).replace(TIME, '');
    const full = token.replace(/^3d-(adv|lesson|home|live|prod)-/u, 'env_3d_$1_');
    return full.startsWith('env_3d_') ? full : '';
}

/** Map without its layout variant: env_3d_adv_X-00-01 -> env_3d_adv_X. */
export function sceneMapKey(value) {
    return sceneFamily(value).replace(/-\d+-\d+$/u, '');
}

/** Spot label inside its location: 学生会室——窗前 -> 窗前; a bare name stays whole. */
export function spotLabel(name) {
    const parts = String(name || '').split(/\s*[—–]+\s*/u).map(part => part.trim()).filter(Boolean);
    return parts.at(-1) || String(name || '').trim();
}

function locationLabel(name) {
    const parts = String(name || '').split(/\s*[—–]+\s*/u).map(part => part.trim()).filter(Boolean);
    return parts.length > 1 ? parts[0] : '';
}

const SPOTS = STAGE_LOCATION_PRESET_RECORDS.map((record, order) => ({
    record,
    order,
    name: record.name,
    spot: spotLabel(record.name),
    family: sceneFamily(record.sceneId || record.background),
    mapKey: sceneMapKey(record.sceneId || record.background),
})).filter(entry => entry.family);

/** Spots for a scene name: its own family's presets, else those of a sibling variant. */
export function locationSpots(sceneName) {
    const family = sceneFamily(sceneName);
    if (!family) return [];
    const own = SPOTS.filter(entry => entry.family === family);
    if (own.length) return own;
    const key = sceneMapKey(sceneName);
    const siblings = SPOTS.filter(entry => entry.mapKey === key);
    // Use one variant's set only, so two variants' spots never mix.
    const first = siblings[0]?.family;
    return siblings.filter(entry => entry.family === first);
}

const normalize = value => clean(value).replace(/[\s·・\-—–_]+/gu, '').toLowerCase();

/** The spot named by a Beat `spot` value (bare spot, full preset name or 地点-spot). */
export function matchLocationSpot(sceneName, value) {
    const wanted = normalize(value);
    if (!wanted) return null;
    const spots = locationSpots(sceneName);
    return spots.find(entry => normalize(entry.spot) === wanted)
        || spots.find(entry => normalize(entry.name) === wanted)
        || spots.find(entry => wanted.endsWith(normalize(entry.spot)))
        || null;
}

/**
 * Stage-frame formation anchor (metres) for `sceneName` under the stage's root
 * transform, or null when the map has no preset. `spotValue` picks a spot on a
 * map with several; unknown or empty values use the first one.
 */
export function resolveLocationAnchor(sceneName, spotValue, root) {
    const spots = locationSpots(sceneName);
    if (!spots.length) return null;
    const matched = spotValue ? matchLocationSpot(sceneName, spotValue) : null;
    const entry = matched || spots[0];
    const { anchor, converted } = presetAnchorForRoot(entry.record, root);
    return {
        anchor,
        converted,
        spot: entry.spot,
        name: entry.name,
        matched: Boolean(matched),
        choices: spots.length,
    };
}

/** Maps whose presets offer a choice, with the AI-facing name and spot labels. */
export function locationSpotChoices() {
    const groups = new Map();
    for (const entry of SPOTS) {
        const key = entry.mapKey;
        if (!groups.has(key)) groups.set(key, { mapKey: key, family: entry.family, label: '', spots: [] });
        const group = groups.get(key);
        if (entry.family !== group.family) continue;
        group.spots.push(entry.spot);
        group.label ||= LOCATION_LABELS[key] || locationLabel(entry.name);
    }
    return [...groups.values()].filter(group => group.spots.length > 1);
}

/** One prompt line listing the locations with several spots (empty when none). */
export function locationSpotPrompt() {
    const choices = locationSpotChoices();
    if (!choices.length) return '';
    const list = choices.map(group => `${group.label || group.mapKey}（${group.spots.join('、')}）`).join('；');
    return `- spot（可选，仅 3D 地点）：这些地点有多个站位点，进入时用 spot 选一个，如 spot="${choices[0].spots.at(-1)}"；同一地点沿用，移动到别处时再写：${list}。其他地点不写 spot。`;
}
