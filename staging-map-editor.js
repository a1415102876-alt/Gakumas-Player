// Map station editor for the staging preview: pick a 3D map, move the whole
// formation (its anchor) or one idol with the Beat-editor pose gizmo, inspect
// from a free orbit camera, probe the room for clipping, and keep map presets.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createActorPoseGizmo } from './beat-actor-gizmo.js?v=20261103-actor-gizmo-v1';
import { BEAT_SCENE_ASSETS } from './beat-scene-assets.js?v=20261027-scene-library-v1';
import { ACTOR_CLEARANCE, actorOverlaps, describeClearance, probeActorClearance } from './stage-clearance.js?v=20261208-map-editor-v1';
import {
    buildMapPreset,
    deleteMapPreset,
    localSlotOffset,
    parseMapPresetImport,
    presetAnchorForRoot,
    readMapPresets,
    rotateSlotOffset,
    saveMapPreset,
    wrapDegrees,
} from './stage-map-presets.js?v=20261208-map-editor-v1';
import { listFormations, placeFormation } from './stage-formation.js';
import { cameraPoseFromFormation, scaleCameraPose } from './staging-hookup.js?v=20261208-gaze-reach-v1';
import { cameraPoseFromView } from './stage-camera-occlusion.js?v=20261207-room-occlusion-v1';
import { describeSolve, otsMirrorLine, solveCameraPose } from './stage-camera-solver.js?v=20261208-occlusion-v1';
import { cameraMotionPath, createRoomOcclusion } from './stage-occlusion-runtime.js?v=20261208-occlusion-v1';
import { itemLabel } from './stage-room-classes.js?v=20261208-occlusion-v1';

const DEG = Math.PI / 180;
const ZERO = Object.freeze({ x: 0, y: 0, z: 0, yaw: 0 });
const HEAD_METERS = 1.42;
const TIME_LABELS = { morning: '早', noon: '午', evening: '傍晚', night: '夜' };

