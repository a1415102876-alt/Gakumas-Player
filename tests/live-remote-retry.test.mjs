import test from 'node:test';
import assert from 'node:assert/strict';

import { preloadLive, retryingFetch } from '../live-remote.js';

const prefix = 'https://live.example/hmsz-001/';
const broken = () => {
  let sent = false;
  return new Response(new ReadableStream({
    pull(controller) {
      if (sent) controller.error(new TypeError('network error'));
      else { sent = true; controller.enqueue(new Uint8Array([1, 2])); }
    },
  }));
};
const stalled = () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1])); } }));
const whole = () => new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'content-type': 'model/gltf-binary' } });

function sequence(...steps) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    return steps[Math.min(calls.length, steps.length) - 1]();
  };
  return { calls, impl };
}

test('下载中途断开或一直没数据会重试，最后拿到完整内容', async () => {
  const { calls, impl } = sequence(broken, stalled, whole);
  const res = await retryingFetch(impl, { prefix, delayMs: 1, stallMs: 30 })(`${prefix}stage/scene.glb`);
  assert.equal(calls.length, 3);
  assert.equal(res.headers.get('content-type'), 'model/gltf-binary');
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [1, 2, 3, 4]);
});

test('一直断线会报错，不会永远等下去；404 和别处的请求不重试', async () => {
  const bad = sequence(broken);
  await assert.rejects(retryingFetch(bad.impl, { prefix, attempts: 3, delayMs: 1 })(`${prefix}live.json`), /network error/);
  assert.equal(bad.calls.length, 3);

  const missing = sequence(() => new Response('', { status: 404 }));
  assert.equal((await retryingFetch(missing.impl, { prefix, delayMs: 1 })(`${prefix}none.json`)).status, 404);
  assert.equal(missing.calls.length, 1);

  const other = sequence(broken);
  await retryingFetch(other.impl, { prefix, delayMs: 1 })('https://elsewhere.example/a.glb');
  assert.equal(other.calls.length, 1);
});

test('连接一直没响应也会重试；外面取消时立刻停下', async () => {
  const hang = () => new Promise(() => {});
  const { calls, impl } = sequence(hang, whole);
  const res = await retryingFetch(impl, { prefix, delayMs: 1, stallMs: 20 })(`${prefix}props.bin`);
  assert.equal(calls.length, 2);
  assert.equal((await res.arrayBuffer()).byteLength, 4);

  const controller = new AbortController();
  const impl2 = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('x', 'AbortError'))));
  const pending = retryingFetch(impl2, { prefix, delayMs: 1 })(`${prefix}a.bin`, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending);
});

test('预下载按播放页的顺序把文件都拉一遍，缺文件不中断', async () => {
  const files = {
    'live.json': { camera: 'camera.json', audio: 'audio.wav', equipment: 'equipment.json', props: 'props/props.json', crowd: 'crowd.json', actors: [{ slot: 'Actor_00', motion: 'motion-Actor_00.json' }], stage: { scene: 'stage/scene.json' }, prefab: { glb: 'prefab/scene.glb' } },
    'stage/scene.json': { glb: 'scene.glb', lightmapSettings: { lightmaps: [{ colorFile: 'textures/l0.png' }] }, reflectionProbes: [{ atlas: { file: 'textures/r0.png' } }] },
    'props/props.json': { file: 'props.bin' },
  };
  const asked = [];
  await preloadLive(prefix, {
    fetchImpl: async (url) => {
      const path = String(url).slice(prefix.length);
      asked.push(path);
      if (path === 'camera.json') return new Response('', { status: 404 });
      return new Response(JSON.stringify(files[path] || {}));
    },
  });
  assert.deepEqual(asked, ['live.json', 'camera.json', 'motion-Actor_00.json', 'stage/scene.json', 'stage/textures/l0.png', 'stage/textures/r0.png', 'stage/scene.glb', 'equipment.json', 'prefab/scene.glb', 'props/props.json', 'props/props.bin', 'crowd.json', 'audio.wav']);
});
