import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CALENDAR_MONTH, DEBUT_CHEER_CHOICES, PRODUCE_STAGE, buildDebutBackstageFallback, buildDebutBackstagePrompt,
  buildDebutResultFallback, buildDebutResultPrompt, buildDebutWaitingRoomFallback, buildDebutWaitingRoomPrompt,
  buildMilestoneFallbackScene, buildMilestonePrompt, calendarPromptLine, calendarStatusLine,
  calendarView, closeCalendarDay, debutLiveLaunchSpec, evaluateMilestone, formatMilestoneRewards, isDebutSuccess,
  isRestDay, milestoneAt, milestoneOnDay, produceGain, recordMilestone, restDayPromptLine,
} from '../sandbox/sandbox-calendar.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import { createSandboxState } from '../sandbox/sandbox-core.js';
import { emptySlotDay, slotActionAvailability, startSlotAction } from '../sandbox/sandbox-slots.js';
import { incidentPromptLine } from '../sandbox/sandbox-incidents.js';
import { dayHighlights, greetingFallback } from '../sandbox/sandbox-day-bookends.js';
import { buildNightActivityPrompt, snsPromptLine } from '../sandbox/sandbox-sns.js';
import { buildStoryGuidePrompt } from '../sandbox/sandbox-story-guide.js';
import { buildDayMemoryPrompt } from '../sandbox/sandbox-journal.js';
import { normalizeChatReply } from '../beat-chat.js';

const idol = '藤田琴音';

test('第一阶段 10 天：第 6 日上午期中考试，第 10 日傍晚初次公演', () => {
  assert.equal(PRODUCE_STAGE.length, 10);
  assert.equal(milestoneAt(6, 0)?.id, 'exam');
  assert.equal(milestoneAt(6, 1), null);
  assert.equal(milestoneAt(10, 3)?.id, 'debut');
  assert.equal(milestoneOnDay(7), null);
});

test('日历：第 1 日是 4 月 10 日，过去划掉、今天标出、第 10 日是初次公演', () => {
  const view = calendarView({ idolId: idol, day: 4, stats: {} });
  const cells = view.weeks.flat().filter((cell) => !cell.blank);
  assert.equal(cells.length, CALENDAR_MONTH.days);
  assert.equal(view.weeks.flat()[CALENDAR_MONTH.firstWeekday].date, 1, '4 月 1 日落在星期二');
  const byDay = (day) => cells.find((cell) => cell.day === day);
  assert.equal(byDay(1).date, 10);
  assert.equal(byDay(1).status, 'past');
  assert.equal(byDay(4).status, 'today');
  assert.equal(byDay(6).milestone.id, 'exam');
  assert.equal(byDay(10).milestone.id, 'debut');
  assert.equal(byDay(10).weekday, 6, '初次公演在星期六');
  assert.equal(byDay(11).inStage, false);
  assert.equal(view.dayInStage, 4);
  assert.equal(calendarStatusLine({ day: 4 }), '期中考试还有 2 天');
  assert.equal(calendarStatusLine({ day: 6 }), '今天是期中考试');
});

test('考试按能力成长结算，结果只记一次，奖励不会重复发', () => {
  assert.equal(produceGain(idol, {}), 0);
  const weak = evaluateMilestone('exam', { idolId: idol, stats: { Vo: 50 } });
  assert.equal(weak.rank, 'C');
  const state = { idolId: idol, day: 6, stats: { Vo: 120, Da: 100, Vi: 200 }, wallet: { coins: 10, fame: 1 } };
  const result = evaluateMilestone('exam', state);
  assert.equal(result.gain, 420);
  assert.equal(result.rank, 'A');
  const first = recordMilestone(state, result);
  assert.equal(first.fresh, true);
  assert.equal(first.state.wallet.coins, 210);
  const again = recordMilestone(first.state, evaluateMilestone('exam', { ...first.state, stats: { Vo: 999, Da: 999, Vi: 999 } }));
  assert.equal(again.fresh, false);
  assert.equal(again.record.rank, 'A', '已经考过就沿用原来的结果');
  assert.equal(again.state.wallet.coins, 210);
});

