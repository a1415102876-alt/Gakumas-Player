import test from 'node:test';
import assert from 'node:assert/strict';
import { planLiveClip } from '../gakumas-live-export.js';

test('Live clips snap adjacent boundaries onto the same exclusive 60 Hz grid', () => {
    const a = planLiveClip(169.033333, { end: 139.39183 });
    const b = planLiveClip(169.033333, { start: 139.39183, end: 143.39183 });
    const c = planLiveClip(169.033333, { start: 143.39183 });
    assert.equal(a.frameCount, b.first);
    assert.equal(b.frameCount, 240);
    assert.equal(b.first + b.frameCount, c.first);
    assert.equal(c.first + c.frameCount, 10142);
    assert.equal(b.audioAt, b.first / 60);
});

test('Live pre-roll never precedes zero or changes the selected audio time', () => {
    assert.deepEqual(planLiveClip(5, { start: 0.25, end: 1 }, 0.75), { first: 15, frameCount: 45, warmup: 15, audioAt: -0.5 });
    assert.deepEqual(planLiveClip(5, { start: 2 }, -0.125), { first: 120, frameCount: 180, warmup: 60, audioAt: 2.125 });
    assert.equal(planLiveClip(5).warmup, 0);
});

test('Live clip rejects reversed, out of range, sub-frame and unbounded intervals', () => {
    for (const [start, end] of [[1, 0], [1, 1], [0, 0.002], [NaN, 1], [-1, 2], [0, 5.5], [1, Infinity]]) {
        assert.throws(() => planLiveClip(5, { start, end }), RangeError);
    }
    assert.throws(() => planLiveClip(901), RangeError);
});
