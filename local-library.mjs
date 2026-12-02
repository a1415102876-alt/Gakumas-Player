// Local mirror for the resource library (local installs only).
//
// GAKUMAS_LOCAL_LIBRARY lists folders (separated by ";") that hold exported
// packs, e.g. E:\gakumas-pmx-workflow\output with one folder per model
// (fktn-casl\fktn-casl.glb, fktn-casl\Texture2D\...). A request for
// /library/file/<manifest key> is answered from the first local file whose
// path ends in the key's in-pack path and whose size and SHA-256 match the
// manifest; anything else redirects to the published R2 copy, so the browser
// always receives the bytes the manifest describes.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mergeOutfitManifest } from './outfit-library.js';

const PREFIX = '/library/file/';

export function parseLibraryRoots(value) {
    return String(value || '').split(';').map(entry => entry.trim()).filter(Boolean).map(entry => path.resolve(entry));
}

/** The pack id a manifest key belongs to and the path inside that pack. */
export function splitPackKey(key, packIds) {
    let best = '';
    for (const id of packIds) {
        if ((key === id || key.startsWith(`${id}/`)) && id.length > best.length) best = id;
    }
    if (best) return { pack: best, inner: key.slice(best.length + 1) };
    const parts = key.split('/');
    // Unlisted packs follow the same "<kind>/<name>/..." layout.
    return { pack: parts.slice(0, 2).join('/'), inner: parts.slice(2).join('/') };
}

async function sha256(file) {
    const hash = crypto.createHash('sha256');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
}

export function createLocalLibrary({ roots, manifest, library }) {
    const assets = manifest?.assets || {};
    const packIds = Object.keys(library?.packs || {});
    const r2Base = String(library?.r2?.baseUrl || '').replace(/\/+$/, '');
    const hashes = new Map(); // "path|size|mtime" -> sha256
    let folders = null;

    function candidateFolders() {
        if (folders) return folders;
        folders = [];
        for (const root of roots) {
            if (!fs.existsSync(root)) continue;
            folders.push(root);
            for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
                if (entry.isDirectory()) folders.push(path.join(root, entry.name));
            }
        }
        return folders;
    }

    async function verified(file, row) {
        let stat;
        try { stat = await fs.promises.stat(file); } catch { return false; }
        if (!stat.isFile() || stat.size !== row.size) return false;
        if (!/^[a-f0-9]{64}$/i.test(row.hash || '')) return true;
        const cacheKey = `${file}|${stat.size}|${stat.mtimeMs}`;
        if (!hashes.has(cacheKey)) hashes.set(cacheKey, await sha256(file));
        return hashes.get(cacheKey) === row.hash.toLowerCase();
    }

    /** { file } when a verified local copy exists, { redirect } otherwise, null for unknown keys. */
    async function resolve(key) {
        const row = assets[key];
        if (!row) return null;
        const { inner } = splitPackKey(key, packIds);
        if (inner && !inner.split('/').includes('..')) {
            for (const folder of candidateFolders()) {
                const file = path.join(folder, ...inner.split('/'));
                if (await verified(file, row)) return { file, row };
            }
        }
        return r2Base ? { redirect: `${r2Base}/${key.split('/').map(encodeURIComponent).join('/')}`, row } : { row };
    }

    return {
        enabled: roots.length > 0,
        roots,
        resolve,
        /** Handle /library/file/... and /api/local-library; false when the URL is not ours. */
        async handle(request, response, types) {
            const url = new URL(request.url, 'http://local');
            if (url.pathname === '/api/local-library') {
                response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
                response.end(JSON.stringify({ enabled: true, roots: roots.length }));
                return true;
            }
            if (!url.pathname.startsWith(PREFIX)) return false;
            if (request.method !== 'GET' && request.method !== 'HEAD') {
                response.writeHead(405, { Allow: 'GET, HEAD' }).end();
                return true;
            }
            let key;
            try { key = decodeURIComponent(url.pathname.slice(PREFIX.length)); } catch { key = ''; }
            if (assets[key]?.delivery === 'frontend') return false;
            const hit = key ? await resolve(key) : null;
            if (!hit) {
                response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not in resource manifest');
            } else if (hit.file) {
                response.writeHead(200, {
                    'Content-Type': hit.row.type || types[path.extname(hit.file).toLowerCase()] || 'application/octet-stream',
                    'Content-Length': hit.row.size,
                    'Cache-Control': 'no-cache',
                });
                if (request.method === 'HEAD') response.end();
                else fs.createReadStream(hit.file).pipe(response);
            } else if (hit.redirect) {
                response.writeHead(302, { Location: hit.redirect, 'Cache-Control': 'no-store' }).end();
            } else {
                response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No local copy');
            }
            return true;
        },
    };
}

export function loadLocalLibrary(appRoot, rootsValue = process.env.GAKUMAS_LOCAL_LIBRARY) {
    const roots = parseLibraryRoots(rootsValue);
    if (!roots.length) return null;
    const read = name => JSON.parse(fs.readFileSync(path.join(appRoot, name), 'utf8'));
    const outfits = fs.existsSync(path.join(appRoot, 'outfit-manifest.json')) ? read('outfit-manifest.json') : null;
    const { config, manifest } = mergeOutfitManifest(read('library.json'), read('resource-manifest.json'), outfits);
    return createLocalLibrary({ roots, manifest, library: config });
}
