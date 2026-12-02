// Unity's built-in constraint components in a converted SCSP stage
// (constraints.json `unityConstraints`, E:\SCSP_Live\work\export_constraints.py):
//
//  - AimConstraint: moving-head lights turn their neck (Y) and head (X)
//    towards animated Ctrl/Aim targets; the top cones aim both axes at
//    locators that follow the idols.
//  - PositionConstraint: light spots and effects follow locators or the
//    idols' MountPoint/mtp_char_NN_<Bone> nodes.
//  - ScaleConstraint: beam lengths follow Ctrl/Scl_Beam nodes.
//
// Unity semantics: the sources' weighted result is blended with the "at rest"
// value by the constraint's weight (animated through m_Weight clips, see
// live-stage-timeline.js); axes the constraint does not affect take the
// at-rest value. Work is done in the glTF world frame: the converter mirrors
// X, which maps Unity vectors (-x, y, z) and Euler rotations through
// unityEulerToGltf; an aim rotation built from orthonormal frames is
// equivariant under that mirror.
import * as THREE from './vendor/three/build/three.module.js';

const DEG = Math.PI / 180;
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const AXES = ['x', 'y', 'z'];

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const m1 = new THREE.Matrix4();
const m2 = new THREE.Matrix4();
const e1 = new THREE.Euler();
const e2 = new THREE.Euler();

/** Unity Euler degrees (Z, then X, then Y) -> glTF quaternion (X mirrored). */
export function unityEuler(x, y, z, out = new THREE.Quaternion()) {
    const q = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, y * DEG)
        .multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_X, x * DEG))
        .multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_Z, z * DEG));
    return out.set(q.x, -q.y, -q.z, q.w);
}

/** glTF quaternion -> Unity Euler (radians, Unity's Y * X * Z order). */
function toUnityEuler(q, out) {
    return out.setFromQuaternion(q2.set(q.x, -q.y, -q.z, q.w), 'YXZ');
}

const mirror = (vector, out = new THREE.Vector3()) => out.set(-vector[0], vector[1], vector[2]);

/** Shortest-way blend of two angles (radians). */
function lerpAngle(a, b, t) {
    let delta = (b - a) % (2 * Math.PI);
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    return a + delta * t;
}

/**
 * Rotation taking local `aim` to world `direction`, with local `up` turned
 * as close as possible to world `worldUp` (null: shortest arc).
 */
export function aimRotation(aim, up, direction, worldUp, out = new THREE.Quaternion()) {
    const d = v1.copy(direction).normalize();
    const a = v2.copy(aim).normalize();
    if (!worldUp) return out.setFromUnitVectors(a, d);
    const frame = (forward, upward, matrix) => {
        const side = v3.crossVectors(upward, forward);
        if (side.lengthSq() < 1e-10) {
            // Up along the aim: any perpendicular will do.
            side.crossVectors(Math.abs(forward.y) < 0.9 ? AXIS_Y : AXIS_X, forward);
        }
        side.normalize();
        const realUp = new THREE.Vector3().crossVectors(forward, side);
        return matrix.makeBasis(side, realUp, forward);
    };
    frame(a, up.clone().normalize(), m1);
    frame(d, worldUp.clone().normalize(), m2);
    // world = F_w * F_l^T
    m2.multiply(m1.transpose());
    return out.setFromRotationMatrix(m2);
}

export class UnityConstraints {
    /**
     * `nodeByGo`: Map(goId -> Object3D); `entries`: constraints.json
     * unityConstraints; `unit`: world units per metre.
     */
    constructor(nodeByGo, entries = [], { unit = 1 } = {}) {
        this.unit = unit;
        this.items = [];
        for (const entry of entries) {
            if (!entry.enabled || !entry.active) continue;
            const node = nodeByGo.get(entry.go);
            const sources = (entry.sources || []).map(source => ({ node: nodeByGo.get(source.go), weight: source.weight ?? 1 })).filter(source => source.node);
            if (!node || !sources.length) continue;
            const item = { entry, node, sources, depth: 0 };
            for (let current = node.parent; current; current = current.parent) item.depth += 1;
            if (entry.type === 'aim' || entry.type === 'rotation') {
                item.rest = unityEuler(...entry.rest);
                item.offset = unityEuler(...entry.offset);
                item.restEuler = toUnityEuler(item.rest, new THREE.Euler());
            }
            if (entry.type === 'aim') {
                item.aim = mirror(entry.aim);
                item.up = mirror(entry.up);
                item.worldUp = mirror(entry.worldUp);
                item.upObject = entry.worldUpObject != null ? nodeByGo.get(entry.worldUpObject) : null;
            }
            if (entry.type === 'position') {
                item.rest = mirror(entry.rest);
                item.offset = mirror(entry.offset).multiplyScalar(unit);
            }
            if (entry.type === 'scale') {
                item.rest = new THREE.Vector3(...entry.rest);
                item.offset = new THREE.Vector3(...entry.offset);
            }
            this.items.push(item);
        }
        // Parents first; a second pass settles constraints whose sources are
        // themselves constrained (cone aim -> locator -> idol).
        this.items.sort((a, b) => a.depth - b.depth);
        // Objects following an idol's mount point (and what hangs under them).
        this.idolAttached = new Set();
        for (const item of this.items) {
            if (item.sources.some(source => /^mtp_char_/i.test(source.node.name || ''))) item.node.traverse(node => this.idolAttached.add(node));
        }
        this.stats = { constraints: this.items.length };
    }

    weightOf(item) {
        const animated = item.node.userData.unityConstraintWeight?.[item.entry.type];
        return Math.min(1, Math.max(0, animated ?? item.entry.weight ?? 1));
    }

