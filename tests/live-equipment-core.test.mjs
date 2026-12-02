import assert from 'node:assert/strict';
import test from 'node:test';
import { EquipmentTimeline, S, STREAM_STRIDE, evaluateGradient, evaluateKeys } from '../gakumas-live-equipment-core.js';

const constant = value => ({ valid: true, mode: 0, value });
const off = { valid: false, mode: 0, value: 0 };

function clip(overrides = {}) {
    return {
        start: 0, end: 10, blendIn: 0, blendOut: 0, easeIn: 0, easeOut: 0, timeScale: 1, clipIn: 0,
        sub: false, fire: 0, delayInterval: 0, delayOffset: 0, useBpm: false, beat: 1, beatOffset: 0,
        ignoreReverse: [false, false, false, false], movingMode: 0,
        intensity: constant(1), color: { valid: true, mode: 0, value: [1, 0.5, 0.25, 1] },
        v0: off, v1: off, v2: off, v3: off,
        light: { spotAngle: 20, sideThickness: 0.5, rangeLimit: 12, noiseIntensity: 0.3, flareIndex: 2, flareScale: 0.4, specular: off, realLight: off },
        ...overrides,
    };
}

function rig({ fixtures = [0, 1, 2], tracks, values }) {
    return new EquipmentTimeline({
        bpm: [{ start: 0, end: 100, bpm: 120 }],
        fixtures: fixtures.map(id => ({ id, type: 'light', initial: [0.2, 0, 8, 30] })),
        values: values || [{ index: 0, ids: fixtures, reverse: [] }],
        tracks,
    });
}

const at = (stream, index, key) => stream[index * STREAM_STRIDE + S[key]];

test('AnimationCurve: hermite with zero slopes is smoothstep, clamp and repeat wrap', () => {
    const keys = [[0, 0, 0, 0, 1 / 3, 1 / 3, 0], [1, 1, 0, 0, 1 / 3, 1 / 3, 0]];
    assert.ok(Math.abs(evaluateKeys(keys, 0.5) - 0.5) < 1e-9);
    assert.ok(Math.abs(evaluateKeys(keys, 0.25) - 0.15625) < 1e-6);
    assert.equal(evaluateKeys(keys, 2, 2, 2), 1);
    assert.ok(Math.abs(evaluateKeys(keys, 1.25, 1, 1) - 0.15625) < 1e-6);
    const stepped = [[0, 3, 0, 'inf', 1 / 3, 1 / 3, 0], [1, 7, 0, 0, 1 / 3, 1 / 3, 0]];
    assert.equal(evaluateKeys(stepped, 0.9), 3);
});

test('Gradient: blend interpolates, fixed takes the first key at or after t', () => {
    const gradient = { mode: 0, colors: [[0, 1, 0, 0], [1, 0, 0, 1]], alphas: [[0, 1], [1, 1]] };
    assert.deepEqual(evaluateGradient(gradient, 0.5).map(v => +v.toFixed(3)), [0.5, 0, 0.5, 1]);
    const fixed = { mode: 1, colors: [[0.33, 1, 0, 0], [0.66, 0, 1, 0], [1, 0, 0, 1]], alphas: [[0, 1], [1, 1]] };
    assert.deepEqual(evaluateGradient(fixed, 0.5).slice(0, 3), [0, 1, 0]);
    assert.deepEqual(evaluateGradient(fixed, 0.1).slice(0, 3), [1, 0, 0]);
});

test('no active clip: colour off, intensity defaults to 1', () => {
    const timeline = rig({ tracks: [{ value: 0, reverseFlags: [false, false, false, false], clips: [clip({ start: 5, end: 6 })] }] });
    const stream = timeline.evaluate(1);
    assert.equal(at(stream, 0, 'intensity'), 1);
    assert.equal(at(stream, 0, 'r'), 0);
});

