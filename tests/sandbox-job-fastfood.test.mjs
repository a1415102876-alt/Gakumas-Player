import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FASTFOOD_CUSTOMERS, FASTFOOD_ITEMS, FASTFOOD_VIPS, fastfoodRank, fastfoodTip, nextFastfoodCustomer,
} from '../sandbox/sandbox-job-fastfood.js';
import { createFreeSandboxState, finishPartTimeShift, normalizeFreeSandboxState } from '../sandbox/sandbox-free-core.js';

const seq = (...values) => { let i = 0; return () => values[i++ % values.length]; };

test('小费随连击、高峰和偶像提高', () => {
  assert.equal(fastfoodTip({ combo: 1 }), 6);
  assert.equal(fastfoodTip({ combo: 5 }), 8);
  assert.equal(fastfoodTip({ combo: 10 }), 10);
  assert.equal(fastfoodTip({ combo: 15 }), 12);
  assert.equal(fastfoodTip({ combo: 1, rush: true }), 12);
  assert.equal(fastfoodTip({ combo: 1, rush: true, vip: true }), 36);
  assert.deepEqual([0, 160, 300, 450].map(fastfoodRank), ['C', 'B', 'A', 'S']);
});

test('普通顾客是剪影，偶像每隔几位出现且优先没见过的', () => {
  const run = { sinceVip: 0, rush: false, met: [] };
  const first = nextFastfoodCustomer(run, { rng: seq(0.1, 0.5, 0.2, 0.3, 0.4) });
  assert.equal(first.vip, false);
  assert.ok(first.silhouette >= 0 && first.silhouette < FASTFOOD_CUSTOMERS.length);
  assert.ok(first.order.every((key) => key in FASTFOOD_ITEMS));
  run.sinceVip = 6;
  run.met = FASTFOOD_VIPS.slice(1).map((vip) => vip.name);
  const vip = nextFastfoodCustomer(run, { rng: seq(0.99) });
  assert.equal(vip.vip, true);
  assert.equal(vip.name, FASTFOOD_VIPS[0].name);
  assert.equal(run.sinceVip, 0);
});

test('高峰时普通顾客点 3–4 样', () => {
  const run = { sinceVip: 0, rush: true, met: [] };
  for (let i = 0; i < 20; i += 1) {
    const cust = nextFastfoodCustomer(run, { forceNormal: true });
    assert.ok(cust.order.length >= 3 && cust.order.length <= 4);
  }
});

test('结算一班兼职：加钱、扣体力、过时间、记一笔', () => {
  const base = { ...createFreeSandboxState(), clockMinutes: 12 * 60, coins: 1000, energy: 80 };
  const next = finishPartTimeShift(base, { jobId: 'fastfood', coins: 330, energy: 25, minutes: 60, note: '12 单' });
  assert.equal(next.coins, 1330);
  assert.equal(next.energy, 55);
  assert.equal(next.clockMinutes, 13 * 60);
  assert.deepEqual(next.partTimeRecords, [{ jobId: 'fastfood', day: base.day, coins: 330, note: '12 单' }]);
  assert.deepEqual(normalizeFreeSandboxState(next).partTimeRecords, next.partTimeRecords);
  assert.equal(finishPartTimeShift(base, { jobId: 'nope', coins: 9 }), base);
});
