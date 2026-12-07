// Local-only visual preview for stage-formation / stage-director / stage-look-at.
// Does not push, does not replace Beat shots or StageAttentionController.

import * as THREE from 'three';
import { BeatPlayerApp } from './beat-player.js?v=20261202-profile-bytes';
import { BokehDepthOfField, dofCurve } from './gakumas-bokeh-dof.js';
import {
    applyFormationPoses,
    beatDofFromFormationCamera,
    beatShotFromFormationCamera,
    cameraPoseFromFormation,
    installLookFrameHook,
    lookTargetForMode,
    resolveStagingState,
    scaleCameraPose,
    stageWorldScale,
    worldFromLocalMeters,
    solveActorLook,
} from './staging-hookup.js?v=20261208-local-preview-v11';
import { applyCameraPose } from './scene-free-look.js?v=20261103-camera-lens-v1';

const FG_BLUR_VERTEX = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Two-pass separable premultiplied-RGBA Gaussian defocus for an isolated
// foreground actor layer on a transparent background. Blurs RGB and alpha
// together so the foreground silhouette feathers softly over the background,
// then encodes premultiplied sRGB back to linear so LookPass's final
// linearToOutputTexel + One/OneMinusSrcAlpha composite produces zero fringe.
const FG_BLUR_FRAGMENT = `
uniform sampler2D gkSource;
uniform vec2 gkStep;
uniform float gkFinal;
varying vec2 vUv;

vec3 gkToSrgb(vec3 c) {
    c = max(c, vec3(0.0));
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 gkToLinear(vec3 c) {
    c = max(c, vec3(0.0));
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

vec4 gkSampleClamped(vec2 uv) {
    vec4 s = texture2D(gkSource, clamp(uv, vec2(0.0), vec2(1.0)));
    // Softly cap extreme HDR rim highlights before blurring to prevent bright halo rings.
    float peak = max(s.r, max(s.g, s.b));
    if (peak > 2.2) s.rgb *= (2.2 / peak);
    s.rgb *= step(1e-4, s.a);
    return s;
}

void main() {
    vec4 acc = vec4(0.0);
    float wSum = 0.0;
    for (int i = -8; i <= 8; i++) {
        float t = float(i) / 3.2;
        float w = exp(-0.5 * t * t);
        acc += gkSampleClamped(vUv + gkStep * float(i)) * w;
        wSum += w;
    }
    acc /= max(wSum, 1e-4);
    if (gkFinal > 0.5) {
        float a = clamp(acc.a, 0.0, 1.0);
        vec3 straight = a > 1e-4 ? max(acc.rgb / a, vec3(0.0)) : vec3(0.0);
        vec3 linearOut = gkToLinear(gkToSrgb(straight) * a);
        gl_FragColor = vec4(linearOut, a);
    } else {
        gl_FragColor = acc;
    }
}
`;

class ForegroundDefocusPass {
    constructor() {
        this.settings = null; // { sigmaFraction }
        const makeTarget = () => new THREE.WebGLRenderTarget(1, 1, {
            type: THREE.HalfFloatType,
            depthBuffer: false,
            stencilBuffer: false,
            magFilter: THREE.LinearFilter,
            minFilter: THREE.LinearFilter,
            generateMipmaps: false,
        });
        this.temp = makeTarget();
        this.output = makeTarget();
        this.material = new THREE.ShaderMaterial({
            uniforms: {
                gkSource: { value: null },
                gkStep: { value: new THREE.Vector2() },
                gkFinal: { value: 0 },
            },
            vertexShader: FG_BLUR_VERTEX,
            fragmentShader: FG_BLUR_FRAGMENT,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
        });
    }

    render(post, source) {
        const sigmaFraction = Number(this.settings?.sigmaFraction) || 0;
        if (!(sigmaFraction > 0) || !post?.color) return source;
        const width = post.color.width;
        const height = post.color.height;
        if (this.temp.width !== width || this.temp.height !== height) {
            this.temp.setSize(width, height);
            this.output.setSize(width, height);
        }
        // 8 taps cover 2.5 * sigma (3.2 taps per sigma), giving smooth continuous blur.
        const stepPx = (sigmaFraction * height) / 3.2;
        const u = this.material.uniforms;
        u.gkSource.value = source;
        u.gkStep.value.set(stepPx / Math.max(1, width), 0);
        u.gkFinal.value = 0;
        post.blit(this.material, this.temp);
        u.gkSource.value = this.temp.texture;
        u.gkStep.value.set(0, stepPx / Math.max(1, height));
        u.gkFinal.value = 1;
        post.blit(this.material, this.output);
        return this.output.texture;
    }
}

