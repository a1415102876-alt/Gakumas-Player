import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEBUT_THEMES, debutBookingDays, debutContextLine, debutPlanPromptLine, debutReminder, normalizeDebutPlan,
} from '../sandbox/sandbox-free-debut.js';
import {
  applyForFirstLive, bookFirstLive, buildFreeSandboxContext, canRehearseFirstLive, clockAfterFirstLive, createFreeSandboxState,
  evaluateFirstLiveReadiness, finishFirstLiveRehearsal, firstLivePlanStatus, markFirstLiveCleared, normalizeFreeSandboxState,
  peopleAtFreeLocation, scheduleIdolMeeting, sleepToNextDay, takenFirstLiveSlots,
} from '../sandbox/sandbox-free-core.js';
import { buildSongScenePrompt } from '../sandbox/sandbox-free-song.js';
import { debutApplicationScript } from '../sandbox/sandbox-free-guide.js';

const READY = {
  isProduced: true,
  met: true,
  stats: { Vo: 90, Da: 80, Vi: 80 },
  bondSeen: [2],
  song: { stage: 'practice', demo: { arrangement: 'band', tempo: 'mid', mood: 'resolve', day: 1 }, mastery: 100, milestonesSeen: [34, 67, 100], notes: [] },
};

function readyState(ids = ['fktn'], patch = {}) {
  const state = createFreeSandboxState({ startMode: 'picked', initialIdolId: ids[0] });
  const roster = { ...state.roster };
  for (const id of ids) roster[id] = { ...roster[id], ...READY };
  return { ...state, day: 3, clockMinutes: 600, coins: 1500, energy: 100, roster, ...patch };
}

const at = (state, locationId, patch = {}) => ({ ...state, currentLocationId: locationId, ...patch });
const step = (state, present = []) => firstLivePlanStatus(state, 'fktn', { presentIdolIds: present }).step;

function booked(patch = {}) {
  let state = applyForFirstLive(at(readyState(), 'home_classroom'), 'fktn', 'hello').state;
  state = bookFirstLive(at(state, 'hall_exterior'), 'fktn', { day: 5, slot: 'night' }).state;
  return { ...state, ...patch };
}

test('筹备只在登台门槛达到之后开始', () => {
  assert.equal(evaluateFirstLiveReadiness(readyState().roster.fktn).ready, true);
  assert.equal(step(readyState()), 'apply');
  const raw = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  assert.equal(step(raw), 'none');
  assert.equal(applyForFirstLive(at(raw, 'home_classroom'), 'fktn', 'hello').ok, false);
});

test('申请要在制作人科教室交，而且要选主题', () => {
  const state = readyState();
  assert.equal(applyForFirstLive(at(state, 'vocal_room'), 'fktn', 'hello').ok, false);
  assert.equal(applyForFirstLive(at(state, 'home_classroom'), 'fktn', 'nope').ok, false);
  const res = applyForFirstLive(at(state, 'home_classroom'), 'fktn', 'thanks');
  assert.equal(res.ok, true);
  assert.equal(step(res.state), 'book');
  assert.equal(res.state.roster.fktn.debutPlan.theme, 'thanks');
});

test('订档期：地点、日期范围、场地费', () => {
  const applied = applyForFirstLive(at(readyState(), 'home_classroom'), 'fktn', 'hello').state;
  assert.deepEqual(debutBookingDays(3), [5, 6, 7, 8]);
  assert.equal(bookFirstLive(applied, 'fktn', { day: 5, slot: 'noon' }).ok, false, '不在大堂');
  const hall = at(applied, 'hall_exterior');
  assert.equal(bookFirstLive(hall, 'fktn', { day: 4, slot: 'noon' }).ok, false);
  assert.equal(bookFirstLive(hall, 'fktn', { day: 9, slot: 'noon' }).ok, false);
  assert.equal(bookFirstLive(hall, 'fktn', { day: 5, slot: 'late' }).ok, false);
  const poor = bookFirstLive({ ...hall, coins: 499 }, 'fktn', { day: 5, slot: 'noon' });
  assert.equal(poor.ok, false);
  assert.match(poor.reason, /初星币不足/);
  const res = bookFirstLive(hall, 'fktn', { day: 5, slot: 'noon' });
  assert.equal(res.ok, true);
  assert.equal(res.state.coins, 1000);
  assert.match(res.summary, /第 5 日 午场 14:00/);
  assert.equal(step(res.state), 'rehearse');
});