test('light clip: colour, pan/tilt in degrees, beam parameters', () => {
    const timeline = rig({ tracks: [{ value: 0, reverseFlags: [false, false, false, false], clips: [clip({ v0: constant(0.5), v1: constant(0.25) })] }] });
    const stream = timeline.evaluate(1);
    assert.equal(at(stream, 0, 'r'), 1);
    assert.equal(at(stream, 0, 'pan'), 45);
    assert.equal(at(stream, 0, 'tilt'), -22.5);
    assert.equal(at(stream, 0, 'spotAngle'), 20);
    assert.equal(at(stream, 0, 'flareIndex'), 2);
    assert.ok(Math.abs(at(stream, 0, 'rangeLimit') - 12) < 1e-6);
});

test('fire Normal delays each id by its index; reverse ids flip v0', () => {
    const ramp = { valid: true, mode: 1, value: 0, keys: [[0, 0, 1, 1, 1 / 3, 1 / 3, 0], [1, 1, 1, 1, 1 / 3, 1 / 3, 0]], pre: 2, post: 2 };
    const timeline = rig({
        values: [{ index: 0, ids: [0, 1, 2], reverse: [2] }],
        tracks: [{ value: 0, reverseFlags: [false, false, false, false], clips: [clip({ fire: 1, delayInterval: 1, v0: ramp })] }],
    });
    const stream = timeline.evaluate(5);
    // Non-BPM curves run over the clip: u = t / duration.
    assert.ok(Math.abs(at(stream, 0, 'pan') - 0.5 * 90) < 1e-6);
    assert.ok(Math.abs(at(stream, 1, 'pan') - 0.4 * 90) < 1e-6);
    assert.ok(Math.abs(at(stream, 2, 'pan') + 0.3 * 90) < 1e-6);
});

test('BPM clips loop every `beat` beats', () => {
    const ramp = { valid: true, mode: 1, value: 0, keys: [[0, 0, 1, 1, 1 / 3, 1 / 3, 0], [1, 1, 1, 1, 1 / 3, 1 / 3, 0]], pre: 2, post: 2 };
    const timeline = rig({ tracks: [{ value: 0, reverseFlags: [false, false, false, false], clips: [clip({ useBpm: true, beat: 2, intensity: ramp })] }] });
    // 120 bpm, 2 beats per cycle = 1 s; t = 1.25 s -> phase 0.25.
    assert.ok(Math.abs(at(timeline.evaluate(1.25), 0, 'intensity') - 0.25) < 1e-6);
});

test('the first EquipmentValue to touch an id owns it for the frame', () => {
    const timeline = rig({
        values: [{ index: 0, ids: [0], reverse: [] }, { index: 1, ids: [0], reverse: [] }],
        tracks: [
            { value: 0, reverseFlags: [false, false, false, false], clips: [clip({ intensity: constant(0.5) })] },
            { value: 1, reverseFlags: [false, false, false, false], clips: [clip({ intensity: constant(0.9) })] },
        ],
    });
    assert.equal(at(timeline.evaluate(1), 0, 'intensity'), 0.5);
});

test('laser clip: count set, length / radius / fan angle weighted, sub clips leave them', () => {
    const laser = { laserType: 0, lightType: 0, count: 10, length: 30, radius: 10, angle: constant(45), randomSpeed: 150 };
    const timeline = rig({ tracks: [{ value: 0, reverseFlags: [false, false, false, false], clips: [
        clip({ light: null, laser }),
        clip({ light: null, sub: true, laser: { ...laser, count: 3, length: 99 } }),
    ] }] });
    const stream = timeline.evaluate(1);
    assert.equal(at(stream, 0, 'laserCount'), 10);
    assert.equal(at(stream, 0, 'laserLength'), 30);
    assert.ok(Math.abs(at(stream, 0, 'laserRadius') - 0.01) < 1e-9);
    assert.equal(at(stream, 0, 'laserAngle'), 45);
    assert.equal(at(stream, 0, 'laserSpeed'), 150);
    const empty = rig({ tracks: [{ value: 0, reverseFlags: [false, false, false, false], clips: [clip({ light: null })] }] }).evaluate(1);
    assert.equal(at(empty, 0, 'laserCount'), 0);
});
