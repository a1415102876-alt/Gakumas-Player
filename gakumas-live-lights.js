// Real-time stage lights of a Gakumas live (Unity spot / point lights in the live prefab).
//
// - Timeline lights (RealLight/*, Gobo/*): baked by scripts/gakumas-live/lights.py into
//   lights.bin, frame-major float32 [frame][light][12]: position, forward (glTF, stage metres),
//   colour (linear x intensity), range, spot angle, inner spot angle. Lights with a
//   LookAtConstraint (L / R / C) aim at the idol's head at run time.
// - Equipment lights (EquipmentReceiver/*/reallight-*): LiveLightComponent.OnApply, i.e.
//   colour = linear(stream rgb) x intensityScale x stream intensity, rest transform.
//
// Checked against an F9 capture's deferred light globals (_LightPosWS, _LightColor,
// _LightAttenuation). The stage shader gets URP's attenuation for them: inverse square with
// the smooth range window, spot cone saturate(dot * scale + offset)^2.
import * as THREE from './vendor/three/build/three.module.js';
import { STREAM_STRIDE, S } from './gakumas-live-equipment-core.js?v=20261130-equipment-v2';

// lights.bin channels per light per frame (older data has 12, without `anchor`).
const CHANNELS = 12;
const MAX_LIGHTS = 24;
const CONE_SLICES = 6;
// The game's lights cast shadows (every one has a _ShadowLightIndex); these do not, so light
// that the stage set would block reaches everything in range and the frame washes out at the
// captured intensities. 0.6 was matched by eye to the reference video (22.6 s, 71.6 s).
const DEFAULT_INTENSITY = 0.6;
// CampusActorRenderPass.SetupActorLighting hands the idols URP's own light constants (linear
// colour x intensity, no extra scale): up to 8 of the camera's visible lights whose
// m_RenderingLayers include the actor layer (4). The stage lights (layer 1 only: Spot Light_S,
// every equipment light) never reach the idol. An earlier version used every visible light
// and needed 0.4 here to keep fktn-001 from washing out.
const ACTOR_LIGHT_SCALE = 0.35;
const STAGE_LAYER = 1;
const ACTOR_LAYER = 4;
const TYPE = { point: 1, spot: 2 };

const ATTENUATION_OLD = `            float lightRange = inversesqrt(max(params.x, 0.0001));
            float lightDistance = sqrt(distanceSqr);
            float lightT = clamp(lightDistance / lightRange, 0.0, 1.0);
            float lightEdge = clamp((lightT - 0.35) / 0.65, 0.0, 1.0);
            lightEdge = lightEdge * lightEdge * (3.0 - 2.0 * lightEdge);
            attenuation = (1.0 - lightEdge) * 0.08;`;
// URP DistanceAttenuation: 1 / d^2 x saturate(1 - (d^2 / range^2)^2)^2.
// CustomLightingType == 1 (Gobo projectors & Spot Light_S backlit silhouette lights) skips 1/d^2
// so low-intensity (0.5..3.3) projectors stay bright across 3..100 m range.
const ATTENUATION_URP = `            float lightFactor = distanceSqr * params.x;
            float lightSmooth = clamp(1.0 - lightFactor * lightFactor, 0.0, 1.0);
            attenuation = gkLightCustom[i] > 0.5 ? (lightSmooth * lightSmooth) : (lightSmooth * lightSmooth / distanceSqr);`;

const COOKIE_DECL_ANCHOR = `uniform vec4 gkLightParams[GK_MAX_LIGHTS];`;
const COOKIE_DECL_PATCH = `uniform vec4 gkLightParams[GK_MAX_LIGHTS];
uniform sampler2D gkCookieAtlas;
uniform vec4 gkCookieAtlasInfo;
uniform vec4 gkLightUp[GK_MAX_LIGHTS];
uniform float gkLightTanHalf[GK_MAX_LIGHTS];
uniform float gkLightCustom[GK_MAX_LIGHTS];
uniform sampler2D gkSpotShadowMap;
uniform mat4 gkSpotShadowMatrix;
uniform vec4 gkSpotShadowParams;
float gkSpotShadow(vec3 scenePosition) {
    vec4 p = gkSpotShadowMatrix * vec4(scenePosition, 1.0);
    if (p.w <= 0.0) return 0.0;
    vec3 uvz = p.xyz / p.w;
    if (any(lessThan(uvz, vec3(0.0))) || any(greaterThan(uvz, vec3(1.0)))) return 0.0;
    float shadow = 0.0;
    for (int y = -2; y <= 2; y++) {
        for (int x = -2; x <= 2; x++) {
            float depth = texture2D(gkSpotShadowMap, uvz.xy + vec2(float(x), float(y)) * gkSpotShadowParams.y).r;
            shadow += (uvz.z - gkSpotShadowParams.z > depth) ? 1.0 : 0.0;
        }
    }
    return shadow / 25.0;
}`;

