import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { isTrustedLiveExportRequest, LiveExportInputError, validateIvfBody } from '../live-export-server.mjs';
import { makeIvfHeader } from '../live-export-format.js';

const headers = origin => ({ host: '127.0.0.1:4173', origin });

test('local export accepts only same-origin requests served on the configured loopback port', () => {
    assert.equal(isTrustedLiveExportRequest({ headers: headers('http://127.0.0.1:4173') }, 4173), true);
    assert.equal(isTrustedLiveExportRequest({ headers: headers('http://evil.example') }, 4173), false);
    assert.equal(isTrustedLiveExportRequest({ headers: { ...headers('http://127.0.0.1:4173'), host: 'evil.example' } }, 4173), false);
    assert.equal(isTrustedLiveExportRequest({ headers: headers('http://127.0.0.1:4173') }, 4174), false);
});

test('stream validator accepts complete, consecutive 1080p60 IVF packets', async () => {
    const header = makeIvfHeader({ codec: 'vp9', frameCount: 2 });
    const frame = index => {
        const packet = Buffer.alloc(13);
        packet.writeUInt32LE(1, 0);
        packet.writeBigUInt64LE(BigInt(index), 4);
        packet[12] = index + 1;
        return packet;
    };
    const source = Readable.from([Buffer.from(header), frame(0), frame(1)]);
    const output = [];
    for await (const part of validateIvfBody(source)) output.push(part);
    assert.equal(Buffer.concat(output).byteLength, 32 + 2 * 13);
});

test('stream validator rejects gaps, wrong frame rate and truncated exports', async () => {
    const discontinuous = Buffer.concat([
        Buffer.from(makeIvfHeader({ codec: 'vp9', frameCount: 2 })),
        Buffer.from([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]),
        Buffer.from([1, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 1]),
    ]);
    await assert.rejects(async () => {
        for await (const _ of validateIvfBody(Readable.from([discontinuous]))) {}
    }, LiveExportInputError);
    await assert.rejects(async () => {
        for await (const _ of validateIvfBody(Readable.from([makeIvfHeader({ frameCount: 1 })]))) {}
    }, /不完整/);
    await assert.rejects(async () => {
        for await (const _ of validateIvfBody(Readable.from([makeIvfHeader({ frameCount: 1 })]), { expectedFrames: 2 })) {}
    }, /60fps/);
    const wrongRate = Buffer.from(makeIvfHeader({ frameCount: 1 }));
    wrongRate.writeUInt32LE(30, 16);
    await assert.rejects(async () => {
        for await (const _ of validateIvfBody(Readable.from([wrongRate]))) {}
    }, /1920×1080/);
});
