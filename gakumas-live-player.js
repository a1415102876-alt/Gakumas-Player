// Gakumas Live playback (experimental): a live converted by
// scripts/gakumas-live/build_live.py (gakumas-live/1) played on the shared Beat stage.
//
// - Stage: the live's own env_3d scene exported by tools/gakumas-scene-export
//   (GakumasSceneStage), hosted by the first idol's player.
// - Camera: camera.json, the game's Cinemachine shots + per-cut curves, sampled at
//   60 fps in Unity space; vertical FOV from focal length and the physical sensor.
// - Idols: placed at their layout slot (ActorLayout/Actor_NN) every frame, playing
//   the Unity Humanoid bake of their live motion (motion/*.bin, Unity local).
// - Audio: the full-length song; its clock drives everything. build_live.py aligns the
//   wav to Live time (silence until AudioTrack.m_Start, drop m_ClipIn). If an older
//   export left audioAligned=false, liveTime = audio.currentTime + (audioStart-audioClipIn).
//
// Unity is left-handed: Unity -> glTF mirrors X (positions (-x, y, z),
// rotations (x, -y, -z, w)); glTF -> stage goes through the scene root's world
// matrix, because the scene root is placed by its layout.
//
// URL: ?live=<id> or ?data=<folder or URL with live.json>&costume=<costume>&quality=high
// With neither, the song is fktn-001 on the public R2 copy (gakumas-live/<id>/).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ActorView } from './actor-view.js?v=20261112-stage-renderer-v1';
import { BeatPlayerApp } from './beat-player.js?v=20261202-profile-bytes';
import { SCENE_IDOLS } from './scene-protocol.js?v=20261111-hkne-motions-v1';
import { GakumasSceneStage } from './gakumas-scene.js?v=20261212-cloud-unlit-v1';
import { LiveEquipmentRig } from './gakumas-live-equipment.js?v=20261212-lens-v1';
import { LiveVolumeTimeline } from './gakumas-live-volumes.js?v=20261202-timed-volumes';
import { mountLiveExport } from './gakumas-live-export.js';
import { LiveMonitorCanvas, attachCanvasEmission, attachCanvasMonitor, attachPrefabCanvasEmission, createCanvasScreenMaterial } from './gakumas-live-monitor.js?v=20261214-export-v1';
import { LiveDecoTimeline } from './gakumas-live-deco.js?v=20261201-deco-beams-v1';
import { LivePlanarReflections } from './gakumas-live-reflection.js?v=20261201-planar-lights-v1';
import { LiveCrowd } from './gakumas-live-crowd.js?v=20261202-crowd-facing-v1';
import { BokehDepthOfField, dofCurve } from './gakumas-bokeh-dof.js?v=20261206-vldof-jitter';
import { applyStageMaterialsToProps, averageProbeSH, crowdStageMaterial } from './gakumas-live-stage-materials.js?v=20261202-crowd-hide-audience-only';
import { LiveEffects } from './gakumas-live-effects.js?v=20261212-loop-glow-v1';
import { LiveStageLights } from './gakumas-live-lights.js?v=20261212-actor-fill-v1';
import { LiveActorShadow } from './gakumas-live-actor-shadow.js?v=20261213-actor-shadow-no-face-v1';
import { LiveActorProps } from './gakumas-live-actor-props.js?v=20261212-canvas-emission-v1';
import { sceneActorLight, sceneDepthFog, scenePost, sceneSphereFog } from './gakumas-scene-core.js?v=20261212-live-shade-v1';

import { resolveLiveData, retryingFetch } from './live-remote.js?v=20261211-retry-v2';

const params = new URLSearchParams(location.search);
const DATA = resolveLiveData(params.get('data') || params.get('live'));
// three's FileLoader never settles when a download breaks off half-way, so hand it finished bodies.
window.fetch = retryingFetch(window.fetch.bind(window), {
    prefix: new URL(DATA, location.href).href,
    // Some files are tens of MB: show that the download is moving.
    onProgress: ({ loaded, total }) => {
        const label = document.getElementById('glStatus');
        if (total < 2e6 || !label || label.hidden) return;
        const base = label.textContent.replace(/（[\d.]+ \/ [\d.]+ MB）$/, '');
        label.textContent = loaded < total ? `${base}（${(loaded / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB）` : base;
    },
});
const EMBED = params.get('embed') === '1';
const AUTOPLAY = params.get('autoplay') === '1';
// ?costume= wins (including Default / Solo1 / outfit:<key>). Otherwise an actor's
// own costume wins, then live.json's costume.
const rawCostumeParam = String(params.get('costume') || '').trim().replace(/^outfit:/i, '');
let COSTUME = rawCostumeParam || 'Default';
const HIGH_QUALITY = params.get('quality') === 'high';
const NAME_BY_ID = Object.fromEntries(Object.entries(SCENE_IDOLS).map(([name, id]) => [id, name]));
const qs = id => document.getElementById(id);
const status = message => { qs('glStatus').textContent = message; qs('glStatus').hidden = !message; };
function notifyParent(type, detail = {}) {
    if (!EMBED || !window.parent || window.parent === window) return;
    try {
        window.parent.postMessage({ source: 'gakumas-live', type, ...detail }, '*');
    } catch { /* ignore cross-origin postMessage errors */ }
}

const elements = {
    stage: qs('glStage'), background: qs('glBackground'), script: qs('glScript'),
    dialogueCard: qs('glDialogueCard'), portrait: qs('glPortrait'), choices: qs('glChoices'), choiceList: qs('glChoiceList'),
    play: null, previous: null, next: null, stop: null, auto: null,
    progress: qs('glProgress'), speaker: qs('glSpeaker'), text: qs('glText'), shot: qs('glShot'), status: qs('glBeatStatus'),
    diagnostics: qs('glDiagnostics'),
};
const app = new BeatPlayerApp(document, {
    elements, bindEvents: false, loadSample: false,
    runtimeOptions: HIGH_QUALITY ? {} : { textureMaxDimension: 1024, shadowMapSize: 2048 },
});

// --- Coordinates -----------------------------------------------------------------
const FLIP_Y = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI); // three cameras look down -Z
const scratchQuat = new THREE.Quaternion();
const rootQuat = new THREE.Quaternion();
const rootPos = new THREE.Vector3();
const rootScale = new THREE.Vector3();
let sceneRoot = null;

function unityPointToStage(x, y, z, target = new THREE.Vector3()) {
    target.set(-x, y, z);
    return sceneRoot ? target.applyMatrix4(sceneRoot.matrixWorld) : target;
}

function unityQuatToStage(x, y, z, w, target = new THREE.Quaternion()) {
    target.set(x, -y, -z, w);
    if (!sceneRoot) return target;
    sceneRoot.matrixWorld.decompose(rootPos, rootQuat, rootScale);
    return target.premultiply(rootQuat);
}

