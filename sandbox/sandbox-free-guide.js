/**
 * 自由沙盒 · 3D 新生报到开场剧情与交互式引导。
 *
 * 主角作为初星学园制作人科新生入学，由亚纱里老师（3D 模型 + 日语配音）在制作人教室
 * 介绍自由沙盒玩法，引导填写「制作人个人档案」与「设置（API / 语音）」，再引导打开
 * 「学园地图」去邂逅第一位心仪的偶像。
 * 全部完成发一次小奖励。进度存在 state.guide（见 sandbox-free-core.js 的 normalizeGuide）。
 */

export const GUIDE_REWARD_COINS = 300;

const COMMON_STEPS = Object.freeze({
  profile: {
    key: 'profile',
    title: '填写制作人个人档案',
    hint: '点菜单里的「个人档案」填好你的制作人名称与个人设定，学园里的偶像们就会记住怎么称呼你。',
    action: 'profile',
  },
  api: {
    key: 'api',
    title: '配置设置里的 AI 接口',
    hint: '点菜单里的「设置」填好 AI 接口地址、模型与语音配置，这样偶像们才能真正开口回应你。',
    action: 'settings',
  },
  move: {
    key: 'move',
    title: '打开学园地图，邂逅心仪偶像',
    hint: '点左上角地点进入「地图」选一个你想去的地点，地图上会实时标出各位偶像此刻在哪里。',
    action: 'map',
  },
  talk: {
    key: 'talk',
    title: '和偶遇的偶像打个招呼',
    hint: '到了有偶像的地方，点「交谈」输入消息，或在「互动」里邀请她同行。',
    action: '',
  },
  sleep: {
    key: 'sleep',
    title: '回公寓休息，迎来第 2 天',
    hint: '天黑或体力见底时，点菜单里的「休息」回制作人公寓，次日体力回满。',
    action: '',
  },
});

const ENCOUNTER_BOND_STEP = Object.freeze({
  key: 'bond',
  title: '邀请心仪的偶像当担当',
  hint: '在场偶像名字旁点「劝诱」，完成劝诱剧情后她就会成为你的正式担当。',
  action: '',
});

const PICKED_BOND_STEP = Object.freeze({
  key: 'bond',
  title: '带担当去特训一次',
  hint: '去声乐、舞蹈或表现练习室，点「此处行动」里的特训按钮。初次公演需要 Vo / Da / Vi 都达标。',
  action: 'map',
});

export function createGuideState({ fresh = true } = {}) {
  return { introSeen: !fresh, done: [], dismissed: !fresh, rewarded: false };
}

/** Steps for this run, in order, each with `done`. */
export function guideSteps(state, { stHost = false } = {}) {
  const picked = state?.settings?.startMode === 'picked';
  const done = new Set(state?.guide?.done || []);
  const steps = [
    COMMON_STEPS.profile,
    ...(stHost ? [] : [COMMON_STEPS.api]),
    COMMON_STEPS.move,
    COMMON_STEPS.talk,
    picked ? PICKED_BOND_STEP : ENCOUNTER_BOND_STEP,
    COMMON_STEPS.sleep,
  ];
  return steps.map((step) => ({ ...step, done: done.has(step.key) }));
}

export function guideActive(state, options = {}) {
  const guide = state?.guide;
  if (!guide || guide.dismissed) return false;
  return guideSteps(state, options).some((step) => !step.done);
}

export function nextGuideStep(state, options = {}) {
  return guideSteps(state, options).find((step) => !step.done) || null;
}

/**
 * Tick off `key`. Returns { state, changed, completed, rewardCoins }: `completed` is true on the
 * call that finishes the last step, which also pays GUIDE_REWARD_COINS once.
 */
export function markGuide(state, key, options = {}) {
  const guide = state?.guide;
  if (!guide || guide.dismissed) return { state, changed: false, completed: false, rewardCoins: 0 };
  const steps = guideSteps(state, options);
  if (!steps.some((step) => step.key === key) || guide.done.includes(key)) {
    return { state, changed: false, completed: false, rewardCoins: 0 };
  }
  const done = [...guide.done, key];
  const completed = steps.every((step) => step.key === key || step.done);
  const rewardCoins = completed && !guide.rewarded ? GUIDE_REWARD_COINS : 0;
  return {
    state: {
      ...state,
      coins: (Number(state.coins) || 0) + rewardCoins,
      guide: { ...guide, done, rewarded: guide.rewarded || completed },
    },
    changed: true,
    completed,
    rewardCoins,
  };
}

