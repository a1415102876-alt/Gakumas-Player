import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { handleLiveExport } from '../live-export-server.mjs';

const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const available = spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8', windowsHide: true });
const supportsFixtures = available.status === 0 && available.stdout.includes('libvpx-vp9') && available.stdout.includes('libopenh264');

test('local export route muxes validated 1080p60 video with WAV into MP4', { skip: !supportsFixtures && 'FFmpeg with VP9 and OpenH264 is unavailable' }, async () => {
    const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'gakumas-export-test-'));
    const audioPath = path.join(root, 'audio.wav');
    const videoPath = path.join(root, 'video.ivf');
    const ff = (...args) => new Promise((resolve, reject) => {
        const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', ...args], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
        let stderr = '';
        child.stderr.on('data', chunk => { stderr += chunk; });
        child.once('error', reject);
        child.once('close', code => code === 0 ? resolve() : reject(new Error(stderr || `ffmpeg exited ${code}`)));
    });
    let server;
    try {
        await ff('-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'pcm_s16le', audioPath);
        await ff('-f', 'lavfi', '-i', 'color=c=black:s=1920x1080:r=60', '-frames:v', '2', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '500k', '-f', 'ivf', videoPath);
        server = http.createServer((request, response) => {
            void handleLiveExport(request, response, { root, port: Number(server.address().port), ffmpegPath: ffmpeg });
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const port = server.address().port;
        const check = audio => fetch(`http://127.0.0.1:${port}/api/live-export?${new URLSearchParams({ audio, frames: '2', check: '1' })}`, {
            method: 'POST',
            headers: { Origin: `http://127.0.0.1:${port}`, 'Content-Type': 'application/x-ivf' },
        });
        const ready = await check('/audio.wav');
        assert.equal(ready.status, 204, await ready.text());
        const missing = await check('/missing.wav');
        assert.equal(missing.status, 400);
        assert.match((await missing.json()).error, /WAV/);

        const body = fs.createReadStream(videoPath);
        const response = await new Promise((resolve, reject) => {
            const request = http.request({
                host: '127.0.0.1', port, method: 'POST',
                path: `/api/live-export?audio=${encodeURIComponent('/audio.wav')}&frames=2`,
                headers: { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, 'Content-Type': 'application/x-ivf' },
            }, result => {
                const chunks = [];
                result.on('data', chunk => chunks.push(chunk));
                result.on('end', () => resolve({ status: result.statusCode, headers: result.headers, body: Buffer.concat(chunks) }));
            });
            request.once('error', reject);
            body.pipe(request);
        });
        assert.equal(response.status, 200, response.body.toString('utf8'));
        assert.equal(response.headers['content-type'], 'video/mp4');
        assert.equal(response.body.toString('ascii', 4, 8), 'ftyp');
        const outputPath = path.join(root, 'output.mp4');
        await fsp.writeFile(outputPath, response.body);
        const probe = spawnSync(process.env.FFPROBE_PATH || 'ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', outputPath], { encoding: 'utf8', windowsHide: true });
        assert.equal(probe.status, 0, probe.stderr);
        const metadata = JSON.parse(probe.stdout);
        const video = metadata.streams.find(stream => stream.codec_type === 'video');
        const audio = metadata.streams.find(stream => stream.codec_type === 'audio');
        assert.equal(video.width, 1920);
        assert.equal(video.height, 1080);
        assert.equal(video.avg_frame_rate, '60/1');
        assert.equal(video.nb_frames, '2');
        assert.equal(audio.codec_name, 'aac');
        assert.ok(Number(metadata.format.duration) < 0.12, `unexpected output duration ${metadata.format.duration}`);
    } finally {
        if (server) await new Promise(resolve => server.close(resolve));
        await fsp.rm(root, { recursive: true, force: true });
    }
});