function rootYawDegrees() {
    if (!sceneRoot) return 0;
    sceneRoot.matrixWorld.decompose(rootPos, rootQuat, rootScale);
    return THREE.MathUtils.radToDeg(new THREE.Euler().setFromQuaternion(rootQuat, 'YXZ').y);
}

// --- Camera ------------------------------------------------------------------------
function cameraAt(camera, time) {
    const frames = camera.frames;
    const x = Math.min(Math.max(time * camera.fps, 0), camera.frame_count - 1);
    let i = Math.floor(x);
    let j = Math.min(i + 1, camera.frame_count - 1);
    let u = x - i;
    if (frames.cut[i] !== frames.cut[j]) { j = i; u = 0; } // never interpolate across a cut
    const lerp = (array, stride, k) => array[i * stride + k] * (1 - u) + array[j * stride + k] * u;
    const position = [0, 1, 2].map(k => lerp(frames.position, 3, k));
    const qa = new THREE.Quaternion().fromArray(frames.rotation, i * 4);
    const qb = new THREE.Quaternion().fromArray(frames.rotation, j * 4);
    const rotation = qa.slerp(qb, u);
    const focal = lerp(frames.focal_length, 1, 0);
    return { position, rotation, focal, cut: frames.cut[i] };
}

function applyCamera(target, camera, time, stage) {
    const pose = cameraAt(camera, time);
    unityPointToStage(pose.position[0], pose.position[1], pose.position[2], target.position);
    unityQuatToStage(pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w, target.quaternion).multiply(FLIP_Y);
    target.up.set(0, 1, 0);
    target.fov = THREE.MathUtils.radToDeg(2 * Math.atan(camera.sensor_size[1] / 2 / pose.focal));
    stage?.ensureCameraRange?.(target);
    target.updateProjectionMatrix();
    return pose;
}

// --- Motion ------------------------------------------------------------------------
async function loadMotionClip(actor, restHipsY) {
    const buffer = await (await fetch(DATA + actor.motion)).arrayBuffer();
    const data = new Float32Array(buffer);
    const bones = actor.bones;
    const stride = 3 + bones.length * 4;
    const frames = Math.floor(data.length / stride);
    const times = new Float32Array(frames);
    for (let f = 0; f < frames; f += 1) times[f] = f / live.fps;
    const bakeHipsY = actor.bakeRestHips?.[1] || 0;
    const yScale = restHipsY > 0 && bakeHipsY > 0 ? restHipsY / bakeHipsY : 1;
    // bakeHipsY is already Hips.y above floor (including the bake rig's foot height),
    // so yScale matches Unity Avatar.humanScale for both vertical and horizontal travel.
    const travelScale = yScale;
    // The bake keeps the dance's floor travel in Hips (metres away from the root). Skinned
    // meshes are culled by their bind-pose bounds around the model origin, so the travel
    // moves to the model root instead (travel[], applied per frame) and Hips keeps only
    // its rest X/Z.
    const restX = -(actor.bakeRestHips?.[0] || 0) * travelScale;
    const restZ = (actor.bakeRestHips?.[2] || 0) * travelScale;
    const hips = new Float32Array(frames * 3);
    const travel = new Float32Array(frames * 2);
    const rotations = bones.map(() => new Float32Array(frames * 4));
    for (let f = 0; f < frames; f += 1) {
        const o = f * stride;
        travel[f * 2] = -data[o] * travelScale - restX;
        travel[f * 2 + 1] = data[o + 2] * travelScale - restZ;
        hips[f * 3] = restX;
        hips[f * 3 + 1] = data[o + 1] * yScale;
        hips[f * 3 + 2] = restZ;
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
    return { clip: new THREE.AnimationClip(`gakumas-live-${actor.slot}`, frames / live.fps, tracks), travel, frames };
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
    mixer.timeScale = 0; // the audio clock sets the time
    return action;
}

// --- Boot --------------------------------------------------------------------------
const live = await fetch(DATA + 'live.json').then(response => {
    if (!response.ok) throw new Error(`live.json ${response.status}`);
    return response.json();
}).catch(error => {
    status('无法载入 Live 清单，请检查 ?data= 路径。');
    notifyParent('liveError', { message: '无法载入 Live 清单，请检查 Live 资源路径。' });
    throw error;
});
if (live.format !== 'gakumas-live/1' || !live.actors?.length) {
    status('这不是学马仕 Live 数据（gakumas-live/1）。');
    notifyParent('liveError', { message: 'Live 数据格式不受支持。' });
    throw new Error('unexpected live.json');
}
if (!rawCostumeParam && live.costume) COSTUME = live.costume;
const costumeFor = actor => {
    if (rawCostumeParam) return COSTUME;
    const own = String(actor?.costume || '').trim().replace(/^outfit:/i, '');
    return own || COSTUME;
};
const camera = await (await fetch(DATA + live.camera)).json();
qs('glSeek').max = String(live.duration);
document.title = `Live ${live.live}`;

status('正在加载偶像模型…');
await app.customBackgroundsReady?.catch?.(() => {});
const preloadActors = live.actors.filter((actor, index) => index === 0 || (!actor.model && actor.idol && NAME_BY_ID[actor.idol]));
app.elements.script.value = preloadActors.map((actor, index) => {
    const name = NAME_BY_ID[actor.idol] || actor.idol;
    return `<beat id="gl-${index}" speaker="${name}" costume="${costumeFor(actor)}" cue="idle" look="camera" wait="none"><display lang="zh">…</display></beat>`;
}).join('\n');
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
    notifyParent('liveError', { message: '偶像模型没有加载成功，请重试。' });
    throw new Error('preload failed');
}
app.scenePool?.present?.('', null);
app.applyBackground?.({ background: '' });

