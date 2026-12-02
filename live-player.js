// Experimental Live playback: an exported SCSP Live (stage, Humanoid motion
// baked onto the Gakumas skeleton, camera work, audio) played by the player's
// own actors. BeatPlayerApp loads the idols and owns the shared stage; this
// page then drives positions, motion time and the camera from the audio clock.
//
// Data (see E:\SCSP_Live\work\prepare_live.py): live.json, motion/*.bin,
// stage/stage.glb, audio.wav. URL: ?data=<folder>&cast=fktn,hski,ttmr,kllj
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BeatPlayerApp } from './beat-player.js?v=20261120-kllj-agitato-specular';
import { SCENE_IDOLS } from './scene-protocol.js?v=20261111-hkne-motions-v1';
import { activeClip, StageTimeline } from './live-stage-timeline.js?v=20261123-float-v1';
import { LiveScreenVideos } from './live-screen-video.js?v=20261120-aiknow-screen-video-v1';
import { upgradeStageMaterials } from './live-stage-materials.js?v=20261123-probe-v1';
import { LiveFloor, unityLightDirection } from './live-floor.js?v=20261123-floor-v5';
import { UnityConstraints, updateMountPoints } from './live-unity-constraints.js?v=20261123-star-v2';
import { createCyalume } from './live-cyalume.js?v=20261118-cyalume-v1';
import { LiveScreenTint } from './live-screen-tint.js?v=20261120-screen-tint-glitch-v2';
import { actorIntersectsCamera, orderActorLayers } from './live-actor-layers.js?v=20261120-actor-depth-v2';
import { LiveStageRig, LAYER_STAGE, LAYER_FRONT } from './live-stage-rig.js?v=20261123-stage-rig-v6';
import { LiveParticleTracks, LiveStageParticles, LiveSceneParticleSystems } from './live-stage-particles.js?v=20261123-particle-sim-v1';
import { LiveParticleSim } from './live-particle-sim.js?v=20261123-particle-sim-v12';
import { scenePost } from './gakumas-scene-core.js?v=20261123-scsp-bloom-cover';
import { createFaceExpressionTrack, createMouthTrack, LiveFaceRig } from './scsp-live-expression.js?v=20261117-scsp-face-v2';
import { parseLiveCast, parseLiveCostumes, liveCostumeOptions, isValidLiveCast, isValidLiveCostumes, buildLiveCastUrl } from './live-cast.js?v=20261123-live-outfits';
import { loadResourceLibrary } from './asset-runtime.js?v=20261202-secondary-profiles';
import { exportedOutfits, OUTFIT_GROUPS } from './outfit-library.js?v=20261123-outfits';
import { createLiveExportLayout, LIVE_EXPORT_FPS, LIVE_EXPORT_HEIGHT, LIVE_EXPORT_WIDTH, makeIvfFrame, makeIvfHeader } from './live-export-format.js?v=20261118-export-layout-v1';

// GLB actors are imported at x12.5: one metre in stage units.
const UNITS = 12.5;
const params = new URLSearchParams(location.search);
const DATA = (params.get('data') || './output/scsp-live/').replace(/\/?$/, '/');
const NAME_BY_ID = Object.fromEntries(Object.entries(SCENE_IDOLS).map(([name, id]) => [id, name]));
const DEG = Math.PI / 180;
const qs = id => document.getElementById(id);
const status = message => { qs('lvStatus').textContent = message; qs('lvStatus').hidden = !message; };

function setupCastControls(cast, costumes, slotCount, outfitsByIdol = new Map(), optionsFor = liveCostumeOptions) {
    const rows = qs('lvCastRows');
    const apply = qs('lvCastApply');
    const error = qs('lvCastError');
    const entries = Object.entries(SCENE_IDOLS);
    const allowedIds = entries.map(([, id]) => id);
    const selected = [...cast];
    const selects = [];
    const costumeSelects = [];
    // Built-in variants first, then the idol's exported costumes grouped by kind.
    const setCostumeOptions = (select, idolId, current) => {
        const makeOption = (value, label) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = label;
            option.selected = value === current;
            return option;
        };
        const outfits = outfitsByIdol.get(idolId) || [];
        // Several costumes share a name (three レッスンウェア): add the ID to those.
        const nameCount = new Map();
        for (const outfit of outfits) nameCount.set(outfit.name, (nameCount.get(outfit.name) || 0) + 1);
        const outfitLabel = outfit => (nameCount.get(outfit.name) > 1 ? `${outfit.name}（${outfit.key.slice(idolId.length + 1)}）` : outfit.name);
        const builtIn = liveCostumeOptions(idolId).map(value => makeOption(value, value === 'Default' ? '默认' : value));
        const groups = OUTFIT_GROUPS.map(([id, label]) => {
            const items = outfits.filter(outfit => outfit.group === id);
            if (!items.length) return null;
            const group = document.createElement('optgroup');
            group.label = `${label}（${items.length}）`;
            group.append(...items.map(outfit => {
                const option = makeOption(outfit.key, outfitLabel(outfit));
                option.title = outfit.key;
                return option;
            }));
            return group;
        }).filter(Boolean);
        select.replaceChildren(...builtIn, ...groups);
        if (!select.value || select.value !== current) select.value = optionsFor(idolId).includes(current) ? current : 'Default';
    };
    const refresh = () => {
        const values = selects.map(select => select.value);
        const outfitValues = costumeSelects.map(select => select.value);
        for (const [index, select] of selects.entries()) {
            for (const option of select.options) {
                option.disabled = values.some((id, other) => other !== index && id === option.value);
            }
        }
        const valid = isValidLiveCast(values, allowedIds, slotCount) && isValidLiveCostumes(values, outfitValues, optionsFor);
        const unchanged = values.every((id, index) => id === cast[index] && outfitValues[index] === costumes[index]);
        apply.disabled = !valid || unchanged;
        error.textContent = valid ? '' : '每个位置需要选择不同角色';
    };
    for (const [index, idolId] of selected.entries()) {
        const row = document.createElement('div');
        row.className = 'lv-cast-row';
        const roleField = document.createElement('div');
        roleField.className = 'lv-cast-field';
        const roleLabel = document.createElement('label');
        roleLabel.htmlFor = `lvCast${index}`;
        roleLabel.textContent = `角色 ${index + 1}`;
        const select = document.createElement('select');
        select.id = `lvCast${index}`;
        select.setAttribute('aria-label', `角色 ${index + 1}`);
        for (const [name, id] of entries) {
            const option = document.createElement('option');
            option.value = id;
            option.textContent = name;
            option.selected = id === idolId;
            select.append(option);
        }
        const costumeField = document.createElement('div');
        costumeField.className = 'lv-cast-field';
        const costumeLabel = document.createElement('label');
        costumeLabel.htmlFor = `lvCostume${index}`;
        costumeLabel.textContent = '服装';
        const costumeSelect = document.createElement('select');
        costumeSelect.id = `lvCostume${index}`;
        costumeSelect.setAttribute('aria-label', `角色 ${index + 1} 服装`);
        setCostumeOptions(costumeSelect, idolId, costumes[index] || 'Default');
        select.addEventListener('change', () => {
            setCostumeOptions(costumeSelect, select.value, costumeSelect.value);
            refresh();
        });
        costumeSelect.addEventListener('change', refresh);
        roleField.append(roleLabel, select);
        costumeField.append(costumeLabel, costumeSelect);
        row.append(roleField, costumeField);
        rows.append(row);
        selects.push(select);
        costumeSelects.push(costumeSelect);
    }
    refresh();
    qs('lvCastToggle').addEventListener('click', () => {
        const open = qs('lvCastPanel').hidden;
        qs('lvCastPanel').hidden = !open;
        qs('lvCastToggle').setAttribute('aria-expanded', String(open));
        if (open) selects[0]?.focus();
    });
    apply.addEventListener('click', () => {
        const values = selects.map(select => select.value);
        const outfitValues = costumeSelects.map(select => select.value);
        if (!isValidLiveCast(values, allowedIds, slotCount) || !isValidLiveCostumes(values, outfitValues, optionsFor)) return;
        const now = Number(qs('lvSeek').value) || 0;
        location.assign(buildLiveCastUrl(location.href, values, now, outfitValues).href);
    });
    qs('lvCastToggle').disabled = false;
}

const elements = {
    stage: qs('lvStage'), background: qs('lvBackground'), script: qs('lvScript'),
    dialogueCard: qs('lvDialogueCard'), portrait: qs('lvPortrait'), choices: qs('lvChoices'), choiceList: qs('lvChoiceList'),
    play: null, previous: null, next: null, stop: null, auto: null,
    progress: qs('lvProgress'), speaker: qs('lvSpeaker'), text: qs('lvText'), shot: qs('lvShot'), status: qs('lvBeatStatus'),
    diagnostics: qs('lvDiagnostics'),
};
// Several idols plus a full stage share one GPU: cap model textures at 1024
// and the character shadow map at 2048 (a 4 GB laptop GPU otherwise spills
// into system memory). `?quality=high` keeps the single-idol budgets.
const HIGH_QUALITY = params.get('quality') === 'high';
const app = new BeatPlayerApp(document, {
    elements, bindEvents: false, loadSample: false,
    runtimeOptions: HIGH_QUALITY ? {} : { textureMaxDimension: 1024, shadowMapSize: 2048 },
});
// Internal render scale 1: every layer keeps TAA history at this size.
if (!HIGH_QUALITY) app.director.stage?.setMaxRenderScale?.(1);

// --- Unity / SCSP coordinate helpers -------------------------------------
// The scene and root curves are Unity (left-handed); glTF mirrors X.
// The camera JSON frame is Unity's turned 180 degrees about Y: positions and
// offsets are (-x, y, -z) in Unity, Unity yaw = pan + 180, tilt and roll as
// they are. (Checked against the MV: the reverse shots sit behind the DJ
// booth, behind the café table and on the stairs.) targetBasePoint is
// already in Unity's frame: it matches the idols' root positions exactly.
const unityToGltfQuat = q => new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const FLIP_Y = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, Math.PI); // three cameras look down -Z

/** Unity rotation (order Y * X * Z) from Unity Euler degrees. */
function unityEuler(x, y, z) {
    return new THREE.Quaternion().setFromAxisAngle(AXIS_Y, y * DEG)
        .multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_X, x * DEG))
        .multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_Z, z * DEG));
}

/**
 * A shot's offsetRotate (JSON-frame Euler degrees) as a Unity rotation. The
 * JSON frame is Unity turned 180 degrees about Y, which flips the X and Z
 * axes: tilt and roll change sign, the turn about Y does not.
 */
function shotTurn(rotate) {
    if (!rotate || !rotate.some(value => Math.abs(value) > 1e-6)) return null;
    return unityEuler(-rotate[0], rotate[1], -rotate[2]);
}

/**
 * A shot's easing curve at u (0..1). Keys are [time, value] (linear, older
 * live.json) or Unity keyframes [time, value, inSlope, outSlope] evaluated as
 * Unity's Hermite AnimationCurve; a null slope (Unity's infinity) holds the
 * value until the next key.
 */
