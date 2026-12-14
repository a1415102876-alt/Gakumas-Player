// Idol shadows on the live stage (VL.Rendering.ActorShadowPass).
//
// The game renders the actors into a 4096^2 shadow map each frame and the environment
// receives it (_WorldToActorShadow, _ActorShadowParams). The direction comes from the
// VLActorShadow volume component: directionalType Fixed, lightDirectional [x, y] degrees,
// applied in camera space as Quaternion.Euler(y, -x, 0) (checked against an F9 capture:
// the shadow axis matches camera rotation x Euler(y, -x, 0) x forward on every frame).
// shadowStrength scales how much a shadowed pixel loses its lighting.
//
// Here: an orthographic depth pass of the idol models along that direction, and the stage
// shader darkens indirect + direct light (not emission or reflections) by
// 1 - strength x shadow, with a small PCF.
import * as THREE from './vendor/three/build/three.module.js';

const OUTPUT = 'vec3 color = gkApplyFog(indirect + direct * gkDirectScale + emission + waterEmission + base.rgb * gkEmission);';
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

const SHADOW_GLSL = `
uniform sampler2D gkActorShadowMap;
uniform mat4 gkActorShadowMatrix;
uniform vec4 gkActorShadowParams; // strength, texel size, depth bias, enabled
uniform vec4 gkActorShadowCamera;  // camera position (stage metres), fade scale
uniform vec4 gkActorShadowForward; // camera forward (stage), fade offset
float gkActorShadow(vec3 scenePosition) {
    if (gkActorShadowParams.w < 0.5) return 0.0;
    // Receivers deeper (camera space) than the actors' bounds lose the shadow:
    // 1 - saturate(depth^2 * scale + offset), as _ActorShadowParams.zw.
    float gkDepth = max(dot(scenePosition - gkActorShadowCamera.xyz, gkActorShadowForward.xyz), 0.0);
    float gkFade = 1.0 - clamp(gkDepth * gkDepth * gkActorShadowCamera.w + gkActorShadowForward.w, 0.0, 1.0);
    if (gkFade <= 0.0) return 0.0;
    vec4 p = gkActorShadowMatrix * vec4(scenePosition, 1.0);
    vec3 uvz = p.xyz / p.w;
    if (any(lessThan(uvz, vec3(0.0))) || any(greaterThan(uvz, vec3(1.0)))) return 0.0;
    float shadow = 0.0;
    for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
            float depth = texture2D(gkActorShadowMap, uvz.xy + vec2(float(x), float(y)) * gkActorShadowParams.y).r;
            shadow += uvz.z - gkActorShadowParams.z > depth ? 1.0 : 0.0;
        }
    }
    return shadow / 9.0 * gkFade;
}
`;

const SHADOW_APPLY = `
    {
        float gkShadowFactor = 1.0 - gkActorShadowParams.x * gkActorShadow(vGkPosition);
        indirect *= gkShadowFactor;
        direct *= gkShadowFactor;
    }
`;

const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _direction = new THREE.Vector3();
const _center = new THREE.Vector3();
const _half = new THREE.Vector3();
const _shadowRight = new THREE.Vector3();
const _shadowUp = new THREE.Vector3();
const _box = new THREE.Box3();
const _meshBox = new THREE.Box3();

function shadowCastState(object) {
    const mask = object.userData?.gakumasShadowMaterialMask;
    if (!Array.isArray(mask) || !mask.length) return 'all';
    let casters = 0;
    for (let i = 0; i < mask.length; i += 1) {
        if (mask[i]) casters += 1;
    }
    if (casters === 0) return 'none';
    return casters === mask.length ? 'all' : 'partial';
}

export class LiveActorShadow {
    /** `units`: world units per metre (the stage root scale). */
    constructor({ size = 4096, units = 12.5, strength = 1 } = {}) {
        this.units = units;
        this.enabled = true;
        this.target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
        this.target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
        this.target.depthTexture.minFilter = THREE.NearestFilter;
        this.target.depthTexture.magFilter = THREE.NearestFilter;
        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
        this.material = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
        this.skipMaterial = new THREE.MeshBasicMaterial({ visible: false });
        this.uniforms = {
            gkActorShadowMap: { value: this.target.depthTexture },
            gkActorShadowMatrix: { value: new THREE.Matrix4() },
            gkActorShadowParams: { value: new THREE.Vector4(strength, 1 / size, 0.002, 0) },
            gkActorShadowCamera: { value: new THREE.Vector4() },
            gkActorShadowForward: { value: new THREE.Vector4() },
        };
        // DrawActorShadowPass settings: share of [near^2, far^2] before the fade starts (not
        // read from the game; 0.8 fits the captured fade 6.4 -> 6.6 m for a ~1 m deep idol).
        this.fadeRatio = 0.8;
        this.angles = [-10, 15];
        this.strength = strength;
        this.stats = { ms: 0, meshes: 0 };
    }

