import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCurve, LiveEffects, minMax, minMaxColor, parseLiveEffects } from '../gakumas-live-effects.js';

const close = (actual, expected, epsilon = 1e-6) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const constant = s => ({ m: 0, s, n: 0, max: null, min: null });
const white = { m: 0, max: [1, 1, 1, 1], min: [1, 1, 1, 1], gmax: null, gmin: null };

test('curves interpolate Hermite keys, wrap after the last key and treat null slopes as steps', () => {
    const linear = { k: [[0, 0, 1, 1], [1, 1, 1, 1]], pre: 2, post: 2 };
    close(evaluateCurve(linear, 0.25), 0.25);
    close(evaluateCurve(linear, 3), 1);
    const loop = { k: [[0, 0, 1, 1], [0.5, 0.5, 1, 1]], pre: 2, post: 1 };
    close(evaluateCurve(loop, 0.6), 0.1);
    const pingPong = { k: [[0, 0, 1, 1], [0.5, 0.5, 1, 1]], pre: 2, post: 0 };
    close(evaluateCurve(pingPong, 0.6), 0.4);
    const step = { k: [[0, 2, 0, null], [1, 5, null, 0]], pre: 2, post: 2 };
    assert.equal(evaluateCurve(step, 0.9), 2);
});

test('MinMaxCurve and MinMaxGradient modes', () => {
    assert.equal(minMax(constant(3), 0.5, 0.9), 3);
    close(minMax({ m: 3, s: 12, n: 10 }, 0, 0.5), 11);
    close(minMax({ m: 1, s: 2, max: { k: [[0, 0, 1, 1], [1, 1, 1, 1]], pre: 2, post: 2 } }, 0.5, 0), 1);
    const gradient = { mode: 0, c: [[0, 1, 0, 0], [1, 0, 0, 1]], a: [[0, 1], [1, 0]] };
    const out = minMaxColor({ m: 1, gmax: gradient }, 0.5, 0, [0, 0, 0, 0]);
    out.forEach((value, k) => close(value, [0.5, 0, 0.5, 0.5][k]));
    const random = minMaxColor({ m: 4, gmax: gradient }, 0, 1, [0, 0, 0, 0]);
    random.forEach((value, k) => close(value, [0, 0, 1, 0][k]));
});

function burstSystem() {
    return {
        path: 'ParticleSystem/test/ps', active: true, position: [0, 1, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1],
        lengthInSec: 1, simulationSpeed: 1, looping: false, prewarm: false, startDelay: constant(0), randomSeed: 7,
        modules: {
            InitialModule: { startLifetime: constant(2), startSpeed: constant(10), startSize: constant(0.1),
                startColor: white, gravityModifier: constant(0), maxNumParticles: 50 },
            ShapeModule: { type: 4, angle: 0, radius: { value: 0.0001 }, radiusThickness: 1, arc: { value: 360 },
                m_Position: [0, 0, 0], m_Rotation: [-90, 0, 0], m_Scale: [1, 1, 1] },
            EmissionModule: { rateOverTime: constant(0), m_Bursts: [{ time: 0, countCurve: constant(5), cycleCount: 1, repeatInterval: 0.01, probability: 1 }] },
            ClampVelocityModule: { magnitude: constant(1), dampen: 1, drag: constant(0) },
        },
        renderer: { mode: 0, enabled: true, material: 'm', trailMaterial: null, alignment: 0, maxParticleSize: 0.5 },
    };
}

test('a clip simulates at clip-local time, is deterministic on seek and hides outside its window', () => {
    const data = {
        clips: [{ track: 'test', start: 5, duration: 1, clipIn: 0, timeScale: 1, seed: 3, systems: [0] }],
        systems: [burstSystem()],
        materials: { m: { texture: null, blend: 'add', color: [1, 1, 1, 1], baseColor: [1, 1, 1, 1], tiling: [1, 1, 0, 0] } },
    };
    const effects = new LiveEffects(data, {});
    effects.update(4.9);
    assert.equal(effects.clips[0].sims[0].particles.length, 0);
    effects.update(5.5);
    const sim = effects.clips[0].sims[0];
    assert.equal(sim.particles.length, 5);
    // A cone rotated -90 degrees about X fires along +Y; dampen 1 holds the speed at the 1 m/s limit.
    for (const p of sim.particles) {
        close(p.px, 0, 1e-3);
        assert.ok(p.py > 1 && p.py < 1.6, `height ${p.py}`);
        close(Math.hypot(p.vx, p.vy, p.vz), 1, 1e-6);
    }
    const heights = sim.particles.map(p => p.py);
    effects.update(5.9);
    effects.update(5.5);
    assert.deepEqual(sim.particles.map(p => p.py), heights);
    effects.update(6.2);
    assert.equal(sim.particles.length, 0);
    assert.equal(effects.group.children.every(mesh => !mesh.visible), true);
});

test('legacy and JSON-safe infinite lifetimes preserve the clip and have a finite warmup on seek', () => {
    const system = burstSystem();
    Object.assign(system, { looping: true, prewarm: true });
    system.modules.InitialModule.startLifetime = constant('Infinity');
    const json = JSON.stringify({
        clips: [{ track: 'Infinity', start: 0, duration: 10, clipIn: 0, timeScale: 1, seed: 1, systems: [0] }],
        systems: [system],
        materials: { m: { texture: null, blend: 'add', color: [1, 1, 1, 1], baseColor: [1, 1, 1, 1], tiling: [1, 1, 0, 0] } },
    });
    for (const text of [json, json.replace('"s":"Infinity"', '"s":Infinity')]) {
        const data = parseLiveEffects(text);
        assert.equal(data.clips[0].track, 'Infinity');
        const effects = new LiveEffects(data, {});
        const sim = effects.clips[0].sims[0];
        assert.equal(sim.maxLifetime, Infinity);
        assert.equal(sim.prewarm, 1);
        effects.update(6.9);
        const count = sim.particles.length;
        assert.ok(count > 5);
        effects.update(0.5);
        assert.ok(sim.particles.length < count);
        effects.update(6.9);
        assert.equal(sim.particles.length, count);
        effects.update(10.5);
        assert.equal(sim.particles.length, 0);
    }
    assert.throws(() => parseLiveEffects('{"other":Infinity}'), SyntaxError);
});

test('prewarmed looping systems are already populated when their clip starts', () => {
    const system = burstSystem();
    Object.assign(system, { looping: true, prewarm: true });
    system.modules.EmissionModule = { rateOverTime: constant(10), m_Bursts: [] };
    const data = {
        clips: [{ track: 'test', start: 0, duration: 5, clipIn: 0, timeScale: 1, seed: 1, systems: [0] }],
        systems: [system],
        materials: { m: { texture: null, blend: 'alpha', color: [1, 1, 1, 1], baseColor: [1, 1, 1, 1], tiling: [1, 1, 0, 0] } },
    };
    const effects = new LiveEffects(data, {});
    effects.update(0.01);
    const count = effects.clips[0].sims[0].particles.length;
    assert.ok(count >= 18 && count <= 21, `prewarmed count ${count}`);
});
