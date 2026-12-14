// Gakumas live equipment timeline (pure evaluation, no three.js).
//
// Reproduces the game's Campus.Live.Equipment runtime from equipment.json
// (scripts/gakumas-live/equipment.py). Per frame:
// 1. every track resets the animation data of its EquipmentValue's ids;
// 2. each active clip adds weight * curve(t) into intensity / color / v0..v3 of every id,
//    with a per-id delay (fire type Normal / Reverse) and +-1 factors (reverse flags);
//    the first EquipmentValue to touch an id in a frame owns it for that frame;
// 3. the stream job turns that into colour, intensity, pan (v0 * 90 deg) and tilt
//    (-v1 * 90 deg) plus beam parameters (spot angle, range, side thickness, flare).
// Curve time: BPM clips use phase = fract((bpm / 60 / beat) * t + 60 / bpm * beatOffset),
// other clips t / clipDuration. Constants and order follow the decompiled
// LiveEquipmentAssetBehaviour / LiveEquipmentLightAssetBehaviour / LiveEquipmentStreamJobUtility.

const FLAG = { intensity: 0x10, color: 0x20, v0: 0x80, v1: 0x100, v2: 0x200, v3: 0x400 };
const THRESHOLD = 0.004;
export const STREAM_STRIDE = 31;
// Stream layout per fixture (Float32Array, STREAM_STRIDE floats):
export const S = {
    intensity: 0, r: 1, g: 2, b: 3, a: 4,
    pan: 5, tilt: 6, hasPan: 7, hasTilt: 8,
    flareIndex: 9, spotAngle: 10,
    sideThickness: 11, flareScale: 12, rangeLimit: 13, noise: 14,
    specular: 15, realLight: 16, active: 17, v2: 18, v3: 19,
    // LiveLaser (ConvertLaser / OnApply): beams, length and radius (m), fan angle (deg), u jitter speed,
    // plus laserType (0 plane / 1 cone), lightType (0 steady / 1 strobe), on/off/delay times and clip start.
    laserCount: 20, laserLength: 21, laserRadius: 22, laserAngle: 23, laserSpeed: 24,
    laserType: 25, laserLightType: 26, laserOnTime: 27, laserOffTime: 28, laserDelay: 29, laserStart: 30,
};

// ---- Unity AnimationCurve ------------------------------------------------------------
const slope = value => (value === 'inf' ? Infinity : value === '-inf' ? -Infinity : value);

function bezierValue(k0, k1, time) {
    const t0 = k0[0], t1 = k1[0];
    const dt = t1 - t0;
    const out = slope(k0[3]);
    const inn = slope(k1[2]);
    if (!Number.isFinite(out) || !Number.isFinite(inn)) return k0[1];
    if (dt <= 0) return k1[1];
    const wOut = (k0[6] & 2) ? k0[5] : 1 / 3;
    const wIn = (k1[6] & 1) ? k1[4] : 1 / 3;
    const u = (time - t0) / dt;
    const p0 = k0[1], p3 = k1[1];
    const p1 = p0 + out * dt * wOut;
    const p2 = p3 - inn * dt * wIn;
    let s = u;
    if (wOut !== 1 / 3 || wIn !== 1 / 3) {
        // Weighted keys: solve x(s) = u for the bezier's time axis.
        const x1 = wOut, x2 = 1 - wIn;
        for (let i = 0; i < 8; i += 1) {
            const is = 1 - s;
            const x = 3 * is * is * s * x1 + 3 * is * s * s * x2 + s * s * s - u;
            const dx = 3 * is * is * x1 + 6 * is * s * (x2 - x1) + 3 * s * s * (1 - x2);
            if (Math.abs(x) < 1e-6 || dx === 0) break;
            s = Math.min(1, Math.max(0, s - x / dx));
        }
    }
    const is = 1 - s;
    return is * is * is * p0 + 3 * is * is * s * p1 + 3 * is * s * s * p2 + s * s * s * p3;
}