const actors = [];
const usedPlayers = new Set();
for (const actor of live.actors) {
    if (actor.model) continue;
    let entry = app.director.entryFor?.(actor.idol, { [actor.idol]: costumeFor(actor) }) || app.director.entries.get(actor.idol);
    if (!entry?.player?.model) continue;
    if (usedPlayers.has(entry.player)) {
        const canvas = app.director.stage ? null : app.director.container.ownerDocument.createElement('canvas');
        const view = new ActorView({ idolId: actor.idol, costume: entry.view?.costume || costumeFor(actor), canvas });
        if (canvas) app.director.container.append(canvas);
        const cloneEntry = { view, canvas, player: app.director.createRuntime(canvas), present: false, warmed: false };
        cloneEntry.player.view = view;
        cloneEntry.player.resources = app.director.resources;
        cloneEntry.player.plannedPerformances = app.director.performances?.get(actor.idol);
        const ready = await cloneEntry.player.ensure(actor.idol, entry.view?.costume || costumeFor(actor)).catch(error => {
            console.warn('[GakumasLive] duplicate actor load failed', actor.slot, actor.idol, error);
            return false;
        });
        if (!ready || !cloneEntry.player.model) {
            cloneEntry.player.dispose?.();
            continue;
        }
        entry = cloneEntry;
    }
    const player = entry.player;
    usedPlayers.add(player);
    entry.present = true;
    entry.view.show(true);
    player.setPresentationActive?.(true);
    player.setShotFrame?.({ scale: 1, shiftX: 0, originY: 0.5 });
    player.setCrowdBudget?.({ count: 1, focused: true });
    player.setAttentionTarget?.('none');
    if (player.paused) player.resume();
    const faceState = { clip: null, file: '', model: null, bindings: [] };
    const collectFaceBindings = (model, face) => {
        const bindings = [];
        model?.traverse(mesh => {
            if (!mesh.isMesh || !mesh.morphTargetInfluences) return;
            const dictionary = mesh.morphTargetDictionary || {};
            for (const name of Object.keys(dictionary)) {
                if (!/^(?:b_mouth\.)?mouth_\d+$/i.test(name)) continue;
                const index = dictionary[name];
                if (Number.isInteger(index)) mesh.morphTargetInfluences[index] = 0;
            }
            for (const [name, values] of Object.entries(face.curves || {})) {
                const index = dictionary[name] ?? dictionary[name.split('.').pop()];
                if (index !== undefined) bindings.push({ weights: mesh.morphTargetInfluences, index, values });
            }
        });
        return bindings;
    };
    const applyFace = time => {
        const face = faceState.clip;
        if (!face || !player.model) return;
        if (faceState.model !== player.model) {
            faceState.model = player.model;
            faceState.bindings = collectFaceBindings(player.model, face);
        }
        const elapsed = time - face.start;
        const frame = Math.max(0, (face.clipIn + elapsed * face.speed) * face.fps);
        const active = elapsed >= 0 && elapsed <= face.duration;
        for (const { weights, index, values } of faceState.bindings) {
            const position = Math.min(frame, values.length - 1);
            const i = Math.floor(position);
            const next = values[Math.min(values.length - 1, Math.ceil(position))];
            weights[index] = active ? values[i] + (next - values[i]) * (position - i) : 0;
        }
    };
    if (actor.face) {
        const response = await fetch(DATA + actor.face);
        if (!response.ok) throw new Error(`Face clip ${actor.face}: HTTP ${response.status}`);
        faceState.clip = await response.json();
        faceState.file = actor.face;
    }
    actors.push({ data: actor, entry, player, action: null, applyFace, faceState });
}
if (!actors.length) { status('没有可用的偶像。'); throw new Error('no actors'); }
const host = actors[0];
const sharedStage = app.director.stage;
// Drive animation, secondary motion and stage composition from this page's own
// single RAF loop so the rendered pose and secondary motion never drift a frame
// apart (and each frame only composes once).
sharedStage?.pauseLoop?.();
for (const actor of actors) {
    if (actor.player.physicsProxy) {
        actor.player.physicsProxy.dispose();
        actor.player.physicsProxy = null;
    }
}

status('正在加载舞台…');
let stage = null;
if (live.stage?.scene) {
    stage = new GakumasSceneStage({ scene: new THREE.Scene(), scale: 12.5 });
    stage.resources = app.scenePool?.resources || null;
    let loaded = null;
    for (let attempt = 1; attempt <= 3 && !loaded; attempt += 1) {
        if (attempt > 1) status(`舞台没下载完整，正在重试（${attempt}/3）…`);
        loaded = await stage.load(DATA + live.stage.scene, { layout: live.stage.layout || 'overview' }).catch(error => {
            console.warn('[GakumasLive] stage failed', error);
            return null;
        });
    }
    if (!loaded && EMBED) {
        status('舞台没有加载成功。');
        notifyParent('liveError', { message: '舞台没有加载成功，可能是网络断了。可以重试。' });
        throw new Error('stage failed');
    }
    if (loaded) {
        host.player.setStageScene(stage, 'medium', 'center', { layout: live.stage.layout || 'overview' });
        for (const guest of actors.slice(1)) {
            if (guest.player !== host.player) guest.player.setMergedHost?.(host.player);
        }
        sceneRoot = stage.root;
        sceneRoot.updateMatrixWorld(true);
    } else {
        stage = null;
        status('舞台没有加载成功，只播放角色和镜头。');
    }
}

// Custom GLB actors (e.g. bdnc backup dancers) live directly inside host's scene
// so they share the camera, depth buffer, shadows, and post-processing pass.
const customModelActors = live.actors.filter(actor => actor.model);
if (customModelActors.length && host.player.model?.parent) {
    const gltfLoader = new GLTFLoader();
    const modelScale = host.player.model.scale.x > 0 ? host.player.model.scale.x : 12.5;
    for (const actor of customModelActors) {
        try {
            const gltf = await gltfLoader.loadAsync(DATA + actor.model);
            const model = gltf.scene;
            model.name = `gakumas-live-${actor.slot}`;
            model.scale.setScalar(modelScale);
            model.traverse(object => {
                if (!object.isMesh) return;
                object.frustumCulled = false;
            });
            const textureFiles = (actor.textures || []).map(rel => ({
                name: rel.split('/').pop(),
                url: DATA + rel,
            }));
            if (typeof host.player.applyGakumasToExternalModel === 'function') {
                await host.player.applyGakumasToExternalModel(model, textureFiles);
            }
            host.player.model.parent.add(model);
            const animationMixer = new THREE.AnimationMixer(model);
            const shimPlayer = {
                model,
                animationMixer,
                setActorPose({ x = 0, y = 0, z = 0, yaw = 0 } = {}) {
                    model.position.set(x, y, z);
                    model.rotation.set(0, THREE.MathUtils.degToRad(yaw), 0);
                },
            };
            actors.push({ data: actor, entry: null, player: shimPlayer, action: null, applyFace: null });
        } catch (error) {
            console.warn('[GakumasLive] custom actor model failed', actor.slot, actor.model, error);
        }
    }
}