export function dismissGuide(state) {
  if (!state?.guide) return state;
  return { ...state, guide: { ...state.guide, dismissed: true } };
}

export function markIntroSeen(state) {
  if (!state?.guide) return state;
  return { ...state, guide: { ...state.guide, introSeen: true } };
}

/**
 * Where idols are right now, for the opening and the first guide step: up to `limit` idols at
 * distinct places other than `excludeLocationId`. `locations` is { idolId: { locationId } } and
 * `labelFor(locationId)` gives a place name.
 */
export function idolWhereabouts(state, locations, labelFor, { excludeLocationId = '', limit = 3 } = {}) {
  const out = [];
  const usedPlaces = new Set();
  for (const [idolId, info] of Object.entries(locations || {})) {
    const entry = state?.roster?.[idolId];
    const locationId = info?.locationId;
    if (!entry || !locationId || locationId === excludeLocationId || usedPlaces.has(locationId)) continue;
    const place = labelFor(locationId);
    if (!place) continue;
    usedPlaces.add(locationId);
    out.push({ idolId, name: entry.name, short: entry.short || entry.name, locationId, place });
    if (out.length >= limit) break;
  }
  return out;
}

function escapeXml(text) {
  return String(text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function asariBeat(zh, ja, background, { cue = 'talk', face = 'happy', shot = 'medium', motion = '' } = {}) {
  const motionAttr = motion ? ` camera-motion="${escapeXml(motion)}"` : '';
  return `<beat speaker="亚纱里老师" cue="${escapeXml(cue)}" face="${escapeXml(face)}" look="camera" position="center" background="${escapeXml(background)}" shot="${escapeXml(shot)}"${motionAttr} wait="none"><display lang="zh">${escapeXml(zh)}</display><tts lang="ja">${escapeXml(ja)}</tts></beat>`;
}

/**
 * 3D scripted opening starring Asari-sensei (亚纱里老师) welcoming the player as a
 * newly enrolled Producer-department freshman.
 */
export function openingScript(state, { background = '家·教室（午）', lead = null, whereabouts = [], stHost = false } = {}) {
  const bg = background || '家·教室（午）';
  const seen = whereabouts.length
    ? `现在这个时间，${whereabouts.map((w) => `${w.short}正在${w.place}`).join('，')}哦。`
    : '大家此刻都已经分散在学园各处活动了哦。';

  const setupLineZh = stHost
    ? '在出门逛校园之前，记得先点菜单里的「个人档案」填好你的制作人名字和个人设定，让学园里的大家记住你哦。酒馆的预设和世界书已经连好啦，不需要额外配置。'
    : '在正式出门之前，先做两件入学准备吧——点菜单里的「个人档案」填好你的制作人名字和个人设定，再点菜单里的「设置」确认一下 AI 接口与语音配置，这样偶像们才能真正记住你、开口回应你哦。';
  const setupLineJa = stHost
    ? 'お出かけの前に、メニューのプロフィールからプロデューサーさんのお名前と設定を書いておいてくださいね。みんなに覚えてもらうための大事な準備ですよ。'
    : 'お出かけの前に、メニューのプロフィールでお名前と設定を記入して、メニューの設定からAPIや音声も確認しておいてくださいね。これでみんなとお話しできるようになりますよ。';

  const beats = [
    asariBeat(
      '欢迎来到初星学园制作人科！我是担任你们指导的根绪亚纱里。从今天起，这间教室就是你的制作人据点啦。',
      '初星学園プロデューサー科へようこそ！担当指導の根緒亜紗里です。今日からここが、あなたのプロデューサー教室になりますよ。',
      bg,
      { cue: 'mot_all_chr_cmmn_ojigi-d-001_in_b.vmd', face: 'happy', shot: 'medium', motion: 'crane_reveal' },
    ),
    asariBeat(
      '在学园的自由日常里，每位偶像都有自己的作息与去处，时间会随你的行动自然流动。你可以自由走遍校园与商店街，偶遇大家、邀请同行，也可以签下心仪的担当一起特训、迈向初次公演。',
      '学園ではアイドルのみんながそれぞれの予定で過ごしていて、時間も行動に合わせて流れていきます。校内や商店街を自由に歩いて、お話ししたり、担当にスカウトしてレッスンを重ねていってくださいね。',
      bg,
      { cue: 'talk', face: 'happy', shot: 'medium' },
    ),
    asariBeat(
      setupLineZh,
      setupLineJa,
      bg,
      { cue: 'talk', face: 'neutral', shot: 'medium' },
    ),
  ];

  if (lead) {
    beats.push(
      asariBeat(
        `对了，你的担当偶像${lead.name}已经在等你了呢。准备好了就点左上角地点进入「地图」，一起开始初星学园的第一天吧！${seen}`,
        `そうだ、担当アイドルの${lead.name}さんももう待っていますよ。準備ができたら左上の場所からマップを開いて、初星学園での一日を始めてくださいね！`,
        bg,
        { cue: 'mot_all_chr_cmmn_ojigi-d-001_in_b.vmd', face: 'happy', shot: 'close', motion: 'push_in_slow' },
      ),
      `<beat speaker="${escapeXml(lead.name)}" cue="greet" face="happy" look="camera" position="center" background="${escapeXml(bg)}" shot="medium" wait="none"><display lang="zh">……</display></beat>`,
    );
  } else {
    beats.push(
      asariBeat(
        `新生报到就先到这里！${seen}快点开左上角地点进入「地图」，去校园里寻找你想邂逅的第一位偶像吧！`,
        '新入生オリエンテーションはここまで！さっそく左上の場所からマップを開いて、学園で最初に出会いたいアイドルを探しに行きましょう！',
        bg,
        { cue: 'mot_all_chr_cmmn_ojigi-d-001_in_b.vmd', face: 'happy', shot: 'close', motion: 'push_in_slow' },
      ),
    );
  }

  return beats.join('\n');
}

/** 递交公演申请：亚纱里老师在制作人科教室收下申请，问一句为什么。固定剧情，不用 AI。 */
export function debutApplicationScript({ idolName, theme, background, venueFee = 500 }) {
  const bg = background || '家·教室（午）';
  const line = (speaker, zh) => `<beat speaker="${speaker}" cue="talk" look="camera" position="center" background="${escapeXml(bg)}" shot="medium" wait="none"><display lang="zh">${escapeXml(zh)}</display></beat>`;
  return [
    line('旁白', `（你把${idolName}的初次公演申请书放到了亚纱里老师的桌上。）`),
    asariBeat(`${idolName}同学的公演申请……终于等到这一天了呢。`, '担当アイドルの公演申請書……。とうとうこの日が来ましたね。', bg, { cue: 'talk', face: 'happy', shot: 'medium' }),
    asariBeat('盖章之前，我想先问一句。制作人同学，你为什么觉得，现在的她可以站上舞台了？', '判を押す前に、ひとつだけ聞かせてください。どうして今の彼女なら、舞台に立てると思ったんですか？', bg, { cue: 'talk', face: 'neutral', shot: 'close', motion: 'push_in_slow' }),
    line('制作人', theme.answer),
    asariBeat(theme.replyZh, theme.replyJa, bg, { cue: 'talk', face: 'happy', shot: 'medium' }),
    asariBeat(
      `好，批准！接下来请去大堂订档期，场地费是 ${venueFee} 初星币。最早可以订两天后的场次，中间记得带她去台上走一遍哦。`,
      'はい、承認です！次は講堂で日程を押さえてきてくださいね。早ければ二日後の枠から取れますよ。本番までに、一度は一緒に舞台を歩いてみてください。',
      bg,
      { cue: 'mot_all_chr_cmmn_ojigi-d-001_in_b.vmd', face: 'happy', shot: 'medium' },
    ),
  ].join('\n');
}
