import { LIVE_EXPORT_WIDTH as WIDTH, LIVE_EXPORT_HEIGHT as HEIGHT, LIVE_EXPORT_FPS as FPS, makeIvfHeader, makeIvfFrame } from './live-export-format.js';
import { supportedEncoderConfig, liveExportError } from './live-export-codec.js';

// Both edges snap to the same global frame grid. Adjacent clips never duplicate a boundary.
export function planLiveClip(duration, { start = 0, end = duration } = {}, audioOffset = 0) {
    if (![duration, start, end, audioOffset].every(Number.isFinite)
        || start < 0 || end > duration + 0.000001 || end <= start) {
        throw new RangeError('请填写有效的起止秒数，结束位置不能超过本曲时长');
    }
    const first = Math.round(start * FPS);
    const frameCount = Math.round(end * FPS) - first;
    if (frameCount < 1 || frameCount > FPS * 900) throw new RangeError('片段长度应在 1 帧到 15 分钟之间');
    return { first, frameCount, warmup: Math.min(first, FPS), audioAt: first / FPS - audioOffset };
}

export async function encodeLiveClip({ stage, monitor, applyFrame, plan, audioSrc, signal, report }) {
    const { first, frameCount, warmup, audioAt } = plan;
    const src = new URL(audioSrc, location.href);
    if (src.origin !== location.origin || !/\.(wav|m4a)$/i.test(src.pathname)) {
        throw new Error('请用本机播放器打开本地 Live 目录，音轨需要是 M4A 或 WAV');
    }
    if (!globalThis.VideoEncoder || !globalThis.VideoFrame) throw new Error('请使用支持 WebCodecs 的本机 Chrome 或 Edge');
    const endpoint = new URL('/api/live-export', location.origin);
    endpoint.search = new URLSearchParams({ audio: decodeURIComponent(src.pathname), frames: frameCount, audioAt });
    const options = { method: 'POST', headers: { 'Content-Type': 'application/x-ivf' }, signal };
    report('检查本机合成服务…', 0);
    const check = await fetch(endpoint + '&check=1', options);
    if (check.status !== 204) throw await liveExportError(check);
    const { codec, config } = await supportedEncoderConfig();
    const packets = [makeIvfHeader({ codec, frameCount })];
    let bytes = packets[0].length;
    let failure;
    const encoder = new VideoEncoder({
        output(chunk) {
            if (signal.aborted || failure) return;
            try {
                const packet = makeIvfFrame(chunk);
                bytes += packet.byteLength;
                if (bytes > 512 * 1024 * 1024) throw new Error('视频超过 512 MB，请分段导出');
                packets.push(packet);
            } catch (error) { failure = error; }
        },
        error(error) { failure = error; },
    });
    try {
        encoder.configure(config);
        stage.setOutputSize(WIDTH, HEIGHT);
        report('预演发丝和衣物物理…', 0);
        for (let i = -warmup; i < frameCount; i++) {
            signal.throwIfAborted();
            if (failure) throw failure;
            const time = (first + i) / FPS;
            if (i >= 0) await monitor?.seekForExport(time, signal);
            applyFrame(time, { physicsStep: 1 / FPS, resetPhysics: i === -warmup, warmup: i < 0 });
            if (i < 0) continue;
            const timestamp = Math.round(i * 1e6 / FPS);
            const frame = new VideoFrame(stage.canvas, { timestamp, duration: Math.round((i + 1) * 1e6 / FPS) - timestamp });
            try { encoder.encode(frame, { keyFrame: i % (2 * FPS) === 0 }); }
            finally { frame.close(); }
            if ((i + 1) % 30 === 0 || i + 1 === frameCount) {
                report('渲染中  ' + (i + 1) + ' / ' + frameCount + ' 帧', (i + 1) / frameCount);
                await encoder.flush();
                if (failure) throw failure;
            } else if (i % 6 === 5) {
                await new Promise(resolve => setTimeout(resolve, 0));
            }
        }
    } finally {
        if (encoder.state !== 'closed') encoder.close();
        stage.setOutputSize(null);
    }
    signal.throwIfAborted();
    if (packets.length !== frameCount + 1) throw new Error('编码帧数不完整');
    report('正在合成原曲和 MP4…', 1);
    const body = new Blob(packets, { type: 'application/x-ivf' });
    packets.length = 0;
    const response = await fetch(endpoint, { ...options, body });
    if (!response.ok) throw await liveExportError(response);
    return response.blob();
}

export function mountLiveExport({ live, audio, audioOffset, stage, monitor, applyFrame, controls, setBusy, canRender }) {
    const el = id => document.getElementById('gl' + id);
    const toggle = el('Record'), panel = el('Export'), start = el('From'), end = el('To');
    const run = el('Render'), download = el('Download'), progress = el('Progress'), info = el('Info');
    let active = null;
    function report(text, ratio) {
        info.textContent = text;
        progress.hidden = ratio == null;
        if (ratio != null) progress.value = ratio;
    }
    const fields = [start, end, el('In'), el('Out')];
    const head = () => Math.min(live.duration, Math.max(0, audio.currentTime + audioOffset));
    toggle.hidden = false;
    toggle.onclick = () => {
        panel.hidden = !panel.hidden;
        toggle.setAttribute('aria-expanded', String(!panel.hidden));
    };
    const params = new URLSearchParams(location.search);
    start.value = params.get('start') ?? '0';
    end.value = params.get('end') ?? String(live.duration);
    if (params.has('start') || params.has('end')) toggle.click();
    for (const field of [start, end]) field.max = String(live.duration);
    el('In').onclick = () => { start.value = String(head()); };
    el('Out').onclick = () => { end.value = String(head()); };

    async function exportVideo(range = {}) {
        if (active) throw new Error('已有导出任务正在运行');
        if (!stage || !canRender()) throw new Error('正在准备舞台和服装，请稍后重试');
        const plan = planLiveClip(live.duration, range, audioOffset);
        const controller = new AbortController();
        active = controller;
        const resume = !audio.paused;
        const locked = [...controls, ...fields, toggle].filter(Boolean);
        const disabled = locked.map(node => node.disabled);
        locked.forEach(node => { node.disabled = true; });
        setBusy(true);
        audio.pause();
        panel.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
        run.textContent = '取消导出';
        download.hidden = true;
        if (download.hasAttribute('href')) {
            URL.revokeObjectURL(download.href);
            download.removeAttribute('href');
        }
        try {
            const blob = await encodeLiveClip({ stage, monitor, applyFrame, plan, audioSrc: audio.src, signal: controller.signal, report });
            controller.signal.throwIfAborted();
            download.href = URL.createObjectURL(blob);
            download.download = live.live + '-' + plan.first + '-' + (plan.first + plan.frameCount) + '-1080p60.mp4';
            download.hidden = false;
            report('导出完成 · ' + plan.frameCount + ' 帧');
            return plan;
        } finally {
            active = null;
            run.textContent = '开始导出';
            locked.forEach((node, i) => { node.disabled = disabled[i]; });
            setBusy(false);
            if (resume) audio.play().catch(() => { el('Play').textContent = '播放'; });
        }
    }
    run.onclick = () => {
        if (active) { active.abort(); return; }
        exportVideo({ start: start.valueAsNumber, end: end.valueAsNumber })
            .catch(error => report(error.name === 'AbortError' ? '已取消导出' : error.message));
    };
    return exportVideo;
}
