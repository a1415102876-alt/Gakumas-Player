// Seekable Unity ParticleSystem playback for converted SCSP Lives.
//
// Data: particle-inspect.json from E:\SCSP_Live\work\export_particles.py
// (serialized ParticleSystem modules, renderer, and each renderer material in
// the stage GLB's extras.unity layout), plus stage/shaders.json for the
// materials' compiled blend state.
//
// Every particle is recomputed from its birth each frame (fixed 1/30 s steps),
// so any time can be shown at once: the player seeks and exports frame by frame.
// Randomness is a hash of (system, emission slot), so a particle is the same
// on every frame. Supported: duration/looping/start delay, rate and bursts
// (cycles, intervals), shapes (sphere, hemisphere, cone, box, circle, edge,
// donut), start lifetime/speed/size(3D)/rotation(3D)/colour/gravity,
// colour/size/rotation over lifetime, velocity and force over lifetime, speed
// limit with dampen and drag, texture sheet animation, birth and death
// sub-emitters, trails, and billboard / stretched / horizontal / vertical /
// mesh rendering. Not simulated: noise, collision, inherit velocity, lights.
import * as THREE from './vendor/three/build/three.module.js';
import { particleActivationWindows } from './live-stage-particles.js?v=20261123-particle-sim-v1';
import { isShown, LAYER_FRONT, LAYER_STAGE } from './live-stage-rig.js?v=20261123-stage-rig-v6';

const STEP = 1 / 30;
const MAX_STEPS = 600;
const PARTICLE_BUDGET = 9000; // per frame, all systems
const SHAPE = { SPHERE: 0, SPHERE_SHELL: 1, HEMISPHERE: 2, HEMISPHERE_SHELL: 3, CONE: 4, BOX: 5, MESH: 6, CONE_SHELL: 7,
    CONE_VOLUME: 8, CONE_VOLUME_SHELL: 9, CIRCLE: 10, CIRCLE_EDGE: 11, EDGE: 12, MESH_RENDERER: 13, SKINNED: 14,
    BOX_SHELL: 15, BOX_EDGE: 16, DONUT: 17, RECTANGLE: 18 };
const RENDER = { BILLBOARD: 0, STRETCHED: 1, HORIZONTAL: 2, VERTICAL: 3, MESH: 4, NONE: 5 };
const SUB = { BIRTH: 0, COLLISION: 1, DEATH: 2 };
const GAMMA_GLSL = `
vec3 gkToGamma(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 gkToLinear(vec3 c) { c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }`;
const FACTOR = {
    0: THREE.ZeroFactor, 1: THREE.OneFactor, 2: THREE.DstColorFactor, 3: THREE.SrcColorFactor, 4: THREE.OneMinusDstColorFactor,
    5: THREE.SrcAlphaFactor, 6: THREE.OneMinusSrcColorFactor, 7: THREE.DstAlphaFactor, 8: THREE.OneMinusDstAlphaFactor,
    9: THREE.SrcAlphaSaturateFactor, 10: THREE.OneMinusSrcAlphaFactor,
};

