import test from 'node:test';
import assert from 'node:assert/strict';

import { TRAINING_FOCUS, buildTrainingScenePrompt, pickTrainingFocus, trainingTurnTitle } from '../sandbox/sandbox-free-training.js';
import { createFreeSandboxState, performLocationActivity } from '../sandbox/sandbox-free-core.js';

const idol = (name, short) => ({ name, short, affection: 30, stats: { Vo: 48, Da: 30, Vi: 30 } });

test('特训切入点：不会连着两次一样', () => {
  for (let last = 0; last < TRAINING_FOCUS.length; last += 1) {
    for (const r of [0, 0.3, 0.6, 0.999, 1]) {
      const next = pickTrainingFocus(last, () => r);
      assert.ok(next >= 0 && next < TRAINING_FOCUS.length);
      assert.notEqual(next, last);
    }
  }
  assert.equal(pickTrainingFocus(-1, () => 0), 0);
});

test('特训剧情提示词：练什么、切入点、关系，不抢羁绊剧情', () => {
  const one = buildTrainingScenePrompt({ entries: [idol('藤田琴音', '琴音')], statKey: 'Vo', focus: 2, background: 'bg', placeLabel: '声乐教室', clockText: '16:00', relationLines: '信任' });
  assert.match(one, /声乐特训/);
  assert.ok(one.includes(TRAINING_FOCUS[2]));
  assert.match(one, /background 固定为 bg/);
  assert.match(one, /6 到 10 个 <beat>/);
  assert.match(one, /不要提前演她的羁绊剧情|不要写告白/);
  assert.doesNotMatch(one, /每个人都要有台词/);
  const two = buildTrainingScenePrompt({ entries: [idol('藤田琴音', '琴音'), idol('花海咲季', '咲季')], statKey: 'Da', background: 'bg', placeLabel: 'x', clockText: 'x' });
  assert.match(two, /每个人都要有台词/);
  assert.equal(buildTrainingScenePrompt({ entries: [], statKey: 'Da' }), '');
  assert.equal(trainingTurnTitle([idol('藤田琴音', '琴音')], 'Vi'), '【特训】和琴音练表现力');
});

test('特训结算带上这次练了谁、练了什么；休息没有', () => {
  const state = { ...createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' }), currentLocationId: 'vocal_room', energy: 100, coins: 1000 };
  const res = performLocationActivity(state, 'train_Vo', { presentIdolIds: ['fktn', 'hski'] });
  assert.equal(res.statKey, 'Vo');
  assert.deepEqual(res.trainedIds, ['fktn'], 'only produced idols train');
  assert.equal(performLocationActivity(state, 'rest_meal').trainedIds, undefined);
});