export function evaluateKeys(keys, time, pre = 2, post = 2) {
    if (!keys?.length) return 0;
    if (keys.length === 1) return keys[0][1];
    const start = keys[0][0];
    const end = keys[keys.length - 1][0];
    const span = end - start;
    let t = time;
    const wrap = (mode, value) => {
        if (span <= 0) return value;
        if (mode === 1) return start + ((((value - start) % span) + span) % span); // repeat
        if (mode === 0) { // ping-pong
            const cycle = ((((value - start) % (2 * span)) + 2 * span) % (2 * span));
            return start + (cycle > span ? 2 * span - cycle : cycle);
        }
        return Math.min(Math.max(value, start), end); // clamp
    };
    if (t < start) t = wrap(pre, t);
    else if (t > end) t = wrap(post, t);
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i += 1;
    return bezierValue(keys[i], keys[i + 1], t);
}

const curveDuration = curve => (curve?.mode === 1 && curve.keys?.length ? curve.keys[curve.keys.length - 1][0] : 1);

function curveValue(curve, u) {
    if (!curve) return 0;
    if (curve.mode === 0) return curve.value;
    if (curve.mode === 1) return curve.keys ? evaluateKeys(curve.keys, u, curve.pre, curve.post) : 0;
    return -1;
}

// ---- Unity Gradient ------------------------------------------------------------------
function gradientChannel(keys, t, fixed, channels) {
    if (!keys.length) return new Array(channels).fill(0);
    if (fixed) {
        for (const key of keys) if (t <= key[0]) return key.slice(1);
        return keys[keys.length - 1].slice(1);
    }
    if (t <= keys[0][0]) return keys[0].slice(1);
    for (let i = 1; i < keys.length; i += 1) {
        if (t <= keys[i][0]) {
            const a = keys[i - 1], b = keys[i];
            const u = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 1;
            return a.slice(1).map((v, k) => v + (b[k + 1] - v) * u);
        }
    }
    return keys[keys.length - 1].slice(1);
}

export function evaluateGradient(gradient, t) {
    const fixed = gradient.mode === 1;
    const rgb = gradientChannel(gradient.colors, t, fixed, 3);
    const [a] = gradientChannel(gradient.alphas, t, fixed, 1);
    return [rgb[0], rgb[1], rgb[2], a];
}

function colorValue(curve, u) {
    if (curve.mode === 0) return curve.value;
    if (curve.mode === 1 && curve.gradient) return evaluateGradient(curve.gradient, Math.min(Math.max(u, 0), 1));
    return [1, 1, 1, 1];
}

// Mathf.RoundToInt (banker's rounding).
function roundToInt(value) {
    const floor = Math.floor(value);
    const diff = value - floor;
    if (diff > 0.5) return floor + 1;
    if (diff < 0.5) return floor;
    return floor % 2 === 0 ? floor : floor + 1;
}

const smoothMix = (curve, u, fallback) => {
    const x = Math.min(Math.max(u, 0), 1);
    if (curve?.length) return evaluateKeys(curve.map(k => [k[0], k[1], k[2], k[3], 1 / 3, 1 / 3, 0]), x);
    return fallback(x);
};

export function clipWeight(clip, time) {
    let weight = 1;
    const blendIn = Math.max(clip.blendIn || 0, clip.easeIn || 0);
    const blendOut = Math.max(clip.blendOut || 0, clip.easeOut || 0);
    if (blendIn > 0 && time < clip.start + blendIn) {
        weight *= smoothMix(clip.mixIn, (time - clip.start) / blendIn, x => x * x * (3 - 2 * x));
    }
    if (blendOut > 0 && time > clip.end - blendOut) {
        weight *= smoothMix(clip.mixOut, (time - (clip.end - blendOut)) / blendOut, x => 1 - x * x * (3 - 2 * x));
    }
    return weight;
}

// ---- timeline --------------------------------------------------------------------------
const ANIM = 34; // per id: flags, owner, intensity, rgba, v0..v3, valueInt(4), valueFloat(4), lightParam(2), laser(11)
const A = { flags: 0, owner: 1, intensity: 2, r: 3, g: 4, b: 5, a: 6, v0: 7, v1: 8, v2: 9, v3: 10,
    vi0: 11, vi1: 12, vi2: 13, vi3: 14, vf0: 15, vf1: 16, vf2: 17, vf3: 18, lp0: 19, lp1: 20,
    lc: 21, ll: 22, lr: 23, la: 24, ls: 25, lt: 26, llt: 27, lon: 28, loff: 29, ldel: 30, lst: 31 };

