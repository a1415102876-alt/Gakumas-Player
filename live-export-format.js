export const LIVE_EXPORT_WIDTH = 1920;
export const LIVE_EXPORT_HEIGHT = 1080;
export const LIVE_EXPORT_FPS = 60;
export const IVF_HEADER_BYTES = 32;
export const LIVE_EXPORT_RENDER_SCALE = 1.25;

export function createLiveExportLayout(sourceWidth, sourceHeight, {
    width = LIVE_EXPORT_WIDTH,
    height = LIVE_EXPORT_HEIGHT,
    renderScale = LIVE_EXPORT_RENDER_SCALE,
} = {}) {
    if (![sourceWidth, sourceHeight, width, height, renderScale].every(Number.isFinite)
        || sourceWidth <= 0 || sourceHeight <= 0 || width <= 0 || height <= 0 || renderScale <= 0) {
        throw new RangeError('Invalid Live export layout dimensions');
    }
    const sourceAspect = sourceWidth / sourceHeight;
    const outputAspect = width / height;
    const contentWidth = sourceAspect >= outputAspect ? width : Math.round(height * sourceAspect);
    const contentHeight = sourceAspect >= outputAspect ? Math.round(width / sourceAspect) : height;
    const renderWidth = Math.max(1, Math.round(contentWidth * renderScale));
    const renderHeight = Math.max(1, Math.round(contentHeight * renderScale));
    return {
        width,
        height,
        contentX: Math.round((width - contentWidth) / 2),
        contentY: Math.round((height - contentHeight) / 2),
        contentWidth,
        contentHeight,
        renderWidth,
        renderHeight,
    };
}

const FOURCC = { vp8: 'VP80', vp9: 'VP90' };

export function makeIvfHeader({ codec = 'vp9', width = LIVE_EXPORT_WIDTH, height = LIVE_EXPORT_HEIGHT, fps = LIVE_EXPORT_FPS, frameCount = 0 } = {}) {
    const fourcc = FOURCC[codec];
    if (!fourcc) throw new RangeError(`Unsupported IVF codec: ${codec}`);
    for (const [name, value, max] of [['width', width, 0xffff], ['height', height, 0xffff], ['fps', fps, 0xffffffff], ['frameCount', frameCount, 0xffffffff]]) {
        if (!Number.isInteger(value) || value < 0 || value > max || (name !== 'frameCount' && value === 0)) {
            throw new RangeError(`Invalid IVF ${name}`);
        }
    }
    const bytes = new Uint8Array(IVF_HEADER_BYTES);
    const view = new DataView(bytes.buffer);
    bytes.set([68, 75, 73, 70]); // DKIF
    view.setUint16(4, 0, true);
    view.setUint16(6, IVF_HEADER_BYTES, true);
    bytes.set([...fourcc].map(char => char.charCodeAt(0)), 8);
    view.setUint16(12, width, true);
    view.setUint16(14, height, true);
    view.setUint32(16, fps, true);
    view.setUint32(20, 1, true);
    view.setUint32(24, frameCount, true);
    return bytes;
}

export function parseIvfHeader(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.byteLength < IVF_HEADER_BYTES) throw new RangeError('Truncated IVF header');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'DKIF' || view.getUint16(6, true) !== IVF_HEADER_BYTES) {
        throw new TypeError('Invalid IVF header');
    }
    return {
        codec: String.fromCharCode(...bytes.subarray(8, 12)),
        width: view.getUint16(12, true),
        height: view.getUint16(14, true),
        rate: view.getUint32(16, true),
        scale: view.getUint32(20, true),
        frameCount: view.getUint32(24, true),
    };
}

export function makeIvfFrame(chunk, fps = LIVE_EXPORT_FPS) {
    if (!chunk || !Number.isInteger(chunk.byteLength) || chunk.byteLength <= 0 || chunk.byteLength > 0xffffffff) {
        throw new RangeError('Invalid encoded frame');
    }
    const timestamp = Number(chunk.timestamp);
    if (!Number.isFinite(timestamp) || timestamp < 0 || !Number.isInteger(fps) || fps <= 0) {
        throw new RangeError('Invalid frame timestamp');
    }
    const bytes = new Uint8Array(chunk.byteLength + 12);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, chunk.byteLength, true);
    view.setBigUint64(4, BigInt(Math.round(timestamp * fps / 1_000_000)), true);
    chunk.copyTo(bytes.subarray(12));
    return bytes;
}
