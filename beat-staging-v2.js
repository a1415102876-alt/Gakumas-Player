// Reversible 3D Staging v2 controller for BeatPlayerApp.
// Connects stage-formation, stage-director, stage-look-at, stage-camera-motion,
// and BokehDepthOfField onto the main 3D Beat stage.
//
// Toggle off at any time with ?staging=legacy, localStorage['gakumas.staging']='legacy',
// or beatPlayer.setStagingMode('legacy') to immediately restore legacy 3D behavior.

import * as THREE from './vendor/three/build/three.module.js';
import {
    anchorFromStage,
    applyFormationPoses,
    beatDofFromFormationCamera,
    beatShotFromFormationCamera,
    cameraPoseFromFormation,
    installLookFrameHook,
    measureSlotEyeHeights,
    placeFormation,
    scaleCameraPose,
    selectStaging,
    solveActorLook,
    stageWorldScale,
    undoLayeredLookBones,
} from './staging-hookup.js?v=20261220-beat-shots-v1';
import { cameraFeaturingSpeaker, cameraForSpeaker } from './stage-director.js';
import { getFormation } from './stage-formation.js';
import { applyCameraPose } from './scene-free-look.js?v=20261103-camera-lens-v1';
import { BokehDepthOfField, dofCurve } from './gakumas-bokeh-dof.js?v=20261206-vldof-jitter';
import { evaluateCameraMotion } from './stage-camera-motion.js?v=20261208-camera-motion-v1';
import { cameraPoseFromView, resolveUnblockedCameraPose } from './stage-camera-occlusion.js?v=20261207-room-occlusion-v1';
import { otsMirrorLine, solveCameraPose } from './stage-camera-solver.js?v=20261208-occlusion-v1';
import { cameraMotionPath, createRoomOcclusion } from './stage-occlusion-runtime.js?v=20261208-occlusion-v1';
import { beatActorId } from './beat-player-core.js?v=20261110-hkne-3d-v1';
import { resolveLocationAnchor } from './stage-location-presets.js?v=20261208-location-spots-v1';

const FG_BLUR_VERTEX = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FG_BLUR_FRAGMENT = `
uniform sampler2D gkSource;
uniform vec2 gkDirection;
uniform float gkSigma;
varying vec2 vUv;
void main() {
    vec4 sum = vec4(0.0);
    float wSum = 0.0;
    float s = max(gkSigma, 0.0001) / 3.2;
    for (int i = -8; i <= 8; i++) {
        float fi = float(i);
        float t = fi / 3.2;
        float w = exp(-0.5 * t * t);
        vec4 c = texture2D(gkSource, clamp(vUv + gkDirection * (fi * s), vec2(0.0), vec2(1.0)));
        float ca = clamp(c.a, 0.0, 1.0);
        vec3 straight = ca > 1e-4 ? max(c.rgb / ca, vec3(0.0)) : vec3(0.0);
        // Softly cap extreme HDR rim highlights before blurring to avoid bright halo rings.
        float peak = max(straight.r, max(straight.g, straight.b));
        if (peak > 2.2) straight *= (2.2 / peak);
        vec3 srgb = pow(straight, vec3(1.0 / 2.2));
        sum += vec4(srgb * ca, ca) * w;
        wSum += w;
    }
    vec4 avg = sum / max(wSum, 1e-5);
    float a = clamp(avg.a, 0.0, 1.0);
    vec3 straightOut = a > 1e-4 ? pow(max(avg.rgb / a, vec3(0.0)), vec3(2.2)) : vec3(0.0);
    gl_FragColor = vec4(straightOut * a, a);
}
`;

class ForegroundDefocusPass {
    constructor() {
        this.settings = { sigmaFraction: 0.0045 };
        const opts = {
            type: THREE.HalfFloatType,
            depthBuffer: false,
            stencilBuffer: false,
            magFilter: THREE.LinearFilter,
            minFilter: THREE.LinearFilter,
            generateMipmaps: false,
        };
        this.temp = new THREE.WebGLRenderTarget(1, 1, opts);
        this.output = new THREE.WebGLRenderTarget(1, 1, opts);
        this.mat = new THREE.ShaderMaterial({
            vertexShader: FG_BLUR_VERTEX,
            fragmentShader: FG_BLUR_FRAGMENT,
            uniforms: {
                gkSource: { value: null },
                gkDirection: { value: new THREE.Vector2(1, 0) },
                gkSigma: { value: 0.0045 },
            },
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
        });
    }

    render(post, source) {
        const sigma = Number(this.settings?.sigmaFraction) || 0;
        if (!(sigma > 1e-5)) return source;
        const w = post.color.width;
        const h = post.color.height;
        if (this.temp.width !== w || this.temp.height !== h) {
            this.temp.setSize(w, h);
            this.output.setSize(w, h);
        }
        const aspect = w / Math.max(1, h);
        this.mat.uniforms.gkSource.value = source;
        this.mat.uniforms.gkDirection.value.set(1 / aspect, 0);
        this.mat.uniforms.gkSigma.value = sigma;
        post.blit(this.mat, this.temp);
        this.mat.uniforms.gkSource.value = this.temp.texture;
        this.mat.uniforms.gkDirection.value.set(0, 1);
        post.blit(this.mat, this.output);
        return this.output.texture;
    }

