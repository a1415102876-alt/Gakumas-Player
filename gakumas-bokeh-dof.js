// VLDOF depth of field (Gakumas lives), as the game draws it with quality 3:
// VLPostProcessPass.DrawVLDOFBokeh is URP's Bokeh depth of field (CoC -> half-size prefilter ->
// 42-tap bokeh kernel blur -> tent post filter -> composite; the composite's smoothstep at
// 2 / 1080 and 4 / 1080 is baked in), with VL's own "curve" circle of confusion when
// useFNumber is off (SetDOFCurveProperty, _DOFCurveParams):
//   focus01   = focus depth / far,  curveScale = 1 / (smoothness * focus01),
//   near/far range = focalSize / (far - near)            (useFNumber 0)
//   near/far range = DOF limits of a 0.03 mm CoC lens / (far - near),
//   curveScale = 1 / (max(range / 2, 0.05) * focus01)     (useFNumber 1)
// CoC passes from the game's Hidden/VL/PostEffect/DOF (DXBC disassembled with d3dcompiler_47):
//   curve: far = sat(sat(max(d01 - focus01 - farRange, 0) * curveScale) + offset.x), near likewise
//   lens (useFNumber, quality 3): coc = (1 - P / eye) * coeff; far = sat(coc), near = sat(-coc * extrude).
// Blur radius: maxBlurSpread * 0.5 * 30 / 1080 of the screen height. Focus depth comes from the
// vcam's VLCinemachineFocusPoint: |camera - target| + offset (else the volume's focalPoint).
import * as THREE from 'three';

// The game uses 3 rings (7 / 14 / 21 = 42 taps). In the browser the penlights are only a few pixels
// wide and there is no TAA after this pass, so 42 taps stamp visible dot rings: 5 rings, same
// radius law (ring + 1/7) / (rings - 1 + 1/7), fill the disc.
const RINGS = 5;
const SAMPLE_COUNT = (7 * RINGS * (RINGS + 1)) / 2;
const REFERENCE_HEIGHT = 1080;

const VERTEX = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const COC_FRAGMENT = `
uniform sampler2D gkDepth;
uniform vec2 gkClip;      // near, far of the view camera (world units)
uniform float gkFarDepth; // far plane of the live camera (world units): depth01 divisor
uniform vec4 gkCurve;     // curve: curveScale, nearRange, farRange, focus01 | lens: P (m), coeff, extrude, -
uniform vec2 gkOffset;    // _DOFCocOffset (curve mode): far, near
uniform float gkLens;     // 1: useFNumber (URP CoC), 0: VL curve
uniform float gkUnit;     // world units per metre
varying vec2 vUv;
void main() {
    float z = texture2D(gkDepth, vUv).r * 2.0 - 1.0;
    float eye = 2.0 * gkClip.x * gkClip.y / max(gkClip.y + gkClip.x - z * (gkClip.y - gkClip.x), 1e-6);
    float farCoC;
    float nearCoC;
    if (gkLens > 0.5) {
        // Bokeh CoC pass (useFNumber): (1 - P / eye) x coeff, near side x foregroundBlurExtrude.
        float coc = (1.0 - gkCurve.x / max(eye / gkUnit, 1e-4)) * gkCurve.y;
        farCoC = clamp(coc, 0.0, 1.0);
        nearCoC = clamp(-coc * gkCurve.z, 0.0, 1.0);
    } else {
        // Curve CoC pass: Linear01Depth against focus01 +- range, x curveScale, + _DOFCocOffset.
        float d01 = eye / gkFarDepth;
        farCoC = clamp(clamp(max(d01 - (gkCurve.z + gkCurve.w), 0.0) * gkCurve.x, 0.0, 1.0) + gkOffset.x, 0.0, 1.0);
        nearCoC = clamp(clamp(max((gkCurve.w - gkCurve.y) - d01, 0.0) * gkCurve.x, 0.0, 1.0) + gkOffset.y, 0.0, 1.0);
    }
    gl_FragColor = vec4((farCoC - nearCoC) * 0.5 + 0.5, 0.0, 0.0, 1.0);
}
`;

