import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { createSandboxState } from '../sandbox/sandbox-core.js';
import { KOTONE_BOND_EPISODE_1 } from '../sandbox/sandbox-kotone-bond.js';
import {
  PRODUCE_OPENING_SEEDS,
  buildProduceOpeningPrompt,
  listProduceIdols,
  markProduceOpeningSeen,
  produceOpeningContext,
  produceRunStarted,
} from '../sandbox/sandbox-opening.js';

test('新存档停在起始界面，已经育成过的存档直接进入', () => {
  const fresh = createSandboxState({ idolId: '藤田琴音' });
  assert.equal(produceRunStarted(fresh), false);
  const started = createSandboxState({ idolId: '花海咲季' });
  started.flags = { produceStarted: true };
  assert.equal(produceRunStarted(started), true);
  const later = createSandboxState({ idolId: '藤田琴音', day: 2 });
  assert.equal(produceRunStarted(later), true);
  const seen = markProduceOpeningSeen(fresh);
  assert.equal(seen.flags.produceStarted, true);
  assert.equal(produceRunStarted(seen), true);
});

test('起始名单覆盖可育成偶像，第一话使用各自的开场种子', () => {
  const idols = listProduceIdols();
  assert.equal(idols.includes('藤田琴音'), true);
  assert.equal(idols.includes('花海咲季'), true);
  assert.equal(idols.includes('秦谷美铃'), true);
  assert.equal(idols.includes('亚纱里老师'), false);
  const app = readFileSync(new URL('../../hatsu-produce-local/app.js', import.meta.url), 'utf8');
  const misuzu = app.match(/"秦谷美铃": \{\s*0: "((?:\\.|[^"\\])*)"/)?.[1];
  assert.equal(PRODUCE_OPENING_SEEDS.秦谷美铃, JSON.parse(`"${misuzu}"`));
  assert.equal(PRODUCE_OPENING_SEEDS.藤田琴音, KOTONE_BOND_EPISODE_1.seed);

  const kotone = buildProduceOpeningPrompt(createSandboxState({ idolId: '藤田琴音' }), { locationLabel: '制作人科教室' });
  assert.match(kotone, /这不是搭讪吧/);
  assert.match(kotone, /校外街道-午/);
  const hski = buildProduceOpeningPrompt(createSandboxState({ idolId: '花海咲季' }));
  assert.match(hski, /花海咲季/);
  assert.match(hski, /世界第一/);
  assert.match(hski, /20 个左右/);
  assert.doesNotMatch(hski, /这不是搭讪吧/);
  const after = markProduceOpeningSeen(createSandboxState({ idolId: '花海咲季' }));
  after.idolId = '花海咲季';
  assert.match(produceOpeningContext(after), /第1话《担当开场》已经发生/);
  assert.match(produceOpeningContext(after), /能帮我赢吗/);
});
