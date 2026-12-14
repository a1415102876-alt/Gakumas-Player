// Gakumas live lighting rig on the web stage: moving heads (pan / tilt joints), their
// volumetric beams (VLB.VolumetricLightBeamSD), lens glow and flares, driven by
// EquipmentTimeline (gakumas-live-equipment-core.js).
//
// Everything lives under one group parented to the stage's scene root, so all positions
// are the converter's glTF-space metres (Unity with X mirrored) and the stage layout and
// 12.5 units-per-metre scale come from the root.
import * as THREE from 'three';
import { bindFixtureLenses, lensStreakCompression } from './gakumas-live-lenses.js?v=20261212-lens-v1';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EquipmentTimeline, S, STREAM_STRIDE } from './gakumas-live-equipment-core.js?v=20261202-lasers';

const BEAM_VERTEX = /* glsl */`
uniform float uLength;
uniform float uR0;
uniform float uR1;
varying vec3 vViewPos;
varying vec3 vViewNormal;
varying float vZ;
varying vec3 vLocal;
void main() {
    float r = mix(uR0, uR1, position.z);
    vec3 p = vec3(position.xy * r, position.z * uLength);
    vec3 n = normalize(vec3(position.xy, -(uR1 - uR0) / max(uLength, 1e-4)));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vViewPos = mv.xyz;
    vViewNormal = normalize(normalMatrix * n);
    vZ = position.z;
    vLocal = p;
    gl_Position = projectionMatrix * mv;
}`;

const BEAM_FRAGMENT = /* glsl */`
uniform vec3 uColor;
uniform float uFresnelPow;
uniform float uQuad;
uniform float uInside;
uniform float uOutside;
uniform float uClip;
// VLB 3D noise: x = noiseIntensity, y = scale (1/m), z = time; intensity *= mix(1, noise, x).
uniform vec3 uNoise;
// VLB depthBlendDistance against the scene: previous frame's linear eye depth (world units),
// xy = 1 / render target size, z = blend distance (world units), w = enabled.
uniform sampler2D uSceneDepth;
uniform vec4 uDepthParams;
uniform float uDepthBlend;
varying vec3 vViewPos;
varying vec3 vViewNormal;
varying float vZ;
varying vec3 vLocal;
float gkBeamHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float gkBeamNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(gkBeamHash(i), gkBeamHash(i + vec3(1, 0, 0)), f.x),
                   mix(gkBeamHash(i + vec3(0, 1, 0)), gkBeamHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(gkBeamHash(i + vec3(0, 0, 1)), gkBeamHash(i + vec3(1, 0, 1)), f.x),
                   mix(gkBeamHash(i + vec3(0, 1, 1)), gkBeamHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
    // Guard every normalisation and the output: the stage renders into a half-float
    // target with TAA, so one NaN / Inf pixel would be smeared through the history.
    float viewLength = max(length(vViewPos), 1e-4);
    vec3 V = -vViewPos / viewLength;
    vec3 N = vViewNormal / max(length(vViewNormal), 1e-4);
    float facing = clamp(abs(dot(N, V)), 0.0, 1.0);
    float side = exp2(uFresnelPow * log2(max(facing, 1e-4)));
    // VLB ComputeAttenuation: smoothstep linear vs. Unity quadratic, faded to 0 near the end.
    float d = clamp(vZ, 0.0, 1.0);
    float attLinear = smoothstep(0.0, 1.0, 1.0 - d);
    float fadeEnd = 1.0 - smoothstep(0.8, 1.0, d);
    float attQuad = fadeEnd / (1.0 + 25.0 * d * d);
    float att = mix(attLinear, attQuad, uQuad);
    float near = smoothstep(0.0, uClip, -vViewPos.z);
    float inten = gl_FrontFacing ? uOutside : uInside;
    float noise = 1.0;
    if (uNoise.x > 0.0) {
        vec3 q = vLocal * uNoise.y + vec3(0.07, 0.18, 0.05) * uNoise.z;
        float n = 0.65 * gkBeamNoise(q) + 0.35 * gkBeamNoise(q * 2.03 + 17.0);
        noise = mix(1.0, n, clamp(uNoise.x, 0.0, 1.0));
    }
    float depthFade = 1.0;
    if (uDepthParams.w > 0.5 && uDepthBlend > 0.0) {
        float sceneDepth = texture2D(uSceneDepth, gl_FragCoord.xy * uDepthParams.xy).r;
        depthFade = clamp((sceneDepth - (-vViewPos.z)) / uDepthBlend, 0.0, 1.0);
    }
    vec3 color = uColor * (side * att * near * inten * noise * depthFade);
    color = clamp(color, vec3(0.0), vec3(32.0));
    if (any(isnan(color)) || any(isinf(color))) color = vec3(0.0);
    gl_FragColor = vec4(color, 0.0);
}`;

function radialTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.15, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(0.45, 'rgba(255,255,255,0.12)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

// ProFlare: every flare is a set of screen-space elements cut from one atlas (equipment.json
// flareAtlas: sprite name -> Unity UV rect), drawn additively. Element height as a share of the
// screen height = FLARE_SIZE x GlobalScale x flare transform scale x element Scale.
// LiveLightBasic.OnApply sets the selected flare's transform localScale to the clip's flareScale
// (it replaces the prefab scale, e.g. lightpar-O0 SimpleFlare 3, fktn lightpar-M 0.5 -> 0.8) and
// its GlobalTintColor to colour x intensity. ProFlare's own canvas units are not recovered (the
// game renders flares in a compute pass); FLARE_SIZE is matched to the reference video (fktn-001
// 38.3 s back PAR stars; halved from 0.0016 when the prefab scale stopped multiplying in).
const FLARE_SIZE = 0.0008;
// Overall flare brightness on top of ProFlare's own. Below the old 0.8 star match so HDR bloom
// expands cores less; atlas element shapes are unchanged.
const FLARE_GAIN = 0.5;
// Soft *source* occlusion (ProFlare-style): fade the whole flare from a multi-tap depth sample at
// the lens. Do not cut sprites per fragment — that hollowed the atlas shapes. Authored live
// fixtures usually leave RaycastPhysics / pixelBasedOcclusion off; this is the depth stand-in.
const FLARE_OCC_RADIUS_UV = 0.014;
const FLARE_OCC_BLEND = 1.0;
const FLARE_OCC_BIAS = 0.35;
const MAX_FLARE_ELEMENTS = 8;

// Unity converts gamma colours set on materials/lights to linear; HDR values keep the curve.
const toLinear = c => (c <= 0 ? 0 : c <= 0.04045 ? c / 12.92 : c <= 1 ? Math.pow((c + 0.055) / 1.055, 2.4) : Math.pow(c, 2.2));
const matrix = array => new THREE.Matrix4().fromArray(array);
// Lasers (Campus/LaserShader, additive): strip atlas x vertex colour (colour x intensity).
const MAX_LASER_BEAMS = 16;
const LASER_GAIN = 1;
const LASER_VERTEX = `
varying vec2 vUv;
varying vec3 vColor;
void main() {
    vUv = uv;
    vColor = color;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const LASER_FRAGMENT = `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uGain;
varying vec2 vUv;
varying vec3 vColor;
void main() {
    vec3 strip = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : vec3(1.0 - abs(fract(vUv.x * 4.0) * 2.0 - 1.0));
    gl_FragColor = vec4(vColor * strip * uGain, 0.0);
}
`;
const _laserOrigin = new THREE.Vector3();
const _laserEnd = new THREE.Vector3();
const _laserDir = new THREE.Vector3();
const _laserSide = new THREE.Vector3();
const _laserCamera = new THREE.Vector3();
const _laserInverse = new THREE.Matrix4();
const _laserRoll = new THREE.Matrix4();
// Add colour only: the stage composites with alpha, so additive parts must leave it untouched.
const ADD_COLOR = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
// Same for textured glows, weighted by the texture's alpha.
const ADD_TEXTURE = { ...ADD_COLOR, blendSrc: THREE.SrcAlphaFactor };

/** Screen-space ProFlare sprite: depthTest off; whole-flare soft fade from lens visibility. */
function createFlareMaterial(map, sharedDepth, occlusion) {
    const material = new THREE.SpriteMaterial({
        map, ...ADD_COLOR, sizeAttenuation: false, depthTest: false,
    });
    const uniforms = {
        uSceneDepth: sharedDepth.uSceneDepth,
        uDepthParams: sharedDepth.uDepthParams,
        uLensUv: occlusion.uLensUv,
        uLensDepth: occlusion.uLensDepth,
        uOccRadius: occlusion.uOccRadius,
        uOccBlend: occlusion.uOccBlend,
        uOccBias: occlusion.uOccBias,
    };
    material.userData.flareOcclusion = uniforms;
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
uniform sampler2D uSceneDepth;
uniform vec4 uDepthParams;
uniform vec2 uLensUv;
uniform float uLensDepth;
uniform float uOccRadius;
uniform float uOccBlend;
uniform float uOccBias;`)
            .replace(
                'outgoingLight = diffuseColor.rgb;',
                `float gkFlareVis = 1.0;
if (uDepthParams.w > 0.5) {
\tfloat vis = 0.0;
\tvec2 tap[9];
\ttap[0] = vec2(0.0);
\ttap[1] = vec2(1.0, 0.0); tap[2] = vec2(-1.0, 0.0);
\ttap[3] = vec2(0.0, 1.0); tap[4] = vec2(0.0, -1.0);
\ttap[5] = vec2(0.707, 0.707); tap[6] = vec2(-0.707, 0.707);
\ttap[7] = vec2(0.707, -0.707); tap[8] = vec2(-0.707, -0.707);
\tfor (int i = 0; i < 9; i++) {
\t\tfloat sceneDepth = texture2D(uSceneDepth, clamp(uLensUv + tap[i] * uOccRadius, 0.0, 1.0)).r;
\t\tvis += smoothstep(uLensDepth - uOccBlend, uLensDepth + uOccBias, sceneDepth);
\t}
\tgkFlareVis = vis / 9.0;
}
outgoingLight = diffuseColor.rgb * gkFlareVis;`
            );
    };
    material.customProgramCacheKey = () => 'gk-proflare-source-occ-v1';
    return material;
}

export class LiveEquipmentRig {
    /** `baseUrl`: the live folder (flare atlas texture). */
    constructor({ data, units = 12.5, baseUrl = '' }) {
        this.data = data;
        this.baseUrl = baseUrl;
        this.units = units;
        this.timeline = new EquipmentTimeline(data);
        this.group = new THREE.Group();
        this.group.name = 'gakumas-live-equipment';
        this.prefab = null;
        this.flareTexture = radialTexture();
        this.glowScale = new THREE.Vector3(0.14, 0.14, 0.14);
        this.flareAtlas = null;
        this.flareSprites = new Map();
        this.flareSize = FLARE_SIZE;
        this.flareGain = FLARE_GAIN;
        const atlas = data.flareAtlas;
        if (atlas?.file) {
            // Linear like the game's atlas import: an sRGB decode crushes the thin rays (0.3 -> 0.07)
            // under the soft glow elements, and the stars read as haze.
            this.flareAtlas = new THREE.TextureLoader().load(baseUrl + atlas.file);
            this.flareAtlas.colorSpace = THREE.NoColorSpace;
        }
        this.lights = [];
        this.decoBeams = [];
        this.lasers = null;
        const laserMaterial = data.laserMaterial;
        if (laserMaterial?.map) {
            this.laserMap = new THREE.TextureLoader().load(baseUrl + laserMaterial.map);
            this.laserMap.colorSpace = THREE.SRGBColorSpace;
            this.laserMap.wrapS = THREE.RepeatWrapping;
        }
        this.scratch = { h: new THREE.Matrix4(), v: new THREE.Matrix4(), d: new THREE.Matrix4(), q: new THREE.Quaternion(),
            lens: new THREE.Vector3(), axis: new THREE.Vector3(), toCamera: new THREE.Vector3() };
        this.enabled = { beams: true, flares: true, prefab: true };
        // Shared by every beam: the scene depth copy and the noise clock.
        this.beamShared = {
            uSceneDepth: { value: null },
            uDepthParams: { value: new THREE.Vector4(0, 0, 0, 0) },
        };
        this.noiseTime = 0;
        this.noiseUniforms = [];
    }