    dispose() {
        this.temp.dispose();
        this.output.dispose();
        this.mat.dispose();
    }
}

export function isStagingV2Enabled() {
    try {
        const param = new URLSearchParams(globalThis.location?.search || '').get('staging');
        if (param === 'legacy' || param === '0' || param === 'off') return false;
        if (param === 'v2' || param === '1' || param === 'on') return true;
        const stored = globalThis.localStorage?.getItem('gakumas.staging');
        if (stored === 'legacy' || stored === '0' || stored === 'off') return false;
    } catch {
        // Ignore storage/URL access errors in restricted environments.
    }
    return true;
}

function sortSlotsLeftToRight(slots = []) {
    return [...slots].sort((a, b) => {
        const dx = (Number(a?.position?.x) || 0) - (Number(b?.position?.x) || 0);
        if (Math.abs(dx) > 1e-4) return dx;
        return (Number(b?.position?.z) || 0) - (Number(a?.position?.z) || 0);
    });
}

function applyFormationCamera(camera, pose) {
    if (!camera || !pose) return;
    if (Number(pose.fov) > 0) camera.fov = Number(pose.fov);
    applyCameraPose(camera, pose);
    if (pose.target) camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    camera.updateProjectionMatrix?.();
    camera.updateMatrixWorld?.(true);
}

function measureHeadViewDepth(player) {
    if (!player?.model || !player?.camera) return null;
    player.model.updateMatrixWorld?.(true);
    player.camera.updateMatrixWorld?.(true);
    const head = player.gakumasHeadBone || player.model.getObjectByName?.('Head');
    if (!head) return null;
    const pos = head.getWorldPosition(new THREE.Vector3());
    pos.applyMatrix4(player.camera.matrixWorldInverse);
    const depth = -pos.z;
    return depth > 0 ? depth : null;
}

function resolveFocusDepthUnits(director, host, assignment, cameraMeta, dof, pose) {
    const bySlot = new Map();
    for (const item of assignment || []) {
        const entry = director.entries.get(item.idolId);
        const depth = measureHeadViewDepth(entry?.player);
        if (depth != null) bySlot.set(item.slot.id, depth);
    }
    if (cameraMeta?.subjectSlot && bySlot.has(cameraMeta.subjectSlot)) {
        return bySlot.get(cameraMeta.subjectSlot);
    }
    if (cameraMeta?.foregroundSlot && bySlot.size >= 2) {
        const others = [...bySlot.entries()].filter(([id]) => id !== cameraMeta.foregroundSlot).map(([, d]) => d);
        if (others.length) return others.reduce((a, b) => a + b, 0) / others.length;
    }
    if (dof?.focusTarget === 'background' && bySlot.size) {
        return Math.max(...bySlot.values());
    }
    return measureHeadViewDepth(host) || Number(dof?.focus) || Number(pose?.focusDistance);
}

// Room geometry that can hide an actor from the lens: visible, opaque static meshes.
function isRoomOccluder(object) {
    if (!object?.isMesh || object.isSkinnedMesh) return false;
    for (let node = object; node; node = node.parent) {
        if (node.visible === false) return false;
    }
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    return materials.some(material => material
        && material.visible !== false
        && material.colorWrite !== false
        && !material.transparent
        && !(Number(material.opacity) < 0.5));
}

/** Nearest occluding hit inside the stage room, as `(origin, direction, far) => distance | null`. */
function stageRaycast(stage) {
    const root = stage?.root;
    if (!root) return null;
    root.updateMatrixWorld?.(true);
    const raycaster = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();
    return (from, dir, far) => {
        origin.set(from.x, from.y, from.z);
        direction.set(dir.x, dir.y, dir.z);
        raycaster.set(origin, direction);
        raycaster.near = 0;
        raycaster.far = far;
        for (const hit of raycaster.intersectObject(root, true)) {
            if (isRoomOccluder(hit.object)) return hit.distance;
        }
        return null;
    };
}

/** World units per metre for the idol models (12.5 for the shipped GLB idols). */
function actorWorldScale(player) {
    const scale = Number(player?.model?.scale?.y);
    return scale > 0 && Math.abs(scale - 1) > 1e-6 ? scale : stageWorldScale(null);
}

function restoreVnCamera(player) {
    const saved = player?.vnCameraState;
    const camera = player?.camera;
    if (!saved || !camera) return;
    camera.position.fromArray(saved.position);
    camera.up.set(0, 1, 0);
    camera.lookAt(new THREE.Vector3().fromArray(saved.target));
    camera.fov = saved.fov;
    camera.near = saved.near;
    camera.far = saved.far;
    player.applyStoredFocal?.();
    camera.updateProjectionMatrix();
}