// --- Deterministic random numbers --------------------------------------------
function hash32(a, b) {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
    return h >>> 0;
}
function hashString(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
}
/** A small seeded generator: next() in [0, 1). */
function random(seed) {
    let state = seed >>> 0 || 1;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// --- Unity curves and gradients ------------------------------------------------
/** AnimationCurve keys [{time, value, inSlope, outSlope}] (Hermite). */
export function evalAnimationCurve(keys, t) {
    if (!keys?.length) return 0;
    if (t <= keys[0].time) return keys[0].value;
    const last = keys[keys.length - 1];
    if (t >= last.time) return last.value;
    let i = 1;
    while (i < keys.length - 1 && keys[i].time < t) i++;
    const a = keys[i - 1], b = keys[i];
    const dt = b.time - a.time || 1e-6;
    const out = Number(a.outSlope), inn = Number(b.inSlope);
    if (!Number.isFinite(out) || !Number.isFinite(inn)) return a.value;
    const s = (t - a.time) / dt, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * a.value + (s3 - 2 * s2 + s) * out * dt + (-2 * s3 + 3 * s2) * b.value + (s3 - s2) * inn * dt;
}

/** MinMaxCurve at normalized time `t` with random fraction `r`. */
export function evalMinMax(curve, t = 0, r = 0, fallback = 0) {
    if (!curve) return fallback;
    const scalar = Number.isFinite(Number(curve.scalar)) ? Number(curve.scalar) : fallback;
    const minScalar = Number.isFinite(Number(curve.minScalar)) ? Number(curve.minScalar) : scalar;
    switch (curve.minMaxState) {
        case 1: return scalar * (curve.maxCurve?.m_Curve?.length ? evalAnimationCurve(curve.maxCurve.m_Curve, t) : 1);
        case 2: return minScalar + (scalar - minScalar) * r;
        case 3: {
            const hi = scalar * (curve.maxCurve?.m_Curve?.length ? evalAnimationCurve(curve.maxCurve.m_Curve, t) : 1);
            const lo = scalar * (curve.minCurve?.m_Curve?.length ? evalAnimationCurve(curve.minCurve.m_Curve, t) : 1);
            return lo + (hi - lo) * r;
        }
        default: return scalar;
    }
}

const colorOf = c => [Number(c?.r ?? 1), Number(c?.g ?? 1), Number(c?.b ?? 1), Number(c?.a ?? 1)];

/** Unity Gradient (key0..7, ctime/atime in 0..65535) at `t`: [r, g, b, a]. */
export function evalGradient(gradient, t) {
    if (!gradient) return [1, 1, 1, 1];
    const fixed = gradient.m_Mode === 1;
    const sample = (count, timeKey, channel) => {
        const n = Math.max(1, Math.min(8, Number(gradient[count]) || 1));
        const keys = Array.from({ length: n }, (_, i) => ({ time: (Number(gradient[`${timeKey}${i}`]) || 0) / 65535, value: gradient[`key${i}`] }));
        if (t <= keys[0].time) return channel(keys[0].value);
        for (let i = 1; i < keys.length; i++) {
            if (t <= keys[i].time) {
                if (fixed) return channel(keys[i].value);
                const span = keys[i].time - keys[i - 1].time || 1e-6;
                const s = (t - keys[i - 1].time) / span;
                return channel(keys[i - 1].value) * (1 - s) + channel(keys[i].value) * s;
            }
        }
        return channel(keys[keys.length - 1].value);
    };
    return [
        sample('m_NumColorKeys', 'ctime', c => Number(c?.r ?? 1)),
        sample('m_NumColorKeys', 'ctime', c => Number(c?.g ?? 1)),
        sample('m_NumColorKeys', 'ctime', c => Number(c?.b ?? 1)),
        sample('m_NumAlphaKeys', 'atime', c => Number(c?.a ?? 1)),
    ];
}

/** MinMaxGradient at `t` with random fraction `r`. */
export function evalMinMaxGradient(g, t = 0, r = 0) {
    if (!g) return [1, 1, 1, 1];
    switch (g.minMaxState) {
        case 1: return evalGradient(g.maxGradient, t);
        case 2: { const a = colorOf(g.minColor), b = colorOf(g.maxColor); return a.map((v, i) => v + (b[i] - v) * r); }
        case 3: { const a = evalGradient(g.minGradient, t), b = evalGradient(g.maxGradient, t); return a.map((v, i) => v + (b[i] - v) * r); }
        case 4: return evalGradient(g.maxGradient, r);
        default: return colorOf(g.maxColor);
    }
}

// --- System definitions ------------------------------------------------------------
function enabled(module) { return module && module.enabled === 1 ? module : null; }

function systemDef(row) {
    const d = row.data;
    const main = d.InitialModule || {};
    const emission = enabled(d.EmissionModule);
    const life = main.startLifetime;
    const lifeMax = Math.max(0.001, Math.max(Number(life?.scalar) || 0, life?.minMaxState >= 2 ? Number(life?.minScalar) || 0 : 0));
    const renderer = row.renderer || {};
    return {
        row,
        id: row.id,
        duration: Math.max(0.001, Number(d.lengthInSec) || 5),
        looping: d.looping === 1,
        speedScale: Number(d.simulationSpeed) || 1,
        // Simulation space (serialized as moveWithTransform): 1 = world, the
        // particles stay where they were emitted while the emitter moves on
        // (nightp's hand trail drawing the star).
        worldSpace: Number(d.moveWithTransform) === 1,
        delay: evalMinMax(d.startDelay, 0, 0, 0),
        main,
        lifeMax,
        maxParticles: Math.max(1, Number(main.maxNumParticles) || 1000),
        emission,
        shape: enabled(d.ShapeModule),
        color: enabled(d.ColorModule),
        size: enabled(d.SizeModule),
        rotation: enabled(d.RotationModule),
        velocity: enabled(d.VelocityModule),
        force: enabled(d.ForceModule),
        clamp: enabled(d.ClampVelocityModule),
        uv: enabled(d.UVModule),
        trail: enabled(d.TrailModule),
        subs: (enabled(d.SubModule)?.subEmitters || []).map(entry => ({
            id: entry.emitter?.fileID, type: Number(entry.type) || 0, probability: entry.emitProbability ?? 1,
        })).filter(entry => entry.id),
        // nothing to draw without a renderer or a particle material (slot 0)
        renderMode: renderer.m_Enabled && row.materials?.[0] ? Number(renderer.m_RenderMode) || 0 : RENDER.NONE,
        lengthScale: Number(renderer.m_LengthScale) || 2,
        velocityScale: Number(renderer.m_VelocityScale) || 0,
        materials: row.materials || [],
    };
}

/** Emission slots alive at system time `tau`: [{birth, key}]. */
function emissions(def, tau, out, lookback = def.lifeMax) {
    const emitEnd = def.looping ? Infinity : def.duration;
    // Parents born this long ago may still matter: their own life, plus what
    // their sub-emitters leave behind (the star trail's sparkles outlive the
    // 0.5 s trail particles that emit them).
    const from = tau - lookback;
    const em = def.emission;
    if (!em || tau < 0) return out;
    const rate = Math.max(0, evalMinMax(em.rateOverTime, 0, 0.5, 0));
    if (rate > 0) {
        const first = Math.max(0, Math.ceil(from * rate));
        const last = Math.floor(Math.min(tau, emitEnd) * rate);
        for (let k = Math.max(first, last - def.maxParticles); k <= last; k++) out.push({ birth: k / rate, key: k * 2 });
    }
    (em.m_Bursts || []).forEach((burst, bi) => {
        const interval = Math.max(0.01, Number(burst.repeatInterval) || 0.01);
        const cycles = Number(burst.cycleCount) || 0;
        const loops = def.looping ? [Math.max(0, Math.floor(from / def.duration)), Math.floor(tau / def.duration)] : [0, 0];
        for (let loop = loops[0]; loop <= loops[1]; loop++) {
            const base = loop * def.duration + (Number(burst.time) || 0);
            const maxCycles = cycles > 0 ? cycles : (def.looping ? Math.ceil(def.duration / interval) : 1);
            const c0 = Math.max(0, Math.floor((from - base) / interval));
            for (let c = c0; c < maxCycles; c++) {
                const time = base + c * interval;
                if (time > tau || time > emitEnd + loop * def.duration) break;
                if (time < from) continue;
                const keyBase = hash32(bi * 7919 + loop, c);
                const pick = random(keyBase);
                if (pick() > (burst.probability ?? 1)) continue;
                const count = Math.max(0, Math.round(evalMinMax(burst.countCurve, 0, pick(), 0)));
                for (let i = 0; i < Math.min(count, def.maxParticles); i++) out.push({ birth: time, key: (hash32(keyBase, i) | 1) });
            }
        }
    });
    return out;
}

/** Shape emission: position and direction in emitter space (Unity axes). */
function shapeSample(shape, rnd, p, v) {
    if (!shape) { p.set(0, 0, 0); v.set(0, 0, 1); return; }
    const radius = Number(shape.radius?.value ?? shape.radius ?? 1) || 0;
    const thickness = Math.min(1, Math.max(0, Number(shape.radiusThickness ?? 1)));
    const arc = THREE.MathUtils.degToRad(Number(shape.arc?.value ?? shape.arc ?? 360) || 360);
    const shell = r => radius * (1 - thickness * (1 - r));
    switch (shape.type) {
        case SHAPE.SPHERE: case SHAPE.SPHERE_SHELL: case SHAPE.HEMISPHERE: case SHAPE.HEMISPHERE_SHELL: {
            const z = 2 * rnd() - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - z * z);
            v.set(s * Math.cos(a), s * Math.sin(a), z);
            if (shape.type >= SHAPE.HEMISPHERE) v.z = Math.abs(v.z);
            p.copy(v).multiplyScalar(shape.type === SHAPE.SPHERE_SHELL || shape.type === SHAPE.HEMISPHERE_SHELL ? radius : shell(Math.cbrt(rnd())));
            break;
        }
        case SHAPE.CONE: case SHAPE.CONE_SHELL: case SHAPE.CONE_VOLUME: case SHAPE.CONE_VOLUME_SHELL: {
            const angle = THREE.MathUtils.degToRad(Math.min(89.9, Number(shape.angle) || 0));
            const a = rnd() * arc, f = shape.type === SHAPE.CONE_SHELL ? 1 : Math.sqrt(1 - thickness * (1 - rnd()));
            const x = Math.cos(a) * f, y = Math.sin(a) * f;
            p.set(x * radius, y * radius, 0);
            v.set(x * Math.sin(angle), y * Math.sin(angle), Math.cos(angle)).normalize();
            if (shape.type >= SHAPE.CONE_VOLUME) p.addScaledVector(v, rnd() * (Number(shape.length) || 0));
            break;
        }
        case SHAPE.BOX: case SHAPE.BOX_SHELL: case SHAPE.BOX_EDGE:
            p.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
            v.set(0, 0, 1);
            break;
        case SHAPE.CIRCLE: case SHAPE.CIRCLE_EDGE: {
            const a = rnd() * arc, f = shape.type === SHAPE.CIRCLE_EDGE ? 1 : Math.sqrt(1 - thickness * (1 - rnd()));
            v.set(Math.cos(a), Math.sin(a), 0);
            p.copy(v).multiplyScalar(radius * f);
            break;
        }
        case SHAPE.EDGE:
            p.set((rnd() * 2 - 1) * radius, 0, 0);
            v.set(0, 1, 0);
            break;
        case SHAPE.DONUT: {
            const a = rnd() * arc, b = rnd() * Math.PI * 2, donut = Number(shape.donutRadius) || 0.2;
            const ring = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
            v.set(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b));
            p.copy(ring).multiplyScalar(radius).addScaledVector(v, donut * Math.sqrt(rnd()));
            break;
        }
        case SHAPE.RECTANGLE:
            p.set(rnd() - 0.5, rnd() - 0.5, 0);
            v.set(0, 0, 1);
            break;
        default: { // mesh-based shapes: a small sphere stands in
            const z = 2 * rnd() - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - z * z);
            v.set(s * Math.cos(a), s * Math.sin(a), z);
            p.copy(v).multiplyScalar(radius * 0.5);
        }
    }
    const scale = shape.m_Scale || { x: 1, y: 1, z: 1 };
    p.multiply(new THREE.Vector3(Number(scale.x) || 0, Number(scale.y) || 0, Number(scale.z) || 0));
    const rot = shape.m_Rotation || {};
    if (rot.x || rot.y || rot.z) {
        const e = new THREE.Euler(THREE.MathUtils.degToRad(rot.x || 0), THREE.MathUtils.degToRad(rot.y || 0), THREE.MathUtils.degToRad(rot.z || 0), 'YXZ');
        p.applyEuler(e); v.applyEuler(e);
    }
    const pos = shape.m_Position || {};
    p.x += Number(pos.x) || 0; p.y += Number(pos.y) || 0; p.z += Number(pos.z) || 0;
    const randomDir = Number(shape.randomDirectionAmount) || 0;
    if (randomDir > 0) {
        const z = 2 * rnd() - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - z * z);
        v.lerp(new THREE.Vector3(s * Math.cos(a), s * Math.sin(a), z), randomDir).normalize();
    }
}