test('两位担当不能订同一场', () => {
  let state = readyState(['fktn', 'hski'], { coins: 3000 });
  for (const id of ['fktn', 'hski']) state = applyForFirstLive(at(state, 'home_classroom'), id, 'hello').state;
  state = at(state, 'hall_offstage');
  state = bookFirstLive(state, 'fktn', { day: 5, slot: 'night' }).state;
  assert.deepEqual([...takenFirstLiveSlots(state, 'hski')], ['5:night']);
  assert.equal(bookFirstLive(state, 'hski', { day: 5, slot: 'night' }).ok, false);
  assert.equal(bookFirstLive(state, 'hski', { day: 5, slot: 'noon' }).ok, true);
});

test('彩排要在大堂里、她在场、体力够；做完扣体力和时间，只做一次', () => {
  const state = booked();
  const inHall = at(state, 'hall_offstage');
  assert.equal(canRehearseFirstLive(state, 'fktn', { presentIdolIds: ['fktn'] }).ok, false);
  assert.equal(canRehearseFirstLive(inHall, 'fktn').ok, false);
  assert.equal(canRehearseFirstLive({ ...inHall, energy: 10 }, 'fktn', { presentIdolIds: ['fktn'] }).ok, false);
  assert.equal(canRehearseFirstLive(inHall, 'fktn', { presentIdolIds: ['fktn'] }).ok, true);
  const done = finishFirstLiveRehearsal(inHall, 'fktn');
  assert.equal(done.energy, 75);
  assert.equal(done.clockMinutes, inHall.clockMinutes + 90);
  assert.equal(step(done), 'wait');
  assert.equal(finishFirstLiveRehearsal(done, 'fktn'), done);
});

test('当天：开场前两小时起、在候场室、她在场才能登台；不彩排也行', () => {
  const day = booked({ day: 5 });
  assert.equal(step(at(day, 'toschool', { clockMinutes: 900 })), 'rehearse');
  const early = firstLivePlanStatus(at(day, 'hall_waiting', { clockMinutes: 900 }), 'fktn', { presentIdolIds: ['fktn'] });
  assert.equal(early.canPerform, false);
  assert.equal(early.canWait, true);
  const outside = firstLivePlanStatus(at(day, 'toschool', { clockMinutes: 960 }), 'fktn');
  assert.equal(outside.step, 'show');
  assert.equal(outside.canPerform, false);
  const ready = firstLivePlanStatus(at(day, 'hall_waiting', { clockMinutes: 960 }), 'fktn', { presentIdolIds: ['fktn'] });
  assert.equal(ready.canPerform, true);
  // 已经在后台和她待着：聊得再晚也不算错过。
  assert.equal(firstLivePlanStatus(at(day, 'hall_waiting', { clockMinutes: 1260 }), 'fktn', { presentIdolIds: ['fktn'] }).canPerform, true);
  assert.equal(step(at(day, 'toschool', { clockMinutes: 1141 })), 'missed');
});

test('公演当天她在候场室等，别的邀约和昨晚的休息都盖不过', () => {
  const day = at(booked({ day: 5, companions: [], worldOverrides: { stays: {}, schedules: [] } }), 'toschool', { clockMinutes: 900 });
  const here = (state) => peopleAtFreeLocation(state, 'hall_waiting').map((p) => p.idolId);
  assert.ok(here(day).includes('fktn'));
  const invited = scheduleIdolMeeting(day, 'fktn', 'library').state;
  assert.ok(here(invited).includes('fktn'));
  assert.ok(!here({ ...day, day: 4 }).includes('fktn'));
});

test('错过了就改期：哪里都能办，付改期费，彩排保留', () => {
  let state = finishFirstLiveRehearsal(at(booked(), 'hall_offstage'), 'fktn');
  for (let i = 0; i < 3; i += 1) state = sleepToNextDay(state);
  assert.equal(state.day, 6);
  assert.equal(step(state), 'missed');
  const coins = state.coins;
  const res = bookFirstLive(state, 'fktn', { day: 8, slot: 'noon' });
  assert.equal(res.ok, true);
  assert.equal(res.state.coins, coins - 200);
  assert.equal(step(res.state), 'wait');
});