// A Beat size is independent of the formation's default and the previous cut.
// Keep a dialogue angle when available, but anchor a missing portrait preset
// to the speaker's actual slot rather than changing the formation.
function cameraForBeatShot(formation, shot, subjectSlot) {
    if (shot === 'wide') {
        const wide = formation.cameras.find(c => c.size === 'wide' && !c.subjectSlot);
        // A straight-on view would put the front actor directly over the back one.
        const orbitYawDegrees = formation.id === 'duo_front_back' ? 30 : 0;
        return wide || { id: 'wide', family: 'wide', size: 'wide', orbitYawDegrees };
    }
    const portraits = formation.cameras.filter(c => c.subjectSlot === subjectSlot);
    const matching = portraits.find(c => c.size === shot && c.speakerShot)
        || portraits.find(c => c.size === shot);
    // Some formations have only close-ups (row, V, side by side), others
    // only over-the-shoulder mediums. Keep the latter angle for a tighter cut.
    const template = matching || (shot === 'close' && portraits.find(c => c.speakerShot))
        || getFormation('single').cameras.find(c => c.size === shot);
    return {
        ...template,
        id: matching ? matching.id : `${shot}_on_${subjectSlot}`,
        size: shot,
        subjectSlot,
        automatic: true,
        // Vertical span in metres at the subject. Keep calibrated native close-ups.
        frameHeight: shot === 'medium' ? 1.12 : (matching ? undefined : 0.63),
    };
}

export class BeatStagingV2 {
    constructor() {
        this.enabled = isStagingV2Enabled();
        this.active = false;
        this.slotOrder = [];
        this.lastActorCount = 0;
        this.lastFormationId = '';
        this.lastCameraId = '';
        this.previousSpeakerId = '';
        this.lookByIdol = {};
        this.bokehDof = null;
        this.fgDefocus = null;
        this.motion = null;
    }

    resetSceneState() {
        this.slotOrder = [];
        this.lastActorCount = 0;
        this.lastFormationId = '';
        this.lastCameraId = '';
        this.previousSpeakerId = '';
    }

    stopMotion() {
        if (this.motion?.rafId) {
            cancelAnimationFrame(this.motion.rafId);
            this.motion.rafId = 0;
        }
    }

    release(director) {
        this.stopMotion();
        this.motion = null;
        this.roomOcclusion?.restore?.();
        this.roomOcclusion = null;
        if (!this.active) return;
        this.active = false;
        const was2d = this.medium === '2d';
        this.medium = '';
        this.lookByIdol = {};
        this.resetSceneState();
        this.applyMergedActors(director, null);
        if (!director?.entries) return;
        for (const entry of director.entries.values()) {
            const player = entry?.player;
            if (!player) continue;
            undoLayeredLookBones(player);
            player.attention?.hold?.(false);
            if (player.postPass) {
                player.postPass.bokehDof = null;
                if (!player.stageScene) player.postPass.apply(null);
                player.postPass.resetHistory = true;
            }
            // 2D plates have no scene camera to re-apply, so hand the legacy
            // path back the actor's own portrait framing.
            if (was2d && !player.stageScene) restoreVnCamera(player);
        }
    }

    canHandle(beat, { fixedPresentation }) {
        // Both 3D scenes and 2D plates: on a 2D plate the idols are still 3D
        // models, so they stand in the same formation under one shared camera.
        if (!this.enabled || fixedPresentation) return false;
        if (!beat || beat.hideActors || beat.cameraPose || beat.cameraMove || beat.actorPose || beat.actorMove) {
            return false;
        }
        return true;
    }

    syncActorOrder(presentIds, speakerId = '') {
        const presentSet = new Set(presentIds);
        this.slotOrder = this.slotOrder.filter(id => presentSet.has(id));
        for (const id of presentIds) {
            if (!this.slotOrder.includes(id)) this.slotOrder.push(id);
        }
        if (this.slotOrder.length > 3 && speakerId && presentSet.has(speakerId)) {
            const idx = this.slotOrder.indexOf(speakerId);
            if (idx >= 3) {
                let replaceIdx = 2;
                if (this.slotOrder[replaceIdx] === this.previousSpeakerId) replaceIdx = 1;
                const displaced = this.slotOrder[replaceIdx];
                this.slotOrder[replaceIdx] = speakerId;
                this.slotOrder[idx] = displaced;
            }
        }
        return this.slotOrder.slice(0, 3);
    }