function evalEasing(keys, u) {
    if (!keys?.length) return u;
    if (u <= keys[0][0]) return keys[0][1];
    const last = keys[keys.length - 1];
    if (u >= last[0]) return last[1];
    let i = 1;
    while (i < keys.length - 1 && keys[i][0] < u) i += 1;
    const [t0, v0, , out0] = keys[i - 1];
    const [t1, v1, in1] = keys[i];
    const dt = t1 - t0;
    if (dt <= 1e-9) return v1;
    const x = (u - t0) / dt;
    if (keys[i].length < 3) return v0 + (v1 - v0) * x;
    if (out0 == null || in1 == null) return v0; // stepped
    const x2 = x * x;
    const x3 = x2 * x;
    return (2 * x3 - 3 * x2 + 1) * v0 + (x3 - 2 * x2 + x) * out0 * dt + (-2 * x3 + 3 * x2) * v1 + (x3 - x2) * in1 * dt;
}

/** PCHIP (shape-preserving) slopes of evenly spaced samples, per sample step. */
function pchipSlopes(values) {
    const n = values.length;
    const out = new Float64Array(n);
    if (n < 2) return out;
    const d = [];
    for (let i = 0; i < n - 1; i += 1) d.push(values[i + 1] - values[i]);
    if (n === 2) { out[0] = d[0]; out[1] = d[0]; return out; }
    for (let i = 1; i < n - 1; i += 1) out[i] = d[i - 1] * d[i] > 0 ? (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]) : 0;
    const edge = (d0, d1) => {
        let e = (3 * d0 - d1) / 2;
        if (e * d0 <= 0) e = 0;
        else if (d0 * d1 < 0 && Math.abs(e) > 3 * Math.abs(d0)) e = 3 * d0;
        return e;
    };
    out[0] = edge(d[0], d[1]);
    out[n - 1] = edge(d[n - 2], d[n - 3]);
    return out;
}

/**
 * A shot's sample channels for smooth interpolation: positions, unwrapped
 * tilt/pan/roll and zoom, each with its PCHIP slopes (cached on the shot).
 */
function shotChannels(shot) {
    if (shot.channels) return shot.channels;
    const unwrap = series => {
        const out = [series[0]];
        for (let i = 1; i < series.length; i += 1) {
            const previous = out[i - 1];
            out.push(previous + ((((series[i] - previous) % 360) + 540) % 360 - 180));
        }
        return out;
    };
    const columns = [];
    for (let n = 0; n < 3; n += 1) columns.push(shot.pos.map(p => p[n]));
    for (let n = 0; n < 3; n += 1) columns.push(unwrap(shot.tpr.map(r => r[n])));
    columns.push(shot.zoom.slice());
    shot.channels = columns.map(values => ({ values, slopes: pchipSlopes(values) }));
    return shot.channels;
}

/** Channel value at fractional sample index k (cubic Hermite with PCHIP slopes). */
function sampleChannel({ values, slopes }, k) {
    const n = values.length;
    if (n === 1) return values[0];
    const i = Math.min(n - 2, Math.max(0, Math.floor(k)));
    const x = Math.min(1, Math.max(0, k - i));
    const x2 = x * x;
    const x3 = x2 * x;
    return (2 * x3 - 3 * x2 + 1) * values[i] + (x3 - 2 * x2 + x) * slopes[i] + (-2 * x3 + 3 * x2) * values[i + 1] + (x3 - x2) * slopes[i + 1];
}

const lerp = (a, b, t) => a + (b - a) * t;

// Camera objectList entries, PersonalLight/CharacterN and the unit list count
// stage positions (scenecreate characterCreateData order), which a Live may
// map to motion slots in another order (アイノウ: positions 1-3 dance motions
// 3, 1, 2). live.json records each slot's position; older ones lack it and
// keep position = slot.
const slotPosition = slot => slot?.position ?? slot?.slot;
/** live.slots index of the 1-based stage position `position` (-1 when none). */
const slotIndexAt = (live, position) => live.slots.findIndex(slot => slotPosition(slot) === position);

/** The cut scene with motions playing at `frame`: of overlapping cuts the
 * later-starting one (cuts hand over with a few frames' overlap). Cuts the
 * converter skipped (`skipped`: one wholly containing another) never play. */
function activeCutAt(live, frame) {
    let found = null;
    for (const cut of live.cuts || []) {
        if (cut.actors?.length && !cut.skipped && frame >= cut.start && frame < cut.end && (!found || cut.start >= found.start)) found = cut;
    }
    return found;
}

/** Root track of the idol at stage `position` around `frame`: a cut scene's own (from its start) while it animates her. */
function rootTrackAt(live, position, frame) {
    const cut = activeCutAt(live, frame);
    const entry = cut?.actors.find(item => item.position === position);
    if (entry) return { root: entry.root, offset: cut.start };
    const root = live.slots[slotIndexAt(live, position)]?.root;
    return root ? { root, offset: 0 } : null;
}

/** Mean Unity root (x, z) of the stage positions in `objects` at `frame`. */
function targetCentre(live, objects, frame) {
    const tracks = objects.map(position => rootTrackAt(live, position, frame)).filter(Boolean);
    if (!tracks.length) return null;
    const roots = tracks.map(track => track.root);
    frame -= tracks[0].offset;
    const f0 = Math.max(0, Math.floor(frame));
    const t = frame - f0;
    let x = 0;
    let z = 0;
    for (const root of roots) {
        const a = root[Math.min(f0, root.length - 1)];
        const b = root[Math.min(f0 + 1, root.length - 1)];
        x += lerp(a[0], b[0], t);
        z += lerp(a[1], b[1], t);
    }
    return [x / roots.length, z / roots.length];
}
// --- Camera trace: the targets' heads -----------------------------------------
// Head offset from the root (Unity x, z metres) per actor: `now` is written
// each frame after posing; a shot's start offsets are evaluated once.
const traceStarts = new WeakMap();
// Whether and how character shots follow their targets. The game's shots
// with useStartTargetData (live.json `startTarget`) or a negative moveTrace
// hold the target as it stood at the shot's first frame: アイノウ 41-44 s
// (shot 25, the idol straightening up from a bend) and 27 s only match the MV
// without following, and scsp_mmd_tools freezes the anchor for moveTrace -1.
// Every character shot of アイノウ and TokyoG is such a shot. Others (a live
// target, moveTrace >= 0) follow the targets' heads. `?trace=sway|head|root|none`
// forces one mode on every character shot for comparisons.
const TRACE_PARAM = params.get('trace');
const TRACE_MODE = TRACE_PARAM || 'head';
/** Whether `shot` follows its targets after its first frame. */
const shotFollows = shot => (TRACE_PARAM ? TRACE_PARAM !== 'none' : !shot.startTarget && Number(shot.trace) >= 0);
let traceActors = [];
function headOffset(actor) {
    actor.head ||= actor.player.model.getObjectByName('Head');
    if (!actor.head) return [0, 0];
    actor.player.model.updateMatrixWorld(true);
    const head = actor.head.getWorldPosition(new THREE.Vector3());
    const root = actor.player.model.getWorldPosition(new THREE.Vector3());
    return [-(head.x - root.x) / UNITS, (head.z - root.z) / UNITS];
}
/** Head offset of `actor` with its motion at `time`, leaving its pose as it was. */
function headOffsetAt(actor, time) {
    const action = actor.action;
    if (!action) return [0, 0];
    const previous = action.time;
    action.time = Math.min(time, action.getClip().duration);
    actor.player.animationMixer.update(0);
    const offset = headOffset(actor);
    action.time = previous;
    actor.player.animationMixer.update(0);
    return offset;
}
/** How far the shot's targets have moved since its first frame (Unity x, z). */
function traceDelta(live, shot, frame) {
    const objects = shot.objects;
    const start = targetCentre(live, objects, shot.start);
    const now = targetCentre(live, objects, frame);
    if (!start || !now) return null;
    if (TRACE_MODE === 'none') return [0, 0];
    const delta = TRACE_MODE === 'sway' ? [0, 0] : [now[0] - start[0], now[1] - start[1]];
    const targets = objects.map(position => traceActors.find(actor => actor.slot === live.slots[slotIndexAt(live, position)])).filter(actor => actor?.headNow);
    if ((TRACE_MODE === 'head' || TRACE_MODE === 'sway') && targets.length === objects.length) {
        let starts = traceStarts.get(shot);
        if (!starts) {
            starts = targets.map(actor => headOffsetAt(actor, shot.start / live.fps));
            traceStarts.set(shot, starts);
        }
        targets.forEach((actor, index) => {
            delta[0] += (actor.headNow[0] - starts[index][0]) / targets.length;
            delta[1] += (actor.headNow[1] - starts[index][1]) / targets.length;
        });
    }
    return delta;
}

// Standing head-bone height of the game's idols, in metres. Derived from this
// Live's FaceUp/BustUp targets against our idols at the same frames (ours
// stand ~7% taller); used to scale character-relative shots per target.
const SCSP_HEAD_HEIGHT = Number(params.get('scspHead')) || 1.27;
// Where the game aims each shooting type relative to targetBasePoint +
// targetNormalized (Unity metres), as scsp_mmd_tools calibrated against the
// game. Checked against the Monochromatic and アイノウ MVs: without them every
// close-up sits ~0.1-0.3 m low and heads land high in frame or above it.
// `?shootingOffset=0` turns them off for comparisons.
const SHOOTING_OFFSETS = params.get('shootingOffset') === '0' ? {} : {
    BustUp: [0, 0.1, 0.075],
    FaceUp: [0, 0.1, 0.05],
    UpperUp: [0, 0, 0.15],
    LowerUp: [0, -0.3, 0.2],
    FullBody: [0, 0, 0.4],
};
/** Size of the targeted idols relative to the game's (1 when unknown). */
function targetScale(live, objects) {
    const scales = (objects || []).map(position => live.slotScale?.[slotIndexAt(live, position)]).filter(value => value > 0);
    return scales.length ? scales.reduce((sum, value) => sum + value, 0) / scales.length : 1;
}

/** Head-bone height of a skinned model in its bind (standing) pose, world units. */
function restHeadHeight(model) {
    let height = 0;
    model.updateWorldMatrix(true, true);
    model.traverse(object => {
        if (height || !object.isSkinnedMesh) return;
        const index = object.skeleton.bones.findIndex(bone => bone.name === 'Head');
        if (index < 0) return;
        const bind = new THREE.Matrix4().copy(object.bindMatrix).multiply(new THREE.Matrix4().copy(object.skeleton.boneInverses[index]).invert());
        // Bind space -> world: the mesh's parent chain up to the model root, relative to its feet.
        height = new THREE.Vector3().setFromMatrixPosition(bind).y * model.scale.y;
    });
    return height;
}

/**
 * One shot's camera at `frame` in glTF metres: { position, quaternion, fov }.
 * The shot's samples are spread over its span through its easing curve and
 * joined smoothly (PCHIP), as the game's dense camera samples imply.
 */
