import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY_CONDITIONS, INCIDENTS, INCIDENT_MODIFIERS } from '../sandbox/sandbox-incident-catalog.js';
import {
  acceptInvite, applyConditionToTraining, applyIncidentEffects, attachedIncidentFor, buildIncidentFallbackScene, buildIncidentScenePrompt,
  conditionBlocksLocation, conditionCommissionBonus, conditionOnDay, conditionView, dayPacing, declineInvite, deliverPhoneMessage,
  duePhoneMessage, incidentAttachLine, incidentLegality, incidentLog, incidentPromptLine, incidentView, inviteForSlot, normalizeIncidents,
  planIncidentDay, rollAttachIncident,
} from '../sandbox/sandbox-incidents.js';
import { IDOL_ISSUE_PACKS } from '../sandbox/sandbox-idol-issues.js';
import { normalizeIssues, refreshIssueUnlocks, revealIssue, unlockIssuesByEvent } from '../sandbox/sandbox-issues.js';
import { SANDBOX_LOCATIONS } from '../sandbox/sandbox-world.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import { normalizeChatReply } from '../beat-chat.js';

const idol = '藤田琴音';
const fresh = (day = 2, extra = {}) => refreshIssueUnlocks({ ...createSandboxState({ idolId: idol }), day, ...extra });
const withCondition = (state, condition) => ({ ...state, incidents: { ...normalizeIncidents(state.incidents), seed: 't', day: state.day, pacing: 'normal', condition } });
const def = (id) => INCIDENTS.find((item) => item.id === id);

/** 找一个能在某天抽到 predicate 的种子（结果是确定的，只是为了不把种子写死在测试里）。 */
function seedFor(state, predicate, tries = 400) {
  for (let i = 0; i < tries; i += 1) {
    const planned = planIncidentDay(state, { seed: `seed${i}` });
    if (predicate(planned.state)) return planned.state;
  }
  throw new Error('没有找到合适的种子');
}

test('事件目录：字段齐全，地点、现场变量和课题都存在，模板戏能播', () => {
  const locationIds = new Set(SANDBOX_LOCATIONS.map((location) => location.id));
  const issueIds = new Set(Object.values(IDOL_ISSUE_PACKS).flat().map((issue) => issue.id));
  const ids = new Set();
  const state = fresh(3);
  for (const item of INCIDENTS) {
    assert.ok(!ids.has(item.id), `重复的 id ${item.id}`);
    ids.add(item.id);
    assert.ok(['attach', 'invite', 'phone'].includes(item.channel), item.id);
    assert.ok(['heroic', 'romance'].includes(item.style), item.id);
    assert.ok(['minor', 'moderate', 'major'].includes(item.severity), item.id);
    assert.ok(item.variants.length >= 1, item.id);
    if (item.channel === 'attach') assert.ok(item.actions?.length, item.id);
    if (item.channel === 'invite') assert.ok(item.slots?.length && item.accept && item.decline, item.id);
    if (item.locationId) assert.ok(locationIds.has(item.locationId), `${item.id} 地点 ${item.locationId}`);
    for (const modifier of item.modifiers || []) assert.ok(INCIDENT_MODIFIERS[modifier], `${item.id} ${modifier}`);
    if (item.issue) assert.ok(issueIds.has(item.issue.id), `${item.id} 课题 ${item.issue.id}`);
    for (const variant of item.variants) {
      if (item.channel === 'phone') {
        assert.ok(variant.text, item.id);
        continue;
      }
      assert.ok(variant.title && variant.premise && variant.fallback.length, item.id);
      const instance = { id: item.id, variant: item.variants.indexOf(variant), actorId: item.needs?.other ? '月村手毬' : '', modifiers: [], effects: {}, declineEffects: {} };
      const script = buildIncidentFallbackScene(state, incidentView(state, normalizeIncidents({ attached: [instance] }).attached[0]), { background: '3d-adv-classroom-00-00-noon' });
      assert.equal(normalizeChatReply(script, { preserveBackground: true }).ok, true, item.id);
      assert.doesNotMatch(script, /\{idol\}|\{other\}/, item.id);
    }
  }
  for (const condition of DAY_CONDITIONS) {
    for (const id of condition.closed || []) assert.ok(locationIds.has(id), `${condition.id} ${id}`);
  }
});