const BACKGROUND = '3d-adv-councilroom-00-00-noon';

const ui = {
    boot: document.getElementById('bootLine'),
    status: document.getElementById('status'),
    actorCount: document.getElementById('actorCount'),
    relationship: document.getElementById('relationship'),
    formation: document.getElementById('formation'),
    camera: document.getElementById('camera'),
    speaker: document.getElementById('speaker'),
    lookMode: document.getElementById('lookMode'),
    applyBtn: document.getElementById('applyBtn'),
    nextSpeakerBtn: document.getElementById('nextSpeakerBtn'),
};

const state = {
    ready: false,
    applying: false,
    suppressShotHook: false,
    previousSpeaker: '',
    lastFormationId: '',
    lastCameraId: '',
    lookByIdol: {},
    assignment: [],
    bokehDof: null,
    fgDefocus: null,
};

function scriptForCount(count) {
    const lines = [
        `<beat speaker="kotone" cue="idle" look="mao" position="left" background="${BACKGROUND}" shot="medium" wait="none">站位预览</beat>`,
    ];
    if (count >= 2) {
        lines.push('<beat speaker="mao" cue="idle" look="kotone" position="right" shot="medium" wait="none">站位预览</beat>');
    }
    if (count >= 3) {
        lines.push('<beat speaker="rinami" cue="idle" look="kotone" position="center" shot="medium" wait="none">站位预览</beat>');
    }
    return lines.join('\n');
}

function setStatus(text) {
    if (ui.status) ui.status.textContent = text;
}

function setBoot(text) {
    if (ui.boot) ui.boot.textContent = text;
}

function fillCameraOptions(formation, selectedId) {
    const select = ui.camera;
    if (!select) return;
    const cameras = formation?.cameras || [];
    select.innerHTML = cameras.map(camera => (
        `<option value="${camera.id}">${camera.id} · ${camera.family}/${camera.size}</option>`
    )).join('');
    if (selectedId && cameras.some(camera => camera.id === selectedId)) {
        select.value = selectedId;
    } else if (formation?.defaultCameraId) {
        select.value = formation.defaultCameraId;
    }
}

function fillSpeakerOptions(formation, idols, selected) {
    const select = ui.speaker;
    if (!select) return;
    select.innerHTML = (formation?.slots || []).map((slot, index) => {
        const idol = idols[index] || `slot-${slot.id}`;
        return `<option value="${slot.id}">${slot.id}（${idol}）</option>`;
    }).join('');
    if (selected && [...select.options].some(option => option.value === selected)) {
        select.value = selected;
    } else if (formation?.slots?.[0]) {
        select.value = formation.slots[0].id;
    }
}

function currentControls() {
    return {
        actorCount: Number(ui.actorCount.value) || 2,
        relationship: ui.relationship.value,
        formation: ui.formation.value || undefined,
        camera: ui.camera.value || undefined,
        speaker: ui.speaker.value || undefined,
        lookMode: ui.lookMode.value || 'partner',
    };
}

function hostPlayer(app, assignment) {
    // Attach the opaque 3D stage to the backmost visible actor (order = 1) so
    // closer foreground actors in higher layers are never overwritten by the room.
    const backmost = [...assignment].sort((a, b) => (a.order || 0) - (b.order || 0))[0];
    const preferred = backmost?.idolId
        || assignment.find(item => item.slot.id === ui.speaker.value)?.idolId
        || assignment[0]?.idolId;
    return preferred ? app.director.entries.get(preferred)?.player : null;
}

function applyFormationCamera(camera, pose) {
    if (!camera || !pose) return;
    camera.position.set(pose.x, pose.y, pose.z);
    camera.up.set(0, 1, 0);
    // Formation yaw 0 faces +Z. Three.js cameras look down -Z, so lookAt is
    // safer than applyCameraPose (which treats yaw as a camera Euler).
    if (pose.target) camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    if (Number(pose.fov) > 0) camera.fov = pose.fov;
    camera.updateProjectionMatrix?.();
}

function measureHeadViewDepth(player) {
    if (!player?.camera || !player?.model) return null;
    player.model.updateMatrixWorld(true);
    player.camera.updateMatrixWorld(true);
    const head = player.gakumasHeadBone || player.model.getObjectByName?.('Head');
    if (!head) return null;
    const pos = head.getWorldPosition(new THREE.Vector3());
    pos.applyMatrix4(player.camera.matrixWorldInverse);
    const depth = -pos.z;
    return depth > 0 ? depth : null;
}

