// Approximations of the stage's Unity shaders, driven by the material values
// the converter keeps in material.userData.unity (the exported .shader files
// are AssetRipper placeholders: property lists only, no code).
//
//  - Blending: Unity Blend[Src][Dst] factors from whichever property pair the
//    shader uses, as three.js custom blending (additive, premultiplied, ...).
//  - Giken/3d/Texture_Add_Scroll_LightAdjust: main texture scrolling at
//    _SpeedM/_SpeedMY plus a scrolling _LightTex added x _Intensity.
//  - Giken/3d/LightObjectAdjust and Prism/Effect/Water follow their compiled
//    D3D11 shaders, read from the game's own bundles (no frame capture):
//    E:\SCSP_Live\work\shader-from-bundle\extract_shader.py.
//  - Custom/AllinOne(ParticleSystem): _MainAutoScrollX/Y, _MainAutoRotate,
//    _MainAlpha and a _MaskTex alpha mask.
import * as THREE from './vendor/three/build/three.module.js';

const FACTOR = {
    0: THREE.ZeroFactor, 1: THREE.OneFactor, 2: THREE.DstColorFactor, 3: THREE.SrcColorFactor,
    4: THREE.OneMinusDstColorFactor, 5: THREE.SrcAlphaFactor, 6: THREE.OneMinusSrcColorFactor,
    7: THREE.DstAlphaFactor, 8: THREE.OneMinusDstAlphaFactor, 9: THREE.SrcAlphaSaturateFactor, 10: THREE.OneMinusSrcAlphaFactor,
};
const BLEND_PAIRS = [['_BlendSrc', '_BlendDst'], ['_SrcBlend', '_DstBlend'], ['_BlendSrcFactor', '_BlendDstFactor']];

/**
 * The main (colour) pass of a material's shader in stage/shaders.json, the
 * fixed render state read from the game's bundle by export_shaders.py.
 */
export function shaderPass(unity, shaders) {
    return shaders?.[unity?.shader]?.passes?.find(pass => pass.main) || null;
}

/** A pass state value: a number, or the material property it reads. */
function passValue(value, floats) {
    return typeof value === 'string' ? floats?.[value] : value;
}

/**
 * Unity blend factors of a material, or null for opaque (One, Zero). With the
 * shader's compiled state (`shaders`, see shaderPass) its pass decides: some
 * shaders fix their blend in the pass (water One/OneMinusSrcAlpha, light
 * panels SrcAlpha/One) whatever unrelated _SrcBlend values AssetRipper left on
 * the material. Without it, the material properties are read as before.
 */
export function unityBlend(unity, shaders = null) {
    const pass = shaderPass(unity, shaders);
    if (pass) {
        const floats = unity?.floats || {};
        const src = passValue(pass.blend?.src, floats);
        const dst = passValue(pass.blend?.dst, floats);
        if (Number.isFinite(src) && Number.isFinite(dst)) {
            if (src === 1 && dst === 0) return null;
            if (src === 1 && (unity.keywords || []).includes('_ALPHAPREMULTIPLY_ON')) return { src: 5, dst };
            return { src, dst };
        }
    }
    // This shader's blending is fixed in its compiled pass. AssetRipper also
    // leaves unrelated URP _SrcBlend/_DstBlend values on the material; those
    // describe an opaque pass and would turn the flare's black texels into a
    // solid rectangle. Alpha controls the source intensity in this fallback.
    if (/BillBoard LensFlare/.test(unity?.shader || '')) return { src: 5, dst: 1 };
    const floats = unity?.floats || {};
    // The light-adjust glass layers (stair and bus-stop glass "B side",
    // vending-machine glass) carry opaque textures; in their transparent
    // premultiplied mode they read as a light sheen over the glass, not a
    // solid pane. Treat them as additive light scaled by _Intensity.
    if (isLightSheen(unity)) return { src: 5, dst: 1 };
    // AllinOne's _MODE_ keyword is not its blend: the captured passes follow
    // _BlendSrc/_BlendDst (アイノウ cap2: three materials, keyword wrong twice).
    for (const [srcKey, dstKey] of BLEND_PAIRS) {
        if (floats[srcKey] == null || floats[dstKey] == null) continue;
        const src = floats[srcKey];
        const dst = floats[dstKey];
        if (src === 1 && dst === 0) continue; // opaque in this pair; another pair may blend
        // URP's _ALPHAPREMULTIPLY_ON multiplies colour by alpha in the shader
        // before Blend One OneMinusSrcAlpha: ordinary alpha blending here.
        if (src === 1 && (unity.keywords || []).includes('_ALPHAPREMULTIPLY_ON')) return { src: 5, dst };
        return { src, dst };
    }
    // This shader's transparent pass fixes its blend state in the shader.
    // Some exported materials retain unrelated opaque URP blend properties.
    if (unity?.shader === 'Prism/Unlit/Transparent') return { src: 5, dst: 10 };
    return null;
}

/** A light-adjust shader used as a transparent glass sheen (see unityBlend). */
export function isLightSheen(unity) {
    return /Texture_Add_Scroll_LightAdjust/.test(unity?.shader || '')
        && (unity.keywords || []).includes('_ALPHAPREMULTIPLY_ON')
        && /glass/i.test(unity.name || unity.materialName || '');
}

const loader = new THREE.TextureLoader();
const textureCache = new Map();
// Unity TextureWrapMode: 0 repeat, 1 clamp, 2 mirror, 3 mirror once.
const WRAP = { 0: THREE.RepeatWrapping, 1: THREE.ClampToEdgeWrapping, 2: THREE.MirroredRepeatWrapping, 3: THREE.MirroredRepeatWrapping };
// Stage textures whose Unity import wrap is not repeat (texture-wrap.json):
// the glTF export wrote REPEAT for every sampler.
let wrapModes = {};
function applyWrap(tex, uri) {
    const modes = wrapModes[uri];
    if (!tex || !modes) return;
    tex.wrapS = WRAP[modes[0]] ?? THREE.RepeatWrapping;
    tex.wrapT = WRAP[modes[1]] ?? THREE.RepeatWrapping;
    tex.needsUpdate = true;
}

function texture(base, uri) {
    if (!uri) return null;
    const key = base + uri;
    if (!textureCache.has(key)) {
        // Outside a browser (unit tests) there is no image loader: an empty
        // texture stands in, so the shader set-up can still be checked.
        const tex = typeof document === 'undefined' ? new THREE.Texture() : loader.load(base + uri);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.flipY = false;
        applyWrap(tex, uri);
        textureCache.set(key, tex);
    }
    return textureCache.get(key);
}

// Several patches can apply to one material (depth bias + scrolling, ...):
// chain their onBeforeCompile hooks and combine their program cache keys.
const patchKeys = new WeakMap();
export function addShaderPatch(material, key, patch) {
    const previous = material.onBeforeCompile;
    const keys = [...(patchKeys.get(material) || []), key];
    patchKeys.set(material, keys);
    material.onBeforeCompile = function onBeforeCompile(shader, renderer) {
        previous.call(this, shader, renderer);
        patch(shader, renderer);
    };
    const cacheKey = keys.join('|');
    material.customProgramCacheKey = () => cacheKey;
    material.needsUpdate = true;
}