test('读档保留筹备进度，旧存档从申请开始，坏数据退回上一步', () => {
  const state = booked();
  assert.deepEqual(normalizeFreeSandboxState(JSON.parse(JSON.stringify(state))).roster.fktn.debutPlan, state.roster.fktn.debutPlan);
  const old = JSON.parse(JSON.stringify(readyState()));
  delete old.roster.fktn.debutPlan;
  assert.equal(step(normalizeFreeSandboxState(old)), 'apply');
  assert.equal(normalizeDebutPlan({ stage: 'booked', theme: 'hello', day: 0, slot: 'night' }).stage, 'applied');
  assert.equal(normalizeDebutPlan({ stage: 'booked', theme: 'x', day: 4, slot: 'night' }).stage, 'none');
});

test('演完之后走到开场一小时后，筹备结束', () => {
  const day = at(booked({ day: 5 }), 'hall_waiting', { clockMinutes: 1060 });
  assert.equal(clockAfterFirstLive(day, 'fktn'), 1140);
  assert.equal(clockAfterFirstLive({ ...day, clockMinutes: 1200 }, 'fktn'), 1200);
  const cleared = markFirstLiveCleared(day, 'fktn');
  assert.equal(step(cleared), 'cleared');
  assert.equal(debutContextLine(cleared.roster.fktn, { day: 5, clockMinutes: 1140 }), '');
});

test('她聊天时知道公演定在哪天', () => {
  const entry = booked().roster.fktn;
  assert.match(debutContextLine(entry, { day: 3, clockMinutes: 600 }), /2 天后（第 5 日 夜场 18:00）/);
  assert.match(debutContextLine(entry, { day: 4, clockMinutes: 600 }), /明天/);
  assert.match(debutContextLine(entry, { day: 5, clockMinutes: 600 }), /就在今天 18:00/);
  assert.match(debutContextLine(entry, { day: 6, clockMinutes: 600 }), /没能赶上/);
  const state = at(booked(), 'toschool', { companions: [{ idolId: 'fktn', purpose: '同行', sinceMinutes: 600 }] });
  assert.match(buildFreeSandboxContext(state), /琴音的初次公演：2 天后/);
});

test('提醒：前一天、当天早上、集合时间各一条', () => {
  const entry = booked().roster.fktn;
  const remind = (day, clockMinutes, locationId = 'toschool') => debutReminder(entry, { day, clockMinutes, locationId });
  assert.equal(remind(3, 600), null);
  const keys = [remind(4, 480), remind(5, 480), remind(5, 960)].map((item) => item.key);
  assert.equal(new Set(keys).size, 3);
  assert.equal(remind(5, 960, 'hall_waiting'), null);
  assert.equal(remind(6, 480), null);
});

test('彩排和登台前的提示词带上公演安排', () => {
  const entry = booked().roster.fktn;
  const common = { entry, background: 'bg', placeLabel: '观众席', clockText: '10:00', planLine: debutPlanPromptLine(entry) };
  const rehearsal = buildSongScenePrompt({ kind: 'rehearsal', ...common });
  assert.match(rehearsal, /空无一人的学园大堂/);
  assert.match(rehearsal, /公演主题是「让大家认识她」/);
  assert.match(rehearsal, /不要写成正式公演/);
  assert.match(buildSongScenePrompt({ kind: 'debut', ...common, rehearsed: false }), /没来得及彩排/);
  assert.doesNotMatch(buildSongScenePrompt({ kind: 'debut', ...common, rehearsed: true }), /没来得及彩排/);
});

test('申请剧情每个主题都有亚纱里老师的中日台词', () => {
  for (const theme of DEBUT_THEMES) {
    const script = debutApplicationScript({ idolName: '藤田琴音', theme, background: 'bg' });
    assert.equal((script.match(/speaker="亚纱里老师"/g) || []).length, 4);
    assert.equal((script.match(/<tts lang="ja">/g) || []).length, 4);
    assert.ok(script.includes(theme.answer));
  }
});
