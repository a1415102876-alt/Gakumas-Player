// Camera-bound parts of an exported SCSP Live scene.
//
//  - The scene's LiveCamera node follows the player's camera, so everything
//    the game attaches to it works: screen decorations (frames, backgrounds,
//    hearts) are held in front of the lens by a custom follow constraint
//    (exported by E:\SCSP_Live\work\export_constraints.py).
//  - Camera_Overlay is a second, orthographic camera (Unity layer 30) that
//    draws the shutter effect over the whole frame while it is active.
//  - Idols are separate layers without a shared depth buffer, so stage meshes
//    are split per frame: whatever lies wholly in front of the nearest idol
//    joins a foreground layer drawn over the idols.
import * as THREE from './vendor/three/build/three.module.js';

export const LAYER_STAGE = 0;
export const LAYER_FRONT = 1;
export const LAYER_OVERLAY = 2;

const FLIP_Y = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI); // three looks down -Z, Unity +Z
const LIVE_CAMERA_NAME = 'LiveCamera';
const OVERLAY_ROOT_NAME = 'Camera_Overlay';

const tmpMatrix = new THREE.Matrix4();
const localMatrix = new THREE.Matrix4();
const tmpPosition = new THREE.Vector3();
const tmpQuaternion = new THREE.Quaternion();
const tmpScale = new THREE.Vector3();
const targetPosition = new THREE.Vector3();
const targetQuaternion = new THREE.Quaternion();
const targetScale = new THREE.Vector3();
const cameraForward = new THREE.Vector3();
const cameraPosition = new THREE.Vector3();
const centre = new THREE.Vector3();
const euler = new THREE.Euler();
const targetEuler = new THREE.Euler();
const constraintOffset = new THREE.Vector3();
const constraintRotation = new THREE.Quaternion();
const constraintWorld = new THREE.Matrix4();

/** Set a node's local transform so that its world transform is `world`. */
export function setWorldMatrix(node, world) {
    if (node.parent) {
        node.parent.updateWorldMatrix(true, false);
        localMatrix.copy(node.parent.matrixWorld).invert().multiply(world);
    } else {
        localMatrix.copy(world);
    }
    localMatrix.decompose(node.position, node.quaternion, node.scale);
    node.updateMatrixWorld(true);
}

/** World visibility: the node and all its ancestors are visible. */
export function isShown(node) {
    for (let current = node; current; current = current.parent) if (!current.visible) return false;
    return true;
}

/**
 * Apply one follow constraint (Unity world axes; X mirrored to glTF is still
 * the X axis, so per-axis masks carry over). Offsets are in Unity metres and
 * `unit` scales them to world units.
 */
export function applyFollowConstraint(node, targets, settings, unit = 1) {
    if (!targets.length) return;
    node.updateWorldMatrix(true, false);
    node.matrixWorld.decompose(tmpPosition, tmpQuaternion, tmpScale);
    // Weighted target pose (all exported rigs use one target).
    let total = 0;
    targetPosition.set(0, 0, 0);
    targetScale.set(0, 0, 0);
    for (const { node: target, weight } of targets) {
        target.updateWorldMatrix(true, false);
        target.matrixWorld.decompose(centre, targetQuaternion, cameraForward);
        targetPosition.addScaledVector(centre, weight);
        targetScale.addScaledVector(cameraForward, weight);
        total += weight;
    }
    if (!(total > 0)) return;
    targetPosition.divideScalar(total);
    targetScale.divideScalar(total);
    targets[0].node.matrixWorld.decompose(centre, targetQuaternion, cameraForward);
    const weight = settings.weight ?? 1;

    const position = settings.position;
    const offset = position.offset || [0, 0, 0];
    const wanted = [targetPosition.x - offset[0] * unit, targetPosition.y + offset[1] * unit, targetPosition.z + offset[2] * unit];
    ['x', 'y', 'z'].forEach((axis, i) => { if (position.mask[i]) tmpPosition[axis] += (wanted[i] - tmpPosition[axis]) * weight; });

    const rotation = settings.rotation;
    if (rotation.mask.every(Boolean)) {
        tmpQuaternion.slerp(targetQuaternion, weight);
    } else if (rotation.mask.some(Boolean)) {
        euler.setFromQuaternion(tmpQuaternion, 'YXZ');
        targetEuler.setFromQuaternion(targetQuaternion, 'YXZ');
        ['x', 'y', 'z'].forEach((axis, i) => { if (rotation.mask[i]) euler[axis] += (targetEuler[axis] - euler[axis]) * weight; });
        tmpQuaternion.setFromEuler(euler);
    }

    const scale = settings.scale;
    ['x', 'y', 'z'].forEach((axis, i) => { if (scale.mask[i]) tmpScale[axis] += (targetScale[axis] - tmpScale[axis]) * weight; });

    setWorldMatrix(node, tmpMatrix.compose(tmpPosition, tmpQuaternion, tmpScale));
}