// Scratch vectors (Unity space: the emitter's local frame, metres).
const tmpP = new THREE.Vector3();
const tmpV = new THREE.Vector3();
const tmpA = new THREE.Vector3();

/**
 * One particle at `age`: integrates from birth. `gravity` is the emitter-local
 * gravity vector (m/s^2). Returns null when dead. `history` (optional) receives
 * positions at each step for trails and birth sub-emitters.
 */
function simulate(def, key, seed, age, origin, gravity, history = null) {
    const rnd = random(hash32(seed, key));
    const main = def.main;
    const lifetime = Math.max(0.001, evalMinMax(main.startLifetime, 0, rnd(), 1));
    if (age < 0 || age >= lifetime) return null;
    const speed0 = evalMinMax(main.startSpeed, 0, rnd(), 0);
    const r3 = rnd();
    const size = main.size3D === 1
        ? [evalMinMax(main.startSize, 0, r3, 1), evalMinMax(main.startSizeY, 0, r3, 1), evalMinMax(main.startSizeZ, 0, r3, 1)]
        : [evalMinMax(main.startSize, 0, r3, 1)];
    const rotZ = evalMinMax(main.startRotation, 0, rnd(), 0);
    const rot3 = main.rotation3D === 1 ? [evalMinMax(main.startRotationX, 0, rnd(), 0), evalMinMax(main.startRotationY, 0, rnd(), 0), rotZ] : null;
    const color0 = evalMinMaxGradient(main.startColor, 0, rnd());
    const g = evalMinMax(main.gravityModifier, 0, rnd(), 0) * 9.81;
    const rColor = rnd(), rSize = rnd(), rRot = rnd(), rVel = rnd(), rClamp = rnd(), rFrame = rnd();
    shapeSample(def.shape, rnd, tmpP, tmpV);
    const p = tmpP.clone().add(origin);
    const v = tmpV.clone().multiplyScalar(speed0);
    const offset = new THREE.Vector3(); // velocity-over-lifetime displacement
    const steps = Math.min(MAX_STEPS, Math.floor(age / STEP));
    const rest = age - steps * STEP;
    const clamp = def.clamp;
    const advance = (dt, t0) => {
        const phase = t0 / lifetime;
        if (g) v.addScaledVector(gravity, g * dt);
        if (def.force) {
            tmpA.set(evalMinMax(def.force.x, phase, rVel, 0), evalMinMax(def.force.y, phase, rVel, 0), evalMinMax(def.force.z, phase, rVel, 0));
            v.addScaledVector(tmpA, dt);
        }
        if (clamp) {
            const limit = evalMinMax(clamp.magnitude, phase, rClamp, Infinity);
            const speed = v.length();
            if (speed > limit) {
                const dampen = Math.min(1, Math.max(0, Number(clamp.dampen) || 0));
                const keep = Math.pow(1 - dampen, dt * 30); // Unity's dampen is per frame; normalized to 30 fps
                v.multiplyScalar((limit + (speed - limit) * keep) / speed);
            }
            const drag = evalMinMax(clamp.drag, phase, rClamp, 0);
            if (drag > 0) v.multiplyScalar(Math.max(0, 1 - drag * dt));
        }
        p.addScaledVector(v, dt);
        if (def.velocity) {
            tmpA.set(evalMinMax(def.velocity.x, phase, rVel, 0), evalMinMax(def.velocity.y, phase, rVel, 0), evalMinMax(def.velocity.z, phase, rVel, 0));
            offset.addScaledVector(tmpA, dt);
        }
    };
    if (history) history.push(p.clone());
    for (let i = 0; i < steps; i++) {
        advance(STEP, i * STEP);
        if (history) history.push(p.clone().add(offset));
    }
    if (rest > 0) advance(rest, steps * STEP);
    const phase = age / lifetime;
    const color = def.color ? evalMinMaxGradient(def.color.gradient, phase, rColor).map((c, i) => c * color0[i]) : color0;
    let sizeScale = def.size ? evalMinMax(def.size.curve, phase, rSize, 1) : 1;
    const sizes = size.length === 3
        ? [size[0] * sizeScale, size[1] * (def.size?.separateAxes ? evalMinMax(def.size.y, phase, rSize, 1) : sizeScale), size[2] * (def.size?.separateAxes ? evalMinMax(def.size.z, phase, rSize, 1) : sizeScale)]
        : [size[0] * sizeScale, size[0] * sizeScale, size[0] * sizeScale];
    let spin = rotZ;
    if (def.rotation) spin += evalMinMax(def.rotation.curve, phase, rRot, 0) * age; // radians/s, averaged
    let frame = 0;
    if (def.uv) {
        const tiles = (Number(def.uv.tilesX) || 1) * (Number(def.uv.tilesY) || 1);
        const cycles = Number(def.uv.cycles) || 1;
        const f = evalMinMax(def.uv.frameOverTime, phase, rFrame, 0);
        frame = Math.floor(((f * cycles) % 1) * tiles + evalMinMax(def.uv.startFrame, 0, rFrame, 0)) % tiles;
    }
    return { position: p.add(offset), velocity: v, age, lifetime, phase, color, sizes, spin, rot3, frame };
}

