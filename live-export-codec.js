import { LIVE_EXPORT_WIDTH, LIVE_EXPORT_HEIGHT, LIVE_EXPORT_FPS } from './live-export-format.js';

export async function supportedEncoderConfig() {
    for (const [codec, ivfCodec] of [['vp09.00.10.08', 'vp9'], ['vp8', 'vp8']]) {
        const config = {
            codec,
            width: LIVE_EXPORT_WIDTH,
            height: LIVE_EXPORT_HEIGHT,
            bitrate: 14_000_000,
            framerate: LIVE_EXPORT_FPS,
            latencyMode: 'quality',
            hardwareAcceleration: 'no-preference',
        };
        try {
            const result = await VideoEncoder.isConfigSupported(config);
            if (result.supported) return { config: result.config || config, codec: ivfCodec };
        } catch { /* try the broadly supported VP8 profile */ }
    }
    throw new Error('浏览器没有可用的 1080p VP9/VP8 编码器');
}

export async function liveExportError(response) {
    if (response.status === 404 || response.status === 405) {
        return new Error('本机服务没有视频导出接口，请重启播放器服务后重试');
    }
    const details = await response.json().catch(() => null);
    return new Error(details?.error || `本机视频合成失败（HTTP ${response.status}）`);
}