    update() {
        for (let pass = 0; pass < 2; pass++) {
            for (const item of this.items) this.apply(item);
        }
    }

    sourcePosition(item, out) {
        out.set(0, 0, 0);
        let total = 0;
        for (const { node, weight } of item.sources) {
            node.updateWorldMatrix(true, false);
            out.addScaledVector(v3.setFromMatrixPosition(node.matrixWorld), weight);
            total += weight;
        }
        return total > 0 ? out.divideScalar(total) : null;
    }

    apply(item) {
        const { node, entry } = item;
        // Deactivated by the timeline (m_Active): the object keeps the pose the
        // constraint last gave it.
        if (node.userData.unityConstraintActive?.[entry.type] === false) {
            if (item.frozen) {
                node.position.copy(item.frozen.position);
                node.quaternion.copy(item.frozen.quaternion);
                node.scale.copy(item.frozen.scale);
                node.updateMatrixWorld(true);
            }
            return;
        }
        const weight = this.weightOf(item);
        const parent = node.parent;
        parent?.updateWorldMatrix(true, false);
        if (entry.type === 'aim' || entry.type === 'rotation') {
            const target = new THREE.Quaternion();
            if (entry.type === 'aim') {
                const source = this.sourcePosition(item, new THREE.Vector3());
                if (!source) return;
                node.updateWorldMatrix(true, false);
                const direction = source.sub(v1.setFromMatrixPosition(node.matrixWorld));
                if (direction.lengthSq() < 1e-12) return;
                let worldUp = null;
                if (entry.upType === 0) worldUp = AXIS_Y.clone();
                else if (entry.upType === 1 && item.upObject) worldUp = item.upObject.getWorldPosition(new THREE.Vector3()).sub(v1.setFromMatrixPosition(node.matrixWorld));
                else if (entry.upType === 2 && item.upObject) worldUp = item.worldUp.clone().applyQuaternion(item.upObject.getWorldQuaternion(q1));
                else if (entry.upType === 3) worldUp = item.worldUp.clone();
                aimRotation(item.aim, item.up, direction, worldUp, target);
            } else {
                // Rotation constraint: the (first) source's world rotation.
                item.sources[0].node.getWorldQuaternion(target);
            }
            target.multiply(item.offset);
            // World -> parent space.
            if (parent) target.premultiply(parent.getWorldQuaternion(q1).invert());
            if (entry.axes.every(Boolean)) {
                node.quaternion.copy(item.rest).slerp(target, weight);
            } else {
                toUnityEuler(target, e1);
                const rest = item.restEuler;
                e2.set(0, 0, 0, 'YXZ');
                AXES.forEach((axis, i) => { e2[axis] = entry.axes[i] ? lerpAngle(rest[axis], e1[axis], weight) : rest[axis]; });
                const q = new THREE.Quaternion().setFromEuler(e2);
                node.quaternion.set(q.x, -q.y, -q.z, q.w);
            }
        } else if (entry.type === 'position') {
            const source = this.sourcePosition(item, new THREE.Vector3());
            if (!source) return;
            source.add(item.offset);
            if (parent) source.applyMatrix4(m1.copy(parent.matrixWorld).invert());
            AXES.forEach((axis, i) => {
                node.position[axis] = entry.axes[i] ? THREE.MathUtils.lerp(item.rest[axis], source[axis], weight) : item.rest[axis];
            });
        } else if (entry.type === 'scale') {
            const scale = new THREE.Vector3();
            let total = 0;
            for (const { node: source, weight: w } of item.sources) {
                source.updateWorldMatrix(true, false);
                source.matrixWorld.decompose(v1, q1, v2);
                scale.addScaledVector(v2, w);
                total += w;
            }
            if (!(total > 0)) return;
            scale.divideScalar(total).multiply(item.offset);
            if (parent) {
                parent.matrixWorld.decompose(v1, q1, v2);
                scale.divide(v2);
            }
            AXES.forEach((axis, i) => {
                node.scale[axis] = entry.axes[i] ? THREE.MathUtils.lerp(item.rest[axis], scale[axis], weight) : item.rest[axis];
            });
        }
        node.updateMatrixWorld(true);
        item.frozen = { position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() };
    }
}

/**
 * Move the scene's idol mount points (MountPoint/mtp_char_NN_<Bone>) onto the
 * idols: `resolve(index, bone)` returns the idol's bone Object3D for stage
 * position NN + 1 (or null). Mount points without an idol keep their pose.
 * A bare mtp_char_NN is taken as the right hand: nightp hangs its hand trail
 * ("handParticleLine01R") on it, and in capture nightp3 that trail lies along
 * the star the idol draws with her finger. (Assumption; the game attaches
 * mount points at runtime.)
 */
export function updateMountPoints(root, resolve, cache = new Map()) {
    if (!cache.has(root)) {
        const nodes = [];
        root.traverse(node => {
            const match = /^mtp_char_(\d+)(?:_([A-Za-z0-9]+))?/i.exec(node.name || '');
            if (match) nodes.push({ node, index: Number(match[1]), bone: match[2] || 'RightHand' });
        });
        cache.set(root, nodes);
    }
    for (const { node, index, bone } of cache.get(root)) {
        const target = resolve(index, bone);
        if (!target) continue;
        target.updateWorldMatrix(true, false);
        const position = v3.setFromMatrixPosition(target.matrixWorld);
        node.parent?.updateWorldMatrix(true, false);
        if (node.parent) position.applyMatrix4(m1.copy(node.parent.matrixWorld).invert());
        node.position.copy(position);
        node.updateMatrixWorld(true);
    }
    return cache;
}