// Lighting rig: moving heads, beams and props from the live prefab, driven by the
// equipment timeline. Parented to the stage root, so it shares the layout and units.
let rig = null;
if (sceneRoot && live.equipment) {
    status('正在加载灯光设备…');
    try {
        const data = await (await fetch(DATA + live.equipment)).json();
        rig = new LiveEquipmentRig({ data, units: 12.5, baseUrl: DATA });
        if (live.prefab?.glb) {
            await rig.loadPrefab(DATA + live.prefab.glb).catch(error => console.warn('[GakumasLive] prefab rig failed', error));
        }
        rig.build();
        sceneRoot.add(rig.group);
        // Animated props (doors, moving monitors, camera crane / dolly): props.json from props.py.
        if (live.props && rig.prefab) {
            const props = await (await fetch(DATA + live.props)).json();
            const buffer = await (await fetch(DATA + live.props.replace(/[^/]*$/, '') + props.file)).arrayBuffer();
            qs('glStage').dataset.liveProps = String(rig.setProps(props, new Float32Array(buffer)));
            // Moving stage objects (kllj-001's lifts: the floor when lowered) in the stage's light.
            if (stage) qs('glStage').dataset.liveStageLitProps = String(await applyStageMaterialsToProps(stage, rig, props.roots || []));
        }
    } catch (error) {
        console.warn('[GakumasLive] equipment failed', error);
        rig = null;
    }
}

// Environment lighting: the PostEffect Volumes switched by the Light / Crowd directors,
// resolved on top of the stage's own scene volumes. Values follow what the game uploads
// (checked against an F9 capture): lightmap scale = raw colour * intensity, fog
// densities to the 4th power, fog colours linear.
let volumeTimeline = null;
let volumeKey = null;
let decoTimeline = null;
if (stage && live.volumes) {
    try {
        const data = await (await fetch(DATA + live.volumes)).json();
        volumeTimeline = new LiveVolumeTimeline(data, stage.sidecar?.volumes || []);
    } catch (error) {
        console.warn('[GakumasLive] volumes failed', error);
    }
}
if (stage && live.deco) {
    try {
        const data = await (await fetch(DATA + live.deco)).json();
        decoTimeline = new LiveDecoTimeline(data);
        rig?.setDecoTimeline(decoTimeline);
    } catch (error) {
        console.warn('[GakumasLive] Deco beams failed', error);
    }
}

// Monitor canvas: the HDR texture that colours the stage bulbs (Environment/CanvasEmission, uv2)
// and the screen (Environment/CanvasMonitor, uv0), whose live picture is the idols seen by
// a fixed virtual camera.
// Focal length -> vertical FOV for that camera; the vcam's sensor is not in the bundle, this
// height (the main camera's) matches the framing in the game recording.
const MONITOR_SENSOR_HEIGHT = 24;
const monitorCamera = new THREE.PerspectiveCamera();
const monitorEuler = new THREE.Euler(0, 0, 0, 'YXZ'); // Unity's Z, X, Y rotation order
const monitorQuat = new THREE.Quaternion();
const monitorClear = new THREE.Color();

function renderMonitorChara(renderer, target, pose, aspect) {
    unityPointToStage(pose.position[0], pose.position[1], pose.position[2], monitorCamera.position);
    monitorQuat.setFromEuler(monitorEuler.set(...pose.euler.map(THREE.MathUtils.degToRad)));
    unityQuatToStage(monitorQuat.x, monitorQuat.y, monitorQuat.z, monitorQuat.w, monitorCamera.quaternion).multiply(FLIP_Y);
    sceneRoot.matrixWorld.decompose(rootPos, rootQuat, rootScale);
    monitorCamera.near = pose.near * rootScale.x;
    monitorCamera.far = pose.far * rootScale.x;
    monitorCamera.aspect = aspect;
    monitorCamera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(MONITOR_SENSOR_HEIGHT / 2 / pose.focal));
    monitorCamera.updateProjectionMatrix();
    monitorCamera.updateMatrixWorld();
    const hidden = [stage.root, stage.sky, stage.clouds?.group].filter(object => object?.visible);
    const previous = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(monitorClear);
    hidden.forEach(object => { object.visible = false; });
    try {
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 1);
        renderer.clear();
        renderer.autoClear = false;
        renderer.shadowMap.autoUpdate = false;
        for (const { player } of actors) {
            if (!player.scene || !player.model || !player.hairCoverStage) continue;
            const background = player.scene.background;
            player.scene.background = null;
            try {
                player.hairCoverStage.renderFrame(renderer, player.outlineEffect, player.scene, monitorCamera, player.gakumasPasses?.hairCover);
            } finally {
                player.scene.background = background;
            }
        }
    } finally {
        hidden.forEach(object => { object.visible = true; });
        renderer.setRenderTarget(previous);
        renderer.autoClear = autoClear;
        renderer.shadowMap.autoUpdate = shadows;
        renderer.setClearColor(monitorClear, clearAlpha);
    }
}

// Stage materials using Environment/CanvasMonitor, with their glTF Unity properties.
async function monitorScreens() {
    const parser = stage.gltf?.parser;
    const sources = new Map((parser?.json.materials || []).map(material => [material.name, material.extras?.unity]));
    const found = new Map();
    stage.root.traverse(object => {
        if (!object.isMesh) return;
        const material = [object.material].flat()[0];
        const unity = sources.get(material?.name?.replace(/-env$/, ''));
        if (unity?.shader === 'Environment/CanvasMonitor') found.set(material, unity);
    });
    return Promise.all([...found].map(async ([material, unity]) => {
        const index = unity.textures?._LEDMap?.texture;
        return {
            material,
            led: Number.isInteger(index) ? await parser.getDependency('texture', index) : null,
            ledScale: unity.floats?._LEDScale,
            color: unity.colors?._Color,
        };
    }));
}

let monitor = null;
if (stage && live.monitor) {
    try {
        const base = DATA + live.monitor.replace(/[^/]*$/, '');
        const data = await (await fetch(DATA + live.monitor)).json();
        monitor = await new LiveMonitorCanvas(data, base).load();
        const patched = await attachCanvasEmission(stage.root, data, base, monitor.target.texture);
        qs('glStage').dataset.liveCanvasMeshes = String(patched);
        let screens = attachCanvasMonitor(await monitorScreens(), monitor.target.texture, data.canvas.width);
        // Screens on prefab props (hski-001's moving monitors) sample the same canvas.
        for (const { object, unity, led } of await (rig?.canvasScreens?.() || [])) {
            object.material = createCanvasScreenMaterial({ texture: monitor.target.texture, led, unity, canvasSize: data.canvas.width });
            screens += 1;
        }
        qs('glStage').dataset.liveScreens = String(screens);
        if (screens) monitor.renderChara = renderMonitorChara;
        // CanvasEmission meshes on the prefab (kllj-001's elevator LED rims).
        if (rig?.prefab) {
            qs('glStage').dataset.livePrefabCanvas = String(await attachPrefabCanvasEmission(rig.prefab, rig.prefabParser, data, base, monitor.target.texture));
        }
    } catch (error) {
        console.warn('[GakumasLive] monitor canvas failed', error);
        monitor = null;
    }
}

