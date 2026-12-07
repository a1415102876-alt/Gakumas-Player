import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { createSandboxStBridge, isSillyTavernHost } from '../sandbox/sandbox-st-bridge.js';

test('isSillyTavernHost only activates when ?host=st and embedded in parent window', () => {
  const win = {};
  const parent = {};
  assert.equal(isSillyTavernHost('?host=st', parent, win), true);
  assert.equal(isSillyTavernHost('?host=st&v=1', parent, win), true);
  assert.equal(isSillyTavernHost('', parent, win), false);
  assert.equal(isSillyTavernHost('?host=st', win, win), false);
});

test('createSandboxStBridge routes primary prompts to sandboxStoryPrompt and quiet prompts to sandboxQuietPrompt', async () => {
  const listeners = new Set();
  const posted = [];
  const listenWindow = {
    addEventListener(type, fn) { if (type === 'message') listeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'message') listeners.delete(fn); },
  };
  const emitFromHost = (data) => {
    for (const fn of listeners) fn({ data });
  };
  let remoteReceived = null;
  const targetWindow = {
    postMessage(payload) {
      posted.push(payload);
      if (payload.type === 'sandboxLoadState') {
        emitFromHost({
          source: 'hatsuboshi-produce-host',
          type: 'sandboxHostInit',
          saveScope: 'chat-scope-42',
          state: { day: 3, idolId: '十王星南' },
        });
      } else if (payload.type === 'sandboxStoryPrompt') {
        emitFromHost({
          source: 'hatsuboshi-produce-host',
          type: 'sandboxStoryReply',
          requestId: payload.requestId,
          ok: true,
          text: '<beat speaker="十王星南"><display lang="zh">早上好，前辈。</display></beat>',
          rawText: '<beat speaker="十王星南"><display lang="zh">早上好，前辈。</display></beat>',
          messageId: 4,
        });
      } else if (payload.type === 'sandboxQuietPrompt') {
        emitFromHost({
          source: 'hatsuboshi-produce-host',
          type: 'sandboxQuietReply',
          requestId: payload.requestId,
          ok: true,
          text: '{"stories":[],"quests":[]}',
        });
      }
    },
  };

  const bridge = createSandboxStBridge({
    targetWindow,
    listenWindow,
    onRemoteState(state, scope) {
      remoteReceived = { state, scope };
    },
  });

  bridge.requestHostState();
  assert.equal(bridge.saveScope, 'chat-scope-42');
  assert.deepEqual(remoteReceived, { state: { day: 3, idolId: '十王星南' }, scope: 'chat-scope-42' });

  const primary = await bridge.sendPrimaryPrompt('director prompt', {
    userSummary: '【第3日 · 上午 · 舞蹈室】Da训练',
    system: 'beat only',
  });
  assert.match(primary.rawText, /<beat speaker="十王星南">/);
  assert.equal(primary.messageId, 4);
  const sentPrimary = posted.find((p) => p.type === 'sandboxStoryPrompt');
  assert.equal(sentPrimary.userSummary, '【第3日 · 上午 · 舞蹈室】Da训练');
  assert.equal(sentPrimary.output, '');
  assert.equal(sentPrimary.saveScope, 'chat-scope-42');

  const quiet = await bridge.sendQuietPrompt('plan json', { system: 'json only' });
  assert.equal(quiet, '{"stories":[],"quests":[]}');
  const sentQuiet = posted.find((p) => p.type === 'sandboxQuietPrompt');
  assert.equal(sentQuiet.system, 'json only');

  bridge.dispose();
});

test('嵌入酒馆时 LINE 回复静默注入世界书，不走对话补全预设', async () => {
  const home = await readFile(new URL('../sandbox/sandbox-home.js', import.meta.url), 'utf8');
  const start = home.indexOf('requestReply: stBridge');
  const end = home.indexOf("field('sandboxPhoneBtn')", start);
  const lineBlock = home.slice(start, end);
  assert.match(lineBlock, /sendQuietPrompt/);
  assert.match(lineBlock, /allowPresetFallback: false/);
  assert.match(lineBlock, /worldbookEntries/);
  assert.match(lineBlock, /phoneWorldbookScanHint/);
  assert.match(lineBlock, /【世界书】|buildPhoneLineMessages/);
  assert.doesNotMatch(lineBlock, /sendPrimaryPrompt/);
  assert.doesNotMatch(lineBlock, /output: 'line'/);
  assert.match(lineBlock, /await worldbookLoad/);
  assert.match(home, /if \(stBridge\) stBridge\.requestHostState\(\);\s*loadSandboxWorldbook\(\);/);
  assert.doesNotMatch(home, /else \{\s*loadSandboxWorldbook\(\);\s*\}/);
});
