import test from 'node:test';
import assert from 'node:assert/strict';

import { createSandboxState, normalizeSandboxState } from '../sandbox/sandbox-core.js';
import { settleSandboxDay } from '../sandbox/sandbox-day.js';
import { buildSandboxAiContext } from '../sandbox/sandbox-affinity.js';
import { buildFarewellLinePrompt, buildFarewellPrompt, buildGreetingPrompt, cleanLineText } from '../sandbox/sandbox-day-bookends.js';
import { buildMilestonePrompt } from '../sandbox/sandbox-calendar.js';
import { buildCommissionResultPrompt } from '../sandbox/sandbox-commissions.js';
import {
  appendCommissionBuzz,
  applyNightActivityToMorning,
  buildNightActivityPrompt,
  extractCommissionBuzz,
  extractNightActivityTag,
  formatNightEffect,
  hasNightActivityForDay,
  markSnsSeen,
  morningNightObservation,
  normalizeSns,
  parseNightActivityReply,
  planNightlyIdolPost,
  recordNightActivity,
  snsFeedKeys,
  snsPhonePosts,
  snsPromptLine,
  toggleSnsLike,
} from '../sandbox/sandbox-sns.js';

test('黄金第一天夜间动态：琴音保底半价便当线索动态，同一天只生成一次，存档往返保留', () => {
  const base = createSandboxState({ idolId: '藤田琴音' });
  const first = planNightlyIdolPost(base, { seed: 'seed-1' });
  assert.equal(first.channel, 'sns');
  assert.ok(first.post);
  assert.match(first.post.text, /半价便当/);
  assert.ok(first.post.clueNote.length > 0);
  assert.equal(first.post.replies.length, 1);

  const duplicate = planNightlyIdolPost(first.state, { seed: 'seed-1' });
  assert.equal(duplicate.post, null);

  const roundTrip = normalizeSandboxState(JSON.parse(JSON.stringify(first.state)));
  assert.equal(normalizeSns(roundTrip.sns).posts.length, 1);
  assert.equal(snsPhonePosts(roundTrip).length, 1);
  assert.equal(snsFeedKeys(roundTrip)[0], `sns:${first.post.id}`);
});

test('高羁绊（Lv.3+）夜间动态转为 LINE 私信抢先分享，并进入次日上下文', () => {
  let state = createSandboxState({ idolId: '藤田琴音' });
  state = {
    ...state,
    day: 3,
    flags: { ...state.flags, bondSeen: [1, 2, 3] },
  };
  const planned = planNightlyIdolPost(state, { seed: 'seed-high' });
  assert.equal(planned.channel, 'line');
  assert.ok(planned.post);
  assert.equal(snsPhonePosts(planned.state).length, 0, '私信不重复放进初星圈');

  const nextDay = { ...planned.state, day: 4 };
  const promptLine = snsPromptLine(nextDay);
  assert.match(promptLine, /昨晚的私信分享/);
  assert.match(buildSandboxAiContext(nextDay), /昨晚的私信分享/);
  assert.match(buildGreetingPrompt(nextDay, { background: 'bg' }), /昨晚的私信分享/);
});

test('初星圈已读与点赞：未看不注入提示词，已看/点赞后回流次日上下文，每天首次点赞担当好感 +1', () => {
  const base = createSandboxState({ idolId: '藤田琴音' });
  const { state: posted, post } = planNightlyIdolPost(base, { seed: 'seed-like' });

  assert.equal(snsPromptLine({ ...posted, day: 2 }), '', '玩家没看过初星圈时不泄露给次日对话');

  const seenState = markSnsSeen(posted, [`sns:${post.id}`]);
  assert.match(snsPromptLine({ ...seenState, day: 2 }), /制作人看到了/);

  const liked1 = toggleSnsLike(seenState, post.id);
  assert.equal(liked1.liked, true);
  assert.equal(liked1.trustDelta, 1);
  assert.equal(liked1.state.stats.trust, 1);
  assert.match(snsPromptLine({ ...liked1.state, day: 2 }), /制作人点了赞/);

  const unliked = toggleSnsLike(liked1.state, post.id);
  assert.equal(unliked.liked, false);
  assert.equal(unliked.trustDelta, 0);

  const liked2 = toggleSnsLike(unliked.state, post.id);
  assert.equal(liked2.liked, true);
  assert.equal(liked2.trustDelta, 0, '同一天重复点赞不刷好感');
  assert.equal(liked2.state.stats.trust, 1);
});

