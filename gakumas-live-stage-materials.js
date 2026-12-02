// Stage-lit surfaces for live objects outside the exported stage: the moving prefab props
// (kllj-001's scissor lifts, whose tops are the stage floor when lowered) and the crowd.
// They take the stage's own environment material (GakumasSceneStage.environmentMaterial):
// real-time stage lights, light-probe SH sampled where they stand, reflection probes, fog and
// grade, so they sit in the same light as the floor and seats around them. Skinned meshes and
// the instanced crowd get their vertex position / normal patched in.
import * as THREE from 'three';
import { actorEnvironmentSample, selectReflectionProbe } from './gakumas-scene-core.js?v=20261201-actor-light-raw';

const VERTEX_PATCHES = [
    ['vGkPosition = (toScene * vec4(position, 1.0)).xyz;', 'vGkPosition = (toScene * vec4(gkObjectPosition, 1.0)).xyz;'],
    ['vGkNormal = mat3(toScene) * normal;', 'vGkNormal = mat3(toScene) * gkObjectNormal;'],
    ['vGkViewDepth = -(modelViewMatrix * vec4(position, 1.0)).z', 'vGkViewDepth = -(modelViewMatrix * vec4(gkObjectPosition, 1.0)).z'],
    ['gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);', 'gl_Position = projectionMatrix * modelViewMatrix * vec4(gkObjectPosition, 1.0);'],
];

const SKIN_BODY = `
    vec3 objectNormal = normal;
    vec3 transformed = position;
#ifdef USE_SKINNING
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <skinning_vertex>
#endif
    vec3 gkObjectPosition = transformed;
    vec3 gkObjectNormal = objectNormal;
`;

/** Replace the environment vertex shader's object-space position / normal. */
export function patchStageVertex(material, declarations, body, key) {
    let vertex = material.vertexShader.replace('void main() {', `${declarations}\nvoid main() {\n${body}`);
    for (const [from, to] of VERTEX_PATCHES) {
        if (!vertex.includes(from)) throw new Error(`stage vertex shader changed: ${from}`);
        vertex = vertex.replace(from, to);
    }
    material.vertexShader = vertex;
    const previous = material.customProgramCacheKey?.call(material) || '';
    material.customProgramCacheKey = () => `${previous}|${key}`;
    material.needsUpdate = true;
    return material;
}

/** Mean light-probe SH over `points` (e.g. every n-th crowd member), as [[r, g, b] x 9]. */
export function averageProbeSH(stage, points) {
    let sum = null;
    let count = 0;
    for (const point of points) {
        const sh = actorEnvironmentSample(stage, point)?.sh;
        if (!sh) continue;
        sum = sum || sh.map(() => [0, 0, 0]);
        sh.forEach((rgb, i) => { for (let k = 0; k < 3; k += 1) sum[i][k] += rgb[k]; });
        count += 1;
    }
    return count ? sum.map(rgb => rgb.map(value => value / count)) : null;
}

function sampleAt(stage, material, point, sh = null) {
    if (sh) {
        material.uniforms.gkSH.value = sh.map(rgb => new THREE.Vector3(rgb[0], rgb[1], rgb[2]));
        return;
    }
    const sample = point ? actorEnvironmentSample(stage, point) : null;
    if (sample?.sh) material.uniforms.gkSH.value = sample.sh.map(rgb => new THREE.Vector3(rgb[0], rgb[1], rgb[2]));
    if (sample?.occlusion?.length === 4) material.uniforms.gkProbeOcclusion.value.set(...sample.occlusion);
}

/**
 * Environment/Default meshes of the prefab objects listed in props.json `roots`.
 * Returns the number of meshes converted.
 */
