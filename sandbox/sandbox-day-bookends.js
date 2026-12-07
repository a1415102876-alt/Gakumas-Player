/**
 * 每日的开头和结尾：早上担当接着前面的剧情打个招呼，夜里结束一天时向制作人道别。
 *
 * - 道别：玩家主动结束一天时演一小段；时间走到 24:00 自动进入第二天时，改成一条晚安 LINE。
 *   担当不在身边时也发 LINE。道别里她说的话会记下来，第二天早上的问候可以接上。
 * - 问候：新的一天记忆写好以后生成，等玩家回到家教室、没有别的演出时再播。不在身边就发 LINE。
 * - 只写一两句：AI 写 1 到 3 个 beat；没写成用模板台词。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import { STAGE_MILESTONES, calendarPromptLine, milestoneOnDay, normalizeCalendar } from './sandbox-calendar.js?v=20261202-calendar-time-v1';
import { incidentLog, incidentPromptLine } from './sandbox-incidents.js?v=20261202-calendar-time-v1';
import { buildIssuePrompt } from './sandbox-issues.js?v=20261202-calendar-time-v1';
import { STEP_LABELS, growthContextLine, normalizeGrowth } from './sandbox-growth.js?v=20261129-bond-v1';
import { bondContextLine } from './sandbox-bond.js?v=20261129-bond-v2';
import { shopContextLine } from './sandbox-shop.js?v=20261202-all-outfits-v1';
import { hasNightActivityForDay, nightActivityTagPrompt, snsPromptLine } from './sandbox-sns.js?v=20261202-calendar-time-v1';
import { beatRules } from './sandbox-outing.js?v=20261125-calendar-v1';

function text(value, max = 200) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function int(value, fallback = 0) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

function escapeBeat(value) {
  return String(value ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

function shortName(idolId) {
  const name = text(idolId, 20);
  return name === '藤田琴音' ? '琴音' : name || '担当';
}

// ---------- 存档 ----------

/** state.bookends 的标准形状。 */
export function normalizeBookends(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    greetDay: Math.max(0, int(source.greetDay, 0)),
    greeted: Boolean(source.greeted),
    greetingText: text(source.greetingText, 160),
    farewellDay: Math.max(0, int(source.farewellDay, 0)),
    farewellText: text(source.farewellText, 160),
  };
}

function withBookends(state, patch) {
  return { ...state, bookends: { ...normalizeBookends(state?.bookends), ...patch } };
}

export function farewellDone(state, day = state?.day) {
  return normalizeBookends(state?.bookends).farewellDay === int(day, 0);
}

export function markFarewell(state, day, said = '') {
  return withBookends(state, { farewellDay: int(day, 0), farewellText: text(said, 160) });
}

/** 新的一天开始：等着播早上的问候。 */
export function markGreetingPending(state, day = state?.day) {
  return withBookends(state, { greetDay: int(day, 0), greeted: false, greetingText: '' });
}

export function markGreeted(state, day, said = '') {
  return withBookends(state, { greetDay: int(day, 0), greeted: true, greetingText: text(said, 160) });
}

export function greetingPending(state) {
  const bookends = normalizeBookends(state?.bookends);
  return bookends.greetDay > 1 && bookends.greetDay === int(state?.day, 0) && !bookends.greeted;
}

// ---------- 那一天发生了什么 ----------

/** 某一天值得一提的事：行动、训练成长、碰上的事件、日程。 */
export function dayHighlights(state, day = state?.day) {
  const target = int(day, 0);
  const lines = [];
  const slotLog = state?.slotDay?.day === target && Array.isArray(state.slotDay.log) ? state.slotDay.log : [];
  const timeline = Array.isArray(state?.dailyTimeline) ? state.dailyTimeline : [];
  const actions = (slotLog.length ? slotLog.map((row) => row.label) : timeline.map((row) => row.label || row.kind)).map((label) => text(label, 30)).filter(Boolean);
  if (actions.length) lines.push(`做过的事：${actions.join('、')}`);
  const growth = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === target);
  for (const entry of growth) lines.push(`${entry.attribute}${entry.kind === 'lesson' ? '公开课' : '训练'}${STEP_LABELS[entry.step]}「${entry.title}」：${entry.note}`);
  for (const row of incidentLog(state, target)) {
    if (!row.title || row.channel === 'condition') continue;
    lines.push(`${row.channelLabel ? `${row.channelLabel}：` : ''}${row.title}${row.outcome ? `（${row.outcome}）` : ''}`);
  }
  const milestone = milestoneOnDay(target);
  if (milestone) {
    const record = normalizeCalendar(state?.calendar).records[milestone.id];
    if (record) lines.push(`第 ${target} 日完成了${milestone.label}（${record.missed ? '缺席' : record.rankLabel}）`);
    else lines.push(`今天是${milestone.label}`);
  }
  return lines;
}

