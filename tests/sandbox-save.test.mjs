import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SANDBOX_STORAGE_KEY,
  clearSandboxSave,
  readSandboxSave,
  writeSandboxSave,
} from '../sandbox/sandbox-save.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';

function memoryStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
    has(key) { return values.has(key); },
    value(key) { return values.get(key); },
  };
}

test('writes and reads the sandbox save under its own storage key', () => {
  const storage = memoryStorage();
  const state = createSandboxState({ idolId: '藤田琴音' });
  state.day = 3;

  writeSandboxSave(state, storage);
  const restored = readSandboxSave(storage);

  assert.equal(storage.has(SANDBOX_STORAGE_KEY), true);
  assert.equal(restored.day, 3);
  assert.equal(restored.idolId, '藤田琴音');
});

test('returns a default state when the sandbox JSON is corrupted', () => {
  const storage = memoryStorage({ [SANDBOX_STORAGE_KEY]: '{not-json' });

  const restored = readSandboxSave(storage);

  assert.equal(restored.day, 1);
  assert.equal(restored.idolId, '藤田琴音');
  assert.deepEqual(restored.dailyTimeline, []);
});

test('never reads or removes the existing free-chat settings key', () => {
  const storage = memoryStorage({
    hatsuFreeChatSettings: '{"apiModel":"keep-me"}',
  });

  writeSandboxSave(createSandboxState(), storage);
  clearSandboxSave(storage);

  assert.equal(storage.value('hatsuFreeChatSettings'), '{"apiModel":"keep-me"}');
  assert.equal(storage.has(SANDBOX_STORAGE_KEY), false);
});