function shotCamera(live, shot, frame, debug = {}) {
    const span = Math.max(1, shot.end - shot.start);
    const u = Math.min(1, Math.max(0, ((frame - shot.start) / span) * (shot.speed || 1)));
    const k = Math.min(1, Math.max(0, evalEasing(shot.easing, u))) * (shot.pos.length - 1);
    const channels = shotChannels(shot);
    const p = [0, 1, 2].map(n => sampleChannel(channels[n], k));
    const r = [3, 4, 5].map(n => sampleChannel(channels[n], k));
    const fov = sampleChannel(channels[6], k);
    // Positions and offsets are in the JSON frame (Unity turned 180 degrees);
    // target points come from the Unity root data.
    let unity;
    if (shot.relative) {
        // The game's idols are about 7% shorter than ours: scale the target
        // height and the camera offset by the targets' size so close-ups
        // frame our idols as the game frames its own.
        const k = debug.k ?? targetScale(live, shot.objects);
        // The game aims each shooting type a little off the target point
        // (SHOOTING_OFFSETS); scaled with the targets like the rest.
        const aim = debug.shootingOffset === false ? null : SHOOTING_OFFSETS[shot.type];
        const base = [0, 1, 2].map(n => shot.base[n] + shot.norm[n] * k + (aim ? aim[n] * k : 0));
        // targetBasePoint + targetNormalized is the targets' head at the
        // shot's first frame (it matches our idols' heads there to the
        // centimetre); see shotFollows for when the camera follows them after.
        if (debug.trace !== false && shotFollows(shot) && shot.objects?.length) {
            const delta = traceDelta(live, shot, frame);
            if (delta) { base[0] += delta[0]; base[2] += delta[1]; }
        }
        // offsetRotate turns the whole move (offset and view) about the target.
        const offset = new THREE.Vector3(-p[0], p[1], -p[2]).multiplyScalar(k);
        const turn = shotTurn(shot.rotate);
        if (turn) offset.applyQuaternion(turn);
        unity = [base[0] + offset.x, base[1] + offset.y, base[2] + offset.z];
    } else {
        unity = [-p[0], p[1], -p[2]];
    }
    const position = new THREE.Vector3(-unity[0], unity[1], unity[2]);
    // Unity yaw = pan + 180; the turn applies on top of the camera's own rotation.
    let rotation = unityEuler(r[0], r[1] + 180, r[2]);
    const turn = shot.relative ? shotTurn(shot.rotate) : null;
    if (turn) rotation = turn.multiply(rotation);
    const quaternion = unityToGltfQuat(rotation).multiply(FLIP_Y);
    const clampedFov = Math.min(120, Math.max(1, fov));
    applyShotTweak(quaternion, live.cameraTweaks?.[shot.start], clampedFov);
    return { position, quaternion, fov: clampedFov };
}

// moveTransition: the incoming shot eases in from where the outgoing camera
// was heading (its last pose carried on by its velocity, which decays over
// 0.15 s) with a smoothstep over the transition's seconds. The game's exact
// law is not known; this follows scsp_mmd_tools' compatible blend.
const TRANSITION_TAU = 0.15;
const transitionSpin = new THREE.Quaternion();
/**
 * Camera at `frame` in glTF metres: { position, quaternion, fov, shot }.
 * `debug` overrides for MV comparisons from the console
 * (livePlayer.cameraAt): { k: target scale, trace: false }.
 */
function cameraAt(live, frame, debug = {}) {
    const shots = live.shots;
    let index = 0;
    // A main shot resumed after a cut scene keeps its own timing (start) and
    // shows again from `visibleFrom` (build_live.py splice_cuts).
    for (let i = 0; i < shots.length; i += 1) { if ((shots[i].visibleFrom ?? shots[i].start) <= frame) index = i; else break; }
    return { ...blendedShotCamera(live, index, frame, debug), shot: shots[index] };
}

/** Shot `index`'s camera at `frame`, eased in from the camera it replaces. */
function blendedShotCamera(live, index, frame, debug, depth = 0) {
    const shot = live.shots[index];
    const camera = shotCamera(live, shot, frame, debug);
    const seconds = Number(shot.transition) || 0;
    const into = (frame - (shot.visibleFrom ?? shot.start)) / live.fps;
    if (seconds > 0 && index > 0 && into < seconds && depth < 8) {
        // Transitions can chain (アイノウ 82.5 s: a 1 s blend cut by the next
        // shot 0.34 s later): start from the camera as it was shown.
        const shown = shot.visibleFrom ?? shot.start;
        const end = blendedShotCamera(live, index - 1, shown, debug, depth + 1);
        const before = blendedShotCamera(live, index - 1, shown - 1, debug, depth + 1);
        const tau = TRANSITION_TAU * live.fps;
        // frames the outgoing motion carries on for, decaying
        const carry = tau * (1 - Math.exp(-(into * live.fps + 1) / tau));
        const predicted = end.position.clone().addScaledVector(end.position.clone().sub(before.position), carry);
        transitionSpin.copy(before.quaternion).invert().premultiply(end.quaternion);
        const predictedQuaternion = end.quaternion.clone().slerp(end.quaternion.clone().premultiply(transitionSpin), Math.min(30, carry));
        const predictedFov = end.fov + (end.fov - before.fov) * carry;
        const u = Math.min(1, into / seconds);
        const w = u * u * (3 - 2 * u);
        camera.position.lerpVectors(predicted, camera.position, w);
        // slerpQuaternions(a, b) copies a into the target first: b must not be the target itself.
        camera.quaternion.copy(predictedQuaternion.slerp(camera.quaternion, w));
        camera.fov = Math.min(120, Math.max(1, predictedFov + (camera.fov - predictedFov) * w));
    }
    return camera;
}

/**
 * Hand framing fixes for one particular Live, not part of the SCSP camera
 * format: `camera-tweaks.json` next to live.json maps a shot's start frame to
 * { look: [x, y] }, turning the view right/up by that many half screen
 * heights (negative: left/down) at the shot's current zoom.
 */
const tweakTurn = new THREE.Quaternion();
function applyShotTweak(quaternion, tweak, fov) {
    const [x = 0, y = 0] = tweak?.look || [];
    if (!x && !y) return;
    const half = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    tweakTurn.setFromEuler(new THREE.Euler(Math.atan(y * half), -Math.atan(x * half), 0, 'YXZ'));
    quaternion.multiply(tweakTurn);
}

// --- Motion -----------------------------------------------------------------
async function loadMotionClip(slot, restHipsY, bakeRestHipsY) {
    const buffer = await (await fetch(DATA + slot.motion)).arrayBuffer();
    const data = new Float32Array(buffer);
    const bones = slot.bones;
    const stride = 3 + bones.length * 4;
    const frames = Math.floor(data.length / stride);
    const times = new Float32Array(frames);
    for (let f = 0; f < frames; f += 1) times[f] = f / 60;
    const scale = restHipsY > 0 && bakeRestHipsY > 0 ? restHipsY / bakeRestHipsY : 1;
    const hips = new Float32Array(frames * 3);
    const rotations = bones.map(() => new Float32Array(frames * 4));
    for (let f = 0; f < frames; f += 1) {
        const o = f * stride;
        hips[f * 3] = -data[o] * scale;
        hips[f * 3 + 1] = data[o + 1] * scale;
        hips[f * 3 + 2] = data[o + 2] * scale;
        for (let b = 0; b < bones.length; b += 1) {
            const q = o + 3 + b * 4;
            const out = rotations[b];
            out[f * 4] = data[q];
            out[f * 4 + 1] = -data[q + 1];
            out[f * 4 + 2] = -data[q + 2];
            out[f * 4 + 3] = data[q + 3];
        }
    }
    const tracks = [new THREE.VectorKeyframeTrack('Hips.position', times, hips)];
    bones.forEach((name, b) => tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, rotations[b])));
    return new THREE.AnimationClip(`scsp-${slot.slot}`, frames / 60, tracks);
}

function takeOverMotion(player, clip) {
    const mixer = player.animationMixer;
    if (!mixer) return null;
    mixer.stopAllAction();
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    player.liveActions = [action];
    if (player.fadingActions) player.fadingActions.length = 0;
    player.autoIdleAdditiveOnHold = false;
    // The audio clock sets the time; the actor's own loop must not advance it.
    mixer.timeScale = 0;
    return action;
}

// --- Stage --------------------------------------------------------------------
const HIDDEN_MATERIAL = new THREE.MeshBasicMaterial({ visible: false });
async function loadStage(live) {
    const gltf = await new GLTFLoader().loadAsync(DATA + live.stage);
    const scene = new THREE.Scene();
    const root = gltf.scene;
    root.scale.setScalar(UNITS);
    root.traverse(object => {
        if (object.userData?.inactive) object.visible = false;
        // A disabled MeshRenderer: the object stays (children, timeline) but draws
        // nothing. GLTFLoader makes a node with a mesh the Mesh itself, so hiding
        // it would hide its children too (the top light cones under light_neck):
        // its own primitives get an invisible material instead.
        if (object.userData?.rendererOff) {
            object.traverse(child => {
                if (!child.isMesh || !(child === object || child.userData?.goId == null)) return;
                child.material = Array.isArray(child.material) ? child.material.map(() => HIDDEN_MATERIAL) : HIDDEN_MATERIAL;
            });
        }
        if (!object.isMesh) return;
        for (const material of [object.material].flat()) {
            if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
            if (material.transparent) material.depthWrite = false;
        }
    });
    // The rooftop set stands inside the dome arena (Stage_005*, kyakuseki
    // audience): shots towards the audience show it. The timeline switches
    // both together, so nothing is hidden here.
    scene.add(root);
    // Unity blend modes, depth bias, render queues and the stage shaders'
    // scrolling/light-map behaviour.
    // Unity wrap modes the glTF export lost (export_texture_wrap.py).
    const wrap = await fetch(DATA + 'stage/texture-wrap.json').then(response => (response.ok ? response.json() : {})).catch(() => ({}));
    // Compiled pass state of the stage shaders, read from the game's bundles
    // (export_shaders.py); older conversions have none.
    const shaders = await fetch(DATA + 'stage/shaders.json').then(response => (response.ok ? response.json() : null)).catch(() => null);
    const reflection = await fetch(DATA + 'stage/reflection.json').then(response => (response.ok ? response.json() : null)).catch(() => null);
    const materials = upgradeStageMaterials(root, DATA + 'stage/', { unit: UNITS, wrap, shaders, probe: reflection });
    console.info('[Live] stage materials', materials.counts);
    const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 6000);
    return { scene, camera, root, materials, shaders, wrap };
}