/**
 * Giken shaders' _ZBias: a view-space depth shift in metres, positive towards
 * the camera (the floor sits at -0.05, its printed text at -0.04, shadows at
 * +0.05). Coplanar layers rely on it; without it they z-fight and flicker.
 * Only depth moves: the vertex keeps its screen position.
 */
function patchDepthBias(material, bias) {
    const uniform = { value: bias };
    addShaderPatch(material, `zbias`, shader => {
        shader.uniforms.gkZBias = uniform;
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float gkZBias;')
            .replace('#include <project_vertex>', `#include <project_vertex>
{
    vec4 gkBiased = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + gkZBias, mvPosition.w);
    gl_Position.z = gkBiased.z / gkBiased.w * gl_Position.w;
}`);
    });
}

/**
 * Upgrade every stage material in place. `base` is the stage folder URL
 * (texture URIs are relative to it); `unit` is world units per metre (the
 * stage root's scale). Returns { counts, update(time) }.
 */
export function upgradeStageMaterials(root, base, { unit = root.getWorldScale?.(new THREE.Vector3()).x || 1, wrap = {}, shaders = null, probe = null } = {}) {
    wrapModes = wrap || {};
    const time = { value: 0 };
    // AllinOne (particle) shaders animate by Unity's _Time.x = seconds / 20.
    const particleTime = { value: 0 };
    // Scene light colour of the Live's Lighting clips; Giken stage shaders
    // take it in by _LightInfluence (0 unlit, 1 fully lit).
    const stageLight = { value: new THREE.Color(1, 1, 1) };
    // Main light for shaders that shade by it (Prism/Effect/Water): direction
    // towards the light in Unity world space, colour x intensity as gamma values.
    const mainLight = { direction: { value: new THREE.Vector3(0, 1, 0) }, color: { value: new THREE.Vector3(1, 1, 1) } };
    // Planar reflection the water samples (the player's LiveFloor mirror).
    const reflection = { map: { value: null }, matrix: { value: new THREE.Matrix4() } };
    const waterMeshes = [];
    // Planar reflection GroundPlane samples (a LiveFloor mirror of the scene).
    const floorReflection = { map: { value: null }, matrix: { value: new THREE.Matrix4() } };
    const groundMeshes = [];
    // The scene's reflection cubemap (stage/reflection.json, export_reflection_probe.py).
    const environment = { map: { value: null }, scale: { value: 0 }, square: { value: 0 } };
    if (probe?.faces?.length === 6 && typeof document !== 'undefined') {
        const cube = new THREE.CubeTextureLoader().load(probe.faces.map(face => base + face));
        cube.colorSpace = THREE.NoColorSpace; // raw values, as the shader reads them (x scale)
        cube.generateMipmaps = true;
        cube.minFilter = THREE.LinearMipmapLinearFilter;
        environment.map.value = cube;
        environment.scale.value = (probe.scale ?? 1) * (probe.intensity ?? 1);
        // export_reflection_probe.py stores dark probes sqrt-encoded (value = png^2 x scale).
        environment.square.value = probe.encoding === 'sqrt' ? 1 : 0;
    }
    const counts = { blend: 0, scroll: 0, allinone: 0, lensflare: 0, zbias: 0, queued: 0, lit: 0, lightobject: 0, water: 0 };
    const seen = new Set();
    root.traverse(object => {
        if (!object.isMesh) return;
        // Unity draws by render queue first; three sorts by renderOrder first.
        const queues = [object.material].flat().map(material => material.userData?.unity?.queue).filter(queue => queue > 0);
        if (queues.length) {
            object.renderOrder = Math.max(...queues);
            counts.queued += 1;
        }
        for (const material of [object.material].flat()) {
            if (seen.has(material)) continue;
            seen.add(material);
            const unity = material.userData?.unity;
            if (!unity) continue;
            unity.name ||= material.name;
            // Unity hands colour properties to the shader gamma-decoded
            // (linear project); the converter wrote the serialized sRGB values
            // as glTF's linear baseColorFactor, which made every tint paler.
            if (!material.userData.gkLinearColor) {
                material.color.convertSRGBToLinear();
                material.userData.gkLinearColor = true;
            }
            const blend = unityBlend(unity, shaders);
            const pass = shaderPass(unity, shaders);
            if (isLightSheen(unity) && !shaderPass(unity, shaders)) material.color.multiplyScalar(unity.floats?._Intensity ?? 1);
            if (blend) {
                material.transparent = true;
                // The pass's ZWrite when known (AllinOne's _ZWriteMode can be on).
                material.depthWrite = pass ? Boolean(passValue(pass.zWrite, unity.floats)) : false;
                material.blending = THREE.CustomBlending;
                material.blendSrc = FACTOR[blend.src] ?? THREE.OneFactor;
                material.blendDst = FACTOR[blend.dst] ?? THREE.ZeroFactor;
                material.blendEquation = THREE.AddEquation;
                // Layers are composited as premultiplied images: alpha must say
                // how much of what is behind is covered. Additive light covers
                // nothing; ordinary blending covers by alpha.
                const additive = blend.dst === 1;
                material.blendSrcAlpha = additive ? THREE.ZeroFactor : THREE.OneFactor;
                material.blendDstAlpha = additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
                material.blendEquationAlpha = THREE.AddEquation;
                // three multiplies colour by alpha before blending unless told the
                // output is premultiplied; Unity's factors already say what to do.
                material.premultipliedAlpha = false;
                counts.blend += 1;
            }
            const floats = unity.floats || {};
            const shader = unity.shader || '';
            if (floats._ZBias) {
                patchDepthBias(material, floats._ZBias * unit);
                counts.zbias += 1;
            }
            // Receiver-driven properties (live-stage-timeline receivers): uniforms
            // a PRISM MaterialPropertyReceiver sets, found from the material's hook.
            const receiverHooks = {};
            // LightObjectAdjust's compiled shader has no scene-light input;
            // GroundPlane with its compiled pass lights itself (patchGroundPlane).
            const groundPlane = /^Giken\/3d\/GroundPlane/.test(shader) && Boolean(shaderPass(unity, shaders));
            if (groundPlane) {
                // Each floor samples the mirror at its own height (setFloorReflection).
                const ownReflection = { map: { value: floorReflection.map.value }, matrix: { value: floorReflection.matrix.value } };
                receiverHooks.lightInfluence = [patchGroundPlane(material, unity, base, time, mainLight, ownReflection, unit), 'z'];
                receiverHooks.floorReflection = ownReflection;
                if (!groundMeshes.includes(object)) groundMeshes.push(object);
                counts.ground = (counts.ground || 0) + 1;
            } else if (floats._LightInfluence > 0 && /^Giken\/3d\/(Texture|GroundPlane)/.test(shader)) {
                receiverHooks.lightInfluence = [patchStageLight(material, stageLight, floats._LightInfluence), 'value'];
                counts.lit += 1;
            }
            if (/BillBoard LensFlare/.test(shader)) {
                patchLensFlare(material, unity);
                object.frustumCulled = false; // the camera-facing quad changes its bounds
                counts.lensflare += 1;
            } else if (/^Giken\/3d\/LightObjectAdjust/.test(shader)) {
                patchLightObject(material, unity, base, time);
                counts.lightobject += 1;
            } else if (/^Giken\/3d\/Texture_Cubemap/.test(shader) && environment.map.value) {
                patchCubemap(material, unity, mainLight, environment, unit);
                counts.cubemap = (counts.cubemap || 0) + 1;
            } else if (/^Prism\/Effect\/Water/.test(shader)) {
                const water = patchWater(material, unity, base, time, mainLight, reflection, unit);
                receiverHooks.lightInfluence = [water.gkWaterA, 'x'];
                receiverHooks.mainST = water.gkMainST;
                waterMeshes.push(object);
                counts.water += 1;
            } else if (/Texture_Add_Scroll_LightAdjust/.test(shader) && shaderPass(unity, shaders)) {
                // Compiled shader (bundle jd322ky): main x _LightTex (second UV set)
                // x _Intensity x _Color in gamma; additive SrcAlpha/One by its pass.
                patchLightObject(material, unity, base, time, { lightUv1: Boolean(object.geometry?.attributes?.uv1) });
                counts.lightpanel = (counts.lightpanel || 0) + 1;
            } else if (/Texture_Add_Scroll_LightAdjust/.test(shader)) {
                patchScroll(material, {
                    time,
                    main: new THREE.Vector2(floats._SpeedM || 0, floats._SpeedMY || 0),
                    light: texture(base, unity.texs?._LightTex?.uri),
                    lightSpeed: new THREE.Vector2(floats._SpeedL || 0, floats._SpeedLY || 0),
                    intensity: floats._Intensity ?? 1,
                    rotate: 0,
                    mask: null,
                    alpha: 1,
                });
                counts.scroll += 1;
            } else if (/AllinOne/.test(shader)) {
                patchAllInOne(material, unity, base, particleTime);
                counts.allinone += 1;
            }
            // On the final hook: the timeline's per-renderer clones share it.
            if (Object.keys(receiverHooks).length) material.onBeforeCompile.gkReceivers = receiverHooks;
        }
    });
    return {
        counts,
        update(seconds) {
            time.value = seconds;
            particleTime.value = seconds / 20;
        },
        /** Scene light colour (linear RGB, intensity applied). */
        setLight(color) {
            stageLight.value.setRGB(color[0], color[1], color[2]);
        },
        /**
         * Main directional light: `color` as serialized (gamma) x intensity,
         * `direction` the glTF direction it shines along.
         */
        setMainLight({ color, direction } = {}) {
            if (color) mainLight.color.value.set(color[0], color[1], color[2]);
            if (direction) mainLight.direction.value.set(direction.x, -direction.y, -direction.z).normalize(); // towards the light, Unity X
        },
        /** Meshes drawn with the water shader (their world height places the mirror). */
        waterMeshes,
        /** Meshes drawn with GroundPlane (left out of their own mirror pass). */
        groundMeshes,
        /**
         * Planar reflection for GroundPlane floors: projective texture and
         * matrix (LiveFloor), for `meshes` (default: every floor).
         */
        setFloorReflection(map, matrix, meshes = groundMeshes) {
            for (const mesh of meshes) {
                for (const material of [mesh.material].flat()) {
                    // On the shader hook: the timeline's material clones share it.
                    const target = material.onBeforeCompile?.gkReceivers?.floorReflection;
                    if (!target) continue;
                    target.map.value = map;
                    target.matrix.value = matrix;
                }
            }
        },
        /** Planar reflection for the water: a projective texture and its matrix (LiveFloor). */
        setWaterReflection(map, matrix) {
            reflection.map.value = map;
            reflection.matrix.value = matrix;
        },
    };
}