test('初次公演加上考试、好感度和课题的加分', () => {
  const base = { idolId: idol, stats: { Vo: 150, Da: 150, Vi: 150, trust: 0 } };
  assert.equal(evaluateMilestone('debut', base).score, 450);
  const exam = recordMilestone({ ...base, wallet: {} }, evaluateMilestone('exam', { idolId: idol, stats: { Vo: 300, Da: 200, Vi: 200 } })).state;
  const boosted = evaluateMilestone('debut', { ...exam, stats: { ...base.stats, trust: 20 } }, { questReady: true });
  assert.equal(boosted.score, 450 + 120 + 60 + 100);
  assert.equal(boosted.rank, 'A');
});

test('一天结束时没参加的日程记成缺席', () => {
  const closed = closeCalendarDay({ idolId: idol, day: 6 }, 6);
  assert.equal(closed.calendar.records.exam.missed, true);
  assert.equal(closed.calendar.records.debut, undefined);
  assert.equal(closeCalendarDay(closed, 6), closed, '没有变化时原样返回');
  assert.match(calendarPromptLine({ ...closed, day: 7 }), /期中考试已经结束（缺席）/);
  assert.match(calendarPromptLine({ ...closed, day: 7 }), /初次公演在第 10 日，还有 3 天/);
});

test('有日程的时段只能选日程，别的时段不能选日程', () => {
  const day = { ...emptySlotDay(6, 0), companion: 'together' };
  const exam = milestoneAt(6, 0);
  assert.equal(slotActionAvailability(day, 'training', { milestone: exam }).ok, false);
  assert.equal(slotActionAvailability(day, 'milestone', { milestone: exam }).ok, true);
  assert.equal(slotActionAvailability(day, 'milestone').ok, false);
  assert.equal(slotActionAvailability(day, 'training').ok, true);
  assert.equal(startSlotAction(day, 'milestone', { milestone: exam }).slotDay.action, 'milestone');
});

test('考试的提示词带着结果；模板演出是能播的 Beat', () => {
  const record = evaluateMilestone('exam', { idolId: idol, stats: { Vi: 400 } });
  const prompt = buildMilestonePrompt('exam', record, { idolName: idol, slotLabel: '上午', background: 'bg-1' });
  assert.match(prompt, /期中考试/);
  assert.match(prompt, new RegExp(record.rankLabel));
  assert.match(prompt, /最拿手的是表现力/);
  assert.match(prompt, /background 固定为 bg-1/);
  for (const id of ['exam', 'debut']) {
    const script = buildMilestoneFallbackScene(id, record, { idolName: idol, background: '3d-adv-waitingroom-00-00' });
    assert.equal(normalizeChatReply(script, { preserveBackground: true }).ok, true, id);
  }
});

test('第 5、8 日是休息日：日历上标出来，主页倒计时也说今天休息', () => {
  assert.deepEqual([4, 5, 6, 7, 8, 9].map(isRestDay), [false, true, false, false, true, false]);
  const cells = calendarView({ idolId: idol, day: 5 }).weeks.flat().filter((cell) => cell.day >= 1);
  assert.deepEqual(cells.filter((cell) => cell.rest).map((cell) => cell.day), [5, 8]);
  assert.equal(calendarStatusLine({ day: 5 }), '今天休息 · 期中考试还有 1 天');
  assert.equal(restDayPromptLine({ day: 4, idolId: idol }), '');
});

test('休息日的 AI 上下文：强调休养和约会，按钟点走（时钟由前端按小时推进），不说时段', () => {
  const rest = { ...createSandboxState({ idolId: idol }), day: 5 };
  const context = buildSandboxAiContext(rest);
  assert.match(context, /【今天是休息日】/);
  assert.match(context, /和琴音一起休养、约会/);
  assert.match(context, /不要安排训练/);
  assert.match(context, /日程：第 5 日 休息日 上午 08:00/);
  assert.doesNotMatch(context, /【初星时间标记】/);
  assert.doesNotMatch(context, /现在是上午/);
  const normal = buildSandboxAiContext({ ...rest, day: 4 });
  assert.match(normal, /现在是上午/);
  assert.doesNotMatch(normal, /休息日/);
  assert.match(normal, /期中考试在第 6 日，还有 2 天/);
});

