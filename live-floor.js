// Floor effects for a Live whose idols are rendered as separate layers:
//
//  - Planar drop shadows (SCSP PersonalLight.planeDropShadowColor): each
//    idol's scene is drawn again with materials that preserve alpha-tested
//    hair and clothing textures while flattening geometry onto the floor.
//  - Floor reflection: the idols seen from a camera mirrored in the floor go
//    into a half-resolution target; floor materials mix it in by projective
//    texture coordinates, like three's Reflector.
import * as THREE from './vendor/three/build/three.module.js';

const NORMAL = new THREE.Vector3(0, 1, 0);
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const cameraPosition = new THREE.Vector3();
const rotation = new THREE.Matrix4();
const lookAt = new THREE.Vector3();
const view = new THREE.Vector3();
const target = new THREE.Vector3();
const planePoint = new THREE.Vector3();

/** Unity Euler degrees (order Y * X * Z) of a directional light -> glTF direction it shines along. */
export function unityLightDirection(euler, out = new THREE.Vector3()) {
    const [x, y, z] = euler.map(value => (Number(value) || 0) * Math.PI / 180);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), y)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), x))
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), z));
    out.set(0, 0, 1).applyQuaternion(q); // Unity forward
    out.x = -out.x; // Unity -> glTF mirrors X
    return out.normalize();
}

export class LiveFloor {
    /** `floorY` in world units; `receivers` are the floor meshes that show reflections. */
    constructor({ floorY = 0, receivers = [], reflectionScale = 0.5 } = {}) {
        this.floorY = floorY;
        this.reflectionScale = reflectionScale;
        this.shadowDirection = { value: new THREE.Vector3(0.3, -1, 0).normalize() };
        this.shadowFloor = { value: floorY };
        this.shadowOpacity = 0.3;
        this.shadowMaterials = new Map();
        this.shadowMaterial = this.createShadowMaterial(null);

        this.reflectionTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
        this.reflectionCamera = new THREE.PerspectiveCamera();
        this.reflectionMatrix = { value: new THREE.Matrix4() };
        this.reflectionMap = { value: this.reflectionTarget.texture };
        this.reflectionStrength = { value: 0.3 };
        for (const mesh of receivers) this.addReceiver(mesh);
    }

    createShadowMaterial(source) {
        // Only textures whose alpha is coverage (Gakumas "*_alp" maps: hair
        // cards, eyelashes) cut the silhouette. Other colour maps keep data in
        // alpha, and every idol material carries alphaTest 0.33, so testing
        // them erased most of the shadow.
        const cutout = Boolean(source?.alphaMap) || isCoverageTexture(source?.map);
        const material = new THREE.MeshBasicMaterial({
            color: 0x000000,
            map: cutout ? source?.map || null : null,
            alphaMap: cutout ? source?.alphaMap || null : null,
            alphaTest: cutout ? Math.max(Number(source?.alphaTest) || 0, 0.33) : 0,
            transparent: true,
            opacity: this.shadowOpacity,
            // Each floor pixel darkens once, however many flattened triangles
            // (or idols) cover it: the stencil marks it on the first draw.
            // Depth equality between flattened triangles is not exact enough
            // for that and left a mottled shadow.
            depthWrite: false,
            depthTest: true,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -4,
            side: THREE.DoubleSide,
            stencilWrite: true,
            stencilRef: 1,
            stencilFunc: THREE.NotEqualStencilFunc,
            stencilFuncMask: 0xff,
            stencilWriteMask: 0xff,
            stencilFail: THREE.KeepStencilOp,
            stencilZFail: THREE.KeepStencilOp,
            stencilZPass: THREE.ReplaceStencilOp,
        });
        // Multiplicative: the floor x mix(1, shadow colour, strength). SCSP's
        // planeDropShadowColor can be lighter than a night floor (nightp: pale
        // blue at 0.15); blending towards it would brighten the floor. For a
        // black shadow colour this equals the former alpha blend.
        material.blending = THREE.CustomBlending;
        material.blendSrc = THREE.DstColorFactor;
        material.blendDst = THREE.ZeroFactor;
        material.blendSrcAlpha = THREE.ZeroFactor;
        material.blendDstAlpha = THREE.OneFactor;
        material.onBeforeCompile = shader => {
            shader.uniforms.gkShadowDirection = this.shadowDirection;
            shader.uniforms.gkShadowFloor = this.shadowFloor;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nuniform vec3 gkShadowDirection;\nuniform float gkShadowFloor;')
                .replace('#include <project_vertex>', `
vec4 gkWorld = modelMatrix * vec4(transformed, 1.0);
float gkHeight = gkWorld.y - gkShadowFloor;
gkWorld.xyz += gkShadowDirection * (gkHeight / max(-gkShadowDirection.y, 0.08));
gkWorld.y = gkShadowFloor;
vec4 mvPosition = viewMatrix * gkWorld;
gl_Position = projectionMatrix * mvPosition;`);
            // Coverage only decides what is cut; the shadow itself is uniform.
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\ndiffuseColor = vec4(mix(vec3(1.0), diffuseColor.rgb, opacity), 1.0);');
        };
        material.customProgramCacheKey = () => `live-floor-shadow-v5-${Boolean(material.map)}-${Boolean(material.alphaMap)}-${material.alphaTest}`;
        this.shadowMaterials.set(source || null, material);
        return material;
    }