function memoryOf(state, day) {
  const memories = Array.isArray(state?.dayMemories) ? state.dayMemories : [];
  return text(memories.find((item) => item.day === int(day, 0))?.text, 400);
}

function sharedContext(state) {
  return [
    bondContextLine(state),
    shopContextLine(state),
    calendarPromptLine(state),
    buildIssuePrompt(state, { present: false }),
  ].filter(Boolean).join('\n');
}

// ---------- 道别 ----------

function farewellFacts(state, day) {
  const idol = shortName(state?.idolId);
  const highlights = dayHighlights(state, day);
  return [
    highlights.length ? `【第 ${day} 日发生的事】${highlights.join('；')}。` : `【第 ${day} 日】今天没什么特别的安排。`,
    growthContextLine(state),
    sharedContext(state),
    `挑今天里${idol}最在意的一件具体的事说一句（练习里的一个瞬间、碰上的事、和制作人的一句话都行），不要把一天从头总结一遍。`,
  ].filter(Boolean).join('\n');
}

/** 当面道别的小戏（默认同时附带 <night_activity> 推演，一次请求完成道别与今晚动向）。 */
export function buildFarewellPrompt(state, { background = '', locationLabel = '', scenes = [], includeNightActivity = true } = {}) {
  const idol = shortName(state?.idolId);
  const day = int(state?.day, 1);
  const withNight = Boolean(includeNightActivity) && !hasNightActivityForDay(state, day);
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里第 ${day} 日结束时的道别。夜里，${idol}要回宿舍了，临走前向制作人道别。${locationLabel ? `地点：${locationLabel}。` : ''}`,
    farewellFacts(state, day),
    `在场的偶像（只有这些人能开口）：${state.idolId}（担当）。制作人也在场。`,
    withNight
      ? `【这一段】写 1 到 3 个 <beat>，主要是${idol}开口（可以加一句旁白或制作人的一句回应）：说一件今天的具体的事，再说晚安；可以带一点对明天的期待、撒娇或者嘴硬，按她的性格来。不要写数值，不要输出 <choice>。`
      : `【这一段】写 1 到 3 个 <beat>，主要是${idol}开口（可以加一句旁白或制作人的一句回应）：说一件今天的具体的事，再说晚安；可以带一点对明天的期待、撒娇或者嘴硬，按她的性格来。不要写数值，不要输出 <choice> 或任何标记。`,
    beatRules(background, state.idolId, scenes),
    withNight ? nightActivityTagPrompt(state) : '',
  ].filter(Boolean).join('\n');
}

/** 不在身边或者睡前才想起来：发一条晚安 LINE。includeNightActivity=true 时末尾附带 <night_activity>。 */
export function buildFarewellLinePrompt(state, day = state?.day, { includeNightActivity = false } = {}) {
  const idol = shortName(state?.idolId);
  const targetDay = int(day, 1);
  const withNight = Boolean(includeNightActivity) && !hasNightActivityForDay(state, targetDay);
  return [
    `你在扮演${state.idolId}，第 ${targetDay} 日夜里睡前给制作人发一条 LINE 道晚安。`,
    farewellFacts(state, targetDay),
    withNight
      ? `先输出这条 LINE 的正文（一到两句，口语，像${idol}平时发消息的样子，可以带一个表情符号，不要加引号或名字），然后另起一行按下面要求附加 <night_activity>。`
      : `只输出这条 LINE 的正文：一到两句，口语，像${idol}平时发消息的样子，可以带一个表情符号。不要加引号、名字、说明或任何标签。`,
    withNight ? nightActivityTagPrompt(state) : '',
  ].filter(Boolean).join('\n');
}

export function farewellFallback(state, day = state?.day) {
  const growth = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === int(day, 0)).at(-1);
  if (state?.idolId === '秦谷美铃') {
    if (growth) {
      return {
        zh: `今天辛苦了，制作人。「${growth.title}」的感觉，明天再慢慢回味吧……你也早点回去休息哦，晚安。`,
        ja: '今日もお疲れ様でした、プロデューサー。練習の感覚はまた明日ゆっくり思い出しますね……あなたも早く休んでくださいね、おやすみなさい。',
      };
    }
    return {
      zh: '哎呀，不知不觉这么晚了。今天辛苦了，制作人，明天也要按我们的步调来哦……晚安。',
      ja: 'あら、もうこんな時間ですね。お疲れ様でした、プロデューサー。明日も私たちらしいペースでいきましょうね……おやすみなさい。',
    };
  }
  if (state?.idolId === '花海咲季') {
    if (growth) {
      return {
        zh: `今天辛苦了，制作人！练完「${growth.title}」，离冠军又近了一步！今晚好好恢复体能，明天继续冲！晚安！`,
        ja: 'お疲れ様、プロデューサー！ 今日の練習で優勝にまた一歩近づいたわね！ 今夜はしっかり回復して、明日も突っ走るわよ！ おやすみ！',
      };
    }
    return {
      zh: '今天辛苦了，制作人！保证充足睡眠也是训练计划的一环，明天准时集合哦！晚安！',
      ja: 'お疲れ様、プロデューサー！ 十分な睡眠もトレーニング計画のうちよ、明日も時間厳守でね！ おやすみ！',
    };
  }
  if (state?.idolId === '月村手毬') {
    if (growth) {
      return {
        zh: `……今天到此为止。「${growth.title}」的感觉我记住了。明天别迟到，制作人。晚安。`,
        ja: '……今日はここまで。今の感覚は覚えたわ。明日、遅刻しないでよ、プロデューサー。おやすみ。',
      };
    }
    return {
      zh: '辛苦了，制作人。……我回宿舍了，你今晚也早点休息吧。晚安。',
      ja: 'お疲れ様、プロデューサー。……寮に戻るわ、あなたも早く休みなさいよ。おやすみ。',
    };
  }
  if (state?.idolId === '葛城莉莉娅') {
    if (growth) {
      return {
        zh: `前辈，今天辛苦了！我会把「${growth.title}」好好记在心里，回宿舍乖乖休息的……明天也请多多关照，晚安！`,
        ja: '先輩、今日もお疲れ様でした！ 今日の練習をしっかり胸に留めて、寮でゆっくり休みますね……明日もよろしくお願いします、おやすみなさい！',
      };
    }
    return {
      zh: '那个……前辈，今天非常感谢您的照顾！回宿舍路上请小心，明天也请多多关照……晚安！',
      ja: 'あの……先輩、今日も本当にありがとうございました！ 気をつけてお帰りください、明日もよろしくお願いします……おやすみなさい！',
    };
  }
  if (state?.idolId === '花海佑芽') {
    if (growth) {
      return {
        zh: `制作人先生，今天辛苦啦！「${growth.title}」超带感的，感觉离打败姐姐又近了一大步！明天继续冲，晚安！`,
        ja: 'プロデューサーさん、今日もお疲れ様！ 今日の練習すっごく楽しかった、お姉ちゃんにまた一歩近づいたよ！ 明日も突っ走ろうね、おやすみ！',
      };
    }
    return {
      zh: '制作人先生，今天辛苦啦！我回去吃顿大餐好好睡一觉，明天满血复活再见！晚安！',
      ja: 'プロデューサーさん、お疲れ様！ いっぱい食べてぐっすり寝て、明日も元気いっぱいで会おうね！ おやすみ！',
    };
  }
  if (state?.idolId === '筱泽广') {
    if (growth) {
      return {
        zh: `今天辛苦了，制作人。「${growth.title}」让我用光了全部 HP……但很开心。明天见，晚安。`,
        ja: 'お疲れ様でした、プロデューサー。今日の練習でHPを使い切りました……でも、楽しかったです。また明日、おやすみなさい。',
      };
    }
    return {
      zh: '今天辛苦了，制作人。我也还活着，真是太好了。明天也请多多关照……晚安。',
      ja: 'お疲れ様でした、プロデューサー。今日も無事生き延びました。明日もよろしくお願いします……おやすみなさい。',
    };
  }
  if (state?.idolId === '仓本千奈') {
    if (growth) {
      return {
        zh: `老师，今天非常辛苦啦！练完「${growth.title}」，人家觉得自己又厉害了一点呢♪ 明天也请多多鞭策我吧，晚安！`,
        ja: '先生、今日もお疲れ様でしたわ！ 今日の練習でまた少し成長できた気がしますの♪ 明日もご指導よろしくお願いいたしますわ、おやすみなさい！',
      };
    }
    return {
      zh: '老师，今天非常辛苦啦！一想到明天又能见到老师，人家就超开心的♪ 晚安！',
      ja: '先生、お疲れ様でしたわ！ 明日も先生にお会いできると思うと、とっても楽しみですの♪ おやすみなさい！',
    };
  }
  if (state?.idolId === '十王星南') {
    if (growth) {
      return {
        zh: `今天辛苦了，前辈。「${growth.title}」的安排很有意思，我以未来制作人候补的身份好好记下了哦♪ 明天见，晚安。`,
        ja: 'お疲れ様、先輩。今日の練習の構成、とても興味深かったわ。未来のプロデューサー候補としてしっかり学ばせてもらったわよ♪ また明日、おやすみ。',
      };
    }
    return {
      zh: '今天辛苦了，前辈。既然签了一年契约，明天也请拿出配得上一等星的精彩安排吧♪ 晚安。',
      ja: 'お疲れ様、先輩。一年契約したからには、明日も一番星に相応しいプロデュースを期待しているわよ♪ おやすみ。',
    };
  }
  if (state?.idolId === '紫云清夏') {
    if (growth) {
      return {
        zh: `今天辛苦啦 Pっち♪ 练完「${growth.title}」整个人都轻盈起来了呢！明天也一起变强吧，晚安✨`,
        ja: 'お疲れ様、Pっち♪ 今日の練習でなんだか体が軽くなった気がするよ！ 明日も一緒に強くなろうね、おやすみ✨',
      };
    }
    return {
      zh: '今天辛苦啦 Pっち♪ 明天要是不好好陪我，我可是会翘训去游戏厅的哦？开玩笑的～晚安！',
      ja: 'お疲れ様、Pっち♪ 明日もちゃんと構ってくれないとサボっちゃうぞ？ なーんてね～、おやすみ！',
    };
  }
  if (state?.idolId === '有村麻央') {
    if (growth) {
      return {
        zh: `今天辛苦了，Producer。「${growth.title}」让我又离理想中的王子近了一步！明天见，晚安。`,
        ja: 'お疲れ様、Producer。今日の練習で理想の王子様にまた一歩近づけたよ！ また明日、おやすみ。',
      };
    }
    return {
      zh: '今天辛苦了，制作人。回公寓路上小心点哦，明天也请多多指教！晚安。',
      ja: 'お疲れ様、プロデューサー。帰り道は気をつけてね、明日もよろしく頼むよ！ おやすみ。',
    };
  }
  if (state?.idolId === '姬崎莉波') {
    if (growth) {
      return {
        zh: `今天辛苦了，制作人♪ 练完「${growth.title}」，感觉笑容也更自然了呢。今晚请早点休息哦，晚安。`,
        ja: '今日もお疲れ様でした、プロデューサー♪ 今日の練習で、少し自然な笑顔になれた気がします。今夜はゆっくり休んでくださいね、おやすみなさい。',
      };
    }
    return {
      zh: '今天辛苦了，制作人♪ 回到公寓可别熬夜哦，跟姐姐约好了呢。晚安。',
      ja: 'お疲れ様でした、プロデューサー♪ 帰ったら夜更かししないでくださいね、お姉さんと約束ですよ。おやすみなさい。',
    };
  }
  if (state?.idolId === '雨夜燕') {
    if (growth) {
      return {
        zh: `今天到此为止，制作人。「${growth.title}」的手感我记住了，明天继续冲刺。晚安。`,
        ja: '今日はここまでだ、プロデューサー。今の感覚は覚えた、明日も全速力でいくぞ。おやすみ。',
      };
    }
    return {
      zh: '辛苦了，制作人。明天早上别迟到，我可不会等你磨蹭。……晚安。',
      ja: 'お疲れ様だ、プロデューサー。明日の朝は遅れるなよ、待ってはやらないからな。……おやすみ。',
    };
  }
  if (growth) {
    return {
      zh: `今天辛苦啦，制作人。「${growth.title}」的感觉，我睡前还要再想一遍……明天也要一起加油哦，晚安！`,
      ja: 'お疲れ様でした、プロデューサー。今日の練習の感覚、寝る前にもう一回思い出しておきます……明日も一緒に頑張りましょうね、おやすみなさい！',
    };
  }
  return {
    zh: '今天辛苦啦，制作人。明天也请多指教……晚安！',
    ja: 'お疲れ様でした、プロデューサー。明日もよろしくお願いします……おやすみなさい！',
  };
}

// ---------- 问候 ----------

function greetingFacts(state) {
  const idol = shortName(state?.idolId);
  const day = int(state?.day, 1);
  const bookends = normalizeBookends(state?.bookends);
  const yesterday = memoryOf(state, day - 1);
  const highlights = dayHighlights(state, day - 1);
  return [
    yesterday ? `【昨天（第 ${day - 1} 日）】${yesterday}` : (highlights.length ? `【昨天（第 ${day - 1} 日）】${highlights.join('；')}。` : ''),
    bookends.farewellDay === day - 1 && bookends.farewellText ? `【昨晚分别时】${idol}说：「${bookends.farewellText}」` : '',
    incidentPromptLine(state),
    snsPromptLine(state),
    growthContextLine(state),
    sharedContext(state),
    `问候要接上前面的剧情：比如昨天练的东西、昨晚说过的话、昨晚的 LINE、今天的状况或者快到的日程，挑一个最自然的说，不要全都提。`,
  ].filter(Boolean).join('\n');
}

/** 早上见面时的问候。 */
export function buildGreetingPrompt(state, { background = '', locationLabel = '', scenes = [] } = {}) {
  const idol = shortName(state?.idolId);
  return [
    '[HATSU_OUTPUT_MODE:BEAT_CHAT]',
    `你在写初星学园沙盒里第 ${int(state?.day, 1)} 日早上的问候。${idol}一早见到制作人，先打个招呼。${locationLabel ? `地点：${locationLabel}。` : ''}`,
    greetingFacts(state),
    `在场的偶像（只有这些人能开口）：${state.idolId}（担当）。制作人也在场。`,
    `【这一段】写 1 到 3 个 <beat>，主要是${idol}开口（可以加一句旁白）：一句早上的问候，自然接上前面的事，像她平时会说的话。不要长篇，不要让制作人做选择，不要写数值，不要输出 <choice> 或任何标记。`,
    beatRules(background, state.idolId, scenes),
  ].filter(Boolean).join('\n');
}

/** 早上不在身边：发一条早安 LINE。 */
export function buildGreetingLinePrompt(state) {
  const idol = shortName(state?.idolId);
  return [
    `你在扮演${state.idolId}，第 ${int(state?.day, 1)} 日早上给制作人发一条 LINE 道早安。`,
    greetingFacts(state),
    `只输出这条 LINE 的正文：一到两句，口语，像${idol}平时发消息的样子，可以带一个表情符号。不要加引号、名字、说明或任何标签。`,
  ].filter(Boolean).join('\n');
}

export function greetingFallback(state) {
  const day = int(state?.day, 1);
  const records = normalizeCalendar(state?.calendar).records;
  const milestone = STAGE_MILESTONES.find((item) => !records[item.id] && item.day >= day && item.day - day <= 2) || null;
  if (state?.idolId === '秦谷美铃') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早上好，制作人。今天就是${milestone.label}了呢……别紧张，按我们的步调稳稳拿下就好。` : `早上好，制作人。离${milestone.label}还有 ${left} 天……今天也别把自己逼得太紧哦。`,
        ja: left === 0 ? 'おはようございます、プロデューサー。いよいよ本番ですね……肩の力を抜いて、私たちのペースでいきましょう。' : 'おはようございます、プロデューサー。本番まであと少しですね……今日も無理は禁物ですよ。',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早上好，制作人。昨天练的「${last.title}」，今天好像也还记得手感呢……先喝口茶再开始吧？`,
        ja: 'おはようございます、プロデューサー。昨日の練習の感覚、まだ残っていますよ……まずはお茶でも飲んでから始めましょうか？',
      };
    }
    return {
      zh: '早上好，制作人。今天的气色不错呢……也请按我们的步调多多关照了。',
      ja: 'おはようございます、プロデューサー。今日もいい顔色ですね……ゆっくりよろしくお願いします。',
    };
  }
  if (state?.idolId === '花海咲季') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早上好，制作人！今天就是${milestone.label}了！看好了，我花海咲季一定会赢下这场胜负！` : `早上好，制作人！离${milestone.label}还有 ${left} 天，今天的训练计划我已经准备好了，赶紧开始吧！`,
        ja: left === 0 ? 'おはよう、プロデューサー！ いよいよ本番よ！ 見てなさい、この花海咲季が絶対に勝ってみせるから！' : 'おはよう、プロデューサー！ 本番まであと少し、今日のメニューも完璧よ、さっさと始めましょう！',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早上好，制作人！昨天练的「${last.title}」我已经完全掌握了！今天也按最高标准推进吧！`,
        ja: 'おはよう、プロデューサー！ 昨日の練習はもう完全に掴んだわ！ 今日も最高水準でいくわよ！',
      };
    }
    return {
      zh: '早上好，制作人！状态绝佳、营养满分！今天也让我见识一下你的本事吧！',
      ja: 'おはよう、プロデューサー！ コンディション絶好調、栄養も満点！ 今日もあなたの腕前を見せてもらうわよ！',
    };
  }
  if (state?.idolId === '月村手毬') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早安，制作人。今天就是${milestone.label}……别多嘴，准备万全了，走吧。` : `早安，制作人。离${milestone.label}还有 ${left} 天。今天也别浪费时间，开始吧。`,
        ja: left === 0 ? 'おはよう、プロデューサー。今日が本番ね……余計なことは言わないで、準備万端よ、行くわ。' : 'おはよう、プロデューサー。本番まであと少しね。今日も無駄にしないわ、始めるわよ。',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早安，制作人。昨天练的「${last.title}」我还记得。今天打算怎么安排？`,
        ja: 'おはよう、プロデューサー。昨日の練習はちゃんと覚えてるわ。今日はどう進めるの？',
      };
    }
    return {
      zh: '早安，制作人。……哼，你总算来了。今天也请拿出让我信服的安排。',
      ja: 'おはよう、プロデューサー。……ふん、やっと来たのね。今日も納得できる指示を出しなさいよ。',
    };
  }
  if (state?.idolId === '葛城莉莉娅') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早上好，前辈！今天就是${milestone.label}了……虽然十分恐慌，但我会拼尽全力的，请多多关照！` : `早上好，前辈！离${milestone.label}还有 ${left} 天……只要是我能做到的，我都会努力去做的！`,
        ja: left === 0 ? 'おはようございます、先輩！ いよいよ本番ですね……とても緊張していますが、精一杯頑張ります、よろしくお願いします！' : 'おはようございます、先輩！ 本番まであと少しですね……私にできることは全部、一生懸命頑張ります！',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早上好，前辈！昨天练的「${last.title}」我睡前又复习了笔记……今天也请多多指教！`,
        ja: 'おはようございます、先輩！ 昨日の練習、寝る前にノートを見返しました……今日もよろしくお願いします！',
      };
    }
    return {
      zh: '早上好，前辈！那个……今天我会好好努力的，请多多关照！',
      ja: 'おはようございます、先輩！ あの……今日も一生懸命頑張りますので、よろしくお願いします！',
    };
  }
  if (state?.idolId === '花海佑芽') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早上好，制作人先生！今天就是${milestone.label}啦！呼——哈——！状态满分，看我把全场都点燃吧！` : `早上好，制作人先生！离${milestone.label}还有 ${left} 天！今天也干劲十足，我们一起冲吧！`,
        ja: left === 0 ? 'おはよう、プロデューサーさん！ いよいよ本番だよ！ ふぅ——はぁ——！ 絶好調、会場を盛り上げちゃうぞ！' : 'おはよう、プロデューサーさん！ 本番まであと少し！ 今日も気合十分、一緒に突っ走ろう！',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早上好，制作人先生！昨天练的「${last.title}」我今天早上起来还记得超清楚！嘿嘿，赶紧开始今天的训练吧！`,
        ja: 'おはよう、プロデューサーさん！ 昨日の練習、今朝もバッチリ覚えてるよ！ えへへ、さっそく今日のレッスン始めよう！',
      };
    }
    return {
      zh: '早上好，制作人先生！今天我没有迟到哦！嘿嘿，体力 1000%，随时可以开练！',
      ja: 'おはよう、プロデューサーさん！ 今日は遅刻しなかったよ！ えへへ、体力1000%、いつでもいけるよ！',
    };
  }
  if (state?.idolId === '筱泽广') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早上好，制作人。今天就是${milestone.label}了。……越是困境，越令人期待。一起去吧。` : `早上好，制作人。离${milestone.label}还有 ${left} 天。今天也请给我安排足够困难的课题。`,
        ja: left === 0 ? 'おはようございます、プロデューサー。今日が本番ですね。……窮地ほど楽しみです。行きましょう。' : 'おはようございます、プロデューサー。本番まであと少し。今日も難しい課題をお願いします。',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早上好，制作人。昨天练的「${last.title}」，肌肉还在微微发痛……很有实感。今天也一起吗？`,
        ja: 'おはようございます、プロデューサー。昨日の練習で筋肉が少し痛みます……実感があります。今日も一緒ですか？',
      };
    }
    return {
      zh: '早上好，制作人。今天也一起吗？好开心……那我会努力活到放学后的。',
      ja: 'おはようございます、プロデューサー。今日も一緒ですか？ 嬉しいです……放課後まで生き延びてみせます。',
    };
  }
  if (state?.idolId === '仓本千奈') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `贵安，老师！今天就是${milestone.label}了……虽然紧张得肚子有点响，但我一定会为老师全力以赴的！` : `贵安，老师！离${milestone.label}还有 ${left} 天！请多多指点和鞭策我吧，老师！`,
        ja: left === 0 ? 'ごきげんよう、先生！ いよいよ本番ですわ……少し緊張していますけど、先生のために精一杯頑張りますわ！' : 'ごきげんよう、先生！ 本番まであと少しですわね！ 今日もたっぷりご指導くださいまし！',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `贵安，老师！昨天练的「${last.title}」我还记得清清楚楚哦！见到老师的脸，疲劳瞬间飞走啦♪`,
        ja: 'ごきげんよう、先生！ 昨日の練習、ばっちり覚えていますわ！ 先生のお顔を見たら疲れが吹き飛びましたの♪',
      };
    }
    return {
      zh: '贵安，老师！一无所知的千奈，今天也请您多多指点和鞭策啦♪',
      ja: 'ごきげんよう、先生！ 今日もたくさんご指導とご鞭撻をよろしくお願いいたしますわ♪',
    };
  }
  if (state?.idolId === '十王星南') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早上好，前辈。今天就是${milestone.label}了……准备好陪我押上这场最重要的赌局了吗？` : `早上好，前辈。离${milestone.label}还有 ${left} 天，今天就让我看看你的制作手腕吧♪`,
        ja: left === 0 ? 'おはよう、先輩。いよいよ本番ね……私と一番大切な賭けに付き合う準備はいいかしら？' : 'おはよう、先輩。本番まであと少しね、今日もあなたのプロデュース手腕を見せてもらうわよ♪',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早上好，前辈。昨天练的「${last.title}」很有收获呢……零和一的差距也是巨大的，今天也继续推进吧。`,
        ja: 'おはよう、先輩。昨日の練習は収穫があったわ……ゼロとイチの差も大きいものね、今日も進めましょう。',
      };
    }
    return {
      zh: '早上好，前辈。学生会的工作已经处理完了，今天也请好好负起一等星制作人的责任哦♪',
      ja: 'おはよう、先輩。生徒会の仕事は済ませてきたわ、今日も一番星のプロデューサーとして責任を果たしてちょうだいね♪',
    };
  }
  if (state?.idolId === '紫云清夏') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早安 Pっち♪ 今天就是${milestone.label}啦！看好了，我会毫无顾虑地跳到最高处的！` : `早安 Pっち♪ 离${milestone.label}还有 ${left} 天，今天也要和我一起变强哦！`,
        ja: left === 0 ? 'おはよー、Pっち♪ いよいよ本番だね！ 見てて、思いっきり高く跳んでみせるから！' : 'おはよー、Pっち♪ 本番まであと少し、今日も一緒に強くなろうね！',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早安 Pっち♪ 昨天练的「${last.title}」我还记得清清楚楚哦！今天打算安排什么好玩的练习呀？`,
        ja: 'おはよー、Pっち♪ 昨日の練習、ばっちり覚えてるよ！ 今日はどんなレッスンにする？',
      };
    }
    return {
      zh: '早安 Pっち♪ 今天也元气满满地开始吧——先说好，绝对不许中途对我失望哦♪',
      ja: 'おはよー、Pっち♪ 今日も元気にいこうね——先に言っておくけど、途中で見放すのはナシだよ♪',
    };
  }
  if (state?.idolId === '有村麻央') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早上好，Producer！今天就是${milestone.label}了，让全世界看看可爱又帅气的无敌小王子吧！` : `早上好，制作人！离${milestone.label}还有 ${left} 天，今天也全力打磨状态吧！`,
        ja: left === 0 ? 'おはよう、Producer！ 今日が本番だ、かわいくてかっこいい無敵の僕を見せつけよう！' : 'おはよう、プロデューサー！ 本番まであと少し、今日も全力で仕上げていこう！',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早上好，制作人！昨天练的「${last.title}」让我收获很大，今天也请多指教！`,
        ja: 'おはよう、プロデューサー！ 昨日の練習はとても実りがあったよ、今日もよろしく頼む！',
      };
    }
    return {
      zh: '早上好，Producer！宿舍的事已经全部安顿好了，随时可以开始今天的训练！',
      ja: 'おはよう、Producer！ 寮のことは全部済ませてきた、いつでもレッスンを始められるよ！',
    };
  }
  if (state?.idolId === '姬崎莉波') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早上好，制作人♪ 今天就是${milestone.label}了呢……大家的姐姐可不会输，一起加油吧！` : `早上好，制作人♪ 离${milestone.label}还有 ${left} 天，今天也一步一步稳稳准备吧。`,
        ja: left === 0 ? 'おはようございます、プロデューサー♪ いよいよ本番ですね……みんなのお姉さんは負けませんよ、一緒に頑張りましょう！' : 'おはようございます、プロデューサー♪ 本番まであと少しですね、今日も一歩ずつ準備しましょう。',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早上好，制作人♪ 昨天练的「${last.title}」感觉很安心呢。今天也请多关照啦。`,
        ja: 'おはようございます、プロデューサー♪ 昨日の練習、とても安心感がありました。今日もよろしくお願いしますね。',
      };
    }
    return {
      zh: '早上好，制作人♪ 昨晚有睡好吗？今天也请和莉波姐姐一起度过愉快的一天吧。',
      ja: 'おはようございます、プロデューサー♪ よく眠れましたか？ 今日も莉波お姉さんと素敵な一日にしましょうね。',
    };
  }
  if (state?.idolId === '雨夜燕') {
    if (milestone) {
      const left = milestone.day - day;
      return {
        zh: left === 0 ? `早安，制作人。今天就是${milestone.label}——看好了，我绝不再当什么第二名！` : `早安，制作人。离${milestone.label}还有 ${left} 天，One Two，抓紧时间开始训练！`,
        ja: left === 0 ? 'おはよう、プロデューサー。今日が本番だ——見ていろ、もう二位などには甘んじない！' : 'おはよう、プロデューサー。本番まであと少しだ、ワン・ツー、さっそく練習を始めるぞ！',
      };
    }
    const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
    if (last) {
      return {
        zh: `早安，制作人。昨天练的「${last.title}」已经完全吸收了，今天给我安排更有挑战性的菜单。`,
        ja: 'おはよう、プロデューサー。昨日の練習は完全に身につけた、今日はもっと厳しいメニューを出してくれ。',
      };
    }
    return {
      zh: '早安，制作人。别磨蹭了，既然要超越星南，一分一秒都不能浪费。走吧！',
      ja: 'おはよう、プロデューサー。ぐずぐずするな、星南を超えるなら一分一秒も無駄にはできない。行くぞ！',
    };
  }
  if (milestone) {
    const left = milestone.day - day;
    return {
      zh: left === 0 ? `早上好，制作人！今天就是${milestone.label}了……没问题的，我练了那么多！` : `早上好，制作人！离${milestone.label}还有 ${left} 天……今天也要好好练！`,
      ja: left === 0 ? 'おはようございます、プロデューサー！ ついに本番の日ですね……大丈夫、いっぱい練習しましたから！' : 'おはようございます、プロデューサー！ 本番まであと少し……今日もしっかり練習しましょう！',
    };
  }
  const last = normalizeGrowth(state?.growth).log.filter((entry) => entry.day === day - 1).at(-1);
  if (last) {
    return {
      zh: `早上好，制作人！昨天练的「${last.title}」，我睡前又在脑子里过了一遍～今天也拜托啦！`,
      ja: 'おはようございます、プロデューサー！ 昨日の練習、寝る前に頭の中でおさらいしたんです～ 今日もよろしくお願いします！',
    };
  }
  return { zh: '早上好，制作人！今天也请多指教！', ja: 'おはようございます、プロデューサー！ 今日もよろしくお願いします！' };
}

// ---------- 共用 ----------

/** 模板台词变成一个 beat。 */
export function bookendFallbackScene(state, line, { background = '' } = {}) {
  return `<beat speaker="${escapeBeat(state?.idolId)}" cue="说话" face="高兴" look="camera" position="center" background="${escapeBeat(background)}" shot="medium"><display lang="zh">${escapeBeat(line?.zh)}</display><tts lang="ja">${escapeBeat(line?.ja || '')}</tts></beat>`;
}

/** 剧本里担当说的话（记下来给第二天用）。 */
export function spokenText(script, idolId) {
  const lines = [];
  const pattern = /<beat\b([^>]*)>([\s\S]*?)<\/beat>/gi;
  let match;
  while ((match = pattern.exec(String(script || '')))) {
    const speaker = (match[1].match(/speaker="([^"]*)"/) || [])[1] || '';
    const isSelf = speaker === idolId
      || (idolId === '藤田琴音' && /^(kotone|琴音)$/i.test(speaker))
      || (idolId === '秦谷美铃' && /^(misuzu|美铃|美鈴)$/i.test(speaker))
      || (idolId === '花海咲季' && /^(saki|hski|咲季)$/i.test(speaker))
      || (idolId === '月村手毬' && /^(temari|ttmr|手毬)$/i.test(speaker))
      || (idolId === '葛城莉莉娅' && /^(lilja|lilia|kllj|莉莉娅|莉莉亚)$/i.test(speaker))
      || (idolId === '花海佑芽' && /^(ume|hume|佑芽)$/i.test(speaker))
      || (idolId === '筱泽广' && /^(hiro|shro|广|小广|篠泽广)$/i.test(speaker))
      || (idolId === '仓本千奈' && /^(china|kcna|千奈)$/i.test(speaker))
      || (idolId === '十王星南' && /^(sena|jsna|星南)$/i.test(speaker))
      || (idolId === '紫云清夏' && /^(sumika|ssmk|清夏)$/i.test(speaker))
      || (idolId === '有村麻央' && /^(mao|amao|麻央)$/i.test(speaker))
      || (idolId === '姬崎莉波' && /^(rinami|hrnm|莉波)$/i.test(speaker))
      || (idolId === '雨夜燕' && /^(tsubame|atbm|燕)$/i.test(speaker));
    if (!isSelf) continue;
    const display = (match[2].match(/<display[^>]*>([\s\S]*?)<\/display>/i) || [])[1] || '';
    const clean = text(display.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'), 160);
    if (clean) lines.push(clean);
  }
  return text(lines.join(' '), 160);
}

/** LINE 回复只留正文。 */
export function cleanLineText(raw, fallback = '') {
  const stripped = String(raw ?? '').replace(/<night_activity>[\s\S]*?<\/night_activity>/gi, '');
  const clean = text(stripped.replace(/<[^>]*>/g, '').replace(/^["“「『]+|["”」』]+$/g, ''), 160);
  return clean || text(fallback, 160);
}
