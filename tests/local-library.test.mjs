import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLocalLibrary, splitPackKey } from '../local-library.mjs';

function fakeResponse() {
    return {
        status: 0, headers: {}, body: '',
        writeHead(status, headers = {}) { this.status = status; this.headers = headers; return this; },
        end(body = '') { this.body += body; this.ended = true; return this; },
        write(chunk) { this.body += chunk; return true; },
        on() { return this; }, once() { return this; }, emit() { return true; },
    };
}

test('local library: verified local files are served, others redirect to R2', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gk-lib-'));
    fs.mkdirSync(path.join(dir, 'fktn-casl', 'Texture2D'), { recursive: true });
    const bytes = Buffer.from('model bytes');
    fs.writeFileSync(path.join(dir, 'fktn-casl', 'fktn-casl.glb'), bytes);
    fs.writeFileSync(path.join(dir, 'fktn-casl', 'Texture2D', 'a.png'), 'different');
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    const manifest = { assets: {
        'idols/fktn/fktn-casl.glb': { size: bytes.length, hash, type: 'model/gltf-binary' },
        'idols/fktn/Texture2D/a.png': { size: 9, hash: 'f'.repeat(64) },
        'idols/ttmr/ttmr-casl.glb': { size: 4, hash: 'e'.repeat(64) },
    } };
    const library = { packs: { 'idols/fktn': {}, 'idols/ttmr': {} }, r2: { baseUrl: 'https://r2.example/' } };
    const local = createLocalLibrary({ roots: [dir], manifest, library });

    assert.equal((await local.resolve('idols/fktn/fktn-casl.glb')).file, path.join(dir, 'fktn-casl', 'fktn-casl.glb'));
    // Same size, wrong bytes: never served locally.
    assert.equal((await local.resolve('idols/fktn/Texture2D/a.png')).redirect, 'https://r2.example/idols/fktn/Texture2D/a.png');
    assert.equal((await local.resolve('idols/ttmr/ttmr-casl.glb')).redirect, 'https://r2.example/idols/ttmr/ttmr-casl.glb');
    // Only manifest keys are reachable.
    assert.equal(await local.resolve('../server.mjs'), null);
    const response = fakeResponse();
    assert.equal(await local.handle({ url: '/library/file/..%2F..%2Fserver.mjs', method: 'GET' }, response, {}), true);
    assert.equal(response.status, 404);
    const status = fakeResponse();
    await local.handle({ url: '/api/local-library', method: 'GET' }, status, {});
    assert.deepEqual(JSON.parse(status.body), { enabled: true, roots: 1 });
    const post = fakeResponse();
    await local.handle({ url: '/library/file/idols/fktn/fktn-casl.glb', method: 'POST' }, post, {});
    assert.equal(post.status, 405);
    assert.equal(await local.handle({ url: '/live-player.html', method: 'GET' }, fakeResponse(), {}), false);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('local library: pack ids split keys into in-pack paths', () => {
    assert.deepEqual(splitPackKey('idols/fktn-solo1/x.glb', ['idols/fktn', 'idols/fktn-solo1']), { pack: 'idols/fktn-solo1', inner: 'x.glb' });
    assert.deepEqual(splitPackKey('motions/cmmn-body/a/b.vmd', []), { pack: 'motions/cmmn-body', inner: 'a/b.vmd' });
});