// Screens the monitor canvas could not drive would show as blank white, which the live's
// bloom (threshold 0.5) blows out; draw those as an unlit dark panel.
const SCREEN_MATERIAL = /_mni\d+/;
if (stage) {
    stage.root.traverse(object => {
        if (!object.isMesh || object.userData?.gkLiveScreen) return;
        const material = [object.material].flat()[0];
        if (!SCREEN_MATERIAL.test(material?.name || '') || material.userData?.gkCanvasMonitor) return;
        object.material = new THREE.MeshBasicMaterial({ color: 0x07060d, name: `${material.name} (dark placeholder)` });
        object.material.userData.outlineParameters = { visible: false, keepAlive: true };
        object.userData.gkLiveScreen = true;
    });
}

// Planar floor reflections (VL.Rendering.PlanarReflection): the scene mirrored in each
// floor plane replaces the probe reflection on floor pixels inside the plane's receiver box.
let crowd = null;
if (sceneRoot && live.crowd) {
    try {
        const data = await (await fetch(DATA + live.crowd)).json();
        // Textured, stage-lit bodies (crowd.json variants carry the albedo); the game's crowd is
        // lit like the seats around it, near black except where the lights reach.
        let createBodyMaterial = null;
        if (stage && data.variants?.some(variant => variant.material?.map)) {
            const crowdBase = DATA + live.crowd.replace(/[^/]*$/, '');
            const loader = new THREE.TextureLoader();
            const maps = new Map();
            // The crowd rings the stage: its centre is the lit stage, so average the probes
            // where people stand (~1 in 40) instead (kllj-001: 0.07 there vs 0.52 at the centre).
            const step = Math.max(1, Math.floor(data.people.length / 250));
            const crowdSH = averageProbeSH(stage, data.people.filter((_, i) => i % step === 0).map(person => [person[0], person[1] + 1, person[2]]));
            createBodyMaterial = ({ material, bones, boneCount, cameraLocal, hideRadius }) => {
                if (!material?.map) return null;
                if (!maps.has(material.map)) {
                    const texture = loader.load(crowdBase + material.map);
                    texture.colorSpace = THREE.SRGBColorSpace;
                    maps.set(material.map, texture);
                }
                return crowdStageMaterial(stage, { map: maps.get(material.map), color: material.color, bones, boneCount, cameraLocal, hideRadius, sh: crowdSH });
            };
        }
        crowd = new LiveCrowd(data, { createBodyMaterial });
        sceneRoot.add(crowd.group);
        qs('glStage').dataset.liveCrowd = String(data.people.length);
    } catch (error) {
        console.warn('[GakumasLive] crowd failed', error);
    }
}

// Effect director particles (ribbons, confetti, fireworks, dust, fog); added before the
// planar reflections collect what they leave out.
let effects = null;
if (sceneRoot && live.effects) {
    try {
        effects = await LiveEffects.load(DATA + live.effects);
        sceneRoot.add(effects.group);
        qs('glStage').dataset.liveEffects = String(effects.clipCount);
        effects.warmUp().catch(error => console.warn('[GakumasLive] effects warm-up failed', error));
    } catch (error) {
        console.warn('[GakumasLive] effects failed', error);
        effects = null;
    }
}

let reflections = null;
if (stage && live.reflections) {
    try {
        const data = await (await fetch(DATA + live.reflections)).json();
        reflections = new LivePlanarReflections(data.planes, stage.root);
        const patched = reflections.attach(stage.root);
        const hidden = reflections.collectHidden(stage.root);
        qs('glStage').dataset.liveReflections = `${reflections.planes.length}:${patched}:${hidden}`;
    } catch (error) {
        console.warn('[GakumasLive] floor reflections failed', error);
        reflections = null;
    }
}

// Real-time stage lights: equipment reallight-* fixtures (from the rig's stream) and the
// Light / Gobo directors' RealLight spots (baked). L / R / C aim at the idol's head.
// Idol shadows on the stage (VL ActorShadowPass): direction from the VLActorShadow volume.
let actorShadow = null;
if (stage) {
    try {
        actorShadow = new LiveActorShadow({ units: 12.5 });
        qs('glStage').dataset.liveActorShadow = String(actorShadow.attach(stage.root));
    } catch (error) {
        console.warn('[GakumasLive] actor shadow failed', error);
        actorShadow = null;
    }
}

function applyActorShadow(resolved) {
    if (!actorShadow || !stage) return;
    if (resolved?.activeComponents?.VLActorShadow) actorShadow.setVolume(resolved.stack.VLActorShadow);
    const models = actors.map(actor => actor.player.model).filter(Boolean);
    actorShadow.update(host.player.renderer, host.player.camera, models, stage.root);
    // The actor shader and the set both receive the timeline's ActorShadowPass.
    stage.liveActorShadow = resolved?.activeComponents?.VLActorShadow ? actorShadow : null;
}

// Actor volumes also drive the main light when the stage has no auxiliary lights.
if (stage) {
    stage.actorLightTint = 1;
    stage.actorShadeTint = 1;
    stage.actorLightPhysical = true;
    stage.actorLightRaw = true;
}
let stageLights = null;
let headBone = null;
let hipsBone = null;
const hipsStage = new THREE.Vector3();
const headWorld = new THREE.Vector3();
const headStage = new THREE.Vector3();
const cameraStage = new THREE.Vector3();
const stageInverse = new THREE.Matrix4();
if (stage && live.lights) {
    try {
        const equipmentData = rig?.data || (live.equipment ? await (await fetch(DATA + live.equipment)).json() : null);
        stageLights = await LiveStageLights.load(DATA, live.lights, { equipment: equipmentData, rig });
        const patched = stageLights.attach(stage.root);
        host.player.model?.traverse(object => { if (!headBone && object.name === 'Head') headBone = object; });
        host.player.model?.traverse(object => { if (!hipsBone && object.name === 'Hips') hipsBone = object; });
        qs('glStage').dataset.liveLights = `${stageLights.timeline.length}+${stageLights.equipment.length}:${patched}`;
    } catch (error) {
        console.warn('[GakumasLive] stage lights failed', error);
        stageLights = null;
    }
}

function applyStageLights(time) {
    if (!stageLights || !stage) return;
    stageInverse.copy(stage.root.matrixWorld).invert();
    let head = null;
    if (headBone) {
        headBone.updateWorldMatrix(true, false);
        head = headStage.copy(headWorld.setFromMatrixPosition(headBone.matrixWorld)).applyMatrix4(stageInverse);
    }
    const camera = host.player.camera;
    const cameraPoint = camera ? cameraStage.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(stageInverse) : null;
    const hips = hipsBone ? hipsStage.setFromMatrixPosition(hipsBone.matrixWorld).applyMatrix4(stageInverse) : head;
    stageLights.update(stage, time, { head, hips, camera, cameraStage: cameraPoint });
    const shadowModels = actors.map(actor => actor.player.model).filter(Boolean);
    stageLights.updateSpotShadow(host.player.renderer, shadowModels, stage.root);
    // The idol is lit by the same real-time lights (additional lights, URP attenuation),
    // ranked at both head and hips, with a slot reserved for the directional key if present.
    const dirLight = rig?.getDirectionalLight?.();
    const actorLights = stageLights.actorEntries([hips, head], dirLight ? 7 : 8);
    stage.sceneLightEntries = dirLight ? [dirLight, ...actorLights] : actorLights;
}

