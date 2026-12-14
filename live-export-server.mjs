import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { parseIvfHeader } from './live-export-format.js';

const MAX_VIDEO_BYTES = 512 * 1024 * 1024;
const MAX_AUDIO_BYTES = 512 * 1024 * 1024;
const MAX_FRAME_BYTES = 16 * 1024 * 1024;
const MAX_FRAMES = 60 * 60 * 15;
const runFile = promisify(execFile);

export class LiveExportInputError extends Error {}

export function isTrustedLiveExportRequest(request, port) {
    const localOrigins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
    return new Set([`127.0.0.1:${port}`, `localhost:${port}`]).has(String(request.headers.host || '').toLowerCase())
        && localOrigins.has(String(request.headers.origin || '').toLowerCase());
}

export async function* validateIvfBody(request, { maxBytes = MAX_VIDEO_BYTES, expectedFrames = null } = {}) {
    let pending = Buffer.alloc(0);
    let total = 0;
    let header = null;
    let frameIndex = 0;
    for await (const chunk of request) {
        total += chunk.byteLength;
        if (total > maxBytes) throw new LiveExportInputError('视频数据超过本机导出大小限制');
        pending = pending.length ? Buffer.concat([pending, chunk]) : Buffer.from(chunk);
        if (!header && pending.length >= 32) {
            try { header = parseIvfHeader(pending.subarray(0, 32)); }
            catch (error) { throw new LiveExportInputError(error.message); }
            if (!['VP80', 'VP90'].includes(header.codec)
                || header.width !== 1920 || header.height !== 1080
                || header.rate !== 60 || header.scale !== 1
                || !header.frameCount || header.frameCount > MAX_FRAMES
                || (expectedFrames != null && header.frameCount !== expectedFrames)) {
                throw new LiveExportInputError('视频必须是 1920×1080、60fps 的 VP8/VP9 IVF');
            }
            yield pending.subarray(0, 32);
            pending = pending.subarray(32);
        }
        while (header && pending.length >= 12) {
            const frameBytes = pending.readUInt32LE(0);
            const timestamp = pending.readBigUInt64LE(4);
            if (!frameBytes || frameBytes > MAX_FRAME_BYTES || frameIndex >= header.frameCount) {
                throw new LiveExportInputError('IVF 帧数据长度或帧数无效');
            }
            if (timestamp !== BigInt(frameIndex)) throw new LiveExportInputError('IVF 帧时间戳不是连续的 60fps');
            if (pending.length < 12 + frameBytes) break;
            yield pending.subarray(0, 12 + frameBytes);
            pending = pending.subarray(12 + frameBytes);
            frameIndex += 1;
        }
    }
    if (!header || pending.length || frameIndex !== header.frameCount) {
        throw new LiveExportInputError('视频数据不完整');
    }
}

function sendError(response, status, message) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ error: message }));
}

async function resolveAudio(root, audioRef) {
    if (typeof audioRef !== 'string' || !audioRef.startsWith('/') || audioRef.startsWith('//') || audioRef.includes('\\') || audioRef.includes('\0')) {
        throw new LiveExportInputError('音频路径无效');
    }
    if (audioRef.split('/').some(segment => segment === '..' || segment === '.')) throw new LiveExportInputError('音频路径无效');
    const rootReal = await fsp.realpath(root);
    const requested = path.resolve(root, `.${audioRef}`);
    const requestedRelative = path.relative(root, requested);
    if (!requestedRelative || requestedRelative.startsWith('..') || path.isAbsolute(requestedRelative) || !['.wav', '.m4a'].includes(path.extname(requested).toLowerCase())) {
        throw new LiveExportInputError('只允许读取项目目录中的 WAV 或 M4A 音频');
    }
    let audioPath;
    try { audioPath = await fsp.realpath(requested); }
    catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new LiveExportInputError('找不到导出所需的本地 WAV 或 M4A 音频');
        throw error;
    }
    const realRelative = path.relative(rootReal, audioPath);
    if (!realRelative || realRelative === '..' || realRelative.startsWith(`..${path.sep}`) || path.isAbsolute(realRelative)) {
        throw new LiveExportInputError('音频必须位于项目目录中');
    }
    const stat = await fsp.stat(audioPath);
    if (!['.wav', '.m4a'].includes(path.extname(audioPath).toLowerCase()) || !stat.isFile() || stat.size > MAX_AUDIO_BYTES) throw new LiveExportInputError('音频文件无效或过大');
    return audioPath;
}