test('期中考试当天考完后：屏蔽昨晚考前消息，所有提示词明确已结束且提醒往日记忆时间换算', () => {
  const base = createSandboxState({ idolId: idol });
  const day6BeforeExam = {
    ...base,
    day: 6,
    slotDay: emptySlotDay(6, 0),
    dayMemories: [{ day: 5, text: '休息日一起散步，期待明天的期中考试。' }],
    incidents: {
      seed: 'seed-exam',
      day: 6,
      pacing: 'tense',
      condition: '',
      invite: null,
      phone: null,
      attached: [],
      history: [{
        day: 5,
        id: 'exam_nerves',
        channel: 'phone',
        category: 'snag',
        style: 'romance',
        severity: 'minor',
        actorId: '',
        locationId: '',
        slotIndex: -1,
        title: '考试前一晚',
        effectsText: '',
        outcome: 'delivered',
        text: '明天就是期中考试了……制作人，我好紧张。啊，不过我会加油的！晚安！',
      }],
      conditionLog: [],
    },
    sns: {
      posts: [{
        id: 'night-5',
        day: 5,
        time: '22:00',
        author: idol,
        kind: 'idol_night',
        channel: 'sns',
        text: '把明天要穿的鞋又擦了一遍！明天考试绝对没问题！',
        replies: [],
        seen: true,
        liked: false,
      }],
      nightLog: [],
      likedDays: {},
    },
  };
  // 考前：仍可看到昨晚的考前消息，且明确提示「明天」指今天第 6 日
  const beforeLine = incidentPromptLine(day6BeforeExam);
  assert.match(beforeLine, /明天就是期中考试了/);
  assert.match(beforeLine, /指今天第 6 日/);
  assert.match(calendarPromptLine(day6BeforeExam, { activeMilestoneId: 'exam' }), /正在进行今天（第 6 日）的期中考试/);

  // 考完后：记录考试结果
  const examResult = evaluateMilestone('exam', { ...day6BeforeExam, stats: { Vo: 180, Da: 180, Vi: 180 } });
  const day6AfterExam = {
    ...recordMilestone(day6BeforeExam, examResult).state,
    slotDay: emptySlotDay(6, 2),
  };

  // 1. incidentPromptLine 不再注入昨晚的「明天就是期中考试了」
  assert.doesNotMatch(incidentPromptLine(day6AfterExam), /明天就是期中考试了/);
  // 2. calendarPromptLine 明确告知今天已经考完，不要说成还没考或明天
  const calLine = calendarPromptLine(day6AfterExam);
  assert.match(calLine, /今天（第 6 日）的期中考试已经结束/);
  assert.match(calLine, /绝不要再把期中考试说成/);
  // 3. dayHighlights 不再只写「今天是期中考试」
  assert.match(dayHighlights(day6AfterExam, 6).join('；'), /第 6 日完成了期中考试/);
  // 4. greetingFallback 不会对已考完的日程说「今天就是期中考试」
  assert.doesNotMatch(greetingFallback(day6AfterExam).zh, /今天就是期中考试/);
  // 5. snsPromptLine 对昨晚动态加上「今天期中考试已经结束」护栏
  assert.match(snsPromptLine(day6AfterExam), /今天第 6 日的期中考试已经结束/);
  // 6. 夜间自由活动、故事指导、记忆总结、AI 上下文均包含明确日程与时间换算护栏
  assert.match(buildNightActivityPrompt(day6AfterExam), /今天（第 6 日）的期中考试已经结束/);
  assert.match(buildStoryGuidePrompt(day6AfterExam, '期待明天的期中考试'), /今天（第 6 日）的期中考试已经结束/);
  assert.match(buildDayMemoryPrompt(day6AfterExam), /不要只写含糊的「明天」/);
  const aiCtx = buildSandboxAiContext(day6AfterExam);
  assert.match(aiCtx, /今天（第 6 日）的期中考试已经结束/);
  assert.match(aiCtx, /注意时间换算/);
  assert.doesNotMatch(aiCtx, /明天就是期中考试了/);
});

