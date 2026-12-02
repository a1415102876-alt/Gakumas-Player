import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiQueue } from '../sandbox/sandbox-ai-queue.js';

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

test('一次只跑一个请求，玩家在等的插到后台请求前面，但不打断正在跑的', async () => {
  const queue = createAiQueue();
  const log = [];
  let active = 0;
  let maxActive = 0;
  const job = (name, ms = 10) => async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    log.push(`start ${name}`);
    await tick(ms);
    active -= 1;
    log.push(`end ${name}`);
    return name;
  };
  const results = Promise.all([
    queue.run(job('初遇'), { foreground: true, label: '初遇' }),
    queue.run(job('委托'), { label: '委托' }),
    queue.run(job('故事指导'), { label: '故事指导' }),
  ]);
  await tick(1);
  assert.deepEqual(queue.snapshot(), { running: '初遇', waiting: ['委托', '故事指导'] });
  const chat = queue.run(job('对话'), { foreground: true, label: '对话' });
  assert.deepEqual(queue.snapshot().waiting, ['对话', '委托', '故事指导']);
  assert.deepEqual(await results, ['初遇', '委托', '故事指导']);
  assert.equal(await chat, '对话');
  assert.equal(maxActive, 1);
  assert.deepEqual(log.filter((line) => line.startsWith('start')), ['start 初遇', 'start 对话', 'start 委托', 'start 故事指导']);
});

test('一个请求失败不影响后面的请求', async () => {
  const queue = createAiQueue();
  const failed = queue.run(async () => { throw new Error('超时'); }, { label: 'a' });
  const next = queue.run(async () => 'ok', { label: 'b' });
  await assert.rejects(failed, /超时/);
  assert.equal(await next, 'ok');
  assert.deepEqual(queue.snapshot(), { running: '', waiting: [] });
});