// --- Boot -----------------------------------------------------------------------
const live = await fetch(DATA + 'live.json').then(response => {
    if (!response.ok) throw new Error(`Live 清单读取失败（${response.status}）`);
    return response.json();
}).catch(error => {
    status('无法载入 Live 清单，请检查资源路径。');
    throw error;
});
if (!Array.isArray(live?.slots) || !live.slots.length) {
    status('Live 清单缺少角色槽位。');
    throw new Error('Live manifest has no actor slots');
}
const CAST = parseLiveCast(params.get('cast'), Object.values(SCENE_IDOLS), undefined, live.slots.length);
// Exported costumes (outfit-manifest.json) are merged into the library;
// without it the panel keeps the built-in Default / Agitato choices.
const library = await loadResourceLibrary().catch(error => { console.warn('[Live] costume library unavailable', error); return null; });
const OUTFITS_BY_IDOL = new Map((library?.config?.idols || []).map(idol => [idol.id, exportedOutfits(idol)]));
const costumeOptionsFor = idolId => liveCostumeOptions(idolId, (OUTFITS_BY_IDOL.get(idolId) || []).map(outfit => outfit.key));
const CAST_COSTUMES = parseLiveCostumes(params.get('costumes'), CAST, costumeOptionsFor);
setupCastControls(CAST, CAST_COSTUMES, live.slots.length, OUTFITS_BY_IDOL, costumeOptionsFor);
// Optional per-Live framing fixes (see applyShotTweak).
const cameraTweaks = await fetch(DATA + 'camera-tweaks.json').then(response => (response.ok ? response.json() : null)).catch(() => null);
live.cameraTweaks = cameraTweaks?.shots || null;
qs('lvSeek').max = String(live.frames / live.fps);
status('正在加载舞台…');
const stage = await loadStage(live);
// The Live's own stage direction: objects switching on/off, light rigs,
// screens and props animated by the exported Unity Timeline.
// The song's original lineup (lip-sync names, e.g. nightp_mei) picks the
// timeline's lineup variants (Bloom_Mei, PersonalLight_Mei, ...), as the MV.
const lineup = live.slots.map(slot => /_([a-z]+)_mouth\.json$/i.exec(slot.mouth || '')?.[1]).filter(Boolean);
const stageTimeline = new StageTimeline(stage.root, await (await fetch(DATA + 'timeline.json')).json(), { characters: lineup });
console.info('[Live] stage timeline', stageTimeline.stats);
const screenVideos = new LiveScreenVideos(stageTimeline.nodeByGo, live.screens, DATA);
console.info('[Live] screen videos', screenVideos.tracks.length);
// Rigs the game's scripts keep on an idol (live.json followers, e.g. the
// spotlight cones' PositionConstraintNN): moved onto that stage position's
// root each frame, keeping their own height.
const followers = (live.followers || []).map(entry => ({ ...entry, node: stageTimeline.nodeByGo.get(entry.go) })).filter(entry => entry.node);
// Displays the game fills with a live capture at runtime (live.json
// captureDisplays). アイノウ's phone screen: its main layer is the capture
// (the dark stage the camera looks at through it, 0-1.68 s), its sub layer
// the lit screen that remains when the timeline fades _MainAlpha out
// (1.68-1.88 s, the MV's brightening). The capture is not reproducible, so
// the display shows only its sub layer, at opacity 1 - _MainAlpha.
const captureMeshes = [];
for (const entry of live.captureDisplays || []) {
    stageTimeline.nodeByGo.get(entry.go)?.traverse(object => { if (object.isMesh) captureMeshes.push(object); });
}
function hideCaptureDisplays() {
    for (const mesh of captureMeshes) {
        for (const material of [mesh.material].flat()) {
            const capture = material.onBeforeCompile?.gkAllInOneUniforms?.gkMainAlpha?.value ?? 1;
            material.visible = capture < 0.999;
            if (!material.visible) continue;
            material.transparent = true;
            material.blending = THREE.NormalBlending;
            material.opacity = Math.min(material.opacity, 1 - capture);
            material.depthWrite = capture <= 0.001;
        }
    }
}
const followerWorld = new THREE.Vector3();
function applyFollowers(frame) {
    const f0 = Math.floor(frame);
    const t = frame - f0;
    for (const follower of followers) {
        const root = live.slots[slotIndexAt(live, follower.position)]?.root;
        if (!root?.length) continue;
        const a = root[Math.min(f0, root.length - 1)];
        const b = root[Math.min(f0 + 1, root.length - 1)];
        const parent = follower.node.parent;
        parent.updateWorldMatrix(true, false);
        // Unity root (x, z) -> glTF (mirror X) -> stage units, as the idols are posed.
        followerWorld.set(-lerp(a[0], b[0], t) * UNITS, 0, lerp(a[1], b[1], t) * UNITS);
        parent.worldToLocal(followerWorld);
        follower.node.position.x = followerWorld.x;
        follower.node.position.z = followerWorld.z;
    }
}
// Camera-bound rigs: decorations held in front of the lens, the shutter's
// overlay camera, and the foreground split against the idols.
const constraints = await fetch(DATA + 'constraints.json').then(response => (response.ok ? response.json() : {})).catch(() => ({}));
const backgroundScreenMeshes = screenVideos.tracks.filter(track => track.behindActors).flatMap(track => track.meshes);
const rig = new LiveStageRig(stage.root, constraints, { unit: UNITS, backgroundMeshes: backgroundScreenMeshes });
// Unity Aim/Position/Scale constraints (moving heads, light cones and spots
// following the idols, beam lengths). Their sources include the idols' mount
// points, MountPoint/mtp_char_NN_<Bone> for stage position NN + 1.
const unityConstraints = new UnityConstraints(stageTimeline.nodeByGo, constraints.unityConstraints || [], { unit: UNITS });
const mountPointCache = new Map();
const mountBone = (index, bone) => {
    const actor = actors.find(entry => slotPosition(entry.slot) === index + 1);
    if (!actor || actor.entry?.present === false || !actor.player.model) return null;
    actor.mountBones ||= new Map();
    if (!actor.mountBones.has(bone)) actor.mountBones.set(bone, actor.player.model.getObjectByName(bone) || null);
    return actor.mountBones.get(bone);
};
let stageParticles = null;
if (live.particles || live.particleSystems || /189\s*TokyoG/i.test(live.title || '')) {
    status('正在加载 Live 特效贴图…');
    try {
        if (live.particles) {
            const url = new URL(live.particles, new URL(DATA, location.href));
            stageParticles = await LiveParticleTracks.load(stage.camera, stage.scene, stageTimeline, url, UNITS);
        } else if (live.particleSystems) {
            // Exports that record particle materials get the full simulation
            // (fireworks, lasers, splashes); older ones keep the simple sprites.
            stageParticles = await LiveParticleSim.load(stageTimeline, stage.camera, DATA, UNITS, { shaders: stage.shaders, duration: live.frames / live.fps, wrap: stage.wrap })
                || await LiveSceneParticleSystems.load(stageTimeline, stage.camera, DATA, UNITS);
            console.info('[Live] scene particle systems', stageParticles.stats);
        } else {
            stageParticles = await LiveStageParticles.load(stage.camera, stage.scene, stageTimeline,
                DATA, time => cameraAt(live, time * live.fps, { trace: false }), UNITS);
        }
    } catch (error) {
        status(`Live 特效加载失败：${error.message}`);
        throw error;
    }
}
console.info('[Live] stage rig', rig.stats, 'unity constraints', unityConstraints.stats);
// Idol drop shadows and reflections on the rooftop floor (y = 0).
const floorReceivers = [];
stage.root.traverse(object => { if (object.isMesh && /op_floor01/.test([object.material].flat()[0]?.name || '')) floorReceivers.push(object); });
const floor = new LiveFloor({ floorY: 0, receivers: floorReceivers });
// Prism/Effect/Water samples a planar reflection of the scene; ours mirrors
// the idols in a second LiveFloor plane at the water's surface.
let waterMirror = null;
if (stage.materials.waterMeshes?.length) {
    stage.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const mesh of stage.materials.waterMeshes) box.expandByObject(mesh);
    waterMirror = new LiveFloor({ floorY: box.max.y });
    waterMirror.reflectionStrength.value = 1; // the water shader applies its own strength
    stage.materials.setWaterReflection(waterMirror.reflectionTarget.texture, waterMirror.reflectionMatrix.value);
    console.info('[Live] water surfaces', stage.materials.waterMeshes.length, 'at y', (box.max.y / UNITS).toFixed(2), 'm');
}
// Giken/3d/GroundPlane adds F0 x a planar reflection of the scene: one
// LiveFloor mirror per floor height (nightp: the island and main floors at 0 m,
// the outer deck at 2.5 m; one shared mirror put the island's reflections 5 m
// off). Floors are left out of their own reflection, and so are transparent
// effects and particles: the MV's floors mirror no beams or light pillars.
const groundMirrors = [];
if (stage.materials.groundMeshes?.length) {
    stage.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const byHeight = new Map();
    for (const mesh of stage.materials.groundMeshes) {
        box.setFromObject(mesh);
        if (box.max.y - box.min.y > 0.05 * UNITS) continue; // stairs and slopes keep the nearest mirror below
        const key = Math.round(box.max.y / (0.05 * UNITS));
        if (!byHeight.has(key)) byHeight.set(key, { floorY: box.max.y, meshes: [] });
        byHeight.get(key).meshes.push(mesh);
    }
    const levels = [...byHeight.values()].sort((a, b) => a.floorY - b.floorY);
    for (const mesh of stage.materials.groundMeshes) {
        if (levels.some(level => level.meshes.includes(mesh))) continue;
        box.setFromObject(mesh);
        const below = levels.filter(level => level.floorY <= box.max.y + 1e-3).pop() || levels[0];
        below?.meshes.push(mesh);
    }
    for (const level of levels) {
        const mirror = new LiveFloor({ floorY: level.floorY });
        mirror.reflectionStrength.value = 1; // the floor shader applies F0
        stage.materials.setFloorReflection(mirror.reflectionTarget.texture, mirror.reflectionMatrix.value, level.meshes);
        groundMirrors.push(mirror);
    }
    console.info('[Live] ground planes', stage.materials.groundMeshes.length, 'mirrors at y', levels.map(level => (level.floorY / UNITS).toFixed(2)).join(', '), 'm');
}
let mirrorHidden = null;
const groundMirrorHidden = () => {
    if (mirrorHidden) return mirrorHidden;
    mirrorHidden = [...stage.materials.groundMeshes];
    stage.root.traverse(object => {
        if (object.isMesh && [object.material].flat().every(material => material.transparent)) mirrorHidden.push(object);
    });
    for (const system of stageParticles?.systems || []) if (system.group) mirrorHidden.push(system.group);
    return mirrorHidden;
};
// Audience glow sticks from the exported seat grids.
const audience = await fetch(DATA + 'audience.json').then(response => (response.ok ? response.json() : null)).catch(() => null);
const cyalume = audience ? createCyalume(stage.root, audience, { unit: UNITS }) : null;
// The seat blocks are flat grey placeholders under the game's crowd; in the
// MV the stands read as a dark crowd under the glow sticks.
stage.root.traverse(object => {
    if (!object.isMesh) return;
    for (const material of [object.material].flat()) if (material.name === 'mt_kyakuseki') material.color.setRGB(0.03, 0.03, 0.04);
});
const cyalumeTrack = stageTimeline.effectTracks.find(track => track.effect === 'cyalume') || null;
console.info('[Live] floor receivers', floorReceivers.length, 'glow sticks', cyalume?.count || 0);

