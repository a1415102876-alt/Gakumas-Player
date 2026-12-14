import * as THREE from './vendor/three/build/three.module.js';

const LOOKAHEAD = 1.5;
const SYNC_TOLERANCE = 0.09;
const TIME_EPSILON = 1e-7;

export function screenClipAt(clips, time) {
    return clips.find(clip => time + TIME_EPSILON >= clip.start && time + TIME_EPSILON < clip.start + clip.duration);
}

export function screenVideoTime(clip, time, duration, exact = false) {
    const rate = clip.fps || 30;
    const local = (clip.clipIn || 0) + Math.max(0, time - clip.start) * (clip.timeScale || 1);
    const wrapped = clip.loop ? (local + TIME_EPSILON) % duration : local;
    const lastFrame = Math.max(0, Math.ceil(duration * rate - 0.01) - 1);
    const frame = Math.min(lastFrame, Math.floor((wrapped + TIME_EPSILON) * rate));
    // Seek inside a frame, so timestamp rounding in the browser cannot
    // select the preceding frame at a 30 fps boundary.
    return exact || wrapped >= duration ? Math.min((frame + 0.5) / rate, (frame / rate + duration) / 2) : wrapped;
}

export function waitForMedia(video, ready, signal) {
    signal?.throwIfAborted();
    if (video.error) return Promise.reject(new Error(`屏幕视频无法解码：${video.src}`));
    if (ready()) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const events = ['loadedmetadata', 'loadeddata', 'seeked', 'error'];
        const finish = error => {
            clearTimeout(timer);
            for (const event of events) video.removeEventListener(event, check);
            signal?.removeEventListener('abort', abort);
            if (error) reject(error);
            else resolve();
        };
        const check = () => {
            if (video.error) finish(new Error(`屏幕视频无法解码：${video.src}`));
            else if (ready()) finish();
        };
        const abort = () => finish(signal.reason);
        const timer = setTimeout(() => finish(new Error(`等待屏幕视频帧超时：${video.src}`)), 10000);
        for (const event of events) video.addEventListener(event, check);
        signal?.addEventListener('abort', abort, { once: true });
    });
}

function createVideo(url) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.addEventListener('error', () => console.warn('[Live] screen video unavailable', url, video.error));
    video.src = url;
    const texture = new THREE.VideoTexture(video);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false; // glTF mesh UVs already use a top-left origin.
    return { video, texture };
}

function setScreenTexture(track, texture) {
    for (const mesh of track.meshes) {
        mesh.visible = Boolean(texture);
        if (!texture) continue;
        for (const material of [mesh.material].flat()) {
            if (material.map === texture) continue;
            material.map = texture;
            material.needsUpdate = true;
        }
    }
}

export class LiveScreenVideos {
    constructor(nodeByGo, tracks, base) {
        this.base = base;
        this.tracks = [];
        this.nodeIds = new Set();
        for (const track of tracks || []) {
            const node = nodeByGo.get(track.node);
            const meshes = node?.isMesh ? [node] : node?.children.filter(child => child.isMesh && child.userData?.goId == null);
            if (!meshes?.length || !track.clips?.length) continue;
            for (const mesh of meshes) {
                const materials = [mesh.material].flat().map(material => {
                    const copy = material.clone();
                    copy.onBeforeCompile = material.onBeforeCompile;
                    copy.customProgramCacheKey = material.customProgramCacheKey;
                    return copy;
                });
                mesh.material = Array.isArray(mesh.material) ? materials : materials[0];
                mesh.visible = false;
            }
            this.nodeIds.add(track.node);
            this.tracks.push({ ...track, meshes, sources: new Map(), active: null });
        }
    }

    source(track, clip) {
        if (!track.sources.has(clip.video)) track.sources.set(clip.video, createVideo(this.base + clip.video));
        return track.sources.get(clip.video);
    }

    select(track, time) {
        const clip = screenClipAt(track.clips, time);
        const source = clip ? this.source(track, clip) : null;
        if (track.active !== source) {
            track.active?.video.pause();
            track.active = source;
            setScreenTexture(track, null);
        }
        return { clip, source };
    }

    update(time, playing) {
        for (const track of this.tracks) {
            for (const clip of track.clips) {
                if (clip.start > time && clip.start - time < LOOKAHEAD) this.source(track, clip);
            }
            const { clip, source } = this.select(track, time);
            if (!source) continue;
            const { video, texture } = source;
            if (!(video.duration > 0) || video.error) continue;
            const run = playing && (clip.loop || time - clip.start < video.duration);
            video.loop = clip.loop === true;
            if (!run && !video.paused) video.pause();
            const target = screenVideoTime(clip, time, video.duration, !run);
            const drift = Math.abs(video.currentTime - target);
            if (drift > (run && !video.paused ? SYNC_TOLERANCE : TIME_EPSILON)) {
                video.currentTime = target;
            }
            if (run && video.paused) void video.play().catch(() => {});
            if (!video.seeking && video.readyState >= 2) {
                setScreenTexture(track, texture);
            }
        }
    }

    async seek(time, signal) {
        await Promise.all(this.tracks.map(async track => {
            const { clip, source } = this.select(track, time);
            if (!source) return;
            const { video, texture } = source;
            if (!video.paused) video.pause();
            await waitForMedia(video, () => video.duration > 0, signal);
            const target = screenVideoTime(clip, time, video.duration, true);
            if (Math.abs(video.currentTime - target) > TIME_EPSILON) video.currentTime = target;
            await waitForMedia(video, () => !video.seeking && video.readyState >= 2, signal);
            if (source.lastExportTime !== target) {
                texture.needsUpdate = true;
                source.lastExportTime = target;
            }
            setScreenTexture(track, texture);
        }));
    }

    dispose() {
        for (const track of this.tracks) {
            for (const { video, texture } of track.sources.values()) {
                video.pause();
                video.removeAttribute('src');
                video.load();
                texture.dispose();
            }
            track.sources.clear();
        }
    }
}