const PREFILTER_FRAGMENT = `
uniform sampler2D gkSource;
uniform sampler2D gkCoC;
uniform vec2 gkSourceTexel;
uniform float gkMaxRadius;
uniform float gkPixel;    // 1 / 1080 of the screen height
varying vec2 vUv;
float max3(vec3 c) { return max(c.r, max(c.g, c.b)); }
void main() {
    vec2 d = gkSourceTexel * 0.5;
    vec2 uv0 = vUv + vec2(-d.x, -d.y), uv1 = vUv + vec2(d.x, -d.y), uv2 = vUv + vec2(-d.x, d.y), uv3 = vUv + vec2(d.x, d.y);
    vec3 c0 = texture2D(gkSource, uv0).rgb, c1 = texture2D(gkSource, uv1).rgb;
    vec3 c2 = texture2D(gkSource, uv2).rgb, c3 = texture2D(gkSource, uv3).rgb;
    float coc0 = texture2D(gkCoC, uv0).r * 2.0 - 1.0, coc1 = texture2D(gkCoC, uv1).r * 2.0 - 1.0;
    float coc2 = texture2D(gkCoC, uv2).r * 2.0 - 1.0, coc3 = texture2D(gkCoC, uv3).r * 2.0 - 1.0;
    // CoC and luma weights against bleeding and flicker (URP FragPrefilter).
    float w0 = abs(coc0) / (max3(c0) + 1.0), w1 = abs(coc1) / (max3(c1) + 1.0);
    float w2 = abs(coc2) / (max3(c2) + 1.0), w3 = abs(coc3) / (max3(c3) + 1.0);
    vec3 avg = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(w0 + w1 + w2 + w3, 1e-4);
    float cocMin = min(coc0, min(coc1, min(coc2, coc3)));
    float cocMax = max(coc0, max(coc1, max(coc2, coc3)));
    float coc = (-cocMin > cocMax ? cocMin : cocMax) * gkMaxRadius;
    avg *= smoothstep(0.0, gkPixel * 2.0, abs(coc));
    gl_FragColor = vec4(avg, coc);
}
`;

const BLUR_FRAGMENT = `
uniform sampler2D gkSource;
uniform vec4 gkKernel[${SAMPLE_COUNT}]; // x, y (height units), length, x * rcpAspect
uniform float gkPixel;
uniform float gkRcpAspect;
varying vec2 vUv;
float max3(vec3 c) { return max(c.r, max(c.g, c.b)); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
    vec4 samp0 = texture2D(gkSource, vUv);
    vec4 bgAcc = vec4(0.0);
    vec4 fgAcc = vec4(0.0);
    float fgCoverage = 0.0;
    float margin = gkPixel * 2.0;
    // Per-pixel IGN rotation + radial jitter turns the 5 discrete rings into a smooth disc,
    // eliminating concentric ghost outlines around bright foreground rim highlights.
    float n1 = ign(gl_FragCoord.xy);
    float n2 = ign(gl_FragCoord.xy + vec2(17.3, 31.7));
    float angle = n1 * (6.2831853 / 7.0);
    float ca = cos(angle), sa = sin(angle);
    float rJitter = 1.0 + (n2 - 0.5) * (0.9 / float(${RINGS}));
    for (int si = 0; si < ${SAMPLE_COUNT}; si++) {
        vec4 k = gkKernel[si];
        vec2 rot = vec2(k.x * ca - k.y * sa, k.x * sa + k.y * ca) * rJitter;
        float kLen = k.z * rJitter;
        vec4 samp = texture2D(gkSource, vUv + vec2(rot.x * gkRcpAspect, rot.y));
        float bgCoC = max(min(samp0.a, samp.a), 0.0);
        float bgWeight = clamp((bgCoC - kLen + margin) / margin, 0.0, 1.0);
        float fgWeight = clamp((-samp.a - kLen + margin) / margin, 0.0, 1.0);
        fgWeight *= step(gkPixel, -samp.a);
        // Karis-like luma weighting prevents single-pixel HDR rim highlights from stamping
        // glowing ghost silhouettes across the foreground bokeh disc.
        float lumaW = 1.0 / (1.0 + 0.5 * max3(samp.rgb));
        bgAcc += vec4(samp.rgb, 1.0) * bgWeight;
        fgAcc += vec4(samp.rgb, 1.0) * (fgWeight * lumaW);
        fgCoverage += fgWeight;
    }
    bgAcc.rgb /= bgAcc.a + (bgAcc.a == 0.0 ? 1.0 : 0.0);
    fgAcc.rgb /= fgAcc.a + (fgAcc.a == 0.0 ? 1.0 : 0.0);
    float alpha = clamp(fgCoverage * (3.14159265 / float(${SAMPLE_COUNT})), 0.0, 1.0);
    gl_FragColor = vec4(mix(bgAcc.rgb, fgAcc.rgb, alpha), alpha);
}
`;

