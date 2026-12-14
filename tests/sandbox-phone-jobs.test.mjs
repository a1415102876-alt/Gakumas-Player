import test from 'node:test';
import assert from 'node:assert/strict';

import { PART_TIME_JOBS, partTimeJobAvailability } from '../sandbox/sandbox-phone-jobs.js';

const job = (id) => PART_TIME_JOBS.find((item) => item.id === id);
const at = (clock, extra = {}) => ({ clockMinutes: clock, energy: 100, locationId: '', ...extra });

test('兼职APP列出三种打工', () => {
  assert.deepEqual(PART_TIME_JOBS.map((item) => item.id), ['fastfood', 'delivery', 'mystery']);
  assert.deepEqual(PART_TIME_JOBS.map((item) => item.name), ['快餐店员工', '外卖骑手', '神秘打工']);
});

test('营业时间外显示休息中', () => {
  const early = partTimeJobAvailability(job('fastfood'), at(8 * 60, { locationId: 'outing_burger' }));
  assert.equal(early.state, 'closed');
  assert.match(early.hint, /10:00 开始营业/);
  const late = partTimeJobAvailability(job('fastfood'), at(22 * 60, { locationId: 'outing_burger' }));
  assert.equal(late.state, 'closed');
  assert.match(late.hint, /明天/);
});

test('体力不足或不在店里时不能直接开工', () => {
  assert.equal(partTimeJobAvailability(job('fastfood'), at(12 * 60, { energy: 10, locationId: 'outing_burger' })).state, 'tired');
  const away = partTimeJobAvailability(job('fastfood'), at(12 * 60, { locationId: 'toschool' }));
  assert.equal(away.state, 'away');
  assert.equal(away.action, 'navigate');
  const ready = partTimeJobAvailability(job('fastfood'), at(12 * 60, { locationId: 'outing_burger' }));
  assert.equal(ready.state, 'ready');
  assert.equal(ready.action, 'start');
});

test('神秘打工要先完成三次兼职，之后夜里才能赴约', () => {
  const records = [{ jobId: 'fastfood' }, { jobId: 'delivery' }];
  assert.equal(partTimeJobAvailability(job('mystery'), at(21 * 60), records).state, 'locked');
  const three = [...records, { jobId: 'fastfood' }];
  assert.equal(partTimeJobAvailability(job('mystery'), at(12 * 60), three).state, 'closed');
  assert.equal(partTimeJobAvailability(job('mystery'), at(21 * 60), three).state, 'ready');
});

test('今晚中途离开的神秘打工不受营业时间和体力限制，可以回去接着上班', () => {
  const records = [{}, {}, {}];
  const back = partTimeJobAvailability(job('mystery'), at(23 * 60 + 40, { energy: 5, resumeJobId: 'mystery' }), records);
  assert.equal(back.action, 'start');
  assert.equal(back.resume, true);
  const other = partTimeJobAvailability(job('fastfood'), at(23 * 60 + 40, { resumeJobId: 'mystery' }), records);
  assert.equal(other.action, '');
});