function syncCameras(app, host, pose, dof, scale = 12.5) {
    if (!host?.camera || !pose) return null;
    applyFormationCamera(host.camera, pose);
    const useBokeh = dof?.mode === 'bokeh';
    const simpleLens = !useBokeh && dof ? { focal: 0, dof } : { focal: 0, dof: null };

    for (const entry of app.director.entries.values()) {
        const player = entry.player;
        if (!player?.camera) continue;
        player.setCameraLens?.(simpleLens);
        applyFormationCamera(player.camera, pose);
        player.camera.fov = host.camera.fov;
        player.camera.near = host.camera.near;
        player.camera.far = host.camera.far;
        player.camera.updateProjectionMatrix?.();
        if (player.postPass) {
            player.postPass.bokehDof = null;
            player.postPass.resetHistory = true;
        }
    }

    if (!useBokeh) {
        host.syncDepthOfField?.();
        return dof;
    }

    // Lock focal plane directly onto the host subject's real head view-Z depth
    // (in stage units, then divided by stage scale into metres for URP bokeh).
    const liveFocusUnits = measureHeadViewDepth(host) || Number(dof.focus) || Number(pose.focusDistance);
    const unit = Number(scale) > 0 ? Number(scale) : 12.5;
    const focusMeters = liveFocusUnits / unit;
    const nearMeters = Math.max(0.05, (host.camera.near || 0.1) / unit);
    const farMeters = Math.max(nearMeters + 1, (host.camera.far || 1000) / unit);
    const focalLength = Number(dof.focalLength)
        || (24 / (2 * Math.tan(THREE.MathUtils.degToRad(host.camera.fov || 18) / 2)));
    const vlDof = {
        quality: 3,
        useFNumber: true,
        fNumber: Number(dof.aperture) || 2.4,
        maxBlurSpread: Number(dof.maxBlurSpread) || 0.85,
        foregroundBlurExtrude: 1.0,
        bladeCount: 6,
        bladeCurvature: 1.0,
        bladeRotation: 0,
    };
    const curve = dofCurve(vlDof, {
        focus: focusMeters,
        near: nearMeters,
        far: farMeters,
        focalLength,
    });

    if (host.postPass && curve) {
        state.bokehDof ||= new BokehDepthOfField();
        state.bokehDof.settings = {
            dof: vlDof,
            ...curve,
            farDepth: host.camera.far,
            unit,
            focus: focusMeters,
        };
        host.postPass.bokehDof = state.bokehDof;
    }

    // Softly defocus closer foreground actor layers (RGB + alpha feathered).
    const fgBlurFraction = Number(dof.fgBlurFraction) || 0.006;
    for (const entry of app.director.entries.values()) {
        const player = entry.player;
        if (!player || player === host || !entry.present || !player.postPass) continue;
        const actorDepth = measureHeadViewDepth(player);
        if (actorDepth != null && actorDepth < liveFocusUnits * 0.82) {
            // Scale foreground blur gently with how far in front of the focus plane the actor stands.
            const relDefocus = Math.min(1.25, Math.max(0.4, (liveFocusUnits - actorDepth) / (liveFocusUnits * 0.42)));
            state.fgDefocus ||= new ForegroundDefocusPass();
            state.fgDefocus.settings = { sigmaFraction: fgBlurFraction * relDefocus };
            player.postPass.bokehDof = state.fgDefocus;
        }
    }

    host.syncDepthOfField?.();
    return {
        ...dof,
        focus: liveFocusUnits,
        focusMeters,
        focalLength,
    };
}

function presentHostScene(app, host, shot, cameraOptions) {
    if (!host) return false;
    const beat = app.compiled?.beats?.[Math.max(0, app.state.current)] || app.compiled?.beats?.[0];
    const background = beat?.background || BACKGROUND;
    return app.scenePool.present(background, host, shot, 'center', cameraOptions);
}

async function loadCast(app, count) {
    state.suppressShotHook = true;
    try {
        // BeatPlayerApp starts reloadCustomBackgrounds() in the constructor.
        // If that finishes after compile(), it calls compile({ silent: true })
        // again, bumps resourceGeneration, replaces preloadPromise, and the
        // first prepare returns false — which is what showed 加载失败 here.
        await app.customBackgroundsReady?.catch?.(() => []);
        if (app.elements.script) app.elements.script.value = scriptForCount(count);
        app.compile();
        const pending = app.preloadPromise;
        setBoot('解析完成，预加载资源…');
        const ready = await pending;
        if (!ready) throw new Error('角色或场景未能完整加载');
        const total = app.compiled.beats.length;
        for (let index = 0; index < total; index += 1) {
            setBoot(`入场 ${index + 1}/${total}…`);
            await app.goTo(index, { autoplay: false, playAudio: false });
            await new Promise(resolve => requestAnimationFrame(resolve));
        }
        app.stop?.({ cancelTts: true, preserveBeatAudio: true });
    } finally {
        state.suppressShotHook = false;
    }
}

