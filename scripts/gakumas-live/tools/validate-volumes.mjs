// Compare the volume timeline + stage resolver against an F9 capture's shader globals.
import { readFileSync } from 'node:fs';
import { LiveVolumeTimeline } from 'file:///G:/SillyTavern/gakumas-player/gakumas-live-volumes.js';
import { scenePost, linearColor } from 'file:///G:/SillyTavern/gakumas-player/gakumas-scene-core.js?v=20261123-scsp-bloom-cover';
const C = 'G:/gkmas/gakumas/gakumas-local/live-capture/capture-2026-11-30-202238-22680-725920343';
const D = 'G:/SillyTavern/gakumas-player/output/gakumas-live/fktn-001';
const data = JSON.parse(readFileSync(`${D}/volumes.json`, 'utf8'));
const stage = JSON.parse(readFileSync(`${D}/stage/scene.json`, 'utf8'));
const tl = new LiveVolumeTimeline(data, stage.volumes);
const frames = readFileSync(`${C}/frames.jsonl`, 'utf8').trim().split('\n').map(JSON.parse);
const time = new Map(frames.map(f => [f.frame, (f.directors.find(d => d.state === 1) || {}).time]).filter(([, t]) => t != null));
const writes = new Map();
for (const line of readFileSync(`${C}/global-writes.jsonl`, 'utf8').split('\n')) {
    if (!line.includes('_Flare_Color') && !line.includes('_LightmapScaleColor') && !line.includes('_VLFog')) continue;
    const w = JSON.parse(line);
    const key = `${w.frame}|${w.name}`;
    if (!writes.has(key)) writes.set(key, []);
    writes.get(key).push(w.value);
}
const rgb = c => [c.r ?? c[0], c.g ?? c[1], c.b ?? c[2]];
const err = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
for (const shift of [0, -1 / 60]) {
    let n = 0, worst = 0, worstAt = null, bad = 0;
    for (const [frame, t] of time) {
        const flare0 = writes.get(`${frame}|_Flare_Color0`), flare1 = writes.get(`${frame}|_Flare_Color1`);
        if (!flare0 || flare0.length < 2) continue;
        const { stack, activeComponents } = tl.resolve(t + shift);
        const post = scenePost(stack, activeComponents);
        const f = post.paraffin.flares;
        const expect = [f[0].color0, f[1].color0, f[0].color1, f[1].color1];
        const got = [flare0[0], flare0[1], flare1[0], flare1[1]].map(v => v.slice(0, 3));
        const e = Math.max(...expect.map((x, i) => err(x, got[i])));
        n++; if (e > 1e-3) bad++;
        if (e > worst) { worst = e; worstAt = { frame, t: +t.toFixed(3), expect: expect.map(x => x.map(v => +v.toFixed(4))), got: got.map(x => x.map(v => +v.toFixed(4))) }; }
    }
    console.log(`paraffin shift ${shift.toFixed(4)}: frames ${n}, mismatched ${bad}, worst ${worst.toFixed(5)}`, JSON.stringify(worstAt));
}
const t0 = time.get(3009);
const { stack } = tl.resolve(t0);
const lm = stack.VLLightmapVolume; const lmRaw = rgb(lm.color).map(v => v * lm.intensity);
console.log('lightmap expect raw*I', lmRaw.map(v => +v.toFixed(5)), 'got', writes.get('3009|_LightmapScaleColor'));
const fog = stack.DepthFog, sph = stack.SphereFog;
console.log('fog params expect', [fog.density ** 4, sph.density ** 4].map(v => +v.toFixed(5)), 'got', writes.get('3009|_VLFogParams'));
console.log('fog color expect', linearColor(rgb(fog.color)).map(v => +v.toFixed(5)), 'got', writes.get('3009|_VLFogColor'));
console.log('sphere color expect', linearColor(rgb(sph.color)).map(v => +v.toFixed(5)), 'got', writes.get('3009|_VLFogSphereColor'));
console.log('active at', t0, tl.activeAt(t0).map(a => `${a.volume.path.split('/').slice(1).join('/')} w=${a.weight.toFixed(2)} p=${a.priority}`));
