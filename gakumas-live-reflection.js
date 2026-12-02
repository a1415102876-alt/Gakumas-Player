// Planar floor reflections for the Gakumas live stage (VL.Rendering.PlanarReflection).
//
// Each plane from reflections.json owns a receiver box: the plane's rect, 2.5 cm above and
// below it. The game marks the floor pixels inside that box in the stencil, draws renderers
// with the camera mirrored in the plane and an oblique near plane into a downscaled target,
// and deferred lighting uses it as those pixels' environment reflection.
//
// The game's filter (renderingLayerMask 4, plus rendering layers 0x10000 / 0x20000 added in
// code) matches no stage renderer (all are 1), so the stage never enters the planar
// reflection; the soft glows of lights on the floor come from SSR (VLScreenSpaceReflection,
// High) of the bright on-screen bulbs. Here the mirrored pass draws only the stage's emission
// (bulbs, neon, canvas lights), blurs it, and floor pixels inside a receiver box add it to
// their indirect specular, by projective texture coordinates and a roughness mip.
import * as THREE from 'three';

const MAX_PLANES = 2;
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const ANCHOR = 'indirectSpecular *= gkLightmapTint;';
const OUTPUT = 'vec3 color = gkApplyFog(indirect + direct * gkDirectScale + emission + waterEmission + base.rgb * gkEmission);';
const UNLIT = 'gl_FragColor = linearToOutputTexel(vec4(gkGrade(gkApplyFog(base.rgb * gkEmissionColor)), base.a));';

const _normal = new THREE.Vector3();
const _point = new THREE.Vector3();
const _camera = new THREE.Vector3();
const _look = new THREE.Vector3();
const _target = new THREE.Vector3();
const _rotation = new THREE.Matrix4();
const _plane = new THREE.Plane();
const _clip = new THREE.Vector4();
const _q = new THREE.Vector4();
const _box = new THREE.Box3();
const _frustum = new THREE.Frustum();
const _viewProjection = new THREE.Matrix4();
const _normalMatrix = new THREE.Matrix3();
const _size = new THREE.Vector2();
const _clearColor = new THREE.Color();

const PLANAR_GLSL = `
uniform sampler2D gkPlanarMap0;
uniform sampler2D gkPlanarMap1;
uniform mat4 gkPlanarToBox[${MAX_PLANES}];
uniform mat4 gkPlanarTexMatrix[${MAX_PLANES}];
uniform vec2 gkPlanarActive;
uniform vec4 gkPlanarParams;
uniform float gkReflectLightsOnly;
`;

// Receivers: the reflected lights add to the probe / sky reflection (SSR in the game only
// changes the result where it hits something bright).
const PLANAR_SAMPLE = `
    {
        vec4 gkScenePoint = vec4(vGkPosition, 1.0);
        float gkPlanarLod = min(mip * gkPlanarParams.x, gkPlanarParams.y);
        vec2 gkPlanarShift = n.xz * gkPlanarParams.z;
        if (gkPlanarActive.x > 0.5 && all(lessThanEqual(abs((gkPlanarToBox[0] * gkScenePoint).xyz), vec3(0.5)))) {
            vec4 c = gkPlanarTexMatrix[0] * gkScenePoint;
            indirectSpecular += textureLod(gkPlanarMap0, c.xy / c.w + gkPlanarShift, gkPlanarLod).rgb * gkPlanarParams.w;
        } else if (gkPlanarActive.y > 0.5 && all(lessThanEqual(abs((gkPlanarToBox[1] * gkScenePoint).xyz), vec3(0.5)))) {
            vec4 c = gkPlanarTexMatrix[1] * gkScenePoint;
            indirectSpecular += textureLod(gkPlanarMap1, c.xy / c.w + gkPlanarShift, gkPlanarLod).rgb * gkPlanarParams.w;
        }
    }
`;

// Mirrored pass: emission only (no lighting, fog or grade), so only lights reflect.
const LIGHTS_ONLY = `
    if (gkReflectLightsOnly > 0.5) {
        vec3 gkLights = emission + waterEmission + base.rgb * gkEmission;
        gl_FragColor = vec4(gkPremultiply > 0.5 ? gkLights * base.a : gkLights, base.a);
        return;
    }
`;
const LIGHTS_ONLY_UNLIT = `
        if (gkReflectLightsOnly > 0.5) { gl_FragColor = vec4(base.rgb * gkEmissionColor, base.a); return; }
`;

