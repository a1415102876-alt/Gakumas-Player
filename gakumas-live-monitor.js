// Gakumas live Monitor canvas on the web stage (from scripts/gakumas-live/monitor.py).
//
// The game renders a UI canvas into an HDR render texture (768 x 768); stage materials with
// Environment/CanvasEmission (the bulbs on the steps, string lights, circle lights) emit that
// texture sampled at their uv2. Here every MonitorRepeatImage strip is a quad in an orthographic
// scene drawn into a half-float target each frame:
//   tile UV = fract(rectUV * uvScale - phase), phase = fract(scrollOffset + scrollSpeed * time)
//   colour  = mix(sprite2, sprite, m_Color.a) * m_Color.rgb * 2
// (the img tracks switch alpha 1 / 0 between the two palettes, the col tracks set brightness).
// The bulb materials are cloned and patched to add canvas(uv2) * emission colour, masked by
// their DefMap green channel.
//
// The upper 768 x 432 of the canvas is the stage screen (Environment/CanvasMonitor, uv0).
// Its live picture is Monitor3DImage: a fixed virtual camera (CM vcam1, posed by a recorded
// clip) renders the idols on black into the Chara rect while its Activation windows are on.
// UI images (sprite frames, m_Color * UIEmission) draw on top. The bundled mp4 is not shown
// in this live (its VideoImage is disabled), so nothing plays outside those windows.
import { waitForMedia } from './live-screen-video.js?v=20261213-frame-seek';
import * as THREE from 'three';