const COOKIE_LOOP_ANCHOR = `        float attenuation = 1.0;`;
const COOKIE_LOOP_PATCH = `        float attenuation = 1.0;
        vec3 cookieColor = vec3(1.0);`;

const COOKIE_SPOT_ANCHOR = `            if (lp.w > 1.5) {
                float cone = clamp(dot(gkLightDirection[i].xyz, -l) * params.y + params.z, 0.0, 1.0);
                attenuation *= cone * cone;
            }`;
const COOKIE_SPOT_PATCH = `            if (lp.w > 1.5) {
                float cone = clamp(dot(gkLightDirection[i].xyz, -l) * params.y + params.z, 0.0, 1.0);
                attenuation *= cone * cone;
                if (gkCookieAtlasInfo.z > 0.5 && gkLightUp[i].w > -0.5) {
                    vec3 fwd = gkLightDirection[i].xyz;
                    float zProj = dot(-toLight, fwd);
                    float tanHalf = max(gkLightTanHalf[i], 0.001);
                    if (zProj > 0.001) {
                        vec3 upDir = gkLightUp[i].xyz;
                        vec3 rightDir = cross(fwd, upDir);
                        float rLen = length(rightDir);
                        rightDir = rLen > 1e-4 ? rightDir / rLen : vec3(1.0, 0.0, 0.0);
                        upDir = cross(rightDir, fwd);
                        float invScale = 0.5 / (zProj * tanHalf);
                        vec2 cuv = vec2(dot(-toLight, rightDir) * invScale + 0.5, dot(-toLight, upDir) * invScale + 0.5);
                        if (cuv.x <= 0.0 || cuv.x >= 1.0 || cuv.y <= 0.0 || cuv.y >= 1.0) {
                            cookieColor = vec3(0.0);
                        } else {
                            float pad = gkCookieAtlasInfo.w;
                            cuv = clamp(cuv, vec2(pad), vec2(1.0 - pad));
                            float idx = floor(gkLightUp[i].w + 0.5);
                            float col = mod(idx, gkCookieAtlasInfo.x);
                            float row = floor(idx / gkCookieAtlasInfo.x);
                            vec2 auv = vec2((col + cuv.x) / gkCookieAtlasInfo.x, 1.0 - (row + 1.0 - cuv.y) / gkCookieAtlasInfo.y);
                            cookieColor = texture2D(gkCookieAtlas, auv).rgb;
                        }
                    } else {
                        cookieColor = vec3(0.0);
                    }
                }
            }`;

const NL_ANCHOR = `        float nl = clamp(dot(n, l), 0.0, 1.0);
        if (nl <= 0.0 || attenuation <= 0.0) continue;`;
const NL_PATCH = `        float rawNl = dot(n, l);
        float nl = gkLightCustom[i] > 0.5 ? abs(rawNl) : clamp(rawNl, 0.0, 1.0);
        if (nl <= 0.0 || attenuation <= 0.0) continue;
        if (gkSpotShadowParams.w > 0.0 && abs(float(i) - gkSpotShadowParams.x) < 0.5) {
            attenuation *= 1.0 - gkSpotShadowParams.w * gkSpotShadow(vGkPosition);
            if (attenuation <= 0.0) continue;
        }`;

const COOKIE_DIRECT_ANCHOR = `        direct += min((diffuse + specular * specularTerm * gkLightDirection[i].w * gkSpecularScale) * gkLightColor[i] * (attenuation * nl), vec3(100.0));`;
const COOKIE_DIRECT_PATCH = `        float specSide = rawNl > 0.0 ? 1.0 : 0.0;
        direct += min((diffuse + specular * specularTerm * gkLightDirection[i].w * gkSpecularScale * specSide) * gkLightColor[i] * cookieColor * (attenuation * nl), vec3(100.0));`;

const SPOT_SHADOW_BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const _spotTarget = new THREE.Vector3();

function fallbackCookieTexture() {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    tex.needsUpdate = true;
    return tex;
}