test('委托观众短评：<sns_buzz> 提取、清洗、兜底与初星圈/提示词回流', () => {
  const prompt = buildCommissionResultPrompt({
    idolName: '藤田琴音',
    day: 2,
    clockLabel: '下午 15:00',
    slot: { title: '商业街暖场', locationName: '商店街', desc: '暖场演出' },
    tier: 'perfect',
    choiceText: '带她一起活跃气氛',
  });
  assert.match(prompt, /<sns_buzz>/);

  const raw = '<beat speaker="kotone"><display lang="zh">太好了！</display><tts lang="ja">よかった！</tts></beat>\n<sns_buzz>路过商店街被琴音笑颜秒杀了✨</sns_buzz>';
  const extracted = extractCommissionBuzz(raw);
  assert.equal(extracted.buzz, '路过商店街被琴音笑颜秒杀了✨');
  assert.doesNotMatch(extracted.script, /sns_buzz/);

  const base = { ...createSandboxState({ idolId: '藤田琴音' }), day: 2 };
  const buzzed = appendCommissionBuzz(base, {
    slot: { slotIndex: 0, poolId: 'street', title: '商业街暖场', locationName: '商店街' },
    tier: 'perfect',
    text: extracted.buzz,
  });
  assert.equal(snsPhonePosts(buzzed.state)[0].kind, 'commission_buzz');
  assert.match(snsPromptLine(buzzed.state), /初星圈观众评价/);
  assert.match(snsPromptLine(buzzed.state), /被琴音笑颜秒杀了/);

  const fallback = appendCommissionBuzz(base, {
    slot: { slotIndex: 1, poolId: 'radio', title: '地方电台', locationName: '商业区' },
    tier: 'pass',
    text: '',
  });
  assert.match(fallback.post.text, /藤田琴音/);
});

test('压力情绪提示词、夜间 -5 恢复与期中/终演导演指令', () => {
  const base = createSandboxState({ idolId: '藤田琴音' });
  const lowCtx = buildSandboxAiContext({ ...base, stats: { ...base.stats, stress: 15 } });
  assert.doesNotMatch(lowCtx, /当前压力偏高|当前略感疲惫/);

  const midCtx = buildSandboxAiContext({ ...base, stats: { ...base.stats, stress: 35 } });
  assert.match(midCtx, /当前略感疲惫/);

  const highCtx = buildSandboxAiContext({ ...base, stats: { ...base.stats, stress: 65 } });
  assert.match(highCtx, /当前压力偏高/);

  const soloHighCtx = buildSandboxAiContext({ ...base, stats: { ...base.stats, stress: 65 } }, { soloAction: true });
  assert.doesNotMatch(soloHighCtx, /当前压力偏高/);

  const settled = settleSandboxDay({ ...base, stats: { ...base.stats, stress: 20 } });
  assert.equal(settled.recovery.stress, -5);
  assert.equal(settled.state.stats.stress, 15);

  const examFailPrompt = buildMilestonePrompt('exam', { rank: 'C', rankLabel: '未达标', best: 'Vi', weak: 'Vo' }, {
    idolName: '藤田琴音',
    background: 'bg',
    memory: '第1日：初遇；第3日：一起练舞',
  });
  assert.match(examFailPrompt, /受挫转折/);
  assert.match(examFailPrompt, /第1日：初遇/);

  const debutPrompt = buildMilestonePrompt('debut', { rank: 'A', rankLabel: '顺利完成', best: 'Vi', weak: 'Vo' }, {
    idolName: '藤田琴音',
    background: 'bg',
    memory: '第1日：初遇；第6日：期中考试',
    goal: '穿着制作人买的演出服',
  });
  assert.match(debutPrompt, /今天穿的衣服/);
  assert.match(debutPrompt, /穿着制作人买的演出服/);
});