function applyPreview(app) {
    if (!state.ready || state.applying || state.suppressShotHook) return;
    state.applying = true;
    try {
        const controls = currentControls();
        const staging = resolveStagingState({
            actorCount: controls.actorCount,
            relationship: controls.relationship,
            formation: controls.formation || state.lastFormationId || undefined,
            camera: controls.camera || undefined,
            speaker: controls.speaker || undefined,
            previousSpeaker: state.previousSpeaker || undefined,
        });
        if (!staging.ok) {
            setStatus(`selectStaging 失败：${staging.reason}`);
            return;
        }

        fillCameraOptions(staging.formation, staging.cameraId);
        fillSpeakerOptions(staging.formation, staging.idols, staging.speakerSlot || controls.speaker);
        if (ui.camera && staging.cameraId) ui.camera.value = staging.cameraId;
        if (ui.speaker && staging.speakerSlot) ui.speaker.value = staging.speakerSlot;

        const stageEntry = [...(app.scenePool?.entries?.values?.() || [])].find(entry => entry.loaded);
        const stage = stageEntry?.stage;
        // Station is already at the world origin facing +Z. Use local formation
        // metres scaled into stage units — do not re-add the anchor yaw.
        const scale = stageWorldScale(stage);
        const placed = {
            ...staging.formation,
            slots: staging.formation.slots.map(slot => ({
                ...slot,
                position: worldFromLocalMeters(stage, slot.position),
            })),
        };
        const cameraPose = scaleCameraPose(
            cameraPoseFromFormation(staging.formation, staging.camera, { yaw: 0 }),
            scale,
        );
        const dof = beatDofFromFormationCamera(staging.camera, cameraPose?.focusDistance, cameraPose?.fov);
        const shot = beatShotFromFormationCamera(staging.camera);
        const anchor = { x: 0, y: 0, z: 0, yaw: 0 };

        const lookByIdol = {};
        for (let index = 0; index < placed.slots.length; index += 1) {
            const slot = placed.slots[index];
            const idolId = staging.idols[index];
            if (!idolId) continue;
            const otherSlots = placed.slots.filter(entry => entry.id !== slot.id);
            const target = lookTargetForMode(controls.lookMode, {
                slot,
                otherSlots,
                cameraPose,
                anchor,
            });
            lookByIdol[idolId] = solveActorLook(target);
            const entry = app.director.entries.get(idolId);
            if (entry?.player) {
                installLookFrameHook(entry.player, () => state.lookByIdol[idolId]);
            }
        }
        state.lookByIdol = lookByIdol;

        const assignment = applyFormationPoses(app.director, placed, staging.idols, lookByIdol, cameraPose);
        state.assignment = assignment;

        const host = hostPlayer(app, assignment);
        const cameraOptions = {
            layout: stage?.sidecar?.layouts?.['calibrated-councilroom'] ? 'calibrated-councilroom' : '',
            dof: dof?.mode === 'bokeh' ? undefined : (dof || undefined),
        };
        presentHostScene(app, host, shot, cameraOptions);
        const appliedDof = syncCameras(app, host, cameraPose, dof, scale);

        for (const item of assignment) {
            const entry = app.director.entries.get(item.idolId);
            if (!entry) continue;
            entry.present = true;
            entry.view?.show?.(true);
            entry.player.setPresentationActive?.(true);
            entry.player.setActorPose?.(item.pose);
            entry.player.setShotFrame?.({ scale: 1, shiftX: 0, originY: 0.5 });
        }

        state.lastFormationId = staging.formationId;
        state.lastCameraId = staging.cameraId;
        state.previousSpeaker = staging.speakerSlot || ui.speaker.value || '';

        const lookSummary = assignment.map(item => {
            const look = lookByIdol[item.idolId];
            if (!look) return `${item.idolId}: —`;
            return `${item.idolId}: eye ${look.yaw.eye.toFixed(1)}° / head ${look.yaw.head.toFixed(1)}° / body ${look.yaw.body.toFixed(1)}°`;
        }).join('\n');

        const dofLine = appliedDof?.mode === 'bokeh'
            ? `bokeh f/${appliedDof.aperture} · ${appliedDof.focalLength.toFixed(0)}mm · focus ${appliedDof.focusMeters.toFixed(2)}m (${appliedDof.focus.toFixed(2)}u) · fg blur`
            : (appliedDof ? `f/${appliedDof.aperture} focus ${Number(appliedDof.focus).toFixed(2)}` : 'none');

        setStatus([
            `formation: ${staging.formationId}${staging.fallbackFrom ? ` (from ${staging.fallbackFrom})` : ''}`,
            `camera: ${staging.cameraId} · ${staging.camera.family}/${staging.camera.size}`,
            `speakerSlot: ${staging.speakerSlot || '—'} · formationChanged=${staging.formationChanged} speakerChanged=${staging.speakerChanged}`,
            `stage scale ${scale} · shot ${shot}`,
            `dof: ${dofLine}`,
            `look (${controls.lookMode}):`,
            lookSummary,
            'bones: head/eyes when present on the GLB; body via root yaw (attention held)',
        ].join('\n'));
        setBoot(`就绪 · ${staging.formationId} / ${staging.cameraId}`);
    } catch (error) {
        console.error(error);
        setStatus(`应用失败：${error?.message || error}`);
    } finally {
        state.applying = false;
    }
}