test('节奏跟着日历走：休息日约会，考试和公演前紧张，第 1 日和考完第二天平静', () => {
  const pace = (day) => dayPacing(fresh(day));
  assert.equal(pace(1), 'calm');
  assert.equal(pace(3), 'normal');
  assert.equal(pace(5), 'date');
  assert.equal(pace(6), 'tense');
  assert.equal(pace(7), 'calm');
  assert.equal(pace(8), 'date');
  assert.equal(pace(9), 'tense');
  assert.equal(pace(10), 'tense');
});

test('每天的计划：同一种子结果相同，同一天不重排；休息日只有休息日的状况、没有邀约', () => {
  const state = fresh(3);
  const first = planIncidentDay(state, { seed: 'abc' });
  const again = planIncidentDay(state, { seed: 'abc' });
  assert.deepEqual(first.state.incidents, again.state.incidents);
  assert.equal(first.planned, true);
  const same = planIncidentDay(first.state, { seed: 'other' });
  assert.equal(same.planned, false);
  assert.equal(same.state, first.state);
  for (let i = 0; i < 30; i += 1) {
    const rest = planIncidentDay(fresh(5), { seed: `r${i}` }).state;
    const incidents = normalizeIncidents(rest.incidents);
    assert.equal(incidents.pacing, 'date');
    assert.equal(incidents.invite, null);
    assert.equal(DAY_CONDITIONS.find((item) => item.id === incidents.condition)?.rest, true);
  }
});

test('今日状况：开场效果只结算一次；训练、委托、地图都受影响', () => {
  const energetic = seedFor(fresh(2), (state) => state.incidents.condition === 'full_energy');
  assert.equal(energetic.stats.stamina, 90);
  assert.equal(planIncidentDay(energetic, { seed: 'x' }).state.stats.stamina, 90);
  assert.equal(conditionView(energetic).title, '状态绝佳');
  assert.equal(conditionOnDay(energetic, 2).icon, '旺');

  const settlement = { costs: { stamina: 12 }, rewards: { Vo: 40, Da: 6, Vi: 5, stress: 2 } };
  const rain = applyConditionToTraining(withCondition(fresh(3), 'rain'), settlement);
  assert.equal(rain.settlement.rewards.Vo, 46);
  assert.equal(rain.settlement.rewards.Da, 6);
  assert.match(rain.note, /下雨：Vo \+6/);
  const teacher = applyConditionToTraining(withCondition(fresh(3), 'teacher_round'), settlement);
  assert.equal(teacher.settlement.rewards.stress, 4);
  const sleepy = applyConditionToTraining(withCondition(fresh(3), 'overslept'), settlement);
  assert.equal(sleepy.settlement.costs.stamina, 14);
  assert.equal(applyConditionToTraining(withCondition(fresh(3), 'ordinary'), settlement).settlement, settlement);

  assert.match(conditionBlocksLocation(withCondition(fresh(3), 'rain'), 'school_ground'), /下雨/);
  assert.equal(conditionBlocksLocation(withCondition(fresh(3), 'rain'), 'vocal_room'), '');
  assert.equal(conditionCommissionBonus(withCondition(fresh(3), 'open_campus'), 100), 50);
  assert.equal(conditionCommissionBonus(withCondition(fresh(3), 'rain'), 100), 0);
  assert.match(incidentPromptLine(withCondition(fresh(3), 'rain')), /【今天的状况】今天一整天都在下雨/);
  assert.equal(incidentPromptLine(withCondition(fresh(3), 'ordinary')), '');
});