function renderReflections() {
    const player = host.player;
    if (!reflections || !player.renderer || !player.camera) return;
    stage.withPostProcessing(player.postPass, () => reflections.update(player.renderer, player.camera));
}

function applyDeco(time) {
    rig?.updateDeco(time, decoTimeline);
    crowd?.update(time, host.player.camera);
}

function updatePostPass(pass, settings) {
    if (!pass) return;
    if (!pass.settings) { pass.apply(settings); return; }
    // apply() would reset TAA history on every change; volume blends change each frame.
    pass.settings = settings;
    for (const name of Object.keys(pass.modules)) {
        if (name === 'taa' || name === 'fxaa') continue;
        if (name in settings) pass.modules[name] = !!settings[name]?.enabled;
    }
    pass.sync();
}

function applyVolumes(time) {
    if (!volumeTimeline || !stage) return null;
    const resolved = volumeTimeline.resolve(time);
    if (resolved.key === volumeKey) return resolved;
    volumeKey = resolved.key;
    const { stack, activeComponents } = resolved;
    const post = scenePost(stack, activeComponents, stage.sidecar?.scene);
    // Game3DManager's global volume enables GT (Uchimura) tonemapping even when a live's
    // own volume timeline does not include a Tonemapping override; without it HDR highlights
    // (> 1.0) hard-clip to flat white/magenta.
    if (!activeComponents?.Tonemapping && post.grading?.tone) {
        post.grading.tone.enabled = true;
    }
    const lightmap = stack.VLLightmapVolume || {};
    if (activeComponents.VLLightmapVolume && lightmap.color) {
        const intensity = Number.isFinite(lightmap.intensity) ? lightmap.intensity : 1;
        post.grading.lightmapTint = [lightmap.color.r, lightmap.color.g, lightmap.color.b].map(value => value * intensity);
    }
    const fog = sceneSphereFog(stack);
    fog.density **= 4;
    fog.enabled = !!activeComponents.SphereFog && fog.density > 0 && fog.radius > 0;
    const depthFog = sceneDepthFog(stack, activeComponents);
    depthFog.density **= 4;
    depthFog.enabled = depthFog.enabled && depthFog.density > 0;
    stage.post = post;
    stage.grade = { ...post.grading, fog, depthFog, volumes: resolved.volumes };
    stage.actorLight = sceneActorLight(stack, { live: true });
    stage.applyGrade(stage.grade);
    updatePostPass(host.player.postPass, post);
    return resolved;
}

for (const [index, actor] of actors.entries()) {
    if (!actor.data.motion) continue;
    status(`正在转换动作 ${index + 1}/${actors.length}…`);
    let restHipsY = 0;
    actor.player.model.traverse(object => {
        if (!restHipsY && object.name === 'Hips') restHipsY = object.position.y;
    });
    const motion = await loadMotionClip(actor.data, restHipsY);
    actor.travel = motion.travel;
    actor.travelFrames = motion.frames;
    actor.motionClip = motion.clip;
    actor.action = takeOverMotion(actor.player, motion.clip);
}
actors.forEach((actor, index) => actor.entry?.view?.setOrder?.(index + 1));

// Microphone / stand from the motion define's prop constraints (actor-props.json).
let actorProps = null;
const actorPropTargets = [];
if (live.actorProps) {
    status('正在加载道具…');
    try {
        actorProps = await LiveActorProps.load(DATA, live.actorProps, { monitorTexture: monitor?.target?.texture || null });
        host.player.model?.parent?.add(actorProps.group);
        for (const actor of actors) {
            const bones = {};
            actor.player.model?.traverse(object => {
                if ((object.name === 'LeftHand' || object.name === 'RightHand') && !bones[object.name]) bones[object.name] = object;
            });
            const target = { slot: actor.data.slot, model: actor.player.model, root: new THREE.Matrix4(), bones };
            actor.propTarget = target;
            actorPropTargets.push(target);
        }
        qs('glStage').dataset.actorProps = String(actorProps.props.length);
    } catch (error) {
        console.warn('[GakumasLive] actor props failed', error);
        actorProps = null;
    }
}

// --- Playback ----------------------------------------------------------------------
const audio = new Audio(DATA + live.audio);
audio.preload = 'auto';
const vocals = (Array.isArray(live.vocals) ? live.vocals : []).filter(item => item?.file && item?.idol);
const vocalSelect = qs('glVocal');
async function useFaceFile(actor, file) {
    if (!file || !actor.faceState || actor.faceState.file === file) return;
    const response = await fetch(DATA + file);
    if (!response.ok) throw new Error(`Face clip ${file}: HTTP ${response.status}`);
    actor.faceState.clip = await response.json();
    actor.faceState.file = file;
    actor.faceState.model = null;
    actor.data.face = file;
}
async function wearVocal(vocal) {
    if (!vocal || actors.length !== 1 || !vocal.costume) return;
    const actor = actors[0];
    const player = actor.player;
    if (player.idolId === vocal.idol && player.costumeId === vocal.costume) {
        await useFaceFile(actor, vocal.face);
        return;
    }
    player.ready = false;
    player.model?.removeFromParent();
    player.animationMixer?.stopAllAction();
    player.model = null;
    player.animationMixer = null;
    const ready = await player.ensure(vocal.idol, vocal.costume);
    if (!ready || !actor.motionClip) return;
    actor.data.idol = vocal.idol;
    actor.action = takeOverMotion(player, actor.motionClip);
    await useFaceFile(actor, vocal.face);
}
let changingVocal = false;
function useVocal(vocal) {
    if (!vocal) return;
    const time = audio.currentTime || 0;
    const paused = audio.paused;
    const resume = () => {
        audio.removeEventListener('loadedmetadata', resume);
        if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(time, Math.max(0, audio.duration - 0.05));
        if (!paused) audio.play().catch(() => {});
    };
    audio.addEventListener('loadedmetadata', resume);
    audio.src = new URL(vocal.file, new URL(DATA, location.href)).href;
    changingVocal = vocalSelect.disabled = true;
    wearVocal(vocal).catch(error => console.warn('[GakumasLive] vocal costume', error))
        .finally(() => { changingVocal = vocalSelect.disabled = false; });
}
if (vocals.length > 1 && vocalSelect) {
    vocalSelect.hidden = false;
    const current = vocals.find(item => item.default) || vocals[0];
    for (const vocal of vocals) {
        const option = document.createElement('option');
        option.value = vocal.idol;
        option.textContent = NAME_BY_ID[vocal.idol] || vocal.idol;
        option.selected = vocal === current;
        vocalSelect.append(option);
    }
    vocalSelect.addEventListener('change', () => {
        useVocal(vocals.find(item => item.idol === vocalSelect.value));
    });
}
const seek = qs('glSeek');
const playButton = qs('glPlay');
let scrubbing = false;
const fmt = seconds => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
const placed = new THREE.Vector3();
// Aligned exports already map audio.currentTime → Live time. Unaligned ones need the
// AudioTrack offset (common on ttmr-001: start 2.2, clipIn 0).
const audioStart = Number(live.audioStart) || 0;
const audioClipIn = Number(live.audioClipIn) || 0;
const audioOffset = live.audioAligned === false ? (audioStart - audioClipIn) : 0;
const liveFromAudio = seconds => (Number(seconds) || 0) + audioOffset;
const audioFromLive = seconds => Math.max(0, (Number(seconds) || 0) - audioOffset);

