import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { normalizeChatReply } from '../beat-chat.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import {
  KOTONE_BOND_EPISODE_1,
  buildKotoneBondEpisodePrompt,
  kotoneBondContext,
  markKotoneBondSeen,
} from '../sandbox/sandbox-kotone-bond.js';

test('第一话使用育成前端的琴音开场种子', () => {
  const app = readFileSync(new URL('../../hatsu-produce-local/app.js', import.meta.url), 'utf8');
  const seed = app.match(/"藤田琴音": \{\s*0: "([^"]+)"/)?.[1];
  assert.equal(KOTONE_BOND_EPISODE_1.seed, seed);
  assert.match(KOTONE_BOND_EPISODE_1.guidance, /校外街道/);
});

test('触发提示带上种子和场景，播完后才进入后续上下文', () => {
  const state = createSandboxState({ idolId: '藤田琴音' });
  const prompt = buildKotoneBondEpisodePrompt(state, { locationLabel: '制作人科教室' });
  assert.match(prompt, /这不是搭讪吧/);
  assert.match(prompt, /<beat speaker="藤田琴音"/);
  assert.match(prompt, /不要输出 JSON/);
  assert.match(prompt, /20 个左右/);
  assert.match(prompt, /不少于 10 个/);
  assert.match(prompt, /校外街道-午/);
  assert.match(prompt, /目标是第 10 日的初次公演/);
  assert.equal(kotoneBondContext(state), '');
  const seen = markKotoneBondSeen(state, 1);
  const context = [buildSandboxAiContext(seen), kotoneBondContext(seen)].join('\n\n');
  assert.match(context, /第1话《担当开场》已经发生/);
  assert.match(context, /这不是搭讪吧/);
});

test('模型把第一话写成 JSON 数组时仍能播，并保留两条场景', () => {
  const raw = `[
  {"speaker":"藤田琴音","cue":"吃惊","face":"惊讶","look":"camera","position":"center","background":"校外街道-午","shot":"medium","text":"<display lang=\\"zh\\">这难道是搭讪？</display><tts lang=\\"ja\\">これってまさかナンパ？</tts>"},
  {"speaker":"藤田琴音","cue":"干劲","face":"开心","look":"camera","position":"center","background":"制作人课室-午","shot":"medium","text":"<display lang=\\"zh\\">我要出人头地。</display><tts lang=\\"ja\\">成り上がってみせます。</tts>"}
]
<relationship_update>{"藤田琴音":1}</relationship_update>`;
  assert.equal(normalizeChatReply(raw).ok, true);
  const story = normalizeChatReply(raw, { preserveBackground: true });
  assert.equal(story.ok, true);
  assert.match(story.script, /background="校外街道-午"/);
  assert.match(story.script, /background="制作人课室-午"/);
  assert.doesNotMatch(story.script, /relationship_update/);
});

test('第一话可以换到校外街道，闲聊仍锁在当前场景', () => {
  const raw = '<beat speaker="藤田琴音" background="校外街道-午">这不是搭讪吧？</beat>';
  const story = normalizeChatReply(raw, { preserveBackground: true });
  assert.equal(story.ok, true);
  assert.match(story.script, /background="校外街道-午"/);
  const chat = normalizeChatReply(raw, { background: '家·教室（午）' });
  assert.match(chat.script, /background="家·教室（午）"/);
});

test('第一话保留中文动作表情和共享 camera，闲聊仍锁镜头', () => {
  const raw = '<beat speaker="藤田琴音" cue="吃惊" face="惊讶" background="校外街道-午" shot="medium" camera="close"><display lang="zh">这是搭讪吧。</display></beat>';
  const story = normalizeChatReply(raw, { preserveBackground: true });
  assert.equal(story.ok, true);
  assert.equal(story.beats[0].cue, 'odoroku');
  assert.equal(story.beats[0].camera, 'close');
  assert.match(story.script, /camera="close"/);
  const chat = normalizeChatReply(raw, { background: '家·教室（午）' });
  assert.equal(chat.beats[0].cue, 'odoroku');
  assert.doesNotMatch(chat.script, /camera-motion/);
  assert.match(chat.script, /shot="medium"/);
});