function depthOf(node) {
    let depth = 0;
    for (let current = node.parent; current; current = current.parent) depth += 1;
    return depth;
}

export class LiveStageRig {
    /**
     * `root` is the converted stage (scaled to world units by `unit`);
     * `data` is constraints.json ({ constraints, cameras }).
     */
    constructor(root, data = {}, { unit = 1, backgroundMeshes = [] } = {}) {
        this.root = root;
        this.unit = unit;
        this.backgroundMeshes = new Set(backgroundMeshes);
        const byGo = new Map();
        root.traverse(node => { if (node.userData?.goId != null) byGo.set(node.userData.goId, node); });
        this.liveCamera = root.getObjectByName(LIVE_CAMERA_NAME) || null;
        this.overlayRoot = root.getObjectByName(OVERLAY_ROOT_NAME) || null;

        // Rigs that follow the live camera (or the overlay camera's anchor).
        // Others follow cameras this player does not drive (the split-screen
        // capture cameras); those stay hidden rather than float in the scene.
        const driven = node => [this.liveCamera, this.overlayRoot].some(rig => {
            if (!rig) return false;
            for (let current = node; current; current = current.parent) if (current === rig) return true;
            return false;
        });
        this.constraints = [];
        this.hidden = [];
        for (const entry of data.constraints || []) {
            const node = byGo.get(entry.go);
            if (!node || entry.enabled === false) continue;
            const targets = entry.targets.map(target => ({ node: byGo.get(target.go), weight: target.weight ?? 1 })).filter(target => target.node);
            if (!targets.length || !targets.every(target => driven(target.node))) {
                node.visible = false;
                this.hidden.push(node);
                continue;
            }
            this.constraints.push({ node, targets, settings: entry, depth: depthOf(node) });
        }
        // Parents first, so a child constraint sees its parent's new pose.
        this.constraints.sort((a, b) => a.depth - b.depth);

        // Native Unity ParentConstraint with one fully weighted source.
        this.parentConstraints = [];
        for (const entry of data.parentConstraints || []) {
            const node = byGo.get(entry.go);
            const target = byGo.get(entry.target);
            if (!node || !target || !driven(target)) continue;
            node.userData.unityParentOffset = { x: entry.offset[0], y: entry.offset[1], z: entry.offset[2] };
            this.parentConstraints.push({ node, target, rotation: entry.rotation });
        }

        // Meshes held in front of the lens: depth-sorted against the idols by
        // their centre rather than their whole bounds.
        this.cameraLocked = new Set();
        // A mesh can follow the camera directly through its hierarchy,
        // without a separately exported constraint (for example a phone frame).
        this.liveCamera?.traverse(child => { if (child.isMesh) this.cameraLocked.add(child); });
        for (const { node } of this.constraints) {
            if (this.overlayRoot && driven(node) && isUnder(node, this.overlayRoot)) continue;
            node.traverse(child => { if (child.isMesh) this.cameraLocked.add(child); });
        }
        for (const { node } of this.parentConstraints) {
            node.traverse(child => { if (child.isMesh) this.cameraLocked.add(child); });
        }

        // The overlay camera and everything it draws.
        const overlayInfo = (data.cameras || []).find(camera => camera.orthographic && byGo.get(camera.go) && isUnder(byGo.get(camera.go), this.overlayRoot));
        this.overlayNode = overlayInfo ? byGo.get(overlayInfo.go) : null;
        this.overlayCamera = null;
        if (this.overlayNode) {
            const half = (overlayInfo.orthographicSize || 0.5) * unit;
            this.overlayHalfHeight = half;
            this.overlayCamera = new THREE.OrthographicCamera(-half, half, half, -half, (overlayInfo.near ?? 0.1) * unit, (overlayInfo.far ?? 1000) * unit);
            this.overlayCamera.layers.set(LAYER_OVERLAY);
            this.overlayRoot.traverse(child => { if (child.isMesh) child.layers.set(LAYER_OVERLAY); });
        }

        this.meshes = [];
        root.traverse(child => {
            if (!child.isMesh || (this.overlayRoot && isUnder(child, this.overlayRoot))) return;
            if (!child.geometry.boundingSphere) child.geometry.computeBoundingSphere();
            this.meshes.push(child);
        });
        this.frontCount = 0;
        this.stats = { constraints: this.constraints.length, hidden: this.hidden.length, cameraLocked: this.cameraLocked.size, overlay: Boolean(this.overlayCamera) };
    }

