// Idol props from the motion define (actor-props.json, scripts/gakumas-live/actor_props.py):
// microphone, microphone stand, ... Each prop is a weighted constraint between
//   target: hand bone (LeftHand / RightHand) x the *Hand1_I attach offset, and
//   field:  the actor root (Root_Body: no floor travel) x the body clip's FieldConstraint
//           transform,
// with the clip's weights (normalised). Moving parts (e.g. the stand's column and holder) take
// the clip's local transforms; the exported GLB bakes meshes at their rest world, so a mesh
// below a part is placed by prop x part(t) x restPart^-1.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _fieldPos = new THREE.Vector3();
const _fieldQuat = new THREE.Quaternion();
const _handPos = new THREE.Vector3();
const _handQuat = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _local = new THREE.Matrix4();
const PROP_TINT = 0xa0a0a0;

export class LiveActorProps {
    constructor(meta, samples) {
        this.meta = meta;
        this.samples = samples;
        this.group = new THREE.Group();
        this.group.name = 'gakumas-live-actor-props';
        this.props = [];
        this.enabled = true;
    }

    static async load(baseUrl, metaUrl) {
        const meta = await (await fetch(baseUrl + metaUrl)).json();
        const folder = metaUrl.replace(/[^/]*$/, '');
        const buffer = await (await fetch(baseUrl + folder + meta.file)).arrayBuffer();
        const props = new LiveActorProps(meta, new Float32Array(buffer));
        const loader = new GLTFLoader();
        let offset = 0;
        for (const info of meta.props) {
            const entry = { info, offset, meshes: [] };
            offset += info.channels;
            props.props.push(entry);
            if (!info.glb) continue;
            try {
                const gltf = await loader.loadAsync(baseUrl + folder + info.glb);
                props.attachMeshes(entry, gltf.scene);
            } catch (error) {
                console.warn('[GakumasLive] actor prop failed', info.glb, error);
            }
        }
        return props;
    }

    attachMeshes(entry, scene) {
        const { info } = entry;
        const restRoot = new THREE.Matrix4().fromArray(info.restRoot || new THREE.Matrix4().elements);
        const rootPath = info.root.split('/').slice(1).join('/');
        // Part rest matrices (prop space) and their parent chain.
        entry.parts = info.parts.map((path, index) => {
            const rest = new THREE.Matrix4().fromArray(info.restParts[index] || restRoot.elements);
            const parent = info.parts.findIndex(other => other !== path && path.startsWith(`${other}/`));
            return { path, rest, restInverse: rest.clone().invert(), parent, world: new THREE.Matrix4() };
        });
        // Rest local of each part (fallback for channels the clip does not animate).
        for (const part of entry.parts) {
            const parentRest = part.parent >= 0 ? entry.parts[part.parent].rest : restRoot;
            part.restLocal = parentRest.clone().invert().multiply(part.rest);
        }
        entry.restRootInverse = restRoot.clone().invert();
        const meshes = [];
        scene.traverse(object => { if (object.isMesh) meshes.push(object); });
        for (const mesh of meshes) {
            const unityPath = mesh.userData?.unity?.path || '';
            const relative = unityPath.split('/').slice(1).join('/');
            // Deepest moving part above this mesh.
            let part = -1;
            entry.parts.forEach((candidate, index) => {
                const partRelative = candidate.path.split('/').slice(1).join('/');
                if (relative.startsWith(`${partRelative}/`) && (part < 0 || candidate.path.length > entry.parts[part].path.length)) part = index;
            });
            // Prefer the prefab's true MeshRenderer world matrix from actor-props.json (the GLB
            // exporter drops root-level local offsets such as Geo_Atbmspeaker's (0, 0.037, 0.071)).
            mesh.updateWorldMatrix(true, false);
            const prefabRest = info.meshRest?.[unityPath];
            const meshRest = prefabRest ? new THREE.Matrix4().fromArray(prefabRest) : mesh.matrixWorld.clone();
            mesh.removeFromParent();
            mesh.matrixAutoUpdate = false;
            mesh.frustumCulled = false;
            mesh.userData.gkNoVelocity = true;
            // The GLB's lit PBR material gets almost no three.js light on the live stage (the
            // stage lights are custom uniforms), so the mic went black. Like the prefab rig, draw
            // the albedo unlit and slightly dimmed (reference: a pale grey metal microphone).
            const source = [mesh.material].flat()[0];
            mesh.material = new THREE.MeshBasicMaterial({
                map: source?.map || null, color: source?.map ? PROP_TINT : 0x444444,
                side: source?.side ?? THREE.FrontSide, transparent: !!source?.transparent,
            });
            mesh.material.userData.outlineParameters = { visible: false, keepAlive: true };
            mesh.visible = false;
            this.group.add(mesh);
            entry.meshes.push({ mesh, part, meshRest, rootRelative: rootPath && relative.startsWith(rootPath) });
        }
    }