    getShadowMaterial(source) {
        if (!source) return this.shadowMaterial;
        let material = this.shadowMaterials.get(source);
        if (!material) material = this.createShadowMaterial(source);
        return material;
    }

    /** Floor mesh mixing the reflection into its colour. */
    addReceiver(mesh) {
        for (const material of [mesh.material].flat()) {
            const previous = material.onBeforeCompile;
            const previousKey = material.customProgramCacheKey;
            material.onBeforeCompile = (shader, renderer) => {
                previous.call(material, shader, renderer);
                shader.uniforms.gkReflectMap = this.reflectionMap;
                shader.uniforms.gkReflectMatrix = this.reflectionMatrix;
                shader.uniforms.gkReflectStrength = this.reflectionStrength;
                shader.vertexShader = shader.vertexShader
                    .replace('#include <common>', '#include <common>\nuniform mat4 gkReflectMatrix;\nvarying vec4 vGkReflectUv;')
                    .replace('#include <project_vertex>', '#include <project_vertex>\nvGkReflectUv = gkReflectMatrix * modelMatrix * vec4(transformed, 1.0);');
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', '#include <common>\nuniform sampler2D gkReflectMap;\nuniform float gkReflectStrength;\nvarying vec4 vGkReflectUv;')
                    .replace('#include <color_fragment>', `#include <color_fragment>
{
    vec4 gkReflection = texture2DProj(gkReflectMap, vGkReflectUv);
    diffuseColor.rgb = mix(diffuseColor.rgb, gkReflection.rgb / max(gkReflection.a, 1e-3), clamp(gkReflection.a, 0.0, 1.0) * gkReflectStrength);
}`);
            };
            const key = `${previousKey?.call(material) || ''}|live-floor-reflect-v1`;
            material.customProgramCacheKey = () => key;
            material.needsUpdate = true;
        }
    }

    setShadow({ direction, color } = {}) {
        if (direction) {
            this.shadowDirection.value.copy(direction);
            if (this.shadowDirection.value.y > -0.08) this.shadowDirection.value.y = -0.08; // a light from below casts nothing sensible
            this.shadowDirection.value.normalize();
        }
        if (color) {
            for (const material of this.shadowMaterials.values()) material.color.setRGB(color[0] || 0, color[1] || 0, color[2] || 0);
            // planeDropShadowColor.a is the game's shadow strength (0.3 here).
            this.shadowOpacity = Math.min(0.6, Number.isFinite(color[3]) ? Math.max(0, color[3]) : 0.3);
            for (const material of this.shadowMaterials.values()) material.opacity = this.shadowOpacity;
        }
    }

