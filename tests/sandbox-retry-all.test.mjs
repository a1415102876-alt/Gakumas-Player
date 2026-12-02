import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const EXPECTED_SCOPES = [
  'event',
  'commission',
  'side',
  'training',
  'farewell',
  'greeting',
  'shop',
  'bond',
  'invite',
  'night',
  'issue',
  'milestone',
  'chat',
  'outing',
  'first_live',
  'arrival',
  'order',
  'opening',
];

test('every foreground generation flow in sandbox-home shows the retry bar before falling back', async () => {
  const source = await readFile(new URL('../sandbox/sandbox-home.js', import.meta.url), 'utf8');
  for (const scope of EXPECTED_SCOPES) {
    assert.match(
      source,
      new RegExp(`showRetryBar\\(\\{[\\s\\S]*?scope:\\s*'${scope}'`),
      `expected showRetryBar with scope '${scope}'`,
    );
  }
});

test('shared scene writers surface errors instead of silently returning template fallbacks', async () => {
  const source = await readFile(new URL('../sandbox/sandbox-home.js', import.meta.url), 'utf8');
  assert.match(source, /async function requestSceneBeat\(/);
  assert.doesNotMatch(source, /console\.info\('\[sandbox\] 事件小戏使用模板'/);
  assert.doesNotMatch(source, /console\.info\('\[sandbox\] 训练戏使用模板'/);
  assert.doesNotMatch(source, /console\.info\('\[sandbox\] 问候 \/ 道别使用模板'/);
  assert.doesNotMatch(source, /console\.info\('\[sandbox\] 道别使用模板'/);
  assert.doesNotMatch(source, /console\.info\('\[sandbox\] 课题暴露戏使用模板'/);
  assert.doesNotMatch(source, /console\.info\('\[sandbox\] 支线演出使用兜底剧本'/);
  assert.doesNotMatch(source, /console\.info\('\[sandbox\] First Live 使用本地兜底演出'/);
  assert.doesNotMatch(source, /console\.info\('\[sandbox\] 到场对话使用本地一句'/);
  assert.doesNotMatch(source, /console\.info\('\[sandbox\] 指令短回复使用本地兜底'/);
});
