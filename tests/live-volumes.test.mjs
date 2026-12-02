import assert from 'node:assert/strict';
import test from 'node:test';
import { LiveVolumeTimeline } from '../gakumas-live-volumes.js';

const volume = (id, enabled, value) => ({
    id, path: `v${id}`, enabled, global: true, priority: 200, weight: 1, blendDistance: 0,
    profile: { components: { VLDOF: { active: 1, smoothness: { override: true, value } } } },
});

test('a timeline-switched volume left enabled in the prefab is off outside its clips', () => {
    const data = {
        volumes: [volume(1, true, 12.4), volume(2, false, 3), volume(3, true, 7)],
        tracks: [{ director: 'Light', name: 'cut', clips: [
            { start: 10, end: 11, volume: 1, blendIn: 0, blendOut: 0, easeIn: 0, easeOut: 0 },
            { start: 0, end: 5, volume: 2, blendIn: 0, blendOut: 0, easeIn: 0, easeOut: 0 },
        ] }],
    };
    const timeline = new LiveVolumeTimeline(data);
    assert.deepEqual(timeline.alwaysOn.map(v => v.id), [3]);
    assert.equal(timeline.resolve(2).stack.VLDOF.smoothness, 3);
    assert.equal(timeline.resolve(10.5).stack.VLDOF.smoothness, 12.4);
});
