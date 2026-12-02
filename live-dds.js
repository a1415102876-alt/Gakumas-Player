// Minimal DDS reader for the formats RenderDoc writes from SCSP captures (live-captured-shaders.js).
// Raw GL upload: textures stay outside three.js because r152 has no compressed cube maps.
// Returns { width, height, mips, faces: [[{width,height,data}]], format } with
// format = { compressed, internal, srgbInternal, fmt, type, bytesPerBlock|bytesPerPixel, swizzleBGRA }.
const DXGI = {
    71: 'BC1', 72: 'BC1', 74: 'BC2', 75: 'BC2', 77: 'BC3', 78: 'BC3', 80: 'BC4', 81: 'BC4S', 83: 'BC5', 84: 'BC5S',
    95: 'BC6H_UF', 96: 'BC6H_SF', 98: 'BC7', 99: 'BC7',
    28: 'RGBA8', 29: 'RGBA8', 87: 'BGRA8', 91: 'BGRA8', 88: 'BGRX8', 10: 'RGBA16F', 2: 'RGBA32F', 26: 'R11G11B10F',
    61: 'R8', 54: 'R16F', 55: 'D16', 65: 'A8', 56: 'R16', 40: 'D32F', 41: 'R32F', 24: 'RGB10A2', 49: 'RG8', 34: 'RG16F', 16: 'RG32F',
};
const SRGB_DXGI = new Set([72, 75, 78, 99, 29, 91]);

export function parseDDS(buffer) {
    const u32 = new Uint32Array(buffer, 0, 32);
    if (u32[0] !== 0x20534444) throw new Error('not DDS');
    const height = u32[3], width = u32[4];
    const mips = Math.max(1, u32[7]);
    const fourCC = String.fromCharCode(...new Uint8Array(buffer, 84, 4));
    const caps2 = u32[28];
    let kind, offset = 128, srgb = false, faces = (caps2 & 0x200) ? 6 : 1, arraySize = 1;
    if (fourCC === 'DX10') {
        const dx = new Uint32Array(buffer, 128, 5);
        kind = DXGI[dx[0]];
        srgb = SRGB_DXGI.has(dx[0]);
        if (dx[2] & 0x4) faces = 6;
        arraySize = Math.max(1, dx[3]);
        offset = 148;
        if (!kind) throw new Error('unsupported DXGI format ' + dx[0]);
    } else if (fourCC === 'DXT1') kind = 'BC1';
    else if (fourCC === 'DXT3') kind = 'BC2';
    else if (fourCC === 'DXT5') kind = 'BC3';
    else if (fourCC === 'ATI1' || fourCC === 'BC4U') kind = 'BC4';
    else if (fourCC === 'ATI2' || fourCC === 'BC5U') kind = 'BC5';
    else if (u32[22] === 8) {
        // legacy single-channel: R8 (red mask) or A8 (alpha mask)
        kind = u32[26] === 0xff && u32[23] === 0 ? 'A8' : 'R8';
    } else if (u32[22] === 32) {
        // uncompressed RGB(A) with masks
        const rmask = u32[23];
        kind = rmask === 0x00ff0000 ? 'BGRA8' : 'RGBA8';
    } else if (fourCC === 'q\0\0\0' || u32[21] === 113) kind = 'RGBA16F';
    else throw new Error('unsupported DDS fourCC ' + JSON.stringify(fourCC));
    const info = formatInfo(kind);
    const out = [];
    for (let f = 0; f < faces * arraySize; f++) {
        const levels = [];
        let w = width, h = height;
        for (let m = 0; m < mips; m++) {
            const size = info.compressed
                ? Math.max(1, Math.ceil(w / 4)) * Math.max(1, Math.ceil(h / 4)) * info.blockBytes
                : w * h * info.pixelBytes;
            levels.push({ width: w, height: h, data: new Uint8Array(buffer, offset, size) });
            offset += size;
            w = Math.max(1, w >> 1);
            h = Math.max(1, h >> 1);
        }
        out.push(levels);
    }
    return { width, height, mips, faces: out, cube: faces === 6, kind, srgb, info };
}

