import * as THREE from './vendor/three/build/three.module.js';

export function crowdClipTime(segment, clip, elapsed, delay = 0) {
    const timelineElapsed = Math.max(0, Math.min(elapsed, segment.duration) - delay);
    const time = segment.clipIn + segment.skipDuration + timelineElapsed * segment.speed;
    const spansClip = segment.skipDuration + segment.duration * segment.speed > clip.duration;
    if (clip.loop || spansClip) return ((time % clip.duration) + clip.duration) % clip.duration;
    return Math.min(time, clip.duration);
}

function sample(curve, t) {
    if (typeof curve === 'number') return curve;
    if (curve.samples) {
        const f = THREE.MathUtils.clamp((t - curve.begin) * curve.rate, 0, curve.samples.length - 1);
        const i = Math.floor(f);
        return THREE.MathUtils.lerp(curve.samples[i], curve.samples[Math.ceil(f)], f - i);
    }
    const keys = curve.keys;
    if (!keys.length) return 0;
    let low = 0, high = keys.length;
    while (low + 1 < high) {
        const mid = (low + high) >>> 1;
        if (keys[mid][0] <= t) low = mid;
        else high = mid;
    }
    const [start, [a,b,c,d]] = keys[low];
    const dt = t - start;
    return ((a * dt + b) * dt + c) * dt + d;
}

export class CrowdPose {
    constructor(rig) {
        this.rig = rig;
        this.inverse = rig.inverseBind.map(m => new THREE.Matrix4().fromArray(m));
        this.rest = rig.bones.map((path, i) => {
            const parent = rig.bones.indexOf(path.substring(0, path.lastIndexOf('/')));
            const local = this.inverse[i].clone().invert();
            if (parent >= 0) local.premultiply(this.inverse[parent]);
            const node = new THREE.Object3D();
            local.decompose(node.position, node.quaternion, node.scale);
            return { node, parent };
        });
        this.nodes = this.rest.map(() => new THREE.Object3D());
        this.palette = this.rest.map(() => new THREE.Matrix4());
        this.reflect = new THREE.Matrix4().makeScale(-1, 1, 1);
        this.hand = new THREE.Matrix4();
        this.euler = new THREE.Euler();
    }

    update(clip, time) {
        this.nodes.forEach((node, i) => {
            const rest = this.rest[i].node;
            node.position.copy(rest.position);
            node.scale.copy(rest.scale);
            node.quaternion.copy(rest.quaternion);
        });
        for (const [index, attr, channels] of clip.tracks) {
            const node = this.nodes[index];
            const values = channels.map(c => sample(c, time));
            if (attr === 1) node.position.fromArray(values);
            if (attr === 2) node.quaternion.fromArray(values).normalize();
            if (attr === 3) node.scale.fromArray(values);
            if (attr === 4) {
                this.euler.set(...values.map(THREE.MathUtils.degToRad), 'YXZ');
                node.quaternion.setFromEuler(this.euler);
            }
        }
        this.nodes.forEach((node, i) => {
            node.updateMatrix();
            node.matrixWorld.copy(node.matrix);
            const parent = this.rest[i].parent;
            if (parent >= 0) node.matrixWorld.premultiply(this.nodes[parent].matrixWorld);
            this.palette[i].copy(this.reflect).multiply(node.matrixWorld).multiply(this.inverse[i]).multiply(this.reflect);
        });
        this.hand.copy(this.reflect).multiply(this.nodes[this.rig.hand].matrixWorld).multiply(this.reflect);
        const handOffset = this.rig.handOffset || [0, 0, 0];
        this.hand.multiply(new THREE.Matrix4().makeTranslation(...handOffset));
    }
}