const STRIP_VERTEX = /* glsl */`
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const STRIP_FRAGMENT = /* glsl */`
uniform sampler2D uSprite;
uniform sampler2D uSprite2;
uniform float uHasSprite2;
uniform vec4 uColor;
uniform vec2 uScale;
uniform vec2 uPhase;
varying vec2 vUv;
void main() {
    vec2 tile = fract(vUv * max(uScale, vec2(0.01)) - uPhase);
    vec3 a = texture2D(uSprite, tile).rgb;
    vec3 b = uHasSprite2 > 0.5 ? texture2D(uSprite2, tile).rgb : a;
    gl_FragColor = vec4(mix(b, a, clamp(uColor.a, 0.0, 1.0)) * uColor.rgb * 2.0, 1.0);
}`;

const LAYER_FRAGMENT = /* glsl */`
uniform sampler2D uMap;
uniform vec4 uColor;
varying vec2 vUv;
void main() {
    vec4 texel = texture2D(uMap, vUv);
    gl_FragColor = vec4(texel.rgb * uColor.rgb, texel.a * uColor.a);
}`;

// Chara layers render at this multiple of their canvas size; the canvas pass downsamples.
const CHARA_SUPERSAMPLE = 2;

const fract = x => x - Math.floor(x);

// Sparse keys [t0, v0, t1, v1, ...], linear in between, held at the ends.
function sample(keys, time, fallback) {
    if (!keys?.length) return fallback;
    if (time <= keys[0]) return keys[1];
    const last = keys.length - 2;
    if (time >= keys[last]) return keys[last + 1];
    let lo = 0, hi = last / 2;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (keys[mid * 2] <= time) lo = mid; else hi = mid;
    }
    const t0 = keys[lo * 2], t1 = keys[hi * 2];
    const u = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
    return keys[lo * 2 + 1] + (keys[hi * 2 + 1] - keys[lo * 2 + 1]) * u;
}

export class LiveMonitorCanvas {
    constructor(data, baseUrl) {
        this.data = data;
        this.baseUrl = baseUrl;
        const { width, height } = data.canvas;
        this.target = new THREE.WebGLRenderTarget(width, height, {
            type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false,
            minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
            wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping,
        });
        this.target.texture.name = 'gakumas-live-monitor';
        this.scene = new THREE.Scene();
        // Unity canvas pixels, y up: the render target's v = Unity's v, as the meshes' uv2 expects.
        this.camera = new THREE.OrthographicCamera(0, width, height, 0, -1, 1);
        this.strips = [];
        this.charas = [];
        this.images = [];
        this.videos = [];
        this.lastTime = null;
        // (renderer, target, pose, aspect) => void; draws the idols for a Chara layer.
        this.renderChara = null;
    }

    layerQuad(rect, material, order) {
        const [x, y, w, h] = rect;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
        mesh.position.set(x + w / 2, y + h / 2, 0);
        mesh.renderOrder = order;
        this.scene.add(mesh);
        return mesh;
    }

    async load() {
        const loader = new THREE.TextureLoader();
        const textures = {};
        await Promise.all(Object.entries(this.data.sprites).map(async ([name, sprite]) => {
            const texture = await loader.loadAsync(this.baseUrl + sprite.file);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
            textures[name] = texture;
        }));
        for (const strip of this.data.strips) {
            const primary = (strip.sprite && textures[strip.sprite]) || (strip.sprite2 && textures[strip.sprite2]);
            if (!primary) continue;
            const secondary = (strip.sprite2 && textures[strip.sprite2]) || primary;
            const [x, y, w, h] = strip.rect;
            const material = new THREE.ShaderMaterial({
                vertexShader: STRIP_VERTEX, fragmentShader: STRIP_FRAGMENT,
                uniforms: {
                    uSprite: { value: primary },
                    uSprite2: { value: secondary },
                    uHasSprite2: { value: strip.sprite && strip.sprite2 && textures[strip.sprite2] ? 1 : 0 },
                    uColor: { value: new THREE.Vector4() },
                    uScale: { value: new THREE.Vector2(1, 1) },
                    uPhase: { value: new THREE.Vector2() },
                },
                depthTest: false, depthWrite: false,
            });
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
            mesh.position.set(x + w / 2, y + h / 2, 0);
            mesh.visible = strip.active !== false;
            this.scene.add(mesh);
            this.strips.push({ strip, mesh, material });
        }
        for (const chara of this.data.chara || []) {
            const [, , w, h] = chara.rect;
            const target = new THREE.WebGLRenderTarget(Math.round(w * CHARA_SUPERSAMPLE), Math.round(h * CHARA_SUPERSAMPLE), {
                type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: true,
                minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
            });
            target.texture.name = `gakumas-live-monitor-chara:${chara.path}`;
            const material = new THREE.ShaderMaterial({
                vertexShader: STRIP_VERTEX, fragmentShader: LAYER_FRAGMENT,
                uniforms: { uMap: { value: target.texture }, uColor: { value: new THREE.Vector4(1, 1, 1, 1) } },
                depthTest: false, depthWrite: false,
            });
            const mesh = this.layerQuad(chara.rect, material, 1);
            mesh.visible = false;
            this.charas.push({ chara, target, mesh, aspect: w / h });
        }
        // Video Player (first in the canvas, under the other layers): the live's eff_cav_mov clip,
        // shown while a clip of the video track plays (VideoImage enabled by PlayVideo).
        for (const video of this.data.videos || []) {
            if (!video.shown || !video.file) continue;
            const element = document.createElement('video');
            element.src = this.baseUrl + video.file;
            element.muted = true;
            element.loop = video.loop !== false;
            element.playsInline = true;
            element.preload = 'auto';
            element.crossOrigin = 'anonymous';
            const texture = new THREE.VideoTexture(element);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.minFilter = THREE.LinearFilter;
            texture.magFilter = THREE.LinearFilter;
            const material = new THREE.ShaderMaterial({
                vertexShader: STRIP_VERTEX, fragmentShader: LAYER_FRAGMENT,
                uniforms: { uMap: { value: texture }, uColor: { value: new THREE.Vector4(1, 1, 1, 1) } },
                depthTest: false, depthWrite: false,
            });
            const mesh = this.layerQuad(video.rect, material, -1);
            mesh.visible = false;
            this.videos.push({ video, element, texture, mesh });
        }
        for (const image of this.data.images || []) {
            const material = new THREE.ShaderMaterial({
                vertexShader: STRIP_VERTEX, fragmentShader: LAYER_FRAGMENT,
                uniforms: { uMap: { value: null }, uColor: { value: new THREE.Vector4() } },
                transparent: true, depthTest: false, depthWrite: false,
            });
            const mesh = this.layerQuad(image.rect, material, 2);
            mesh.visible = false;
            this.images.push({ image, mesh, material, textures });
        }
        return this;
    }

    // Unity pose of a Chara layer's camera: position, Euler degrees (Unity order) and focal length.
    charaPose(chara, time) {
        const camera = chara.camera || {};
        const vector = (keys, fallback) => [0, 1, 2].map(i => sample(keys?.[i], time, fallback[i]));
        return {
            position: vector(camera.position, [0, 0, 0]),
            euler: vector(camera.euler, [0, 0, 0]),
            focal: sample(camera.focalLength?.[0], time, 50),
            near: camera.near ?? 0.1,
            far: camera.far ?? 1000,
        };
    }

    // Keep each video at the live time: play while the live time advances like a clock,
    // otherwise pause and seek (scrubbing, frame stepping).
    async seekForExport(time, signal) {
        await Promise.all(this.videos.map(async ({ video, element, texture }) => {
            element.pause();
            const slot = (video.playing || []).find(([a, b]) => time >= a && time < b);
            if (!slot) return;
            await waitForMedia(element, () => element.duration > 0, signal);
            const elapsed = time - slot[0];
            const at = element.loop ? elapsed % element.duration : Math.min(elapsed, Math.max(0, element.duration - 0.001));
            if (Math.abs(element.currentTime - at) > 0.0001) element.currentTime = at;
            await waitForMedia(element, () => !element.seeking && element.readyState >= 2, signal);
            texture.needsUpdate = true;
        }));
        // updateVideos sees a stationary clock and will not start real-time playback.
        this.lastTime = time;
    }

    updateVideos(time) {
        const step = this.lastTime == null ? null : time - this.lastTime;
        this.lastTime = time;
        const running = step != null && step > 0 && step < 0.25;
        for (const layer of this.videos) {
            const window = (layer.video.playing || []).find(([start, end]) => time >= start && time < end);
            layer.mesh.visible = !!window && layer.element.readyState >= 2;
            if (!window) {
                if (!layer.element.paused) layer.element.pause();
                continue;
            }
            const duration = layer.element.duration;
            let local = time - window[0];
            if (Number.isFinite(duration) && duration > 0) local = layer.element.loop ? local % duration : Math.min(local, duration - 0.001);
            const drift = Math.abs(layer.element.currentTime - local);
            if (running) {
                if (drift > 0.3) layer.element.currentTime = local;
                if (layer.element.paused) layer.element.play().catch(() => {});
            } else {
                if (!layer.element.paused) layer.element.pause();
                if (drift > 1 / 60) layer.element.currentTime = local;
            }
        }
    }

    updateLayers(renderer, time) {
        this.updateVideos(time);
        for (const layer of this.charas) {
            const active = (layer.chara.active || []).some(([start, end]) => time >= start && time < end);
            layer.mesh.visible = active && !!this.renderChara;
            if (layer.mesh.visible) this.renderChara(renderer, layer.target, this.charaPose(layer.chara, time), layer.aspect);
        }
        for (const { image, mesh, material, textures } of this.images) {
            const c = image.channels || {}, d = image.defaults || {};
            const value = (name, fallback) => sample(c[name], time, fallback);
            let sprite = d.sprite;
            for (const [start, name] of image.sprites || []) {
                if (start <= time) sprite = name; else break;
            }
            const texture = sprite ? textures[sprite] : null;
            const color = d.color || [1, 1, 1, 1];
            const emission = image.material?.emission || [1, 1, 1];
            const activeNow = !image.active || image.active.some(([start, end]) => time >= start && time < end);
            mesh.visible = activeNow && !!texture && value('m_Enabled', d.enabled ? 1 : 0) > 0.5;
            material.uniforms.uMap.value = texture;
            material.uniforms.uColor.value.set(
                value('m_Color.r', color[0]) * emission[0],
                value('m_Color.g', color[1]) * emission[1],
                value('m_Color.b', color[2]) * emission[2],
                value('m_Color.a', color[3]),
            );
        }
    }

    // Draws the canvas for `time` (seconds on the live timeline) with `renderer`.
    update(renderer, time) {
        for (const { strip, material } of this.strips) {
            const c = strip.channels || {}, d = strip.defaults;
            const value = name => sample(c[name], time, d[name]);
            const u = material.uniforms;
            u.uColor.value.set(value('m_Color.r'), value('m_Color.g'), value('m_Color.b'), value('m_Color.a'));
            u.uScale.value.set(value('_uvScale.x'), value('_uvScale.y'));
            u.uPhase.value.set(
                fract(fract(value('_scrollOffset.x') + value('_scrollSpeed.x') * time) + 1),
                fract(fract(value('_scrollOffset.y') + value('_scrollSpeed.y') * time) + 1),
            );
        }
        this.updateLayers(renderer, time);
        const previous = renderer.getRenderTarget();
        const autoClear = renderer.autoClear;
        renderer.autoClear = true;
        renderer.setRenderTarget(this.target);
        renderer.setClearColor(0x000000, 1);
        renderer.render(this.scene, this.camera);
        renderer.setRenderTarget(previous);
        renderer.autoClear = autoClear;
        return this.target.texture;
    }
}

// Environment/CanvasMonitor screens: emission = _EmissionColor * canvas(uv0) * LED dot mask
// (_LEDMap rgb * a, tiled _LEDScale per canvas pixel) over a dark metallic base (_Color).
// `screens` is [{ material, led, ledScale, color }] for the stage's screen materials; the
// stage shader would otherwise emit base * _EmissionColor, a white panel the bloom blows out.
export function attachCanvasMonitor(screens, texture, canvasSize) {
    let patched = 0;
    for (const { material, led, ledScale = 0.125, color = [0.16, 0.16, 0.16] } of screens) {
        if (!material?.isShaderMaterial || !material.uniforms?.gkEmissionColor || !led) continue;
        const fragment = material.fragmentShader
            .replace('void main() {', 'uniform sampler2D gkCanvas;\nuniform sampler2D gkLED;\nuniform float gkLEDTiles;\nvarying vec2 vGkScreenUv;\nvoid main() {')
            .replace(/vec3 emission = clamp\(emissionMask \* gkEmissionColor \*/,
                // glTF uv0 is V-flipped from Unity's; the canvas target keeps Unity's v.
                'vec4 gkDots = texture2D(gkLED, vGkScreenUv * gkLEDTiles);\n'
                + '    emissionMask = 1.0;\n'
                + '    vec3 emission = clamp(gkEmissionColor * texture2D(gkCanvas, vec2(vGkScreenUv.x, 1.0 - vGkScreenUv.y)).rgb * gkDots.rgb * gkDots.a *');
        if (!fragment.includes('texture2D(gkCanvas')) continue;
        material.fragmentShader = fragment;
        material.vertexShader = material.vertexShader.replace('void main() {',
            'varying vec2 vGkScreenUv;\nvoid main() {\n    vGkScreenUv = uv;');
        const ledTexture = led.clone();
        ledTexture.wrapS = ledTexture.wrapT = THREE.RepeatWrapping;
        ledTexture.minFilter = THREE.LinearMipmapLinearFilter;
        ledTexture.generateMipmaps = true;
        ledTexture.needsUpdate = true;
        material.uniforms.gkCanvas = { value: texture };
        material.uniforms.gkLED = { value: ledTexture };
        material.uniforms.gkLEDTiles = { value: canvasSize * ledScale };
        material.uniforms.gkEmission.value.set(0, 0, 0);
        const base = new THREE.Color().setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
        material.uniforms.gkBaseColor.value.set(base.r, base.g, base.b, 1);
        material.userData.gkCanvasMonitor = true;
        material.customProgramCacheKey = () => 'gakumas-live-canvas-monitor';
        material.needsUpdate = true;
        patched += 1;
    }
    return patched;
}

// Adds canvas emission to the stage's Environment/CanvasEmission meshes. The stage shader
// only emits through Environment/Default's DefMap mask, so these materials stayed dark.
export async function attachCanvasEmission(stageRoot, monitorData, baseUrl, texture) {
    const meshes = monitorData.uv2?.meshes || {};
    if (!Object.keys(meshes).length) return 0;
    const buffer = await (await fetch(baseUrl + monitorData.uv2.file)).arrayBuffer();
    let patched = 0;
    const done = new Set();
    stageRoot.traverse(object => {
        if (!object.isMesh) return;
        const baseName = String(object.name || '').replace(/_\d+$/, '');
        const entry = meshes[object.geometry?.name]
            || meshes[object.name]
            || meshes[object.parent?.name]
            || meshes[baseName];
        if (!entry) return;
        const position = object.geometry.attributes.position;
        if (!position || position.count !== entry.count) return;
        // Patched in place: these materials belong to the canvas-emission meshes only, and other
        // live code (the Deco sign animation) keeps references to their uniforms.
        const material = Array.isArray(object.material) ? object.material[0] : object.material;
        if (!material?.isShaderMaterial || !material.uniforms?.gkEmissionColor) return;
        const unityShader = material.userData?.unity?.shader;
        if (unityShader && unityShader !== (monitorData.emissionShader || 'Environment/CanvasEmission')) return;
        if (!unityShader && material.uniforms.gkEmissionColor.value?.lengthSq?.() <= 0) return;
        object.geometry.setAttribute('gkCanvasUv', new THREE.BufferAttribute(new Float32Array(buffer, entry.offset, entry.count * 2), 2));
        if (!done.has(material)) {
            const fragment = material.fragmentShader
                .replace('void main() {', 'uniform sampler2D gkCanvas;\nvarying vec2 vGkCanvasUv;\nvoid main() {')
                .replace(/vec3 emission = clamp\(emissionMask \* gkEmissionColor \*/,
                    // Environment/CanvasEmission: canvas(uv2) x emission colour, masked by DefMap G.
                    'emissionMask = gkHasDefMap > 0.5 ? max(texture2D(gkDefMap, vGkUv).g - 0.02, 0.0) : 1.0;\n'
                    + '    vec3 emission = clamp(emissionMask * gkEmissionColor * texture2D(gkCanvas, vGkCanvasUv).rgb *');
            if (!fragment.includes('texture2D(gkCanvas')) return;
            material.fragmentShader = fragment;
            material.vertexShader = material.vertexShader.replace('void main() {',
                'attribute vec2 gkCanvasUv;\nvarying vec2 vGkCanvasUv;\nvoid main() {\n    vGkCanvasUv = gkCanvasUv;');
            material.uniforms.gkCanvas = { value: texture };
            material.userData.gkCanvasEmission = true;
            material.customProgramCacheKey = () => 'gakumas-live-canvas-emission';
            material.needsUpdate = true;
            done.add(material);
        }
        patched += 1;
    });
    return patched;
}

// Environment/CanvasMonitor on a prefab mesh (the rig's materials are plain unlit): emission =
// _EmissionColor x canvas(uv0, V flipped like the stage screens) x LED dots, over a dim base.
const SCREEN_VERTEX = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SCREEN_FRAGMENT = `
uniform sampler2D gkCanvas;
uniform sampler2D gkLED;
uniform float gkLEDTiles;
uniform float gkHasLED;
uniform vec3 gkEmission;
uniform vec3 gkBase;
varying vec2 vUv;
void main() {
    vec3 canvas = texture2D(gkCanvas, vec2(vUv.x, 1.0 - vUv.y)).rgb;
    vec4 dots = gkHasLED > 0.5 ? texture2D(gkLED, vUv * gkLEDTiles) : vec4(1.0);
    vec3 color = gkEmission * canvas * dots.rgb * dots.a + gkBase;
    gl_FragColor = vec4(clamp(color, 0.0, 1000.0), 1.0);
}
`;

const toLinear = value => (value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));

export function createCanvasScreenMaterial({ texture, led, unity = {}, canvasSize = 768 }) {
    const emission = unity.colors?._EmissionColor || [1, 1, 1];
    const base = unity.colors?._Color || [0.16, 0.16, 0.16];
    let ledTexture = null;
    if (led) {
        ledTexture = led.clone();
        ledTexture.wrapS = ledTexture.wrapT = THREE.RepeatWrapping;
        ledTexture.minFilter = THREE.LinearMipmapLinearFilter;
        ledTexture.generateMipmaps = true;
        ledTexture.needsUpdate = true;
    }
    const material = new THREE.ShaderMaterial({
        name: 'canvas-monitor (prefab)',
        vertexShader: SCREEN_VERTEX,
        fragmentShader: SCREEN_FRAGMENT,
        uniforms: {
            gkCanvas: { value: texture },
            gkLED: { value: ledTexture },
            gkHasLED: { value: ledTexture ? 1 : 0 },
            gkLEDTiles: { value: canvasSize * (unity.floats?._LEDScale ?? 0.125) },
            // HDR _EmissionColor is used as is, like the stage screens' gkEmissionColor (4 for mni01).
            gkEmission: { value: new THREE.Vector3(...[0, 1, 2].map(i => emission[i] ?? 1)) },
            // Unlit stand-in for the lit base colour under dark stage lighting.
            gkBase: { value: new THREE.Vector3(...[0, 1, 2].map(i => toLinear(base[i] ?? 0.16) * 0.05)) },
        },
    });
    material.userData.outlineParameters = { visible: false, keepAlive: true };
    material.userData.gkCanvasMonitor = true;
    return material;
}

// Environment/CanvasEmission on prefab meshes (kllj-001's elevator LED rims, Geo_Light). The rig
// draws unlit dimmed albedo, so these get a small shader: albedo x base + _EmissionColor x
// canvas(uv2) x DefMap G mask (as on the stage), alpha-tested on the albedo (_ALPHATEST_ON).
const PREFAB_EMISSION_VERTEX = `
attribute vec2 gkCanvasUv;
varying vec2 vUv;
varying vec2 vCanvasUv;
void main() {
    vUv = uv;
    vCanvasUv = gkCanvasUv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const PREFAB_EMISSION_FRAGMENT = `
uniform sampler2D gkMap;
uniform sampler2D gkDefMap;
uniform sampler2D gkCanvas;
uniform float gkHasMap;
uniform float gkHasDefMap;
uniform float gkCutoff;
uniform vec3 gkBase;
uniform vec3 gkEmission;
varying vec2 vUv;
varying vec2 vCanvasUv;
void main() {
    vec4 albedo = gkHasMap > 0.5 ? texture2D(gkMap, vUv) : vec4(1.0);
    if (albedo.a < gkCutoff) discard;
    float mask = gkHasDefMap > 0.5 ? max(texture2D(gkDefMap, vUv).g - 0.02, 0.0) : 1.0;
    vec3 color = albedo.rgb * gkBase + gkEmission * texture2D(gkCanvas, vCanvasUv).rgb * mask;
    gl_FragColor = vec4(clamp(color, 0.0, 1000.0), 1.0);
}
`;

export async function attachPrefabCanvasEmission(prefabRoot, parser, monitorData, baseUrl, texture) {
    const meshes = monitorData.uv2?.meshes || {};
    if (!prefabRoot || !Object.keys(meshes).length) return 0;
    const found = [];
    prefabRoot.traverse(object => {
        const unity = object.userData?.gkSourceMaterial?.userData?.unity;
        if (!object.isMesh || unity?.shader !== 'Environment/CanvasEmission') return;
        // GLTFLoader makes repeated node / mesh names unique (Geo_Light_1, ...): use the glTF mesh.
        const meshIndex = parser?.associations?.get(object)?.meshes;
        const name = Number.isInteger(meshIndex) ? parser.json.meshes[meshIndex]?.name : object.name;
        const entry = meshes[name];
        const position = object.geometry.attributes.position;
        if (entry && position?.count === entry.count) found.push({ object, unity, entry });
    });
    if (!found.length) return 0;
    const buffer = await (await fetch(baseUrl + monitorData.uv2.file)).arrayBuffer();
    const materials = new Map();
    for (const { object, unity, entry } of found) {
        if (!object.geometry.attributes.gkCanvasUv) {
            object.geometry.setAttribute('gkCanvasUv', new THREE.BufferAttribute(new Float32Array(buffer, entry.offset, entry.count * 2), 2));
        }
        const source = object.userData.gkSourceMaterial;
        let material = materials.get(source);
        if (!material) {
            const defIndex = unity.textures?._DefMap?.texture;
            const defMap = Number.isInteger(defIndex) && parser ? await parser.getDependency('texture', defIndex).catch(() => null) : null;
            const emission = unity.colors?._EmissionColor || [1, 1, 1];
            const base = object.material?.color || new THREE.Color(0x6e6e6e);
            material = new THREE.ShaderMaterial({
                name: `${source?.name || 'canvas-emission'} (prefab canvas emission)`,
                vertexShader: PREFAB_EMISSION_VERTEX,
                fragmentShader: PREFAB_EMISSION_FRAGMENT,
                side: source?.side ?? THREE.FrontSide,
                uniforms: {
                    gkMap: { value: source?.map || null },
                    gkDefMap: { value: defMap },
                    gkCanvas: { value: texture },
                    gkHasMap: { value: source?.map ? 1 : 0 },
                    gkHasDefMap: { value: defMap ? 1 : 0 },
                    gkCutoff: { value: (unity.keywords || []).includes('_ALPHATEST_ON') ? (unity.floats?._Cutoff ?? 0.5) : 0 },
                    gkBase: { value: new THREE.Vector3(base.r, base.g, base.b) },
                    gkEmission: { value: new THREE.Vector3(...new THREE.Color().setRGB(emission[0], emission[1], emission[2], THREE.SRGBColorSpace).toArray()) },
                },
            });
            material.userData.outlineParameters = { visible: false, keepAlive: true };
            material.userData.gkCanvasEmission = true;
            materials.set(source, material);
        }
        object.material = material;
    }
    return found.length;
}