function formatInfo(kind) {
    const C = (blockBytes, ext, linear, srgb) => ({ compressed: true, blockBytes, ext, linear, srgb });
    switch (kind) {
    case 'BC1': return C(8, 'WEBGL_compressed_texture_s3tc', 'COMPRESSED_RGBA_S3TC_DXT1_EXT', 'COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT');
    case 'BC2': return C(16, 'WEBGL_compressed_texture_s3tc', 'COMPRESSED_RGBA_S3TC_DXT3_EXT', 'COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT');
    case 'BC3': return C(16, 'WEBGL_compressed_texture_s3tc', 'COMPRESSED_RGBA_S3TC_DXT5_EXT', 'COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT');
    case 'BC4': return C(8, 'EXT_texture_compression_rgtc', 'COMPRESSED_RED_RGTC1_EXT');
    case 'BC4S': return C(8, 'EXT_texture_compression_rgtc', 'COMPRESSED_SIGNED_RED_RGTC1_EXT');
    case 'BC5': return C(16, 'EXT_texture_compression_rgtc', 'COMPRESSED_RED_GREEN_RGTC2_EXT');
    case 'BC5S': return C(16, 'EXT_texture_compression_rgtc', 'COMPRESSED_SIGNED_RED_GREEN_RGTC2_EXT');
    case 'BC6H_UF': return C(16, 'EXT_texture_compression_bptc', 'COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT');
    case 'BC6H_SF': return C(16, 'EXT_texture_compression_bptc', 'COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT');
    case 'BC7': return C(16, 'EXT_texture_compression_bptc', 'COMPRESSED_RGBA_BPTC_UNORM_EXT', 'COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT');
    case 'RGBA8': return { pixelBytes: 4, internal: 'RGBA8', srgbInternal: 'SRGB8_ALPHA8', fmt: 'RGBA', type: 'UNSIGNED_BYTE' };
    case 'BGRA8': case 'BGRX8': return { pixelBytes: 4, internal: 'RGBA8', srgbInternal: 'SRGB8_ALPHA8', fmt: 'RGBA', type: 'UNSIGNED_BYTE', bgra: true };
    case 'RGBA16F': return { pixelBytes: 8, internal: 'RGBA16F', fmt: 'RGBA', type: 'HALF_FLOAT' };
    case 'RGBA32F': return { pixelBytes: 16, internal: 'RGBA32F', fmt: 'RGBA', type: 'FLOAT' };
    case 'R11G11B10F': return { pixelBytes: 4, internal: 'R11F_G11F_B10F', fmt: 'RGB', type: 'UNSIGNED_INT_10F_11F_11F_REV' };
    case 'D16': return { pixelBytes: 2, internal: 'DEPTH_COMPONENT16', fmt: 'DEPTH_COMPONENT', type: 'UNSIGNED_SHORT', depth: true };
    case 'D32F': return { pixelBytes: 4, internal: 'DEPTH_COMPONENT32F', fmt: 'DEPTH_COMPONENT', type: 'FLOAT', depth: true };
    case 'R16': return { pixelBytes: 2, internal: 'R32F', fmt: 'RED', type: 'FLOAT', unorm16: true };
    case 'A8': return { pixelBytes: 1, internal: 'ALPHA', fmt: 'ALPHA', type: 'UNSIGNED_BYTE' };
    case 'R8': return { pixelBytes: 1, internal: 'R8', fmt: 'RED', type: 'UNSIGNED_BYTE' };
    case 'RG8': return { pixelBytes: 2, internal: 'RG8', fmt: 'RG', type: 'UNSIGNED_BYTE' };
    case 'R16F': return { pixelBytes: 2, internal: 'R16F', fmt: 'RED', type: 'HALF_FLOAT' };
    case 'RG16F': return { pixelBytes: 4, internal: 'RG16F', fmt: 'RG', type: 'HALF_FLOAT' };
    case 'R32F': return { pixelBytes: 4, internal: 'R32F', fmt: 'RED', type: 'FLOAT' };
    case 'RG32F': return { pixelBytes: 8, internal: 'RG32F', fmt: 'RG', type: 'FLOAT' };
    case 'RGB10A2': return { pixelBytes: 4, internal: 'RGB10_A2', fmt: 'RGBA', type: 'UNSIGNED_INT_2_10_10_10_REV' };
    default: throw new Error('no GL format for ' + kind);
    }
}

export function uploadDDS(gl, dds, activate = unit => gl.activeTexture(gl.TEXTURE0 + unit)) {
    const info = dds.info;
    const tex = gl.createTexture();
    activate(30); // scratch unit: never disturb units a draw has bound
    const target = dds.cube ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D;
    gl.bindTexture(target, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const faceTargets = dds.cube
        ? [0, 1, 2, 3, 4, 5].map(i => gl.TEXTURE_CUBE_MAP_POSITIVE_X + i)
        : [gl.TEXTURE_2D];
    let ext = null;
    if (info.compressed) {
        ext = gl.getExtension(info.ext);
        if (!ext) throw new Error('missing extension ' + info.ext);
        if (dds.srgb && info.srgb && info.ext === 'WEBGL_compressed_texture_s3tc') ext = gl.getExtension('WEBGL_compressed_texture_s3tc_srgb');
    }
    faceTargets.forEach((faceTarget, f) => {
        dds.faces[f].forEach((level, m) => {
            if (info.compressed) {
                const name = dds.srgb && info.srgb ? info.srgb : info.linear;
                gl.compressedTexImage2D(faceTarget, m, ext[name], level.width, level.height, 0, level.data);
            } else {
                let data = level.data;
                if (info.bgra) {
                    data = new Uint8Array(level.data);
                    for (let i = 0; i < data.length; i += 4) { const b = data[i]; data[i] = data[i + 2]; data[i + 2] = b; }
                }
                if (info.unorm16) { const src = new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2); data = Float32Array.from(src, v => v / 65535); }
                else if (info.type === 'UNSIGNED_SHORT') data = new Uint16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
                else if (info.type === 'HALF_FLOAT') data = new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2);
                else if (info.type === 'FLOAT') data = new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
                else if (info.type.startsWith('UNSIGNED_INT')) data = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
                const internal = dds.srgb && info.srgbInternal ? info.srgbInternal : info.internal;
                gl.texImage2D(faceTarget, m, gl[internal], level.width, level.height, 0, gl[info.fmt], gl[info.type], data);
            }
        });
    });
    gl.texParameteri(target, gl.TEXTURE_MAX_LEVEL, dds.mips - 1);
    return { tex, target };
}
