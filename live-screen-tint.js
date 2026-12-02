// SCSP screen tints drawn over the composed frame (after grading):
//
//  - Paraffin {color, rotate, edge0, edge1}: the game's final-composite pass
//    (the post shader in the アイノウ RenderDoc captures, cb0 rows 140-142):
//        q = R(rotate) * (uv - 0.5) + 0.5;  d = |q|
//        rgb += color * smoothstep(edge0, edge1, d)     (sRGB, additive)
//    so the light comes from the screen point that the rotation maps to the
//    UV origin, and reversed edges (edge0 > edge1) make it brightest there.
//    UV runs bottom-up (checked against the アイノウ MV: rotate -135 lights
//    the top of the frame).
//  - Glitch {scanLineJitter, verticalJump, horizontalShake, colorDrift}: the
//    composite pass's first block (cb0 rows 135-137), Keijiro's KinoGlitch
//    "analog glitch" with its parameter mapping (captured: jitter 0.5 ->
//    displacement 0.00825, threshold 0.4; shake -0.25 -> -0.05; drift 0.25
//    -> 0.01). It resamples the composed frame, before the tints.
//  - ScreenEdgeColor {leftTop, rightTop, leftBottom, rightBottom, blendType}:
//    corner colours interpolated across the frame, multiplied in (blendType 1).
import * as THREE from './vendor/three/build/three.module.js';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class LiveScreenTint {
    constructor() {
        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.paraffinUniforms = {
            gkColor: { value: new THREE.Color(0, 0, 0) },
            gkRotation: { value: new THREE.Vector2(1, 0) }, // cos, sin
            gkEdges: { value: new THREE.Vector2(1, 0) },
            gkStrength: { value: 0 },
        };
        this.paraffin = this.quad(new THREE.ShaderMaterial({
            uniforms: this.paraffinUniforms,
            vertexShader: VERTEX,
            fragmentShader: `
uniform vec3 gkColor;
uniform vec2 gkRotation;
uniform vec2 gkEdges;
uniform float gkStrength;
varying vec2 vUv;
void main() {
    vec2 p = vUv - 0.5;
    float c = gkRotation.x, s = gkRotation.y;
    vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y) + 0.5;
    // HLSL smoothstep: reversed edges are a reversed ramp, not undefined.
    float t = clamp((length(q) - gkEdges.x) / (gkEdges.y - gkEdges.x), 0.0, 1.0);
    float amount = t * t * (3.0 - 2.0 * t);
    gl_FragColor = vec4(gkColor * amount * gkStrength, 1.0);
}`,
            depthTest: false,
            depthWrite: false,
            transparent: true,
            blending: THREE.CustomBlending,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneFactor, // additive, as the game's composite
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
        }));
        this.edgeUniforms = {
            gkLeftTop: { value: new THREE.Color(1, 1, 1) },
            gkRightTop: { value: new THREE.Color(1, 1, 1) },
            gkLeftBottom: { value: new THREE.Color(1, 1, 1) },
            gkRightBottom: { value: new THREE.Color(1, 1, 1) },
        };
        this.edge = this.quad(new THREE.ShaderMaterial({
            uniforms: this.edgeUniforms,
            vertexShader: VERTEX,
            fragmentShader: `
uniform vec3 gkLeftTop;
uniform vec3 gkRightTop;
uniform vec3 gkLeftBottom;
uniform vec3 gkRightBottom;
varying vec2 vUv;
void main() {
    vec3 top = mix(gkLeftTop, gkRightTop, vUv.x);
    vec3 bottom = mix(gkLeftBottom, gkRightBottom, vUv.x);
    gl_FragColor = vec4(mix(bottom, top, vUv.y), 1.0);
}`,
            depthTest: false,
            depthWrite: false,
            transparent: true,
            blending: THREE.CustomBlending,
            blendSrc: THREE.DstColorFactor, // multiply: d * s
            blendDst: THREE.ZeroFactor,
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
        }));
        this.glitchUniforms = {
            gkSource: { value: null },
            gkJitter: { value: new THREE.Vector2(0, 1) },   // displacement, threshold
            gkJump: { value: new THREE.Vector2(0, 0) },     // amount, time
            gkShake: { value: 0 },
            gkDrift: { value: new THREE.Vector2(0, 0) },    // amount, time
            gkTimeX: { value: 0 },                          // Unity _Time.x (seconds / 20)
        };
        this.glitch = this.quad(new THREE.ShaderMaterial({
            uniforms: this.glitchUniforms,
            vertexShader: VERTEX,
            fragmentShader: `
uniform sampler2D gkSource;
uniform vec2 gkJitter;
uniform vec2 gkJump;
uniform float gkShake;
uniform vec2 gkDrift;
uniform float gkTimeX;
varying vec2 vUv;
float gkRand(float x, float y) { return fract(sin(dot(vec2(x, y), vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
    // Unity's post UV runs top-down on D3D; the game seeds the scanline noise with it.
    float v = 1.0 - vUv.y;
    float jitter = gkRand(v, gkTimeX) * 2.0 - 1.0;
    jitter *= step(gkJitter.y, abs(jitter)) * gkJitter.x;
    float jump = mix(v, fract(v + gkJump.y), gkJump.x);
    float shake = (gkRand(gkTimeX, 2.0) - 0.5) * gkShake;
    float drift = sin(jump + gkDrift.y) * gkDrift.x;
    float u = vUv.x + jitter + shake;
    vec4 a = texture2D(gkSource, fract(vec2(u, 1.0 - jump)));
    vec4 b = texture2D(gkSource, fract(vec2(u + drift, 1.0 - jump)));
    gl_FragColor = vec4(a.r, b.g, a.b, 1.0);
}`,
            depthTest: false,
            depthWrite: false,
            blending: THREE.NoBlending,
        }));
        this.glitchTarget = null;
        this.glitchOn = false;
        this.paraffinOn = false;
        this.edgeOn = false;
    }

    /** Glitch clip values at Live time `time` (seconds); null or enable 0 switches it off. */
    setGlitch(glitch, time = 0) {
        const on = Boolean(glitch?.enable);
        const jitter = Math.max(0, Number(glitch?.scanLineJitter) || 0);
        const jump = Number(glitch?.verticalJump) || 0;
        const shake = Number(glitch?.horizontalShake) || 0;
        const drift = Number(glitch?.colorDrift) || 0;
        this.glitchOn = on && (jitter > 0 || jump !== 0 || shake !== 0 || drift !== 0);
        if (!this.glitchOn) return;
        const u = this.glitchUniforms;
        // KinoGlitch AnalogGlitch.cs
        u.gkJitter.value.set(0.002 + jitter ** 3 * 0.05, Math.min(1, Math.max(0, 1 - jitter * 1.2)));
        u.gkJump.value.set(jump, time * jump * 11.3); // the script integrates deltaTime * jump * 11.3
        u.gkShake.value = shake * 0.2;
        u.gkDrift.value.set(drift * 0.04, time * 606.11);
        u.gkTimeX.value = time / 20;
    }

    quad(material) {
        const scene = new THREE.Scene();
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
        mesh.frustumCulled = false;
        scene.add(mesh);
        return { scene, material };
    }

    /** Timeline values (sRGB colours as exported); null or enable 0 switches a tint off. */
    set({ paraffin, screenEdgeColor } = {}, strength = 1) {
        this.paraffinOn = Boolean(paraffin?.enable) && Array.isArray(paraffin.color);
        if (this.paraffinOn) {
            const u = this.paraffinUniforms;
            u.gkColor.value.setRGB(paraffin.color[0], paraffin.color[1], paraffin.color[2]);
            const angle = (Number(paraffin.rotate) || 0) * Math.PI / 180;
            u.gkRotation.value.set(Math.cos(angle), Math.sin(angle));
            const edge0 = Number(paraffin.edge0) || 0;
            let edge1 = Number(paraffin.edge1) || 0;
            if (Math.abs(edge1 - edge0) < 1e-4) edge1 = edge0 + 1e-4;
            u.gkEdges.value.set(edge0, edge1);
            u.gkStrength.value = strength;
        }
        const edge = screenEdgeColor;
        this.edgeOn = Boolean(edge?.enable) && (edge.blendType ?? 1) === 1;
        if (this.edgeOn) {
            const u = this.edgeUniforms;
            const set = (color, value) => color.setRGB(...(value || [1, 1, 1]).slice(0, 3));
            set(u.gkLeftTop.value, edge.leftTopColor);
            set(u.gkRightTop.value, edge.rightTopColor);
            set(u.gkLeftBottom.value, edge.leftBottomColor);
            set(u.gkRightBottom.value, edge.rightBottomColor);
        }
    }

    /** Draw over whatever is bound (the visible canvas). */
    render(renderer) {
        if (!this.paraffinOn && !this.edgeOn && !this.glitchOn) return;
        const autoClear = renderer.autoClear;
        renderer.autoClear = false;
        if (this.glitchOn) {
            // Copy the visible canvas into a target and draw it back distorted.
            // (three r152's copyFramebufferToTexture fails here with
            // INVALID_ENUM; a WebGL2 blit from the default framebuffer works.)
            const size = renderer.getDrawingBufferSize(new THREE.Vector2());
            if (!this.glitchTarget || this.glitchTarget.width !== size.x || this.glitchTarget.height !== size.y) {
                this.glitchTarget?.dispose();
                this.glitchTarget = new THREE.WebGLRenderTarget(size.x, size.y, { depthBuffer: false });
                renderer.setRenderTarget(this.glitchTarget);
                renderer.setRenderTarget(null);
            }
            const gl = renderer.getContext();
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, renderer.properties.get(this.glitchTarget).__webglFramebuffer);
            gl.blitFramebuffer(0, 0, size.x, size.y, 0, 0, size.x, size.y, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null); // three's state cache has the canvas bound
            this.glitchUniforms.gkSource.value = this.glitchTarget.texture;
            renderer.render(this.glitch.scene, this.camera);
        }
        if (this.edgeOn) renderer.render(this.edge.scene, this.camera);
        if (this.paraffinOn) renderer.render(this.paraffin.scene, this.camera);
        renderer.autoClear = autoClear;
    }
}
