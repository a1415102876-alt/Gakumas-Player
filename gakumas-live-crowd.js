import { CrowdPose, crowdClipTime } from './gakumas-live-crowd-pose.js?v=20261201-crowd-loop-v1';
// Lightweight instanced crowd renderer for the game's packed CrowdData layout.
import * as THREE from './vendor/three/build/three.module.js';

// People standing against the lens fill a telephoto shot (the 59s and 130s cameras sit
// in the audience, ~6° vertical). The game leaves that gap open. Hide anyone whose
// pivot is this close to the camera; measured in the same metres as the crowd layout.
const CROWD_HIDE_RADIUS = 4.2;

export function hasUnbakedCrowdRotations(people) {
    return Array.isArray(people) && people.length > 0 && people.every(
        person => Math.abs(person[3]) < 1e-4 && Math.abs(person[4] - 1) < 1e-4,
    );
}

export function resolveCrowdLookAtTarget(people, explicitTarget = null) {
    if (Array.isArray(explicitTarget) && explicitTarget.length >= 3) {
        return [Number(explicitTarget[0]) || 0, Number(explicitTarget[1]) || 0, Number(explicitTarget[2]) || 0];
    }
    if (!Array.isArray(people) || !people.length) return [0, 0, 0];
    let minZ = Infinity;
    let maxZ = -Infinity;
    let sumZ = 0;
    for (const person of people) {
        const z = Number(person[2]) || 0;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        sumZ += z;
    }
    // 360-degree centre-stage arenas surround the stage on both -Z and +Z sides.
    if (minZ < -10 && maxZ > 30) return [0, 0, sumZ / people.length];
    return [0, 0, 0];
}

export function crowdPersonYaw(person, lookAtTarget = null) {
    if (lookAtTarget) {
        const dx = lookAtTarget[0] - person[0];
        const dz = lookAtTarget[2] - person[2];
        return Math.hypot(dx, dz) > 1e-4 ? Math.atan2(dx, dz) : Math.PI;
    }
    return -Math.atan2(person[3], person[4]);
}


function hash(value) {
    let x = value | 0;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return (x ^ (x >>> 16)) >>> 0;
}
function geometry(source) {
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(source.position, 3));
    result.setAttribute('normal', new THREE.Float32BufferAttribute(source.normal, 3));
    if (source.uv?.length) result.setAttribute('uv', new THREE.Float32BufferAttribute(source.uv, 2));
    if (source.color?.length) result.setAttribute('color', new THREE.Uint8BufferAttribute(source.color, 4, true));
    result.setIndex(source.index);
    result.computeBoundingSphere();
    return result;
}

export class LiveCrowd {
    /**
     * `createBodyMaterial({ variant, material, bones, boneCount, cameraLocal, hideRadius })`, when
     * given, returns the body material of a variant / pose bucket (the player's stage-lit,
     * textured one); without it the bodies are flat near-black silhouettes.
     */
    constructor(data, { createBodyMaterial = null } = {}) {
        this.data = data;
        this.createBodyMaterial = createBodyMaterial;
        this.group = new THREE.Group();
        this.penlightMeshes = [];
        this.dummy = new THREE.Object3D();
        this.colors = data.penlightColors || [];
        this.bodyMeshes = [];
        this.lastBodyFrame = -1;
        this.cameraLocal = new THREE.Vector3(0, -1e4, 0);
        this.buildPeople();
        this.buildPenlights();
        this.update(0);
    }