    apply(beat, {
        director, scenePool, background, effectiveShot, speakerId, focusId = speakerId,
        interaction = false, stageElement, fixedCameraOptions = null, scene3d = true, onCameraPose = null,
    }) {
        const medium = scene3d ? '3d' : '2d';
        const presentEntries = [...director.entries.entries()]
            .filter(([, entry]) => entry?.present && entry.player?.ready && entry.player?.model);
        if (!presentEntries.length) {
            this.release(director);
            return null;
        }

        const idols = this.syncActorOrder(presentEntries.map(([id]) => id), speakerId);
        const count = idols.length;
        const speakerIndex = speakerId ? idols.indexOf(speakerId) : -1;

        const lookActorId = beat.look && beat.look !== 'camera' && beat.look !== 'none' && beat.look !== 'auto'
            ? beatActorId(beat.look)
            : '';

        // Infer relationship only when establishing a new formation for this
        // actor count. Once a formation is locked for the scene, keep it stable
        // unless the beat explicitly specifies `formation` or `relationship`.
        const hasLockedFormation = Boolean(this.lastFormationId && this.lastActorCount === count);
        let relationship = beat.relationship || '';
        if (!relationship && !beat.formation && !hasLockedFormation) {
            if (count === 1) {
                relationship = 'address_camera';
            } else if (count === 2) {
                relationship = (lookActorId && idols.includes(lookActorId)) ? 'talking' : 'address_camera';
            } else {
                relationship = beat.look === 'camera' ? 'address_camera' : 'talking';
            }
        }

        // Resolve the formation first. The director's raw slot indices need not
        // match the left-to-right order in which the player assigns actors.
        const staging = selectStaging({
            medium,
            actorCount: count,
            relationship: relationship || undefined,
            formation: beat.formation || (this.lastFormationId || undefined),
        });
        if (!staging.ok) {
            this.release(director);
            return null;
        }

        // Normalize formation slot order left-to-right (local X ascending) so
        // idols[0], idols[1], idols[2] always keep consistent left / center / right
        // physical positions even if the formation changes mid-scene (e.g. trio_circle <-> trio_row).
        const orderedFormationSlots = sortSlotsLeftToRight(staging.formation.slots);
        const speakerSlot = orderedFormationSlots[speakerIndex]?.id;
        // Off-screen lines inherit focus from script order, not the last visited beat.
        const focusSlot = speakerSlot || orderedFormationSlots[idols.indexOf(focusId)]?.id
            || (count === 1 ? orderedFormationSlots[0].id : null);
        const explicit = beat.stagingCamera
            ? staging.formation.cameras.find(c => c.id === beat.stagingCamera) || null
            : null;
        const held = effectiveShot === 'keep' && this.lastFormationId === staging.formationId
            ? this.motion?.cameraMeta : null;
        if (explicit) {
            // A named reaction shot may deliberately show the listener.
            staging.camera = count >= 2 && effectiveShot !== 'reaction'
                ? cameraFeaturingSpeaker(staging.formation, explicit, speakerSlot)
                : explicit;
        } else if (held) {
            // Scripts with no shot also parse as keep. A speaker change must
            // carry the framing to the next actor, including generated presets.
            staging.camera = held.automatic && speakerSlot && held.subjectSlot !== speakerSlot
                ? cameraForBeatShot(staging.formation, held.size, speakerSlot)
                : cameraFeaturingSpeaker(staging.formation, held, speakerSlot);
        } else if (effectiveShot === 'wide' || (focusSlot && ['medium', 'close', 'reaction'].includes(effectiveShot))) {
            const size = effectiveShot === 'reaction' ? 'close' : effectiveShot;
            staging.camera = cameraForBeatShot(staging.formation, size, focusSlot);
        } else if (count === 1) {
            staging.camera = cameraForBeatShot(staging.formation, 'medium', focusSlot);
        } else if (speakerSlot && staging.camera.size === 'wide') {
            staging.camera = cameraForSpeaker(staging.formation, speakerSlot, staging.camera.id);
        } else {
            staging.camera = cameraFeaturingSpeaker(staging.formation, staging.camera, speakerSlot);
        }
        staging.cameraId = staging.camera.id;
        const cameraChanged = this.lastCameraId !== staging.cameraId || this.lastFormationId !== staging.formationId
            || this.motion?.cameraMeta?.frameHeight !== staging.camera.frameHeight;

        // A V formation can put both other faces behind the speaker even in
        // a tight portrait. Keep their slots for gaze and the next wide shot.
        const soloSlot = !interaction && staging.camera.automatic && ['medium', 'closeup'].includes(staging.camera.family)
            ? staging.camera.subjectSlot : null;
        const hostIndex = soloSlot ? orderedFormationSlots.findIndex(s => s.id === soloSlot) : 0;
        const initialHost = director.entries.get(idols[hostIndex])?.player;
        const shot = beatShotFromFormationCamera(staging.camera);
        const presentOptions = { ...(fixedCameraOptions || {}), dof: undefined };
        let presented = true;
        let stage = null;
        if (scene3d) {
            // Present the 3D scene so the stage and sidecar exist before measuring the shot.
            // Preserve any calibrated room layout from fixedCameraOptions (e.g. sandbox Home classroom).
            presented = scenePool.present(background || '', initialHost, shot, 'center', presentOptions);
            stage = scenePool.currentStage || initialHost?.stageScene || null;
            if (!stage) {
                this.release(director);
                return null;
            }
        } else {
            // 2D plate: no room. Drop any 3D scene still attached (this restores
            // each actor's portrait camera) and stand the formation at the origin,
            // in the idols' own world units.
            scenePool.present(background || '', null, shot, 'center', {});
            for (const entry of director.entries.values()) {
                if (entry?.player?.stageScene) entry.player.setStageScene(null);
            }
        }
        for (const entry of director.entries.values()) entry?.view?.clearOffset?.();

        // gakumas-scene.js already transforms stage.root so the active layout's actor station
        // sits at world origin (0, 0, 0) facing +Z. Do NOT re-add raw sidecar actor.position,
        // which would double-transform the actor and camera outside the room.
        // A map preset from staging-preview moves the formation to its spot
        // (stage-location-presets.js): the only one, or the Beat's `spot` choice.
        const spot = scene3d && stage
            ? resolveLocationAnchor(background || stage.sidecar?.scene || '', beat.spot || '', stage.transform)
            : null;
        const anchor = spot?.anchor || { x: 0, y: 0, z: 0, yaw: 0 };
        const scale = stage ? stageWorldScale(stage) : actorWorldScale(initialHost);
        const rawPlacedMeters = placeFormation(staging.formation, anchor);
        const placedById = new Map(rawPlacedMeters.slots.map(s => [s.id, s]));
        const placedMeters = {
            ...rawPlacedMeters,
            slots: orderedFormationSlots.map(s => placedById.get(s.id)).filter(Boolean),
        };
        const placed = {
            ...placedMeters,
            slots: placedMeters.slots.map(slot => ({
                ...slot,
                position: {
                    x: (Number(slot.position.x) || 0) * scale,
                    y: (Number(slot.position.y) || 0) * scale,
                    z: (Number(slot.position.z) || 0) * scale,
                },
            })),
        };
        const headHeightBySlot = measureSlotEyeHeights(director, idols, placedMeters.slots, scale);
        const cameraPoseMeters = cameraPoseFromFormation(placedMeters, staging.camera, anchor, { headHeightBySlot });
        // A 2D plate has no room layout to restore the lens after a close-up.
        if (!scene3d && !cameraPoseMeters.fov) cameraPoseMeters.fov = initialHost?.vnCameraState?.fov || 36;
        const cameraGuard = this.guardCameraPose(stage, {
            pose: scaleCameraPose(cameraPoseMeters, scale),
            heads: placed.slots.filter(slot => !soloSlot || slot.id === soloSlot).map(slot => ({
                x: slot.position.x,
                y: (slot.position.y || 0) + (headHeightBySlot[slot.id] || 1.42) * scale,
                z: slot.position.z,
            })),
            single: count === 1,
            // The layout's calibrated camera frames the station, not a preset spot.
            roomCamera: !spot,
            scale,
            modelFrame: initialHost?.sceneModelFrame || null,
            // Formation poses without fov keep the presented layout's lens.
            defaultFov: Number(initialHost?.camera?.fov) || 0,
            mirrorLine: otsMirrorLine(placed.slots.slice(0, idols.length), staging.camera),
            motionPath: {
                motionId: beat.cameraMotion || 'none',
                // Same cut rule as below: a transition only plays when the camera changes.
                transitionId: cameraChanged ? (beat.cameraTransition || 'none') : 'none',
                fromPose: this.motion?.activePose || this.motion?.basePose || null,
                scale,
            },
        });
        const cameraPose = cameraGuard.pose;
        const dof = beatDofFromFormationCamera(staging.camera, cameraPose?.focusDistance, cameraPose?.fov);

        // Compute per-actor 5-layer look-at targets.
        const isSingleOblique = count === 1 && staging.camera?.family === 'oblique';
        const lookByIdol = {};
        for (let i = 0; i < placed.slots.length && i < idols.length; i += 1) {
            const idolId = idols[i];
            const slot = placed.slots[i];
            const headOrigin = { x: slot.position.x, y: (slot.position.y || 0) + 1.42 * scale, z: slot.position.z };
            let targetPos = null;
            if (idolId === speakerId) {
                if (beat.look === 'camera' || beat.look === 'auto' || !beat.look) {
                    if (isSingleOblique) {
                        // On a cinematic side/oblique camera, keep the idol looking naturally
                        // forward toward the producer instead of snapping her neck to chase the lens.
                        const forwardDist = 2.4 * scale;
                        targetPos = {
                            x: headOrigin.x + Math.sin(slot.yaw) * forwardDist,
                            y: headOrigin.y,
                            z: headOrigin.z + Math.cos(slot.yaw) * forwardDist,
                        };
                    } else if (beat.look === 'camera' || count === 1) {
                        targetPos = { x: cameraPose.x, y: cameraPose.y, z: cameraPose.z };
                    }
                } else if (lookActorId && idols.includes(lookActorId) && lookActorId !== idolId) {
                    const otherSlot = placed.slots[idols.indexOf(lookActorId)];
                    if (otherSlot) targetPos = { x: otherSlot.position.x, y: (otherSlot.position.y || 0) + 1.42 * scale, z: otherSlot.position.z };
                }
            } else if (speakerIndex >= 0) {
                const spSlot = placed.slots[speakerIndex];
                if (spSlot) targetPos = { x: spSlot.position.x, y: (spSlot.position.y || 0) + 1.42 * scale, z: spSlot.position.z };
            } else if (beat.look === 'camera') {
                targetPos = { x: cameraPose.x, y: cameraPose.y, z: cameraPose.z };
            }
            if (!targetPos) {
                const otherSlot = placed.slots.find((_, idx) => idx !== i);
                targetPos = otherSlot
                    ? { x: otherSlot.position.x, y: (otherSlot.position.y || 0) + 1.42 * scale, z: otherSlot.position.z }
                    : { x: cameraPose.x, y: cameraPose.y, z: cameraPose.z };
            }
            const atCamera = targetPos.x === cameraPose.x && targetPos.y === cameraPose.y && targetPos.z === cameraPose.z;
            lookByIdol[idolId] = solveActorLook({
                origin: headOrigin,
                facingYaw: slot.yaw,
                target: targetPos,
                atActor: !atCamera,
            });
            const entry = director.entries.get(idolId);
            if (entry?.player) {
                installLookFrameHook(entry.player, () => this.lookByIdol[idolId]);
            }
        }
        this.lookByIdol = lookByIdol;

        const assignment = applyFormationPoses(director, placed, idols, lookByIdol, cameraPose, soloSlot);
        // The farthest visible actor hosts the room behind the others.
        const hostItem = assignment.find(item => soloSlot ? item.slot.id === soloSlot : item.order === 1);
        const host = hostItem ? director.entries.get(hostItem.idolId)?.player : initialHost;
        if (scene3d && host && host !== initialHost) {
            scenePool.present(background || '', host, shot, 'center', presentOptions);
        }
        // Sync the 3D room's post-processing profile (VLDiffusion soft glow, bloom, HDR grade)
        // onto every non-host actor so all idols in the scene share identical glow & tone.
        for (const entry of director.entries.values()) {
            const player = entry?.player;
            if (!player || player === host || !player.postPass) continue;
            if (scene3d && stage?.post && entry.present) {
                if (player.postPass.settings !== stage.post) player.postPass.apply(stage.post);
            } else if (!player.stageScene && player.postPass.settings) {
                player.postPass.apply(null);
            }
        }

        // In a 3D room every idol is drawn inside the host's scene pass.
        this.applyMergedActors(director, scene3d ? host : null);

        // Hide the props the camera solver picked for this shot and push the near plane.
        this.applyCameraOcclusion(scene3d ? stage : null, cameraGuard, host, scale);

        const prevPose = this.motion?.activePose || this.motion?.basePose || null;
        const isCameraSwitch = Boolean(prevPose && cameraChanged);
        this.syncCameras(director, host, cameraPose, dof, scale, assignment, staging.camera, { hostBokeh: scene3d });

        // A move that would cross the room shell is dropped for a static camera.
        const motionId = cameraGuard.motionDropped ? 'none' : (beat.cameraMotion || 'none');
        const transitionId = isCameraSwitch && !cameraGuard.motionDropped ? (beat.cameraTransition || 'none') : 'none';
        onCameraPose?.(cameraPose, cameraPose, {
            shot,
            motionId,
            transitionId,
            orbitYawDegrees: staging.camera?.orbitYawDegrees || 0,
        });
        this.startMotion(director, {
            host,
            basePose: cameraPose,
            fromPose: prevPose,
            dof,
            scale,
            assignment,
            cameraMeta: staging.camera,
            shot,
            motionId,
            transitionId,
            onCameraPose,
        });

        this.active = true;
        this.medium = medium;
        this.lastActorCount = count;
        this.lastFormationId = staging.formationId;
        this.lastCameraId = staging.cameraId;
        if (speakerId) this.previousSpeakerId = speakerId;

        if (stageElement?.dataset) {
            stageElement.dataset.shot = shot;
            stageElement.dataset.stagingMode = 'v2';
            stageElement.dataset.stagingFormation = staging.formationId;
            stageElement.dataset.stagingMedium = medium;
            stageElement.dataset.cameraPreset = staging.cameraId;
            stageElement.dataset.stagingCameraGuard = cameraGuard.reason;
            stageElement.dataset.stagingCameraCandidate = cameraGuard.candidate || '';
            stageElement.dataset.stagingHiddenProps = String(cameraGuard.hide?.length || 0);
            stageElement.dataset.stagingNearClip = cameraGuard.nearClip ? (cameraGuard.nearClip / scale).toFixed(2) : '';
            stageElement.dataset.stagingSpot = spot?.name || '';
        }
        return presented;
    }