test('AI 夜间自由活动：秘密行动不发初星圈、计入隐藏记忆并影响次日状态，晨间观察不剧透秘密', () => {
  const base = {
    ...createSandboxState({ idolId: '藤田琴音' }),
    day: 2,
    stats: { ...createSandboxState({ idolId: '藤田琴音' }).stats, stamina: 70, stress: 20, Vo: 10 },
  };
  const prompt = buildNightActivityPrompt(base, { core: '家里不宽裕、嘴硬逞强的元气偶像' });
  assert.match(prompt, /夜间自由活动推演/);
  assert.match(prompt, /"secret"/);
  assert.match(prompt, /家里不宽裕/);

  const rawReply = '```json\n' + JSON.stringify({
    activity: '趁夜色偷偷去便利店上了三小时夜班，顺便在路灯下默念了一遍明天的歌词',
    visibility: 'secret',
    post: { time: '01:00', text: '不应该被发出的正文' },
    nextDayHint: '眼下带着淡黑眼圈，打了个哈欠又赶紧遮住',
    nextDayEffect: { stamina: -50, stress: 99, Vo: 20, Da: 10, Vi: 0 },
  }) + '\n```';

  const plan = parseNightActivityReply(rawReply, base);
  assert.ok(plan);
  assert.equal(plan.visibility, 'secret');
  assert.equal(plan.post, null, '秘密行动绝不生成公开动态');
  assert.equal(plan.nextDayEffect.stamina, -12, '体力变化受 [-12, 12] 限制');
  assert.equal(plan.nextDayEffect.stress, 8, '压力变化受 [-8, 8] 限制');
  assert.ok(plan.nextDayEffect.Vo + plan.nextDayEffect.Da + plan.nextDayEffect.Vi <= 10, '属性总成长封顶 10');

  const recorded = recordNightActivity(base, plan, { source: 'ai' });
  assert.equal(recorded.post, null);
  assert.equal(recorded.channel, '');
  assert.equal(snsPhonePosts(recorded.state).length, 0);
  assert.equal(hasNightActivityForDay(recorded.state, 2), true);

  // 存档往返后跨日结算次日状态影响（只生效一次）
  const nextMorning = normalizeSandboxState({ ...JSON.parse(JSON.stringify(recorded.state)), day: 3 });
  const applied = applyNightActivityToMorning(nextMorning, 2);
  assert.equal(applied.state.stats.stamina, 58);
  assert.equal(applied.state.stats.stress, 28);
  assert.ok(applied.state.stats.Vo > 10);
  assert.match(formatNightEffect(plan.nextDayEffect), /体力 -12/);

  const appliedAgain = applyNightActivityToMorning(applied.state, 2);
  assert.equal(appliedAgain.entry, null, '次日状态影响不会重复结算');
  assert.equal(appliedAgain.state.stats.stamina, 58);

  // 晨间简报只显示制作人能看到的外在气色，不泄露秘密本身
  const obs = morningNightObservation(applied.state);
  assert.ok(obs);
  assert.match(obs.hint, /淡黑眼圈/);
  assert.doesNotMatch(obs.hint, /便利店|夜班/);

  // 次日 AI 上下文与早安问候带有隐藏记忆
  const ctx = buildSandboxAiContext(applied.state);
  assert.match(ctx, /私下做的事（制作人并不知道/);
  assert.match(ctx, /便利店上了三小时夜班/);
  assert.match(buildGreetingPrompt(applied.state, { background: 'bg' }), /便利店上了三小时夜班/);
});

