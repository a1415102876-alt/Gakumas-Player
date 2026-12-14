import test from 'node:test';
import assert from 'node:assert/strict';

import { VA11_SHIFT_END_MINUTES, normalizeFreeSandboxState, normalizeVa11Shift, resumableVa11Shift } from '../sandbox/sandbox-free-core.js';

const snapshot = { v: 1, cursor: 1, queue: [{ id: 'dana', name: 'Dana' }], history: [] };

test('存档保留没打完的 VA-11 班次，坏数据丢掉', () => {
  const state = normalizeFreeSandboxState({ mode: 'free_sandbox', day: 3, va11Shift: { day: 3, snapshot } });
  assert.deepEqual(state.va11Shift, { day: 3, snapshot });
  assert.equal(normalizeFreeSandboxState({ mode: 'free_sandbox', day: 3 }).va11Shift, null);
  assert.equal(normalizeVa11Shift({ day: 3 }), null);
  assert.equal(normalizeVa11Shift({ day: 3, snapshot: { history: ['x'.repeat(90000)] } }), null);
});

test('只有当天、打烊前能回去', () => {
  const pending = { day: 3, snapshot };
  assert.ok(resumableVa11Shift({ day: 3, clockMinutes: 22 * 60, va11Shift: pending }));
  assert.equal(resumableVa11Shift({ day: 4, clockMinutes: 21 * 60, va11Shift: pending }), null);
  assert.equal(resumableVa11Shift({ day: 3, clockMinutes: VA11_SHIFT_END_MINUTES, va11Shift: pending }), null);
  assert.equal(resumableVa11Shift({ day: 3, clockMinutes: 21 * 60, va11Shift: null }), null);
});
