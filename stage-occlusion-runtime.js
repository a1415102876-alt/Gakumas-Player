// Three.js side of the camera occlusion solver (see stage-camera-solver.js).
//
// createRoomOcclusion(stage) indexes the room once per stage root: every
// visible, opaque-enough static mesh is classified as shell or as part of a
// prop item (stage-room-classes.js); projected decals are skipped. It offers
//   raycastAll(origin, direction, far)  all room hits along a ray, nearest first
//   applyShot({ hide, nearClip }, cameras)  hide whole items (with what stands
//                                          on them) and push the near plane
//   restore()                            undo both
// Hidden meshes are still raycast, so the next shot is solved against the full room.

import * as THREE from './vendor/three/build/three.module.js';
import { classifyRoomEntries, expandHiddenItems, itemLabel } from './stage-room-classes.js?v=20261208-occlusion-v1';
import { evaluateCameraMotion, getCameraMotion } from './stage-camera-motion.js?v=20261208-camera-motion-v1';

const DECAL_GROUP = 'gakumas-scene-decals';

function unityPath(object) {
    for (let node = object; node; node = node.parent) {
        const path = node.userData?.unity?.path;
        if (path) return String(path);
    }
    return '';
}

function inDecalGroup(object) {
    for (let node = object; node; node = node.parent) {
        if (node.name === DECAL_GROUP) return true;
    }
    return false;
}

function meshLabel(object) {
    for (let node = object; node; node = node.parent) {
        if (node.name) return node.name;
    }
    return '(未命名网格)';
}

function materialsOf(object) {
    return Array.isArray(object.material) ? object.material : [object.material];
}

/** Visible static mesh that can hide what is behind it (faint glass and colour-less helpers excluded). */
export function isOccludingRoomMesh(object) {
    if (!object?.isMesh || object.isSkinnedMesh) return false;
    for (let node = object; node; node = node.parent) {
        if (node.visible === false) return false;
    }
    return materialsOf(object).some(material => material
        && material.visible !== false
        && material.colorWrite !== false
        && !(material.transparent && Number(material.opacity) < 0.5));
}

export function createRoomOcclusion(stage, { scale = 12.5 } = {}) {
    const root = stage?.root;
    if (!root) return null;
    root.updateMatrixWorld(true);
    const meshes = [];
    const entries = [];
    const box = new THREE.Box3();
    root.traverse(object => {
        if (!isOccludingRoomMesh(object)) return;
        const decal = inDecalGroup(object);
        if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
        box.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld);
        entries.push({
            id: object.uuid,
            path: unityPath(object),
            decal,
            box: { min: { ...box.min }, max: { ...box.max } },
        });
        if (!decal) meshes.push(object);
    });
    const { meshes: classes, items } = classifyRoomEntries(entries, { scale });
    const byUuid = new Map(meshes.map(mesh => [mesh.uuid, mesh]));
    const raycaster = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const hidden = new Map();
    const nearState = new Map();
    let shellCount = 0;
    for (const info of classes.values()) if (info.kind === 'shell') shellCount += 1;

    const raycastAll = (from, dir, far) => {
        origin.set(from.x, from.y, from.z);
        direction.set(dir.x, dir.y, dir.z).normalize();
        raycaster.set(origin, direction);
        raycaster.near = 0;
        raycaster.far = far;
        // Raycaster ignores `visible`, so props hidden for the current shot still count.
        return raycaster.intersectObjects(meshes, false).map(hit => {
            const info = classes.get(hit.object.uuid) || { kind: 'shell', item: null };
            return {
                distance: hit.distance,
                kind: info.kind,
                item: info.item,
                name: meshLabel(hit.object),
                transparent: materialsOf(hit.object).every(material => material?.transparent),
            };
        });
    };

    const setNearClip = (camera, nearClip) => {
        if (!camera) return;
        let state = nearState.get(camera);
        // Someone else re-applied the camera since our last change: take its value as the base.
        if (!state || Math.abs(camera.near - state.applied) > 1e-9) state = { base: camera.near, applied: camera.near };
        const next = Number(nearClip) > 0 ? Math.max(state.base, Number(nearClip)) : state.base;
        if (Math.abs(camera.near - next) > 1e-9) {
            camera.near = next;
            camera.updateProjectionMatrix?.();
        }
        state.applied = camera.near;
        nearState.set(camera, state);
    };

    const showAll = () => {
        for (const [mesh, wasVisible] of hidden) mesh.visible = wasVisible;
        hidden.clear();
    };

    return {
        stage,
        root,
        items,
        meshCount: meshes.length,
        shellCount,
        raycastAll,
        itemLabel,
        hiddenItems: [],
        /** Hide `hide` items (+ riders) and set the near plane on `cameras`; undoes the previous shot first. */
        applyShot({ hide = [], nearClip = null } = {}, cameras = []) {
            showAll();
            const keys = expandHiddenItems(hide, items);
            for (const key of keys) {
                for (const id of items.get(key)?.ids || []) {
                    const mesh = byUuid.get(id);
                    if (!mesh || hidden.has(mesh)) continue;
                    hidden.set(mesh, mesh.visible);
                    mesh.visible = false;
                }
            }
            this.hiddenItems = keys;
            for (const camera of cameras) setNearClip(camera, nearClip);
            return keys;
        },
        restore(cameras = []) {
            showAll();
            this.hiddenItems = [];
            for (const camera of [...nearState.keys(), ...cameras]) setNearClip(camera, null);
            nearState.clear();
        },
    };
}

/**
 * Sample poses a shot passes through: the transition from the previous pose
 * (glide cut; whip pans are too fast to read) and the camera motion itself
 * (handheld breathing is too small to matter). Returns pose => poses.
 */
export function cameraMotionPath({ motionId = 'none', transitionId = 'none', fromPose = null, scale = 12.5 } = {}) {
    const motion = getCameraMotion(motionId);
    const transition = getCameraMotion(transitionId);
    const sampleMotion = motion.id !== 'none' && !motion.loop && motion.duration > 0;
    const sampleTransition = transition.id === 'glide_cut' && fromPose;
    if (!sampleMotion && !sampleTransition) return null;
    return pose => {
        const out = [];
        if (sampleTransition) {
            for (const k of [0.35, 0.7]) {
                const step = evaluateCameraMotion(transition.id, pose, transition.duration * k, { fromPose, scale }).pose;
                if (step) out.push(step);
            }
        }
        if (sampleMotion) {
            for (const k of [0.25, 0.5, 0.75, 1]) {
                const step = evaluateCameraMotion(motion.id, pose, motion.duration * k, { scale }).pose;
                if (step) out.push(step);
            }
        }
        return out;
    };
}