test('合法性：课题阶段、行动、属性、在场和冷却', () => {
  let state = withCondition(fresh(3), 'ordinary');
  const ctx = { channel: 'attach', action: 'training', attribute: 'Vo', slotIndex: 0, present: true };
  assert.equal(incidentLegality(state, def('voice_catch'), ctx).reason, 'issue_stage', '唱歌的心结还没浮现');
  assert.equal(incidentLegality(state, def('humming'), ctx).reason, 'issue_stage');
  state = revealIssue(unlockIssuesByEvent(state, 'exam').state, 'singing');
  assert.equal(incidentLegality(state, def('voice_catch'), ctx).ok, true);
  assert.equal(incidentLegality(state, def('voice_catch'), { ...ctx, attribute: 'Da' }).reason, 'attribute');
  assert.equal(incidentLegality(state, def('voice_catch'), { ...ctx, action: 'commission' }).reason, 'action');
  assert.equal(incidentLegality(state, def('quiet_moment'), { ...ctx, action: 'explore', present: false }).reason, 'present');
  assert.equal(incidentLegality({ ...state, idolId: '花海咲季' }, def('voice_catch'), ctx).reason, 'idol');
  const cooled = { ...state, incidents: { ...state.incidents, history: [{ day: 2, id: 'small_breakthrough', channel: 'attach', category: 'chance', style: 'heroic', severity: 'minor' }] } };
  assert.equal(incidentLegality(cooled, def('small_breakthrough'), ctx).reason, 'cooldown');
  const streak = { ...state, incidents: { ...state.incidents, history: [
    { day: 3, id: 'teacher_tip', channel: 'attach', category: 'snag', style: 'heroic', severity: 'minor' },
    { day: 3, id: 'mixup', channel: 'attach', category: 'snag', style: 'heroic', severity: 'minor' },
  ] } };
  assert.equal(incidentLegality(streak, def('equipment_trouble'), ctx).reason, 'category_streak', '同一类别不连着出三次');
  const calm = { ...state, day: 2, incidents: { ...state.incidents, day: 2, pacing: 'calm' } };
  assert.equal(incidentLegality(calm, def('rival_next_room'), ctx).reason, 'moderate_budget', '平静的日子没有中等事件');
});

test('附着：按额度、一个时段最多一件；效果当场结算，外出剧情能拿到它', () => {
  const base = withCondition(fresh(3), 'ordinary');
  let found = null;
  for (let i = 0; i < 60 && !found; i += 1) {
    const state = { ...base, incidents: { ...base.incidents, seed: `a${i}` } };
    const rolled = rollAttachIncident(state, { action: 'explore', locationId: 'courtyard', slotIndex: 3, present: true, others: ['月村手毬'] });
    if (rolled.incident) found = { before: state, ...rolled };
  }
  assert.ok(found, '应该能碰上一件事');
  const again = rollAttachIncident(found.before, { action: 'explore', locationId: 'courtyard', slotIndex: 3, present: true, others: ['月村手毬'] });
  assert.equal(again.incident.id, found.incident.id, '同样的输入同样的结果');
  assert.equal(rollAttachIncident(found.state, { action: 'training', attribute: 'Da', locationId: 'dance_room', slotIndex: 3, present: true }).incident, null, '同一时段不再碰上');
  assert.equal(attachedIncidentFor(found.state, { slotIndex: 3, action: 'explore' }).id, found.incident.id);
  assert.equal(normalizeIncidents(found.state.incidents).history.at(-1).id, found.incident.id);
  const line = incidentAttachLine(found.incident);
  assert.match(line, /【这一次碰上的事】/);
  assert.match(line, /不要改数值/);
  // 平静的日子最多一件
  const calm = { ...base, incidents: { ...base.incidents, pacing: 'calm', attached: [{ id: 'small_breakthrough', slotIndex: 0 }] } };
  for (let slot = 1; slot < 4; slot += 1) assert.equal(rollAttachIncident(calm, { action: 'explore', locationId: 'courtyard', slotIndex: slot, present: true }).incident, null);
});

