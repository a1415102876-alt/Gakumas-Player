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
const _hand2Pos = new THREE.Vector3();
const _hand2Quat = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _local = new THREE.Matrix4();
const PROP_TINT = 0xa0a0a0;

const PROP_CANVAS_VERTEX = `
attribute vec2 uv1;
varying vec2 vUv;
varying vec2 vCanvasUv;
void main() {
    vUv = uv;
    vCanvasUv = uv1;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const PROP_CANVAS_FRAGMENT = `
uniform sampler2D gkMap;
uniform sampler2D gkDefMap;
uniform sampler2D gkCanvas;
uniform float gkHasMap;
uniform float gkHasDefMap;
uniform float gkCutoff;
uniform vec3 gkBase;
uniform vec3 gkEmission;
varying vec2 vUv;
varying vec2 vCanvasUv;
void main() {
    vec4 albedo = gkHasMap > 0.5 ? texture2D(gkMap, vUv) : vec4(1.0);
    if (albedo.a < gkCutoff) discard;
    float mask = gkHasDefMap > 0.5 ? max(texture2D(gkDefMap, vUv).g - 0.02, 0.0) : 1.0;
    vec3 canvas = texture2D(gkCanvas, vec2(vCanvasUv.x, 1.0 - vCanvasUv.y)).rgb;
    vec3 color = albedo.rgb * gkBase + gkEmission * canvas * mask;
    gl_FragColor = vec4(clamp(color, 0.0, 1000.0), 1.0);
}
`;

async function createPropMaterial(mesh, source, parser, monitorTexture) {
    const unity = source?.userData?.unity;
    if (unity?.shader === 'Environment/CanvasEmission' && monitorTexture && mesh.geometry?.attributes?.uv1) {
        const defIndex = unity.textures?._DefMap?.texture;
        const defMap = Number.isInteger(defIndex) && parser
            ? await parser.getDependency('texture', defIndex).catch(() => null)
            : null;
        const emission = unity.colors?._EmissionColor || [1, 1, 1];
        const base = new THREE.Color(source?.map ? PROP_TINT : 0x444444);
        const material = new THREE.ShaderMaterial({
            name: `${source?.name || 'prop-canvas-emission'} (actor prop canvas emission)`,
            vertexShader: PROP_CANVAS_VERTEX,
            fragmentShader: PROP_CANVAS_FRAGMENT,
            side: source?.side ?? THREE.FrontSide,
            uniforms: {
                gkMap: { value: source?.map || null },
                gkDefMap: { value: defMap },
                gkCanvas: { value: monitorTexture },
                gkHasMap: { value: source?.map ? 1 : 0 },
                gkHasDefMap: { value: defMap ? 1 : 0 },
                gkCutoff: { value: (unity.keywords || []).includes('_ALPHATEST_ON') ? (unity.floats?._Cutoff ?? 0.5) : 0 },
                gkBase: { value: new THREE.Vector3(base.r, base.g, base.b) },
                gkEmission: { value: new THREE.Vector3(...new THREE.Color().setRGB(emission[0], emission[1], emission[2], THREE.SRGBColorSpace).toArray()) },
            },
        });
        material.userData.outlineParameters = { visible: false, keepAlive: true };
        material.userData.gkCanvasEmission = true;
        return material;
    }
    const material = new THREE.MeshBasicMaterial({
        map: source?.map || null, color: source?.map ? PROP_TINT : 0x444444,
        side: source?.side ?? THREE.FrontSide, transparent: !!source?.transparent,
        alphaTest: source?.alphaTest || 0,
    });
    material.userData.outlineParameters = { visible: false, keepAlive: true };
    return material;
}

// Older atbm-001 exports baked the constant RightHand1_I angles in ZXY.
// Reinterpret only that exact grip at load time. The signs below already
// include the glTF X mirror; three.js uses intrinsic (reversed) order.
function repairLegacySpeakerGrip(info, samples, offset, stride) {
    if (info.prop !== 'Prop_Atbmspeaker' || info.target !== 'RightHand1_I' || !(stride >= 16)) return;
    const angles = [-73.335, 0.181, 100.365].map(THREE.MathUtils.degToRad);
    const legacy = new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles, 'YXZ'));
    const corrected = new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles, 'ZYX'));
    for (let i = offset + 12; i + 3 < samples.length; i += stride) {
        if (Math.abs(_q.fromArray(samples, i).normalize().dot(legacy)) > 1 - 1e-12) {
            corrected.toArray(samples, i);
        }
    }
}

export class LiveActorProps {
    constructor(meta, samples) {
        this.meta = meta;
        this.samples = samples;
        this.group = new THREE.Group();
        this.group.name = 'gakumas-live-actor-props';
        this.props = [];
        this.enabled = true;
    }

    static async load(baseUrl, metaUrl, { monitorTexture = null } = {}) {
        const meta = await (await fetch(baseUrl + metaUrl)).json();
        const folder = metaUrl.replace(/[^/]*$/, '');
        const buffer = await (await fetch(baseUrl + folder + meta.file)).arrayBuffer();
        const props = new LiveActorProps(meta, new Float32Array(buffer));
        const loader = new GLTFLoader();
        let offset = 0;
        for (const info of meta.props) {
            const entry = { info, offset, meshes: [] };
            repairLegacySpeakerGrip(info, props.samples, offset, meta.stride);
            offset += info.channels;
            props.props.push(entry);
            if (!info.glb) continue;
            try {
                const gltf = await loader.loadAsync(baseUrl + folder + info.glb);
                await props.attachMeshes(entry, gltf.scene, gltf.parser, monitorTexture);
            } catch (error) {
                console.warn('[GakumasLive] actor prop failed', info.glb, error);
            }
        }
        return props;
    }

    async attachMeshes(entry, scene, parser = null, monitorTexture = null) {
        const { info } = entry;
        const restRoot = new THREE.Matrix4().fromArray(info.restRoot || new THREE.Matrix4().elements);
        const rootPath = info.root.split('/').slice(1).join('/');
        // Part rest matrices (prop space) and their parent chain.
        entry.parts = info.parts.map((path, index) => {
            const rest = new THREE.Matrix4().fromArray(info.restParts[index] || restRoot.elements);
            let parent = -1;
            info.parts.forEach((other, j) => {
                if (other !== path && path.startsWith(`${other}/`) && (parent < 0 || other.length > info.parts[parent].length)) parent = j;
            });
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
        // Shared prop prefabs (e.g. mdl_prp_penlightset-env-00_penlightset containing both
        // Prop_Penlightleft and Prop_Penlightright) hold multiple props in one GLB. Keep only
        // the meshes under this entry's prop root when present.
        const matchingRoot = rootPath
            ? meshes.filter(mesh => {
                const rel = (mesh.userData?.unity?.path || '').split('/').slice(1).join('/');
                return rel === rootPath || rel.startsWith(`${rootPath}/`);
            })
            : [];
        const activeMeshes = matchingRoot.length ? matchingRoot : meshes;
        const hasSkinned = activeMeshes.some(mesh => mesh.isSkinnedMesh);
        if (hasSkinned) {
            entry.skinned = true;
            entry.sceneRoot = scene;
            scene.matrixAutoUpdate = false;
            scene.visible = false;
            this.group.add(scene);
            const nodeByName = new Map();
            scene.traverse(object => { if (object.name && !nodeByName.has(object.name)) nodeByName.set(object.name, object); });
            entry.partNodes = entry.parts.map(part => {
                const leaf = part.path.split('/').pop();
                return nodeByName.get(leaf) || null;
            });
            for (const mesh of activeMeshes) {
                mesh.removeFromParent();
                mesh.matrixAutoUpdate = false;
                mesh.matrix.identity();
                mesh.matrixWorld.identity();
                if (mesh.isSkinnedMesh) {
                    mesh.bindMode = 'detached';
                    mesh.bindMatrix.identity();
                    mesh.bindMatrixInverse.identity();
                }
                mesh.frustumCulled = false;
                mesh.userData.gkNoVelocity = true;
                const source = [mesh.material].flat()[0];
                mesh.material = await createPropMaterial(mesh, source, parser, monitorTexture);
                mesh.visible = false;
                this.group.add(mesh);
                entry.meshes.push({ mesh, part: -1, meshRest: new THREE.Matrix4(), rootRelative: true });
            }
            for (const node of entry.partNodes) {
                if (node) node.matrixAutoUpdate = false;
            }
            entry.restRoot = restRoot;
            return;
        }
        for (const mesh of activeMeshes) {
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
            mesh.material = await createPropMaterial(mesh, source, parser, monitorTexture);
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
                if (entry.skinned && entry.sceneRoot) entry.sceneRoot.visible = false;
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
            // Target: hand bone (or actor root for Reference*_I props like hkne-001's suitcase) x attach offset.
            const bone = entry.info.bone ? actor.bones?.[entry.info.bone] : null;
            const isRefTarget = !bone && /^Reference/i.test(entry.info.target || '');
            const hasKeyedTarget = Number.isFinite(v[o + 9]) && Number.isFinite(v[o + 12]);
            if (isRefTarget && hasKeyedTarget && targetWeight + fieldWeight <= 1e-5) {
                targetWeight = 1;
            }
            if ((bone || isRefTarget) && targetWeight > 0) {
                let baseMatrix = actor.root;
                if (bone) {
                    bone.updateWorldMatrix(true, false);
                    baseMatrix = bone.matrixWorld;
                }
                // Attach bone (*Hand1_I or Reference*_I): keyed by the body clip, else its rest offset.
                if (hasKeyedTarget) {
                    _local.compose(_p.set(v[o + 9], v[o + 10], v[o + 11]), _q.set(v[o + 12], v[o + 13], v[o + 14], v[o + 15]).normalize(), _s.set(1, 1, 1));
                } else {
                    const offset = entry.info.offset || [0, 0, 0];
                    _local.makeTranslation(offset[0], offset[1], offset[2]);
                }
                _m.copy(baseMatrix).multiply(_local);
                _m.decompose(_handPos, _handQuat, _s);
            } else {
                targetWeight = 0;
            }
            let target2Weight = 0;
            if (entry.info.target2 && Number.isInteger(entry.info.target2Offset)) {
                const t2o = o + entry.info.target2Offset;
                target2Weight = v[t2o] || 0;
                const bone2 = entry.info.bone2 ? actor.bones?.[entry.info.bone2] : null;
                const isRefTarget2 = !bone2 && /^Reference/i.test(entry.info.target2 || '');
                const hasKeyedT2 = Number.isFinite(v[t2o + 1]) && Number.isFinite(v[t2o + 4]);
                if ((bone2 || isRefTarget2) && target2Weight > 0) {
                    let baseMatrix2 = actor.root;
                    if (bone2) {
                        bone2.updateWorldMatrix(true, false);
                        baseMatrix2 = bone2.matrixWorld;
                    }
                    if (hasKeyedT2) {
                        _local.compose(_p.set(v[t2o + 1], v[t2o + 2], v[t2o + 3]), _q.set(v[t2o + 4], v[t2o + 5], v[t2o + 6], v[t2o + 7]).normalize(), _s.set(1, 1, 1));
                    } else {
                        const off2 = entry.info.offset2 || [0, 0, 0];
                        _local.makeTranslation(off2[0], off2[1], off2[2]);
                    }
                    _m.copy(baseMatrix2).multiply(_local);
                    _m.decompose(_hand2Pos, _hand2Quat, _s);
                } else {
                    target2Weight = 0;
                }
            }
            const handsWeight = targetWeight + target2Weight;
            if (target2Weight > 0) {
                if (targetWeight <= 1e-5) {
                    _handPos.copy(_hand2Pos);
                    _handQuat.copy(_hand2Quat);
                } else {
                    const h2 = target2Weight / handsWeight;
                    _handPos.lerp(_hand2Pos, h2);
                    _handQuat.slerp(_hand2Quat, h2);
                }
            }
            const total = handsWeight + fieldWeight;
            if (total <= 1e-5) fieldWeight = 1;
            const t = total > 1e-5 ? handsWeight / total : 0;
            _p.lerpVectors(_fieldPos, _handPos, t);
            _q.slerpQuaternions(_fieldQuat, _handQuat, t);
            const propWorld = _m.compose(_p, _q, _s.set(scale, scale, scale)).clone();
            if (entry.skinned && entry.sceneRoot) {
                entry.sceneRoot.visible = true;
                entry.sceneRoot.matrix.multiplyMatrices(propWorld, entry.restRootInverse);
                entry.sceneRoot.matrixWorldNeedsUpdate = true;
                // Propagate animated part channels (e.g. suitcase telescoping handle_2 -> handle_3)
                // in prop-local space onto the flattened GLB skeleton bones.
                entry.parts.forEach((part, index) => {
                    const po = o + 16 + index * 7;
                    if (Number.isFinite(v[po]) && Number.isFinite(v[po + 3])) {
                        _local.compose(_p.set(v[po], v[po + 1], v[po + 2]), _q.set(v[po + 3], v[po + 4], v[po + 5], v[po + 6]).normalize(), _s.set(1, 1, 1));
                    } else {
                        _local.copy(part.restLocal);
                    }
                    const parentMat = part.parent >= 0 ? entry.parts[part.parent].world : entry.restRoot;
                    part.world.multiplyMatrices(parentMat, _local);
                    const node = entry.partNodes?.[index];
                    if (node) {
                        node.matrix.copy(part.world);
                        node.matrixWorldNeedsUpdate = true;
                    }
                });
                entry.sceneRoot.updateMatrixWorld(true);
                for (const { mesh } of entry.meshes) mesh.visible = true;
                continue;
            }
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