// --- Materials -------------------------------------------------------------------
const textureLoader = new THREE.TextureLoader();
const textures = new Map();
/**
 * Particle textures clamp unless the material tiles or scrolls them: a sprite
 * sampled with repeat bleeds its opposite edge into the quad's border, the
 * hard square edges around firework glows.
 */
// Unity TextureWrapMode: 0 repeat, 1 clamp, 2 mirror, 3 mirror once.
const WRAP = { 0: THREE.RepeatWrapping, 1: THREE.ClampToEdgeWrapping, 2: THREE.MirroredRepeatWrapping, 3: THREE.MirroredRepeatWrapping };
let wrapModes = {};
function loadTexture(base, uri, repeat = false) {
    if (!uri) return null;
    // The texture's own import wrap (stage/texture-wrap.json) when known.
    const known = wrapModes[uri];
    const key = `${uri}|${known ? known.join(',') : repeat ? 'repeat' : 'clamp'}`;
    if (!textures.has(key)) {
        const tex = typeof document === 'undefined' ? new THREE.Texture() : textureLoader.load(base + uri);
        tex.colorSpace = THREE.SRGBColorSpace;
        const fallback = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.wrapS = known ? WRAP[known[0]] ?? fallback : fallback;
        tex.wrapT = known ? WRAP[known[1]] ?? fallback : fallback;
        textures.set(key, tex);
    }
    return textures.get(key);
}
const tiles = (st, scroll = 0) => Boolean(scroll) || (Array.isArray(st) && (Math.abs(st[0]) > 1.001 || Math.abs(st[1]) > 1.001 || st[2] || st[3]));

const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
WHITE.needsUpdate = true;

/** Blend factors of a particle material: compiled pass state first, then its properties. */
function particleBlend(info, shaders) {
    const pass = shaders?.[info?.shader]?.passes?.find(p => p.main);
    const floats = info?.floats || {};
    const read = value => (typeof value === 'string' ? floats[value] : value);
    let src = pass ? read(pass.blend?.src) : undefined;
    let dst = pass ? read(pass.blend?.dst) : undefined;
    if (!Number.isFinite(src) || !Number.isFinite(dst)) {
        src = floats._BlendSrc ?? floats._SrcBlend ?? 5;
        dst = floats._BlendDst ?? floats._DstBlend ?? 1;
    }
    return { src, dst };
}

/**
 * One material for a system's particles (vertex colour per instance).
 * Shaders: Prism/Mobile/Particles/Additive (texture x colour),
 * Texture_Add_Scroll_Custom (texture x colour x _LightTex x _Intensity, scrolled),
 * AllinOne (main texture x _Color x colour; its full layering is not replayed).
 * Gamma-space maths, as the game composes.
 */