/** Lit stage shaders: colour x mix(1, scene light, _LightInfluence). */
function patchStageLight(material, light, influence) {
    const amount = { value: influence };
    addShaderPatch(material, 'stage-light', shader => {
        shader.uniforms.gkStageLight = light;
        shader.uniforms.gkLightInfluence = amount;
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 gkStageLight;\nuniform float gkLightInfluence;')
            .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= mix(vec3(1.0), gkStageLight, gkLightInfluence);`);
    });
    return amount;
}

/** Camera-facing additive flare. Depth-buffer-wide soft occlusion is not
 * available in the export; ordinary depth testing still hides its centre
 * behind solid stage geometry. Flicker remains off until its game formula
 * can be verified from a capture. */
function patchLensFlare(material, unity) {
    const floats = unity.floats || {};
    const color = unity.colors?._BaseColor;
    if (color) {
        material.color.setRGB(color[0], color[1], color[2]).convertSRGBToLinear();
        material.opacity = color[3] ?? 1;
    }
    material.color.multiplyScalar(floats._BaseColorRGBIntensity ?? 1);
    material.side = THREE.DoubleSide;
    addShaderPatch(material, `scsp-lensflare-v1-${Boolean(floats._UsePreMultiplyAlpha)}`, shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
vec4 mvPosition = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
vec2 gkBillboardScale = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
mvPosition.xy += transformed.xy * gkBillboardScale;
gl_Position = projectionMatrix * mvPosition;`);
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
    vec4 gkFlareMap = texture2D(map, vMapUv);
    diffuseColor.rgb *= gkFlareMap.rgb;
    diffuseColor.a *= gkFlareMap.a;
#endif`);
    });
}

/** Scroll/rotate the main map, add a scrolling light map, mask alpha. */
function patchScroll(material, options) {
    const uniforms = {
        gkTime: options.time,
        gkMainSpeed: { value: options.main },
        gkMainRotate: { value: options.rotate },
        gkLightMap: { value: options.light },
        gkLightSpeed: { value: options.lightSpeed },
        gkLightIntensity: { value: options.light ? options.intensity : 0 },
        gkMaskMap: { value: options.mask },
        gkMainAlpha: { value: options.alpha },
    };
    // Not in userData: Material.copy() deep-copies that through JSON.
    addShaderPatch(material, `gk-scroll-${options.light ? 1 : 0}-${options.mask ? 1 : 0}`, shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
uniform float gkTime;
uniform vec2 gkMainSpeed;
uniform float gkMainRotate;
uniform sampler2D gkLightMap;
uniform vec2 gkLightSpeed;
uniform float gkLightIntensity;
uniform sampler2D gkMaskMap;
uniform float gkMainAlpha;`)
            .replace('#include <map_fragment>', `
#ifdef USE_MAP
    vec2 gkUv = vMapUv;
    if (gkMainRotate != 0.0) {
        float a = gkTime * gkMainRotate;
        vec2 c = gkUv - 0.5;
        gkUv = vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a)) + 0.5;
    }
    gkUv += gkTime * gkMainSpeed;
    vec4 sampledDiffuseColor = texture2D(map, gkUv);
    diffuseColor *= sampledDiffuseColor;
    if (gkLightIntensity > 0.0) diffuseColor.rgb += texture2D(gkLightMap, vMapUv + gkTime * gkLightSpeed).rgb * gkLightIntensity;
    if (gkMainAlpha != 1.0) diffuseColor.a *= gkMainAlpha;
#endif`);
        if (uniforms.gkMaskMap.value) {
            shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
#ifdef USE_MAP
    // Masks are either grey levels or white shapes in alpha.
    vec4 gkMask = texture2D(gkMaskMap, vMapUv);
    diffuseColor.a *= gkMask.r * gkMask.a;
#endif`);
        }
    });
}