    /**
     * `actors`: [{ slot, model, root: Matrix4 (actor root world: model facing and scale, no floor
     * travel), bones: { LeftHand, RightHand } }].
     */
    update(time, actors) {
        const meta = this.meta;
        const frame = Math.min(Math.max(Math.round(time * meta.fps), 0), meta.frames - 1);
        const base = frame * meta.stride;
        for (const entry of this.props) {
            const actor = actors.find(item => item.slot === entry.info.actor);
            const show = this.enabled && actor?.model?.visible !== false && entry.meshes.length > 0 && actor;
            if (!show) {
                for (const { mesh } of entry.meshes) mesh.visible = false;
                continue;
            }
            const v = this.samples;
            const o = base + entry.offset;
            let targetWeight = v[o];
            let fieldWeight = v[o + 1];
            // Field: actor root x FieldConstraint transform (metres in actor space).
            _m.compose(_p.set(v[o + 2], v[o + 3], v[o + 4]), _q.set(v[o + 5], v[o + 6], v[o + 7], v[o + 8]).normalize(), _s.set(1, 1, 1));
            _m.premultiply(actor.root);
            _m.decompose(_fieldPos, _fieldQuat, _s);
            const scale = _s.x;
            // Target: hand bone x attach offset.
            const bone = entry.info.bone ? actor.bones?.[entry.info.bone] : null;
            if (bone && targetWeight > 0) {
                bone.updateWorldMatrix(true, false);
                // Attach bone (*Hand1_I) under the hand: keyed by the body clip, else its rest offset.
                if (Number.isFinite(v[o + 9]) && Number.isFinite(v[o + 12])) {
                    _local.compose(_p.set(v[o + 9], v[o + 10], v[o + 11]), _q.set(v[o + 12], v[o + 13], v[o + 14], v[o + 15]).normalize(), _s.set(1, 1, 1));
                } else {
                    const offset = entry.info.offset || [0, 0, 0];
                    _local.makeTranslation(offset[0], offset[1], offset[2]);
                }
                _m.copy(bone.matrixWorld).multiply(_local);
                _m.decompose(_handPos, _handQuat, _s);
            } else {
                targetWeight = 0;
            }
            const total = targetWeight + fieldWeight;
            if (total <= 1e-5) fieldWeight = 1;
            const t = total > 1e-5 ? targetWeight / total : 0;
            _p.lerpVectors(_fieldPos, _handPos, t);
            _q.slerpQuaternions(_fieldQuat, _handQuat, t);
            const propWorld = _m.compose(_p, _q, _s.set(scale, scale, scale)).clone();
            // Moving parts, parents first (the list is sorted by path).
            entry.parts.forEach((part, index) => {
                const po = o + 16 + index * 7;
                if (Number.isFinite(v[po]) && Number.isFinite(v[po + 3])) {
                    _local.compose(_p.set(v[po], v[po + 1], v[po + 2]), _q.set(v[po + 3], v[po + 4], v[po + 5], v[po + 6]).normalize(), _s.set(1, 1, 1));
                } else {
                    _local.copy(part.restLocal);
                }
                const parentWorld = part.parent >= 0 ? entry.parts[part.parent].world : propWorld;
                part.world.multiplyMatrices(parentWorld, _local);
            });
            for (const item of entry.meshes) {
                const { mesh, part } = item;
                if (part >= 0) mesh.matrix.multiplyMatrices(entry.parts[part].world, entry.parts[part].restInverse);
                else mesh.matrix.multiplyMatrices(propWorld, entry.restRootInverse);
                mesh.matrix.multiply(item.meshRest);
                mesh.matrixWorldNeedsUpdate = true;
                mesh.visible = true;
            }
        }
    }
}
