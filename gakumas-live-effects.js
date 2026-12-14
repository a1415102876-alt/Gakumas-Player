// Gakumas live particle effects (Effect director: ribbons, confetti, fireworks, dust, fog)
// from effects/effects.json written by scripts/gakumas-live/effects.py.
//
// Each ControlTrack clip shows its prefab only while the clip runs and simulates every
// Shuriken system in it at clip-local time. This is a deterministic subset of Shuriken:
// main module, emission (rate + bursts), cone / box / sphere / hemisphere shapes,
// velocity (incl. orbital / radial), force, limit velocity (dampen + drag), value noise,
// size / rotation / colour over lifetime and by speed, texture sheet frames and trails.
// Unity's random streams and its custom effect shader are not reproduced exactly.
//
// Simulation and drawing stay in Unity space: the group mirrors X under the stage's scene
// root (glTF space), so the root supplies the layout and the 12.5 units-per-metre scale.
import * as THREE from './vendor/three/build/three.module.js';

const STEP = 1 / 60;
// Seeking re-simulates coarsely, then the last CATCH_UP_SPAN seconds at CATCH_UP_STEP.
const WARM_STEP = 1 / 10;
const CATCH_UP_SPAN = 0.5;
const CATCH_UP_STEP = 1 / 30;
// Shuriken's limit-velocity dampen is a per-frame fraction; `dampenFps` is the frame rate it
// is taken at (calibrated against the game recording).
export const EFFECT_TUNING = { dampenFps: 30 };
const GRAVITY = 9.81;
const MAX_TRAIL_POINTS = 48;

const toLinear = c => (c <= 0 ? 0 : c <= 0.04045 ? c / 12.92 : c <= 1 ? Math.pow((c + 0.055) / 1.055, 2.4) : c);
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;

function mulberry32(seed) {
    let a = seed >>> 0;
    const random = () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    random.save = () => a;
    random.load = state => { a = state; };
    return random;
}

// --- Curves ------------------------------------------------------------------------
function wrapCurveTime(t, mode, t0, t1) {
    const span = t1 - t0;
    if (span <= 0 || mode === 2) return Math.min(Math.max(t, t0), t1);
    if (mode === 1) return t0 + (((t - t0) % span) + span) % span;
    const x = (((t - t0) % (2 * span)) + 2 * span) % (2 * span);
    return t0 + (x > span ? 2 * span - x : x);
}

/** AnimationCurve keys [time, value, inSlope, outSlope]; null slopes are steps. */
export function evaluateCurve(curve, t) {
    const keys = curve?.k;
    if (!keys?.length) return 0;
    if (keys.length === 1) return keys[0][1];
    const first = keys[0][0];
    const last = keys[keys.length - 1][0];
    if (t < first) t = wrapCurveTime(t, curve.pre, first, last);
    else if (t > last) t = wrapCurveTime(t, curve.post, first, last);
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i += 1;
    const [ta, va, , outSlope] = keys[i];
    const [tb, vb, inSlope] = keys[i + 1];
    const dt = tb - ta;
    if (dt <= 0) return vb;
    if (outSlope === null || inSlope === null) return t >= tb ? vb : va;
    const s = (t - ta) / dt;
    const s2 = s * s;
    const s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * va + (s3 - 2 * s2 + s) * outSlope * dt + (-2 * s3 + 3 * s2) * vb + (s3 - s2) * inSlope * dt;
}

/** MinMaxCurve {m, s, n, max, min}: constant, curve, two curves, two constants. */
export function minMax(c, t, r, fallback = 0) {
    if (!c) return fallback;
    switch (c.m) {
    case 0: return c.s;
    case 1: return evaluateCurve(c.max, t) * c.s;
    case 2: return lerp(evaluateCurve(c.min, t), evaluateCurve(c.max, t), r) * c.s;
    case 3: return lerp(c.n, c.s, r);
    default: return c.s;
    }
}

function gradientAt(g, t, out) {
    const colors = g.c;
    const alphas = g.a;
    const fixed = g.mode === 1;
    let i = 0;
    while (i < colors.length - 1 && t > colors[i + 1][0]) i += 1;
    if (t <= colors[0][0] || colors.length === 1) {
        out[0] = colors[0][1]; out[1] = colors[0][2]; out[2] = colors[0][3];
    } else if (i >= colors.length - 1) {
        const c = colors[colors.length - 1];
        out[0] = c[1]; out[1] = c[2]; out[2] = c[3];
    } else {
        const a = colors[i];
        const b = colors[i + 1];
        const u = fixed ? 1 : (t - a[0]) / Math.max(b[0] - a[0], 1e-6);
        out[0] = lerp(a[1], b[1], u); out[1] = lerp(a[2], b[2], u); out[2] = lerp(a[3], b[3], u);
    }
    let j = 0;
    while (j < alphas.length - 1 && t > alphas[j + 1][0]) j += 1;
    if (t <= alphas[0][0] || alphas.length === 1) out[3] = alphas[0][1];
    else if (j >= alphas.length - 1) out[3] = alphas[alphas.length - 1][1];
    else {
        const a = alphas[j];
        const b = alphas[j + 1];
        out[3] = lerp(a[1], b[1], fixed ? 1 : (t - a[0]) / Math.max(b[0] - a[0], 1e-6));
    }
    return out;
}

const gradientScratch = [0, 0, 0, 0];
/** MinMaxGradient {m, max, min, gmax, gmin}: colour, gradient, two colours, two gradients, random colour. */
export function minMaxColor(c, t, r, out) {
    if (!c) { out[0] = out[1] = out[2] = out[3] = 1; return out; }
    switch (c.m) {
    case 0: for (let k = 0; k < 4; k += 1) out[k] = c.max[k]; break;
    case 1: gradientAt(c.gmax, t, out); break;
    case 2: for (let k = 0; k < 4; k += 1) out[k] = lerp(c.min[k], c.max[k], r); break;
    case 3:
        gradientAt(c.gmin, t, gradientScratch);
        gradientAt(c.gmax, t, out);
        for (let k = 0; k < 4; k += 1) out[k] = lerp(gradientScratch[k], out[k], r);
        break;
    case 4: gradientAt(c.gmax, r, out); break;
    default: out[0] = out[1] = out[2] = out[3] = 1;
    }
    return out;
}

// --- Noise ---------------------------------------------------------------------------
function hash3(x, y, z, channel) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(channel, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483647.5 - 1;
}