// SCSP shades in gamma space (see patchAllInOne); these patches decode their
// inputs back to gamma values, compute as the game does, and re-encode.
const GK_GAMMA_GLSL = `
vec3 gkToGamma(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 gkToLinear(vec3 c) { c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
// glTF UVs run top-down; Unity's _ST and scrolling work bottom-up.
vec2 gkUnityST(vec2 uv, vec4 st, vec2 scroll) {
    vec2 u = vec2(uv.x, 1.0 - uv.y) * st.xy + st.zw + scroll;
    return vec2(u.x, 1.0 - u.y);
}`;

/** A texture without colour decoding (normal maps, distortion data). */
function dataTexture(base, uri) {
    if (!uri) return null;
    const key = `data:${base}${uri}`;
    if (!textureCache.has(key)) {
        const tex = typeof document === 'undefined' ? new THREE.Texture() : loader.load(base + uri);
        tex.colorSpace = THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.flipY = false;
        applyWrap(tex, uri);
        textureCache.set(key, tex);
    }
    return textureCache.get(key);
}

/**
 * Giken/3d/LightObjectAdjust as its compiled pixel shader computes it (SCSP
 * bundle 3lp2dva/lightobjectadjust, pass 0): the main texture (_MainTex_ST,
 * scrolled by timeline time x (_SpeedM, _SpeedMY)) x vertex colour x
 * _LightTex (own _ST, scrolled by (_SpeedL, _SpeedLY); white when unset) x
 * _Intensity x _Color.rgb, in gamma space and unclamped. It has no scene-light
 * input (_LightInfluence is not in its constant buffer). Its LDRBloom pass
 * sends whatever is brighter than _BloomThreshold to bloom; our bloom
 * thresholds the frame. The floating ball lamps (Intensity 3) glow this way.
 */
function patchLightObject(material, unity, base, time, { lightUv1 = false } = {}) {
    const floats = unity.floats || {};
    const light = texture(base, unity.texs?._LightTex?.uri);
    const uniforms = {
        gkTime: time,
        gkMainST: { value: textureST(unity, '_MainTex') },
        gkLightST: { value: textureST(unity, '_LightTex') },
        gkSpeed: { value: new THREE.Vector4(floats._SpeedM || 0, floats._SpeedMY || 0, floats._SpeedL || 0, floats._SpeedLY || 0) },
        gkLightMap: { value: light },
        gkIntensity: { value: floats._Intensity ?? 1 },
    };
    applyWrap(material.map, unity.texs?._MainTex?.uri);
    // Texture_Add_Scroll_LightAdjust reads _LightTex with the second UV set.
    addShaderPatch(material, `gk-lightobject-v2-${light ? 1 : 0}${lightUv1 ? 'u1' : ''}`, shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>
varying vec2 vGkUv;
varying vec2 vGkUv1;
${lightUv1 ? '#ifndef USE_UV1\nattribute vec2 uv1;\n#endif' : ''}`)
            .replace('#include <uv_vertex>', `#include <uv_vertex>
vGkUv = uv;
vGkUv1 = ${lightUv1 ? 'uv1' : 'uv'};`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
varying vec2 vGkUv;
varying vec2 vGkUv1;
uniform float gkTime;
uniform vec4 gkMainST;
uniform vec4 gkLightST;
uniform vec4 gkSpeed;
uniform sampler2D gkLightMap;
uniform float gkIntensity;${GK_GAMMA_GLSL}`)
            .replace('#include <map_fragment>', `
    vec3 gkColor = gkToGamma(diffuseColor.rgb); // _Color, as serialized
    vec4 gkMain = vec4(1.0);
#ifdef USE_MAP
    gkMain = texture2D(map, gkUnityST(vGkUv, gkMainST, gkTime * gkSpeed.xy));
#endif
    vec3 gkRgb = gkToGamma(gkMain.rgb);
${light ? '    gkRgb *= gkToGamma(texture2D(gkLightMap, gkUnityST(vGkUv1, gkLightST, gkTime * gkSpeed.zw)).rgb);' : ''}
    diffuseColor = vec4(gkToLinear(gkRgb * gkIntensity * gkColor), diffuseColor.a * gkMain.a);`);
    });
}

/**
 * Prism/Effect/Water as its compiled pixel shader computes it (SCSP bundle
 * buzmwbq/water, pass ForwardLit), in gamma space, Unity world metres:
 *  - value noise (the shader's integer hash) of uv x 10 +- t shifts the bump
 *    normal sideways by _DistortionStrength (t = time x _DistortionSpeed);
 *  - GGX specular of the main light (_SpecularColor, _SpecularRoughness),
 *    tinted by mix(1, light colour, _LightInfluence);
 *  - _MainTex, offset by the _Distortion texture (itself sampled through
 *    noise), times smoothstep(0.4, 0.7, N.L) and the tint; plus
 *    _ScatteringColor scattering, both scaled by depth below
 *    _WaterSurfaceHeight over _DepthThreshold; then mixed towards the
 *    texture colour by _TextureColorInfluence;
 *  - + planar reflection x (1 - V.N) x _ReflectionStrength.
 * The game reflects the whole scene; ours reflects the idols only (the
 * player's LiveFloor mirror). The vertex waves (3 cm) are left out.
 */
