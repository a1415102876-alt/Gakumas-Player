import assert from 'node:assert/strict';
import test from 'node:test';

import { applyAction, createSandboxState } from '../sandbox/sandbox-core.js';
import { buildTrainingScenePrompt, growthCardView, planTrainingSession } from '../sandbox/sandbox-growth.js';
import {
  PRODUCE_IDOL_PRESETS,
  produceActionSettlement,
  produceMeters,
  rankFor,
  rollProduceSpCandidates,
} from '../sandbox/sandbox-produce-stats.js';

test('星南的数值环使用旧前端预设、上限和评级', () => {
  const meters = Object.fromEntries(produceMeters('十王星南', {}).map((meter) => [meter.key, meter]));

  assert.equal(meters.Vo.value, 175);
  assert.equal(meters.Vo.cap, 1930);
  assert.equal(meters.Vo.growthText, '15%');
  assert.equal(meters.Vo.rank, 'B');
  assert.equal(meters.Da.value, 125);
  assert.equal(meters.Da.cap, 1650);
  assert.equal(meters.Da.growthText, '8%');
  assert.equal(meters.Vi.value, 140);
  assert.equal(meters.Vi.cap, 2200);
  assert.equal(meters.Vi.growthText, '20.5%');
  assert.equal(rankFor(30), 'A');
  assert.equal(rankFor(78), 'SS');
});

test('公开课和训练沿用旧前端的体力消耗与成长，并应用压力曲线与疲劳衰减', () => {
  const lesson = produceActionSettlement('藤田琴音', 'lesson', 'Vo', {});
  assert.equal(lesson.costText, '体力-10');
  assert.equal(lesson.costs.stamina, 10);
  assert.equal(lesson.rewards.Vo, 65);
  assert.equal(lesson.rewards.stress, 4);
  assert.equal(lesson.stressNote, '');

  const training = produceActionSettlement('藤田琴音', 'training', 'Vo', {});
  assert.equal(training.costText, '-12');
  assert.equal(training.costs.stamina, 12);
  assert.equal(training.rewards.Vo, 34);
  assert.equal(training.rewards.Da, 4);
  assert.equal(training.rewards.Vi, 4);
  assert.equal(training.rewards.stress, 6);

  const midStress = produceActionSettlement('藤田琴音', 'lesson', 'Vo', { stress: 35 });
  assert.equal(midStress.rewards.Vo, 59);
  assert.match(midStress.stressNote, /10%/);

  const highStress = produceActionSettlement('藤田琴音', 'lesson', 'Vo', { stress: 65 });
  assert.equal(highStress.rewards.Vo, 52);
  assert.match(highStress.stressNote, /20%/);

  const misuzu = produceActionSettlement('秦谷美铃', 'lesson', 'Da', {});
  assert.equal(misuzu.costs.stamina, 30);
  assert.equal(misuzu.rewards.Da, 98);
});

test('属性结算可以覆盖沙盒默认奖励，原上课定义保持不变', () => {
  const plain = applyAction(createSandboxState(), { kind: 'lesson' });
  assert.equal(plain.action.costs.stamina, 6);
  assert.equal(plain.action.rewards.Vi, 8);

  const settlement = produceActionSettlement('藤田琴音', 'lesson', 'Vo', {});
  const custom = applyAction(createSandboxState(), {
    kind: 'lesson',
    label: 'Vo公开课',
    costs: settlement.costs,
    rewards: settlement.rewards,
  });
  assert.equal(custom.ok, true);
  assert.equal(custom.entry.label, 'Vo公开课');
  assert.equal(custom.state.stats.Vo, 65);
  assert.equal(custom.state.stats.stamina, 70);
  assert.equal(custom.state.stats.stress, 4);
});

test('SP 训练机制：所有偶像与属性均满足 SP训练收益 > 公开课 > 普通训练，且同槽位抽取可复现', () => {
  for (const idolId of Object.keys(PRODUCE_IDOL_PRESETS)) {
    for (const attr of ['Vo', 'Da', 'Vi']) {
      const lesson = produceActionSettlement(idolId, 'lesson', attr, {});
      const normal = produceActionSettlement(idolId, 'training', attr, {}, { sp: false });
      const sp = produceActionSettlement(idolId, 'training', attr, {}, { sp: true });
      assert.equal(sp.sp, true);
      assert.equal(normal.sp, false);
      assert.ok(sp.totalGain > lesson.totalGain, `${idolId} ${attr}: SP(${sp.totalGain}) 应高于公开课(${lesson.totalGain})`);
      assert.ok(lesson.totalGain > normal.totalGain, `${idolId} ${attr}: 公开课(${lesson.totalGain}) 应高于普通训练(${normal.totalGain})`);
      assert.equal(sp.rewards.stress, 8);
    }
  }

  const a = rollProduceSpCandidates({ seed: 's1', day: 2, slotIndex: 2, idolId: '藤田琴音' });
  const b = rollProduceSpCandidates({ seed: 's1', day: 2, slotIndex: 2, idolId: '藤田琴音' });
  assert.deepEqual(a, b, '同一存档种子、日期与时段抽取结果固定');

  let hits = 0;
  for (let day = 1; day <= 30; day += 1) {
    for (let slot = 0; slot < 4; slot += 1) {
      const rolled = rollProduceSpCandidates({ seed: 'rate-check', day, slotIndex: slot, idolId: '藤田琴音' });
      hits += ['Vo', 'Da', 'Vi'].filter((attr) => rolled[attr]).length;
    }
  }
  assert.ok(hits > 80 && hits < 180, `360 次独立抽取中 SP 命中 ${hits} 次，应接近 35%`);

  const state = createSandboxState({ idolId: '藤田琴音' });
  const session = planTrainingSession(state, { kind: 'training', attribute: 'Da', sp: true, seed: 's1', slotIndex: 2 });
  assert.equal(session.sp, true);
  assert.equal(session.label, 'Da SP训练');
  assert.equal(growthCardView(session, { id: 1 }, { Da: 94 }).sp, true);
  assert.match(buildTrainingScenePrompt(state, session, { background: 'bg' }), /SP 特别训练/);
});
