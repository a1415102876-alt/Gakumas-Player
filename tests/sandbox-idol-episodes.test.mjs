import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';

import { parseBeatScript } from '../beat-protocol.js';
import { resolveBeatBackgroundAsset } from '../beat-background-assets.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildActionBeat } from '../sandbox/sandbox-beat.js';
import { listProduceIdols } from '../sandbox/sandbox-opening.js';
import { IDOL_EPISODES, idolEpisode, idolEpisodeUrl, loadIdolEpisodeScript } from '../sandbox/sandbox-idol-episodes.js';

const library = JSON.parse(readFileSync(new URL('../library.json', import.meta.url), 'utf8'));

test('每个有 3D 模型的偶像都能在起始界面选择', () => {
  const idols = listProduceIdols();
  for (const entry of library.idols) {
    if (entry.id === 'nasr') continue;
    assert.ok(idols.includes(entry.name), `${entry.name} 应该可以选择`);
  }
});

test('担当开场一律不读本地第一话，和琴音一样交给 AI', async () => {
  const fetchImpl = async () => { throw new Error('不应请求本地第一话'); };
  assert.deepEqual(IDOL_EPISODES, {});
  for (const name of listProduceIdols()) {
    assert.equal(idolEpisode(name), null, name);
    assert.equal(idolEpisodeUrl(name), '');
    assert.equal(await loadIdolEpisodeScript(name, { fetchImpl }), '');
  }
});

test('已转换的原作第一话文件仍能解析', () => {
  const dir = new URL('../sandbox/episodes/', import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith('.beat.txt'));
  assert.ok(files.length >= 12);
  for (const file of files) {
    const actor = file.split('-')[0];
    const script = readFileSync(new URL(file, dir), 'utf8');
    const parsed = parseBeatScript(script, { allowOtherSpeakers: true });
    assert.ok(parsed.beats.length >= 30, `${file} 太短`);
    assert.deepEqual(parsed.errors.filter((error) => ['malformed-beat', 'empty-text'].includes(error.code)), [], file);
    assert.match(script, new RegExp(`speaker="${actor}"[^>]*>[^\\n]*<tts lang="ja">`), `${file} 本人没有日语台词`);
    for (const match of script.matchAll(/background="([^"]+)"/g)) {
      assert.equal(resolveBeatBackgroundAsset(match[1]).matched, true, `${file} 背景 ${match[1]}`);
    }
  }
});

test('行动小剧场跟着担当偶像，琴音保持原样', () => {
  const kotone = buildActionBeat({ kind: 'rest' }, createSandboxState({ idolId: '藤田琴音' }));
  assert.match(kotone, /speaker="kotone"/);
  assert.match(kotone, /琴音在教室里安静休息/);
  const saki = buildActionBeat({ kind: 'rest' }, createSandboxState({ idolId: '花海咲季' }));
  assert.match(saki, /speaker="hski"/);
  assert.match(saki, /花海咲季在教室里安静休息/);
  assert.doesNotMatch(saki, /琴音/);
});