    /**
     * Keep the formation camera clear of the room (stage-camera-solver.js): try
     * nearby framings, hide props near the lens or push the near plane, and
     * check the shot's camera move. Falls back to the room's calibrated camera
     * when nothing works. Results are cached per stage layout, pose, heads and move.
     */
    guardCameraPose(stage, { pose, heads, single, roomCamera = true, scale, modelFrame, defaultFov = 0, mirrorLine = null, motionPath = null }) {
        const none = { hide: [], nearClip: null, motionDropped: false, candidate: 'ideal' };
        if (!pose || !stage?.root) return { ...none, pose, reason: 'unchecked' };
        const round = value => Math.round(Number(value) * 100) / 100;
        const point = value => (value ? [round(value.x), round(value.y), round(value.z)] : []);
        const key = [
            stage.url || stage.sidecar?.scene || '',
            stage.layoutId || '',
            single ? 1 : 0,
            roomCamera ? 1 : 0,
            round(defaultFov), round(pose.fov), ...point(pose.target),
            round(pose.x), round(pose.y), round(pose.z),
            ...heads.flatMap(head => [round(head.x), round(head.y), round(head.z)]),
            ...point(mirrorLine?.from), ...point(mirrorLine?.to),
            motionPath?.motionId || 'none',
            motionPath?.transitionId || 'none',
            ...(motionPath?.transitionId === 'glide_cut' ? point(motionPath.fromPose) : []),
        ].join('|');
        if (this.cameraGuardCache?.stage === stage && this.cameraGuardCache.key === key) {
            return this.cameraGuardCache.result;
        }
        let roomView = null;
        try {
            roomView = stage.cameraView?.(stage.layoutId, modelFrame) || null;
        } catch {
            roomView = null;
        }
        const occlusion = this.roomOcclusionFor(stage, scale);
        let result;
        if (occlusion) {
            const roomPose = roomView && roomCamera ? cameraPoseFromView(roomView, single ? heads[0] : null) : null;
            result = solveCameraPose({
                pose,
                heads,
                raycastAll: occlusion.raycastAll,
                scale,
                path: motionPath ? cameraMotionPath(motionPath) : null,
                mirrorLine,
                alternatives: roomPose ? [{ label: '房间机位', pose: roomPose, cost: single ? 0.9 : 2.5 }] : [],
                // The layout camera's lens is what a fov-less pose keeps after present().
                defaultFov: Number(roomView?.fov) || defaultFov,
            });
            // Nothing workable: the calibrated room camera is still the safest frame.
            if (result.reason === 'blocked' && roomPose) result = { ...result, pose: roomPose, reason: 'room' };
        } else {
            result = {
                ...none,
                ...resolveUnblockedCameraPose({
                    pose,
                    heads,
                    raycast: stageRaycast(stage),
                    roomView: roomCamera ? roomView : null,
                    single,
                    margin: 0.25 * (Number(scale) || 12.5),
                }),
            };
        }
        this.cameraGuardCache = { stage, key, result };
        return result;
    }