    async loadPrefab(url) {
        const gltf = await new GLTFLoader().loadAsync(url);
        this.prefabParser = gltf.parser;
        this.prefab = gltf.scene;
        this.prefab.name = 'gakumas-live-prefab';
        this.prefab.traverse(object => {
            if (!object.isMesh) return;
            const material = object.material;
            // Keep the source material: screens (Environment/CanvasMonitor) get the monitor canvas.
            object.userData.gkSourceMaterial = material;
            // The rig is not lightmapped and the web stage has no matching real lights, so lit
            // materials go black: draw its albedo unlit and dimmed, like the dark painted metal
            // of the game's rig under stage light.
            object.material = new THREE.MeshBasicMaterial({
                map: material?.map || null, color: material?.map ? 0x6e6e6e : 0x2a2a2a, side: material?.side ?? THREE.FrontSide,
            });
            object.matrixAutoUpdate = false;
            object.updateMatrix();
            // Skinned bounds come from the bind pose; the joints move them.
            if (object.isSkinnedMesh) object.frustumCulled = false;
        });
        this.lensColors = await bindFixtureLenses(this.prefab, gltf.parser, this.data.fixtures);
        this.group.add(this.prefab);
        return this.prefab;
    }

    /** Per-beam VLB noise and depth-blend uniforms (shared depth texture and size). */
    beamUniforms(beam) {
        const noise = { value: new THREE.Vector3(beam.noiseIntensity ?? 0, 0.5, 0) };
        this.noiseUniforms.push(noise);
        return {
            uNoise: noise,
            uDepthBlend: { value: (beam.depthBlendDistance ?? 2) * this.units },
            uSceneDepth: this.beamShared.uSceneDepth,
            uDepthParams: this.beamShared.uDepthParams,
        };
    }

    /** Linear eye depth of the scene (world units) for VLB depth blending; null disables it. */
    setSceneDepth(texture, width, height) {
        this.beamShared.uSceneDepth.value = texture;
        this.beamShared.uDepthParams.value.set(width ? 1 / width : 0, height ? 1 / height : 0, 0, texture ? 1 : 0);
    }