    /** Draw the idols' drop shadows into the current target (stage depth bound). */
    renderShadows(renderer, camera, scenes) {
        if (!(this.shadowMaterial.opacity > 0)) return;
        withoutShadowMaps(renderer, () => {
            const autoClear = renderer.autoClear;
            renderer.autoClear = false;
            try {
                // Fresh stencil marks for this frame's shadows (the target's
                // depth-stencil buffer; nothing else in the stage pass uses it).
                renderer.clearStencil?.();
                for (const scene of scenes) {
                    const replacements = [];
                    scene.traverse(object => {
                        if (!object.isMesh || !object.material) return;
                        replacements.push([object, object.material]);
                        object.material = Array.isArray(object.material)
                            ? object.material.map(material => this.getShadowMaterial(material))
                            : this.getShadowMaterial(object.material);
                    });
                    try {
                        renderer.render(scene, camera);
                    } finally {
                        for (const [object, material] of replacements) object.material = material;
                    }
                }
            } finally {
                renderer.autoClear = autoClear;
            }
        });
    }

    /**
     * Render the scenes mirrored in the floor (call outside other render
     * passes). `hidden` meshes are left out (the mirrored floor itself);
     * `layers` is the mirror camera's layer mask (default: layer 0).
     */
    renderReflection(renderer, camera, scenes, width, height, { hidden = [], layers = null } = {}) {
        if (!(this.reflectionStrength.value > 0) || !scenes.length) return;
        camera.updateMatrixWorld();
        cameraPosition.setFromMatrixPosition(camera.matrixWorld);
        planePoint.set(0, this.floorY, 0);
        view.subVectors(planePoint, cameraPosition);
        if (view.dot(NORMAL) > 0) return; // camera below the floor
        view.reflect(NORMAL).negate().add(planePoint);
        rotation.extractRotation(camera.matrixWorld);
        lookAt.set(0, 0, -1).applyMatrix4(rotation).add(cameraPosition);
        target.subVectors(planePoint, lookAt).reflect(NORMAL).negate().add(planePoint);
        const mirror = this.reflectionCamera;
        mirror.position.copy(view);
        mirror.up.set(0, 1, 0).applyMatrix4(rotation).reflect(NORMAL);
        mirror.lookAt(target);
        mirror.far = camera.far;
        mirror.near = camera.near;
        mirror.updateMatrixWorld();
        if (layers != null) mirror.layers.mask = layers; else mirror.layers.set(0);
        mirror.projectionMatrix.copy(camera.projectionMatrix);
        mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();
        this.reflectionMatrix.value.copy(BIAS).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);

        const w = Math.max(1, Math.round(width * this.reflectionScale));
        const h = Math.max(1, Math.round(height * this.reflectionScale));
        if (this.reflectionTarget.width !== w || this.reflectionTarget.height !== h) this.reflectionTarget.setSize(w, h);
        const previousTarget = renderer.getRenderTarget();
        const clearColor = renderer.getClearColor(new THREE.Color());
        const clearAlpha = renderer.getClearAlpha();
        withoutShadowMaps(renderer, () => {
            renderer.setRenderTarget(this.reflectionTarget);
            renderer.setClearColor(0x000000, 0);
            renderer.clear(true, true, true);
            const autoClear = renderer.autoClear;
            renderer.autoClear = false;
            const shown = hidden.filter(mesh => mesh.visible);
            for (const mesh of shown) mesh.visible = false;
            try {
                for (const scene of scenes) renderer.render(scene, mirror);
            } finally {
                for (const mesh of shown) mesh.visible = true;
                renderer.autoClear = autoClear;
            }
        });
        renderer.setClearColor(clearColor, clearAlpha);
        renderer.setRenderTarget(previousTarget);
    }

    dispose() {
        for (const material of this.shadowMaterials.values()) material.dispose();
        this.shadowMaterials.clear();
        this.reflectionTarget.dispose();
    }
}

/** A colour map whose alpha is coverage (Gakumas names those "..._alp..."). */
export function isCoverageTexture(texture) {
    const name = `${texture?.name || ''} ${texture?.source?.data?.name || ''}`;
    return /_alp(?:_|\b)/i.test(name);
}

/** Extra draws of the idol scenes must not re-render or rebind shadow maps. */
function withoutShadowMaps(renderer, draw) {
    const autoUpdate = renderer.shadowMap.autoUpdate;
    const needsUpdate = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    try {
        draw();
    } finally {
        renderer.shadowMap.autoUpdate = autoUpdate;
        renderer.shadowMap.needsUpdate = needsUpdate;
    }
}