const BLUR_VERTEX = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
// Kawase blur tap: four bilinear samples at an offset that grows each iteration.
const BLUR_FRAGMENT = `
uniform sampler2D map;
uniform vec2 texel;
uniform float offset;
varying vec2 vUv;
void main() {
    vec2 o = texel * (offset + 0.5);
    vec3 c = texture2D(map, vUv + vec2(o.x, o.y)).rgb + texture2D(map, vUv + vec2(-o.x, o.y)).rgb
        + texture2D(map, vUv + vec2(o.x, -o.y)).rgb + texture2D(map, vUv + vec2(-o.x, -o.y)).rgb;
    gl_FragColor = vec4(c * 0.25, 1.0);
}
`;

export class LivePlanarReflections {
    /**
     * `planes`: reflections.json entries (glTF stage coordinates, metres).
     * `stageRoot`: the stage root (its matrixWorld maps stage metres into the world).
     */
    constructor(planes, stageRoot, {
        // Tuned by eye against the reference video (22.6 s stair bulbs: soft round glows).
        scale = 0.5, blur = 2, lodScale = 0.5, maxLod = 3, distortion = 0, intensity = 1.5, receiverDepth = 0.1,
    } = {}) {
        this.stageRoot = stageRoot;
        this.receiverDepth = receiverDepth;
        this.scale = scale;
        this.blur = blur;
        this.enabled = true;
        this.planes = (planes || []).slice(0, MAX_PLANES).map(plane => this.createPlane(plane));
        this.uniforms = {
            gkPlanarMap0: { value: null },
            gkPlanarMap1: { value: null },
            gkPlanarToBox: { value: Array.from({ length: MAX_PLANES }, () => new THREE.Matrix4()) },
            gkPlanarTexMatrix: { value: Array.from({ length: MAX_PLANES }, () => new THREE.Matrix4()) },
            gkPlanarActive: { value: new THREE.Vector2() },
            gkPlanarParams: { value: new THREE.Vector4(lodScale, maxLod, distortion, intensity) },
            gkReflectLightsOnly: { value: 0 },
        };
        this.planes.forEach((plane, index) => this.uniforms.gkPlanarToBox.value[index].copy(plane.toBox));
        this.blurMaterial = new THREE.ShaderMaterial({
            uniforms: { map: { value: null }, texel: { value: new THREE.Vector2() }, offset: { value: 0 } },
            vertexShader: BLUR_VERTEX,
            fragmentShader: BLUR_FRAGMENT,
            depthTest: false,
            depthWrite: false,
        });
        this.blurScene = new THREE.Scene();
        this.blurQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blurMaterial);
        this.blurQuad.frustumCulled = false;
        this.blurScene.add(this.blurQuad);
        this.blurCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.hidden = [];
        this.stats = { rendered: 0, ms: 0 };
    }

    createPlane(data) {
        const right = new THREE.Vector3(...(data.right || [1, 0, 0])).normalize();
        const normal = new THREE.Vector3(...(data.normal || [0, 1, 0])).normalize();
        const forward = new THREE.Vector3(...(data.forward || [0, 0, 1])).normalize();
        const position = new THREE.Vector3(...(data.position || [0, 0, 0]));
        const [width, depth] = data.size || [1, 1];
        // The game's box is +-2.5 cm around the plane, but its stencil marks the floor seen
        // through the box's top face, and the floors sit a little under their planes
        // (fktn001: floor y 2.000, plane 2.029). Reach `receiverDepth` below the plane.
        const above = data.halfHeight ?? 0.025;
        const below = Math.max(above, this.receiverDepth);
        // Unit cube -> receiver box in stage coordinates.
        const box = new THREE.Matrix4().makeBasis(
            right.clone().multiplyScalar(width),
            normal.clone().multiplyScalar(above + below),
            forward.clone().multiplyScalar(depth),
        ).setPosition(position.clone().addScaledVector(normal, (above - below) / 2));
        const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
        target.texture.name = `planar-reflection ${data.name || ''}`;
        // Blur ping-pong at half the mirror resolution, mipmapped for the roughness lookup.
        const blurTarget = () => new THREE.WebGLRenderTarget(1, 1, {
            type: THREE.HalfFloatType,
            depthBuffer: false,
            generateMipmaps: true,
            minFilter: THREE.LinearMipmapLinearFilter,
            magFilter: THREE.LinearFilter,
        });
        return {
            data, normal, position, box, toBox: box.clone().invert(),
            target, blur: [blurTarget(), blurTarget()], output: target,
            camera: new THREE.PerspectiveCamera(),
            texMatrix: new THREE.Matrix4(),
            active: false,
        };
    }

    /**
     * Patch the stage's environment materials: every one can draw emission only for the
     * mirrored pass; opaque ones inside a receiver box take the reflection.
     */
    attach(root) {
        let patched = 0;
        const done = new Set();
        root.traverse(object => {
            if (!object.isMesh) return;
            for (const material of [object.material].flat()) {
                if (!material?.isShaderMaterial || done.has(material)) continue;
                const source = material.fragmentShader || '';
                if (!source.includes(ANCHOR) || !source.includes(OUTPUT)) continue;
                done.add(material);
                let fragment = source
                    .replace('void main() {', `${PLANAR_GLSL}void main() {`)
                    .replace(OUTPUT, `${LIGHTS_ONLY}    ${OUTPUT}`)
                    .replace(UNLIT, `${LIGHTS_ONLY_UNLIT}        ${UNLIT}`);
                if (!material.transparent) fragment = fragment.replace(ANCHOR, `${ANCHOR}\n${PLANAR_SAMPLE}`);
                material.fragmentShader = fragment;
                material.userData.gkReflectsLights = true;
                Object.assign(material.uniforms, this.uniforms);
                const previousKey = material.customProgramCacheKey?.call(material) || '';
                material.customProgramCacheKey = () => `${previousKey}|gakumas-live-planar-v2`;
                material.needsUpdate = true;
                patched += 1;
            }
        });
        return patched;
    }

    /** Everything that cannot draw emission only (sky, decals, beams, flares, rig bodies) stays out. */
    collectHidden(root) {
        this.hidden = [];
        root.traverse(object => {
            if (!(object.isMesh || object.isSprite || object.isPoints || object.isLine)) return;
            if (![object.material].flat().every(material => material?.userData?.gkReflectsLights)) this.hidden.push(object);
        });
        return this.hidden.length;
    }

    /** Render every visible plane's mirrored lights. Call before the frame is drawn. */
    update(renderer, camera) {
        const active = this.uniforms.gkPlanarActive.value.set(0, 0);
        if (!this.enabled || !this.planes.length || !renderer || !camera) return;
        const started = performance.now();
        camera.updateMatrixWorld();
        this.stageRoot.updateMatrixWorld();
        const world = this.stageRoot.matrixWorld;
        _normalMatrix.getNormalMatrix(world);
        _viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_viewProjection);
        _camera.setFromMatrixPosition(camera.matrixWorld);

        renderer.getDrawingBufferSize(_size);
        const width = Math.max(1, Math.round(_size.x * this.scale));
        const height = Math.max(1, Math.round(_size.y * this.scale));
        const visible = this.planes.map(plane => {
            _box.set(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5))
                .applyMatrix4(plane.box).applyMatrix4(world);
            _normal.copy(plane.normal).applyMatrix3(_normalMatrix).normalize();
            _point.copy(plane.position).applyMatrix4(world);
            const above = _normal.dot(_target.subVectors(_camera, _point)) > 0;
            return above && _frustum.intersectsBox(_box);
        });
        if (!visible.some(Boolean)) {
            this.stats = { rendered: 0, ms: performance.now() - started };
            return;
        }

        // No receiver may sample a target while it is being drawn.
        this.uniforms.gkPlanarMap0.value = null;
        this.uniforms.gkPlanarMap1.value = null;
        this.uniforms.gkReflectLightsOnly.value = 1;
        const previousTarget = renderer.getRenderTarget();
        renderer.getClearColor(_clearColor);
        const clearAlpha = renderer.getClearAlpha();
        const autoClear = renderer.autoClear;
        const shadowAuto = renderer.shadowMap.autoUpdate;
        const shadowNeeds = renderer.shadowMap.needsUpdate;
        const shown = this.hidden.filter(object => object.visible);
        for (const object of shown) object.visible = false;
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = false;
        let rendered = 0;
        try {
            this.planes.forEach((plane, index) => {
                plane.active = visible[index];
                if (!plane.active) return;
                if (plane.target.width !== width || plane.target.height !== height) plane.target.setSize(width, height);
                this.placeMirror(plane, camera, world);
                renderer.setRenderTarget(plane.target);
                renderer.setClearColor(0x000000, 1);
                renderer.clear(true, true, true);
                renderer.autoClear = false;
                // Only the stage: idols and other actors do not reflect.
                renderer.render(this.stageRoot, plane.camera);
                renderer.autoClear = autoClear;
                this.blurPlane(renderer, plane);
                rendered += 1;
            });
        } finally {
            this.uniforms.gkReflectLightsOnly.value = 0;
            for (const object of shown) object.visible = true;
            renderer.autoClear = autoClear;
            renderer.shadowMap.autoUpdate = shadowAuto;
            renderer.shadowMap.needsUpdate = shadowNeeds;
            renderer.setClearColor(_clearColor, clearAlpha);
            renderer.setRenderTarget(previousTarget);
        }
        this.planes.forEach((plane, index) => {
            if (!plane.active) return;
            this.uniforms[`gkPlanarMap${index}`].value = plane.output.texture;
            this.uniforms.gkPlanarTexMatrix.value[index].copy(plane.texMatrix);
            active.setComponent(index, 1);
        });
        this.stats = { rendered, ms: performance.now() - started };
    }

    blurPlane(renderer, plane) {
        const [a, b] = plane.blur;
        const width = Math.max(1, plane.target.width >> 1);
        const height = Math.max(1, plane.target.height >> 1);
        for (const target of plane.blur) if (target.width !== width || target.height !== height) target.setSize(width, height);
        const uniforms = this.blurMaterial.uniforms;
        let source = plane.target;
        let destination = a;
        for (let i = 0; i < Math.max(1, this.blur); i++) {
            uniforms.map.value = source.texture;
            uniforms.texel.value.set(1 / source.width, 1 / source.height);
            uniforms.offset.value = i;
            renderer.setRenderTarget(destination);
            renderer.render(this.blurScene, this.blurCamera);
            source = destination;
            destination = destination === a ? b : a;
        }
        uniforms.map.value = null;
        plane.output = source;
    }

    /** Camera mirrored in the plane (a proper rotation, so winding is kept) with an oblique near plane. */
    placeMirror(plane, camera, world) {
        _normal.copy(plane.normal).applyMatrix3(_normalMatrix).normalize();
        _point.copy(plane.position).applyMatrix4(world);
        const mirror = plane.camera;
        _target.subVectors(_point, _camera).reflect(_normal).negate().add(_point);
        mirror.position.copy(_target);
        _rotation.extractRotation(camera.matrixWorld);
        _look.set(0, 0, -1).applyMatrix4(_rotation).add(_camera);
        _target.subVectors(_point, _look).reflect(_normal).negate().add(_point);
        mirror.up.set(0, 1, 0).applyMatrix4(_rotation).reflect(_normal);
        mirror.lookAt(_target);
        mirror.near = camera.near;
        mirror.far = camera.far;
        mirror.layers.mask = camera.layers.mask;
        mirror.updateMatrixWorld();
        mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();
        mirror.projectionMatrix.copy(camera.projectionMatrix);
        // Texture lookup: stage point -> world -> mirror clip -> [0, 1].
        plane.texMatrix.copy(BIAS).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse).multiply(world);

        // Oblique near plane = the reflection plane (Camera.CalculateObliqueMatrix), so
        // nothing below the floor, the floor included, reaches the reflection.
        _plane.setFromNormalAndCoplanarPoint(_normal, _point).applyMatrix4(mirror.matrixWorldInverse);
        _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
        const e = mirror.projectionMatrix.elements;
        _q.set((Math.sign(_clip.x) + e[8]) / e[0], (Math.sign(_clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
        _clip.multiplyScalar(2 / _clip.dot(_q));
        e[2] = _clip.x;
        e[6] = _clip.y;
        e[10] = _clip.z + 1;
        e[14] = _clip.w;
        mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    }

    dispose() {
        for (const plane of this.planes) {
            plane.target.dispose();
            for (const target of plane.blur) target.dispose();
        }
        this.blurMaterial.dispose();
        this.blurQuad.geometry.dispose();
    }
}