function pickFormationForCount(count, relationship) {
    if (count <= 1) return 'single';
    if (count === 2) {
        if (relationship === 'front_back') return 'duo_front_back';
        if (relationship === 'talking') return 'duo_face_to_face';
        return 'duo_side_by_side';
    }
    if (relationship === 'one_vs_two') return 'trio_one_vs_two';
    return 'trio_circle';
}

function wireControls(app) {
    ui.applyBtn.addEventListener('click', () => applyPreview(app));
    ui.actorCount.addEventListener('change', async () => {
        setBoot('切换人数，重新加载…');
        state.ready = false;
        state.previousSpeaker = '';
        state.lastFormationId = '';
        try {
            const count = Number(ui.actorCount.value) || 2;
            ui.formation.value = pickFormationForCount(count, ui.relationship.value);
            await loadCast(app, count);
            state.ready = true;
            applyPreview(app);
        } catch (error) {
            setStatus(`加载失败：${error?.message || error}`);
            setBoot('加载失败');
        }
    });
    ui.relationship.addEventListener('change', () => {
        ui.formation.value = pickFormationForCount(Number(ui.actorCount.value) || 2, ui.relationship.value);
        state.previousSpeaker = '';
        applyPreview(app);
    });
    ui.formation.addEventListener('change', () => {
        state.previousSpeaker = '';
        applyPreview(app);
    });
    ui.camera.addEventListener('change', () => applyPreview(app));
    ui.lookMode.addEventListener('change', () => applyPreview(app));
    ui.speaker.addEventListener('change', () => applyPreview(app));
    ui.nextSpeakerBtn.addEventListener('click', () => {
        const options = [...ui.speaker.options];
        if (options.length < 2) return;
        const index = options.findIndex(option => option.value === ui.speaker.value);
        const next = options[(index + 1) % options.length];
        state.previousSpeaker = ui.speaker.value;
        ui.speaker.value = next.value;
        applyPreview(app);
    });
}

async function main() {
    if (!new URLSearchParams(location.search).has('stage')) {
        const url = new URL(location.href);
        url.searchParams.set('stage', 'shared');
        history.replaceState(null, '', url);
    }

    setBoot('启动播放器…');
    const app = new BeatPlayerApp(document, {
        loadSample: false,
        bindEvents: false,
        dialogueReveal: false,
    });
    window.stagingPreview = { app, state };
    window.beatPlayer = app;

    const originalApplyShot = app.applyShot.bind(app);
    app.applyShot = beat => {
        const result = originalApplyShot(beat);
        if (state.ready && !state.suppressShotHook) applyPreview(app);
        return result;
    };

    wireControls(app);

    try {
        const count = Number(ui.actorCount.value) || 2;
        await loadCast(app, count);
        state.ready = true;
        const seed = resolveStagingState({
            actorCount: count,
            relationship: ui.relationship.value,
            formation: ui.formation.value || undefined,
            speaker: 'left',
        });
        if (seed.ok) {
            fillCameraOptions(seed.formation, seed.cameraId);
            fillSpeakerOptions(seed.formation, seed.idols, seed.speakerSlot);
        }
        applyPreview(app);
    } catch (error) {
        console.error(error);
        setBoot('加载失败');
        setStatus(`加载失败：${error?.message || error}`);
    }
}

main();