status('正在加载偶像模型…');
await app.customBackgroundsReady?.catch?.(() => {});
const script = CAST.map((id, index) => `<beat id="lv-${index}" speaker="${NAME_BY_ID[id] || id}" costume="${CAST_COSTUMES[index]}" cue="idle" look="camera" wait="none"><display lang="zh">…</display></beat>`).join('\n');
app.elements.script.value = script;
app.compile();
let ok = false;
let promise;
do {
    promise = app.preloadPromise;
    ok = await promise;
} while (!ok && promise !== app.preloadPromise);
app.stop?.();
if (!ok) {
    status('偶像模型没有加载成功，请刷新重试。');
    throw new Error('preload failed');
}
app.scenePool?.present?.('', null);
app.applyBackground?.({ background: '' });
if (live.stageBackdrop === 'aiknow-cap2') {
    qs('lvBackground').style.backgroundImage = 'radial-gradient(ellipse 78% 74% at 51% 42%, #4b1d5a 0%, #30133f 61%, #100813 100%)';
}

const actors = [];
for (const [index, id] of CAST.entries()) {
    const entry = app.director.entryFor?.(id, { [id]: CAST_COSTUMES[index] }) || app.director.entries.get(id);
    const slot = live.slots[index];
    if (!entry?.player?.model || !slot) continue;
    const player = entry.player;
    entry.present = true;
    entry.view.show(true);
    player.setPresentationActive?.(true);
    player.setStageScene?.(null);
    player.composeSharedPostPerLayer = true;
    player.setShotFrame?.({ scale: 1, shiftX: 0, originY: 0.5 });
    player.setCrowdBudget?.({ count: 1, focused: true });
    player.setAttentionTarget?.('none');
    if (player.paused) player.resume();
    let restHipsY = 0;
    player.model.traverse(object => { if (!restHipsY && object.name === 'Hips') restHipsY = object.position.y; });
    status(`正在转换动作 ${index + 1}/${CAST.length}…`);
    const clip = await loadMotionClip(slot, restHipsY, live.bakeRestHips[1]);
    const action = takeOverMotion(player, clip);
    // Cut scenes (build_live.py splice_cuts): this idol's own motion in each
    // cut that animates her stage position, loaded beside the main motion.
    const cutActions = [];
    for (const cut of live.cuts || []) {
        const cutEntry = (cut.actors || []).find(item => item.position === slotPosition(slot));
        if (!cutEntry) continue;
        const cutClip = await loadMotionClip({ slot: `${slot.slot}-${cut.id}`, motion: cutEntry.motion, bones: cutEntry.bones }, restHipsY, live.bakeRestHips[1]);
        const cutAction = player.animationMixer.clipAction(cutClip);
        cutAction.setLoop(THREE.LoopOnce, 1);
        cutAction.clampWhenFinished = true;
        cutAction.enabled = false;
        cutAction.play();
        cutActions.push({ cut, entry: cutEntry, action: cutAction });
    }
    actors.push({ id, entry, player, slot, action, cutActions });
}
actors.forEach((actor, index) => actor.entry.view.setOrder?.(index + 1));
// Per-slot size against the game's idols (character-relative camera shots).
traceActors = actors;
live.slotScale = live.slots.map((_slot, index) => {
    const actor = actors.find(item => item.slot === live.slots[index]);
    const head = actor ? restHeadHeight(actor.player.model) / UNITS : 0;
    return head > 0 ? Math.min(1.25, Math.max(0.8, head / SCSP_HEAD_HEIGHT)) : 1;
});
console.info('[Live] slot scale vs game idols', live.slotScale.map(value => value.toFixed(3)));

async function loadOptionalTrack(path, parse) {
    if (!path) return null;
    try {
        const response = await fetch(DATA + path);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return parse(await response.json());
    } catch (error) {
        console.warn(`[Live] face track unavailable: ${path}`, error);
        return null;
    }
}
await Promise.all(actors.map(async actor => {
    const [expression, mouth] = await Promise.all([
        loadOptionalTrack(actor.slot.expression, source => createFaceExpressionTrack(source, live.fps)),
        loadOptionalTrack(actor.slot.mouth, source => createMouthTrack(source, { adjustmentFrames: actor.slot.mouthOffsetFrames })),
    ]);
    actor.player.setTalkLevel?.(0, { active: false, isTalk: false });
    actor.player.endTalkMorphTakeover?.();
    actor.face = new LiveFaceRig(actor.player, { expression, mouth, visemes: actor.slot.visemes, mouthExpressionMorph: actor.slot.mouthExpressionMorph });
}));

// Render the converted SCSP stage through its own post pass under the actor layers.
const shared = app.director.stage;
const stagePost = shared.createPostPass();
shared.backgroundPost = stagePost;
shared.backgroundVisible = true;
shared.backgroundSceneId = 'scsp-live';
const frontPost = shared.createPostPass();
// The foreground holds camera-locked decorations (frames, hearts, shutter):
// TAA reprojection smears them while the camera moves. Draw it with FXAA.
// (At a render scale above 1 the shared targets must keep TAA's size.)
if (!HIGH_QUALITY) frontPost.setQuality({ taa: false, fxaa: true, renderScale: 1 });
// A Live may select its captured shader set in live.json. `?captured=0/1`
// overrides that choice for a direct A/B comparison.
let capturedShaders = null;
const useCapturedShaders = params.has('captured')
    ? params.get('captured') === '1'
    : live.capturedShaders === true;
if (useCapturedShaders) {
    try {
        const { applyCapturedShaders } = await import('./live-captured-shaders.js?v=20261119-captured-v9');
        capturedShaders = await applyCapturedShaders({ root: stage.root, renderer: shared.renderer, camera: stage.camera, base: DATA + 'captured/', unit: UNITS });
        console.info('[Live] captured shaders', capturedShaders.count, 'draws,', capturedShaders.materials.length, 'materials', capturedShaders.failures.slice(0, 5));
        window.liveCapturedShaders = capturedShaders;
    } catch (error) {
        console.warn('[Live] captured shaders unavailable', error);
    }
}
const drawingSize = new THREE.Vector2();
function syncStageAspect() {
    const renderer = shared.renderer;
    const target = renderer.getRenderTarget();
    const size = renderer.getDrawingBufferSize(drawingSize);
    const aspect = (target ? target.width / target.height : size.x / size.y) || 16 / 9;
    if (Math.abs(stage.camera.aspect - aspect) > 1e-6) {
        stage.camera.aspect = aspect;
        stage.camera.updateProjectionMatrix();
    }
    return aspect;
}
const drawingBuffer = new THREE.Vector2();
// The stage's linear view depth (stage units, 0 = nothing drawn), copied from
// its post pass right after the stage renders: the shared depth buffer is
// reused by every later layer. Idol layers are then hidden where opaque stage
// geometry is nearer (live-portrait presentLayer): an idol behind a lounger.
const stageDepth = {
    target: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false }),
    material: new THREE.ShaderMaterial({
        uniforms: { gkDepth: { value: null }, gkNF: { value: new THREE.Vector2(0.1, 1000) } },
        vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
        fragmentShader: `uniform sampler2D gkDepth; uniform vec2 gkNF; varying vec2 vUv;
void main(){ float d = texture2D(gkDepth, vUv).r; float z = gkNF.x * gkNF.y / max(gkNF.y - d * (gkNF.y - gkNF.x), 1e-6);
gl_FragColor = vec4(d < 0.999999 ? z : 0.0, 0.0, 0.0, 1.0); }`,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
    }),
    scene: new THREE.Scene(),
    camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    valid: false,
};
stageDepth.target.texture.minFilter = stageDepth.target.texture.magFilter = THREE.NearestFilter;
stageDepth.target.texture.generateMipmaps = false;
{
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), stageDepth.material);
    quad.frustumCulled = false;
    stageDepth.scene.add(quad);
}
function copyStageDepth(renderer) {
    const depth = stagePost.depth;
    stageDepth.valid = false;
    if (!depth?.image?.width || !stage.camera.isPerspectiveCamera) return;
    if (stageDepth.target.width !== depth.image.width || stageDepth.target.height !== depth.image.height) {
        stageDepth.target.setSize(depth.image.width, depth.image.height);
    }
    stageDepth.material.uniforms.gkDepth.value = depth;
    stageDepth.material.uniforms.gkNF.value.set(stage.camera.near, stage.camera.far);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(stageDepth.target);
    renderer.render(stageDepth.scene, stageDepth.camera);
    renderer.setRenderTarget(previous);
    stageDepth.valid = true;
}
// 3 cm plus 0.3 % of the distance keeps feet on the floor visible.
shared.layerOcclusion = () => (stageDepth.valid && params.get('occlusion') !== '0'
    ? { stageDepth: stageDepth.target.texture, bias: [0.03 * UNITS, 0.003] } : null);