    /** Receivers: every stage environment material. */
    attach(root) {
        let patched = 0;
        const done = new Set();
        root.traverse(object => {
            if (!object.isMesh) return;
            for (const material of [object.material].flat()) {
                if (!material?.isShaderMaterial || done.has(material)) continue;
                if (!material.fragmentShader?.includes(OUTPUT)) continue;
                done.add(material);
                material.fragmentShader = material.fragmentShader
                    .replace('void main() {', `${SHADOW_GLSL}void main() {`)
                    .replace(OUTPUT, `${SHADOW_APPLY}    ${OUTPUT}`);
                Object.assign(material.uniforms, this.uniforms);
                const previousKey = material.customProgramCacheKey?.call(material) || '';
                material.customProgramCacheKey = () => `${previousKey}|gakumas-live-actor-shadow-v2`;
                material.needsUpdate = true;
                patched += 1;
            }
        });
        return patched;
    }

    /** Apply the resolved VLActorShadow volume component ({lightDirectional, shadowStrength}). */
    setVolume(component) {
        if (!component) return;
        const angles = component.lightDirectional;
        if (angles) this.angles = [Number(angles.x ?? angles[0]) || 0, Number(angles.y ?? angles[1]) || 0];
        if (Number.isFinite(component.shadowStrength)) this.strength = component.shadowStrength;
    }

    /**
     * Render the idols' depth along the shadow direction. `models`: idol roots (world space),
     * `camera`: the view camera, `stageRoot`: maps stage metres into the world.
     */
    update(renderer, camera, models, stageRoot) {
        const params = this.uniforms.gkActorShadowParams.value;
        params.x = this.strength;
        if (!this.enabled || !renderer || !camera || !models.length || !(this.strength > 0)) {
            params.w = 0;
            return;
        }
        const started = performance.now();
        // Shadow direction: Unity camera-local Euler(y, -x, 0) applied to forward. With X
        // mirrored into glTF, camera-local (a, b, c) = -a right + b up + c forward.
        const [lx, ly] = this.angles.map(THREE.MathUtils.degToRad);
        const a = -Math.cos(ly) * Math.sin(lx);
        const b = -Math.sin(ly);
        const c = Math.cos(ly) * Math.cos(lx);
        camera.updateMatrixWorld();
        _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
        _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
        _forward.setFromMatrixColumn(camera.matrixWorld, 2).normalize().negate();
        _direction.set(0, 0, 0).addScaledVector(_right, -a).addScaledVector(_up, b).addScaledVector(_forward, c).normalize();

        // Fit the casters: union of the idols' caster bounds (skip face/eye/brow/mouth meshes
        // so the nose never casts self-shadow onto the face, matching official ShadowDepth).
        _box.makeEmpty();
        let meshes = 0;
        for (const model of models) {
            model.updateMatrixWorld();
            model.traverse(object => {
                if (!object.isMesh || !object.visible) return;
                if (shadowCastState(object) === 'none') return;
                meshes += 1;
                if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
                _meshBox.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld);
                _box.union(_meshBox);
            });
        }
        if (_box.isEmpty()) {
            params.w = 0;
            return;
        }
        // Distance fade (ActorShadowPass.UpdateShadowData): the actors' AABB depth range in
        // camera space, near = max(0, min), far = max; fade over the last (1 - ratio) of far^2.
        let minDepth = Infinity, maxDepth = -Infinity;
        const camPos = _center.setFromMatrixPosition(camera.matrixWorld).clone();
        for (let i = 0; i < 8; i += 1) {
            const corner = new THREE.Vector3(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z);
            const depth = corner.sub(camPos).dot(_forward) / this.units;
            minDepth = Math.min(minDepth, depth);
            maxDepth = Math.max(maxDepth, depth);
        }
        const near2 = Math.max(0, minDepth) ** 2;
        const far2 = Math.max(maxDepth, 0.01) ** 2;
        const start2 = near2 + (far2 - near2) * this.fadeRatio;
        const fadeScale = 1 / Math.max(far2 - start2, 1e-4);
        const stageInverse = new THREE.Matrix4().copy(stageRoot.matrixWorld).invert();
        const camStage = camPos.clone().applyMatrix4(stageInverse);
        const fwdStage = _forward.clone().transformDirection(stageInverse);
        this.uniforms.gkActorShadowCamera.value.set(camStage.x, camStage.y, camStage.z, fadeScale);
        this.uniforms.gkActorShadowForward.value.set(fwdStage.x, fwdStage.y, fwdStage.z, -start2 * fadeScale);
        this.fade = { near: Math.sqrt(near2), far: Math.sqrt(far2), start: Math.sqrt(start2) };
        _box.getCenter(_center);
        _box.getSize(_half).multiplyScalar(0.5);
        const shadowUpHint = Math.abs(_direction.y) > 0.99 ? _forward : _up;
        _shadowRight.crossVectors(_direction, shadowUpHint).normalize();
        _shadowUp.crossVectors(_shadowRight, _direction).normalize();
        const halfX = Math.abs(_shadowRight.x) * _half.x + Math.abs(_shadowRight.y) * _half.y + Math.abs(_shadowRight.z) * _half.z;
        const halfY = Math.abs(_shadowUp.x) * _half.x + Math.abs(_shadowUp.y) * _half.y + Math.abs(_shadowUp.z) * _half.z;
        const halfZ = Math.abs(_direction.x) * _half.x + Math.abs(_direction.y) * _half.y + Math.abs(_direction.z) * _half.z;
        // Skinned bounds are bind pose: pad modestly for arm swings while keeping texels tight and square.
        const radius = Math.max(Math.max(halfX, halfY) * 1.15 + 0.15 * this.units, 0.5 * this.units);
        const depthPad = Math.max(halfZ * 1.25 + 0.5 * this.units, this.units);
        const shadow = this.camera;
        shadow.position.copy(_center).addScaledVector(_direction, -depthPad);
        shadow.up.copy(shadowUpHint);
        shadow.lookAt(_center);
        shadow.left = -radius; shadow.right = radius; shadow.top = radius; shadow.bottom = -radius;
        shadow.near = 0;
        // Receivers far beyond the caster still fall inside the map's depth range.
        shadow.far = depthPad * 2 + 60 * this.units;
        shadow.updateProjectionMatrix();
        shadow.updateMatrixWorld();

