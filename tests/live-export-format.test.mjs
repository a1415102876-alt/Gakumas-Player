import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveExportLayout, LIVE_EXPORT_FPS, LIVE_EXPORT_HEIGHT, LIVE_EXPORT_WIDTH, makeIvfFrame, makeIvfHeader, parseIvfHeader } from '../live-export-format.js';

test('IVF header describes a 1080p60 VP9 stream with a known frame count', () => {
    const header = parseIvfHeader(makeIvfHeader({ codec: 'vp9', frameCount: 8847 }));
    assert.deepEqual(header, { codec: 'VP90', width: LIVE_EXPORT_WIDTH, height: LIVE_EXPORT_HEIGHT, rate: LIVE_EXPORT_FPS, scale: 1, frameCount: 8847 });
});

test('export layout preserves wide source proportions and supersamples into a 1080p frame', () => {
    const layout = createLiveExportLayout(2, 1);
    assert.deepEqual(layout, {
        width: 1920,
        height: 1080,
        contentX: 0,
        contentY: 60,
        contentWidth: 1920,
        contentHeight: 960,
        renderWidth: 2400,
        renderHeight: 1200,
    });
    assert.throws(() => createLiveExportLayout(0, 1), /layout/);
});

test('export layout pillarboxes a portrait source without stretching', () => {
    const layout = createLiveExportLayout(9, 16);
    assert.equal(layout.contentHeight, LIVE_EXPORT_HEIGHT);
    assert.equal(layout.contentWidth, 608);
    assert.equal(layout.contentX, 656);
    assert.ok(Math.abs(layout.contentWidth / layout.contentHeight - 9 / 16) < 0.001);
});

test('IVF frame packets preserve payload and convert microsecond timestamps to 60 fps ticks', () => {
    const payload = Uint8Array.from([2, 4, 6, 8]);
    const packet = makeIvfFrame({ byteLength: payload.length, timestamp: 500_000, copyTo: target => target.set(payload) });
    const view = new DataView(packet.buffer);
    assert.equal(view.getUint32(0, true), payload.length);
    assert.equal(view.getBigUint64(4, true), 30n);
    assert.deepEqual([...packet.subarray(12)], [...payload]);
});

test('IVF helpers reject unsupported codecs, bad dimensions and invalid timestamps', () => {
    assert.throws(() => makeIvfHeader({ codec: 'h264' }), /Unsupported/);
    assert.throws(() => makeIvfHeader({ width: 0 }), /width/);
    assert.throws(() => makeIvfFrame({ byteLength: 1, timestamp: -1, copyTo() {} }), /timestamp/);
});