// One screen pass, as the game's URP Uber over the whole frame: stage, idol
// and foreground layers are accumulated raw (linear HDR), then the stage's
// post pass applies Bloom, vignette and the colour grade once. Bloom then
// spreads across layers (the star and heart glow over the idols). The shared
// renderer only accumulates when every layer's post settings match, which a
// Live's idols (actorSettings) and stage do not; they share the grade anyway.
// `?screenPost=0` keeps the per-layer path for comparison.
if (params.get('screenPost') !== '0') {
    // The screen pass is the whole grade: the Gakumas look after it (x1.1
    // saturation, warm tint, its own small bloom) turned the MV's cool
    // lavender night warm.
    shared.lookPass.setLook?.({ contrast: 1, saturation: 1, warmth: [1, 1, 1] });
    shared.lookPass.setBloom?.({ intensity: 0 });
    // SCSP blends its effects in a gamma-valued buffer: nightp's star stroke
    // over an idol's face reads (1.04, 0.89, 0.74) in the game's frame (crossing
    // the Bloom knee), ~0.77 when blended linearly.
    shared.foregroundGammaBlend = true;
    shared.canAccumulate = layers => {
        const background = shared.backgroundLayer && shared.backgroundVisible ? shared.backgroundPost : null;
        if (!background?.active || shared.backgroundPlate) return false;
        const passes = [background, ...layers.map(actor => actor?.postPass)];
        if (passes.some(pass => !pass?.active)) return false;
        const colorType = background.color?.texture?.type;
        if (!passes.every(pass => pass.color?.texture?.type === colorType)) return false;
        const floatingPoint = colorType === THREE.HalfFloatType || colorType === THREE.FloatType;
        if (floatingPoint && !(shared.renderer.capabilities?.isWebGL2 && shared.renderer.extensions?.has?.('EXT_float_blend'))) return false;
        shared.accumulationType = colorType;
        return true;
    };
}
const idolScenes = () => actors.filter(actor => actor.player.model?.visible && actor.entry.present !== false).map(actor => actor.player.scene);
shared.backgroundLayer = () => {
    const renderer = shared.renderer;
    syncStageAspect();
    stage.camera.layers.set(LAYER_STAGE);
    const scenes = idolScenes();
    renderer.getDrawingBufferSize(drawingBuffer);
    floor.renderReflection(renderer, stage.camera, scenes, drawingBuffer.x, drawingBuffer.y);
    waterMirror?.renderReflection(renderer, stage.camera, scenes, drawingBuffer.x, drawingBuffer.y);
    for (const mirror of groundMirrors) {
        mirror.renderReflection(renderer, stage.camera, [stage.scene, ...scenes], drawingBuffer.x, drawingBuffer.y, {
            hidden: groundMirrorHidden(),
            layers: 1 | (1 << LAYER_STAGE) | (1 << LAYER_FRONT),
        });
    }
    const layer = stagePost.render(
        () => {
            renderer.render(stage.scene, stage.camera);
            floor.renderShadows(renderer, stage.camera, scenes);
        },
        stage.camera,
        {
            present: false,
            composite: !shared.accumulating,
            velocityRoot: stage.root,
        },
    );
    copyStageDepth(renderer);
    return layer;
};
// Paraffin light leak and ScreenEdgeColor over the finished frame.
const screenTint = new LiveScreenTint();
shared.afterCompose = renderer => screenTint.render(renderer);
// Stage parts in front of every idol, then the shutter's overlay camera.
shared.foregroundLayer = () => {
    const overlay = rig.overlayActive;
    if (!rig.frontCount && !overlay && !stageParticles?.visible) return null;
    const renderer = shared.renderer;
    const aspect = syncStageAspect();
    if (overlay) rig.update(stage.camera, aspect);
    return frontPost.render(
        () => {
            stage.camera.layers.set(LAYER_FRONT);
            renderer.render(stage.scene, stage.camera);
            stage.camera.layers.set(LAYER_STAGE);
            if (overlay) {
                const autoClear = renderer.autoClear;
                renderer.autoClear = false;
                renderer.clearDepth();
                renderer.render(stage.scene, rig.overlayCamera);
                renderer.autoClear = autoClear;
            }
        },
        stage.camera,
        {
            present: false,
            composite: !shared.accumulating,
            velocityRoot: stage.root,
        },
    );
};

const audio = new Audio(DATA + live.audio);
audio.preload = 'auto';
const requestedTime = Math.max(0, Math.min(live.frames / live.fps, Number(params.get('t')) || 0));
const restorePlayhead = () => {
    if (!requestedTime) return;
    audio.currentTime = requestedTime;
};
audio.addEventListener('loadedmetadata', restorePlayhead, { once: true });
if (audio.readyState >= 1) restorePlayhead();
for (const actor of actors) {
    // The normal actor loop also updates facial/talking overlays. Apply the
    // imported face last, immediately before rendering, from the audio clock.
    actor.faceDriver = () => actor.face.apply(audio.currentTime || 0);
    actor.player.facialFrameDriver = actor.faceDriver;
}
let scrubbing = false;
let exporting = false;
let liveTickId = 0;
let exportAbort = null;
const playButton = qs('lvPlay');
playButton.disabled = false;
playButton.addEventListener('click', () => {
    if (audio.paused) {
        void audio.play().catch(() => status('音频无法播放，请检查音频文件。'));
    } else audio.pause();
});
audio.addEventListener('play', () => { status(''); playButton.textContent = '暂停'; });
audio.addEventListener('pause', () => { playButton.textContent = '播放'; });
const seek = qs('lvSeek');
seek.addEventListener('input', () => { scrubbing = true; audio.currentTime = Number(seek.value); });
seek.addEventListener('change', () => { scrubbing = false; lastLiveTime = null; });
const recordButton = qs('lvRecord');
const recordProgress = qs('lvRecordProgress');
const recordStatus = qs('lvRecordStatus');
const recordDownload = qs('lvRecordDownload');
const loopbackHost = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
recordButton.disabled = !loopbackHost || typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function';
const recordButtonUnavailable = recordButton.disabled;
if (!loopbackHost) recordStatus.textContent = '录像导出需要本机播放器服务';
else if (recordButton.disabled) recordStatus.textContent = '当前浏览器不支持逐帧视频编码';
recordButton.addEventListener('click', () => {
    if (exportAbort) {
        exportAbort.abort();
        return;
    }
    void exportVideo();
});
const fmt = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

// --- Post-processing from the Live timeline ---------------------------------
// SCSP's clips carry URP Volume values; scenePost() turns a Volume stack into
// the player's post settings (grading in LutBuilder order, bloom, vignette).
const vec4 = value => (Array.isArray(value) ? { x: value[0], y: value[1], z: value[2], w: value[3] ?? 0 } : undefined);
function postSettings(fx, { urpBloom = true } = {}) {
    const stack = {};
    const active = {};
    const b = fx.bloom;
    if (b?.enable) {
        // URP bloom multiplies by `intensity`; the player's VLBloom uploads 2^(i/10)-1.
        // The stage takes URP's soft knee (half the threshold) and
        // luminance-normalised tint, as the game's composite constants show
        // (tint x(1.38, 0.69, 2.90) in アイノウ): the safety pins' neon glow.
        // Our toon idols sit brighter than the game's, so their layers keep
        // the hard threshold and plain tint, or skin and hair wash out.
        // URP also blends its mip levels by scatter instead of summing them
        // (summing made the bear and the pins several times too bright).
        const urp = urpBloom ? { knee: 0.5, normalizeTint: true, urpScatter: Number.isFinite(b.scatter) ? b.scatter : 0.7 } : {};
        // SCSP renders into a gamma-valued buffer: its bloom prefilter compares
        // those values with the linearized threshold (Uber/prefilter, nightp
        // captures), so far fewer pixels bloom than in a linear buffer.
        // The scene buffer is linear here, so gammaSource converts sampled
        // pixels to gamma before thresholding. Unity linearizes the serialized
        // threshold (1.2 becomes ~1.52); GakumasPostPass.sync() already does
        // that, so pass it as authored. (Converting here as well put the
        // threshold at ~2.6 and the knee at 1.3: nothing on the idols, the
        // star or the heart bloomed, against the game's 0.76 knee.)
        const threshold = Number.isFinite(b.threshold) ? b.threshold : 1;
        stack.VLBloom = { intensity: 10 * Math.log2(1 + Math.max(0, b.intensity || 0)), threshold, diffusion: b.diffusion, color: b.color, gammaSource: true, ...urp };
        active.VLBloom = true;
    }
    const c = fx.colorAdjustments;
    if (c?.enable) {
        stack.ColorAdjustments = { postExposure: c.postExposure, contrast: c.contrast, saturation: c.saturation, hueShift: c.hueShift, colorFilter: c.colorFilter };
        active.ColorAdjustments = true;
    }
    const l = fx.liftGammaGain;
    if (l?.enable) {
        stack.LiftGammaGain = { lift: vec4(l.lift), gamma: vec4(l.gamma), gain: vec4(l.gain) };
        active.LiftGammaGain = true;
    }
    // URP Chromatic Aberration (アイノウ's opening and flashes): the shared
    // post's URP fast path, as in the game's uber pass.
    const ca = fx.chromaticAberration;
    if (ca?.enable && Number(ca.intensity) > 0) {
        stack.ChromaticAberration = { intensity: Number(ca.intensity) };
        active.ChromaticAberration = true;
    }
    const v = fx.vignette;
    if (v?.enable) {
        stack.Vignette = { color: v.color, center: v.center ? { x: v.center[0], y: v.center[1] } : undefined, intensity: v.intensity, smoothness: v.smoothness };
        active.Vignette = true;
    }
    return scenePost(stack, active, 'scsp-live');
}

// --- Scene light from the Live timeline ---------------------------------------
// Lighting: the scene light colour (stage materials take it by their
// _LightInfluence). PersonalLight: each idol's light. CharacterLighting: the
// idols' rim light. Rotation: the main light's direction, used for the drop
// shadows. Idol light is relative to the Live's opening (daylight) values, so
// daytime keeps the player's tuned look and evening and night shift from it.
const srgbToLinear = value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const LIGHT_REFERENCE = { lighting: [0.9, 0.9, 0.9], personal: [0.52, 0.48135, 0.45676], rim: 2.7093 * 1.35 };
// Share of the scene light's change that reaches the idols, and their overall
// level, fitted to nightp's MV (idol faces at 0:16-0:20 and 2:08-2:30).
const IDOL_SCENE_LIGHT = 0.65;
const IDOL_LIGHT_SCALE = 0.75;
const lightDirection = new THREE.Vector3();
const mainLightDirection = new THREE.Vector3();
const shadowRight = new THREE.Vector3();
const shadowForward = new THREE.Vector3();
function applyLighting(fx, time) {
    const lighting = fx.lighting;
    const lightColor = lighting?.color || LIGHT_REFERENCE.lighting;
    const intensity = Number.isFinite(lighting?.intensity) ? lighting.intensity : 1;
    stage.materials.setLight?.(lightColor.slice(0, 3).map(value => srgbToLinear(value) * intensity));
    // Shaders that shade by the main light (water): gamma colour x intensity,
    // direction from the Rotation clips.
    const rotationEuler = fx.rotation?.eulerRotation;
    stage.materials.setMainLight?.({
        color: lightColor.slice(0, 3).map(value => value * intensity),
        direction: rotationEuler ? unityLightDirection(rotationEuler, mainLightDirection) : null,
    });
    capturedShaders?.setLighting({ color: lightColor, intensity, rotation: fx.rotation?.eulerRotation || null });
    // Relative to the reference Live's daylight, in linear light like the
    // personal light below (the game lights idols in gamma space). As a plain
    // gamma ratio nightp's night light (0.53, 0.59, 0.85) came out 0.6-0.9 of
    // daylight and the idols stood bright and neutral against the MV's dim,
    // blue-purple ones; linear it is (0.31, 0.39, 0.88).
    // The idols take only part of it (IDOL_SCENE_LIGHT): taken whole, nightp's
    // idols went from dark blue in the night opening (0.63, 0.69, 1) x 0.85
    // to washed-out white once it turns (1, 0.94, 0.98) x 0.88 at 1:00, while
    // the MV's stay lavender and change far less (0:18 vs 2:20).
    const relativeScene = [0, 1, 2].map(i => {
        const scene = srgbToLinear(Math.min(1, lightColor[i] * intensity)) / srgbToLinear(LIGHT_REFERENCE.lighting[i]);
        return IDOL_LIGHT_SCALE * (1 - IDOL_SCENE_LIGHT + IDOL_SCENE_LIGHT * scene);
    });
    const rim = fx.characterLighting;
    const rimScale = Number.isFinite(rim?._RimIntensity) ? rim._RimIntensity : 1.35;
    const rimColor = rim?._RimColor ? rim._RimColor.slice(0, 3).map(value => Math.min(3, (value * rimScale) / LIGHT_REFERENCE.rim)) : null;
    actors.forEach((actor, index) => {
        // PersonalLight/CharacterN belongs to stage position N + 1, not to the motion slot.
        const position = slotPosition(actor.slot);
        const light = fx.personalLight?.find(entry => entry.character === position - 1) ?? (fx.personalLight?.some(entry => entry.character != null) ? null : fx.personalLight?.[index]);
        const personal = light?.params?.color || LIGHT_REFERENCE.personal;
        // The game lights the idols in gamma space: a dimmed 0.25 against a
        // lit 0.5 is about a fifth of the light once linear, not a half.
        const keyColor = [0, 1, 2].map(i => Math.min(2, (srgbToLinear(personal[i]) / srgbToLinear(LIGHT_REFERENCE.personal[i])) * relativeScene[i]));
        actor.player.setLightOverride?.({ keyColor, rimColor });
    });
    // Drop shadows: in the MV they always fall to the left of the frame and a
    // little towards the camera (the scene's Directional Light runs along the
    // stage instead, and the per-idol lights carry no direction), so their
    // ground direction follows the camera; their length follows the light's
    // pitch in the Rotation clips (short at noon, long at sunset and night).
    const rotation = fx.rotation?.eulerRotation;
    const pitch = rotation ? Math.abs(((rotation[0] % 360) + 360) % 360 > 90 ? 180 - (((rotation[0] % 360) + 360) % 360) : rotation[0]) : 60;
    const elevation = THREE.MathUtils.degToRad(Math.min(80, Math.max(15, pitch)));
    const right = shadowRight.set(1, 0, 0).applyQuaternion(stage.camera.quaternion).setY(0).normalize();
    const forward = shadowForward.set(0, 0, -1).applyQuaternion(stage.camera.quaternion).setY(0).normalize();
    const ground = right.multiplyScalar(-1).addScaledVector(forward, -0.3).normalize();
    lightDirection.copy(ground).multiplyScalar(Math.cos(elevation)).setY(-Math.sin(elevation));
    // planeDropShadowColor.a (0.3) reads lighter than the MV's shadows: the
    // floor under them is about 55% as bright there.
    const shadowColor = fx.personalLight?.[0]?.params?.planeDropShadowColor;
    floor.setShadow({ direction: lightDirection, color: shadowColor ? [shadowColor[0], shadowColor[1], shadowColor[2], (shadowColor[3] ?? 0.3) * 1.5] : null });
    screenTint.set({ paraffin: fx.paraffin, screenEdgeColor: fx.screenEdgeColor });
    screenTint.setGlitch(fx.glitch, time);
    if (cyalume) {
        const hit = cyalumeTrack ? activeClip(cyalumeTrack, time) : null;
        cyalume.update(time, hit ? { id: hit.clip.params?.AnimationId ?? 0, local: hit.local - (hit.clip.clipIn || 0), duration: hit.clip.duration } : null);
    }
}