// VLB depth blending: beams fade within depthBlendDistance of the scene behind them. The beams
// draw into the same target as the scene, so they read the previous frame's depth, linearised
// here (before this frame's camera is applied) into a half-resolution half-float texture.
const depthCopy = { target: null, material: null, scene: null, camera: null };
function copySceneDepth() {
    const post = host.player.postPass;
    const renderer = host.player.renderer;
    const view = host.player.camera;
    if (!rig) return;
    if (!post?.depth || !post.color || !renderer || !view || !view.isPerspectiveCamera) {
        rig.setSceneDepth(null);
        return;
    }
    if (!depthCopy.target) {
        depthCopy.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
        depthCopy.material = new THREE.ShaderMaterial({
            uniforms: { uDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 1000 } },
            vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
            fragmentShader: `uniform sampler2D uDepth; uniform float uNear; uniform float uFar; varying vec2 vUv;
void main() {
    float z = texture2D(uDepth, vUv).r * 2.0 - 1.0;
    float eye = 2.0 * uNear * uFar / max(uFar + uNear - z * (uFar - uNear), 1e-6);
    gl_FragColor = vec4(min(eye, 60000.0), 0.0, 0.0, 1.0);
}`,
            depthTest: false, depthWrite: false,
        });
        const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), depthCopy.material);
        quad.frustumCulled = false;
        depthCopy.scene = new THREE.Scene();
        depthCopy.scene.add(quad);
        depthCopy.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }
    const width = post.color.width, height = post.color.height;
    const w = Math.max(1, width >> 1), h = Math.max(1, height >> 1);
    if (depthCopy.target.width !== w || depthCopy.target.height !== h) depthCopy.target.setSize(w, h);
    const uniforms = depthCopy.material.uniforms;
    uniforms.uDepth.value = post.depth;
    uniforms.uNear.value = view.near;
    uniforms.uFar.value = view.far;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(depthCopy.target);
    renderer.render(depthCopy.scene, depthCopy.camera);
    renderer.setRenderTarget(previous);
    rig.setSceneDepth(depthCopy.target.texture, width, height);
}

// VLDOF (gakumas-bokeh-dof.js): the volume's settings, focused like VLCinemachineFocusPoint at
// |camera - target| + offset (the idol's head for VirtualActor targets, an exported point for
// the others, the volume's focalPoint when the vcam has no target).
const bokehDof = new BokehDepthOfField();
const focusPoint = new THREE.Vector3();
const focusOffsetVec = new THREE.Vector3();
const focusCamera = new THREE.Vector3();
function sampleCutFocusTrack(cut, time) {
    const track = cut?.focus_track;
    if (!track?.length) return null;
    const count = Math.floor(track.length / 3);
    if (!count) return null;
    const x = Math.min(Math.max((time - (Number(cut.start) || 0)) * (camera.fps || 60), 0), count - 1);
    const i = Math.floor(x);
    const j = Math.min(i + 1, count - 1);
    const u = x - i;
    return [
        track[i * 3] * (1 - u) + track[j * 3] * u,
        track[i * 3 + 1] * (1 - u) + track[j * 3 + 1] * u,
        track[i * 3 + 2] * (1 - u) + track[j * 3 + 2] * u,
    ];
}
function applyDepthOfField(resolved, pose, time) {
    const post = host.player.postPass;
    if (!post) return;
    post.bokehDof = bokehDof;
    const dof = resolved?.activeComponents?.VLDOF ? resolved.stack.VLDOF : null;
    const cut = pose && camera.cuts?.[pose.cut];
    const view = host.player.camera;
    if (!dof || !cut || !view || !sceneRoot) {
        bokehDof.settings = null;
        return;
    }
    sceneRoot.matrixWorld.decompose(rootPos, rootQuat, rootScale);
    const scale = rootScale.x || 1;
    let focus = Number(dof.focalPoint) || 0;
    let target = null;
    const tracked = sampleCutFocusTrack(cut, time);
    if ((cut.focus_mode === 'head' || cut.focus_target?.startsWith('VirtualActor')) && headBone) {
        headBone.updateWorldMatrix(true, false);
        target = focusPoint.setFromMatrixPosition(headBone.matrixWorld);
        const offset = tracked || cut.focus_local_offset;
        if (offset) {
            focusOffsetVec.set(-offset[0], offset[1], offset[2]).multiplyScalar(scale).applyQuaternion(rootQuat);
            target.add(focusOffsetVec);
        }
    } else if (tracked) {
        target = unityPointToStage(tracked[0], tracked[1], tracked[2], focusPoint);
    } else if (cut.focus_position) {
        target = unityPointToStage(cut.focus_position[0], cut.focus_position[1], cut.focus_position[2], focusPoint);
    }
    if (target) {
        view.updateMatrixWorld();
        focus = Math.max(0, focusCamera.setFromMatrixPosition(view.matrixWorld).distanceTo(target) / scale + (Number(cut.focus_offset) || 0));
    }
    const near = Number(cut.near) || 0.1;
    const far = Number(cut.far) || 1000;
    const curve = dofCurve(dof, { focus, near, far, focalLength: pose.focal });
    bokehDof.settings = curve ? { dof, ...curve, farDepth: far * scale, unit: scale, focus } : null;
}