function patchWater(material, unity, base, time, mainLight, reflection, unit) {
    const floats = unity.floats || {};
    const colors = unity.colors || {};
    const bump = dataTexture(base, unity.texs?._BumpMap?.uri);
    const distortion = dataTexture(base, unity.texs?._Distortion?.uri);
    const rgb = (value, fallback) => new THREE.Vector3(...(Array.isArray(value) ? value.slice(0, 3) : fallback));
    const uniforms = {
        gkTime: time,
        gkUnit: { value: unit },
        gkLightDir: mainLight.direction,
        gkLightColor: mainLight.color,
        gkBumpMap: { value: bump },
        gkBumpST: { value: textureST(unity, '_BumpMap') },
        gkDistortMap: { value: distortion },
        gkDistortST: { value: textureST(unity, '_Distortion') },
        gkMainST: { value: textureST(unity, '_MainTex') },
        // (_LightInfluence, _TextureColorInfluence, _BumpScale, _DepthThreshold)
        gkWaterA: { value: new THREE.Vector4(floats._LightInfluence ?? 1, floats._TextureColorInfluence ?? 0.5, floats._BumpScale ?? 1, Math.max(1e-4, floats._DepthThreshold ?? 0.5)) },
        // (_ScatteringDensity, _ScatteringIntensity, _WaterSurfaceHeight, _DistortionStrength)
        gkWaterB: { value: new THREE.Vector4(floats._ScatteringDensity ?? 1, floats._ScatteringIntensity ?? 1, floats._WaterSurfaceHeight ?? 0, floats._DistortionStrength ?? 0) },
        // (_DistortionSpeed, _ReflectionStrength, _RefrectionDistortionScale, _SpecularRoughness)
        gkWaterC: { value: new THREE.Vector4(floats._DistortionSpeed ?? 0, floats._ReflectionStrength ?? 0, floats._RefrectionDistortionScale ?? 0, floats._SpecularRoughness ?? 0.5) },
        gkScatterColor: { value: rgb(colors._ScatteringColor, [0, 0, 0]) },
        gkSpecularColor: { value: rgb(colors._SpecularColor, [0, 0, 0]) },
        gkReflectMap: reflection.map,
        gkReflectMatrix: reflection.matrix,
    };
    material.userData.gkWater = true;
    addShaderPatch(material, `gk-water-v1-${bump ? 1 : 0}${distortion ? 1 : 0}`, shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>
uniform mat4 gkReflectMatrix;
varying vec2 vGkUv;
varying vec3 vGkWorld;
varying vec3 vGkWorldNormal;
varying vec4 vGkReflectUv;`)
            .replace('#include <project_vertex>', `#include <project_vertex>
vGkUv = uv;
vec4 gkWorld = modelMatrix * vec4(transformed, 1.0);
vGkWorld = gkWorld.xyz;
vGkWorldNormal = normalize(mat3(modelMatrix) * normal); // MeshBasicMaterial has no objectNormal
vGkReflectUv = gkReflectMatrix * gkWorld;`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
varying vec2 vGkUv;
varying vec3 vGkWorld;
varying vec3 vGkWorldNormal;
varying vec4 vGkReflectUv;
uniform float gkTime;
uniform float gkUnit;
uniform vec3 gkLightDir;
uniform vec3 gkLightColor;
uniform sampler2D gkBumpMap;
uniform vec4 gkBumpST;
uniform sampler2D gkDistortMap;
uniform vec4 gkDistortST;
uniform vec4 gkMainST;
uniform vec4 gkWaterA;
uniform vec4 gkWaterB;
uniform vec4 gkWaterC;
uniform vec3 gkScatterColor;
uniform vec3 gkSpecularColor;
uniform sampler2D gkReflectMap;${GK_GAMMA_GLSL}
uint gkMix(uint h) { h ^= h >> 16u; h *= 0x85ebca77u; h ^= h >> 13u; h *= 0xc2b2ae3du; h ^= h >> 16u; return h; }
float gkHash(vec2 cell) {
    uvec2 c = uvec2(max(cell, 0.0));
    uint h = gkMix(c.y * 0x2c9277b5u + 0xac564b05u) + c.x;
    return float(gkMix(h * 0x2c9277b5u + 0xac564b05u) & 0x00ffffffu) * (1.0 / 16777216.0);
}
vec2 gkGl(vec2 unityUv) { return vec2(unityUv.x, 1.0 - unityUv.y); }
float gkNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float bottom = mix(gkHash(i), gkHash(i + vec2(1.0, 0.0)), u.x);
    float top = mix(gkHash(i + vec2(0.0, 1.0)), gkHash(i + vec2(1.0, 1.0)), u.x);
    return mix(bottom, top, u.y);
}`)
            .replace('#include <map_fragment>', `
{
    // Unity space: metres, X mirrored back from glTF; uv as Unity reads it.
    vec3 gkPos = vGkWorld / gkUnit * vec3(-1.0, 1.0, 1.0);
    vec3 gkCam = cameraPosition / gkUnit * vec3(-1.0, 1.0, 1.0);
    vec3 gkN0 = normalize(vGkWorldNormal * vec3(-1.0, 1.0, 1.0));
    vec3 gkL = normalize(gkLightDir);
    vec2 uv = vec2(vGkUv.x, 1.0 - vGkUv.y) * gkMainST.xy + gkMainST.zw;
    float t = gkTime * gkWaterC.x;
    vec2 gkOff = vec2(gkNoise(uv * 10.0 + t), gkNoise(uv * 10.0 - t)) - 0.5;
    vec4 gkBump = texture2D(gkBumpMap, gkGl(uv * gkBumpST.xy + gkBumpST.zw));
    vec3 gkTn;
    gkTn.xy = vec2(gkBump.x * gkBump.w, gkBump.y) * 2.0 - 1.0;
    gkTn.z = max(sqrt(1.0 - min(dot(gkTn.xy, gkTn.xy), 1.0)), 0.0);
    vec3 N = normalize(gkTn * gkWaterA.z + gkN0);
    vec3 T = vec3(N.z, 0.0, -N.x) * inversesqrt(max(N.z * N.z + N.x * N.x, 1e-8));
    vec3 B = cross(N, T) * gkOff.y;
    vec3 N2 = normalize((T * gkOff.x + B) * gkWaterB.w + N);
    vec3 V = normalize(gkCam - gkPos);
    vec3 H = normalize(gkL + V);
    float nh = clamp(dot(N2, H), 0.0, 1.0);
    float lh = clamp(dot(gkL, H), 0.0, 1.0);
    float rough = gkWaterC.w;
    float a2 = rough * rough * rough * rough;
    float d = nh * nh * (a2 - 1.0) + 1.0;
    float D = a2 / (3.14159 * d * d);
    float f5 = pow(1.0 - lh, 5.0);
    vec3 tint = mix(vec3(1.0), gkLightColor, gkWaterA.x);
    vec3 t2 = tint * tint;
    vec3 F = gkSpecularColor * t2 + (1.0 - gkSpecularColor * t2) * f5;
    float nv = clamp(dot(N2, V), 0.0, 1.0);
    float nl = clamp(dot(N2, gkL), 0.0, 1.0);
    float k = (rough + 1.0) * (rough + 1.0) * 0.125;
    float G = nl / (nl * (1.0 - k) + k) * (nv / (nv * (1.0 - k) + k));
    vec3 spec = D * F * G / (4.0 * nv * nl + 0.001) * nl;
    float gkReflect = clamp(1.0 - dot(V, N), 0.0, 1.0) * gkWaterC.y;
    float gkLit = smoothstep(0.4, 0.7, clamp(dot(N, gkL), 0.0, 1.0));
    vec2 uv2 = uv * gkDistortST.xy + gkDistortST.zw;
    vec2 gkOff2 = vec2(gkNoise(uv2 * 5.0 + t), gkNoise(uv2 * 5.0 - t)) - 0.5;
    vec2 gkDistUv = (gkOff2 * gkWaterB.w + uv) * gkDistortST.xy + gkDistortST.zw;
    vec2 gkDist = (texture2D(gkDistortMap, gkGl(gkDistUv)).xy - 0.5) * gkWaterB.w;
    vec3 gkBase = vec3(1.0);
#ifdef USE_MAP
    gkBase = gkToGamma(texture2D(map, gkGl(gkDist + uv)).rgb);
#endif
    gkBase *= gkLit;
    vec3 gkDiffuse = tint * gkBase;
    float th = gkWaterA.w;
    float s = th * 0.25;
    float dens = gkWaterB.x;
    vec3 scatter = s * gkScatterColor * ((1.0 - exp(-dens * s)) + (1.0 - exp(-dens * th * 0.5)) + (1.0 - exp(-dens * th * 0.75)));
    gkDiffuse += scatter * gkWaterB.y;
    float depth = clamp(max(gkWaterB.z - gkPos.y, 0.0) / th, 0.0, 1.0);
    vec3 gkRgb = gkDiffuse * depth + spec;
    gkRgb = mix(gkRgb, gkBase * tint, gkWaterA.y);
    vec4 gkMirror = texture2DProj(gkReflectMap, vGkReflectUv + vec4(gkDist * gkWaterC.z, 0.0, 0.0) * vGkReflectUv.w);
    gkRgb += gkReflect * gkToGamma(gkMirror.rgb);
    // Alpha is the depth factor: the pass blends One/OneMinusSrcAlpha, so the
    // pool floor (tiles, logo) shows through shallow water.
    diffuseColor = vec4(gkToLinear(clamp(gkRgb, 0.0, 1.0)), depth);
}`);
    });
    return uniforms;
}