let effectsKey = '';
function applyEffects(time) {
    const fx = stageTimeline.effects(time);
    applyLighting(fx, time);
    const key = JSON.stringify([fx.bloom, fx.colorAdjustments, fx.liftGammaGain, fx.vignette, fx.chromaticAberration]);
    if (key === effectsKey) return;
    effectsKey = key;
    const stageSettings = postSettings(fx);
    const actorSettings = postSettings(fx, { urpBloom: false });
    // The layer over the idols keeps the glow of its effects (the heart, the
    // camera sparkles) where the layer itself is clear.
    const frontSettings = postSettings(fx);
    if (frontSettings.bloom) frontSettings.bloom.coverAlpha = true;
    const stagePasses = new Set([shared.backgroundPost, frontPost].filter(Boolean));
    const passes = new Set([...stagePasses, ...actors.map(actor => actor.player.postPass)].filter(Boolean));
    for (const pass of passes) {
        pass.enabled = true;
        pass.apply(pass === frontPost ? frontSettings : stagePasses.has(pass) ? stageSettings : actorSettings);
    }
}

// Body capsule from the root up to the head bone (camera clipping): hide an
// idol only when the lens is actually inside her. 0.45 m hid face close-ups
// the MV shows in full (アイノウ 24 s, 43 s, 50 s, 67 s, 103 s: lens 0.26-0.43 m
// from the head bone); 0.15 m is about the head's own radius.
const CLIP_RADIUS = 0.15 * UNITS;
const clipBase = new THREE.Vector3();
const clipHead = new THREE.Vector3();
const clipSegment = new THREE.Line3();
const clipPoint = new THREE.Vector3();
function cameraClipsActor(actor, cameraPosition) {
    actor.head ||= actor.player.model.getObjectByName('Head') || actor.chest;
    actor.player.model.getWorldPosition(clipBase);
    actor.head.getWorldPosition(clipHead);
    clipSegment.set(clipBase, clipHead).closestPointToPoint(cameraPosition, true, clipPoint);
    return clipPoint.distanceTo(cameraPosition) < CLIP_RADIUS;
}

function applyFrame(time, { render = true, physicsStep = 0, resetPhysics = false } = {}) {
    const sceneClock = time;
    const frame = Math.min(live.frames - 1, Math.max(0, sceneClock * live.fps));
    const f0 = Math.floor(frame);
    const f1 = Math.min(live.frames - 1, f0 + 1);
    const t = frame - f0;
    stageParticles?.reset?.();
    stageTimeline.apply(time);
    hideCaptureDisplays();
    stage.materials.update(time);
    screenVideos.update(time, !audio.paused && !scrubbing && !exporting);
    capturedShaders?.update(time);
    applyEffects(time);
    // A cut scene with its own motions replaces those idols' motion and root.
    const activeCut = activeCutAt(live, frame);
    for (const actor of actors) {
        const useSyncPhysics = exporting || !actor.player.physicsProxy?.ready;
        if (actor.player.secondaryMotionBound && (physicsStep > 0 || resetPhysics)) {
            if (useSyncPhysics) actor.player.secondaryMotion?.restoreBeforeAnimation?.();
            else actor.player.physicsProxy.restoreBeforeAnimation();
        }
        const cutAction = activeCut ? actor.cutActions?.find(item => item.cut === activeCut) : null;
        // Cut scenes play over the main scene: idols the cut does not animate
        // keep their main motion (nightp's UCS_02 frames positions 3 and 4,
        // dancing, before its own idol at position 5).
        actor.cutHidden = false;
        const local = cutAction ? frame - activeCut.start : frame;
        const root = cutAction ? cutAction.entry.root : actor.slot.root;
        const r0 = Math.max(0, Math.floor(local));
        const a = root[Math.min(r0, root.length - 1)];
        const b = root[Math.min(r0 + 1, root.length - 1)];
        const u = local - r0;
        // Unity root position ([x, z] or [x, z, y]) -> glTF (mirror X) -> stage
        // units. Cut roots carry a height (nightp's idols on the loungers).
        actor.player.setActorPose({ x: -lerp(a[0], b[0], u) * UNITS, y: lerp(a[2] ?? 0, b[2] ?? 0, u) * UNITS, z: lerp(a[1], b[1], u) * UNITS, yaw: 0 });
        for (const item of actor.cutActions || []) item.action.enabled = item === cutAction;
        if (actor.action) actor.action.enabled = !cutAction;
        if (cutAction) {
            cutAction.action.time = Math.min(local / live.fps, cutAction.action.getClip().duration);
            actor.player.animationMixer.update(0);
        } else if (actor.action) {
            actor.action.time = Math.min(sceneClock, actor.action.getClip().duration);
            actor.player.animationMixer.update(0);
        }
        if (actor.player.secondaryMotionBound) {
            if (resetPhysics) {
                actor.player.model.updateWorldMatrix?.(true, false);
                actor.player.secondaryMotion?.reset?.();
                if (useSyncPhysics) {
                    actor.player.secondaryMotion?.update?.(physicsStep > 0 ? physicsStep : 1 / 60, { maxFixedSteps: 1, dropRemainder: true });
                } else {
                    actor.player.physicsProxy?.reset?.();
                }
            } else if (physicsStep > 0) {
                actor.player.model.updateWorldMatrix?.(true, false);
                if (useSyncPhysics) {
                    actor.player.secondaryMotion?.update?.(physicsStep, exporting ? { maxFixedSteps: 1, dropRemainder: true } : undefined);
                } else {
                    actor.player.physicsProxy?.update?.(physicsStep);
                }
            }
        }
        actor.player.facialEffects?.update?.();
        actor.face?.apply(sceneClock);
        actor.headNow = headOffset(actor);
    }
    applyFollowers(frame);
    // The camera after the idols: character shots follow their heads.
    const cam = cameraAt(live, frame);
    stage.camera.position.copy(cam.position).multiplyScalar(UNITS);
    stage.camera.quaternion.copy(cam.quaternion);
    stage.camera.fov = cam.fov;
    stage.camera.updateProjectionMatrix();
    syncStageAspect();
    for (const actor of actors) {
        const camera = actor.player.camera;
        if (camera) {
            camera.position.copy(stage.camera.position);
            camera.quaternion.copy(stage.camera.quaternion);
            camera.aspect = stage.camera.aspect;
            camera.up.set(0, 1, 0);
            camera.fov = stage.camera.fov;
            camera.near = 0.5;
            camera.far = 6000;
            camera.updateProjectionMatrix();
        }
    }
    // Each idol is composited separately, so order by depth along the camera
    // view direction rather than radial distance from the camera.
    orderActorLayers(actors, stage.camera);
    // Camera rigs follow the new camera. Camera-locked decorations compare
    // against visible actors; world props keep the whole-cast depth fallback.
    rig.update(stage.camera, syncStageAspect());
    // After the rig: some constraints follow LiveCamera (nightp's star).
    updateMountPoints(stage.root, mountBone, mountPointCache);
    unityConstraints.update();
    const visibleActorDepths = [];
    let nearDepth = Infinity;
    const forward = stage.camera.getWorldDirection(new THREE.Vector3());
    for (const actor of actors) {
        if (!actor.chest) continue;
        // clippingList (every slot in this Live) with noDissolve: an idol the
        // camera is inside or almost touching is hidden at once.
        const clipped = cameraClipsActor(actor, stage.camera.position) || actor.cutHidden;
        if (actor.player.model.visible === clipped) actor.player.model.visible = !clipped;
        if (clipped) continue;
        const chestPosition = actor.chest.getWorldPosition(new THREE.Vector3());
        const depth = chestPosition.clone().sub(stage.camera.position).dot(forward);
        nearDepth = Math.min(nearDepth, depth - 0.35 * UNITS);
        if (depth > 0 && actorIntersectsCamera(actor, stage.camera, UNITS)) {
            visibleActorDepths.push(depth - 0.35 * UNITS);
        }
    }
    stageParticles?.update(time, actors, live.slots);
    rig.classify(stage.camera, nearDepth, visibleActorDepths, { attached: unityConstraints.idolAttached, margin: 0.35 * UNITS });
    stageParticles?.classifyLayers?.(stage.camera, nearDepth, { attached: unityConstraints.idolAttached, margin: 0.35 * UNITS });
    qs('lvTime').textContent = `${fmt(time)} / ${fmt(live.frames / live.fps)}  ·  ${cam.shot.type}`;
    if (!scrubbing) seek.value = String(time);
    if (render) shared.compose();
}