function valueNoise(x, y, z, channel) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const fx = x - xi, fy = y - yi, fz = z - zi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
    const x00 = lerp(hash3(xi, yi, zi, channel), hash3(xi + 1, yi, zi, channel), u);
    const x10 = lerp(hash3(xi, yi + 1, zi, channel), hash3(xi + 1, yi + 1, zi, channel), u);
    const x01 = lerp(hash3(xi, yi, zi + 1, channel), hash3(xi + 1, yi, zi + 1, channel), u);
    const x11 = lerp(hash3(xi, yi + 1, zi + 1, channel), hash3(xi + 1, yi + 1, zi + 1, channel), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

const length3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

// --- Shaders -------------------------------------------------------------------------
const PARTICLE_VERTEX = /* glsl */`
attribute vec3 iPos;
attribute vec3 iSize;
attribute vec3 iRot;
attribute vec4 iColor;
attribute vec4 iUv;
attribute vec3 iVel;
uniform float uMode;
uniform float uLengthScale;
uniform float uVelocityScale;
uniform float uMaxSize;
uniform vec4 uTiling;
varying vec2 vUv;
varying vec4 vColor;
// Unity applies Euler rotations Z, then X, then Y.
mat3 eulerZXY(vec3 r) {
    float cx = cos(r.x), sx = sin(r.x), cy = cos(r.y), sy = sin(r.y), cz = cos(r.z), sz = sin(r.z);
    mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
    mat3 ry = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
    mat3 rz = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
    return ry * rx * rz;
}
void main() {
    float unit = length(modelViewMatrix[0].xyz);
    vec2 corner = position.xy;
    vec4 view;
    if (uMode < 0.5) {
        view = modelViewMatrix * vec4(iPos, 1.0);
        vec2 size = iSize.xy;
        // Renderer max particle size: a fraction of the viewport height.
        float screen = max(size.x, size.y) * unit * projectionMatrix[1][1] / max(-view.z, 1e-3) * 0.5;
        if (screen > uMaxSize) size *= uMaxSize / screen;
        vec3 q = eulerZXY(vec3(iRot.xy, -iRot.z)) * vec3(corner * size, 0.0);
        view.xyz += q * unit;
    } else if (uMode < 1.5) {
        view = modelViewMatrix * vec4(iPos, 1.0);
        vec3 v = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
        vec2 dir = length(v.xy) > 1e-6 ? normalize(v.xy) : vec2(0.0, 1.0);
        float len = iSize.y * uLengthScale + length(iVel) * uVelocityScale;
        vec2 side = vec2(-dir.y, dir.x);
        view.xy += (side * corner.x * iSize.x + dir * (corner.y - 0.5) * len) * unit;
    } else {
        vec3 q = eulerZXY(iRot) * vec3(corner * iSize.xy, 0.0);
        view = modelViewMatrix * vec4(iPos + q, 1.0);
    }
    vec2 sheet = uv * iUv.zw + iUv.xy;
    vUv = sheet * uTiling.xy + uTiling.zw;
    vColor = iColor;
    gl_Position = projectionMatrix * view;
}`;

const TRAIL_VERTEX = /* glsl */`
attribute vec4 color4;
uniform vec4 uTiling;
varying vec2 vUv;
varying vec4 vColor;
void main() {
    vUv = uv * uTiling.xy + uTiling.zw;
    vColor = color4;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */`
uniform sampler2D map;
uniform vec4 uColor;
uniform float uBlend;
varying vec2 vUv;
varying vec4 vColor;
void main() {
    vec4 c = texture2D(map, vUv) * vColor * uColor;
    if (uBlend < 0.5) c.rgb *= c.a;
    if (uBlend > 1.5 && c.a < 0.01) discard;
    c.rgb = clamp(c.rgb, vec3(0.0), vec3(32.0));
    if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0);
    gl_FragColor = vec4(c.rgb, uBlend < 0.5 ? 0.0 : clamp(c.a, 0.0, 1.0));
}`;

// Colour only for additive parts, like the stage's other glows; the target's alpha is kept.
const BLENDS = {
    add: { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uBlend: 0 },
    alpha: { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uBlend: 1 },
    opaque: { blending: THREE.NoBlending, uBlend: 2 },
};

// --- Simulation ------------------------------------------------------------------------
const tmpV = new THREE.Vector3();
const tmpD = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpAxis = new THREE.Vector3();
const colorScratch = [0, 0, 0, 0];
const colorScratch2 = [0, 0, 0, 0];
const sizeScratch = [0, 0, 0];

function randomUnit(random, out) {
    const z = random() * 2 - 1;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    return out.set(r * Math.cos(a), r * Math.sin(a), z);
}

function cycleSpan(curve) {
    return curve?.m === 3 ? Math.max(curve.s, curve.n) : curve?.m === 2 || curve?.m === 1
        ? Math.max(...[curve.max, curve.min].filter(Boolean).flatMap(c => c.k.map(k => k[1]))) * curve.s
        : curve?.s || 0;
}

class SystemSim {
    constructor(def, materials) {
        const modules = def.modules;
        this.def = def;
        this.main = modules.InitialModule || {};
        this.shape = modules.ShapeModule || null;
        this.emission = modules.EmissionModule || null;
        this.modules = modules;
        this.trails = modules.TrailModule && def.renderer.trailMaterial ? modules.TrailModule : null;
        this.position = new THREE.Vector3().fromArray(def.position);
        this.rotation = new THREE.Quaternion().fromArray(def.rotation);
        this.scale = new THREE.Vector3().fromArray(def.scale);
        const shape = this.shape;
        this.shapeMatrix = new THREE.Matrix4();
        this.shapeRotation = new THREE.Quaternion();
        if (shape) {
            const euler = new THREE.Euler(...shape.m_Rotation.map(THREE.MathUtils.degToRad), 'YXZ');
            this.shapeRotation.setFromEuler(euler);
            this.shapeMatrix.compose(new THREE.Vector3().fromArray(shape.m_Position), this.shapeRotation,
                new THREE.Vector3().fromArray(shape.m_Scale));
        }
        this.maxLifetime = cycleSpan(this.main.startLifetime) || 5;
        this.maxParticles = Math.min(this.main.maxNumParticles || 1000, 2000);
        this.particles = [];
        this.ghosts = [];
        this.subEmitters = [];
        this.subJobs = [];
        this.isSubEmitter = !!def.subEmitter;
    }

    /** Prewarmed looping systems start full: their clock begins this long before the clip. */
    get prewarm() {
        if (!this.def.prewarm || !this.def.looping) return 0;
        // A persistent glow lives to clip end. Warm up just one loop instead
        // of stepping from -Infinity, while leaving the seek window unbounded.
        const cycle = this.def.lengthInSec || 1;
        return Number.isFinite(this.maxLifetime) ? Math.max(cycle, this.maxLifetime) : cycle;
    }

    reset(seed, startTime = 0) {
        this.random = mulberry32((seed ^ (this.def.randomSeed || 0)) >>> 0);
        this.particles.length = 0;
        this.ghosts.length = 0;
        this.subJobs.length = 0;
        this.time = startTime;
        this.emitCarry = 0;
        this.delay = this.prewarm ? 0 : minMax(this.def.startDelay, 0, this.random());
    }

    /** Reset to the prewarmed state at clip-local time 0, simulating it once and caching it. */
    resetWarm(seed) {
        if (this.warmState?.seed !== seed) {
            this.reset(seed, -this.prewarm);
            this.advance(-CATCH_UP_SPAN, WARM_STEP);
            this.advance(0, CATCH_UP_STEP);
            this.warmState = {
                seed, rng: this.random.save(), emitCarry: this.emitCarry,
                particles: structuredClone(this.particles), ghosts: structuredClone(this.ghosts),
            };
        }
        const state = this.warmState;
        this.random = mulberry32(0);
        this.random.load(state.rng);
        this.time = 0;
        this.emitCarry = state.emitCarry;
        this.delay = 0;
        this.particles = structuredClone(state.particles);
        this.ghosts = structuredClone(state.ghosts);
    }

    /** Advance the system clock (clip-local seconds) to `target`. */
    advance(target, step = STEP) {
        while (this.time < target - 1e-6) {
            const dt = Math.min(step, target - this.time);
            this.step(dt);
            this.time += dt;
        }
    }

    step(dt) {
        const speed = this.def.simulationSpeed ?? 1;
        const e0 = (this.time + this.prewarm) * speed - this.delay;
        const sdt = dt * speed;
        const e1 = e0 + sdt;
        for (const p of this.particles) this.update(p, sdt, e1);
        this.retire(e1);
        if (this.isSubEmitter) {
            this.stepSubJobs(sdt, e1);
        } else if (e1 > 0 && this.emission) {
            this.emit(Math.max(e0, 0), e1);
        }
        this.expireGhosts(e1);
    }

    triggerSubEmitter(parent, te, now, properties = 0) {
        if (!this.emission) return;
        const delay = minMax(this.def.startDelay, 0, this.random());
        const job = {
            parent,
            elapsed: Math.max(now - te, 0),
            delay,
            emitCarry: 0,
            properties,
            lastX: parent.px,
            lastY: parent.py,
            lastZ: parent.pz,
            color: (properties & 1) ? [...parent.color] : null,
            size: (properties & 2) ? [parent.sx, parent.sy, parent.sz] : null,
        };
        if (job.elapsed > job.delay) {
            this.emit(0, job.elapsed - job.delay, job);
        }
        this.subJobs.push(job);
    }

    stepSubJobs(sdt, now) {
        const duration = Math.max(this.def.lengthInSec || 1, 1e-3);
        const looping = !!this.def.looping;
        let w = 0;
        for (let i = 0; i < this.subJobs.length; i += 1) {
            const job = this.subJobs[i];
            if (job.parent && job.parent.age < job.parent.life) {
                job.lastX = job.parent.px;
                job.lastY = job.parent.py;
                job.lastZ = job.parent.pz;
            }
            const prev = job.elapsed - job.delay;
            job.elapsed += sdt;
            const curr = job.elapsed - job.delay;
            if (curr > 0) {
                this.emit(Math.max(prev, 0), curr, job);
            }
            const alive = looping ? (job.parent && job.parent.age < job.parent.life) : (curr < duration);
            if (alive) this.subJobs[w++] = job;
        }
        this.subJobs.length = w;
    }

    fireSubEmitters(type, p, te, now) {
        for (const sub of this.subEmitters) {
            if (sub.type !== type || !sub.sim) continue;
            if (this.random() <= sub.probability) {
                sub.sim.triggerSubEmitter(p, te, now, sub.properties);
            }
        }
    }

    retire(now) {
        const alive = this.particles;
        let w = 0;
        for (let i = 0; i < alive.length; i += 1) {
            const p = alive[i];
            if (p.age < p.life) { alive[w++] = p; continue; }
            if (this.subEmitters.length) this.fireSubEmitters(2, p, now, now);
            if (p.trail && !this.trails.dieWithParticles && p.trail.length) {
                p.diedAt = now;
                this.ghosts.push(p);
            }
        }
        alive.length = w;
    }

    expireGhosts(now) {
        this.ghosts = this.ghosts.filter(p => {
            const life = p.trailLife;
            while (p.trail.length && now - p.trail[0][3] > life) p.trail.shift();
            return p.trail.length > 1;
        });
    }

    emit(e0, e1, subJob = null) {
        const duration = Math.max(this.def.lengthInSec || 1, 1e-3);
        const looping = !!this.def.looping;
        const emission = this.emission;
        // Rate over time across the part of [e0, e1) that is inside an emission cycle.
        const end = looping ? e1 : Math.min(e1, duration);
        if (end > e0) {
            const u = looping ? (e0 % duration) / duration : e0 / duration;
            const rate = minMax(emission.rateOverTime, u, this.random());
            if (subJob) subJob.emitCarry += rate * (end - e0);
            else this.emitCarry += rate * (end - e0);
            const carry = subJob ? subJob.emitCarry : this.emitCarry;
            const count = Math.floor(carry);
            if (subJob) subJob.emitCarry -= count;
            else this.emitCarry -= count;
            for (let k = 0; k < count; k += 1) {
                const te = lerp(e0, end, (k + 0.5) / count);
                this.spawn(te, e1, looping ? (te % duration) / duration : te / duration, subJob);
            }
        }
        for (const burst of emission.m_Bursts || []) {
            const first = looping ? Math.floor(e0 / duration) : 0;
            const last = looping ? Math.floor(e1 / duration) : 0;
            const cycles = burst.cycleCount > 0 ? burst.cycleCount : Infinity;
            for (let loop = first; loop <= last; loop += 1) {
                for (let k = 0; k < cycles; k += 1) {
                    const local = burst.time + k * (burst.repeatInterval || 0);
                    if (local >= duration || (k > 0 && !(burst.repeatInterval > 0))) break;
                    const tb = loop * duration + local;
                    if (tb >= e1) break;
                    if (tb < e0) continue;
                    if (this.random() > (burst.probability ?? 1)) continue;
                    const n = Math.round(minMax(burst.countCurve, local / duration, this.random()));
                    for (let j = 0; j < n; j += 1) this.spawn(tb, e1, local / duration, subJob);
                }
            }
        }
    }

    spawn(te, now, u, subJob = null) {
        if (this.particles.length >= this.maxParticles) return;
        const random = this.random;
        const main = this.main;
        const position = new THREE.Vector3();
        const direction = new THREE.Vector3(0, 0, 1);
        this.sampleShape(position, direction);
        position.multiply(this.scale).applyQuaternion(this.rotation);
        if (subJob) {
            position.x += subJob.lastX;
            position.y += subJob.lastY;
            position.z += subJob.lastZ;
        } else {
            position.add(this.position);
        }
        direction.applyQuaternion(this.rotation);
        const speed = minMax(main.startSpeed, u, random());
        const size = minMax(main.startSize, u, random());
        const color = minMaxColor(main.startColor, u, random(), [1, 1, 1, 1]);
        if (subJob?.color) {
            for (let c = 0; c < 4; c += 1) color[c] *= subJob.color[c];
        }
        const sx = size * (subJob?.size ? subJob.size[0] : 1);
        const sy = (main.size3D ? minMax(main.startSizeY, u, random()) : size) * (subJob?.size ? subJob.size[1] : 1);
        const sz = (main.size3D ? minMax(main.startSizeZ, u, random()) : size) * (subJob?.size ? subJob.size[2] : 1);
        const p = {
            px: position.x, py: position.y, pz: position.z,
            vx: direction.x * speed, vy: direction.y * speed, vz: direction.z * speed,
            ax: 0, ay: 0, az: 0,
            age: 0,
            life: Math.max(minMax(main.startLifetime, u, random()), 1e-3),
            sx, sy, sz,
            rx: main.rotation3D ? minMax(main.startRotationX, u, random()) : 0,
            ry: main.rotation3D ? minMax(main.startRotationY, u, random()) : 0,
            rz: minMax(main.startRotation, u, random()),
            color,
            gravity: minMax(main.gravityModifier, u, random()),
            spin: random() < (main.randomizeRotationDirection || 0) ? -1 : 1,
            r: Array.from({ length: 16 }, random),
            speed: speed,
            trail: null,
            trailLife: 0,
        };
        p.rz *= p.spin;
        if (this.trails && random() <= (this.trails.ratio ?? 1)) {
            p.trail = [];
            this.pushTrailPoint(p, te);
        }
        this.particles.push(p);
        this.update(p, Math.max(now - te, 0), now);
        if (this.subEmitters.length) this.fireSubEmitters(0, p, te, now);
    }

    sampleShape(position, direction) {
        const shape = this.shape;
        const random = this.random;
        if (!shape) return;
        const radius = shape.radius?.value ?? 1;
        const thickness = shape.radiusThickness ?? 1;
        switch (shape.type) {
        case 0:
        case 2: {
            randomUnit(random, direction);
            if (shape.type === 2 && direction.z < 0) direction.z = -direction.z;
            const r = radius * (1 - thickness * (1 - Math.cbrt(random())));
            position.copy(direction).multiplyScalar(r);
            break;
        }
        case 4:
        case 8: {
            const arc = THREE.MathUtils.degToRad(shape.arc?.value ?? 360);
            const theta = random() * arc;
            const f = 1 - thickness * (1 - Math.sqrt(random()));
            const angle = THREE.MathUtils.degToRad(shape.angle || 0) * f;
            position.set(Math.cos(theta) * radius * f, Math.sin(theta) * radius * f, 0);
            direction.set(Math.cos(theta) * Math.sin(angle), Math.sin(theta) * Math.sin(angle), Math.cos(angle));
            if (shape.type === 8) position.addScaledVector(direction, random() * (shape.length || 0));
            break;
        }
        case 5:
            position.set(random() - 0.5, random() - 0.5, random() - 0.5);
            direction.set(0, 0, 1);
            break;
        default:
            randomUnit(random, direction);
        }
        position.applyMatrix4(this.shapeMatrix);
        direction.applyQuaternion(this.shapeRotation);
        const randomDir = shape.randomDirectionAmount || 0;
        if (randomDir > 0) direction.lerp(randomUnit(random, tmpD), randomDir);
        const spherical = shape.sphericalDirectionAmount || 0;
        if (spherical > 0 && position.lengthSq() > 1e-12) direction.lerp(tmpD.copy(position).normalize(), spherical);
        if (direction.lengthSq() > 1e-12) direction.normalize(); else direction.set(0, 0, 1);
    }

    localToWorld(x, y, z, inWorldSpace) {
        tmpV.set(x, y, z);
        if (!inWorldSpace) tmpV.applyQuaternion(this.rotation);
        return tmpV;
    }

    update(p, dt, now) {
        if (dt <= 0) return;
        const m = this.modules;
        const r = p.r;
        p.age += dt;
        const t = clamp01(p.age / p.life);
        p.vy -= GRAVITY * p.gravity * dt;
        const force = m.ForceModule;
        if (force) {
            const f = this.localToWorld(minMax(force.x, t, r[0]), minMax(force.y, t, r[1]), minMax(force.z, t, r[2]), force.inWorldSpace);
            p.vx += f.x * dt; p.vy += f.y * dt; p.vz += f.z * dt;
        }
        let ax = 0, ay = 0, az = 0, dx = 0, dy = 0, dz = 0, speedModifier = 1;
        const velocity = m.VelocityModule;
        if (velocity) {
            const a = this.localToWorld(minMax(velocity.x, t, r[3]), minMax(velocity.y, t, r[4]), minMax(velocity.z, t, r[5]), velocity.inWorldSpace);
            ax = a.x; ay = a.y; az = a.z;
            speedModifier = minMax(velocity.speedModifier, t, r[6], 1);
            const ox = minMax(velocity.orbitalX, t, r[7]);
            const oy = minMax(velocity.orbitalY, t, r[8]);
            const oz = minMax(velocity.orbitalZ, t, r[9]);
            const radial = minMax(velocity.radial, t, r[10]);
            if (ox || oy || oz || radial) {
                const offset = this.localToWorld(minMax(velocity.orbitalOffsetX, t, r[7]), minMax(velocity.orbitalOffsetY, t, r[8]),
                    minMax(velocity.orbitalOffsetZ, t, r[9]), false);
                const cx = this.position.x + offset.x, cy = this.position.y + offset.y, cz = this.position.z + offset.z;
                const bx = p.px - cx, by = p.py - cy, bz = p.pz - cz;
                const rel = tmpD.set(bx, by, bz);
                const omega = tmpAxis.set(ox, oy, oz).applyQuaternion(this.rotation);
                const angle = omega.length() * dt;
                if (angle > 0) rel.applyQuaternion(tmpQ.setFromAxisAngle(omega.normalize(), angle));
                const distance = length3(bx, by, bz);
                if (radial && distance > 1e-6) rel.addScaledVector(tmpV.set(bx, by, bz), radial * dt / distance);
                dx += rel.x - bx; dy += rel.y - by; dz += rel.z - bz;
                // Limit velocity also holds the orbit back; otherwise orbits around the emitter
                // keep lifting falling confetti (the game's confetti reaches the floor).
                const cap = m.ClampVelocityModule ? minMax(m.ClampVelocityModule.magnitude, t, r[11], Infinity) * dt : Infinity;
                const moved = length3(dx, dy, dz);
                if (moved > cap) { const k = cap / moved; dx *= k; dy *= k; dz *= k; }
            }
        }
        const limit = m.ClampVelocityModule;
        if (limit) {
            const vx = p.vx + ax, vy = p.vy + ay, vz = p.vz + az;
            const speed = length3(vx, vy, vz);
            const max = minMax(limit.magnitude, t, r[11], Infinity);
            if (speed > max && speed > 1e-6) {
                // The limit applies to the total; the animated part is re-added every frame, so
                // the stored velocity absorbs the whole correction.
                const dampen = 1 - Math.pow(1 - clamp01(limit.dampen ?? 1), dt * EFFECT_TUNING.dampenFps);
                const k = lerp(speed, max, dampen) / speed;
                p.vx = vx * k - ax; p.vy = vy * k - ay; p.vz = vz * k - az;
            }
            const dragBase = minMax(limit.drag, t, r[11]);
            if (dragBase > 0 && speed > 1e-6) {
                let drag = dragBase;
                if (limit.multiplyDragByParticleSize) drag *= p.sx * p.sx;
                if (limit.multiplyDragByParticleVelocity) drag *= speed * speed;
                const k = Math.max(0, 1 - drag * dt / speed);
                p.vx *= k; p.vy *= k; p.vz *= k;
            }
        }
        const noise = m.NoiseModule;
        let nx = 0, ny = 0, nz = 0;
        if (noise) {
            const frequency = noise.frequency || 1;
            const scroll = minMax(noise.scrollSpeed, t, r[12]) * now;
            const amount = minMax(noise.positionAmount, t, r[12], 1);
            const sx = minMax(noise.strength, t, r[13], 1);
            const sy = noise.separateAxes ? minMax(noise.strengthY, t, r[13], 1) : sx;
            const sz = noise.separateAxes ? minMax(noise.strengthZ, t, r[13], 1) : sx;
            // Damping: strength proportional to frequency.
            const damping = noise.damping ? frequency : 1;
            const qx = p.px * frequency + scroll, qy = p.py * frequency, qz = p.pz * frequency;
            nx = valueNoise(qx, qy, qz, 1) * sx * amount * damping;
            ny = valueNoise(qx, qy, qz, 2) * sy * amount * damping;
            nz = valueNoise(qx, qy, qz, 3) * sz * amount * damping;
        }
        p.ax = ax; p.ay = ay; p.az = az;
        const vx = (p.vx + ax) * speedModifier, vy = (p.vy + ay) * speedModifier, vz = (p.vz + az) * speedModifier;
        p.speed = length3(vx, vy, vz);
        p.px += (vx + nx) * dt + dx;
        p.py += (vy + ny) * dt + dy;
        p.pz += (vz + nz) * dt + dz;
        const rotation = m.RotationModule;
        const bySpeed = m.RotationBySpeedModule;
        if (rotation || bySpeed) {
            let wx = 0, wy = 0, wz = 0;
            if (rotation) {
                wz += minMax(rotation.curve, t, r[14]);
                if (rotation.separateAxes) { wx += minMax(rotation.x, t, r[14]); wy += minMax(rotation.y, t, r[14]); }
            }
            if (bySpeed) {
                const [lo, hi] = bySpeed.range || [0, 1];
                const u = clamp01((p.speed - lo) / Math.max(hi - lo, 1e-6));
                wz += minMax(bySpeed.curve, u, r[15]);
                if (bySpeed.separateAxes) { wx += minMax(bySpeed.x, u, r[15]); wy += minMax(bySpeed.y, u, r[15]); }
            }
            p.rx += wx * dt; p.ry += wy * dt; p.rz += wz * dt * p.spin;
        }
        if (p.trail) this.updateTrail(p, now);
    }

    sizeOf(p, out = sizeScratch) {
        const size = this.modules.SizeModule;
        const t = clamp01(p.age / p.life);
        if (!size) { out[0] = p.sx; out[1] = p.sy; out[2] = p.sz; return out; }
        const x = minMax(size.curve, t, p.r[2], 1);
        out[0] = p.sx * x;
        out[1] = p.sy * (size.separateAxes ? minMax(size.y, t, p.r[2], 1) : x);
        out[2] = p.sz * (size.separateAxes ? minMax(size.z, t, p.r[2], 1) : x);
        return out;
    }

    colorOf(p, out) {
        const t = clamp01(p.age / p.life);
        for (let k = 0; k < 4; k += 1) out[k] = p.color[k];
        const color = this.modules.ColorModule;
        if (color) {
            minMaxColor(color.gradient, t, p.r[5], colorScratch2);
            for (let k = 0; k < 4; k += 1) out[k] *= colorScratch2[k];
        }
        const bySpeed = this.modules.ColorBySpeedModule;
        if (bySpeed) {
            const [lo, hi] = bySpeed.range || [0, 1];
            minMaxColor(bySpeed.gradient, clamp01((p.speed - lo) / Math.max(hi - lo, 1e-6)), p.r[5], colorScratch2);
            for (let k = 0; k < 4; k += 1) out[k] *= colorScratch2[k];
        }
        out[0] = toLinear(out[0]); out[1] = toLinear(out[1]); out[2] = toLinear(out[2]);
        return out;
    }

    pushTrailPoint(p, now) {
        p.trail.push([p.px, p.py, p.pz, now, this.trails.sizeAffectsWidth === false ? 1 : this.sizeOf(p)[0]]);
        if (p.trail.length > MAX_TRAIL_POINTS) p.trail.shift();
    }

    updateTrail(p, now) {
        const trail = this.trails;
        const t = clamp01(p.age / p.life);
        let life = minMax(trail.lifetime, t, p.r[1], 1) * p.life;
        if (trail.sizeAffectsLifetime) life *= this.sizeOf(p)[0];
        p.trailLife = life;
        const last = p.trail[p.trail.length - 1];
        const min = trail.minVertexDistance || 0;
        if (!last || length3(p.px - last[0], p.py - last[1], p.pz - last[2]) >= min) this.pushTrailPoint(p, now);
        while (p.trail.length > 1 && now - p.trail[0][3] > life) p.trail.shift();
    }
}

// --- Drawing ---------------------------------------------------------------------------
function quadGeometry() {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    return geometry;
}

function effectMaterial(info, texture, vertexShader, extraUniforms = {}) {
    const blend = BLENDS[info.blend] || BLENDS.alpha;
    // _Color × _BaseColor (0.5 on most effects, 1 on the firework glows) matches the recording's
    // brightness; the game's effect shader itself is a ShaderGraph that is not exported.
    const base = info.baseColor || [1, 1, 1, 1];
    const color = info.color || [1, 1, 1, 1];
    const tint = [0, 1, 2].map(k => toLinear(color[k]) * base[k]);
    const material = new THREE.ShaderMaterial({
        vertexShader, fragmentShader: FRAGMENT,
        uniforms: {
            map: { value: texture },
            uColor: { value: new THREE.Vector4(tint[0], tint[1], tint[2], color[3]) },
            uBlend: { value: blend.uBlend },
            uTiling: { value: new THREE.Vector4(...(info.tiling || [1, 1, 0, 0])) },
            ...extraUniforms,
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        ...Object.fromEntries(Object.entries(blend).filter(([key]) => key !== 'uBlend')),
    });
    material.userData.outlineParameters = { visible: false, keepAlive: true };
    return material;
}

class SystemView {
    constructor(sim, materials, textures, order) {
        this.sim = sim;
        this.meshes = [];
        const renderer = sim.def.renderer;
        const info = renderer.material && materials[renderer.material];
        const isCmovWhiteCard = /(?:^|\/)cmov-/i.test(sim.def.path || '')
            && /white-area|eff_ps_cmn_tex_white/i.test(`${renderer.material || ''} ${info?.texture || ''}`);
        // Mesh render mode (flare shine) and systems without a particle material only feed trails.
        if (info && renderer.enabled && renderer.mode !== 4 && renderer.mode !== 5 && !isCmovWhiteCard) {
            const capacity = sim.maxParticles;
            const geometry = quadGeometry();
            const attribute = (name, size) => {
                const buffer = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
                buffer.setUsage(THREE.DynamicDrawUsage);
                geometry.setAttribute(name, buffer);
                return buffer;
            };
            this.attributes = { iPos: attribute('iPos', 3), iSize: attribute('iSize', 3), iRot: attribute('iRot', 3),
                iColor: attribute('iColor', 4), iUv: attribute('iUv', 4), iVel: attribute('iVel', 3) };
            geometry.instanceCount = 0;
            const mode = renderer.mode === 1 ? 1 : renderer.alignment === 1 || renderer.alignment === 2 ? 2 : 0;
            const material = effectMaterial(info, textures[info.texture], PARTICLE_VERTEX, {
                uMode: { value: mode },
                uLengthScale: { value: renderer.lengthScale ?? 2 },
                uVelocityScale: { value: renderer.velocityScale ?? 0 },
                uMaxSize: { value: renderer.maxParticleSize ?? 0.5 },
            });
            this.particles = this.mesh(geometry, material, order + (info.blend === 'opaque' ? 0 : 1));
        }
        const trailInfo = sim.trails && materials[renderer.trailMaterial];
        if (trailInfo) {
            const geometry = new THREE.BufferGeometry();
            this.trailGeometry = geometry;
            this.trailCapacity = 0;
            this.points = [];
            this.head = [0, 0, 0, 0, 0];
            this.tint = [1, 1, 1, 1];
            const material = effectMaterial(trailInfo, textures[trailInfo.texture], TRAIL_VERTEX);
            this.trailMesh = this.mesh(geometry, material, order + (trailInfo.blend === 'opaque' ? 0 : 1));
        }
    }

    mesh(geometry, material, order) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        mesh.userData.gkNoVelocity = true;
        mesh.name = `effect ${this.sim.def.path}`;
        mesh.visible = false;
        this.meshes.push(mesh);
        return mesh;
    }

    hide() {
        for (const mesh of this.meshes) mesh.visible = false;
    }

    draw(cameraLocal) {
        if (this.particles) this.drawParticles();
        if (this.trailMesh) this.drawTrails(cameraLocal);
    }

    drawParticles() {
        const sim = this.sim;
        const a = this.attributes;
        const uv = sim.modules.UVModule;
        const tilesX = uv?.tilesX || 1, tilesY = uv?.tilesY || 1;
        const pos = a.iPos.array, sizes = a.iSize.array, rot = a.iRot.array, colors = a.iColor.array, vel = a.iVel.array, uvs = a.iUv.array;
        let n = 0;
        for (const p of sim.particles) {
            if (n >= sim.maxParticles) break;
            const t = clamp01(p.age / p.life);
            const size = sim.sizeOf(p);
            const color = sim.colorOf(p, colorScratch);
            const i3 = n * 3, i4 = n * 4;
            pos[i3] = p.px; pos[i3 + 1] = p.py; pos[i3 + 2] = p.pz;
            sizes[i3] = size[0]; sizes[i3 + 1] = size[1]; sizes[i3 + 2] = size[2];
            rot[i3] = p.rx; rot[i3 + 1] = p.ry; rot[i3 + 2] = p.rz;
            colors[i4] = color[0]; colors[i4 + 1] = color[1]; colors[i4 + 2] = color[2]; colors[i4 + 3] = color[3];
            vel[i3] = p.vx + p.ax; vel[i3 + 1] = p.vy + p.ay; vel[i3 + 2] = p.vz + p.az;
            let frame = 0;
            if (uv) {
                const frames = uv.animationType === 1 ? tilesX : tilesX * tilesY;
                let x = minMax(uv.frameOverTime, t, p.r[7]) * (uv.cycles || 1) + minMax(uv.startFrame, t, p.r[8]);
                x -= Math.floor(x);
                frame = Math.min(Math.floor(x * frames), frames - 1);
                if (uv.animationType === 1) {
                    const row = uv.rowMode === 1 ? Math.floor(p.r[9] * tilesY) % tilesY : uv.rowIndex || 0;
                    frame += row * tilesX;
                }
            }
            const col = frame % tilesX, row = Math.floor(frame / tilesX);
            uvs[i4] = col / tilesX; uvs[i4 + 1] = 1 - (row + 1) / tilesY; uvs[i4 + 2] = 1 / tilesX; uvs[i4 + 3] = 1 / tilesY;
            n += 1;
        }
        for (const attribute of Object.values(a)) attribute.needsUpdate = true;
        this.particles.geometry.instanceCount = n;
        this.particles.visible = n > 0;
    }

    drawTrails(cameraLocal) {
        const sim = this.sim;
        const trail = sim.trails;
        const owners = sim.ghosts.length ? [...sim.particles, ...sim.ghosts] : sim.particles;
        let vertices = 0;
        for (const p of owners) if (p.trail?.length) vertices += (p.trail.length + 1) * 2;
        if (vertices > this.trailCapacity) {
            this.trailCapacity = Math.ceil(vertices * 1.5);
            const g = this.trailGeometry;
            g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.trailCapacity * 3), 3).setUsage(THREE.DynamicDrawUsage));
            g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.trailCapacity * 2), 2).setUsage(THREE.DynamicDrawUsage));
            g.setAttribute('color4', new THREE.BufferAttribute(new Float32Array(this.trailCapacity * 4), 4).setUsage(THREE.DynamicDrawUsage));
            g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.trailCapacity * 3), 1).setUsage(THREE.DynamicDrawUsage));
        }
        const g = this.trailGeometry;
        const position = g.attributes.position?.array;
        const uvs = g.attributes.uv?.array;
        const colors = g.attributes.color4?.array;
        const index = g.index?.array;
        let v = 0, i = 0;
        const points = this.points;
        const head = this.head;
        const tint = this.tint;
        const along = tmpV;
        const toCamera = tmpD;
        const side = tmpAxis;
        for (const p of owners) {
            if (!p.trail?.length) continue;
            points.length = 0;
            if (p.diedAt === undefined) {
                head[0] = p.px; head[1] = p.py; head[2] = p.pz; head[3] = sim.time;
                head[4] = trail.sizeAffectsWidth === false ? 1 : sim.sizeOf(p)[0];
                points.push(head);
            }
            for (let k = p.trail.length - 1; k >= 0; k -= 1) points.push(p.trail[k]);
            if (points.length < 2) continue;
            const t = clamp01(p.age / p.life);
            if (trail.inheritParticleColor) sim.colorOf(p, colorScratch);
            else colorScratch[0] = colorScratch[1] = colorScratch[2] = colorScratch[3] = 1;
            minMaxColor(trail.colorOverLifetime, t, p.r[5], colorScratch2);
            for (let k = 0; k < 3; k += 1) tint[k] = colorScratch[k] * toLinear(colorScratch2[k]);
            tint[3] = colorScratch[3] * colorScratch2[3];
            let total = 0;
            for (let k = 1; k < points.length; k += 1) {
                total += length3(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1], points[k][2] - points[k - 1][2]);
            }
            let distance = 0;
            const first = v;
            for (let k = 0; k < points.length; k += 1) {
                const point = points[k];
                if (k > 0) distance += length3(point[0] - points[k - 1][0], point[1] - points[k - 1][1], point[2] - points[k - 1][2]);
                const a = points[Math.max(k - 1, 0)], b = points[Math.min(k + 1, points.length - 1)];
                along.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
                toCamera.set(cameraLocal.x - point[0], cameraLocal.y - point[1], cameraLocal.z - point[2]);
                side.crossVectors(along, toCamera);
                if (side.lengthSq() < 1e-12) side.set(1, 0, 0);
                side.normalize();
                const u = total > 0 ? distance / total : k / (points.length - 1);
                const width = point[4] * minMax(trail.widthOverTrail, u, p.r[6], 1) * 0.5;
                let cr = tint[0], cg = tint[1], cb = tint[2], ca = tint[3];
                if (trail.colorOverTrail?.m !== 0) {
                    minMaxColor(trail.colorOverTrail, u, p.r[6], colorScratch2);
                    cr *= toLinear(colorScratch2[0]); cg *= toLinear(colorScratch2[1]); cb *= toLinear(colorScratch2[2]); ca *= colorScratch2[3];
                } else if (trail.colorOverTrail) {
                    const c = trail.colorOverTrail.max;
                    cr *= toLinear(c[0]); cg *= toLinear(c[1]); cb *= toLinear(c[2]); ca *= c[3];
                }
                let texU = u;
                if (trail.textureMode === 1) texU = distance * (trail.textureScale?.[0] || 1);
                else if (trail.textureMode === 2) texU = k / (points.length - 1);
                else if (trail.textureMode === 3) texU = k;
                for (let s = -1; s <= 1; s += 2) {
                    position[v * 3] = point[0] + side.x * width * s;
                    position[v * 3 + 1] = point[1] + side.y * width * s;
                    position[v * 3 + 2] = point[2] + side.z * width * s;
                    uvs[v * 2] = texU;
                    uvs[v * 2 + 1] = s < 0 ? 0 : 1;
                    colors[v * 4] = cr; colors[v * 4 + 1] = cg; colors[v * 4 + 2] = cb; colors[v * 4 + 3] = ca;
                    v += 1;
                }
            }
            for (let k = 0; k < points.length - 1; k += 1) {
                const o = first + k * 2;
                index[i++] = o; index[i++] = o + 1; index[i++] = o + 2;
                index[i++] = o + 1; index[i++] = o + 3; index[i++] = o + 2;
            }
        }
        if (g.attributes.position) {
            for (const name of ['position', 'uv', 'color4']) g.attributes[name].needsUpdate = true;
            g.index.needsUpdate = true;
        }
        g.setDrawRange(0, i);
        this.trailMesh.visible = i > 0;
    }
}

class ClipPlayer {
    constructor(clip, sims, views) {
        this.clip = clip;
        this.sims = sims;
        this.views = views;
        this.time = null;
        this.window = Math.max(...sims.map(sim => sim.maxLifetime + (sim.delay || 0)), 1) + 2;
        this.hasSubEmitters = sims.some(sim => sim.subEmitters.length > 0);
    }

    stop() {
        if (this.time === null) return;
        this.time = null;
        for (const sim of this.sims) { sim.particles.length = 0; sim.ghosts.length = 0; sim.subJobs.length = 0; }
        for (const view of this.views) view.hide();
    }

    advanceLockstep(target, step = STEP) {
        let clock = this.sims[0]?.time ?? target;
        while (clock < target - 1e-6) {
            const dt = Math.min(step, target - clock);
            for (const sim of this.sims) {
                sim.step(dt);
                sim.time += dt;
            }
            clock += dt;
        }
    }

    update(time, cameraLocal) {
        const clip = this.clip;
        const local = time - clip.start;
        if (local < 0 || local >= clip.duration) { this.stop(); return; }
        const target = (local + (clip.clipIn || 0)) * (clip.timeScale || 1);
        if (this.time === null || target < this.time || target - this.time > 1) {
            // Seek: particles older than the longest lifetime are gone, so warm up only that window.
            const from = this.hasSubEmitters ? 0 : target - this.window;
            for (const sim of this.sims) {
                if (!this.hasSubEmitters && sim.prewarm && from < 0) sim.resetWarm(clip.seed || 0);
                else sim.reset(clip.seed || 0, Math.max(-sim.prewarm, from));
            }
            if (this.hasSubEmitters) {
                const start = this.sims[0]?.time ?? 0;
                const far = target - start > CATCH_UP_SPAN;
                if (far) this.advanceLockstep(target - CATCH_UP_SPAN, WARM_STEP);
                this.advanceLockstep(target, far ? CATCH_UP_STEP : STEP);
            } else {
                for (const sim of this.sims) {
                    const far = target - sim.time > CATCH_UP_SPAN;
                    if (far) sim.advance(target - CATCH_UP_SPAN, WARM_STEP);
                    sim.advance(target, far ? CATCH_UP_STEP : STEP);
                }
            }
        } else if (this.hasSubEmitters) {
            this.advanceLockstep(target);
        } else {
            for (const sim of this.sims) sim.advance(target);
        }
        this.time = target;
        for (const view of this.views) view.draw(cameraLocal);
    }
}

// Older Unity exports used Python's bare Infinity for constant particle
// lifetimes. Repair only that field, without touching names or arbitrary JSON.
export function parseLiveEffects(text) {
    const data = JSON.parse(text.includes('Infinity') ? text.replace(
        /("startLifetime"\s*:\s*\{[^{}]*?"s"\s*:\s*)Infinity(?=\s*[,}])/g, '$1"Infinity"') : text);
    for (const system of data.systems || []) {
        const life = system.modules?.InitialModule?.startLifetime;
        if (life?.s === 'Infinity') life.s = Infinity;
    }
    return data;
}

export class LiveEffects {
    constructor(data, textures) {
        this.data = data;
        this.group = new THREE.Group();
        this.group.name = 'Gakumas live effects';
        this.group.scale.set(-1, 1, 1); // Unity space under the glTF-space scene root
        const materials = data.materials || {};
        const groups = data.clips.map(clip => clip.systems);
        this.clips = data.clips.map((clip, c) => {
            const sims = [];
            const views = [];
            const simByIndex = new Map();
            groups[c].forEach((index, k) => {
                const def = data.systems[index];
                if ((!def?.active && !def?.subEmitter) || !def.modules?.InitialModule) return;
                const sim = new SystemSim(def, materials);
                sims.push(sim);
                simByIndex.set(index, sim);
                const view = new SystemView(sim, materials, textures, 30 + k * 2);
                if (!view.meshes.length) return;
                views.push(view);
                for (const mesh of view.meshes) this.group.add(mesh);
            });
            for (const sim of sims) {
                const subs = sim.def.modules?.SubModule?.subEmitters;
                if (!Array.isArray(subs)) continue;
                for (const se of subs) {
                    const targetSim = simByIndex.get(se.emitter);
                    if (!targetSim || targetSim === sim) continue;
                    targetSim.isSubEmitter = true;
                    sim.subEmitters.push({
                        sim: targetSim,
                        type: se.type ?? 0,
                        properties: se.properties ?? 0,
                        probability: se.emitProbability ?? 1,
                    });
                }
            }
            return new ClipPlayer(clip, sims, views);
        }).filter(player => player.views.length);
        this.cameraLocal = new THREE.Vector3();
    }

    static async load(url) {
        const data = parseLiveEffects(await (await fetch(url)).text());
        const base = url.replace(/[^/]*$/, '');
        const loader = new THREE.TextureLoader();
        const textures = {};
        const names = new Set(Object.values(data.materials || {}).map(info => info.texture).filter(Boolean));
        await Promise.all([...names].map(async name => {
            const texture = await loader.loadAsync(base + name);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            textures[name] = texture;
        }));
        return new LiveEffects(data, textures);
    }

    /** Fill the prewarm caches one system per macrotask so clip starts don't stall playback. */
    async warmUp() {
        for (const clip of this.clips) {
            for (const sim of clip.sims) {
                if (!sim.prewarm || sim.warmState) continue;
                await new Promise(resolve => setTimeout(resolve, 0));
                if (clip.time !== null) continue;
                sim.resetWarm(clip.clip.seed || 0);
                sim.particles.length = 0;
                sim.ghosts.length = 0;
            }
        }
    }

    get clipCount() {
        return this.clips.length;
    }

    /** Simulate every clip to `time` (seconds on the live clock) and rebuild its geometry. */
    update(time, camera) {
        if (camera) {
            this.group.updateWorldMatrix(true, false);
            this.cameraLocal.setFromMatrixPosition(camera.matrixWorld);
            this.group.worldToLocal(this.cameraLocal);
        }
        for (const clip of this.clips) clip.update(time, this.cameraLocal);
    }
}