function particleMaterial(info, base, shaders, time) {
    const floats = info?.floats || {};
    const colors = info?.colors || {};
    const shader = info?.shader || '';
    const main = info?.texs?._MainTex;
    const light = info?.texs?._LightTex;
    const tint = colors._TintColor || colors._Color || [1, 1, 1, 1];
    const scroll = /Texture_Add_Scroll/.test(shader);
    const allinone = /AllinOne/.test(shader);
    const blend = particleBlend(info, shaders);
    const st = main?.st || [1, 1, 0, 0];
    // AllinOne: a mask texture cuts alpha (soft smoke and splash shapes).
    const mask = allinone && floats._MaskSwitch === 1 ? info?.texs?._MaskTex : null;
    // Additive light: premultiplied here (blend One, One) so alpha is free to
    // carry coverage. Layers drawn in front of the idols are composited as
    // premultiplied images through a grading pass that un-premultiplies; with
    // alpha 0 the sparkles held before the lens vanished there.
    const additive = blend.dst === 1;
    const sourceAlpha = (FACTOR[blend.src] ?? THREE.SrcAlphaFactor) === THREE.SrcAlphaFactor;
    const material = new THREE.ShaderMaterial({
        defines: additive ? { GK_ADDITIVE: 1, GK_SOURCE_ALPHA: sourceAlpha ? 1 : 0 } : {},
        uniforms: {
            map: { value: loadTexture(base, main?.uri, tiles(main?.st, scroll && floats._SpeedM)) || WHITE },
            lightMap: { value: loadTexture(base, light?.uri, tiles(light?.st, scroll && floats._SpeedL)) || WHITE },
            tint: { value: new THREE.Vector4(...tint) },
            mainST: { value: new THREE.Vector4(...st) },
            speed: { value: new THREE.Vector2(scroll ? floats._SpeedM || 0 : 0, scroll ? floats._SpeedL || 0 : 0) },
            intensity: { value: scroll ? floats._Intensity ?? 1 : (allinone ? floats._Alpha ?? 1 : 1) },
            mainAlpha: { value: allinone ? floats._MainAlpha ?? 1 : 1 },
            maskMap: { value: loadTexture(base, mask?.uri, tiles(mask?.st)) || WHITE },
            maskST: { value: new THREE.Vector4(...(mask?.st || [1, 1, 0, 0])) },
            time,
        },
        vertexShader: `
attribute vec4 gkColor;
attribute vec4 gkUvRect;
varying vec2 vUv;
varying vec4 vColor;
void main() {
    vUv = uv * gkUvRect.xy + gkUvRect.zw;
    vColor = gkColor;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`,
        fragmentShader: `
uniform sampler2D map;
uniform sampler2D lightMap;
uniform vec4 tint;
uniform vec4 mainST;
uniform vec2 speed;
uniform float intensity;
uniform float mainAlpha;
uniform sampler2D maskMap;
uniform vec4 maskST;
uniform float time;
varying vec2 vUv;
varying vec4 vColor;
${GAMMA_GLSL}
void main() {
    vec2 uv = vUv * mainST.xy + mainST.zw + vec2(time * speed.x, 0.0);
    vec4 tex = texture2D(map, uv);
    vec3 rgb = gkToGamma(tex.rgb) * vColor.rgb * gkToGamma(tint.rgb);
    rgb *= gkToGamma(texture2D(lightMap, vUv + vec2(time * speed.y, 0.0)).rgb) * intensity;
    vec4 maskSample = texture2D(maskMap, vUv * maskST.xy + maskST.zw);
    float a = tex.a * vColor.a * tint.a * mainAlpha * maskSample.r * maskSample.a;
#ifdef GK_ADDITIVE
    vec3 lin = gkToLinear(rgb) * (GK_SOURCE_ALPHA == 1 ? a : 1.0);
    gl_FragColor = vec4(lin, clamp(max(max(lin.r, lin.g), lin.b), 0.0, 1.0));
#else
    gl_FragColor = vec4(gkToLinear(rgb), a);
#endif
}`,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: additive ? THREE.OneFactor : FACTOR[blend.src] ?? THREE.SrcAlphaFactor,
        blendDst: FACTOR[blend.dst] ?? THREE.OneFactor,
        // composited as a premultiplied layer: additive light adds its coverage
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
        toneMapped: false,
    });
    return material;
}

// --- Renderers -------------------------------------------------------------------
class InstanceBatch {
    constructor(geometry, material, capacity, layers) {
        this.capacity = capacity;
        const geo = geometry.clone();
        this.colors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        this.uvRects = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4).fill(0), 4);
        for (let i = 0; i < capacity; i++) this.uvRects.setXYZW(i, 1, 1, 0, 0);
        this.colors.setUsage(THREE.DynamicDrawUsage);
        this.uvRects.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('gkColor', this.colors);
        geo.setAttribute('gkUvRect', this.uvRects);
        this.mesh = new THREE.InstancedMesh(geo, material, capacity);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.frustumCulled = false;
        this.mesh.count = 0;
        this.mesh.renderOrder = 3000;
        this.mesh.layers.mask = layers;
        this.count = 0;
    }

    begin() { this.count = 0; }

    push(matrix, color, uvRect) {
        if (this.count >= this.capacity) return false;
        this.mesh.setMatrixAt(this.count, matrix);
        this.colors.setXYZW(this.count, color[0], color[1], color[2], color[3]);
        if (uvRect) this.uvRects.setXYZW(this.count, uvRect[0], uvRect[1], uvRect[2], uvRect[3]);
        else this.uvRects.setXYZW(this.count, 1, 1, 0, 0);
        this.count += 1;
        return true;
    }

    end() {
        this.mesh.count = this.count;
        this.mesh.instanceMatrix.needsUpdate = true;
        this.colors.needsUpdate = true;
        this.uvRects.needsUpdate = true;
        this.mesh.visible = this.count > 0;
    }
}