export async function applyStageMaterialsToProps(stage, rig, roots = []) {
    if (!stage?.environmentMaterial || !rig?.prefab || !roots.length) return 0;
    const parser = rig.prefabParser;
    const inverse = new THREE.Matrix4();
    const center = new THREE.Vector3();
    const box = new THREE.Box3();
    const defMaps = new Map();
    const found = [];
    rig.prefab.traverse(object => {
        const path = object.userData?.unity?.path || object.parent?.userData?.unity?.path || '';
        const source = object.userData?.gkSourceMaterial;
        if (!object.isMesh || source?.userData?.unity?.shader !== 'Environment/Default') return;
        if (!roots.some(root => path === root || path.startsWith(`${root}/`))) return;
        found.push({ object, source });
    });
    rig.prefab.updateMatrixWorld(true);
    inverse.copy(rig.prefab.matrixWorld).invert();
    for (const { object, source } of found) {
        const unity = source.userData.unity;
        const defIndex = unity.textures?._DefMap?.texture;
        if (Number.isInteger(defIndex) && parser && !defMaps.has(defIndex)) {
            defMaps.set(defIndex, await parser.getDependency('texture', defIndex).catch(() => null));
        }
        if (!object.geometry.attributes.normal) object.geometry.computeVertexNormals();
        // Probe / SH at the mesh's rest centre in prefab (stage) space.
        object.geometry.computeBoundingBox();
        box.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld).applyMatrix4(inverse).getCenter(center);
        const point = center.toArray();
        const probe = stage.probes?.[selectReflectionProbe(stage.sidecar?.reflectionProbes || [], point)] || null;
        const material = stage.environmentMaterial(source, {}, null, { probe, defMap: defMaps.get(defIndex) || null, geometry: object.geometry });
        sampleAt(stage, material, point);
        if (object.isSkinnedMesh) patchStageVertex(material, '#include <skinning_pars_vertex>', SKIN_BODY, 'gakumas-live-skinned');
        object.material = material;
    }
    return found.length;
}

const toLinear = value => (value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));

/**
 * Crowd body material: the variant's albedo x _BaseColor (Campus/Crowd/Live) in the stage
 * light, with the crowd's bone palette, instancing and near-camera hiding.
 */
export function crowdStageMaterial(stage, { map, color = [1, 1, 1, 1], bones, boneCount, cameraLocal, hideRadius, point, sh = null }) {
    const source = {
        name: 'crowd-body',
        map: map || null,
        color: new THREE.Color(toLinear(color[0]), toLinear(color[1]), toLinear(color[2])),
        opacity: 1,
        side: THREE.DoubleSide,
        alphaTest: 0,
        transparent: false,
        depthWrite: true,
        normalMap: null,
        userData: { unity: { shader: 'Campus/Crowd/Live', floats: { _Metallic: 0, _Smoothness: 0.3 } } },
    };
    const material = stage.environmentMaterial(source, {}, null, {});
    sampleAt(stage, material, point, sh);
    material.uniforms.crowdBones = { value: bones };
    material.uniforms.crowdCameraLocal = { value: cameraLocal };
    material.uniforms.crowdHideRadius = { value: hideRadius };
    patchStageVertex(material,
        `uniform mat4 crowdBones[${boneCount}];\nuniform vec3 crowdCameraLocal;\nuniform float crowdHideRadius;\nattribute float crowdJoint;\nvarying float vCrowdNear;`,
        `    mat4 crowdBone = crowdBones[int(crowdJoint)];
#ifdef USE_INSTANCING
    mat4 crowdInstance = instanceMatrix;
    vCrowdNear = distance(crowdInstance[3].xyz, crowdCameraLocal) < crowdHideRadius ? 1.0 : 0.0;
#else
    // Not an audience instance. Never hide a regular mesh (the idol) with this radius.
    mat4 crowdInstance = mat4(1.0);
    vCrowdNear = 0.0;
#endif
    vec3 gkObjectPosition = (crowdInstance * (crowdBone * vec4(position, 1.0))).xyz;
    vec3 gkObjectNormal = mat3(crowdInstance) * (mat3(crowdBone) * normal);
`, 'gakumas-live-crowd-stage-v1');
    material.fragmentShader = material.fragmentShader.replace('void main() {', 'varying float vCrowdNear;\nvoid main() {\n    if (vCrowdNear > 0.5) discard;');
    return material;
}