    /** Room index for the solver, rebuilt when the stage or its root changes. */
    roomOcclusionFor(stage, scale) {
        if (!stage?.root) return null;
        const cached = this.roomOcclusion;
        if (cached?.stage === stage && cached.root === stage.root) return cached;
        cached?.restore?.();
        try {
            this.roomOcclusion = createRoomOcclusion(stage, { scale });
        } catch (error) {
            console.warn('[staging-v2] room occlusion index failed', error);
            this.roomOcclusion = null;
        }
        return this.roomOcclusion;
    }

    // Guests share the host's room, camera, depth and post chain (one layer)
    // instead of being composited as separate premultiplied layers.
    applyMergedActors(director, host) {
        if (!director?.entries) return;
        for (const entry of director.entries.values()) {
            const player = entry?.player;
            if (typeof player?.setMergedHost !== 'function') continue;
            const merge = this.mergeActors !== false && host && player !== host && entry.present
                && player.sharedStage && player.sharedStage === host.sharedStage;
            player.setMergedHost(merge ? host : null);
        }
    }

    applyCameraOcclusion(stage, guard, host, scale) {
        const occlusion = stage ? this.roomOcclusionFor(stage, scale) : null;
        if (!occlusion) {
            this.roomOcclusion?.restore?.();
            return;
        }
        occlusion.applyShot({ hide: guard?.hide || [], nearClip: guard?.nearClip || null }, host?.camera ? [host.camera] : []);
    }

