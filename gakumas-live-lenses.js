import * as THREE from './vendor/three/build/three.module.js';

// LiveLightBasic targets a single renderer in each fixture. Its _DefMap
// has the actual emitter layout in G (19 cells on the moving head). The
// rest of the same mesh is the metal housing and must stay unlit.
function bindEmission(material, defMap, color) {
    material.onBeforeCompile = shader => {
        shader.uniforms.gkLensDef = { value: defMap };
        shader.uniforms.gkLensEmission = { value: color };
        shader.fragmentShader = `uniform sampler2D gkLensDef;
uniform vec3 gkLensEmission;
${shader.fragmentShader}`.replace('#include <output_fragment>', `
    float lensMask = max(texture2D(gkLensDef, vMapUv).g - 0.02, 0.0);
    outgoingLight += lensMask * gkLensEmission;
    #include <output_fragment>`);
    };
    material.customProgramCacheKey = () => 'gk-live-lens-def-v1';
}

// Called after the rig has given each mesh a private MeshBasicMaterial.
// Resolve only the referenced data textures, once per GLB, even if dozens
// of lamps use them. Missing renderer or mask keeps the legacy disc.
export async function bindFixtureLenses(prefab, parser, fixtures) {
    const paths = new Set(fixtures.filter(f => f.type === 'light' && f.beam && f.renderer).map(f => f.renderer));
    const pending = new Map();
    const candidates = [];
    prefab.traverse(object => {
        if (!object.isMesh || !object.material?.map || !object.geometry?.attributes.uv) return;
        const path = object.userData.unity?.path ?? object.parent?.userData?.unity?.path;
        if (!paths.has(path)) return;
        const source = object.userData.gkSourceMaterial?.userData?.unity;
        const index = source?.textures?._DefMap?.texture;
        if (source?.shader !== 'Environment/Default' || !Number.isInteger(index)) return;
        if (!pending.has(index)) {
            // Invalid references can throw synchronously, missing images reject asynchronously.
            pending.set(index, Promise.resolve().then(() => parser.getDependency('texture', index)).catch(() => null));
        }
        candidates.push({ path, material: object.material, index });
    });
    const colors = new Map();
    for (const { path, material, index } of candidates) {
        const mask = await pending.get(index);
        if (!mask) continue;
        if (!colors.has(path)) colors.set(path, new THREE.Color(0, 0, 0));
        bindEmission(material, mask, colors.get(path));
    }
    return colors;
}

// ProFlare's LongWhite tile is padded to a 3:1 atlas rect. Render a thin
// horizontal streak (about 25:1, tuned to the reference frame). Leave
// star, spectrum and fallback sprites alone.
export function lensStreakCompression(sprite, aspect) {
    return sprite === 'Streak_LongWhite' ? Math.max(1, 25 * aspect) : 1;
}