test('AI 夜间自由活动：单纯分享生活可发初星圈，低羁绊选 line 自动降级为 sns，点赞保留 nightLog', () => {
  const base = createSandboxState({ idolId: '藤田琴音' });
  const rawSns = JSON.stringify({
    activity: '洗完澡泡了杯热牛奶，把今天练顺的动作记进笔记后发了条日常动态',
    visibility: 'line', // Lv.1 时自动降级为 sns
    post: {
      time: '21:45',
      text: '热牛奶加小笔记，今天也是满分收尾♪',
      replyAuthor: '藤田琴音', // 自己不能回复自己，会被过滤
      replyText: '自言自语',
      clueNote: '',
    },
    nextDayHint: '睡得很沉，今早气色格外轻快',
    nextDayEffect: { stamina: 8, stress: -5, Vo: 0, Da: 0, Vi: 0 },
  });
  const plan = parseNightActivityReply(rawSns, base);
  assert.equal(plan.visibility, 'sns');
  assert.equal(plan.post.replies.length, 0, '过滤掉角色自己回复自己');

  const recorded = recordNightActivity(base, plan, { source: 'ai' });
  assert.equal(recorded.channel, 'sns');
  assert.equal(snsPhonePosts(recorded.state).length, 1);
  assert.equal(snsPhonePosts(recorded.state)[0].note, '担当动态');

  const liked = toggleSnsLike(recorded.state, recorded.post.id);
  assert.equal(normalizeSns(liked.state.sns).nightLog.length, 1, '点赞后 nightLog 保留不丢');
  assert.match(snsPromptLine({ ...liked.state, day: 2 }), /热牛奶加小笔记/);
  assert.match(snsPromptLine({ ...liked.state, day: 2 }), /制作人点了赞/);
});

test('道别与夜间动向合并同轮生成：提示词附带 <night_activity>，剥离标签不污染 Beat 和 LINE', () => {
  const base = createSandboxState({ idolId: '藤田琴音' });
  const farewellPrompt = buildFarewellPrompt(base, { background: 'bg', locationLabel: '家·教室' });
  assert.match(farewellPrompt, /<night_activity>/);

  const linePrompt = buildFarewellLinePrompt(base, 1, { includeNightActivity: true });
  assert.match(linePrompt, /<night_activity>/);

  const combinedBeat = `<beat speaker="藤田琴音" cue="说话" face="高兴" look="camera" position="center" background="bg" shot="medium"><display lang="zh">今天好困呀，回去我就早早睡啦！晚安制作人～</display><tts lang="ja">今日はもう早く寝ますね！おやすみなさい！</tts></beat>\n<night_activity>{"activity":"嘴上说要早睡，实际回宿舍换了衣服去便利店上了两小时夜班","visibility":"secret","post":{"time":"","text":""},"nextDayHint":"今早打了个哈欠，眼底有点发青","nextDayEffect":{"stamina":-8,"stress":4,"Vo":0,"Da":0,"Vi":0}}</night_activity>`;
  const extracted = extractNightActivityTag(combinedBeat, base);
  assert.ok(extracted.plan);
  assert.equal(extracted.plan.visibility, 'secret');
  assert.equal(extracted.plan.nextDayEffect.stamina, -8);
  assert.doesNotMatch(extracted.script, /night_activity/);
  assert.match(extracted.script, /早早睡啦/);

  const combinedLine = '今天辛苦啦制作人，晚安～\n<night_activity>{"activity":"早早泡澡休息","visibility":"quiet","post":{"time":"","text":""},"nextDayHint":"神清气爽","nextDayEffect":{"stamina":6,"stress":-4,"Vo":0,"Da":0,"Vi":0}}</night_activity>';
  assert.equal(cleanLineText(combinedLine), '今天辛苦啦制作人，晚安～');
});