const POST_FILTER_FRAGMENT = `
uniform sampler2D gkSource;
uniform vec2 gkTexel;
varying vec2 vUv;
void main() {
    // 9-tap tent filter smooths the per-pixel IGN bokeh jitter into clean discs.
    vec2 d = gkTexel;
    vec4 c = texture2D(gkSource, vUv) * 4.0;
    c += (texture2D(gkSource, vUv + vec2(-d.x, 0.0)) + texture2D(gkSource, vUv + vec2(d.x, 0.0))
        + texture2D(gkSource, vUv + vec2(0.0, -d.y)) + texture2D(gkSource, vUv + vec2(0.0, d.y))) * 2.0;
    c += texture2D(gkSource, vUv + vec2(-d.x, -d.y)) + texture2D(gkSource, vUv + vec2(d.x, -d.y))
        + texture2D(gkSource, vUv + vec2(-d.x, d.y)) + texture2D(gkSource, vUv + vec2(d.x, d.y));
    gl_FragColor = c * (1.0 / 16.0);
}
`;

const COMPOSITE_FRAGMENT = `
uniform sampler2D gkSource;
uniform sampler2D gkDof;
uniform sampler2D gkCoC;
uniform float gkMaxRadius;
uniform float gkPixel;
varying vec2 vUv;
void main() {
    vec4 dof = texture2D(gkDof, vUv);
    float coc = (texture2D(gkCoC, vUv).r * 2.0 - 1.0) * gkMaxRadius;
    float ffa = smoothstep(gkPixel * 2.0, gkPixel * 4.0, coc);
    vec4 color = texture2D(gkSource, vUv);
    float alpha = max(dof.r, max(dof.g, dof.b));
    gl_FragColor = mix(color, vec4(dof.rgb, alpha), ffa + dof.a - ffa * dof.a);
    gl_FragColor.a = color.a;
}
`;

function material(fragment, uniforms) {
    return new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: fragment, depthTest: false, depthWrite: false, toneMapped: false });
}

function target(type) {
    return new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false, stencilBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
}

/** PrepareBokehKernel: 3 rings of 7 / 14 / 21 taps, polygon blades (curvature 1 = round). */
export function bokehKernel({ bladeCount = 5, bladeCurvature = 1, bladeRotation = 0 }, maxRadius, rcpAspect) {
    const out = new Float32Array(SAMPLE_COUNT * 4);
    const blades = Math.max(3, bladeCount);
    const curvature = 1 - bladeCurvature;
    const rotation = THREE.MathUtils.degToRad(bladeRotation);
    const nt = Math.cos(Math.PI / blades);
    const dt = (Math.PI * 2) / blades;
    let index = 0;
    for (let ring = 1, count = 7; ring <= RINGS; ring += 1, count += 7) {
        const radius = (ring + 1 / 7) / (RINGS + 1 / 7);
        for (let i = 0; i < count; i += 1) {
            const phi = (i * Math.PI * 2) / count;
            const edge = Math.cos(phi - dt * Math.floor((phi * blades + Math.PI) / (Math.PI * 2)));
            const r = radius * Math.pow(nt / edge, curvature);
            const u = Math.cos(phi - rotation) * r * maxRadius;
            const v = Math.sin(phi - rotation) * r * maxRadius;
            out.set([u, v, Math.hypot(u, v), u * rcpAspect], index * 4);
            index += 1;
        }
    }
    return out;
}