/** Camera-facing ribbons for particle trails, rebuilt each frame. */
class TrailBatch {
    constructor(material, capacity, layers) {
        this.capacity = capacity; // vertices
        const geo = new THREE.BufferGeometry();
        this.position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
        this.color = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
        this.uvs = new THREE.BufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage);
        this.index = new THREE.BufferAttribute(new Uint32Array(capacity * 3), 1).setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('position', this.position);
        geo.setAttribute('gkColor', this.color);
        geo.setAttribute('uv', this.uvs);
        geo.setIndex(this.index);
        // The particle material expects instancing; trails use a plain variant.
        const trailMaterial = material.clone();
        trailMaterial.vertexShader = `
attribute vec4 gkColor;
varying vec2 vUv;
varying vec4 vColor;
void main() { vUv = uv; vColor = gkColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
        trailMaterial.uniforms = material.uniforms;
        this.mesh = new THREE.Mesh(geo, trailMaterial);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 3000;
        this.mesh.layers.mask = layers;
        this.vertices = 0;
        this.indices = 0;
    }

    begin() { this.vertices = 0; this.indices = 0; }

    /** points: Vector3[] head last; widths/colors per point; toCamera: emitter-space camera position. */
    strip(points, widths, colors, cameraLocal) {
        const n = points.length;
        if (n < 2 || this.vertices + n * 2 > this.capacity || (this.indices + (n - 1) * 6) > this.capacity * 3) return;
        const side = new THREE.Vector3(), tangent = new THREE.Vector3(), view = new THREE.Vector3();
        const start = this.vertices;
        for (let i = 0; i < n; i++) {
            const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
            tangent.subVectors(b, a);
            view.subVectors(cameraLocal, points[i]);
            side.crossVectors(tangent, view);
            const len = side.length();
            if (len > 1e-8) side.multiplyScalar(widths[i] * 0.5 / len); else side.set(0, 0, 0);
            for (let s = -1; s <= 1; s += 2) {
                const v = this.vertices++;
                this.position.setXYZ(v, points[i].x + side.x * s, points[i].y + side.y * s, points[i].z + side.z * s);
                const c = colors[i];
                this.color.setXYZW(v, c[0], c[1], c[2], c[3]);
                this.uvs.setXY(v, i / (n - 1), s < 0 ? 0 : 1);
            }
        }
        for (let i = 0; i < n - 1; i++) {
            const a = start + i * 2;
            this.index.setX(this.indices++, a); this.index.setX(this.indices++, a + 1); this.index.setX(this.indices++, a + 2);
            this.index.setX(this.indices++, a + 1); this.index.setX(this.indices++, a + 3); this.index.setX(this.indices++, a + 2);
        }
    }

    end() {
        this.mesh.geometry.setDrawRange(0, this.indices);
        this.position.needsUpdate = this.color.needsUpdate = this.uvs.needsUpdate = this.index.needsUpdate = true;
        this.mesh.visible = this.indices > 0;
    }
}

const QUAD = new THREE.PlaneGeometry(1, 1);

// --- The player-facing system ------------------------------------------------
export class LiveParticleSim {
    /** Rows from particle-inspect.json; null when the export predates material records. */
    static async load(timeline, camera, base, unit, { shaders = null, duration = 0, wrap = null } = {}) {
        wrapModes = wrap || {};
        const response = await fetch(base + 'particle-inspect.json');
        if (!response.ok) throw new Error(`particle-inspect.json (HTTP ${response.status})`);
        const rows = await response.json();
        if (!rows.some(row => Array.isArray(row.materials))) return null;
        return new LiveParticleSim(timeline, camera, rows, base, unit, shaders, duration);
    }

    constructor(timeline, camera, rows, base, unit, shaders, duration = 0) {
        this.timeline = timeline;
        this.camera = camera;
        this.unit = unit;
        this.time = { value: 0 };
        this.visible = false;
        this.defs = new Map(rows.map(row => [row.id, systemDef(row)]));
        const subIds = new Set([...this.defs.values()].flatMap(def => def.subs.map(sub => sub.id)));
        this.systems = [];
        this.stats = { systems: 0, sub: subIds.size, missingNodes: 0, mesh: 0, trails: 0 };
        for (const def of this.defs.values()) {
            def.seed = hashString(`${def.id}`);
            // Render batches belong to each definition (subs draw in their owner's space).
            def.batches = new Map();
        }
        for (const def of this.defs.values()) {
            if (subIds.has(def.id)) continue;
            const node = timeline.nodeByGo.get(def.row.go);
            if (!node) { this.stats.missingNodes += 1; continue; }
            const system = { def, node, windows: particleActivationWindows(timeline, node), group: new THREE.Group() };
            system.group.layers.mask = node.layers.mask;
            node.add(system.group);
            this.prepare(system, def, base, shaders);
            this.systems.push(system);
            this.stats.systems += 1;
        }
        if (duration > 0) this.sampleWindows(duration);
        this.matrix = new THREE.Matrix4();
        this.quat = new THREE.Quaternion();
        this.inverse = new THREE.Matrix4();
        this.cameraLocal = new THREE.Vector3();
        this.gravityLocal = new THREE.Vector3();
        this.scale = new THREE.Vector3();
    }

    /** Batches for `def` and its sub-emitters, inside `system.group`. */
    prepare(system, def, base, shaders, depth = 0) {
        if (depth > 3 || def.batches.has(system)) return;
        const layers = system.node.layers.mask;
        const entry = {};
        // Mesh particles draw the system's own particle mesh (the converter puts it
        // on the system's node; sub-emitters have theirs too), at its start size.
        const meshNode = def.renderMode === RENDER.MESH ? this.timeline.nodeByGo.get(def.row.go) : null;
        if (meshNode?.isMesh && !meshNode.userData.gkParticleMeshMaterial) {
            meshNode.userData.gkParticleMeshMaterial = meshNode.material;
            meshNode.material = meshNode.material.clone();
            meshNode.material.visible = false; // drawn per particle instead
            this.stats.mesh += 1;
        }
        if (def.renderMode !== RENDER.NONE && (def.renderMode !== RENDER.MESH || meshNode?.isMesh)) {
            const material = particleMaterial(def.materials[0], base, shaders, this.time);
            const geometry = def.renderMode === RENDER.MESH ? meshNode.geometry : QUAD;
            entry.particles = new InstanceBatch(geometry, material, Math.min(4096, def.maxParticles * (depth ? 16 : 1) + 8), layers);
            system.group.add(entry.particles.mesh);
        }
        if (def.trail && def.materials[1]) {
            const material = particleMaterial(def.materials[1], base, shaders, this.time);
            entry.trails = new TrailBatch(material, 60000, layers);
            system.group.add(entry.trails.mesh);
            this.stats.trails += 1;
        }
        def.batches.set(system, entry);
        for (const sub of def.subs) {
            const child = this.defs.get(sub.id);
            if (child) this.prepare(system, child, base, shaders, depth + 1);
        }
    }

    /**
     * When each emitter is shown. Effects are switched on by activation tracks
     * and by m_IsActive curves inside animation clips (the fireworks); Unity
     * restarts a system each time its GameObject turns on. The timeline is
     * stepped through once at 30 Hz and every shown span becomes a window.
     */
    sampleWindows(duration) {
        const spans = this.systems.map(() => []);
        const open = this.systems.map(() => null);
        const step = 1 / 30;
        for (let t = 0; t <= duration + step; t += step) {
            this.timeline.apply(t);
            this.systems.forEach((system, i) => {
                const shown = isShown(system.node);
                if (shown && open[i] == null) open[i] = t;
                if (!shown && open[i] != null) { spans[i].push({ start: open[i], end: t }); open[i] = null; }
            });
        }
        this.systems.forEach((system, i) => {
            if (open[i] != null) spans[i].push({ start: open[i], end: Infinity });
            system.windows = spans[i];
        });
        this.timeline.apply(0);
    }

    reset() {}

    /**
     * Idols are composited as separate layers, so a system is drawn over them
     * when its emitter is nearer the camera than the nearest idol (the hand
     * trail drawing the star, sparkles held in front of the lens), as the
     * stage rig splits stage meshes. Returns how many systems went in front.
     */
    classifyLayers(camera, nearDepth, { attached = null, margin = 0 } = {}) {
        const position = new THREE.Vector3();
        const cameraPosition = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
        const forward = camera.getWorldDirection(new THREE.Vector3());
        let front = 0;
        for (const system of this.systems) {
            const stageMask = (1 << LAYER_STAGE) | (1 << LAYER_FRONT);
            if (system.baseMask == null) system.baseMask = system.group.layers.mask;
            if ((system.baseMask & ~stageMask) !== 0) continue; // overlay and other layers stay
            const depth = position.setFromMatrixPosition(system.node.matrixWorld).sub(cameraPosition).dot(forward);
            // Emitters on an idol (a hand drawing the star) are in front of her
            // body but within the margin kept for stage meshes; judge them
            // against the idol herself.
            const limit = nearDepth + (attached?.has(system.node) ? margin : 0);
            const layer = Number.isFinite(nearDepth) && depth > 0 && depth < limit ? LAYER_FRONT : LAYER_STAGE;
            if (system.layer !== layer) {
                system.layer = layer;
                system.group.traverse(object => object.layers.set(layer));
            }
            if (layer === LAYER_FRONT && system.group.children.some(child => child.visible && (child.count ?? 1) > 0)) front += 1;
        }
        return front;
    }

    update(time) {
        this.time.value = time;
        this.visible = false;
        this.budget = PARTICLE_BUDGET;
        this.camera.updateMatrixWorld(true);
        for (const system of this.systems) {
            const batches = [];
            const collect = (def, depth = 0) => {
                const entry = def.batches.get(system);
                if (entry && !batches.includes(entry)) batches.push(entry);
                if (depth < 3) for (const sub of def.subs) { const child = this.defs.get(sub.id); if (child) collect(child, depth + 1); }
            };
            collect(system.def);
            for (const entry of batches) { entry.particles?.begin(); entry.trails?.begin(); }
            const window = system.windows.find(w => time >= w.start && time < w.end);
            if (window && isShown(system.node)) {
                const node = system.node;
                node.updateWorldMatrix(true, false);
                this.inverse.copy(node.matrixWorld).invert();
                this.cameraLocal.setFromMatrixPosition(this.camera.matrixWorld).applyMatrix4(this.inverse);
                node.getWorldQuaternion(this.quat);
                node.getWorldScale(this.scale);
                const worldScale = (this.scale.y || 1) / this.unit;
                // Unity world gravity (down) in emitter space; Unity +X is glTF -X
                this.gravityLocal.set(0, -1, 0).applyQuaternion(this.quat.clone().invert()).divideScalar(worldScale);
                this.gravityLocal.x = -this.gravityLocal.x;
                const tau = (time - window.start) * system.def.speedScale - system.def.delay;
                // World-space emitters: where the emitter was at each past time
                // (recorded while playing; a seek starts a new record).
                if (system.def.worldSpace) {
                    const track = system.track ||= [];
                    const last = track[track.length - 1];
                    // A seek starts a new record; the audio clock's small backward
                    // jitter (and repeated frames) does not.
                    if (last && (time < last.t - 0.1 || time - last.t > 0.5 || last.window !== window)) track.length = 0;
                    if (!track.length || time > track[track.length - 1].t + 1e-4) {
                        track.push({ t: time, window, position: new THREE.Vector3().setFromMatrixPosition(node.matrixWorld) });
                        if (track.length > 600) track.splice(0, track.length - 600);
                    }
                    this.emitterTrack = { track, start: window.start, def: system.def, current: new THREE.Vector3().setFromMatrixPosition(node.matrixWorld) };
                } else {
                    this.emitterTrack = null;
                }
                this.cameraQuatLocal = this.quat.clone().invert().multiply(this.camera.getWorldQuaternion(new THREE.Quaternion()));
                this.runInstance(system, system.def, tau, new THREE.Vector3(), system.def.seed ^ hash32(Math.round(window.start * 60), 1), 0);
            }
            for (const entry of batches) {
                entry.particles?.end();
                entry.trails?.end();
                if (entry.particles?.count || entry.trails?.indices) this.visible = true;
            }
        }
    }

    /** Emit and draw one instance of `def` at system time `tau` around `origin` (Unity emitter space). */
    runInstance(system, def, tau, origin, seed, depth, originPath = null, emitUntil = Infinity) {
        if (tau < 0) return;
        const entry = def.batches.get(system);
        // a birth sub-emitter stops emitting when its parent dies; its particles live on
        const slots = emissions(def, tau, [], this.lookbackOf(def)).filter(slot => slot.birth <= emitUntil);
        const birthSubs = def.subs.filter(sub => sub.type === SUB.BIRTH && this.defs.get(sub.id));
        const deathSubs = def.subs.filter(sub => sub.type === SUB.DEATH && this.defs.get(sub.id));
        const needHistory = Boolean(def.trail) || birthSubs.length > 0;
        for (const slot of slots) {
            if (this.budget-- <= 0) return;
            const age = tau - slot.birth;
            // origin of a birth sub-emitter follows the parent's path
            let start = originPath ? pathAt(originPath, slot.birth) : origin;
            if (depth === 0 && def.worldSpace && this.emitterTrack?.def === def) start = start.clone().add(this.emitterOffset(slot.birth));
            const history = needHistory ? [] : null;
            const particle = simulate(def, slot.key, seed, age, start, this.gravityLocal, history);
            if (!particle) {
                // Dead: its birth sub-emitters' particles live on along the
                // path it took (they stopped emitting when it died).
                if (birthSubs.length && depth < 3) {
                    const probe = simulate(def, slot.key, seed, 0, start, this.gravityLocal);
                    const lifetime = probe ? probe.lifetime : 0;
                    if (age >= lifetime && lifetime > 0) {
                        const path = [];
                        simulate(def, slot.key, seed, Math.max(0, lifetime - 1e-4), start, this.gravityLocal, path);
                        for (const sub of birthSubs) {
                            const child = this.defs.get(sub.id);
                            if (age - lifetime < this.lookbackOf(child)) {
                                this.runInstance(system, child, age, path[path.length - 1] || start, hash32(seed, slot.key) ^ hash32(sub.id, 5), depth + 1, path, lifetime);
                            }
                        }
                    }
                }
                // Its death sub-emitters may still be running.
                if (deathSubs.length && depth < 3) {
                    const probe = simulate(def, slot.key, seed, 0, start, this.gravityLocal);
                    const lifetime = probe ? probe.lifetime : 0;
                    if (age >= lifetime) {
                        const deathHistory = [];
                        simulate(def, slot.key, seed, Math.max(0, lifetime - 1e-4), start, this.gravityLocal, deathHistory);
                        const at = deathHistory[deathHistory.length - 1] || start;
                        for (const sub of deathSubs) {
                            const child = this.defs.get(sub.id);
                            if (age - lifetime < child.lifeMax + child.duration) {
                                this.runInstance(system, child, age - lifetime, at, hash32(seed, slot.key) ^ hash32(sub.id, 3), depth + 1);
                            }
                        }
                    }
                }
                continue;
            }
            if (entry?.particles) this.drawParticle(def, entry.particles, particle);
            if (entry?.trails && history?.length > 1) this.drawTrail(def, entry.trails, particle, history, slot.key, seed);
            if (depth < 3) {
                for (const sub of birthSubs) {
                    const child = this.defs.get(sub.id);
                    // the child runs from the parent's birth, emitting along its path
                    this.runInstance(system, child, age, particle.position, hash32(seed, slot.key) ^ hash32(sub.id, 5), depth + 1, history, particle.lifetime);
                }
            }
        }
    }

    /** How far back a definition's emissions can still show (see emissions). */
    lookbackOf(def, depth = 0) {
        if (def.lookback != null) return def.lookback;
        let extra = 0;
        if (depth < 3) {
            for (const sub of def.subs) {
                const child = this.defs.get(sub.id);
                if (child) extra = Math.max(extra, this.lookbackOf(child, depth + 1) + (sub.type === SUB.DEATH ? child.duration : 0));
            }
        }
        def.lookback = def.lifeMax + extra;
        return def.lookback;
    }

    /**
     * World-space emitter: the emitter's position at system time `birth`
     * relative to where it is now, in Unity emitter space (zero without a
     * recorded path).
     */
    emitterOffset(birth) {
        const { track, start, def, current } = this.emitterTrack;
        const time = start + (birth + def.delay) / def.speedScale;
        if (track.length < 2 || time >= track[track.length - 1].t) return new THREE.Vector3();
        let i = track.length - 1;
        while (i > 0 && track[i - 1].t > time) i -= 1;
        const b = track[i];
        const a = track[Math.max(0, i - 1)];
        const f = b.t > a.t ? Math.min(1, Math.max(0, (time - a.t) / (b.t - a.t))) : 0;
        const world = a.position.clone().lerp(b.position, f);
        const local = world.applyMatrix4(this.inverse).sub(current.clone().applyMatrix4(this.inverse));
        return local.set(-local.x, local.y, local.z); // glTF node space -> Unity emitter space
    }

    drawParticle(def, batch, particle) {
        const [sx, sy, sz] = particle.sizes;
        const m = this.matrix;
        // Unity emitter space -> glTF node space: mirror X.
        const pos = new THREE.Vector3(-particle.position.x, particle.position.y, particle.position.z);
        if (def.renderMode === RENDER.MESH) {
            const q = new THREE.Quaternion();
            if (particle.rot3) {
                const e = new THREE.Euler(particle.rot3[0], -particle.rot3[1], -particle.rot3[2], 'YXZ');
                q.setFromEuler(e);
            }
            m.compose(pos, q, new THREE.Vector3(sx, sy, sz));
        } else if (def.renderMode === RENDER.STRETCHED) {
            const vel = new THREE.Vector3(-particle.velocity.x, particle.velocity.y, particle.velocity.z);
            const speed = vel.length();
            const axisY = speed > 1e-6 ? vel.divideScalar(speed) : new THREE.Vector3(0, 1, 0);
            const view = this.cameraLocal.clone().sub(pos).normalize();
            const axisX = new THREE.Vector3().crossVectors(axisY, view).normalize();
            const axisZ = new THREE.Vector3().crossVectors(axisX, axisY);
            const length = sx * def.lengthScale + speed * def.velocityScale;
            const centre = pos.clone().addScaledVector(axisY, -length * 0.5);
            m.makeBasis(axisX.multiplyScalar(sx), axisY.multiplyScalar(length), axisZ).setPosition(centre);
        } else {
            const q = def.renderMode === RENDER.HORIZONTAL
                ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2)
                : this.cameraQuatLocal.clone();
            if (def.renderMode === RENDER.VERTICAL) {
                const view = this.cameraLocal.clone().sub(pos);
                q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(view.x, view.z));
            }
            if (particle.spin) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -particle.spin));
            m.compose(pos, q, new THREE.Vector3(sx, sy, 1));
        }
        let uvRect = null;
        if (def.uv) {
            const tx = Number(def.uv.tilesX) || 1, ty = Number(def.uv.tilesY) || 1;
            const col = particle.frame % tx, row = Math.floor(particle.frame / tx);
            uvRect = [1 / tx, 1 / ty, col / tx, 1 - (row + 1) / ty];
        }
        batch.push(m, particle.color, uvRect);
    }

    drawTrail(def, batch, particle, history, key, seed) {
        const trail = def.trail;
        const rnd = random(hash32(seed, key) ^ 0x51ed);
        const ratio = Math.max(0, Math.min(1, evalMinMax(trail.lifetime, 0, rnd(), 1)));
        const span = Math.max(STEP, particle.lifetime * ratio);
        const keep = Math.max(2, Math.ceil(span / STEP) + 1);
        const points = history.slice(-keep).map(p => new THREE.Vector3(-p.x, p.y, p.z));
        const n = points.length;
        if (n < 2) return;
        const life = trail.colorOverLifetime ? evalMinMaxGradient(trail.colorOverLifetime, particle.phase, rnd()) : [1, 1, 1, 1];
        const base = trail.inheritParticleColor ? particle.color : [1, 1, 1, 1];
        const widths = [], colors = [];
        for (let i = 0; i < n; i++) {
            const along = 1 - i / (n - 1); // 0 at the head (Unity: trail start is the particle)
            const w = evalMinMax(trail.widthOverTrail, along, 0.5, 1) * (trail.sizeAffectsWidth ? particle.sizes[0] : 1);
            widths.push(w);
            const c = trail.colorOverTrail ? evalMinMaxGradient(trail.colorOverTrail, along, 0.5) : [1, 1, 1, 1];
            colors.push([base[0] * life[0] * c[0], base[1] * life[1] * c[1], base[2] * life[2] * c[2], base[3] * life[3] * c[3]]);
        }
        batch.strip(points, widths, colors, this.cameraLocal);
    }
}

function pathAt(history, time) {
    if (!history?.length) return new THREE.Vector3();
    const f = Math.max(0, time / STEP);
    const i = Math.min(history.length - 1, Math.floor(f));
    const j = Math.min(history.length - 1, i + 1);
    return history[i].clone().lerp(history[j], f - i);
}
