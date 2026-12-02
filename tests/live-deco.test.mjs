import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveDecoTimeline } from '../gakumas-live-deco.js';

test('LiveDecoTimeline interpolates baked colour and intensity samples', () => {
    const timeline = new LiveDecoTimeline({
        fps: 2,
        tracks: [
            { path: 'DecoLight/DecoRoot_00/Deco_00', samples: [[1, 0, 0, 0], [0, 1, 0, 2]] },
            { path: 'DecoLight/DecoRoot_01/Deco_01', samples: [[0, 0, 1, 2], [0, 0, 1, 0]] },
        ],
    });
    assert.deepEqual(timeline.evaluate(0), { color: [0, 0, 1], intensity: 2 });
    assert.deepEqual(timeline.evaluate(0.25), { color: [0.25, 0.25, 0.5], intensity: 1 });
});

test('LiveDecoTimeline handles missing tracks and clamps after the final sample', () => {
    assert.equal(new LiveDecoTimeline({ tracks: [] }).evaluate(0), null);
    const timeline = new LiveDecoTimeline({ fps: 1, tracks: [{ samples: [[0.2, 0.4, 0.6, 0.8]] }] });
    const glow = timeline.evaluate(100);
    glow.color.forEach((value, index) => assert.ok(Math.abs(value - [0.2, 0.4, 0.6][index]) < 1e-12));
    assert.equal(glow.intensity, 0.8);
});

test('deco tracks stay independent and preserve their zero-intensity opening', () => {
    const timeline = new LiveDecoTimeline({
        fps: 1,
        tracks: [
            { path: 'DecoLight/DecoRoot_00/Deco_00', samples: [[1, 0.8, 0.5, 0], [1, 0.8, 0.5, 0.5]] },
            { path: 'DecoLight/DecoRoot_01/Deco_01', samples: [[0.5, 0.7, 1, 0], [0.5, 0.7, 1, 1]] },
        ],
    });
    assert.deepEqual(timeline.evaluateTrack('DecoLight/DecoRoot_00/Deco_00', 0), { color: [1, 0.8, 0.5], intensity: 0 });
    assert.deepEqual(timeline.evaluateTrack('DecoLight/DecoRoot_00/Deco_00', 1), { color: [1, 0.8, 0.5], intensity: 0.5 });
    assert.deepEqual(timeline.evaluateTrack('DecoLight/DecoRoot_01/Deco_01', 1), { color: [0.5, 0.7, 1], intensity: 1 });
    assert.equal(timeline.evaluateTrack('missing', 1), null);
});