/**
 * VLDOF curve parameters for one frame (SetDOFCurveProperty). Distances in metres.
 * Returns null when the effect draws nothing.
 */
export function dofCurve(dof, { focus, near, far, focalLength }) {
    if (!dof || !(dof.quality > 0) || !(far > near)) return null;
    const maxRadius = (Number(dof.maxBlurSpread) || 0) * 0.5 * 30 / REFERENCE_HEIGHT;
    if (dof.useFNumber && dof.quality === 3) {
        // DrawVLDOFBokeh without the curve keyword: URP's lens CoC with P = focalPoint,
        // coeff = (f / N) x F / (P - F), F = f / 1000 (f in mm), near side x foregroundBlurExtrude.
        const F = (Number(focalLength) || 50) / 1000;
        const P = Math.max(focus, F + 1e-3);
        const coeff = (((Number(focalLength) || 50) / (Number(dof.fNumber) || 1)) * F) / (P - F);
        return { lens: true, curve: [P, coeff, Number(dof.foregroundBlurExtrude) || 0, 0], maxRadius };
    }
    const spread = Math.min(Number(dof.maxBlurSpread) || 0, 0.5);
    let farOn = spread * 2 > 1e-5;
    let nearOn = dof.quality > 1 && focus > near;
    const z = Math.max(focus, 1e-4);
    const z01 = z / far;
    let curveScale;
    let nearRange;
    let farRange;
    if (!dof.useFNumber) {
        curveScale = 1 / (Math.max(Number(dof.smoothness) || 0, 1e-4) * z01);
        nearRange = farRange = (Number(dof.focalSize) || 0) / (far - near);
        if (farRange > 0.99) farOn = nearOn = false;
    } else {
        // DepthOfFieldData(z, focalLength, fNumber): hyperfocal-style limits of a 0.03 mm CoC.
        const s = z * 1000;
        const f2 = focalLength * focalLength;
        const h = (Number(dof.fNumber) || 1) * 0.03 * s;
        const farLimit = (h * s) / (f2 - h) / 1000;
        const nearLimit = (h * s) / (h + f2) / 1000;
        const range = Math.max(farLimit, 0) + (nearLimit < 0 ? 0 : nearLimit);
        curveScale = 1 / (Math.max(range * 0.5, 0.05) * z01);
        nearRange = nearLimit / (far - near);
        farRange = farLimit / (far - near);
        if (farLimit < 0) farOn = false;
        if (nearLimit < 0) nearOn = false;
    }
    if (!farOn && !nearOn) return null;
    return {
        curve: [curveScale, nearOn ? nearRange : 2, farOn ? farRange : 2, z01],
        // _DOFCocOffset: (-(1 - 2 min(maxBlurSpread, 0.5))^2, 0).
        offset: [-((1 - spread * 2) ** 2), 0],
        maxRadius,
    };
}

export class BokehDepthOfField {
    constructor() {
        this.settings = null; // { dof (VLDOF stack values), curve, maxRadius, farDepth (world units) }
        const type = THREE.HalfFloatType;
        this.coc = target(type);
        this.prefiltered = target(type);
        this.blurred = target(type);
        this.filtered = target(type);
        this.output = target(type);
        this.kernelKey = '';
        this.cocMaterial = material(COC_FRAGMENT, {
            gkDepth: { value: null }, gkClip: { value: new THREE.Vector2(0.1, 1000) }, gkFarDepth: { value: 1000 },
            gkCurve: { value: new THREE.Vector4() }, gkOffset: { value: new THREE.Vector2() },
            gkLens: { value: 0 }, gkUnit: { value: 1 },
        });
        this.prefilterMaterial = material(PREFILTER_FRAGMENT, {
            gkSource: { value: null }, gkCoC: { value: null }, gkSourceTexel: { value: new THREE.Vector2() },
            gkMaxRadius: { value: 0 }, gkPixel: { value: 1 / REFERENCE_HEIGHT },
        });
        this.blurMaterial = material(BLUR_FRAGMENT, {
            gkSource: { value: null }, gkKernel: { value: Array.from({ length: SAMPLE_COUNT }, () => new THREE.Vector4()) },
            gkPixel: { value: 1 / REFERENCE_HEIGHT }, gkRcpAspect: { value: 1 },
        });
        this.postMaterial = material(POST_FILTER_FRAGMENT, { gkSource: { value: null }, gkTexel: { value: new THREE.Vector2() } });
        this.compositeMaterial = material(COMPOSITE_FRAGMENT, {
            gkSource: { value: null }, gkDof: { value: null }, gkCoC: { value: null },
            gkMaxRadius: { value: 0 }, gkPixel: { value: 1 / REFERENCE_HEIGHT },
        });
    }