    buildPeople() {
        const people = this.data.people;
        this.lightPeople = [];
        if (!people.length) return;
        const rig = this.data.rig;
        if (!rig?.segments?.length) throw new Error('Crowd skeleton missing: rebuild crowd.json');
        this.poses = rig.segments[0].clips.map(() => new CrowdPose(rig));
        const buckets = new Map();
        const fallbackTarget = hasUnbakedCrowdRotations(people)
            ? resolveCrowdLookAtTarget(people, this.data.lookAtTarget)
            : null;
        for (const person of people) {
            const [x,y,z,,,scale,,,] = person;
            const key = hash(person[7] ^ Math.round((x+80)*101) ^ Math.round((z+20)*211));
            const variant = key % this.data.variants.length;
            const pose = hash(key) % this.poses.length;
            const id = variant * this.poses.length + pose;
            if (!buckets.has(id)) buckets.set(id, []);
            this.dummy.position.set(x,y,z);
            this.dummy.rotation.set(0, crowdPersonYaw(person, fallbackTarget), 0);
            this.dummy.scale.setScalar(scale);
            this.dummy.updateMatrix();
            const entry = {key, matrix: this.dummy.matrix.clone(), pose};
            buckets.get(id).push(entry);
            this.lightPeople.push(entry);
        }
        for (const [id, list] of buckets) {
            const source = this.data.variants[Math.floor(id / this.poses.length)];
            const pose = this.poses[list[0].pose];
            const geo = geometry(source);
            geo.setAttribute('crowdJoint', new THREE.Float32BufferAttribute(source.joint, 1));
            const variantIndex = Math.floor(id / this.poses.length);
            const custom = this.createBodyMaterial?.({
                variant: variantIndex, material: source.material, bones: pose.palette, boneCount: rig.bones.length,
                cameraLocal: this.cameraLocal, hideRadius: CROWD_HIDE_RADIUS,
            });
            if (custom) {
                const mesh = new THREE.InstancedMesh(geo, custom, list.length);
                list.forEach((entry,i) => mesh.setMatrixAt(i,entry.matrix));
                mesh.frustumCulled = false;
                this.group.add(mesh);
                this.bodyMeshes.push({mesh});
                continue;
            }
            const material = new THREE.MeshBasicMaterial({color: 0x020206, side: THREE.DoubleSide});
            // The idol outline pass draws any mesh without this as a black shell, which fills a
            // telephoto shot even after the colour shader discards the people against the lens.
            material.userData.outlineParameters = { visible: false, keepAlive: true };
            material.onBeforeCompile = shader => {
                shader.uniforms.crowdBones = {value: pose.palette};
                shader.uniforms.crowdCameraLocal = {value: this.cameraLocal};
                shader.uniforms.crowdHideRadius = {value: CROWD_HIDE_RADIUS};
                shader.vertexShader = shader.vertexShader.replace('#include <common>',
                    `#include <common>\nuniform mat4 crowdBones[${rig.bones.length}];\nuniform vec3 crowdCameraLocal;\nuniform float crowdHideRadius;\nattribute float crowdJoint;\nvarying float vCrowdNear;`)
                    .replace('#include <begin_vertex>', 'vec3 transformed = (crowdBones[int(crowdJoint)] * vec4(position,1.0)).xyz;')
                    .replace('#include <project_vertex>',
                        'vec3 crowdPivot = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);\nvCrowdNear = distance(crowdPivot, crowdCameraLocal) < crowdHideRadius ? 1.0 : 0.0;\n#include <project_vertex>');
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', '#include <common>\nvarying float vCrowdNear;')
                    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vCrowdNear > 0.5) discard;');
            };
            material.customProgramCacheKey = () => 'gakumas-crowd-body-hide-v1';
            const mesh = new THREE.InstancedMesh(geo, material, list.length);
            list.forEach((entry,i) => mesh.setMatrixAt(i,entry.matrix));
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this.bodyMeshes.push({mesh});
        }
    }

    buildPenlights() {
        if (!this.lightPeople.length) return;
        const source = this.data.penlight;
        const zValues = source.position.filter((_, index) => index % 3 === 2);
        this.penlightGripZ = Math.min(...zValues);
        this.penlightTopZ = Math.max(...zValues);
        const geo = geometry(source);
        const material = new THREE.MeshBasicMaterial({
            color: 0xffffff, side: THREE.DoubleSide, toneMapped: false,
        });
        material.userData.outlineParameters = { visible: false, keepAlive: true };
        material.onBeforeCompile = shader => {
            shader.uniforms.crowdCameraLocal = {value: this.cameraLocal};
            shader.uniforms.crowdHideRadius = {value: CROWD_HIDE_RADIUS};
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nuniform vec3 crowdCameraLocal;\nuniform float crowdHideRadius;\nvarying float vCrowdNear;')
                .replace('#include <project_vertex>',
                    'vec3 crowdPivot = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);\nvCrowdNear = distance(crowdPivot, crowdCameraLocal) < crowdHideRadius ? 1.0 : 0.0;\n#include <project_vertex>');
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vCrowdNear;')
                .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vColor;')
                .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vCrowdNear > 0.5) discard;');
        };
        material.defines = { USE_INSTANCING_COLOR: '' };
        material.customProgramCacheKey = () => 'gakumas-penlight-unlit-double-sided-v5';
        material.userData.outlineParameters = { visible: false, keepAlive: true };
        this.penlightMesh = new THREE.InstancedMesh(geo, material, this.lightPeople.length);
        this.penlightMesh.frustumCulled = false;
        this.lightPeople.forEach(({ key }, index) => this.penlightMesh.setColorAt(index, new THREE.Color().setHSL((key % 360) / 360, 0.8, 0.7)));
        if (this.penlightMesh.instanceColor) this.penlightMesh.instanceColor.needsUpdate = true;
        this.group.add(this.penlightMesh);
    }

    colorAt(time, key) {
        const segment = this.colors.find(item => time >= item.start && time < item.end);
        if (!segment?.colors?.length) return null;
        return segment.colors[hash(key) % segment.colors.length];
    }

    update(time, camera) {
        if (camera?.matrixWorld) {
            // applyFrame moves the camera and then composes; the camera matrix is only
            // refreshed at draw time, so read the pose that this frame will actually render.
            camera.updateMatrixWorld();
            this.group.updateWorldMatrix(true, false);
            this.cameraLocal.setFromMatrixPosition(camera.matrixWorld);
            this.group.worldToLocal(this.cameraLocal);
        }
        if (!this.penlightMesh) return;
        const rig = this.data.rig;
        const segment = rig.segments.findLast(s => s.start <= time) || rig.segments[0];
        this.poses.forEach((pose,i) => {
            const clip = rig.clips[segment.clips[i]];
            const delay = hash(i ^ segment.delayRandomSeed) / 0xffffffff * segment.maxDelay;
            const elapsed = time - segment.start;
            pose.update(clip, crowdClipTime(segment, clip, elapsed, delay));
        });
        this.penlightMesh.visible = !segment.hidePenlight;
        this.lightPeople.forEach(({matrix, pose, key}, index) => {
            const color = this.colorAt(time, key);
            this.dummy.matrix.multiplyMatrices(matrix, this.poses[pose].hand);
            // Align the opposite end of the existing grip position with the hand.
            const grip = new THREE.Matrix4().makeTranslation(0, 0, this.penlightGripZ - 0.02);
            this.dummy.matrix.multiply(grip);
            this.penlightMesh.setMatrixAt(index, this.dummy.matrix);
            this.penlightMesh.setColorAt(index, color
                ? new THREE.Color().setRGB(...color).convertLinearToSRGB()
                : new THREE.Color(0x11131b));
        });
        this.penlightMesh.computeBoundingSphere();
        this.penlightMesh.frustumCulled = false;
        this.penlightMesh.instanceMatrix.needsUpdate = true;
        if (this.penlightMesh.instanceColor) this.penlightMesh.instanceColor.needsUpdate = true;
    }
}