export class EquipmentTimeline {
    constructor(data) {
        this.data = data;
        this.fixtures = data.fixtures;
        this.maxId = Math.max(0, ...data.fixtures.map(f => f.id), ...data.values.flatMap(v => v.ids)) + 1;
        this.anim = new Float64Array(this.maxId * ANIM);
        this.stream = new Float32Array(this.fixtures.length * STREAM_STRIDE);
        this.initial = new Float64Array(this.maxId * 4);
        for (const fixture of this.fixtures) {
            if (fixture.initial && fixture.id >= 0) this.initial.set(fixture.initial, fixture.id * 4);
        }
        this.values = data.values.map(v => ({ ...v, reverseSet: new Set(v.reverse) }));
        this.tracks = data.tracks.map(track => ({
            ...track,
            ends: track.clips.map(c => c.end),
            mainClips: track.clips,
        }));
        this.bpm = (data.bpm || []).slice().sort((a, b) => a.start - b.start);
        this.skipped = { rotate: 0, lookAt: 0 };
    }

    bpmAt(time) {
        if (!this.bpm.length) return 120;
        let bpm = this.bpm[0].bpm;
        for (const segment of this.bpm) if (time >= segment.start) bpm = segment.bpm;
        return bpm;
    }

    // Fills this.stream for `time` (seconds on the live timeline) and returns it.
    evaluate(time) {
        const anim = this.anim;
        anim.fill(0);
        const bpm = this.bpmAt(time);
        for (const track of this.tracks) {
            const value = this.values[track.value];
            if (!value) continue;
            for (const clip of track.clips) {
                if (time < clip.start || time >= clip.end) continue;
                const weight = clipWeight(clip, time);
                if (weight <= 0) continue;
                const local = (time - clip.start) * (clip.timeScale || 1) + (clip.clipIn || 0);
                this.applyClip(track, value, clip, local, clip.end - clip.start, weight, bpm);
            }
        }
        this.convert();
        return this.stream;
    }

    applyClip(track, value, clip, t, duration, weight, bpm) {
        const anim = this.anim;
        const ids = value.ids;
        const n = ids.length;
        const owner = value.index + 1;
        const timeScale = clip.useBpm ? (clip.beat > 0 ? bpm / 60 / clip.beat : 1) : 1;
        const offset = bpm > 0 && clip.beatOffset ? (60 / bpm) * clip.beatOffset : 0;
        const main = !clip.sub;
        if (clip.movingMode === 1 || clip.movingMode === 2) this.skipped.rotate += 1;
        for (let i = 0; i < n; i += 1) {
            const id = ids[i];
            if (id >= this.maxId) continue;
            const o = id * ANIM;
            if (anim[o + A.owner] === 0) anim[o + A.owner] = owner;
            else if (anim[o + A.owner] !== owner) continue;
            let ti = t;
            if (clip.fire === 1) ti = t - clip.delayInterval * i + clip.delayOffset;
            else if (clip.fire === 2) ti = t - clip.delayInterval * (n - 1 - i) + clip.delayOffset;
            if (ti < 0) ti = 0;
            const reverse = value.reverseSet.has(id);
            const factor = k => (((reverse || track.reverseFlags[k]) && !clip.ignoreReverse[k]) ? -1 : 1);
            const x = timeScale * ti + offset;
            const phase = curve => curveDuration(curve) * (clip.useBpm ? x % 1 : x / duration);
            let flags = anim[o + A.flags];
            if (clip.intensity?.valid) {
                anim[o + A.intensity] += curveValue(clip.intensity, phase(clip.intensity)) * weight;
                flags |= FLAG.intensity;
            }
            if (clip.color?.valid) {
                const c = colorValue(clip.color, clip.useBpm ? x % 1 : x / duration);
                anim[o + A.r] += c[0] * weight; anim[o + A.g] += c[1] * weight;
                anim[o + A.b] += c[2] * weight; anim[o + A.a] += c[3] * weight;
                flags |= FLAG.color;
            }
            ['v0', 'v1', 'v2', 'v3'].forEach((key, k) => {
                const curve = clip[key];
                if (!curve?.valid) return;
                anim[o + A[key]] += curveValue(curve, phase(curve)) * weight * factor(k);
                flags |= FLAG[key];
            });
            anim[o + A.flags] = flags;
            // LiveEquipmentLaserAssetBehaviour.OnUpdateAnimationData: count / type set, length
            // (x1000) / radius / angle added as weighted ints, randomSpeed set.
            const laser = clip.laser;
            if (main && laser) {
                anim[o + A.lc] = laser.count;
                anim[o + A.ll] += roundToInt(laser.length * 1000 * weight);
                anim[o + A.lr] += roundToInt(laser.radius * weight);
                anim[o + A.la] += roundToInt(curveValue(laser.angle, phase(laser.angle)) * weight);
                anim[o + A.ls] = laser.randomSpeed;
                anim[o + A.lt] = laser.laserType || 0;
                anim[o + A.llt] = laser.lightType || 0;
                anim[o + A.lon] = laser.lightOnTime || 0;
                anim[o + A.loff] = laser.lightOffTime || 0;
                anim[o + A.ldel] = laser.lightDelay || 0;
                anim[o + A.lst] = clip.start || 0;
            }
            const light = clip.light;
            if (main && light) {
                const init = this.initial;
                const spot = light.spotAngle !== 0 ? light.spotAngle : Math.trunc(init[id * 4 + 3]);
                anim[o + A.vi0] = 0;
                anim[o + A.vi1] = light.flareIndex;
                anim[o + A.vi2] = 0;
                anim[o + A.vi3] += roundToInt(spot * weight);
                anim[o + A.vf0] += (light.sideThickness >= 0.01 ? light.sideThickness : init[id * 4]) * weight;
                anim[o + A.vf1] += light.flareScale * weight;
                anim[o + A.vf2] += (light.rangeLimit >= 0.01 ? light.rangeLimit : init[id * 4 + 2]) * weight;
                anim[o + A.vf3] += light.noiseIntensity * weight;
                if (light.specular?.valid) anim[o + A.lp0] += curveValue(light.specular, phase(light.specular)) * weight;
                if (light.realLight?.valid) anim[o + A.lp1] += curveValue(light.realLight, phase(light.realLight)) * weight;
            }
        }
    }