    syncCameras(director, host, pose, dof, scale, assignment, cameraMeta, { hostBokeh = true } = {}) {
        if (!host?.camera || !pose) return;
        applyFormationCamera(host.camera, pose);
        for (const entry of director.entries.values()) {
            const player = entry?.player;
            if (!player?.camera) continue;
            player.setCameraLens?.({ focal: 0, dof: null });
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
        if (dof?.mode !== 'bokeh') {
            host.syncDepthOfField?.();
            return;
        }
        const liveFocusUnits = resolveFocusDepthUnits(director, host, assignment, cameraMeta, dof, pose);
        const unit = Number(scale) > 0 ? Number(scale) : 12.5;
        const focusMeters = liveFocusUnits / unit;
        const nearMeters = Math.max(0.05, (host.camera.near || 0.1) / unit);
        const farMeters = Math.max(nearMeters + 1, (host.camera.far || 1000) / unit);
        const focalLength = Number(dof.focalLength)
            || (24 / (2 * Math.tan(THREE.MathUtils.degToRad(host.camera.fov || 24) / 2)));
        const vlDof = {
            quality: 3,
            useFNumber: true,
            fNumber: Number(dof.aperture) || 2.4,
            maxBlurSpread: Number(dof.maxBlurSpread) || 0.65,
            foregroundBlurExtrude: Number.isFinite(dof.foregroundBlurExtrude) ? Number(dof.foregroundBlurExtrude) : 0.0,
            bladeCount: 6,
            bladeCurvature: 1.0,
            bladeRotation: 0,
        };
        const curve = dofCurve(vlDof, { focus: focusMeters, near: nearMeters, far: farMeters, focalLength });
        // On a 2D plate the host draws only an actor over transparency, so the
        // background blur stays with the plate; only foreground actors defocus.
        if (hostBokeh && host.postPass && curve) {
            this.bokehDof ||= new BokehDepthOfField();
            this.bokehDof.settings = {
                dof: vlDof,
                ...curve,
                farDepth: host.camera.far,
                unit,
                focus: focusMeters,
            };
            host.postPass.bokehDof = this.bokehDof;
        }
        const fgBlurFraction = Number(dof.fgBlurFraction) || 0;
        if (fgBlurFraction > 0) {
            for (const entry of director.entries.values()) {
                const player = entry?.player;
                if (!player || player === host || !entry.present || !player.postPass) continue;
                const actorDepth = measureHeadViewDepth(player);
                if (actorDepth != null && actorDepth < liveFocusUnits * 0.85) {
                    const relDefocus = Math.min(1.25, Math.max(0.4, (liveFocusUnits - actorDepth) / (liveFocusUnits * 0.42)));
                    this.fgDefocus ||= new ForegroundDefocusPass();
                    this.fgDefocus.settings = { sigmaFraction: fgBlurFraction * relDefocus };
                    player.postPass.bokehDof = this.fgDefocus;
                }
            }
        }
        host.syncDepthOfField?.();
    }

    startMotion(director, { host, basePose, fromPose, dof, scale, assignment, cameraMeta, shot = 'medium', motionId, transitionId, onCameraPose = null }) {
        this.stopMotion();
        const useTransition = Boolean(transitionId && transitionId !== 'none' && fromPose);
        const phase = useTransition ? 'transition' : 'motion';
        const activeId = useTransition ? transitionId : (motionId || 'none');
        const runner = {
            director,
            host,
            basePose,
            fromPose,
            dof,
            scale,
            assignment,
            cameraMeta,
            shot,
            motionId: motionId || 'none',
            transitionId: transitionId || 'none',
            onCameraPose,
            phase,
            activeId,
            startMs: performance.now(),
            activePose: basePose,
            rafId: 0,
        };
        this.motion = runner;
        if (activeId === 'none') return;

        const tick = now => {
            if (this.motion !== runner) return;
            const elapsed = (now - runner.startMs) / 1000;
            const res = evaluateCameraMotion(runner.activeId, runner.basePose, elapsed, {
                fromPose: runner.phase === 'transition' ? runner.fromPose : null,
                scale: runner.scale,
            });
            if (res.pose) {
                runner.activePose = res.pose;
                applyFormationCamera(runner.host.camera, res.pose);
                for (const entry of runner.director.entries.values()) {
                    const player = entry?.player;
                    if (!player?.camera) continue;
                    applyFormationCamera(player.camera, res.pose);
                    player.camera.fov = runner.host.camera.fov;
                    player.camera.updateProjectionMatrix?.();
                }
                runner.onCameraPose?.(res.pose, runner.basePose, {
                    shot: runner.shot,
                    motionId: runner.motionId,
                    transitionId: runner.transitionId,
                    orbitYawDegrees: runner.cameraMeta?.orbitYawDegrees || 0,
                });
                if (runner.dof?.mode === 'bokeh' && this.bokehDof?.settings) {
                    const liveFocusUnits = resolveFocusDepthUnits(runner.director, runner.host, runner.assignment, runner.cameraMeta, runner.dof, res.pose);
                    const unit = Number(runner.scale) > 0 ? Number(runner.scale) : 12.5;
                    const focusMeters = liveFocusUnits / unit;
                    const nearMeters = Math.max(0.05, (runner.host.camera.near || 0.1) / unit);
                    const farMeters = Math.max(nearMeters + 1, (runner.host.camera.far || 1000) / unit);
                    const focalLength = 24 / (2 * Math.tan(THREE.MathUtils.degToRad(runner.host.camera.fov || 24) / 2));
                    const curve = dofCurve(this.bokehDof.settings.dof, { focus: focusMeters, near: nearMeters, far: farMeters, focalLength });
                    if (curve) this.bokehDof.settings = { ...this.bokehDof.settings, ...curve, focus: focusMeters };
                }
            }
            if (res.finished) {
                if (runner.phase === 'transition' && runner.motionId !== 'none') {
                    runner.phase = 'motion';
                    runner.activeId = runner.motionId;
                    runner.startMs = now;
                    runner.rafId = requestAnimationFrame(tick);
                    return;
                }
                runner.rafId = 0;
                return;
            }
            runner.rafId = requestAnimationFrame(tick);
        };
        runner.rafId = requestAnimationFrame(tick);
    }
}