export async function handleLiveExport(request, response, { root, port, ffmpegPath = 'ffmpeg' } = {}) {
    const url = new URL(request.url, `http://127.0.0.1:${port}`);
    if (url.pathname !== '/api/live-export') return false;
    if (!isTrustedLiveExportRequest(request, port)) {
        sendError(response, 403, '仅允许本机播放器发起录像导出');
        request.resume();
        return true;
    }
    if (request.method !== 'POST') {
        response.writeHead(405, { Allow: 'POST' }).end();
        request.resume();
        return true;
    }
    if (!/^application\/x-ivf(?:\s*;|$)/i.test(String(request.headers['content-type'] || ''))) {
        sendError(response, 415, '需要 application/x-ivf 视频数据');
        request.resume();
        return true;
    }
    const audioRef = url.searchParams.get('audio');
    const expectedFrames = Number(url.searchParams.get('frames'));
    if (!Number.isInteger(expectedFrames) || expectedFrames < 1 || expectedFrames > MAX_FRAMES) {
        sendError(response, 400, '导出帧数无效');
        request.resume();
        return true;
    }
    // Signed source time in seconds. Older, unaligned Live tracks may start after the picture.
    const offset = Number(url.searchParams.get('audioAt') ?? 0);
    if (!Number.isFinite(offset) || Math.abs(offset) > MAX_FRAMES / 60) {
        sendError(response, 400, '音频起点无效');
        request.resume();
        return true;
    }
    let temporaryDirectory = null;
    let child = null;
    let timer = null;
    let stderr = '';
    try {
        const audioPath = await resolveAudio(root, audioRef);
        if (url.searchParams.get('check') === '1') {
            let stdout;
            try {
                ({ stdout } = await runFile(ffmpegPath, ['-hide_banner', '-encoders'], { timeout: 10_000, windowsHide: true }));
            } catch (error) {
                sendError(response, 503, error.code === 'ENOENT'
                    ? '本机服务找不到 FFmpeg，请检查 PATH 或 FFMPEG_PATH 后重启服务'
                    : '本机服务无法运行 FFmpeg，请检查安装');
                return true;
            }
            if (!/^\s*V\S+\s+libopenh264\s/m.test(stdout) || !/^\s*A\S+\s+aac\s/m.test(stdout)) {
                sendError(response, 503, '本机 FFmpeg 缺少导出所需的 OpenH264 或 AAC 编码器');
                return true;
            }
            response.writeHead(204, { 'Cache-Control': 'no-store' }).end();
            return true;
        }
        temporaryDirectory = await fsp.mkdtemp(path.join(os.tmpdir(), 'gakumas-live-export-'));
        const outputPath = path.join(temporaryDirectory, 'live.mp4');
        // Receive the whole upload first, at disk speed. Piped straight into
        // FFmpeg the body drained only as fast as OpenH264 encodes, so a full
        // song (9528 frames at 1080p60) kept the request open for minutes and
        // Node's requestTimeout (300 s) cut the socket: "Failed to fetch".
        const videoPath = path.join(temporaryDirectory, 'video.ivf');
        await pipeline(Readable.from(validateIvfBody(request, { expectedFrames })), fs.createWriteStream(videoPath));
        child = spawn(ffmpegPath, [
            '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
            '-f', 'ivf', '-i', videoPath,
            ...(offset > 0 ? ['-ss', offset.toFixed(8)] : []),
            '-protocol_whitelist', 'file', '-f', path.extname(audioPath).toLowerCase() === '.wav' ? 'wav' : 'mov', '-i', audioPath,
            '-af', offset < 0 ? `adelay=${(-1000 * offset).toFixed(4)}:all=1,apad` : 'apad',
            '-map', '0:v:0', '-map', '1:a:0',
            '-c:v', 'libopenh264', '-b:v', '16M', '-maxrate', '22M', '-bufsize', '32M', '-g', '120', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '192k', '-t', (expectedFrames / 60).toFixed(6), '-movflags', '+faststart',
            '-f', 'mp4', outputPath,
        ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
        child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-4096); });
        const closed = new Promise((resolve, reject) => {
            child.once('error', reject);
            child.once('close', (code, signal) => resolve({ code, signal }));
        });
        timer = setTimeout(() => child.kill('SIGKILL'), 30 * 60 * 1000);
        request.once('aborted', () => child?.kill());
        response.once('close', () => { if (!response.writableFinished) child?.kill(); });
        const result = await closed;
        if (result.code !== 0) throw new Error(stderr || `FFmpeg exited with status ${result.code}`);
        const outputStat = await fsp.stat(outputPath);
        response.writeHead(200, {
            'Content-Type': 'video/mp4',
            'Content-Disposition': 'attachment; filename="scsp-live-1080p60.mp4"',
            'Content-Length': outputStat.size,
            'Cache-Control': 'no-store',
        });
        await pipeline(fs.createReadStream(outputPath), response);
    } catch (error) {
        child?.kill();
        if (!response.headersSent && !response.destroyed) {
            const badInput = error instanceof LiveExportInputError;
            sendError(response, badInput ? 400 : 500, badInput ? error.message : '视频合成失败，请检查本机 FFmpeg 和导出数据');
        }
    } finally {
        if (timer) clearTimeout(timer);
        if (temporaryDirectory) await fsp.rm(temporaryDirectory, { recursive: true, force: true }).catch(() => {});
    }
    return true;
}