test('效果：属性不超上限，体力压力好感夹在 0 到 100；课题进展最多到差一步', () => {
  const state = fresh(3);
  const applied = applyIncidentEffects(state, { stats: { Vo: 99999, stamina: 50, stress: -20, trust: 3 }, coins: 30, fame: 2, bond: { 月村手毬: 2 } }).state;
  assert.ok(applied.stats.Vo < 99999);
  assert.equal(applied.stats.stamina, 100);
  assert.equal(applied.stats.stress, 0);
  assert.equal(applied.wallet.coins, state.wallet.coins + 30);
  assert.equal(applied.idolAffinity['月村手毬'], 2);
  let revealed = revealIssue(unlockIssuesByEvent(state, 'training').state, 'overwork');
  for (let i = 0; i < 4; i += 1) {
    revealed = applyIncidentEffects({ ...revealed, day: 3 + i }, { issueNote: { id: 'overwork', text: '劝她回去休息' } }).state;
  }
  const item = normalizeIssues(revealed.issues, idol).items.overwork;
  assert.equal(item.progress, 2, '目标 3，事件最多算到 2');
  assert.match(item.notes[0].text, /第 3 日劝她回去休息/);
});

test('邀约：接受结算效果、婉拒结算婉拒的效果；选了别的行动算没回应，第二天也会记成没回应', () => {
  const state = seedFor(fresh(3), (planned) => planned.incidents.invite?.id === 'rival_challenge');
  const slot = state.incidents.invite.slotIndex;
  const view = inviteForSlot(state, slot);
  assert.equal(view.title, '同期的挑战书');
  assert.ok(['花海咲季', '月村手毬'].includes(view.actorId));
  assert.equal(inviteForSlot(state, (slot + 1) % 4), null);
  const accepted = acceptInvite(state, slot);
  assert.equal(accepted.state.wallet.fame, state.wallet.fame + 8);
  assert.equal(accepted.state.stats.Vo, state.stats.Vo + 35);
  assert.equal(accepted.state.stats.Da, state.stats.Da + 35);
  assert.equal(accepted.state.stats.Vi, state.stats.Vi + 35);
  assert.equal(accepted.state.stats.trust, state.stats.trust + 3);
  assert.equal(inviteForSlot(accepted.state, slot), null, '接受后不再显示');
  assert.equal(incidentLog(accepted.state).find((row) => row.channel === 'invite').outcome, '接受了');
  const declined = declineInvite(state, slot);
  assert.equal(declined.state.stats.stress, state.stats.stress + 1);
  assert.equal(incidentLog(declined.state).find((row) => row.channel === 'invite').outcome, '婉拒了');
  const missed = declineInvite(state, slot, { outcome: 'missed' });
  assert.equal(incidentLog(missed.state).find((row) => row.channel === 'invite').outcome, '没有回应');
  const nextDay = planIncidentDay({ ...state, day: 4 }, { seed: 'n' }).state;
  assert.equal(normalizeIncidents(nextDay.incidents).history.find((row) => row.channel === 'invite' && row.day === 3).outcome, 'ignored');
  const scene = buildIncidentScenePrompt(state, view, { kind: 'invite', background: 'bg-1', slotLabel: '放学后' });
  assert.match(scene, /制作人接受了一个邀约/);
  assert.match(scene, /background 固定为 bg-1/);
  assert.match(scene, /不要输出 <choice>/);
  assert.doesNotMatch(scene, /<option>/);
});

test('夜里的消息：送达后记下，第二天的提示词会接上', () => {
  const state = seedFor(fresh(3), (planned) => Boolean(planned.incidents.phone));
  const due = duePhoneMessage(state);
  assert.ok(due.text);
  const delivered = deliverPhoneMessage(state);
  assert.equal(delivered.message.text, due.text);
  assert.equal(duePhoneMessage(delivered.state), null);
  const tomorrow = planIncidentDay({ ...delivered.state, day: 4 }, { seed: 'n' }).state;
  assert.match(incidentPromptLine(tomorrow), new RegExp(`【昨晚的消息】琴音昨晚发来 LINE：「${due.text.slice(0, 6).replace(/[()（）]/g, '.')}`));
  const exam = seedFor(fresh(5), (planned) => planned.incidents.phone?.id === 'exam_nerves', 50);
  assert.match(duePhoneMessage(exam).text, /期中考试/);
});

test('闲聊上下文带上今日状况', () => {
  const state = withCondition(fresh(3), 'rain');
  assert.match(buildSandboxAiContext(state), /【今天的状况】今天一整天都在下雨/);
});