test('第 10 天初次公演：3D Live 链接沿用当前服装，演出成功好感直接 +20 上升一个台阶，失败不加且不重复发放', () => {
  // 1. 登台服装沿用当前穿着（Default / Solo1 / outfit:<key>）
  const specDefault = debutLiveLaunchSpec('fktn', 'Default');
  assert.equal(specDefault.folder, 'fktn-001');
  assert.match(specDefault.url, /pub-2e2f5c45d3714278ab051f56652e15a6\.r2\.dev%2Fgakumas-live%2Ffktn-001/);
  assert.match(specDefault.url, /costume=Default/);
  assert.match(specDefault.url, /embed=1/);
  assert.match(specDefault.url, /autoplay=1/);

  const specExported = debutLiveLaunchSpec('fktn', 'outfit:fktn-cstm-0027');
  assert.equal(specExported.costume, 'fktn-cstm-0027');
  assert.match(specExported.url, /costume=fktn-cstm-0027/);
  assert.equal(debutLiveLaunchSpec('krnh', 'Default'), null);

  // 2. 演出成功（S / A / B）：好感直接 +20（上升一个台阶），重录不重复发放
  const strongState = { idolId: idol, day: 10, stats: { Vo: 240, Da: 240, Vi: 240, trust: 42 }, wallet: { coins: 100, fame: 5 } };
  const passEval = evaluateMilestone('debut', strongState, { questReady: true, resolvedIssues: 2, bondBonus: 80 });
  assert.equal(isDebutSuccess(passEval), true);
  assert.equal(passEval.rewards.trust, 20);
  assert.match(formatMilestoneRewards(passEval), /好感度 \+20/);

  const first = recordMilestone(strongState, passEval);
  assert.equal(first.fresh, true);
  assert.equal(first.trustBefore, 42);
  assert.equal(first.trustAfter, 62);
  assert.equal(first.trustGain, 20);
  assert.equal(first.state.stats.trust, 62);

  const duplicate = recordMilestone(first.state, passEval);
  assert.equal(duplicate.fresh, false);
  assert.equal(duplicate.state.stats.trust, 62);

  // 3. 好感接近 100 时封顶 100
  const nearMax = recordMilestone({ ...strongState, stats: { ...strongState.stats, trust: 88 } }, passEval);
  assert.equal(nearMax.state.stats.trust, 100);
  assert.equal(nearMax.trustGain, 12);

  // 4. 演出留下遗憾（C 档）：不加好感
  const weakState = { idolId: idol, day: 10, stats: { Vo: 10, Da: 10, Vi: 10, trust: 25 }, wallet: { coins: 0, fame: 0 } };
  const failEval = evaluateMilestone('debut', weakState);
  assert.equal(failEval.rank, 'C');
  assert.equal(isDebutSuccess(failEval), false);
  assert.equal(failEval.rewards.trust, 0);
  const failRecorded = recordMilestone(weakState, failEval);
  assert.equal(failRecorded.state.stats.trust, 25);

  // 5. 三段式登台提示词与兜底剧本均可正常播放（候场室加油 → 舞台后台准备入场 → 3D Live 后结果发表）
  assert.ok(DEBUT_CHEER_CHOICES.length >= 3);
  const p1 = buildDebutBackstagePrompt({ idolName: idol, slotLabel: '傍晚', background: '3d-adv-waitingroom-00-00', outfitLabel: '演出服「Yellow Big Bang！」' });
  assert.match(p1, /大堂候场室/);
  assert.match(p1, /Yellow Big Bang/);
  assert.equal(normalizeChatReply(buildDebutBackstageFallback({ idolName: idol, background: '3d-adv-waitingroom-00-00', outfitLabel: '私服' }), { preserveBackground: true }).ok, true);

  const p2 = buildDebutWaitingRoomPrompt({
    idolName: idol,
    cheerText: DEBUT_CHEER_CHOICES[0],
    waitingBackground: '3d-adv-waitingroom-00-00',
    backstageBackground: '3d-adv-offstage-00-00',
    songTitle: specExported.title,
  });
  assert.match(p2, /舞台后台/);
  assert.match(p2, /3D 舞台 Live/);
  assert.equal(normalizeChatReply(buildDebutWaitingRoomFallback({ idolName: idol, waitingBackground: '3d-adv-waitingroom-00-00', backstageBackground: '3d-adv-offstage-00-00' }), { preserveBackground: true }).ok, true);

  const p3 = buildDebutResultPrompt(passEval, {
    idolName: idol,
    background: '3d-adv-waitingroom-00-00',
    songTitle: specExported.title,
    succeeded: true,
    trustBefore: 42,
    trustAfter: 62,
    stageBefore: '核心问题暴露',
    stageAfter: '关系转折',
  });
  assert.match(p3, /大幅跃升一个台阶/);
  assert.match(p3, /核心问题暴露/);
  assert.match(p3, /关系转折/);
  assert.equal(normalizeChatReply(buildDebutResultFallback(passEval, { idolName: idol, background: '3d-adv-waitingroom-00-00' }), { preserveBackground: true }).ok, true);
});
