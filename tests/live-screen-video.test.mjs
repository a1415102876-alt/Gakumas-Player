import test from 'node:test';
import assert from 'node:assert/strict';
import { screenClipAt, screenVideoTime } from '../live-screen-video.js';

const clips = [
    { start: 3.667, duration: 5.483, video: 'screens/aiknow_001_loop.webm', loop: true },
    { start: 25.55, duration: 15.033, video: 'screens/aiknow_003_loop.webm', loop: true },
];

test('screen clip selection follows Unity start and duration boundaries', () => {
    assert.equal(screenClipAt(clips, 3.666), undefined);
    assert.equal(screenClipAt(clips, 3.667), clips[0]);
    assert.equal(screenClipAt(clips, 9.149), clips[0]);
    assert.equal(screenClipAt(clips, 9.15), undefined);
    assert.equal(screenClipAt(clips, 25.55), clips[1]);
});

test('screen playback wraps looping clips and clamps one-shot clips to the last frame', () => {
    assert.ok(Math.abs(screenVideoTime(clips[0], 8.767, 5, false) - 0.1) < 1e-6);
    const oneShot = { start: 68.317, duration: 1.533, video: 'screens/aiknow_005_in.webm', loop: false };
    assert.equal(screenVideoTime(oneShot, 69.84, 1.5, true), 1.4833333333333334);
});

test('frame-accurate seeks land in the center of the intended source frame', () => {
    const target = screenVideoTime(clips[0], 3.667 + 12 / 30, 5, true);
    assert.ok(Math.abs(target - 12.5 / 30) < 1e-9);
});