let lastLiveTickMs = 0;
let lastLiveTime = null;
function tick(now) {
    liveTickId = 0;
    if (exporting) return;
    const dt = lastLiveTickMs > 0 ? Math.min(Math.max((now - lastLiveTickMs) / 1000, 0), 0.05) : 0;
    lastLiveTickMs = now;
    const time = audio.currentTime || 0;
    const jumped = lastLiveTime === null || Math.abs(time - lastLiveTime) > 0.25;
    applyFrame(time, { physicsStep: jumped ? 0 : dt, resetPhysics: jumped });
    lastLiveTime = time;
    liveTickId = requestAnimationFrame(tick);
}

async function supportedEncoderConfig() {
    for (const [codec, ivfCodec] of [['vp09.00.10.08', 'vp9'], ['vp8', 'vp8']]) {
        const config = {
            codec,
            width: LIVE_EXPORT_WIDTH,
            height: LIVE_EXPORT_HEIGHT,
            bitrate: 14_000_000,
            framerate: LIVE_EXPORT_FPS,
            latencyMode: 'quality',
            hardwareAcceleration: 'no-preference',
        };
        try {
            const result = await VideoEncoder.isConfigSupported(config);
            if (result.supported) return { config: result.config || config, codec: ivfCodec };
        } catch { /* try the broadly supported VP8 profile */ }
    }
    throw new Error('浏览器没有可用的 1080p VP9/VP8 编码器');
}

async function liveExportError(response) {
    if (response.status === 404 || response.status === 405) {
        return new Error('本机服务没有视频导出接口，请重启播放器服务后重试');
    }
    const details = await response.json().catch(() => null);
    return new Error(details?.error || `本机视频合成失败（HTTP ${response.status}）`);
}

async function exportVideo({ frameCount = live.frames } = {}) {
    if (exporting) return;
    if (!Number.isInteger(frameCount) || frameCount < 1 || frameCount > live.frames) throw new RangeError('导出帧数无效');
    const lockedControls = [
        playButton,
        seek,
        qs('lvCastToggle'),
        ...qs('lvCastPanel').querySelectorAll('select'),
        qs('lvCastApply'),
    ];
    const previousDisabled = lockedControls.map(control => control.disabled);
    for (const control of lockedControls) control.disabled = true;
    const controller = new AbortController();
    exportAbort = controller;
    exporting = true;
    recordButton.textContent = '取消导出';
    recordButton.disabled = false;
    recordProgress.hidden = false;
    recordProgress.value = 0;
    recordStatus.textContent = '正在检查本机视频合成服务…';
    const playhead = audio.currentTime;
    const wasPlaying = !audio.paused;
    let loopWasRunning = null;
    let encoder = null;
    let uploadPromise = null;
    let uploadFinished = false;
    let encoderFailure = null;
    const framePackets = [];
    let encodedBytes = 32;
    let exportLayout;
    let exportCanvas;
    let exportContext;
    try {
        audio.pause();
        if (liveTickId) cancelAnimationFrame(liveTickId);
        liveTickId = 0;
        loopWasRunning = shared.pauseLoop();
        const audioUrl = new URL(`${DATA}${live.audio}`, location.href);
        if (audioUrl.origin !== location.origin) throw new Error('导出要求使用当前播放器服务提供的本地 WAV 音频');
        const endpoint = new URL('/api/live-export', location.origin);
        endpoint.searchParams.set('audio', decodeURIComponent(audioUrl.pathname));
        endpoint.searchParams.set('frames', String(frameCount));
        const preflightUrl = new URL(endpoint);
        preflightUrl.searchParams.set('check', '1');
        const uploadOptions = {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-ivf' },
            signal: controller.signal,
        };
        const preflight = await fetch(preflightUrl, uploadOptions);
        if (preflight.status !== 204) throw await liveExportError(preflight);

        recordStatus.textContent = '正在检查 1080p60 编码器…';
        const encoderSetup = await supportedEncoderConfig();
        const previewRect = shared.canvas.getBoundingClientRect();
        exportLayout = createLiveExportLayout(
            previewRect.width || shared.canvas.clientWidth || stage.camera.aspect,
            previewRect.height || shared.canvas.clientHeight || 1,
        );
        shared.setOutputSize(exportLayout.renderWidth, exportLayout.renderHeight);
        exportCanvas = document.createElement('canvas');
        exportCanvas.width = exportLayout.width;
        exportCanvas.height = exportLayout.height;
        exportContext = exportCanvas.getContext('2d', { alpha: false });
        if (!exportContext) throw new Error('无法创建录像合成画布');
        exportContext.imageSmoothingEnabled = true;
        exportContext.imageSmoothingQuality = 'high';
        recordStatus.textContent = '按原画面比例超采样渲染，输出 1920×1080';
        await new Promise(resolve => queueMicrotask(resolve));
        for (const actor of actors) {
            actor.player.physicsProxy?.reset?.();
            actor.player.secondaryMotion?.reset?.();
        }
        encoder = new VideoEncoder({
            output(chunk) {
                if (controller.signal.aborted) return;
                try {
                    const packet = makeIvfFrame(chunk, LIVE_EXPORT_FPS);
                    encodedBytes += packet.byteLength;
                    if (encodedBytes > 512 * 1024 * 1024) throw new Error('编码结果超过 512 MB 上限');
                    framePackets.push(packet);
                } catch (error) {
                    encoderFailure = error;
                    controller.abort(error);
                }
            },
            error(error) {
                encoderFailure = error;
                controller.abort(error);
            },
        });
        encoder.configure(encoderSetup.config);
        for (let index = 0; index < frameCount; index += 1) {
            if (controller.signal.aborted || encoderFailure) throw encoderFailure || new Error('导出已取消');
            recordStatus.textContent = `正在绘制第 ${index + 1} / ${frameCount} 帧`;
            applyFrame(index / LIVE_EXPORT_FPS, { render: false, physicsStep: 1 / LIVE_EXPORT_FPS });
            await screenVideos.seek(index / LIVE_EXPORT_FPS, controller.signal);
            shared.compose();
            exportContext.fillStyle = '#000';
            exportContext.fillRect(0, 0, exportLayout.width, exportLayout.height);
            exportContext.drawImage(
                shared.canvas,
                0, 0, exportLayout.renderWidth, exportLayout.renderHeight,
                exportLayout.contentX, exportLayout.contentY, exportLayout.contentWidth, exportLayout.contentHeight,
            );
            const timestamp = Math.round(index * 1_000_000 / LIVE_EXPORT_FPS);
            const frame = new VideoFrame(exportCanvas, { timestamp, duration: Math.round(1_000_000 / LIVE_EXPORT_FPS) });
            try { encoder.encode(frame, { keyFrame: index % (LIVE_EXPORT_FPS * 2) === 0 }); }
            finally { frame.close(); }
            if (index % 12 === 11 || index === frameCount - 1) {
                recordStatus.textContent = '正在编码视频帧…';
                await encoder.flush();
                if (encoderFailure) throw encoderFailure;
                recordProgress.value = (index + 1) / frameCount;
                recordStatus.textContent = `正在渲染 ${index + 1} / ${frameCount} 帧`;
            }
        }
        await encoder.flush();
        if (encoderFailure) throw encoderFailure;
        const ivfHeader = makeIvfHeader({ codec: encoderSetup.codec, width: LIVE_EXPORT_WIDTH, height: LIVE_EXPORT_HEIGHT, fps: LIVE_EXPORT_FPS, frameCount });
        const payload = new Blob([ivfHeader, ...framePackets], { type: 'application/x-ivf' });
        framePackets.length = 0;
        recordStatus.textContent = '逐帧渲染完成，正在合成音频与 MP4…';
        uploadPromise = fetch(endpoint, { ...uploadOptions, body: payload });
        const response = await uploadPromise;
        uploadFinished = true;
        if (!response.ok) throw await liveExportError(response);
        const blob = await response.blob();
        if (recordDownload.dataset.objectUrl) URL.revokeObjectURL(recordDownload.dataset.objectUrl);
        recordDownload.dataset.objectUrl = URL.createObjectURL(blob);
        recordDownload.href = recordDownload.dataset.objectUrl;
        recordDownload.hidden = false;
        recordStatus.textContent = `导出完成 · ${(blob.size / 1024 / 1024).toFixed(1)} MB`;
        recordProgress.value = 1;
    } catch (error) {
        if (!uploadFinished) {
            controller.abort(error);
            await uploadPromise?.catch(() => {});
        }
        const cancelled = controller.signal.aborted && !encoderFailure && controller.signal.reason?.name === 'AbortError';
        recordStatus.textContent = cancelled ? '导出已取消' : String(error?.message || error);
    } finally {
        const cleanupErrors = [];
        const cleanup = (label, action) => {
            try { action(); }
            catch (error) { cleanupErrors.push(`${label}: ${error?.message || error}`); }
        };
        cleanup('关闭编码器', () => { if (encoder && encoder.state !== 'closed') encoder.close(); });
        cleanup('恢复画布尺寸', () => shared.setOutputSize(null));
        cleanup('恢复播放位置', () => applyFrame(playhead, { render: false, resetPhysics: true }));
        cleanup('恢复预览画面', () => shared.compose());
        for (const actor of actors) cleanup('恢复角色时钟', () => actor.player.clock?.start?.());
        cleanup('恢复渲染循环', () => {
            shared.resumeLoop();
            if (loopWasRunning === false) shared.pauseLoop();
        });
        exporting = false;
        exportAbort = null;
        lastLiveTickMs = 0;
        lastLiveTime = playhead;
        recordButton.textContent = '导出 1080p60';
        recordButton.disabled = recordButtonUnavailable;
        recordProgress.hidden = true;
        for (const [index, control] of lockedControls.entries()) control.disabled = previousDisabled[index];
        if (wasPlaying) void audio.play().catch(() => {});
        cleanup('恢复预览刷新', () => { if (!liveTickId) liveTickId = requestAnimationFrame(tick); });
        if (cleanupErrors.length) recordStatus.textContent = `${recordStatus.textContent} · ${cleanupErrors[0]}`;
    }
}

status('');
// Drive pose, secondary motion and stage composition from this page's single
// RAF loop instead of running StageRenderer's loop alongside tick().
shared.pauseLoop();
if (actors.length <= 4) {
    for (const actor of actors) {
        if (actor.player.physicsProxy) {
            actor.player.physicsProxy.dispose();
            actor.player.physicsProxy = null;
        }
    }
}
window.livePlayer = { app, live, stage, stageTimeline, rig, actors, audio, applyFrame, exportVideo, cameraAt, frontPost, floor, cyalume, stageParticles, screenVideos };
window.addEventListener('beforeunload', () => {
    audio.pause();
    screenVideos.dispose();
    for (const actor of actors) {
        if (actor.player.facialFrameDriver === actor.faceDriver) actor.player.facialFrameDriver = null;
        actor.face?.restore();
    }
}, { once: true });
liveTickId = requestAnimationFrame(tick);