function finite(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

function round(value, digits = 3) {
    const k = 10 ** digits;
    const out = Math.round(finite(value) * k) / k;
    return Object.is(out, -0) ? 0 : out;
}

function yawFromQuaternion(quaternion) {
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
    return Math.atan2(forward.x, forward.z) / DEG;
}

function isRoomMesh(object) {
    if (!object?.isMesh || object.isSkinnedMesh) return false;
    for (let node = object; node; node = node.parent) {
        if (node.visible === false) return false;
    }
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    return materials.some(material => material
        && material.visible !== false
        && material.colorWrite !== false
        && !(material.transparent && Number(material.opacity) < 0.5));
}

function meshLabel(object) {
    for (let node = object; node; node = node.parent) {
        if (node.name) return node.name;
    }
    return '(未命名网格)';
}

/** Nearest room hit as { distance, name, point }; meshes are collected once per stage root. */
function createRoomRaycast(stage) {
    const root = stage?.root;
    if (!root) return null;
    root.updateMatrixWorld(true);
    const meshes = [];
    root.traverse(object => { if (isRoomMesh(object)) meshes.push(object); });
    const raycaster = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const fn = (from, dir, far) => {
        origin.set(from.x, from.y, from.z);
        direction.set(dir.x, dir.y, dir.z).normalize();
        raycaster.set(origin, direction);
        raycaster.near = 0;
        raycaster.far = far;
        // Raycaster also reports invisible meshes; skip props hidden for the shot.
        const hit = raycaster.intersectObjects(meshes, false).find(entry => isRoomMesh(entry.object));
        if (!hit) return null;
        const materials = Array.isArray(hit.object.material) ? hit.object.material : [hit.object.material];
        return {
            distance: hit.distance,
            name: meshLabel(hit.object),
            transparent: materials.every(item => item?.transparent),
            point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
        };
    };
    fn.meshCount = meshes.length;
    return fn;
}

function mapOptions(defaultBackground) {
    const families = new Map();
    for (const asset of BEAT_SCENE_ASSETS) {
        if (!families.has(asset.family)) families.set(asset.family, []);
        families.get(asset.family).push(asset);
    }
    const groups = [...families.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([family, assets]) => {
        const options = assets.map(asset => `<option value="${asset.name}">${family.replace(/^env_3d_/, '')} · ${TIME_LABELS[asset.time] || asset.time}</option>`).join('');
        return `<optgroup label="${family.replace(/^env_3d_/, '')}">${options}</optgroup>`;
    });
    return `<option value="${defaultBackground}">学生会室（校准站位，默认）</option>${groups.join('')}`;
}

/**
 * hooks:
 *   app                 BeatPlayerApp
 *   defaultBackground   background id the preview boots with
 *   reload({ background, actorCount })  reload the cast on another map / count
 *   apply()             re-run the full preview staging
 *   applyStaging(choice) set relationship/formation/camera/speaker/look and apply
 *   stopCameraMotion()
 *   currentStaging()    { actorCount, relationship, formationId, cameraId, speakerSlot, lookMode }
 */
export function createStagingMapEditor(hooks) {
    const { app } = hooks;
    const $ = id => document.getElementById(id);
    const ui = {
        map: $('mapScene'),
        target: $('moveTarget'),
        mode: $('gizmoMode'),
        step: $('moveStep'),
        fields: { x: $('moveX'), y: $('moveY'), z: $('moveZ'), yaw: $('moveYaw') },
        reset: $('moveReset'),
        inspect: $('inspectToggle'),
        clearance: $('clearanceBtn'),
        showVolumes: $('showVolumes'),
        clearanceStatus: $('clearanceStatus'),
        presetName: $('presetName'),
        presetSave: $('presetSave'),
        presetApply: $('presetApply'),
        presetList: $('presetList'),
        presetDelete: $('presetDelete'),
        presetExport: $('presetExport'),
        presetCopy: $('presetCopy'),
        presetImport: $('presetImport'),
        presetStatus: $('presetStatus'),
        coords: $('moveCoordinates'),
        occlusionToggle: $('occlusionToggle'),
        occlusionStatus: $('occlusionStatus'),
        cameraCheck: $('cameraCheckBtn'),
        cameraTable: $('cameraCheckTable'),
    };

    const state = {
        background: hooks.defaultBackground,
        anchor: { ...ZERO },
        offsets: {},
        ctx: null,
        inspecting: false,
        dragging: false,
        clearance: null,
        clearanceTimer: 0,
        raycast: null,
        raycastStage: null,
        presets: [],
        occlusion: null,
        solved: null,
        cameraCheck: null,
    };

    ui.map.innerHTML = mapOptions(hooks.defaultBackground);
    ui.map.value = hooks.defaultBackground;

    // --- overlay (volumes, hit markers, anchor marker) -------------------------------
    const overlay = new THREE.Scene();
    const volumes = new THREE.Group();
    const markers = new THREE.Group();
    const anchorMarker = new THREE.Group();
    overlay.add(volumes, markers, anchorMarker);
    const proxyScene = new THREE.Scene();
    const proxy = new THREE.Object3D();
    proxy.name = 'staging-map-editor-proxy';
    proxyScene.add(proxy);

    function material(color, opacity = 0.9) {
        return new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false, toneMapped: false });
    }

    function disposeGroup(group) {
        for (const child of [...group.children]) {
            child.traverse(node => { node.geometry?.dispose?.(); node.material?.dispose?.(); });
            group.remove(child);
        }
    }

    function rebuildAnchorMarker(scale) {
        disposeGroup(anchorMarker);
        const ring = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, (_, i) => {
                const a = i / 40 * Math.PI * 2;
                return new THREE.Vector3(Math.sin(a) * 0.35 * scale, 0.01 * scale, Math.cos(a) * 0.35 * scale);
            })),
            material(0xffd56a),
        );
        const arrow = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0.01 * scale, 0),
                new THREE.Vector3(0, 0.01 * scale, 0.7 * scale),
                new THREE.Vector3(-0.12 * scale, 0.01 * scale, 0.55 * scale),
                new THREE.Vector3(0, 0.01 * scale, 0.7 * scale),
                new THREE.Vector3(0.12 * scale, 0.01 * scale, 0.55 * scale),
            ]),
            material(0xffd56a),
        );
        anchorMarker.add(ring, arrow);
    }

    function syncAnchorMarker() {
        const scale = state.ctx?.scale || 12.5;
        if (!anchorMarker.children.length || anchorMarker.userData.scale !== scale) {
            rebuildAnchorMarker(scale);
            anchorMarker.userData.scale = scale;
        }
        anchorMarker.position.set(state.anchor.x * scale, state.anchor.y * scale, state.anchor.z * scale);
        anchorMarker.rotation.set(0, state.anchor.yaw * DEG, 0);
        anchorMarker.updateMatrixWorld(true);
    }

    function rebuildVolumes() {
        disposeGroup(volumes);
        disposeGroup(markers);
        const ctx = state.ctx;
        if (!ctx || !ui.showVolumes.checked) return;
        const scale = ctx.scale;
        const radius = ACTOR_CLEARANCE.radiusMeters * scale;
        const height = ACTOR_CLEARANCE.crownMeters * scale;
        for (const actor of currentActors()) {
            const result = state.clearance?.byIdol?.[actor.idolId];
            const color = !result ? 0x9aa4b8 : (result.clear ? 0x5be37d : 0xff4d5a);
            const geometry = new THREE.EdgesGeometry(new THREE.CylinderGeometry(radius, radius, height, 16, 3, true));
            const mesh = new THREE.LineSegments(geometry, material(color, 0.85));
            mesh.position.set(actor.pose.x, actor.pose.y + height / 2, actor.pose.z);
            volumes.add(mesh);
            for (const hit of result?.hits || []) {
                for (const p of hit.points) {
                    const dot = new THREE.Mesh(
                        new THREE.SphereGeometry(0.03 * scale, 8, 6),
                        new THREE.MeshBasicMaterial({ color: 0xff4d5a, depthTest: false, toneMapped: false }),
                    );
                    dot.position.set(p.x, p.y, p.z);
                    markers.add(dot);
                }
            }
        }
        volumes.updateMatrixWorld(true);
        markers.updateMatrixWorld(true);
    }

    const gizmo = createActorPoseGizmo(app.elements.stage, {
        onDragStart() {
            state.dragging = true;
            hooks.stopCameraMotion?.();
        },
        onChange() {
            readProxy();
            livePlace();
        },
        onDragEnd({ cancelled }) {
            state.dragging = false;
            if (!cancelled) readProxy();
            syncFields();
            hooks.apply();
        },
    });

    function sharedStage() {
        return app.director?.stage || null;
    }

    function hostCamera() {
        return state.ctx?.host?.camera || null;
    }

    function installOverlay() {
        const stage = sharedStage();
        if (!stage) return;
        stage.afterCompose = renderer => {
            const camera = hostCamera();
            if (!camera) return;
            syncAnchorMarker();
            const previous = renderer.autoClear;
            try {
                renderer.autoClear = false;
                renderer.clearDepth();
                renderer.render(overlay, camera);
            } finally {
                renderer.autoClear = previous;
            }
            gizmo.render(renderer, camera);
        };
    }

    function invalidate() {
        const stage = sharedStage();
        stage?.resumeLoop?.();
        stage?.invalidate?.();
    }

    // --- inspection camera ----------------------------------------------------------
    let orbit = null;
    const inspectCamera = new THREE.PerspectiveCamera(40, 1, 0.1, 10000);

    function inspectionPose() {
        return {
            x: inspectCamera.position.x,
            y: inspectCamera.position.y,
            z: inspectCamera.position.z,
            target: { x: orbit.target.x, y: orbit.target.y, z: orbit.target.z },
            fov: inspectCamera.fov,
        };
    }

    function applyInspectionCamera() {
        if (!state.inspecting || !orbit) return;
        const pose = inspectionPose();
        for (const entry of app.director.entries.values()) {
            const camera = entry.player?.camera;
            if (!camera) continue;
            camera.position.set(pose.x, pose.y, pose.z);
            camera.up.set(0, 1, 0);
            camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
            camera.fov = pose.fov;
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld(true);
            if (entry.player.postPass) entry.player.postPass.resetHistory = true;
        }
        invalidate();
    }

    function setInspecting(on) {
        // The stage canvas has pointer-events: none; input lands on the stage
        // element. The pose gizmo listens there in the capture phase and stops
        // the event when an arrow is grabbed, so orbiting never fights a drag.
        const surface = app.elements.stage;
        const camera = hostCamera();
        if (on && (!surface || !camera)) return;
        state.inspecting = Boolean(on);
        ui.inspect.textContent = state.inspecting ? '回到剧情镜头' : '检查视角（自由环绕）';
        ui.inspect.setAttribute('aria-pressed', String(state.inspecting));
        if (state.inspecting) {
            app.scenePool?.freeLook?.setEnabled?.(false);
            hooks.stopCameraMotion?.();
            inspectCamera.position.copy(camera.position);
            inspectCamera.quaternion.copy(camera.quaternion);
            inspectCamera.fov = Math.max(30, camera.fov);
            inspectCamera.near = camera.near;
            inspectCamera.far = camera.far;
            inspectCamera.updateProjectionMatrix();
            orbit ||= new OrbitControls(inspectCamera, surface);
            orbit.enabled = true;
            orbit.enableDamping = false;
            const scale = state.ctx?.scale || 12.5;
            orbit.target.set(state.anchor.x * scale, (state.anchor.y + 0.9) * scale, state.anchor.z * scale);
            orbit.update();
            orbit.addEventListener('change', applyInspectionCamera);
            hooks.apply();
        } else {
            if (orbit) {
                orbit.removeEventListener('change', applyInspectionCamera);
                orbit.enabled = false;
            }
            hooks.apply();
        }
    }

    // --- placement state ------------------------------------------------------------
    function target() {
        return ui.target.value || 'group';
    }

    function currentActors() {
        return (state.ctx?.assignment || []).map(item => ({
            idolId: item.idolId,
            slotId: item.slot.id,
            pose: item.livePose || item.pose,
        }));
    }

    function baseSlotPose(slotId) {
        // Slot pose without its own offset, in stage units (from the last apply).
        return state.ctx?.baseSlots?.[slotId] || null;
    }

    function selectedOffset() {
        const slotId = target();
        return state.offsets[slotId] || { ...ZERO };
    }

    function syncFields() {
        const value = target() === 'group' ? state.anchor : selectedOffset();
        for (const key of ['x', 'y', 'z']) ui.fields[key].value = round(value[key], 3);
        ui.fields.yaw.value = round(value.yaw, 1);
        const label = target() === 'group' ? '站位点（相对布局原点，米）' : '相对阵型站位的偏移（米）';
        ui.coords.textContent = `${label} · 朝向 ${round(value.yaw, 1)}°`;
    }

    function syncProxy() {
        const scale = state.ctx?.scale || 12.5;
        if (target() === 'group') {
            proxy.position.set(state.anchor.x * scale, state.anchor.y * scale, state.anchor.z * scale);
            proxy.rotation.set(0, state.anchor.yaw * DEG, 0);
        } else {
            const actor = currentActors().find(item => item.slotId === target());
            if (actor) {
                proxy.position.set(actor.pose.x, actor.pose.y, actor.pose.z);
                proxy.rotation.set(0, finite(actor.pose.yaw) * DEG, 0);
            }
        }
        proxy.updateMatrixWorld(true);
    }

    function readProxy() {
        const scale = state.ctx?.scale || 12.5;
        const yaw = wrapDegrees(yawFromQuaternion(proxy.quaternion));
        if (target() === 'group') {
            state.anchor = {
                x: proxy.position.x / scale,
                y: proxy.position.y / scale,
                z: proxy.position.z / scale,
                yaw,
            };
        } else {
            const base = baseSlotPose(target());
            if (!base) return;
            const delta = {
                x: (proxy.position.x - base.x) / scale,
                y: (proxy.position.y - base.y) / scale,
                z: (proxy.position.z - base.z) / scale,
                yaw: wrapDegrees(yaw - base.yaw),
            };
            state.offsets[target()] = localSlotOffset(delta, state.anchor.yaw);
        }
    }

    /** During a drag: move the idols only (camera stays) and refresh the volumes. */
    function livePlace() {
        const ctx = state.ctx;
        if (!ctx?.placeSlots) return;
        const slots = ctx.placeSlots(state.anchor, state.offsets);
        for (const item of ctx.assignment) {
            const slot = slots.find(entry => entry.id === item.slot.id);
            if (!slot) continue;
            const pose = { x: slot.position.x, y: slot.position.y, z: slot.position.z, yaw: slot.yaw };
            item.livePose = pose;
            app.director.entries.get(item.idolId)?.player?.setActorPose?.(pose);
        }
        syncFields();
        scheduleClearance(120);
        invalidate();
    }

    function refreshGizmo() {
        const mode = ui.mode.value;
        const camera = hostCamera();
        const enabled = mode !== 'off' && Boolean(state.ctx && camera);
        if (mode !== 'off') gizmo.setMode(mode);
        syncProxy();
        gizmo.setEnabled(enabled, proxy, camera);
        invalidate();
    }

    function fillTargets() {
        const previous = target();
        const options = ['<option value="group">整组（站位点）</option>'];
        for (const item of state.ctx?.assignment || []) {
            options.push(`<option value="${item.slot.id}">${item.idolId}（${item.slot.id}）</option>`);
        }
        ui.target.innerHTML = options.join('');
        ui.target.value = [...ui.target.options].some(option => option.value === previous) ? previous : 'group';
    }

    function fieldsChanged(commit) {
        const values = Object.fromEntries(Object.entries(ui.fields).map(([key, input]) => [key, Number(input.value)]));
        if (!Object.values(values).every(Number.isFinite)) return;
        if (target() === 'group') state.anchor = { ...values, yaw: wrapDegrees(values.yaw) };
        else state.offsets[target()] = { ...values, yaw: wrapDegrees(values.yaw) };
        if (commit) hooks.apply();
        else livePlace();
    }

    function nudge(axis, direction) {
        const step = Number(ui.step.value) || 0.1;
        const field = ui.fields[axis];
        const amount = axis === 'yaw' ? step * 50 : step;
        field.value = round(Number(field.value) + direction * amount, 3);
        fieldsChanged(true);
    }

    // --- clearance ------------------------------------------------------------------
    function raycastFor(stage) {
        if (state.raycastStage !== stage || !state.raycast) {
            state.raycast = createRoomRaycast(stage);
            state.raycastStage = stage;
        }
        return state.raycast;
    }

    function runClearance() {
        state.clearanceTimer = 0;
        const ctx = state.ctx;
        if (!ctx?.stage) {
            ui.clearanceStatus.textContent = '场景未载入，无法检测。';
            return null;
        }
        ctx.stage.root?.updateMatrixWorld?.(true);
        const raycast = raycastFor(ctx.stage);
        const scale = ctx.scale;
        const actors = currentActors();
        const byIdol = {};
        const lines = [];
        for (const actor of actors) {
            const result = probeActorClearance(raycast, actor.pose, { scale });
            byIdol[actor.idolId] = result;
            lines.push(...describeClearance(actor.idolId, result));
        }
        const overlaps = actorOverlaps(actors.map(actor => ({ id: actor.idolId, position: actor.pose })), { scale });
        for (const pair of overlaps) lines.push(`${pair.a} 与 ${pair.b} 太近：脚间距 ${(pair.gapMeters * 100).toFixed(0)}cm`);
        let cameraBlocked = null;
        const cameraPose = state.inspecting ? null : ctx.cameraPose;
        if (cameraPose && raycast) {
            for (const actor of actors) {
                const head = { x: actor.pose.x, y: actor.pose.y + HEAD_METERS * scale, z: actor.pose.z };
                const dx = cameraPose.x - head.x;
                const dy = cameraPose.y - head.y;
                const dz = cameraPose.z - head.z;
                const length = Math.hypot(dx, dy, dz);
                if (!(length > 1e-6)) continue;
                const hit = raycast(head, { x: dx / length, y: dy / length, z: dz / length }, length);
                // Hidden props are invisible (not hit); anything inside the near clip is not drawn.
                const clipped = hit && state.solved?.nearClip && length - hit.distance < state.solved.nearClip;
                if (hit && !clipped) {
                    cameraBlocked = { idolId: actor.idolId, name: hit.name, meters: hit.distance / scale };
                    lines.push(`镜头被 ${hit.name}${hit.transparent ? '（透明玻璃）' : ''} 挡住（${actor.idolId} 的脸前 ${(hit.distance / scale).toFixed(2)}m）`);
                    break;
                }
            }
        }
        const clear = actors.length > 0 && actors.every(actor => byIdol[actor.idolId]?.clear) && !overlaps.length && !cameraBlocked;
        state.clearance = { clear, byIdol, overlaps, cameraBlocked, lines };
        const header = clear ? '✓ 无穿模' : '✗ 有问题';
        ui.clearanceStatus.textContent = `${header} · 房间网格 ${raycast?.meshCount ?? 0} 个\n${lines.join('\n')}`;
        ui.clearanceStatus.dataset.clear = String(clear);
        document.body.dataset.stagingClearance = clear ? 'clear' : 'blocked';
        rebuildVolumes();
        invalidate();
        return state.clearance;
    }

    function scheduleClearance(delay = 0) {
        if (state.clearanceTimer) clearTimeout(state.clearanceTimer);
        state.clearanceTimer = setTimeout(runClearance, delay);
    }

    // --- camera occlusion -----------------------------------------------------------
    // Same solver as Beat v2 playback (stage-camera-solver.js): nearby framings,
    // props hidden near the lens, near clip, motion path check.
    function occlusionFor(stage, scale) {
        if (!stage?.root) return null;
        if (state.occlusion?.stage === stage && state.occlusion.root === stage.root) return state.occlusion;
        state.occlusion?.restore?.();
        state.occlusion = createRoomOcclusion(stage, { scale });
        return state.occlusion;
    }

    function headPoint(position, scale) {
        return { x: position.x, y: (position.y || 0) + HEAD_METERS * scale, z: position.z };
    }

    function solveFor({ stage, scale, pose, slots, camera, path = null }) {
        const occlusion = occlusionFor(stage, scale);
        if (!occlusion || !pose) return null;
        const heads = slots.map(slot => headPoint(slot.position, scale));
        // The room's calibrated camera frames the layout station, so it is only
        // an option while the formation stands there.
        const atStation = Math.hypot(state.anchor.x, state.anchor.z) < 0.05 && Math.abs(state.anchor.yaw) < 1;
        const alternatives = [];
        if (atStation) {
            try {
                const view = stage.cameraView?.(stage.layoutId, null);
                const roomPose = view ? cameraPoseFromView(view, heads.length === 1 ? heads[0] : null) : null;
                if (roomPose) alternatives.push({ label: '房间机位', pose: roomPose, cost: heads.length === 1 ? 0.9 : 2.5 });
            } catch {
                // No calibrated camera for this layout.
            }
        }
        // Poses without fov keep the lens the map layout presents, so dollies widen that.
        // (The host camera may still hold the previous shot's lens.)
        let defaultFov = 0;
        try { defaultFov = Number(stage.cameraView?.(stage.layoutId, null)?.fov) || 0; } catch { defaultFov = 0; }
        return solveCameraPose({
            pose,
            heads,
            raycastAll: occlusion.raycastAll,
            scale,
            path,
            mirrorLine: otsMirrorLine(slots, camera),
            alternatives,
            defaultFov,
        });
    }

    /**
     * Solve the preview's shot before it is applied. `slots` carry stage-unit
     * positions. Returns null when occlusion handling is off or while inspecting.
     */
    function solveShot({ stage, scale, pose, slots, camera, motionId = 'none', transitionId = 'none', fromPose = null }) {
        if (!ui.occlusionToggle?.checked || state.inspecting || !stage) {
            state.occlusion?.restore?.();
            state.solved = null;
            return null;
        }
        try {
            state.solvedRoomKey = roomKey(stage);
            state.solved = solveFor({
                stage,
                scale,
                pose,
                slots,
                camera,
                path: cameraMotionPath({ motionId, transitionId, fromPose, scale }),
            });
        } catch (error) {
            console.warn('[staging-map-editor] camera solver failed', error);
            state.solved = null;
        }
        return state.solved;
    }

    /** Room placement the solver raycast against (the preview presents the layout after solving). */
    function roomKey(stage) {
        return JSON.stringify([stage?.layoutId || '', stage?.transform || null]);
    }

    function applySolvedShot(ctx) {
        const solved = ctx.solved || null;
        if (solved && roomKey(ctx.stage) !== state.solvedRoomKey) {
            // First apply on a map: the room moved to its layout after the solve. Solve again.
            state.solvedRoomKey = roomKey(ctx.stage);
            setTimeout(() => hooks.apply(), 0);
        }
        if (!solved || state.inspecting || !ui.occlusionToggle?.checked) {
            state.occlusion?.restore?.();
        } else {
            occlusionFor(ctx.stage, ctx.scale)?.applyShot(solved, ctx.host?.camera ? [ctx.host.camera] : []);
        }
        if (!ui.occlusionStatus) return;
        if (state.inspecting) ui.occlusionStatus.textContent = '检查视角下显示完整房间。';
        else if (!ui.occlusionToggle?.checked) ui.occlusionStatus.textContent = '遮挡处理已关闭：使用阵型的理想机位。';
        else if (!solved) ui.occlusionStatus.textContent = '场景未载入。';
        else {
            const occlusion = state.occlusion;
            const hidden = occlusion?.hiddenItems?.length > (solved.hide?.length || 0)
                ? `（连同上面的物件共 ${occlusion.hiddenItems.length} 件）` : '';
            ui.occlusionStatus.textContent = `当前镜头：${describeSolve(solved, itemLabel, ctx.scale)}${hidden}\n`
                + `候选 ${solved.evaluated} 个 · 房间网格 ${occlusion?.meshCount ?? 0}（墙体 ${occlusion?.shellCount ?? 0}，道具 ${occlusion?.items?.size ?? 0} 件）`;
        }
        ui.occlusionStatus.dataset.clear = String(!solved || solved.reason === 'clear');
    }

    function placementKey() {
        return JSON.stringify([state.background, state.anchor, state.offsets, hooks.currentStaging().actorCount]);
    }

    function cameraKind(reason) {
        if (reason === 'clear') return 'ok';
        if (reason === 'blocked') return 'bad';
        return 'tweak';
    }

    /**
     * Every 3D formation and camera for the current actor count, solved at the
     * current station. Yields between cameras so the page stays responsive.
     */
    async function checkAllCameras() {
        const ctx = state.ctx;
        if (!ctx?.stage) return null;
        if (state.cameraCheckRunning) return state.cameraCheckRunning;
        const run = (async () => {
            const scale = ctx.scale;
            const staging = hooks.currentStaging();
            const key = placementKey();
            const formations = listFormations('3d').filter(formation => formation.slots.length === staging.actorCount);
            const total = formations.reduce((sum, formation) => sum + formation.cameras.length, 0);
            const rows = [];
            if (ui.cameraCheck) ui.cameraCheck.disabled = true;
            try {
                for (const formation of formations) {
                    rows.push(...await checkFormation(ctx, formation, staging, scale, done => {
                        if (ui.cameraTable) ui.cameraTable.innerHTML = `<p class="hint">检查中 ${rows.length + done}/${total}…</p>`;
                    }));
                }
            } finally {
                if (ui.cameraCheck) ui.cameraCheck.disabled = false;
            }
            state.cameraCheck = { key, checkedAt: new Date().toISOString(), rows };
            renderCameraTable(rows, key === placementKey() ? '' : '站位已改动，请重新检查');
            return state.cameraCheck;
        })();
        state.cameraCheckRunning = run;
        try {
            return await run;
        } finally {
            state.cameraCheckRunning = null;
        }
    }

    /** Solve every camera of one formation at the current anchor (its slot offsets only if it is the current formation). */
    async function checkFormation(ctx, formation, staging, scale, progress) {
        const rows = [];
        const offsets = formation.id === staging.formationId ? state.offsets : {};
        const metres = placeFormation(formation, state.anchor).slots.map(slot => {
            const offset = rotateSlotOffset(offsets[slot.id], state.anchor.yaw);
            return {
                ...slot,
                yaw: slot.yaw + offset.yaw,
                position: { x: slot.position.x + offset.x, y: slot.position.y + offset.y, z: slot.position.z + offset.z },
            };
        });
        const units = metres.map(slot => ({
            ...slot,
            position: { x: slot.position.x * scale, y: slot.position.y * scale, z: slot.position.z * scale },
        }));
        for (const camera of formation.cameras) {
            progress(rows.length);
            await new Promise(resolve => setTimeout(resolve, 0));
            const poseMeters = cameraPoseFromFormation({ ...formation, slots: metres }, camera, state.anchor);
            if (!poseMeters) continue;
            const result = solveFor({ stage: ctx.stage, scale, pose: scaleCameraPose(poseMeters, scale), slots: units, camera });
            if (!result) continue;
            rows.push({
                formationId: formation.id,
                cameraId: camera.id,
                reason: result.reason,
                candidate: result.candidate,
                hide: (result.hide || []).map(itemLabel),
                nearClipMeters: result.nearClip ? round(result.nearClip / scale, 2) : null,
                summary: describeSolve(result, itemLabel, scale),
            });
        }
        return rows;
    }

    function escapeHtml(text) {
        return String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
    }

    function renderCameraTable(rows, note = '') {
        if (!ui.cameraTable) return;
        if (!rows?.length) {
            ui.cameraTable.innerHTML = '';
            return;
        }
        const count = kind => rows.filter(row => cameraKind(row.reason) === kind).length;
        const current = hooks.currentStaging();
        const body = rows.map(row => {
            const active = row.formationId === current.formationId && row.cameraId === current.cameraId;
            return `<tr data-kind="${cameraKind(row.reason)}" data-formation="${escapeHtml(row.formationId)}" data-camera="${escapeHtml(row.cameraId)}"${active ? ' class="is-active"' : ''}>`
                + `<td>${escapeHtml(row.formationId)}</td><td>${escapeHtml(row.cameraId)}</td><td>${escapeHtml(row.summary)}</td></tr>`;
        }).join('');
        ui.cameraTable.innerHTML = `<p class="hint">直接可用 ${count('ok')} · 需处理 ${count('tweak')} · 不可用 ${count('bad')}${note ? ` · ${escapeHtml(note)}` : ''}（点一行预览）</p>`
            + `<table><thead><tr><th>阵型</th><th>机位</th><th>结果</th></tr></thead><tbody>${body}</tbody></table>`;
    }

    // --- presets --------------------------------------------------------------------
    function presetStatus(text, error = false) {
        ui.presetStatus.textContent = text;
        ui.presetStatus.classList.toggle('is-error', error);
    }

    function selectedPreset() {
        return state.presets.find(record => record.id === ui.presetList.value) || null;
    }

    function renderPresets(selectedId = '') {
        const list = [...state.presets].reverse();
        ui.presetList.innerHTML = list.length
            ? list.map(record => `<option value="${record.id}">${record.name} · ${record.sceneId.replace(/^env_3d_/, '')}</option>`).join('')
            : '<option value="">尚未保存站位预设</option>';
        if (selectedId) ui.presetList.value = selectedId;
        const has = Boolean(selectedPreset());
        ui.presetApply.disabled = !has;
        ui.presetDelete.disabled = !has;
        ui.presetCopy.disabled = !has;
        ui.presetExport.disabled = !state.presets.length;
    }

    function loadPresets() {
        try {
            state.presets = readMapPresets(localStorage);
        } catch (error) {
            state.presets = [];
            presetStatus(`无法读取本机预设：${error.message}`, true);
        }
        renderPresets();
    }

    async function savePreset() {
        const ctx = state.ctx;
        if (!ctx?.stage?.transform) return presetStatus('场景还没载入完成。', true);
        const clearance = runClearance();
        if (state.cameraCheck?.key !== placementKey()) presetStatus('正在检查全部机位…');
        const cameraCheck = state.cameraCheck?.key === placementKey() ? state.cameraCheck : await checkAllCameras();
        const staging = hooks.currentStaging();
        const name = ui.presetName.value.trim()
            || `${(ctx.stage.sidecar?.scene || state.background).replace(/^env_3d_/, '')} · ${state.presets.length + 1}`;
        try {
            const record = buildMapPreset({
                id: crypto.randomUUID(),
                name,
                createdAt: new Date().toISOString(),
                background: state.background,
                sceneId: ctx.stage.sidecar?.scene || state.background,
                layoutId: ctx.stage.layoutId || 'unknown',
                root: ctx.stage.transform,
                anchor: state.anchor,
                staging,
                slotOffsets: state.offsets,
                clearance: clearance ? {
                    clear: clearance.clear,
                    lines: clearance.lines,
                    cameras: cameraCheck ? { checkedAt: cameraCheck.checkedAt, rows: cameraCheck.rows } : null,
                } : null,
            });
            state.presets = saveMapPreset(localStorage, record);
            renderPresets(record.id);
            presetStatus(`已保存「${name}」${clearance?.clear ? '' : '（检测到问题，已一并记录）'}。`);
        } catch (error) {
            presetStatus(`保存失败：${error.message}`, true);
        }
    }

    async function applyPreset(record) {
        if (!record) return;
        try {
            presetStatus(`正在应用「${record.name}」…`);
            const needsReload = record.background !== state.background
                || record.staging.actorCount !== hooks.currentStaging().actorCount;
            state.offsets = structuredClone(record.slotOffsets || {});
            state.anchor = { ...record.anchor.stage };
            if (needsReload) {
                state.background = record.background;
                ui.map.value = record.background;
                await hooks.reload({ background: record.background, actorCount: record.staging.actorCount, keepPlacement: true });
            }
            const transform = state.ctx?.stage?.transform;
            const { anchor, converted } = presetAnchorForRoot(record, transform);
            state.anchor = anchor;
            hooks.applyStaging(record.staging);
            syncFields();
            const savedRows = record.clearance?.cameras?.rows;
            state.cameraCheck = null;
            renderCameraTable(savedRows || [], savedRows?.length ? '预设保存时的结果' : '');
            presetStatus(`已应用「${record.name}」${converted ? '（地图布局已变，按地图坐标换算）' : ''}。`);
        } catch (error) {
            presetStatus(`应用失败：${error.message}`, true);
        }
    }

    function download(name, data) {
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    // --- events ---------------------------------------------------------------------
    ui.map.addEventListener('change', async () => {
        state.background = ui.map.value;
        state.anchor = { ...ZERO };
        state.offsets = {};
        state.raycast = null;
        await hooks.reload({ background: state.background, actorCount: hooks.currentStaging().actorCount });
    });
    ui.target.addEventListener('change', () => { syncFields(); refreshGizmo(); });
    ui.mode.addEventListener('change', refreshGizmo);
    for (const input of Object.values(ui.fields)) {
        input.addEventListener('input', () => fieldsChanged(false));
        input.addEventListener('change', () => fieldsChanged(true));
    }
    document.querySelectorAll('[data-move-nudge]').forEach(button => {
        button.addEventListener('click', () => nudge(button.dataset.moveNudge, Number(button.dataset.direction) || 1));
    });
    ui.reset.addEventListener('click', () => {
        if (target() === 'group') state.anchor = { ...ZERO };
        else delete state.offsets[target()];
        syncFields();
        hooks.apply();
    });
    ui.inspect.addEventListener('click', () => setInspecting(!state.inspecting));
    ui.clearance.addEventListener('click', () => runClearance());
    ui.occlusionToggle?.addEventListener('change', () => hooks.apply());
    ui.cameraCheck?.addEventListener('click', async () => {
        const result = await checkAllCameras();
        if (!result) ui.cameraTable.innerHTML = '<p class="hint">场景未载入，无法检查。</p>';
    });
    ui.cameraTable?.addEventListener('click', event => {
        const row = event.target.closest?.('tr[data-formation]');
        if (!row) return;
        hooks.applyStaging({ formationId: row.dataset.formation, cameraId: row.dataset.camera });
    });
    ui.showVolumes.addEventListener('change', () => { rebuildVolumes(); invalidate(); });
    ui.presetSave.addEventListener('click', savePreset);
    ui.presetList.addEventListener('change', () => renderPresets(ui.presetList.value));
    ui.presetApply.addEventListener('click', () => applyPreset(selectedPreset()));
    ui.presetDelete.addEventListener('click', () => {
        const record = selectedPreset();
        if (!record) return;
        state.presets = deleteMapPreset(localStorage, record.id);
        renderPresets();
        presetStatus(`已删除「${record.name}」。`);
    });
    ui.presetCopy.addEventListener('click', async () => {
        const record = selectedPreset();
        if (!record) return;
        try {
            await navigator.clipboard.writeText(JSON.stringify(record, null, 2));
            presetStatus('所选预设 JSON 已复制。');
        } catch {
            presetStatus('浏览器不允许写剪贴板，请改用导出。', true);
        }
    });
    ui.presetExport.addEventListener('click', () => {
        download(`staging-map-presets-${new Date().toISOString().slice(0, 10)}.json`, { format: 'gakumas-staging-map-presets', presets: state.presets });
        presetStatus(`已导出 ${state.presets.length} 个预设。`);
    });
    ui.presetImport.addEventListener('change', async () => {
        const file = ui.presetImport.files?.[0];
        ui.presetImport.value = '';
        if (!file) return;
        try {
            const imported = parseMapPresetImport(await file.text());
            if (!imported.length) throw new Error('文件里没有有效的站位预设');
            for (const record of imported) state.presets = saveMapPreset(localStorage, record);
            renderPresets(imported.at(-1).id);
            presetStatus(`已导入 ${imported.length} 个预设。`);
        } catch (error) {
            presetStatus(`导入失败：${error.message}`, true);
        }
    });

    loadPresets();
    syncFields();

    return {
        get background() { return state.background; },
        get inspecting() { return state.inspecting; },
        get dragging() { return state.dragging; },
        get state() { return state; },
        anchor: () => ({ ...state.anchor }),
        offsets: () => state.offsets,
        resetPlacement() {
            state.anchor = { ...ZERO };
            state.offsets = {};
            syncFields();
        },
        /** Called by the preview after every full apply. */
        afterApply(ctx) {
            if (ctx.stage !== state.ctx?.stage) state.raycast = null;
            state.ctx = ctx;
            installOverlay();
            fillTargets();
            syncFields();
            refreshGizmo();
            if (state.inspecting) applyInspectionCamera();
            applySolvedShot(ctx);
            if (state.cameraCheck) {
                const fresh = state.cameraCheck.key === placementKey();
                renderCameraTable(state.cameraCheck.rows, fresh ? '' : '站位已改动，请重新检查');
            }
            scheduleClearance(60);
        },
        solveShot,
        checkAllCameras,
        runClearance,
        applyInspectionCamera,
    };
}