    /** Runs inside GakumasPostPass.render: returns the blurred scene colour texture. */
    render(post, source, viewCamera, depth) {
        const settings = this.settings;
        if (!settings?.curve || !(settings.maxRadius > 0) || !depth) return source;
        const width = post.color.width;
        const height = post.color.height;
        const halfW = Math.max(1, width >> 1);
        const halfH = Math.max(1, height >> 1);
        if (this.coc.width !== width || this.coc.height !== height) {
            this.coc.setSize(width, height);
            this.output.setSize(width, height);
        }
        for (const t of [this.prefiltered, this.blurred, this.filtered]) if (t.width !== halfW || t.height !== halfH) t.setSize(halfW, halfH);
        const rcpAspect = height / width;
        const key = `${settings.maxRadius}|${rcpAspect}|${settings.dof.bladeCount}|${settings.dof.bladeCurvature}|${settings.dof.bladeRotation}`;
        if (key !== this.kernelKey) {
            this.kernelKey = key;
            const kernel = bokehKernel(settings.dof, settings.maxRadius, rcpAspect);
            this.blurMaterial.uniforms.gkKernel.value.forEach((v, i) => v.fromArray(kernel, i * 4));
        }
        const c = this.cocMaterial.uniforms;
        c.gkDepth.value = depth;
        c.gkClip.value.set(viewCamera.near, viewCamera.far);
        c.gkFarDepth.value = settings.farDepth;
        c.gkCurve.value.fromArray(settings.curve);
        c.gkOffset.value.fromArray(settings.offset || [0, 0]);
        c.gkLens.value = settings.lens ? 1 : 0;
        c.gkUnit.value = settings.unit || 1;
        post.blit(this.cocMaterial, this.coc);
        const p = this.prefilterMaterial.uniforms;
        p.gkSource.value = source;
        p.gkCoC.value = this.coc.texture;
        p.gkSourceTexel.value.set(1 / width, 1 / height);
        p.gkMaxRadius.value = settings.maxRadius;
        post.blit(this.prefilterMaterial, this.prefiltered);
        this.blurMaterial.uniforms.gkSource.value = this.prefiltered.texture;
        this.blurMaterial.uniforms.gkRcpAspect.value = rcpAspect;
        post.blit(this.blurMaterial, this.blurred);
        this.postMaterial.uniforms.gkSource.value = this.blurred.texture;
        this.postMaterial.uniforms.gkTexel.value.set(1 / halfW, 1 / halfH);
        post.blit(this.postMaterial, this.filtered);
        const m = this.compositeMaterial.uniforms;
        m.gkSource.value = source;
        m.gkDof.value = this.filtered.texture;
        m.gkCoC.value = this.coc.texture;
        m.gkMaxRadius.value = settings.maxRadius;
        post.blit(this.compositeMaterial, this.output);
        return this.output.texture;
    }

    dispose() {
        for (const t of [this.coc, this.prefiltered, this.blurred, this.filtered, this.output]) t.dispose();
        for (const m of [this.cocMaterial, this.prefilterMaterial, this.blurMaterial, this.postMaterial, this.compositeMaterial]) m.dispose();
    }
}
