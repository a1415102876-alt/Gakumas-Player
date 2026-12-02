import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import {
  buildSandboxChatSettings,
  mergeStoredChatSettings,
  readStoredFreeChatSettings,
  sandboxChatAvailability,
} from '../sandbox/sandbox-chat.js';

test('沙盒闲聊读取闲聊页保存的 API，并带上世界书', () => {
  const storage = {
    getItem(key) {
      assert.equal(key, 'hatsuFreeChatSettings');
      return JSON.stringify({ baseUrl: 'https://example.test/v1', model: 'demo', apiKey: 'secret', worldbook: '补充' });
    },
  };
  const settings = buildSandboxChatSettings(readStoredFreeChatSettings(storage), {
    idolName: '藤田琴音',
    worldbookEntries: [{ uid: 1, comment: '世界总纲' }],
  });
  assert.equal(settings.baseUrl, 'https://example.test/v1');
  assert.equal(settings.model, 'demo');
  assert.equal(settings.apiKey, 'secret');
  assert.equal(settings.worldbook, '补充');
  assert.equal(settings.worldbookEntries.length, 1);
  assert.match(settings.systemPrompt, /不改数值/);
  assert.match(settings.idolCore, /夸奖/);
  assert.match(sandboxChatAvailability(settings), /共 1 条/);
});

test('空表单不会盖掉已经保存在浏览器里的 API', () => {
  const stored = { baseUrl: 'https://example.test/v1', model: 'demo', apiKey: 'secret', worldbook: '补充' };
  const kept = mergeStoredChatSettings(stored, { baseUrl: '', model: '', apiKey: '' });
  assert.equal(kept.baseUrl, stored.baseUrl);
  assert.equal(kept.model, stored.model);
  assert.equal(kept.apiKey, stored.apiKey);
  assert.equal(kept.worldbook, '补充');
  const cleared = mergeStoredChatSettings(stored, { baseUrl: '', model: 'next', apiKey: '' }, { allowEmpty: true });
  assert.equal(cleared.baseUrl, '');
  assert.equal(cleared.model, 'next');
  assert.equal(cleared.apiKey, '');
});

test('没有 API 时给出闲聊页提示，沙盒页面接上本地闲聊桥', () => {
  const settings = buildSandboxChatSettings({}, { idolName: '藤田琴音' });
  assert.equal(sandboxChatAvailability(settings), '还没有闲聊 API。请先在闲聊页填写地址和模型。');
  const home = readFileSync(new URL('../sandbox/sandbox-home.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../sandbox-home.html', import.meta.url), 'utf8');
  assert.match(home, /createLocalChatBridge/);
  assert.match(home, /chatBridge:\s*bridge/);
  assert.match(home, /inlineChat\s*=\s*true/);
  assert.match(html, /class="sandbox-live-chat"/);
  assert.match(html, /id="chatInput"/);
  assert.match(html, /id="sendChatBtn"/);
  assert.doesNotMatch(html, /data-panel="chat"/);
  assert.match(html, /fish-tts\.js/);
});