function defaultUpFor(forward, target) {
    if (Math.abs(forward.y) < 0.99) target.set(0, 1, 0);
    else target.set(0, 0, 1);
    return target;
}

const _frustum = new THREE.Frustum();
const _matrix = new THREE.Matrix4();
const _sphere = new THREE.Sphere();

const srgbToLinear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
// No shadows: the short wide Q reallights print extra discs the reference video does not have.
// Stage shading only - the backlight halo below still uses the pre-scale colour.
// (Spot Light_S* used to be scaled by 0.4 here because hski-001 Spot Light_S_02 washed the floor
// from its rest position 11 m ahead; it follows the idol through a PositionConstraint, which
// lights.py now bakes - checked against the hski-001 F9 capture.)
const Q_REAL_STAGE = 0.18;
// Soft disc at the lamp, about a fifth of the frame tall. Occlusion is one sample at the
// lamp: a per-pixel depth cut traced the idol and left a coloured stroke around her.
const HALO_SCREEN = 0.2;
const HALO_BLEND = 4;

function haloTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.12, 'rgba(255,255,255,0.72)');
    gradient.addColorStop(0.4, 'rgba(255,255,255,0.18)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function createHaloMaterial(map, sharedDepth) {
    const material = new THREE.SpriteMaterial({
        map, transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: true,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const uniforms = {
        uSceneDepth: sharedDepth?.uSceneDepth || { value: null },
        uDepthParams: sharedDepth?.uDepthParams || { value: new THREE.Vector4(0, 0, 0, 0) },
        uLightDepth: { value: 0 },
        uBlend: { value: HALO_BLEND },
        uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    };
    material.userData.halo = uniforms;
    material.userData.outlineParameters = { visible: false, keepAlive: true };
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
uniform sampler2D uSceneDepth;
uniform vec4 uDepthParams;
uniform float uLightDepth;
uniform float uBlend;
uniform vec2 uCenter;`)
            .replace('outgoingLight = diffuseColor.rgb;', `float gkHalo = 1.0;
if (uDepthParams.w > 0.5) {
\tfloat sceneDepth = texture2D(uSceneDepth, uCenter).r;
\tgkHalo = smoothstep(uLightDepth - uBlend, uLightDepth + 1.5, sceneDepth);
}
outgoingLight = diffuseColor.rgb * gkHalo;`);
    };
    material.customProgramCacheKey = () => 'gk-live-backlight-halo-v2';
    return material;
}

function spotTerms(spot, inner) {
    const cosOuter = Math.cos(THREE.MathUtils.degToRad(spot) * 0.5);
    const cosInner = Math.cos(THREE.MathUtils.degToRad(Math.min(inner, spot)) * 0.5);
    const scale = 1 / Math.max(cosInner - cosOuter, 0.001);
    return [scale, -cosOuter * scale];
}

export class LiveStageLights {
    /**
     * `meta`: lights.json, `samples`: Float32Array of lights.bin, `equipment`: equipment.json
     * (fixture list), `rig`: LiveEquipmentRig whose timeline holds this frame's stream.
     */
    constructor(meta, samples, { equipment = null, rig = null, cookieMap = null, maxLights = MAX_LIGHTS, intensity = DEFAULT_INTENSITY } = {}) {
        this.meta = meta;
        this.samples = samples;
        this.rig = rig;
        this.maxLights = maxLights;
        this.enabled = true;
        // Overall scale on the captured intensities, see DEFAULT_INTENSITY.
        this.intensity = intensity;
        this.timeline = meta.timeline || [];
        this.channels = meta.channels?.length || CHANNELS;
        const cookies = meta.cookies;
        const hasCookies = Boolean(cookieMap && cookies?.cols && cookies?.rows);
        const tileSize = cookies?.tileSize || 256;
        const spotShadowSize = 512;
        this.spotShadowTarget = new THREE.WebGLRenderTarget(spotShadowSize, spotShadowSize, { depthBuffer: true });
        this.spotShadowTarget.depthTexture = new THREE.DepthTexture(spotShadowSize, spotShadowSize, THREE.UnsignedIntType);
        this.spotShadowTarget.depthTexture.minFilter = THREE.NearestFilter;
        this.spotShadowTarget.depthTexture.magFilter = THREE.NearestFilter;
        this.spotShadowCamera = new THREE.PerspectiveCamera(60, 1, 0.2, 20);
        this.spotShadowMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
        this.cookieUniforms = {
            gkCookieAtlas: { value: cookieMap || fallbackCookieTexture() },
            gkCookieAtlasInfo: { value: new THREE.Vector4(cookies?.cols || 1, cookies?.rows || 1, hasCookies ? 1 : 0, 0.5 / tileSize) },
            gkLightUp: { value: Array.from({ length: maxLights }, () => new THREE.Vector4(0, 1, 0, -1)) },
            gkLightTanHalf: { value: new Float32Array(maxLights).fill(0.5) },
            gkLightCustom: { value: new Float32Array(maxLights).fill(0) },
            gkSpotShadowMap: { value: this.spotShadowTarget.depthTexture },
            gkSpotShadowMatrix: { value: new THREE.Matrix4() },
            gkSpotShadowParams: { value: new THREE.Vector4(-1, 1.5 / spotShadowSize, 0.0005, 0) },
        };
        this.equipment = (meta.equipment || []).map(entry => {
            const fixture = equipment?.fixtures?.[entry.fixture];
            const light = fixture?.light;
            if (!light?.world) return null;
            const world = new THREE.Matrix4().fromArray(light.world);
            return {
                ...entry,
                type: light.type,
                position: new THREE.Vector3().setFromMatrixPosition(world),
                forward: new THREE.Vector3().setFromMatrixColumn(world, 2).normalize(),
                up: new THREE.Vector3().setFromMatrixColumn(world, 1).normalize(),
                range: light.range,
                spot: light.spotAngle,
                inner: light.innerSpotAngle ?? light.spotAngle * 0.8,
                scale: fixture.intensityScale ?? 1,
            };
        }).filter(Boolean);
        this.pool = Array.from({ length: this.timeline.length + this.equipment.length }, () => ({
            position: new THREE.Vector3(), forward: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0),
            color: [0, 0, 0], range: 10, spot: 30, inner: 20, type: 'point', score: 0,
            path: '', layers: STAGE_LAYER, cookie: -1, customLighting: 0, shadow: null,
        }));
        this.active = [];
        this.stats = { candidates: 0, used: 0 };
    }

    static async load(baseUrl, metaUrl, options = {}) {
        const meta = await (await fetch(baseUrl + metaUrl)).json();
        const folder = metaUrl.replace(/[^/]*$/, '');
        const buffer = await (await fetch(baseUrl + folder + meta.file)).arrayBuffer();
        let cookieMap = null;
        if (meta.cookies?.file) {
            try {
                cookieMap = await new THREE.TextureLoader().loadAsync(baseUrl + folder + meta.cookies.file);
                cookieMap.colorSpace = THREE.SRGBColorSpace;
                cookieMap.wrapS = THREE.ClampToEdgeWrapping;
                cookieMap.wrapT = THREE.ClampToEdgeWrapping;
                cookieMap.minFilter = THREE.LinearFilter;
                cookieMap.magFilter = THREE.LinearFilter;
                cookieMap.generateMipmaps = false;
                cookieMap.needsUpdate = true;
            } catch (error) {
                console.warn('[LiveStageLights] cookie atlas failed to load', error);
            }
        }
        return new LiveStageLights(meta, new Float32Array(buffer), { ...options, cookieMap });
    }

    /** Swap the stage shader's tuned falloff for URP's physical one + SpotLight Cookie projection. */
    attach(root) {
        let patched = 0;
        const done = new Set();
        root.traverse(object => {
            if (!object.isMesh) return;
            for (const material of [object.material].flat()) {
                if (!material?.isShaderMaterial || done.has(material)) continue;
                if (!material.fragmentShader?.includes(ATTENUATION_OLD)) continue;
                done.add(material);
                let fs = material.fragmentShader.replace(ATTENUATION_OLD, ATTENUATION_URP);
                if (fs.includes(COOKIE_DECL_ANCHOR) && fs.includes(COOKIE_SPOT_ANCHOR) && fs.includes(COOKIE_DIRECT_ANCHOR)) {
                    fs = fs
                        .replace(COOKIE_DECL_ANCHOR, COOKIE_DECL_PATCH)
                        .replace(COOKIE_LOOP_ANCHOR, COOKIE_LOOP_PATCH)
                        .replace(COOKIE_SPOT_ANCHOR, COOKIE_SPOT_PATCH)
                        .replace(NL_ANCHOR, NL_PATCH)
                        .replace(COOKIE_DIRECT_ANCHOR, COOKIE_DIRECT_PATCH);
                    Object.assign(material.uniforms, this.cookieUniforms);
                }
                material.fragmentShader = fs;
                const previousKey = material.customProgramCacheKey?.call(material) || '';
                material.customProgramCacheKey = () => `${previousKey}|gakumas-live-urp-lights-v3-spotshadow`;
                material.needsUpdate = true;
                patched += 1;
            }
        });
        return patched;
    }

    /**
     * Evaluate every light at `time` and write the strongest ones into the stage uniforms.
     * `head`: the idol's head in stage metres (LookAtConstraint target), or null.
     * `camera`: the view camera. Like Unity, only lights whose bounds meet its frustum are
     * drawn; `cameraStage` (camera position in stage metres) ranks them.
     */
    update(stage, time, { head = null, hips = null, camera = null, cameraStage = null } = {}) {
        const uniforms = stage?.shared;
        if (!uniforms) return;
        if (!this.enabled) {
            uniforms.gkLightCount.value = 0;
            this.active = [];
            return;
        }
        const candidates = [];
        let slot = 0;
        // Timeline lights: linear interpolation between baked frames.
        const n = this.timeline.length;
        if (n && this.samples?.length) {
            const f = Math.min(Math.max(time * this.meta.fps, 0), this.meta.frames - 1);
            const f0 = Math.min(Math.floor(f), this.meta.frames - 2);
            const a = Math.max(0, f - f0);
            for (let i = 0; i < n; i += 1) {
                const o0 = (f0 * n + i) * this.channels;
                const o1 = o0 + n * this.channels;
                const v = k => this.samples[o0 + k] + (this.samples[o1 + k] - this.samples[o0 + k]) * a;
                let r = v(6), g = v(7), b = v(8);
                if (Math.max(r, g, b) <= 1e-4) continue;
                const light = this.pool[slot++];
                const info = this.timeline[i];
                light.path = info.path;
                light.type = info.type;
                light.layers = info.layers ?? STAGE_LAYER;
                light.cookie = Number.isInteger(info.cookie) ? info.cookie : -1;
                light.customLighting = info.customLighting || 0;
                light.shadow = info.shadow || null;
                light.position.set(v(0), v(1), v(2));
                light.forward.set(v(3), v(4), v(5));
                if (this.channels >= 16) light.up.set(v(13), v(14), v(15));
                else defaultUpFor(light.forward, light.up);
                // CampusLight anchored on the idol (VirtualActor_00/Head): position is head-relative.
                // Anchored on the idol: 1 = head (CampusLight anchor, PositionConstraint on
                // VirtualActor_00/Head), 2 = hips on the floor plane (VirtualActor_00/Hips-PosXZ).
                const anchor = this.channels > 12 ? Math.round(v(12)) : 0;
                if (anchor === 1) {
                    if (!head) continue;
                    light.position.add(head);
                } else if (anchor === 2) {
                    const base = hips || head;
                    if (!base) continue;
                    light.position.x += base.x;
                    light.position.z += base.z;
                } else if (info.movingHead) {
                    const mh = this.rig?.fixturesByPath?.get(info.movingHead);
                    if (mh?.vDelta) {
                        light.position.applyMatrix4(mh.vDelta);
                        light.forward.transformDirection(mh.vDelta);
                        light.up.transformDirection(mh.vDelta);
                    }
                }
                if (info.lookAt && head) {
                    light.forward.subVectors(head, light.position);
                    defaultUpFor(light.forward, light.up);
                }
                light.forward.normalize();
                if (light.up.lengthSq() < 1e-6) defaultUpFor(light.forward, light.up);
                else light.up.normalize();
                light.color[0] = r; light.color[1] = g; light.color[2] = b;
                light.range = v(9); light.spot = v(10); light.inner = v(11);
                candidates.push(light);
            }
        }
        // Equipment lights from this frame's equipment stream.
        const stream = this.rig?.timeline?.stream;
        if (stream) {
            for (const entry of this.equipment) {
                const o = entry.fixture * STREAM_STRIDE;
                const intensity = stream[o + S.intensity] * entry.scale;
                if (!(intensity > 0)) continue;
                let r = srgbToLinear(stream[o + S.r]) * intensity;
                let g = srgbToLinear(stream[o + S.g]) * intensity;
                let b = srgbToLinear(stream[o + S.b]) * intensity;
                if (String(entry.path).includes('reallight-Q')) {
                    r *= Q_REAL_STAGE; g *= Q_REAL_STAGE; b *= Q_REAL_STAGE;
                }
                if (Math.max(r, g, b) <= 1e-4) continue;
                const light = this.pool[slot++];
                light.path = entry.path;
                light.type = entry.type;
                light.layers = entry.layers ?? STAGE_LAYER;
                light.cookie = Number.isInteger(entry.cookie) ? entry.cookie : -1;
                light.customLighting = 0;
                light.shadow = null;
                light.position.copy(entry.position);
                light.forward.copy(entry.forward);
                light.up.copy(entry.up);
                if (entry.movingHead) {
                    const mh = this.rig?.fixturesByPath?.get(entry.movingHead);
                    if (mh?.vDelta) {
                        light.position.applyMatrix4(mh.vDelta);
                        light.forward.transformDirection(mh.vDelta);
                        light.up.transformDirection(mh.vDelta);
                    }
                }
                light.color[0] = r; light.color[1] = g; light.color[2] = b;
                light.range = entry.range; light.spot = entry.spot; light.inner = entry.inner;
                candidates.push(light);
            }
        }
        this.candidates = candidates;
        // Frustum culling in stage space: point light = sphere of its range, spot light = the
        // sphere around its cone.
        let visible = candidates;
        if (camera && stage.root) {
            camera.updateMatrixWorld();
            _matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(stage.root.matrixWorld);
            _frustum.setFromProjectionMatrix(_matrix);
            visible = candidates.filter(light => {
                if (light.type !== 'spot') {
                    _sphere.center.copy(light.position);
                    _sphere.radius = light.range;
                    return _frustum.intersectsSphere(_sphere);
                }
                // The cone as a chain of spheres along its axis: a single bounding sphere kept
                // lights that point away from the view (the game does not draw them).
                const tan = Math.tan(Math.min(THREE.MathUtils.degToRad(light.spot) * 0.5, 1.45));
                const slices = CONE_SLICES;
                for (let i = 0; i < slices; i += 1) {
                    const far = light.range * (i + 1) / slices;
                    _sphere.center.copy(light.position).addScaledVector(light.forward, light.range * (i + 0.5) / slices);
                    _sphere.radius = Math.hypot(light.range * 0.5 / slices, far * tan);
                    if (_frustum.intersectsSphere(_sphere)) return true;
                }
                return false;
            });
        }
        // The idols' additional lights come from the camera's visible lights only.
        this.visibleLights = visible;
        // Stage renderers are layer 1; actor-only lights (layers 4) do not light the set.
        visible = visible.filter(light => light.layers & STAGE_LAYER);
        // Rank by what the light could add near the camera: peak colour over the light's
        // reach, falling off once the camera is outside its range.
        for (const light of visible) {
            const peak = Math.max(...light.color);
            const reach = light.range * light.range;
            let score = peak * reach;
            if (cameraStage) {
                const d = Math.max(0, cameraStage.distanceTo(light.position) - light.range);
                score /= 1 + d * d / Math.max(reach, 1);
            }
            light.score = score;
        }
        visible.sort((x, y) => y.score - x.score);
        const used = visible.slice(0, Math.min(this.maxLights, uniforms.gkLightPosition.value.length));
        used.forEach((light, index) => {
            const isSpot = light.type === 'spot';
            uniforms.gkLightPosition.value[index].set(light.position.x, light.position.y, light.position.z, isSpot ? TYPE.spot : TYPE.point);
            uniforms.gkLightDirection.value[index].set(light.forward.x, light.forward.y, light.forward.z, 1);
            uniforms.gkLightColor.value[index].set(light.color[0] * this.intensity, light.color[1] * this.intensity, light.color[2] * this.intensity);
            const [scale, offset] = isSpot ? spotTerms(light.spot, light.inner) : [0, 1];
            uniforms.gkLightParams.value[index].set(1 / Math.max(light.range * light.range, 1e-6), scale, offset, -1);
            if (index < this.cookieUniforms.gkLightUp.value.length) {
                this.cookieUniforms.gkLightUp.value[index].set(light.up.x, light.up.y, light.up.z, isSpot ? light.cookie : -1);
                this.cookieUniforms.gkLightTanHalf.value[index] = isSpot ? Math.tan(Math.min(THREE.MathUtils.degToRad(light.spot) * 0.5, 1.48)) : 0.5;
                this.cookieUniforms.gkLightCustom.value[index] = light.customLighting ? 1 : 0;
            }
        });
        uniforms.gkLightCount.value = used.length;
        this.active = used;
        this.stats = { candidates: candidates.length, visible: visible.length, used: used.length };
        // The added disc sprites are off. They sat in front of the backlight and
        // read as two round plates behind the idol.
        this.halos?.forEach(sprite => { sprite.visible = false; });
    }

    /** Soft glow on the brightest camera-facing spot near screen centre (the video's backlight). */
    updateBacklightHalo(stage, camera, used) {
        const root = stage?.root;
        if (!root || !camera) {
            this.halos?.forEach(sprite => { sprite.visible = false; });
            return;
        }
        if (!this.haloGroup) {
            this.haloGroup = new THREE.Group();
            this.haloGroup.name = 'gakumas-live-light-halos';
            const shared = this.rig?.beamShared;
            this.halos = [0, 1].map(() => {
                const sprite = new THREE.Sprite(createHaloMaterial(this.haloMap || (this.haloMap = haloTexture()), shared));
                sprite.visible = false;
                sprite.frustumCulled = false;
                sprite.renderOrder = 13;
                sprite.userData.gkNoVelocity = true;
                this.haloGroup.add(sprite);
                return sprite;
            });
            root.add(this.haloGroup);
        }
        root.updateWorldMatrix(true, false);
        camera.updateMatrixWorld();
        const picks = [];
        const world = new THREE.Vector3();
        const forward = new THREE.Vector3();
        const toCamera = new THREE.Vector3();
        for (const light of used) {
            if (light.type !== 'spot') continue;
            world.copy(light.position).applyMatrix4(root.matrixWorld);
            const ndc = world.clone().project(camera);
            if (ndc.z >= 1 || Math.abs(ndc.x) > 0.38 || Math.abs(ndc.y) > 0.48) continue;
            forward.copy(light.forward).transformDirection(root.matrixWorld);
            toCamera.copy(camera.position).sub(world);
            const distance = toCamera.length();
            if (distance < 1e-3) continue;
            toCamera.multiplyScalar(1 / distance);
            const facing = forward.dot(toCamera);
            if (facing < 0.2) continue;
            const peak = Math.max(light.color[0], light.color[1], light.color[2]);
            if (peak < 0.35) continue;
            picks.push({ light, world: world.clone(), ndc, distance, facing, peak });
        }
        picks.sort((a, b) => (a.ndc.x ** 2 + a.ndc.y ** 2) - (b.ndc.x ** 2 + b.ndc.y ** 2));
        const chosen = picks.slice(0, this.halos.length);
        chosen.forEach((pick, index) => {
            const sprite = this.halos[index];
            sprite.position.copy(pick.light.position);
            // Sprite is parented to the stage root, so scale is local. The opening frame blew out
            // because a world-sized span was multiplied by the root's ~12.5 layout scale.
            const rootScale = this.scratchScale || (this.scratchScale = new THREE.Vector3());
            root.getWorldScale(rootScale);
            const span = pick.distance * HALO_SCREEN * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
            const local = span / Math.max(rootScale.y, 1e-4);
            sprite.scale.set(local, local, 1);
            const peak = pick.peak;
            const gain = Math.min(0.55, 0.22 + peak * 0.04) * pick.facing;
            sprite.material.color.setRGB(
                Math.min(pick.light.color[0] / peak, 1.4) * gain,
                Math.min(pick.light.color[1] / peak, 1.4) * gain,
                Math.min(pick.light.color[2] / peak, 1.6) * gain,
            );
            const view = pick.world.clone().applyMatrix4(camera.matrixWorldInverse);
            const halo = sprite.material.userData.halo;
            if (halo) {
                halo.uLightDepth.value = -view.z;
                halo.uCenter.value.set(pick.ndc.x * 0.5 + 0.5, pick.ndc.y * 0.5 + 0.5);
            }
            sprite.visible = true;
        });
        for (let i = chosen.length; i < this.halos.length; i += 1) this.halos[i].visible = false;
    }

    /**
     * Render a real-time depth shadow map of the idols for the strongest active shadow-casting
     * spotlight (e.g. shro-004 Spot Light_S backlit silhouette on Geo_flame1).
     */
    updateSpotShadow(renderer, models, stageRoot) {
        const params = this.cookieUniforms.gkSpotShadowParams.value;
        if (!this.enabled || !renderer || !models?.length || !stageRoot || !this.active?.length) {
            params.x = -1;
            params.w = 0;
            return;
        }
        let chosenIndex = -1;
        let chosen = null;
        for (let i = 0; i < this.active.length; i += 1) {
            const light = this.active[i];
            if (light.type === 'spot' && light.shadow && (light.shadow.layers & ACTOR_LAYER) && light.shadow.strength > 0) {
                chosenIndex = i;
                chosen = light;
                break;
            }
        }
        if (!chosen) {
            params.x = -1;
            params.w = 0;
            return;
        }
        const units = Math.abs(stageRoot.scale.x) || 12.5;
        const cam = this.spotShadowCamera;
        cam.fov = Math.min(Math.max(chosen.spot, 5), 140);
        cam.aspect = 1;
        cam.near = 0.2 * units;
        cam.far = Math.max(chosen.range, 1) * units;
        cam.position.copy(chosen.position).applyMatrix4(stageRoot.matrixWorld);
        _spotTarget.copy(chosen.position).add(chosen.forward).applyMatrix4(stageRoot.matrixWorld);
        cam.up.copy(chosen.up).transformDirection(stageRoot.matrixWorld).normalize();
        if (cam.up.lengthSq() < 1e-4) cam.up.set(0, 1, 0);
        cam.lookAt(_spotTarget);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();

        const previousTarget = renderer.getRenderTarget();
        const autoClear = renderer.autoClear;
        const shadowAuto = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        const swapped = [];
        for (const model of models) {
            model.updateMatrixWorld();
            model.traverse(object => {
                if (!object.isMesh) return;
                swapped.push([object, object.material]);
                object.material = this.spotShadowMaterial;
            });
        }
        try {
            renderer.setRenderTarget(this.spotShadowTarget);
            renderer.autoClear = true;
            renderer.clear(true, true, true);
            for (const model of models) renderer.render(model, cam);
        } finally {
            for (const [object, material] of swapped) object.material = material;
            renderer.setRenderTarget(previousTarget);
            renderer.autoClear = autoClear;
            renderer.shadowMap.autoUpdate = shadowAuto;
        }
        this.cookieUniforms.gkSpotShadowMatrix.value
            .copy(SPOT_SHADOW_BIAS)
            .multiply(cam.projectionMatrix)
            .multiply(cam.matrixWorldInverse)
            .multiply(stageRoot.matrixWorld);
        params.x = chosenIndex;
        params.w = chosen.shadow.strength;
    }

    /**
     * Lights for the idol shader's additional lights (scene-light entry format, stage metres):
     * the camera's visible lights on the actor layer (SetupActorLighting), ranked by what they
     * add at either the head or the hips. A head-anchored fill can have a range
     * of just 0.28 m (ttmr-004), well short of the hips. Keep one entry per
     * light and leave the actual per-pixel attenuation to the actor shader.
     */
    actorEntries(points, max = 8, scale = ACTOR_LIGHT_SCALE) {
        const targets = Array.isArray(points) ? points.filter(Boolean) : [points].filter(Boolean);
        if (!this.enabled || !targets.length) return [];
        const lightScale = scale;
        const ranked = [];
        const toPoint = new THREE.Vector3();
        for (const light of this.visibleLights || this.candidates || []) {
            if (!(light.layers & ACTOR_LAYER)) continue;
            const range2 = light.range * light.range;
            const isSpot = light.type === 'spot';
            const [scale, offset] = isSpot ? spotTerms(light.spot, light.inner) : [0, 1];
            let best = 0;
            for (const target of targets) {
                const d2 = Math.max(light.position.distanceToSquared(target), 1e-4);
                if (d2 >= range2) continue;
                const factor = d2 / range2;
                let att = (1 - factor * factor) ** 2 / d2;
                if (isSpot) {
                    toPoint.subVectors(target, light.position).normalize();
                    const cone = Math.min(Math.max(light.forward.dot(toPoint) * scale + offset, 0), 1);
                    att *= cone * cone;
                }
                best = Math.max(best, att);
            }
            const score = Math.max(...light.color) * best;
            if (score > 1e-4) ranked.push({ light, scale, offset, isSpot, range2, score });
        }
        ranked.sort((a, b) => b.score - a.score);
        return ranked.slice(0, max).map(({ light, scale, offset, isSpot, range2 }) => ({
            path: light.path,
            position: [light.position.x, light.position.y, light.position.z, isSpot ? TYPE.spot : TYPE.point],
            direction: [light.forward.x, light.forward.y, light.forward.z],
            specular: 1,
            color: light.color.map(value => value * lightScale),
            params: [1 / Math.max(range2, 1e-6), scale, offset, -1],
        }));
    }
}