    // LiveEquipmentStreamJobUtility.ConvertLight for every fixture.
    convert() {
        const anim = this.anim;
        const stream = this.stream;
        stream.fill(0);
        this.fixtures.forEach((fixture, index) => {
            const s = index * STREAM_STRIDE;
            const id = fixture.id;
            if (id < 0 || id >= this.maxId) return;
            const o = id * ANIM;
            const flags = anim[o + A.flags];
            const clip = v => (v <= THRESHOLD ? 0 : v);
            stream[s + S.intensity] = flags & FLAG.intensity ? clip(anim[o + A.intensity]) : 1;
            if (flags & FLAG.color) {
                stream[s + S.r] = clip(anim[o + A.r]); stream[s + S.g] = clip(anim[o + A.g]);
                stream[s + S.b] = clip(anim[o + A.b]); stream[s + S.a] = clip(anim[o + A.a]);
            }
            if (flags & FLAG.v0) { stream[s + S.pan] = anim[o + A.v0] * 90; stream[s + S.hasPan] = 1; }
            if (flags & FLAG.v1) { stream[s + S.tilt] = -anim[o + A.v1] * 90; stream[s + S.hasTilt] = 1; }
            stream[s + S.flareIndex] = anim[o + A.vi1];
            stream[s + S.spotAngle] = anim[o + A.vi3];
            stream[s + S.sideThickness] = anim[o + A.vf0];
            stream[s + S.flareScale] = anim[o + A.vf1];
            stream[s + S.rangeLimit] = anim[o + A.vf2];
            stream[s + S.noise] = anim[o + A.vf3];
            stream[s + S.specular] = anim[o + A.lp0];
            stream[s + S.realLight] = anim[o + A.lp1];
            stream[s + S.active] = anim[o + A.owner] ? 1 : 0;
            stream[s + S.v2] = anim[o + A.v2];
            stream[s + S.v3] = anim[o + A.v3];
            stream[s + S.laserCount] = anim[o + A.lc];
            stream[s + S.laserLength] = anim[o + A.ll] * 0.001;
            stream[s + S.laserRadius] = anim[o + A.lr] * 0.001;
            stream[s + S.laserAngle] = anim[o + A.la];
            stream[s + S.laserSpeed] = anim[o + A.ls];
            stream[s + S.laserType] = anim[o + A.lt];
            stream[s + S.laserLightType] = anim[o + A.llt];
            stream[s + S.laserOnTime] = anim[o + A.lon];
            stream[s + S.laserOffTime] = anim[o + A.loff];
            stream[s + S.laserDelay] = anim[o + A.ldel];
            stream[s + S.laserStart] = anim[o + A.lst];
        });
    }
}