/**
 * Giken/3d/Texture_Cubemap: URP-style PBR as its compiled pixel shader
 * (bundle i5ponoy, pass 0) computes it, in gamma space: albedo = _MainTex x
 * _Color; diffuse = albedo x (1 - _Metallic), F0 = mix(0.04, albedo, _Metallic);
 * the main light's GGX term; the scene's reflection cubemap (unity_SpecCube0,
 * stage/reflection.json) at mip roughness x (1.7 - 0.7 roughness) x 6 with
 * Schlick fresnel; the flat ambient (black in the night Lives) is left out.
 * Metallic floats and rails therefore read dark with highlights, not white.
 * The stage light tint (_LightInfluence) is applied after, by patchStageLight.
 */
function patchCubemap(material, unity, mainLight, environment, unit) {
    const floats = unity.floats || {};
    const uniforms = {
        gkUnit: { value: unit },
        gkLightDir: mainLight.direction,
        gkLightColor: mainLight.color,
        gkEnvMap: environment.map,
        gkEnvScale: environment.scale,
        gkEnvSquare: environment.square,
        gkPbr: { value: new THREE.Vector2(Math.max(0.02, floats._Roughness ?? 0.5), floats._Metallic ?? 0) },
    };
    addShaderPatch(material, 'gk-cubemap-v1', shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vGkWorld;\nvarying vec3 vGkWorldNormal;')
            .replace('#include <project_vertex>', `#include <project_vertex>
vGkWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vGkWorldNormal = normalize(mat3(modelMatrix) * normal);`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
varying vec3 vGkWorld;
varying vec3 vGkWorldNormal;
uniform float gkUnit;
uniform vec3 gkLightDir;
uniform vec3 gkLightColor;
uniform samplerCube gkEnvMap;
uniform float gkEnvScale;
uniform float gkEnvSquare;
uniform vec2 gkPbr;${GK_GAMMA_GLSL}`)
            .replace('#include <map_fragment>', `
{
    vec4 gkAlbedo = vec4(gkToGamma(diffuseColor.rgb), diffuseColor.a);
#ifdef USE_MAP
    vec4 gkTex = texture2D(map, vMapUv);
    gkAlbedo *= vec4(gkToGamma(gkTex.rgb), gkTex.a);
#endif
    float rough = gkPbr.x;
    float metal = gkPbr.y;
    vec3 N = normalize(vGkWorldNormal * vec3(-1.0, 1.0, 1.0)); // Unity space
    if (!gl_FrontFacing) N = -N;
    vec3 P = vGkWorld / gkUnit * vec3(-1.0, 1.0, 1.0);
    vec3 V = normalize(cameraPosition / gkUnit * vec3(-1.0, 1.0, 1.0) - P);
    vec3 L = normalize(gkLightDir);
    vec3 H = normalize(L + V);
    vec3 diffuse = gkAlbedo.rgb * (1.0 - metal);
    vec3 F0 = mix(vec3(0.04), gkAlbedo.rgb, metal);
    float nl = clamp(dot(N, L), 0.0, 1.0);
    float nh = clamp(dot(N, H), 0.0, 1.0);
    float lh = clamp(dot(L, H), 0.0, 1.0);
    float nv = abs(dot(N, V));
    float a = rough * rough;
    float a2 = a * a;
    float d = nh * nh * (a2 - 1.0) + 1.00001;
    float specTerm = a2 / ((d * d) * max(0.1, lh * lh) * (a * 4.0 + 2.0));
    vec3 direct = (diffuse + F0 * specTerm) * gkLightColor * nl;
    vec3 R = reflect(-V, N);
    float mip = rough * (1.7 - 0.7 * rough) * 6.0;
    vec3 env = textureLod(gkEnvMap, R, mip).rgb;
    env = mix(env, env * env, gkEnvSquare) * gkEnvScale;
    float fresnel = pow(1.0 - min(nv, 1.0), 5.0);
    vec3 gkRgb = env * (F0 + (1.0 - F0) * fresnel) + direct;
    diffuseColor = vec4(gkToLinear(clamp(gkRgb, 0.0, 8.0)), gkAlbedo.a);
}`);
    });
}

/**
 * Giken/3d/GroundPlane as its compiled pixel shader computes it (bundle
 * 2e44h7g, pass 0; the same program as capture nightp1 ps 1372214), in gamma
 * space:
 *  - albedo = _MainTex (uv.x scrolled by time x _SpeedM) x _Color; diffuse =
 *    albedo x (1 - _Metallic), F0 = mix(0.04, albedo, _Metallic) (no
 *    _RoughnessMap/_MetallicMap on these materials: the white defaults);
 *  - the main light: colour x mix(1, light colour, _LightInfluence) x N.L
 *    (the game's global tint equals the main light colour in every capture),
 *    times diffuse + sqrt(D x F x V) with a = max(r^2, 1/128),
 *    D = a^2 / (pi (NH^2 (a^2 - 1) + 1)^2), Schlick F on L.H and
 *    V = 1 / (LH^2 (1 - k^2) + k^2), k = a / 2;
 *  - + F0 x the planar reflection at the screen position (the scene mirrored
 *    in the floor plane; the player's LiveFloor mirror of stage and idols);
 *  - the ambient SH and the additional lights are zero / disabled in every
 *    nightp capture and are left out; the shadow strength is 0.
 * Result clamped to [0, 8]. The normal map (_BumpScale) uses the main UV.
 */
function patchGroundPlane(material, unity, base, time, mainLight, floorReflection, unit) {
    const floats = unity.floats || {};
    const bump = floats._UseNormalMap !== 0 ? dataTexture(base, unity.texs?._BumpMap?.uri) : null;
    const uniforms = {
        gkTime: time,
        gkUnit: { value: unit },
        gkLightDir: mainLight.direction,
        gkLightColor: mainLight.color,
        gkReflectMap: floorReflection.map,
        gkReflectMatrix: floorReflection.matrix,
        gkBumpMap: { value: bump },
        // (_Roughness, _Metallic, _LightInfluence, _BumpScale)
        gkGround: { value: new THREE.Vector4(floats._Roughness ?? 0.5, floats._Metallic ?? 0, floats._LightInfluence ?? 1, floats._BumpScale ?? 1) },
        gkSpeed: { value: floats._SpeedM || 0 },
    };
    addShaderPatch(material, `gk-ground-v1-${bump ? 1 : 0}`, shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>
uniform mat4 gkReflectMatrix;
varying vec3 vGkWorld;
varying vec3 vGkWorldNormal;
varying vec4 vGkReflectUv;`)
            .replace('#include <project_vertex>', `#include <project_vertex>
vec4 gkWorld = modelMatrix * vec4(transformed, 1.0);
vGkWorld = gkWorld.xyz;
vGkWorldNormal = normalize(mat3(modelMatrix) * normal);
vGkReflectUv = gkReflectMatrix * gkWorld;`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
varying vec3 vGkWorld;
varying vec3 vGkWorldNormal;
varying vec4 vGkReflectUv;
uniform float gkTime;
uniform float gkUnit;
uniform vec3 gkLightDir;
uniform vec3 gkLightColor;
uniform sampler2D gkReflectMap;
uniform sampler2D gkBumpMap;
uniform vec4 gkGround;
uniform float gkSpeed;${GK_GAMMA_GLSL}`)
            .replace('#include <map_fragment>', `
{
    vec4 gkAlbedo = vec4(gkToGamma(diffuseColor.rgb), diffuseColor.a);
    vec2 gkUv = vec2(0.0);
#ifdef USE_MAP
    gkUv = vMapUv + vec2(gkTime * gkSpeed, 0.0);
    vec4 gkTex = texture2D(map, gkUv);
    gkAlbedo *= vec4(gkToGamma(gkTex.rgb), gkTex.a);
#endif
    // Unity space: metres, X mirrored back from glTF; uv bottom-up.
    vec3 P = vGkWorld / gkUnit * vec3(-1.0, 1.0, 1.0);
    vec3 N = normalize(vGkWorldNormal * vec3(-1.0, 1.0, 1.0));
    if (!gl_FrontFacing) N = -N;
#if defined(USE_MAP) && ${bump ? 1 : 0}
    {
        vec4 gkB = texture2D(gkBumpMap, gkUv);
        vec2 xy = (vec2(gkB.x * gkB.w, gkB.y) * 2.0 - 1.0) * gkGround.w;
        float z = max(sqrt(1.0 - min(dot(xy, xy), 1.0)), 0.0);
        // Tangent frame from the Unity-space position and UV derivatives.
        vec2 uvU = vec2(gkUv.x, 1.0 - gkUv.y);
        vec3 dp1 = dFdx(P), dp2 = dFdy(P);
        vec2 du1 = dFdx(uvU), du2 = dFdy(uvU);
        vec3 T = dp1 * du2.y - dp2 * du1.y;
        vec3 B = dp2 * du1.x - dp1 * du2.x;
        float det = du1.x * du2.y - du2.x * du1.y;
        T *= sign(det);
        B *= sign(det);
        T = normalize(T - N * dot(N, T));
        B = normalize(B - N * dot(N, B));
        if (all(greaterThan(abs(vec2(det)), vec2(1e-12)))) N = normalize(T * xy.x + B * xy.y + N * z);
    }
#endif
    float rough = max(gkGround.x, 0.0);
    float metal = gkGround.y;
    vec3 V = normalize(cameraPosition / gkUnit * vec3(-1.0, 1.0, 1.0) - P);
    vec3 L = normalize(gkLightDir);
    vec3 H = normalize(L + V);
    vec3 diffuse = gkAlbedo.rgb * (1.0 - metal);
    vec3 F0 = mix(vec3(0.04), gkAlbedo.rgb, metal);
    float nl = clamp(dot(N, L), 0.0, 1.0);
    float nh = clamp(dot(N, H), 0.0, 1.0);
    float lh = clamp(dot(L, H), 0.0, 1.0);
    float a = max(rough * rough, 0.0078125);
    float a2 = a * a;
    float d = nh * nh * (a2 - 1.0) + 1.0;
    float D = a2 / max(d * d * 3.141593, 1e-8);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - lh, 5.0);
    float k = a * 0.5;
    float Vis = 1.0 / (lh * lh * (1.0 - k * k) + k * k);
    vec3 spec = sqrt(D * F * Vis);
    vec3 light = gkLightColor * mix(vec3(1.0), gkLightColor, gkGround.z) * nl;
    vec4 gkMirror = texture2DProj(gkReflectMap, vGkReflectUv);
    vec3 gkRgb = (diffuse + spec) * light + F0 * gkToGamma(gkMirror.rgb);
    diffuseColor = vec4(gkToLinear(clamp(gkRgb, 0.0, 8.0)), gkAlbedo.a);
}`);
    });
    return uniforms.gkGround;
}

/** A texture's Unity _ST (tiling xy, offset zw) as stored by the converter. */
function textureST(unity, name) {
    const st = unity.texs?.[name]?.st;
    return new THREE.Vector4(...(Array.isArray(st) && st.length === 4 ? st : [1, 1, 0, 0]));
}

/**
 * Custom/AllinOne(ParticleSystem). Each texture (main, sub, mask) takes its
 * own Unity tiling, scroll and rotation (about _CenterEdit, in tiled UV
 * space); UV motion only runs with _UVSwitch on (the shader's keyword).
 *  - Without SubTex the main texture is the surface; the mask cuts its alpha.
 *  - With SubTex the sub texture is the base and the main texture blends over
 *    it by _MainMode (Normal/Additive/Multiply), scaled by _MainAlpha; the
 *    mask cuts whichever layers _MainMaskMode/_SubMaskMode name. Deco_E's
 *    clouds take a 30 % rainbow multiply this way.
 *  - Deco_G draws one circle texture as main and mask with different tiling
 *    offsets and rotation speeds; their intersection is the MV's leaves.
 *  - Fresnel fades the surface by view angle: the beam volumes' soft edges.
 */
export function patchAllInOne(material, unity, base, time) {
    const floats = unity.floats || {};
    const motionOn = floats._UVSwitch !== 0;
    const motion = prefix => new THREE.Vector4(
        motionOn ? floats[`_${prefix}AutoScrollX`] || 0 : 0,
        motionOn ? floats[`_${prefix}AutoScrollY`] || 0 : 0,
        motionOn ? floats[`_${prefix}AutoRotate`] || 0 : 0,
        motionOn ? THREE.MathUtils.degToRad(floats[`_${prefix}Rotate`] || 0) : 0,
    );
    applyWrap(material.map, unity.texs?._MainTex?.uri);
    const mask = floats._MaskSwitch !== 0 ? texture(base, unity.texs?._MaskTex?.uri) : null;
    const sub = floats._SubSwitch === 1 ? texture(base, unity.texs?._SubTex?.uri) : null;
    const fresnel = floats._FresnelSwitch === 1;
    const mainMode = Math.round(floats._MainMode || 0); // 0 normal, 1 additive, 2 multiply, 3 overlay
    // _ColMode: how _Color applies to the result. 3 (overlay) overlays it,
    // alpha included, as the captured shader does: the spot cones' base alpha
    // 0 raised to 2 by the fade script saturates them into the MV's white beams.
    const colorOverlay = floats._ColorSwitch === 1 && Math.round(floats._ColMode || 0) === 3;
    const maskMain = Boolean(mask) && (!sub || floats._MainMaskMode === 1);
    const maskSub = Boolean(mask) && Boolean(sub) && floats._SubMaskMode === 1;
    const uniforms = {
        gkTime: time,
        gkCenter: { value: new THREE.Vector2(floats._CenterEditX ?? 0.5, floats._CenterEditY ?? 0.5) },
        gkMainST: { value: textureST(unity, '_MainTex') },
        gkMainMotion: { value: motion('Main') },
        gkMainAlpha: { value: floats._MainAlpha ?? 1 },
        gkSubMap: { value: sub },
        gkSubST: { value: textureST(unity, '_SubTex') },
        gkSubMotion: { value: motion('Sub') },
        gkSubAlpha: { value: floats._SubAlpha ?? 1 },
        gkMaskMap: { value: mask },
        gkMaskST: { value: textureST(unity, '_MaskTex') },
        gkMaskMotion: { value: motion('Mask') },
        // Power, contrast (scale), offset (bias), invert.
        gkFresnel: { value: new THREE.Vector4(floats._Pow ?? 1, floats._Con ?? 1, floats._Off ?? 0, floats._Inb ?? 1) },
        // Output gain: the stage fade script's value (live-stage-timeline
        // SCRIPT_FLOATS), applied to colour and alpha at the end like the
        // captured shader's final multiplier. 0 hides an additive beam.
        gkGain: { value: 1 },
    };
    material.userData.gkAllInOne = { mask: Boolean(mask), sub: Boolean(sub), fresnel, mainMode, colorOverlay };
    // The game blends in gamma space. With SrcAlpha/OneMinusSrcAlpha an HDR
    // colour (the star's _Color 2.0, 1.8, 1.2 at _MainAlpha 0.3) adds c x a to
    // the gamma image; converting c to linear first (4.9) burnt it into solid
    // yellow. Output toLinear(c x a) / a instead: exact over black, close over
    // dark backgrounds.
    const sourceBlend = unityBlend(unity);
    const gammaAlpha = Boolean(sourceBlend) && sourceBlend.src === 5 && sourceBlend.dst === 10;
    const key = `gk-allinone-v9-${maskMain ? 1 : 0}${maskSub ? 1 : 0}-${sub ? mainMode : 'n'}-${fresnel ? 1 : 0}-${colorOverlay ? 1 : 0}-${gammaAlpha ? 'g' : 'l'}`;
    const blend = {
        0: 'gkRgb = mix(gkSub.rgb, gkMain.rgb, gkMainA); gkA = gkSubA + gkMainA * (1.0 - gkSubA);',
        1: 'gkRgb = gkSub.rgb + gkMain.rgb * gkMainA; gkA = gkSubA;',
        // Multiply, as the captured AllinOne shader (アイノウ cap2) composes it:
        // main tints the sub where both are present, each shows alone where the
        // other is clear. With an opaque sub this is sub * mix(1, main, mainA).
        2: 'gkRgb = gkMain.rgb * (1.0 - gkSubA) + gkMain.rgb * gkMainA * gkSub.rgb * gkSubA + (1.0 - gkMainA) * gkSub.rgb; gkA = gkMainA + gkSubA * (1.0 - gkMainA);',
        3: 'gkRgb = mix(gkSub.rgb, mix(2.0 * gkSub.rgb * gkMain.rgb, 1.0 - 2.0 * (1.0 - gkSub.rgb) * (1.0 - gkMain.rgb), step(0.5, gkSub.rgb)), gkMainA); gkA = gkSubA;',
    }[mainMode] || '';
    addShaderPatch(material, key, shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>
varying vec2 vGkUv;
varying vec3 vGkViewNormal;
varying vec3 vGkViewDir;`)
            .replace('#include <project_vertex>', `#include <project_vertex>
vGkUv = uv;
vGkViewNormal = normalMatrix * normal;
vGkViewDir = -mvPosition.xyz;`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
varying vec2 vGkUv;
varying vec3 vGkViewNormal;
varying vec3 vGkViewDir;
uniform float gkTime;
uniform vec2 gkCenter;
uniform vec4 gkMainST;
uniform vec4 gkMainMotion;
uniform float gkMainAlpha;
uniform sampler2D gkSubMap;
uniform vec4 gkSubST;
uniform vec4 gkSubMotion;
uniform float gkSubAlpha;
uniform sampler2D gkMaskMap;
uniform vec4 gkMaskST;
uniform vec4 gkMaskMotion;
uniform vec4 gkFresnel;
uniform float gkGain;
// SCSP shades its stage in gamma space: textures are UNORM (raw sRGB values),
// _Color is used as serialized, and the final composite decodes the scene
// buffer from sRGB (アイノウ cap2 ps_58903). Ours samples decoded textures and
// works in linear light, which left additive beams ~5x too weak. The effect
// is computed in gamma and its result decoded back to linear for our target.
vec3 gkToGamma(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 gkToLinear(vec3 c) { c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
// glTF UVs run top-down; Unity's _ST, rotation and scroll work bottom-up.
vec2 gkUnityUv(vec4 st, vec4 motion) {
    vec2 uv = vec2(vGkUv.x, 1.0 - vGkUv.y) * st.xy + st.zw;
    float a = motion.w + gkTime * motion.z;
    if (a != 0.0) {
        vec2 c = uv - gkCenter;
        uv = vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a)) + gkCenter;
    }
    uv += gkTime * motion.xy;
    return vec2(uv.x, 1.0 - uv.y);
}`)
            .replace('#include <map_fragment>', `
    vec4 gkMain = vec4(1.0);
    vec4 gkColor = vec4(gkToGamma(diffuseColor.rgb), diffuseColor.a); // (_Color, opacity), as serialized
#ifdef USE_MAP
    gkMain = texture2D(map, gkUnityUv(gkMainST, gkMainMotion));
    gkMain.rgb = gkToGamma(gkMain.rgb);
#endif
${mask ? `    // Masks are either grey levels or white shapes in alpha.
    vec4 gkMaskSample = texture2D(gkMaskMap, gkUnityUv(gkMaskST, gkMaskMotion));
    gkMaskSample.rgb = gkToGamma(gkMaskSample.rgb);
    float gkMask = gkMaskSample.r * gkMaskSample.a;` : '    float gkMask = 1.0;'}
    float gkMainA = gkMain.a * gkMainAlpha${maskMain ? ' * gkMask' : ''};
${sub ? `    vec4 gkSub = texture2D(gkSubMap, gkUnityUv(gkSubST, gkSubMotion));
    gkSub.rgb = gkToGamma(gkSub.rgb);
    float gkSubA = gkSub.a * gkSubAlpha${maskSub ? ' * gkMask' : ''};
    vec3 gkRgb;
    float gkA;
    ${blend}
    vec4 gkResult = vec4(gkRgb, gkA);` : '    vec4 gkResult = vec4(gkMain.rgb, gkMainA);'}
${colorOverlay ? `    diffuseColor = clamp(mix(2.0 * gkResult * gkColor, 1.0 - 2.0 * (1.0 - gkResult) * (1.0 - gkColor), step(0.5, gkResult)), 0.0, 1.0);` : '    diffuseColor = gkColor * gkResult;'}
${fresnel ? `    // As the captured AllinOne computes it (vs/ps 49067/50078): the signed,
    // unclamped N.V from the vertex shader, f = pow(max(N.V * _Con + _Off, 0), _Pow);
    // _Inb 1 keeps f (facing centre bright, silhouette and back faces dark),
    // 0 takes 1 - f. Colour and alpha alike, so it also fades One One beams.
    float gkNdv = dot(normalize(vGkViewNormal), normalize(vGkViewDir));
    float gkRim = pow(max(gkNdv * gkFresnel.y + gkFresnel.z, 1e-6), gkFresnel.x);
    diffuseColor *= clamp(gkFresnel.w > 0.5 ? gkRim : 1.0 - gkRim, 0.0, 1.0);` : ''}
    diffuseColor.rgb = min(diffuseColor.rgb, 2.0); // the game clamps before the _Alpha receiver
    diffuseColor *= gkGain;
${gammaAlpha ? `    {
        float gkA = clamp(diffuseColor.a, 0.0, 1.0);
        diffuseColor.rgb = gkA > 1e-4 ? gkToLinear(diffuseColor.rgb * gkA) / gkA : vec3(0.0);
    }` : '    diffuseColor.rgb = gkToLinear(diffuseColor.rgb);'}`);
    });
    // For inspection: the timeline's material clones share this hook.
    material.onBeforeCompile.gkAllInOneUniforms = uniforms;
}