    /** Move LiveCamera to `camera` (a three camera in the stage's world) and update every rig. */
    update(camera, aspect = camera.aspect || 16 / 9) {
        if (this.liveCamera) {
            camera.updateMatrixWorld(true);
            camera.matrixWorld.decompose(tmpPosition, tmpQuaternion, tmpScale);
            tmpQuaternion.multiply(FLIP_Y); // back to Unity's +Z forward
            const scale = this.root.getWorldScale(tmpScale);
            setWorldMatrix(this.liveCamera, tmpMatrix.compose(tmpPosition, tmpQuaternion, scale));
        }
        for (const { node, targets, settings } of this.constraints) applyFollowConstraint(node, targets, settings, this.unit);
        for (const { node, target, rotation } of this.parentConstraints) {
            target.updateWorldMatrix(true, false);
            target.matrixWorld.decompose(targetPosition, targetQuaternion, targetScale);
            node.updateWorldMatrix(true, false);
            node.matrixWorld.decompose(tmpPosition, tmpQuaternion, tmpScale);
            const offset = node.userData.unityParentOffset;
            constraintOffset.set(-offset.x, offset.y, offset.z).multiplyScalar(this.unit).applyQuaternion(targetQuaternion);
            targetPosition.add(constraintOffset);
            const [x, y, z] = rotation.map(value => THREE.MathUtils.degToRad(value));
            constraintRotation.setFromEuler(new THREE.Euler(x, -y, -z, 'YXZ'));
            targetQuaternion.multiply(constraintRotation);
            setWorldMatrix(node, constraintWorld.compose(targetPosition, targetQuaternion, tmpScale));
        }
        for (const node of this.hidden) node.visible = false;
        if (this.overlayCamera) {
            this.overlayNode.updateWorldMatrix(true, false);
            this.overlayNode.matrixWorld.decompose(tmpPosition, tmpQuaternion, tmpScale);
            this.overlayCamera.position.copy(tmpPosition);
            this.overlayCamera.quaternion.copy(tmpQuaternion).multiply(FLIP_Y);
            const half = this.overlayHalfHeight;
            this.overlayCamera.left = -half * aspect;
            this.overlayCamera.right = half * aspect;
            this.overlayCamera.top = half;
            this.overlayCamera.bottom = -half;
            this.overlayCamera.updateProjectionMatrix();
            this.overlayCamera.updateMatrixWorld(true);
        }
    }

    /** Whether the overlay camera is switched on by the timeline. */
    get overlayActive() {
        return Boolean(this.overlayNode && isShown(this.overlayNode));
    }

    /**
     * Put each visible mesh on LAYER_FRONT when it lies in front of the
     * nearest relevant idol. Camera-locked decorations use only actors whose
     * chest projects into the camera view; off-screen actors must not push a
     * screen frame behind the actor that is actually visible.
     */
    classify(camera, nearDepth, visibleActorDepths = null, { attached = null, margin = 0 } = {}) {
        camera.updateMatrixWorld(true);
        camera.getWorldPosition(cameraPosition);
        camera.getWorldDirection(cameraForward);
        let front = 0;
        for (const mesh of this.meshes) {
            let layer = LAYER_STAGE;
            if (isShown(mesh) && !this.backgroundMeshes.has(mesh)) {
                const sphere = mesh.geometry.boundingSphere;
                centre.copy(sphere.center).applyMatrix4(mesh.matrixWorld);
                const depth = centre.sub(cameraPosition).dot(cameraForward);
                if (this.cameraLocked.has(mesh)) {
                    if (visibleActorDepths) {
                        const cameraLockedNearDepth = visibleActorDepths.length ? Math.min(...visibleActorDepths) : Infinity;
                        if (!Number.isFinite(cameraLockedNearDepth) || depth < cameraLockedNearDepth) layer = LAYER_FRONT;
                    } else if (Number.isFinite(nearDepth) && depth < nearDepth) {
                        layer = LAYER_FRONT;
                    }
                } else if (attached?.has(mesh) && Number.isFinite(nearDepth)) {
                    // Effects hung on an idol (nightp's heart drawn between two
                    // idols) are as large as the idols themselves: judged by their
                    // centre against the idol rather than their whole bounds.
                    if (depth > 0 && depth < nearDepth + margin) layer = LAYER_FRONT;
                } else if (Number.isFinite(nearDepth)) {
                    const radius = sphere.radius * mesh.matrixWorld.getMaxScaleOnAxis();
                    if (depth + radius < nearDepth && depth + radius > 0) layer = LAYER_FRONT;
                }
            }
            if (mesh.layers.mask !== 1 << layer) mesh.layers.set(layer);
            if (layer === LAYER_FRONT) front += 1;
        }
        this.frontCount = front;
        return front;
    }
}

function isUnder(node, ancestor) {
    if (!ancestor) return false;
    for (let current = node; current; current = current.parent) if (current === ancestor) return true;
    return false;
}