        const previousTarget = renderer.getRenderTarget();
        const autoClear = renderer.autoClear;
        const shadowAuto = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        const swapped = [];
        const hidden = [];
        for (const model of models) {
            model.traverse(object => {
                if (!object.isMesh || !object.visible) return;
                const castState = shadowCastState(object);
                if (castState === 'none') {
                    hidden.push(object);
                    object.visible = false;
                    return;
                }
                swapped.push([object, object.material]);
                if (castState === 'partial' && Array.isArray(object.material)) {
                    const mask = object.userData.gakumasShadowMaterialMask;
                    object.material = object.material.map((_, i) => (mask[i] ? this.material : this.skipMaterial));
                } else {
                    object.material = this.material;
                }
            });
        }
        try {
            renderer.setRenderTarget(this.target);
            // One depth map for the full cast. Clear it once, not before
            // each render(model), or only the last idol casts a shadow.
            renderer.autoClear = false;
            renderer.clear(true, true, true);
            for (const model of models) renderer.render(model, shadow);
        } finally {
            for (const [object, material] of swapped) object.material = material;
            for (const object of hidden) object.visible = true;
            renderer.setRenderTarget(previousTarget);
            renderer.autoClear = autoClear;
            renderer.shadowMap.autoUpdate = shadowAuto;
        }
        // Stage point -> world -> shadow clip -> [0, 1]. Bias scales with texel size (min ~3 mm).
        this.uniforms.gkActorShadowMatrix.value.copy(BIAS).multiply(shadow.projectionMatrix)
            .multiply(shadow.matrixWorldInverse).multiply(stageRoot.matrixWorld);
        const texelWorld = (radius * 2) / Math.max(this.target.width, 1);
        const depthBiasWorld = Math.max(texelWorld * 2.5, 0.003 * this.units);
        params.z = depthBiasWorld / (shadow.far - shadow.near);
        params.w = 1;
        this.stats = { ms: performance.now() - started, meshes };
    }

    dispose() {
        this.target.depthTexture?.dispose();
        this.target.dispose();
        this.material.dispose();
        this.skipMaterial.dispose();
    }
}