function applyFrame(time, { physicsStep = 0, resetPhysics = false, warmup = false } = {}) {
    if (!warmup) copySceneDepth();
    const frame = Math.min(Math.max(Math.round(time * live.fps), 0), live.frames - 1);
    const baseYaw = rootYawDegrees();
    for (const actor of actors) {
        // Costume swaps drop the model for a moment. Skip that actor instead of
        // throwing out of the frame loop.
        if (!actor.player.model) continue;
        if (actor.player.secondaryMotionBound) {
            actor.player.secondaryMotion.restoreBeforeAnimation?.();
        }
        const root = actor.data.root;
        if (root?.position) {
            const p = root.position;
            unityPointToStage(p[frame * 3], p[frame * 3 + 1], p[frame * 3 + 2], placed);
            // Unity yaw turns the other way once X is mirrored.
            const yaw = baseYaw - (root.yaw?.[frame] || 0);
            // Root_Body (prop field constraints) stays at the root; the floor travel below
            // only moves the model.
            const rootX = placed.x, rootY = placed.y, rootZ = placed.z;
            if (actor.travel) {
                const f = Math.min(Math.max(Math.round(time * live.fps), 0), actor.travelFrames - 1);
                const s = actor.player.model.scale.x;
                const r = THREE.MathUtils.degToRad(yaw);
                const tx = actor.travel[f * 2] * s;
                const tz = actor.travel[f * 2 + 1] * s;
                placed.x += tx * Math.cos(r) + tz * Math.sin(r);
                placed.z += -tx * Math.sin(r) + tz * Math.cos(r);
            }
            actor.player.setActorPose({ x: placed.x, y: placed.y, z: placed.z, yaw });
            if (actor.propTarget && actor.player.model) {
                actor.player.model.updateMatrixWorld();
                actor.propTarget.root.copy(actor.player.model.matrixWorld).setPosition(rootX, rootY, rootZ);
            }
        }
        if (actor.action) {
            actor.action.time = Math.min(time, actor.action.getClip().duration);
            actor.player.animationMixer.update(0);
        }
        if (actor.player.secondaryMotionBound) {
            actor.player.model?.updateWorldMatrix?.(true, false);
            if (resetPhysics) {
                actor.player.secondaryMotion.reset();
                actor.player.secondaryMotion.update(physicsStep > 0 ? physicsStep : 1 / 60, { maxFixedSteps: 1, dropRemainder: true });
            } else if (physicsStep > 0) {
                actor.player.secondaryMotion.update(physicsStep);
            }
        }
        if (warmup) continue;
        actor.player.facialEffects?.update?.();
        actor.applyFace?.(time);
    }
    if (warmup) return;
    actorProps?.update(time, actorPropTargets);
    let pose = null;
    for (const actor of actors) {
        if (actor.player.camera) pose = applyCamera(actor.player.camera, camera, time, stage);
    }
    rig?.update(time, host.player.camera);
    applyStageLights(time);
    const resolvedVolumes = applyVolumes(time);
    applyActorShadow(resolvedVolumes);
    applyDepthOfField(resolvedVolumes, pose, time);
    applyDeco(time);
    effects?.update(time, host.player.camera);
    if (monitor && host.player.renderer) monitor.update(host.player.renderer, time);
    renderReflections();
    if (sharedStage) sharedStage.compose();
    else for (const actor of actors) actor.player.renderFrame?.();
    qs('glTime').textContent = `${fmt(time)} / ${fmt(live.duration)}  ·  镜头 ${pose ? pose.cut + 1 : '-'}/${camera.cuts.length}`;
    if (!scrubbing) seek.value = String(time);
}

let exporting = false;
let lastTickMs = 0;
let lastAppliedTime = null;
function tick(now) {
    const dt = lastTickMs > 0 ? Math.min(Math.max((now - lastTickMs) / 1000, 0), 0.05) : 0;
    lastTickMs = now;
    if (!exporting && !scrubbing) {
        const time = liveFromAudio(audio.currentTime);
        const jumped = lastAppliedTime === null || Math.abs(time - lastAppliedTime) > 0.25;
        applyFrame(time, { physicsStep: jumped ? 0 : dt, resetPhysics: jumped });
        lastAppliedTime = time;
    }
    requestAnimationFrame(tick);
}

let finishedNotified = false;
function emitLiveEnded(completed) {
    if (!EMBED || finishedNotified) return;
    finishedNotified = true;
    audio.pause();
    playButton.textContent = '播放';
    notifyParent('liveEnded', {
        live: live.live,
        completed: Boolean(completed),
        currentTime: Number(audio.currentTime) || 0,
        duration: Number(live.duration) || 0,
    });
}

const finishButton = qs('glFinish');
const autoplayGate = qs('glAutoplayGate');
const autoplayBtn = qs('glAutoplayBtn');
if (EMBED && finishButton) {
    finishButton.hidden = false;
    finishButton.addEventListener('click', () => emitLiveEnded(false));
}
async function startLivePlayback() {
    try {
        await audio.play();
        playButton.textContent = '暂停';
        if (autoplayGate) autoplayGate.hidden = true;
        return true;
    } catch {
        playButton.textContent = '播放';
        if (EMBED && autoplayGate) autoplayGate.hidden = false;
        return false;
    }
}
if (autoplayBtn) {
    autoplayBtn.addEventListener('click', () => { void startLivePlayback(); });
}

playButton.addEventListener('click', () => {
    if (audio.paused) { void startLivePlayback(); } else { audio.pause(); playButton.textContent = '播放'; }
});
seek.addEventListener('input', () => {
    scrubbing = true;
    const time = Number(seek.value) || 0;
    audio.currentTime = audioFromLive(time);
    applyFrame(time, { resetPhysics: true });
    lastAppliedTime = time;
});
seek.addEventListener('change', () => {
    scrubbing = false;
    const time = Number(seek.value) || 0;
    applyFrame(time, { resetPhysics: true });
    lastAppliedTime = time;
});
audio.addEventListener('ended', () => {
    playButton.textContent = '播放';
    if (EMBED && !finishedNotified) {
        status('演出结束！正在宣布结果…');
        setTimeout(() => emitLiveEnded(true), 900);
    }
});
const start = Number(params.get('t'));
if (Number.isFinite(start) && start > 0) audio.currentTime = audioFromLive(start);
playButton.disabled = false;
status('');
notifyParent('liveReady', { live: live.live, duration: Number(live.duration) || 0, costume: COSTUME, idol: live.actors[0]?.idol || '' });
if (AUTOPLAY) void startLivePlayback();
window.gakumasLive = { bokehDof, live, camera, actors, stage, rig, crowd, effects, volumeTimeline, decoTimeline, monitor, reflections, stageLights, actorShadow, actorProps, audio, applyFrame, cameraAt, liveFromAudio, audioFromLive };
if (!EMBED) {
    window.gakumasLive.exportVideo = mountLiveExport({
        live, audio, audioOffset, stage: sharedStage, monitor, applyFrame,
        controls: [playButton, seek, vocalSelect],
        canRender: () => !changingVocal && actors.length > 0 && actors.every(a => a.player.model),
        setBusy(value) {
            exporting = value;
            if (!value) {
                lastAppliedTime = null;
                lastTickMs = 0;
                scrubbing = false;
            }
        },
    });
}
requestAnimationFrame(tick);