    build() {
        const byPath = new Map();
        this.prefab?.traverse(object => {
            const path = object.userData?.unity?.path;
            if (path && object.isMesh) {
                if (!byPath.has(path)) byPath.set(path, []);
                byPath.get(path).push(object);
            }
        });
        const meshPaths = [...byPath.keys()];
        const cylinder = new THREE.CylinderGeometry(1, 1, 1, 24, 6, true);
        // Cylinder along Y centred at 0 -> unit cone frame along +Z from 0 to 1.
        cylinder.rotateX(Math.PI / 2);
        cylinder.translate(0, 0, 0.5);
        const disc = new THREE.CircleGeometry(1, 24);
        this.fixturesByPath = new Map();
        this.data.fixtures.forEach((fixture, index) => {
            if ((fixture.type !== 'light' && fixture.type !== 'laser') || !fixture.joints?.horizontal) return;
            const entry = { index, fixture, parts: [], vDelta: new THREE.Matrix4(), spot: fixture.beam?.spotAngle ?? 30, range: fixture.beam?.fallOffEnd ?? 8, fresnel: fixture.beam?.fresnelPow ?? 8 };
            if (fixture.path) this.fixturesByPath.set(fixture.path, entry);
            for (const name of ['horizontal', 'vertical']) {
                const joint = fixture.joints[name];
                if (!joint) continue;
                entry[name] = {
                    parentWorld: matrix(joint.parentWorld),
                    rest: matrix(joint.world),
                    restInverse: matrix(joint.world).invert(),
                    position: new THREE.Vector3().fromArray(joint.position),
                    restRotation: new THREE.Quaternion().fromArray(joint.rotation),
                    scale: new THREE.Vector3().fromArray(joint.scale),
                };
            }
            const vPath = fixture.joints.vertical?.path;
            const hPath = fixture.joints.horizontal.path;
            for (const path of meshPaths) {
                const joint = vPath && path.startsWith(`${vPath}/`) ? 'vertical' : path.startsWith(`${hPath}/`) ? 'horizontal' : null;
                if (!joint) continue;
                for (const object of byPath.get(path)) entry.parts.push({ object, joint, rest: object.matrix.clone() });
            }
            if (fixture.beam) {
                const b = fixture.beam;
                const material = new THREE.ShaderMaterial({
                    vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT,
                    uniforms: {
                        uLength: { value: b.fallOffEnd }, uR0: { value: b.coneRadiusStart }, uR1: { value: b.coneRadiusStart },
                        uColor: { value: new THREE.Color(0, 0, 0) }, uFresnelPow: { value: b.fresnelPow },
                        uQuad: { value: b.attenuationEquation === 0 ? 0 : b.attenuationEquation === 1 ? 1 : b.attenuationCustomBlending },
                        uInside: { value: b.intensityInside * b.intensityMultiplier }, uOutside: { value: b.intensityOutside * b.intensityMultiplier },
                        uClip: { value: (b.cameraClippingDistance || 0.5) * this.units },
                        ...this.beamUniforms(b),
                    },
                    ...ADD_COLOR, side: THREE.DoubleSide,
                });
                const beam = new THREE.Mesh(cylinder, material);
                beam.matrixAutoUpdate = false;
                beam.frustumCulled = false;
                beam.renderOrder = 10;
                beam.userData.gkNoVelocity = true;
                beam.name = `beam ${fixture.path}`;
                entry.beam = beam;
                entry.beamRest = matrix(b.world);
                this.group.add(beam);
                entry.lensColor = this.lensColors?.get(fixture.renderer);
                if (!entry.lensColor) {
                    const glow = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({
                        map: this.flareTexture, ...ADD_TEXTURE, side: THREE.DoubleSide,
                    }));
                    glow.matrixAutoUpdate = false;
                    glow.renderOrder = 11;
                    glow.userData.gkNoVelocity = true;
                    entry.glow = glow;
                    this.group.add(glow);
                }
                // ProFlare draws its flares in screen space as an overlay: they keep their size
                // with distance and are not cut per pixel by nearer geometry. A depth-tested
                // screen-sized sprite at the lamp's depth gets hard edges from every nearer stand.
                // Soft-occlude the whole flare from lens visibility instead (shared per lamp).
                const count = Math.min(MAX_FLARE_ELEMENTS, Math.max(0, ...(fixture.flares || []).map(f => f?.elements?.length || 0)));
                entry.flareOcclusion = {
                    uLensUv: { value: new THREE.Vector2(0.5, 0.5) },
                    uLensDepth: { value: 0 },
                    uOccRadius: { value: FLARE_OCC_RADIUS_UV },
                    uOccBlend: { value: FLARE_OCC_BLEND * this.units },
                    uOccBias: { value: FLARE_OCC_BIAS * this.units },
                };
                entry.flareElements = [];
                for (let i = 0; i < count; i += 1) {
                    const sprite = new THREE.Sprite(createFlareMaterial(this.flareTexture, this.beamShared, entry.flareOcclusion));
                    sprite.renderOrder = 12;
                    sprite.visible = false;
                    sprite.userData.gkNoVelocity = true;
                    entry.flareElements.push(sprite);
                    this.group.add(sprite);
                }
            }
            if (fixture.type === 'laser' && fixture.laser?.renderer) {
                entry.laser = fixture.laser;
                entry.laserRest = matrix(fixture.laser.renderer.world);
            }
            this.lights.push(entry);
        });
        this.buildLasers();
        // The idol's OutlineEffect draws every mesh in the scene again as an inflated black
        // shell with its own shader; the rig has no outlines in the game, and the beams'
        // raw cylinders would show up as black crescents.
        this.group.traverse(object => {
            for (const material of [object.material].flat().filter(Boolean)) {
                material.userData.outlineParameters = { visible: false, keepAlive: true };
            }
        });
        return this;
    }

    setDecoTimeline(timeline) {
        const cylinder = new THREE.CylinderGeometry(1, 1, 1, 24, 6, true);
        cylinder.rotateX(Math.PI / 2);
        cylinder.translate(0, 0, 0.5);
        for (const track of timeline?.tracks || []) {
            if (!track.beam?.world) continue;
            const beam = track.beam;
            const material = new THREE.ShaderMaterial({
                vertexShader: BEAM_VERTEX,
                fragmentShader: BEAM_FRAGMENT,
                uniforms: {
                    uLength: { value: beam.fallOffEnd },
                    uR0: { value: beam.coneRadiusStart },
                    uR1: { value: beam.coneRadiusStart + Math.tan(THREE.MathUtils.degToRad(beam.spotAngle) / 2) * beam.fallOffEnd },
                    uColor: { value: new THREE.Color(0, 0, 0) },
                    uFresnelPow: { value: Math.max(beam.fresnelPow, 0.01) },
                    uQuad: { value: beam.attenuationEquation === 0 ? 0 : 1 },
                    uInside: { value: 0 },
                    uOutside: { value: 0 },
                    uClip: { value: (beam.cameraClippingDistance || 0.5) * this.units },
                    // Deco VLBs: noiseIntensity 1, depthBlendDistance 2 (older deco.json lacks them).
                    ...this.beamUniforms({ noiseIntensity: beam.noiseIntensity ?? 1, depthBlendDistance: beam.depthBlendDistance ?? 2 }),
                },
                ...ADD_COLOR,
                side: THREE.DoubleSide,
            });
            material.userData.outlineParameters = { visible: false, keepAlive: true };
            const mesh = new THREE.Mesh(cylinder, material);
            mesh.matrixAutoUpdate = false;
            mesh.matrix.fromArray(beam.world);
            mesh.matrixWorldNeedsUpdate = true;
            mesh.frustumCulled = false;
            mesh.renderOrder = 10;
            mesh.userData.gkNoVelocity = true;
            mesh.name = `deco ${track.path}`;
            this.group.add(mesh);
            this.decoBeams.push({ track, mesh });
        }
    }

    /**
     * Animated props (props.json / props.bin from props.py): baked world matrices of the
     * animated transforms. Each prefab mesh follows the deepest animated node above it; nodes
     * that share a path (four identical cranes) are told apart by the nearest rest position.
     */
    setProps(data, samples) {
        this.props = null;
        if (!this.prefab || !data?.nodes?.length || !samples?.length) return 0;
        const nodes = data.nodes.map(node => ({
            path: node.path,
            restInverse: new THREE.Matrix4().fromArray(node.restWorld).invert(),
            restPosition: new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(node.restWorld)),
            world: new THREE.Matrix4(),
            delta: new THREE.Matrix4(),
        }));
        const parts = [];
        const position = new THREE.Vector3();
        // Objects carrying a Unity path: meshes, and the groups GLTFLoader makes for multi-
        // material meshes (their primitives are unpathed children with identity transforms).
        this.prefab.traverse(object => {
            const path = object.userData?.unity?.path || '';
            // Joint nodes of skinned props (kllj-001 scissor-lift arms) move like meshes; the
            // SkinnedMesh follows them.
            if (!path || !(object.isMesh || object.isBone || object.children.some(child => child.isMesh && !child.userData?.unity?.path))) return;
            if (!object.isMesh) {
                object.updateMatrix();
                object.matrixAutoUpdate = false;
            }
            let best = null;
            let bestDepth = -1;
            let bestDistance = Infinity;
            position.setFromMatrixPosition(object.matrix);
            nodes.forEach((node, index) => {
                if (path !== node.path && !path.startsWith(`${node.path}/`)) return;
                const depth = node.path.length;
                const distance = position.distanceTo(node.restPosition);
                if (depth > bestDepth || (depth === bestDepth && distance < bestDistance)) {
                    best = index; bestDepth = depth; bestDistance = distance;
                }
            });
            if (best != null) parts.push({ object, node: best, rest: object.matrix.clone() });
        });
        this.props = { data, samples, nodes, parts };
        return parts.length;
    }

    updateProps(time) {
        const props = this.props;
        if (!props) return;
        const { data, samples, nodes } = props;
        const n = nodes.length;
        const f = Math.min(Math.max(time * data.fps, 0), data.frames - 1);
        const f0 = Math.min(Math.floor(f), data.frames - 2);
        const a = Math.max(0, f - f0);
        // Matrices interpolate element-wise between the 30 fps samples (small steps).
        nodes.forEach((node, index) => {
            const e = node.world.elements;
            const o0 = (f0 * n + index) * 16;
            const o1 = o0 + n * 16;
            for (let k = 0; k < 16; k += 1) e[k] = samples[o0 + k] + (samples[o1 + k] - samples[o0 + k]) * a;
            node.delta.multiplyMatrices(node.world, node.restInverse);
        });
        for (const part of props.parts) {
            part.object.matrix.multiplyMatrices(nodes[part.node].delta, part.rest);
            part.object.matrixWorldNeedsUpdate = true;
        }
    }

    /** Prefab meshes whose source material is Environment/CanvasMonitor, with their LED map. */
    async canvasScreens() {
        const found = [];
        if (!this.prefab) return found;
        const meshes = [];
        this.prefab.traverse(object => {
            const source = object.userData?.gkSourceMaterial;
            if (object.isMesh && source?.userData?.unity?.shader === 'Environment/CanvasMonitor') meshes.push(object);
        });
        for (const object of meshes) {
            const unity = object.userData.gkSourceMaterial.userData.unity;
            const index = unity.textures?._LEDMap?.texture;
            const led = Number.isInteger(index) && this.prefabParser ? await this.prefabParser.getDependency('texture', index) : null;
            found.push({ object, unity, led });
        }
        return found;
    }

    updateDeco(time, timeline) {
        for (const { track, mesh } of this.decoBeams) {
            const sample = timeline?.evaluateTrack(track.path, time);
            const uniforms = mesh.material.uniforms;
            const intensity = sample?.intensity || 0;
            mesh.visible = intensity > 0.004 && this.enabled.beams;
            uniforms.uInside.value = intensity;
            uniforms.uOutside.value = intensity;
            if (sample) {
                uniforms.uColor.value.setRGB(toLinear(sample.color[0]), toLinear(sample.color[1]), toLinear(sample.color[2]));
            }
        }
    }

    /** Texture for one atlas sprite (shares the atlas image, own UV offset / repeat). */
    flareSprite(name) {
        if (!this.flareAtlas) return this.flareTexture;
        let texture = this.flareSprites.get(name);
        if (!texture) {
            const rect = this.data.flareAtlas.sprites?.[name];
            if (!rect) return null;
            texture = this.flareAtlas.clone();
            texture.offset.set(rect[0], rect[1]);
            texture.repeat.set(rect[2], rect[3]);
            // Elements keep the sprite's shape: width = size, height = size x rect aspect.
            texture.userData.aspect = rect[2] > 0 ? rect[3] / rect[2] : 1;
            this.flareSprites.set(name, texture);
        }
        return texture;
    }

    /**
     * ProFlare for one fixture: every visible element at the lens (position -1) or along the
     * line through the screen centre, rotated by its angle, tinted by the lamp colour x element
     * tint x Brightness x GlobalBrightness. Distance scale / fade over GlobalMaxDistance and the
     * angle fade (lens axis vs camera, maxAngle) follow ProFlare's options.
     */
    updateFlare(entry, flare, flareScale, beamWorld, camera, [r, g, b]) {
        const sprites = entry.flareElements || [];
        let shown = 0;
        if (flare && flareScale > 0 && camera && this.group.parent) {
            const parent = this.group.parent.matrixWorld;
            const lens = this.scratch.lens.set(0, 0, 0).applyMatrix4(beamWorld).applyMatrix4(parent);
            const axis = this.scratch.axis.set(0, 0, 1).transformDirection(beamWorld).transformDirection(parent);
            const toCamera = this.scratch.toCamera.copy(camera.position).sub(lens);
            const distance = toCamera.length() / this.units;
            toCamera.normalize();
            const angle = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(axis.dot(toCamera), -1, 1)));
            let brightness = (flare.globalBrightness ?? 1) * this.flareGain;
            let scale = this.flareSize * (flare.globalScale ?? 100) * (flare.multiplyScale === false ? 1 : flareScale);
            const near = THREE.MathUtils.clamp(1 - distance / (flare.maxDistance || 150), 0, 1);
            if (flare.useDistanceScale) scale *= near;
            if (flare.useDistanceFade) brightness *= near;
            const angleFade = THREE.MathUtils.clamp(1 - angle / (flare.maxAngle || 90), 0, 1);
            if (flare.useAngleBrightness !== false) brightness *= angleFade;
            if (flare.useAngleScale) scale *= angleFade;
            // Lens position in NDC; elements off the lens sit at NDC x -position.
            const ndc = this.scratch.ndc || (this.scratch.ndc = new THREE.Vector3());
            ndc.copy(lens).project(camera);
            const inFront = ndc.z < 1 && Math.abs(ndc.x) < 1.2 && Math.abs(ndc.y) < 1.2;
            // Whole-flare source occlusion: multi-tap scene depth at the lens UV (same buffer as
            // VLB). Brightness scales; atlas shapes stay intact.
            const occ = entry.flareOcclusion;
            if (occ) {
                camera.updateMatrixWorld();
                const lensView = this.scratch.lensView || (this.scratch.lensView = new THREE.Vector3());
                lensView.copy(lens).applyMatrix4(camera.matrixWorldInverse);
                occ.uLensUv.value.set(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5);
                occ.uLensDepth.value = -lensView.z;
            }
            // sizeAttenuation off: sprite height in NDC = scale x projection[1][1]; NDC height is 2.
            const toNdc = 2 / camera.projectionMatrix.elements[5];
            const inverse = this.scratch.groupInverse || (this.scratch.groupInverse = new THREE.Matrix4());
            inverse.copy(this.group.matrixWorld).invert();
            if (inFront && brightness > 1e-3 && scale > 0) {
                // ProFlare passes its tint as vertex colours, which Unity does not linearise.
                const colour = [r, g, b];
                const point = this.scratch.flarePoint || (this.scratch.flarePoint = new THREE.Vector3());
                for (const element of flare.elements || []) {
                    if (shown >= sprites.length) break;
                    // Data converted before the atlas export (no equipment.json flareAtlas): the
                    // fallback is a filled radial glow, so stacking every element at its full size
                    // becomes a screen-wide white disc. Draw one small glow instead.
                    if (!this.flareAtlas && shown > 0) break;
                    if (element.visible === false) continue;
                    const map = this.flareSprite(element.sprite);
                    if (!map) continue;
                    const tint = element.tint || [1, 1, 1, 1];
                    const aspect = map.userData.aspect ?? 1;
                    const compression = entry.lensColor && this.flareAtlas ? lensStreakCompression(element.sprite, aspect) : 1;
                    // Concentrate the streak's light, capping the gain where several lamps overlap.
                    const gain = brightness * (element.brightness ?? 1) * (tint[3] ?? 1) * Math.min(compression, 5);
                    if (gain <= 1e-4) continue;
                    const sprite = sprites[shown++];
                    if (sprite.material.map !== map) {
                        sprite.material.map = map;
                        sprite.material.needsUpdate = true;
                    }
                    const position = element.position ?? -1;
                    point.set(ndc.x * -position, ndc.y * -position, ndc.z).unproject(camera).applyMatrix4(inverse);
                    sprite.position.copy(point);
                    const size = scale * (element.scale ?? 1) * toNdc * (this.flareAtlas ? 1 : 0.25);
                    const [ax, ay] = element.anamorphic || [0, 0];
                    sprite.scale.set(size * (1 + ax), size * aspect * (1 + ay) / compression, 1);
                    sprite.material.rotation = THREE.MathUtils.degToRad(element.angle || 0);
                    sprite.material.color.setRGB(colour[0] * tint[0] * gain, colour[1] * tint[1] * gain, colour[2] * tint[2] * gain);
                    sprite.visible = true;
                }
            }
        }
        for (let i = shown; i < sprites.length; i += 1) sprites[i].visible = false;
    }

    /** One dynamic mesh for every laser beam (camera-facing strips, rebuilt per frame). */
    buildLasers() {
        const entries = this.lights.filter(entry => entry.laser);
        if (!entries.length) return;
        const maxBeams = entries.length * MAX_LASER_BEAMS;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxBeams * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
        geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(maxBeams * 4 * 2), 2).setUsage(THREE.DynamicDrawUsage));
        geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(maxBeams * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
        const index = new Uint32Array(maxBeams * 6);
        for (let i = 0; i < maxBeams; i += 1) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        geometry.setDrawRange(0, 0);
        const material = new THREE.ShaderMaterial({
            vertexShader: LASER_VERTEX, fragmentShader: LASER_FRAGMENT,
            uniforms: { uMap: { value: this.laserMap || null }, uHasMap: { value: this.laserMap ? 1 : 0 }, uGain: { value: LASER_GAIN } },
            ...ADD_COLOR, side: THREE.DoubleSide, toneMapped: false, vertexColors: true,
        });
        material.userData.outlineParameters = { visible: false, keepAlive: true };
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = 'gakumas-live-lasers';
        mesh.frustumCulled = false;
        mesh.renderOrder = 10;
        mesh.userData.gkNoVelocity = true;
        this.group.add(mesh);
        this.lasers = { mesh, geometry, beams: 0 };
    }

    /**
     * LiveLaser.OnApply + LaserVertexJob.UpdatePlane for one fixture: `count` beams fanned over
     * `angle` degrees about the renderer's Y (roll v2 x 360 deg about its Z), each a strip along
     * +Z `length` long and radius x 20 half-wide turned to the camera, coloured colour x
     * intensity; u picks the strip atlas column, jittered by frac(randomSpeed x t) + i / 16.
     */
    writeLaser(entry, stream, o, vDelta, time, camera) {
        const lasers = this.lasers;
        if (!lasers || !this.enabled.beams) return;
        const count = Math.min(MAX_LASER_BEAMS, Math.round(stream[o + S.laserCount]));
        const intensity = stream[o + S.intensity];
        const cut = value => (value <= 0.004 ? 0 : value);
        const baseColor = this.data?.laserMaterial?.baseColor || [0.5, 0.5, 0.5, 1];
        const gainR = LASER_GAIN * (Number.isFinite(baseColor[0]) ? baseColor[0] : 0.5);
        const gainG = LASER_GAIN * (Number.isFinite(baseColor[1]) ? baseColor[1] : 0.5);
        const gainB = LASER_GAIN * (Number.isFinite(baseColor[2]) ? baseColor[2] : 0.5);
        const r = cut(stream[o + S.r] * intensity) * gainR;
        const g = cut(stream[o + S.g] * intensity) * gainG;
        const b = cut(stream[o + S.b] * intensity) * gainB;
        const length = stream[o + S.laserLength];
        if (count < 1 || length <= 0 || r + g + b <= 0) return;
        const halfWidth = Math.max(stream[o + S.laserRadius], 0.0005) * 6;
        const angle = stream[o + S.laserAngle];
        const roll = stream[o + S.v2] * Math.PI * 2;
        const world = this.scratch.d.multiplyMatrices(vDelta, entry.laserRest);
        if (roll) world.multiply(_laserRoll.makeRotationZ(-roll));
        _laserOrigin.setFromMatrixPosition(world);
        _laserCamera.set(0, 0, 0);
        if (camera) {
            camera.updateMatrixWorld();
            this.group.updateWorldMatrix(true, false);
            _laserCamera.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_laserInverse.copy(this.group.matrixWorld).invert());
        }
        const position = lasers.geometry.attributes.position.array;
        const uv = lasers.geometry.attributes.uv.array;
        const color = lasers.geometry.attributes.color.array;
        const jitter = (stream[o + S.laserSpeed] * time) % 1;
        const laserType = Math.round(stream[o + S.laserType] || 0);
        const lightType = Math.round(stream[o + S.laserLightType] || 0);
        const onTime = stream[o + S.laserOnTime] || 0;
        const offTime = stream[o + S.laserOffTime] || 0;
        const lightDelay = stream[o + S.laserDelay] || 0;
        const elapsed = time - (stream[o + S.laserStart] || 0);
        const period = onTime + offTime;
        // Written straight into the mesh's vertex colours (no gamma conversion, unlike material colours).
        const linear = [r, g, b];
        for (let i = 0; i < count; i += 1) {
            if (lightType === 1 && onTime > 0 && period > 0) {
                const phase = ((elapsed - i * lightDelay) % period + period) % period;
                if (phase >= onTime) continue;
            }
            const beam = lasers.beams;
            if (beam >= position.length / 12) return;
            if (laserType === 1 && count > 1) {
                const halfCone = THREE.MathUtils.degToRad(angle * 0.5);
                const phi = (Math.PI * 2 * i) / count;
                const sh = Math.sin(halfCone);
                _laserDir.set(sh * Math.cos(phi), sh * Math.sin(phi), Math.cos(halfCone)).transformDirection(world);
            } else {
                const theta = THREE.MathUtils.degToRad(count > 1 ? -angle / 2 + (angle / (count - 1)) * i : 0);
                _laserDir.set(-Math.sin(theta), 0, Math.cos(theta)).transformDirection(world);
            }
            _laserSide.subVectors(_laserCamera, _laserOrigin).cross(_laserDir);
            if (_laserSide.lengthSq() < 1e-10) _laserSide.set(1, 0, 0);
            _laserSide.normalize().multiplyScalar(halfWidth);
            _laserEnd.copy(_laserDir).multiplyScalar(length).add(_laserOrigin);
            const corners = [[_laserOrigin, -1, 0], [_laserOrigin, 1, 0], [_laserEnd, -1, 1], [_laserEnd, 1, 1]];
            corners.forEach(([point, side, v], k) => {
                const p = (beam * 4 + k) * 3;
                position[p] = point.x + _laserSide.x * side;
                position[p + 1] = point.y + _laserSide.y * side;
                position[p + 2] = point.z + _laserSide.z * side;
                color[p] = linear[0]; color[p + 1] = linear[1]; color[p + 2] = linear[2];
                const t = (beam * 4 + k) * 2;
                // laser-map.png is a single beam centered at u≈0.625; map [0.25, 1.0] across the strip
                // instead of stretching a 0.248 slice 4x wider.
                uv[t] = side > 0 ? 1.0 : 0.25;
                uv[t + 1] = v + jitter;
            });
            lasers.beams += 1;
        }
    }

    /** Actor-layer directional key light from LiveEquipmentDirectionalLightTrack (if present). */
    getDirectionalLight() {
        const stream = this.timeline?.stream;
        if (!stream) return null;
        if (this.directionalIndex === undefined) {
            this.directionalIndex = (this.data?.fixtures || []).findIndex(f => f.type === 'directional');
        }
        if (this.directionalIndex < 0) return null;
        const fixture = this.data.fixtures[this.directionalIndex];
        const o = this.directionalIndex * STREAM_STRIDE;
        const intensity = stream[o + S.intensity] * (fixture.intensityScale ?? 1);
        if (!(intensity > 0.004)) return null;
        let r = stream[o + S.r], g = stream[o + S.g], b = stream[o + S.b];
        if (r + g + b <= 1e-4) return null;
        r = toLinear(r); g = toLinear(g); b = toLinear(b);
        const pitch = THREE.MathUtils.degToRad(stream[o + S.v0] || 0);
        const yaw = THREE.MathUtils.degToRad(stream[o + S.v1] || 0);
        const cp = Math.cos(pitch);
        // Unity Euler(v0, v1, 0) forward (0,0,1) mirrored across X for glTF stage space.
        const dx = Math.sin(yaw) * cp;
        const dy = -Math.sin(pitch);
        const dz = Math.cos(yaw) * cp;
        const dirGain = 0.45;
        return {
            position: [0, 0, 0, 0],
            direction: [dx, dy, dz],
            color: [r * intensity * dirGain, g * intensity * dirGain, b * intensity * dirGain],
            params: [0, 0, 1, 0],
            specular: 1,
        };
    }

    // Moves joints, beams and flares to `time` (seconds on the live timeline).
    update(time, camera = null) {
        this.updateProps(time);
        if (this.lasers) this.lasers.beams = 0;
        const stream = this.timeline.evaluate(time);
        for (const noise of this.noiseUniforms) noise.value.z = time;
        const { h, v, d, q } = this.scratch;
        const yAxis = new THREE.Vector3(0, 1, 0);
        const xAxis = new THREE.Vector3(1, 0, 0);
        for (const entry of this.lights) {
            const o = entry.index * STREAM_STRIDE;
            const intensity = stream[o + S.intensity];
            // LiveLightBasic.OnApply: colour * intensity, alpha = intensity, clipped at 0.004.
            const cut = value => (value <= 0.004 ? 0 : value);
            const r = cut(stream[o + S.r] * intensity), g = cut(stream[o + S.g] * intensity), b = cut(stream[o + S.b] * intensity);
            const alpha = cut(intensity);
            // Pan about the joint's Y, tilt about X (Unity quaternions mirrored into glTF).
            const H = entry.horizontal;
            const panQ = stream[o + S.hasPan] ? new THREE.Quaternion().setFromAxisAngle(yAxis, -THREE.MathUtils.degToRad(stream[o + S.pan])) : new THREE.Quaternion();
            h.compose(H.position, panQ, H.scale).premultiply(H.parentWorld);
            const hDelta = new THREE.Matrix4().multiplyMatrices(h, H.restInverse);
            let vDelta = hDelta;
            const V = entry.vertical;
            if (V) {
                const tiltQ = stream[o + S.hasTilt] ? q.setFromAxisAngle(xAxis, THREE.MathUtils.degToRad(stream[o + S.tilt])) : q.identity();
                const parentNow = new THREE.Matrix4().multiplyMatrices(hDelta, V.parentWorld);
                v.compose(V.position, tiltQ, V.scale).premultiply(parentNow);
                vDelta = new THREE.Matrix4().multiplyMatrices(v, V.restInverse);
            }
            entry.vDelta.copy(vDelta);
            for (const part of entry.parts) {
                part.object.matrix.multiplyMatrices(part.joint === 'vertical' ? vDelta : hDelta, part.rest);
                part.object.matrixWorldNeedsUpdate = true;
            }
            if (entry.laser) {
                this.writeLaser(entry, stream, o, vDelta, time, camera);
                continue;
            }
            if (!entry.beam) continue;
            if (stream[o + S.spotAngle] > 0) entry.spot = stream[o + S.spotAngle];
            if (stream[o + S.rangeLimit] > 0.01) entry.range = stream[o + S.rangeLimit];
            if (stream[o + S.sideThickness] > 0.01) entry.fresnel = (1 - stream[o + S.sideThickness]) * 10;
            const lit = alpha > 0 && (r + g + b) > 0;
            const beamWorld = d.multiplyMatrices(vDelta, entry.beamRest);
            const u = entry.beam.material.uniforms;
            entry.beam.visible = lit && this.enabled.beams;
            if (entry.beam.visible) {
                entry.beam.matrix.copy(beamWorld);
                entry.beam.matrixWorldNeedsUpdate = true;
                u.uLength.value = entry.range;
                u.uR1.value = u.uR0.value + Math.tan(THREE.MathUtils.degToRad(entry.spot) / 2) * entry.range;
                u.uFresnelPow.value = Math.max(entry.fresnel, 0.01);
                const beamAlpha = Math.min(alpha, 1);
                const beamGain = Math.min(intensity, 1.5) * beamAlpha;
                u.uColor.value.setRGB(
                    toLinear(cut(stream[o + S.r])) * beamGain,
                    toLinear(cut(stream[o + S.g])) * beamGain,
                    toLinear(cut(stream[o + S.b])) * beamGain,
                );
            }
            // LiveLightBasic writes colour * 3 to the lamp renderer. Clear it
            // on blackouts and seeks too. The flare is a separate optical pass.
            const glowOn = lit && this.enabled.flares;
            if (entry.glow) {
                entry.glow.visible = glowOn;
                if (glowOn) {
                    entry.glow.matrix.copy(beamWorld).scale(this.glowScale);
                    entry.glow.matrixWorldNeedsUpdate = true;
                }
            }
            const lens = entry.lensColor || entry.glow.material.color;
            if (glowOn) lens.setRGB(toLinear(r * 3), toLinear(g * 3), toLinear(b * 3));
            else lens.setRGB(0, 0, 0);
            const flareIndex = stream[o + S.flareIndex];
            const flareScale = stream[o + S.flareScale];
            const flare = entry.fixture.flares?.[flareIndex];
            this.updateFlare(entry, flare, lit && this.enabled.flares && flareScale > 0 ? flareScale : 0, beamWorld, camera, [r, g, b]);
        }
        if (this.lasers) {
            const { geometry, beams } = this.lasers;
            geometry.setDrawRange(0, beams * 6);
            for (const name of ['position', 'uv', 'color']) geometry.attributes[name].needsUpdate = true;
            this.lasers.mesh.visible = beams > 0;
        }
        return stream;
    }
}
