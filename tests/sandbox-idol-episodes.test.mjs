import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { parseBeatScript } from '../beat-protocol.js';
import { resolveBeatBackgroundAsset } from '../beat-background-assets.js';
import { sceneIdolId } from '../scene-protocol.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildActionBeat } from '../sandbox/sandbox-beat.js';
import { listProduceIdols } from '../sandbox/sandbox-opening.js';
import { IDOL_EPISODES, idolEpisode, loadIdolEpisodeScript } from '../sandbox/sandbox-idol-episodes.js';
import { dearEpisodeToBeat, parseDearEpisode } from '../tools/build-dear-episodes.mjs';

const library = JSON.parse(readFileSync(new URL('../library.json', import.meta.url), 'utf8'));

test('每个有 3D 模型的偶像都能在起始界面选择', () => {
  const idols = listProduceIdols();
  for (const entry of library.idols) {
    if (entry.id === 'nasr') continue;
    assert.ok(idols.includes(entry.name), `${entry.name} 应该可以选择`);
  }
});

test('琴音仍走 AI 第一话，其他偶像都有第一话剧本', () => {
  assert.equal(idolEpisode('藤田琴音'), null);
  for (const name of listProduceIdols()) {
    if (name === '藤田琴音') continue;
    const episode = idolEpisode(name);
    assert.ok(episode, `${name} 缺少第一话`);
    assert.equal(episode.actor, sceneIdolId(name));
  }
  assert.equal(IDOL_EPISODES.贺阳燐羽.kind, 'placeholder');
});

test('原作第一话剧本能完整解析，担当本人有日语语音，背景都能找到', () => {
  for (const [name, episode] of Object.entries(IDOL_EPISODES)) {
    const script = episode.script || readFileSync(new URL(`../sandbox/episodes/${episode.file}`, import.meta.url), 'utf8');
    const parsed = parseBeatScript(script, { allowOtherSpeakers: true });
    assert.ok(parsed.beats.length >= (episode.kind === 'original' ? 30 : 3), `${name} 太短`);
    assert.deepEqual(parsed.errors.filter((error) => ['malformed-beat', 'empty-text'].includes(error.code)), [], name);
    assert.match(script, new RegExp(`speaker="${episode.actor}"[^>]*>[^\\n]*<tts lang="ja">`), `${name} 本人没有日语台词`);
    for (const match of script.matchAll(/background="([^"]+)"/g)) {
      assert.equal(resolveBeatBackgroundAsset(match[1]).matched, true, `${name} 背景 ${match[1]}`);
    }
  }
});

test('第一话剧本按需读取，占位剧本不走网络', async () => {
  const seen = [];
  const fetchImpl = async (url) => { seen.push(url); return { ok: true, text: async () => '<beat speaker="hski">x</beat>\n' }; };
  assert.equal(await loadIdolEpisodeScript('花海咲季', { fetchImpl }), '<beat speaker="hski">x</beat>');
  assert.match(seen[0], /episodes\/hski-dear-001\.beat\.txt$/);
  assert.match(await loadIdolEpisodeScript('贺阳燐羽', { fetchImpl }), /占位剧情/);
  assert.equal(seen.length, 1);
  assert.equal(await loadIdolEpisodeScript('藤田琴音', { fetchImpl }), '');
  await assert.rejects(loadIdolEpisodeScript('月村手毬', { fetchImpl: async () => ({ ok: false, status: 404 }) }), /404/);
});

test('原作转换：说话人、语音对应的 ？？？、表情与背景切换', () => {
  const source = [
    '[backgroundgroup backgrounds=[background id=bg src=env_2d_adv_school-tearoom-00-noon] backgrounds=[background id=p src=env_3d_adv_classroom-00-00-noon]]',
    '[message text=<r\\={user}さん、どうも。>{user}，你好。</r> name={user} clip=\\{"_startTime":1.0\\}]',
    '[actorfacialmotion id=hski motion=mot_all_chr_cmmn_facial-all-normal1-egao2_in clip=\\{"_startTime":1.9\\}]',
    '[message text=<r\\=待ちなさい！>站住！</r>\\r\\n<r\\=あなた>你</r> name=？？？ clip=\\{"_startTime":2.0\\}]',
    '[voice voice=sud_vo actorId=hski channel=1 clip=\\{"_startTime":2.1\\}]',
    '[backgroundlayoutgroup layouts=[backgroundlayout id=p] clip=\\{"_startTime":3.0\\}]',
    '[message text=<r\\=千奈です。>我是千奈。</r> name=千奈 clip=\\{"_startTime":4.0\\}]',
    '[message text=<r\\=失礼する。>打扰了。</r> name=学园长 clip=\\{"_startTime":5.0\\}]',
  ].join('\n');
  const lines = parseDearEpisode(source, 'hski');
  assert.deepEqual(lines.map((line) => line.speaker), ['producer', 'hski', 'kcna', '学园长']);
  assert.equal(lines[0].zh, '制作人，你好。');
  assert.equal(lines[1].zh, '站住！你');
  assert.equal(lines[1].face, 'normal1-egao2');
  assert.equal(lines[1].background, 'env_2d_adv_school-tearoom-00-noon.png');
  assert.equal(lines[2].background, 'env_3d_adv_classroom-00-00-noon');
  const script = dearEpisodeToBeat(lines, 'hski');
  assert.match(script, /speaker="producer" cue="talk" background="env_2d_adv_school-tearoom-00-noon.png"/);
  assert.match(script, /speaker="hski" cue="talk" face="normal1-egao2" look="camera" position="center" shot="medium"/);
  assert.match(script, /speaker="kcna" cue="talk" look="camera" position="center" background="env_3d_adv_classroom-00-00-noon"/);
  assert.match(script, /<tts lang="ja">待ちなさい！あなた<\/tts>/);
  assert.match(script, /speaker="学园长"[^>]*><display lang="zh">打扰了。<\/display><\/beat>/);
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
