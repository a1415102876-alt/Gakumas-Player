/**
 * 每日随机事件的数据。可以自己增删、改写，逻辑在 sandbox-incidents.js。
 *
 * 四个渠道：
 * - 今日状况（DAY_CONDITIONS）：每天早上定一个，整天生效。
 * - 附着（channel: 'attach'）：训练、委托或外出时碰上的小波折，不另开一场戏。
 * - 邀约（channel: 'invite'）：某个时段开始时出现，玩家可以接受（占用这个时段）或婉拒。
 * - 夜间消息（channel: 'phone'）：夜里担当发来的 LINE。
 *
 * 字段说明：
 * - category：rival 竞争 / environment 环境 / chance 机会 / visitor 来访 / snag 波折 / warm 温情 / date 约会。
 * - style：heroic 王道（成长、竞争、考验）/ romance 恋爱（距离、心意、陪伴）。
 * - severity：minor 轻微 / moderate 中等 / major 重大（一个阶段最多一次）。
 * - actions（附着）：training / commission / explore。attributes 限定训练属性。
 * - slots：允许出现的时段 0 上午 / 1 午休 / 2 放学后 / 3 傍晚。
 * - days：[最早, 最晚]。rest：true 只在休息日，缺省只在平日。
 * - needs.other：需要另一位偶像（从在场的人或同学里挑）。needs.present：担当必须在场。
 * - issue：{ id, stages }，课题处在这些阶段时才会出现；处在 revealed / improving 时更容易被选中。
 * - effects：前端结算的效果。stats 直接加减；attr 加到这次训练的属性（或 attrPick 抽一个）；
 *   bond 加到同场的另一位偶像；issueNote 记一次课题进展（最多到差一步）。
 * - variants：具体情景。premise 交给 AI；fallback 是 AI 没写成时播的台词，
 *   who 为 idol（担当）/ other（另一位偶像）/ producer / narrator，{idol} {other} 会替换成名字。
 */

export const INCIDENT_CATEGORIES = Object.freeze({
  rival: '竞争', environment: '环境', chance: '机会', visitor: '来访', snag: '波折', warm: '温情', date: '约会',
});

/** 雨天去不了的户外地点。 */
export const OUTDOOR_LOCATIONS = Object.freeze([
  'school_ground', 'courtyard', 'inner_garden', 'idol_rooftop', 'dorm_terrace', 'dorm_rooftop', 'school_pool',
  'outing_park', 'outing_themepark', 'outing_sea', 'outing_river', 'outing_festival',
]);

/** 现场变量：随机挑 0 到 2 个，让同一个事件每次都有点不一样。 */
export const INCIDENT_MODIFIERS = Object.freeze({
  public_eye: '旁边有人在看，反应更难掩饰',
  short_time: '时间不多，必须马上决定',
  small_slip: '一个小失误让场面有点尴尬',
  helping_hand: '有人意外地搭了把手',
  honest_word: '一句坦率的话碰到了真实想法',
  weather_note: '窗外的天气让气氛变了一点',
  food: '有吃的东西出现在场面里',
  callback: '让人想起之前发生过的一件小事',
});

export const DAY_CONDITIONS = Object.freeze([
  {
    id: 'ordinary', title: '平常的一天', icon: '日', quiet: true, weight: 40,
    text: '', prompt: '',
  },
  {
    id: 'rain', title: '下雨', icon: '雨', weight: 14,
    text: '外面下着雨：户外地点去不了，室内的 Vo、Vi 训练效果提高。',
    prompt: '今天一整天都在下雨。户外没法活动，人都挤在室内；雨声、湿掉的鞋和伞可以自然出现在场景里。',
    closed: OUTDOOR_LOCATIONS, training: { Vo: 1.15, Vi: 1.15 },
  },
  {
    id: 'clear', title: '晴空万里', icon: '晴', weight: 12,
    text: '天气很好：Da 训练效果提高，户外外出更容易拉近距离。',
    prompt: '今天天气格外好，阳光很亮，人也比平时有精神。',
    training: { Da: 1.15 }, outingTrust: 1,
  },
  {
    id: 'overslept', title: '{idol}睡过头了', icon: '困', weight: 6, days: [2, 10],
    text: '{idol}今天早上睡过头：体力 -8，训练多消耗 2 点体力。',
    prompt: '{idol}今天早上睡过头了，急急忙忙赶来，头发有点乱，一开始还有些没睡醒。',
    dayEffects: { stats: { stamina: -8 } }, staminaCost: 2,
    issue: { id: 'overwork', stages: ['hidden', 'revealed', 'improving'], boost: 4 },
  },
  {
    id: 'full_energy', title: '状态绝佳', icon: '旺', weight: 9,
    text: '{idol}今天状态特别好：体力 +10，所有训练效果小幅提高。',
    prompt: '{idol}今天状态特别好，心情明朗，干劲十足。',
    dayEffects: { stats: { stamina: 10 } }, training: { Vo: 1.1, Da: 1.1, Vi: 1.1 },
  },
  {
    id: 'open_campus', title: '学园开放日', icon: '访', weight: 7, days: [2, 9],
    text: '学园开放日：校内到处是参观的人，委托报酬提高 50%。',
    prompt: '今天是学园开放日，校园里有很多来参观的初中生和家长，走到哪都有人好奇地张望偶像科的学生。',
    commission: 1.5,
  },
  {
    id: 'teacher_round', title: '老师在巡查', icon: '查', weight: 7, days: [2, 9],
    text: '老师们在巡查课程：训练效果提高 20%，但每次训练压力多 +2。',
    prompt: '今天老师们在各个练习室巡查，走廊里偶尔有老师探头看一眼，气氛比平时紧一点。',
    training: { Vo: 1.2, Da: 1.2, Vi: 1.2 }, stressCost: 2,
  },
  {
    id: 'bargain_day', title: '商店街特卖日', icon: '卖', weight: 6, idols: ['藤田琴音'],
    text: '商店街在搞特卖：委托报酬提高 30%，{idol}整天都有点心不在焉。',
    prompt: '今天商店街有特卖，{idol}一大早就在算要买什么，提到打折时眼睛会发光。',
    commission: 1.3,
    issue: { id: 'money', stages: ['hidden', 'revealed', 'improving'], boost: 10 },
  },
  {
    id: 'exam_aftermath', title: '考完松了口气', icon: '缓', days: [7, 7], weight: 30,
    text: '期中考试过去了：压力 -6。',
    prompt: '期中考试刚过去，校园里的空气松了下来，大家都在聊考试时的事。',
    dayEffects: { stats: { stress: -6 } },
  },
  {
    id: 'debut_eve', title: '公演前夜的空气', icon: '紧', days: [9, 9], weight: 30,
    text: '离初次公演只剩一天：压力 +3，训练效果提高 10%。',
    prompt: '明天就是初次公演。讲堂在布置舞台，海报贴了出来，{idol}时不时会看向讲堂的方向。',
    dayEffects: { stats: { stress: 3 } }, training: { Vo: 1.1, Da: 1.1, Vi: 1.1 },
  },
  {
    id: 'rest_sunny', title: '晴朗的休息日', icon: '晴', rest: true, weight: 16,
    text: '休息日天气很好，适合出门。',
    prompt: '休息日，天气晴朗，街上人不少，很适合两个人出去走走。',
    dayEffects: { stats: { stress: -3 } },
  },
  {
    id: 'rest_rain', title: '雨天的休息日', icon: '雨', rest: true, weight: 10,
    text: '休息日下起了雨：户外地点去不了，室内的地方可以慢慢待。',
    prompt: '休息日下着雨。适合躲进咖啡店、商场或者电影院，共撑一把伞、等雨停这样的小事都可以发生。',
    closed: OUTDOOR_LOCATIONS,
  },
  {
    id: 'rest_festival', title: '商店街的小祭典', icon: '祭', rest: true, weight: 8,
    text: '商店街今天有小祭典，有摊位和抽奖。',
    prompt: '商店街今天有小祭典，有小吃摊、捞金鱼和抽奖，到处挂着灯笼。',
  },
]);

export const INCIDENTS = Object.freeze([
  // ---------- 附着：训练 ----------
  {
    id: 'rival_next_room', channel: 'attach', actions: ['training'], category: 'rival', style: 'heroic', severity: 'moderate',
    needs: { other: true }, cooldown: 3, weight: 10, modifiers: ['public_eye', 'honest_word', 'small_slip'],
    effects: { attr: 8, stats: { stress: 2 } },
    variants: [{
      title: '隔壁的练习声', premise: '{other}就在隔壁练同一项，动作利落得让人在意。{idol}忍不住拿自己和她比。',
      fallback: [
        { who: 'narrator', zh: '隔壁练习室传来{other}的声音，节奏稳得像节拍器。' },
        { who: 'idol', zh: '……她果然很厉害呢。不行，我也要再来一遍！', ja: '……やっぱりすごいなあ。よし、もう一回！' },
        { who: 'producer', zh: '别急，先把刚才那一段做稳。' },
      ],
    }],
  },
  {
    id: 'small_breakthrough', channel: 'attach', actions: ['training'], category: 'chance', style: 'heroic', severity: 'minor',
    cooldown: 2, weight: 12, modifiers: ['callback', 'honest_word'],
    effects: { attr: 10, stats: { trust: 1 } },
    variants: [{
      title: '一次漂亮的完成', premise: '练到一半，{idol}忽然做出了一次比之前都好的完成，自己都没反应过来。',
      fallback: [
        { who: 'narrator', zh: '最后一个八拍落下，镜子里的动作第一次完全对上了。' },
        { who: 'idol', zh: '咦？刚才那个……是不是做到了？', ja: 'えっ、今の……できてた？' },
        { who: 'producer', zh: '做到了。记住刚才的感觉。' },
      ],
    }],
  },
  {
    id: 'equipment_trouble', channel: 'attach', actions: ['training'], category: 'snag', style: 'heroic', severity: 'minor',
    cooldown: 3, weight: 8, modifiers: ['short_time', 'helping_hand', 'small_slip'],
    effects: { attr: 4, stats: { trust: 1, stress: 1 } },
    variants: [
      {
        title: '音响罢工', premise: '练到一半音响突然没了声音，只能临时想办法继续练。',
        fallback: [
          { who: 'narrator', zh: '音乐戛然而止。音响的指示灯闪了两下，灭了。' },
          { who: 'idol', zh: '诶诶？！这、这下怎么办……', ja: 'ええっ？！ど、どうしよう……' },
          { who: 'producer', zh: '我来打拍子。就当是练耳朵。' },
        ],
      },
      {
        title: '练习室被占了', premise: '预约好的练习室被别的班临时借走，只能挤在角落或换个地方练。',
        fallback: [
          { who: 'narrator', zh: '练习室门口贴着一张纸：临时借用中。' },
          { who: 'idol', zh: '啊——明明预约好了的！', ja: 'あーっ、予約してたのに！' },
          { who: 'producer', zh: '走廊尽头那块空地也能练，换个地方。' },
        ],
      },
    ],
  },
  {
    id: 'teacher_tip', channel: 'attach', actions: ['training'], category: 'visitor', style: 'heroic', severity: 'minor',
    cooldown: 3, weight: 8, modifiers: ['public_eye', 'honest_word'],
    effects: { attr: 12 },
    variants: [{
      title: '老师路过的一句话', premise: '一位老师路过练习室，停下来看了一会儿，只留下一句很准的建议就走了。',
      fallback: [
        { who: 'narrator', zh: '门口站着一位老师，看了一会儿，开口说了一句。' },
        { who: 'narrator', zh: '“重心再往前一点。”说完就走了。' },
        { who: 'idol', zh: '重心往前……啊，原来是这样！', ja: '重心を前に……あ、そういうことか！' },
      ],
    }],
  },
  {
    id: 'cant_stop_practice', channel: 'attach', actions: ['training'], category: 'snag', style: 'romance', severity: 'moderate',
    issue: { id: 'overwork', stages: ['hidden', 'revealed', 'improving'], boost: 20 }, cooldown: 3, weight: 9,
    modifiers: ['honest_word', 'callback'], idols: ['藤田琴音'],
    effects: { attr: 6, stats: { stamina: -8 } },
    variants: [{
      title: '停不下来', premise: '{idol}练完了还不肯停，脸色发白也说“再一次就好”，像是怕一停下来就会落后。',
      fallback: [
        { who: 'idol', zh: '再一次！再一次就好……哈、哈……', ja: 'もう一回！もう一回だけ……はぁ、はぁ……' },
        { who: 'narrator', zh: '她扶着膝盖喘气，额头上全是汗。' },
        { who: 'producer', zh: '今天到这里。这不是商量。' },
      ],
    }],
  },
  {
    id: 'voice_catch', channel: 'attach', actions: ['training'], attributes: ['Vo'], category: 'snag', style: 'romance', severity: 'moderate',
    issue: { id: 'singing', stages: ['revealed', 'improving'], boost: 20 }, cooldown: 3, weight: 9, idols: ['藤田琴音'],
    modifiers: ['public_eye', 'honest_word'],
    effects: { attr: 4, stats: { stress: 2 } },
    variants: [{
      title: '卡住的高音', premise: '唱到高音那一段，{idol}的声音突然卡住了。她笑着说“嗓子有点干”，但手在发抖。',
      fallback: [
        { who: 'narrator', zh: '高音那一句，声音断在了半空。' },
        { who: 'idol', zh: '啊哈哈，嗓子有点干～我去喝口水！', ja: 'あはは、喉がちょっと乾いてて～水飲んでくる！' },
        { who: 'producer', zh: '（她的手在抖。）' },
      ],
    }],
  },
  {
    id: 'humming', channel: 'attach', actions: ['training', 'explore'], category: 'warm', style: 'romance', severity: 'minor',
    issue: { id: 'singing', stages: ['resolved', 'settled'] }, needs: { present: true }, cooldown: 4, weight: 10, idols: ['藤田琴音'],
    modifiers: ['weather_note', 'callback'],
    effects: { stats: { trust: 2, stress: -2 } },
    variants: [{
      title: '不经意的哼歌', premise: '休息的时候，{idol}自己哼起了歌，发现制作人在听也没有停下来。',
      fallback: [
        { who: 'narrator', zh: '休息的间隙，传来轻轻的哼歌声。' },
        { who: 'idol', zh: '……嗯？啊，被听到了。没关系，就让你听吧♪', ja: '……ん？あ、聞かれちゃった。いいよ、聞いてて♪' },
      ],
    }],
  },

  // ---------- 附着：委托 ----------
  {
    id: 'client_praise', channel: 'attach', actions: ['commission'], category: 'chance', style: 'heroic', severity: 'minor',
    cooldown: 2, weight: 10, modifiers: ['public_eye', 'honest_word'],
    effects: { fame: 2, stats: { trust: 1 } },
    variants: [{
      title: '委托人的夸奖', premise: '委托人当面夸了{idol}，说下次还想找她帮忙。',
      fallback: [
        { who: 'narrator', zh: '委托人临走前回过头：“下次还找你！”' },
        { who: 'idol', zh: '诶嘿嘿……被夸了。', ja: 'えへへ……褒められちゃった。' },
      ],
    }],
  },
  {
    id: 'extra_tip', channel: 'attach', actions: ['commission'], category: 'warm', style: 'romance', severity: 'minor',
    issue: { id: 'money', stages: ['revealed', 'improving'], boost: 15 }, cooldown: 3, weight: 8, idols: ['藤田琴音'],
    modifiers: ['food', 'honest_word'],
    effects: { coins: 30 },
    variants: [{
      title: '多出来的一份', premise: '委托人多塞了一份点心钱，{idol}两眼放光，下一秒又犹豫要不要收。',
      fallback: [
        { who: 'narrator', zh: '委托人把一个小信封塞进{idol}手里：“一点心意。”' },
        { who: 'idol', zh: '这、这怎么好意思……！……那我就收下了！', ja: 'そ、そんな悪いです……！……じゃあ、いただきます！' },
      ],
    }],
  },
  {
    id: 'mixup', channel: 'attach', actions: ['commission'], category: 'snag', style: 'heroic', severity: 'moderate',
    cooldown: 3, weight: 7, modifiers: ['short_time', 'helping_hand', 'small_slip'],
    effects: { stats: { trust: 2, stress: 1 } },
    variants: [{
      title: '弄错的安排', premise: '到了现场才发现安排搞错了，要的东西和说好的不一样，只能当场补救。',
      fallback: [
        { who: 'narrator', zh: '“诶？不是说好下午吗？”现场的人一脸茫然。' },
        { who: 'idol', zh: '没、没关系！我们现在就能做！对吧制作人？', ja: 'だ、大丈夫です！今すぐできます！ですよね、プロデューサー？' },
        { who: 'producer', zh: '嗯，分头来。' },
      ],
    }],
  },
  {
    id: 'recognized', channel: 'attach', actions: ['commission', 'explore'], category: 'visitor', style: 'romance', severity: 'minor',
    days: [4, 10], cooldown: 3, weight: 7, needs: { present: true }, modifiers: ['public_eye', 'food'],
    effects: { fame: 3 },
    variants: [{
      title: '被认出来了', premise: '有个路过的小学生认出{idol}是初星学园的偶像，红着脸问能不能握手。',
      fallback: [
        { who: 'narrator', zh: '一个小女孩拉了拉妈妈的袖子：“是初星的偶像姐姐！”' },
        { who: 'idol', zh: '……诶，在说我吗？要、要握手吗？', ja: '……え、私のこと？あ、握手する？' },
      ],
    }],
  },

  // ---------- 附着：外出 ----------
  {
    id: 'lost_item', channel: 'attach', actions: ['explore'], category: 'warm', style: 'heroic', severity: 'minor',
    cooldown: 3, weight: 8, modifiers: ['helping_hand', 'short_time'],
    effects: { coins: 10, stats: { trust: 1 } },
    variants: [{
      title: '捡到的失物', premise: '路边掉着一个钥匙扣，挂着手写的名字，看起来对主人很重要。',
      fallback: [
        { who: 'narrator', zh: '地上躺着一个旧旧的钥匙扣，背面写着名字。' },
        { who: 'producer', zh: '主人应该在找。送去失物招领吧。' },
      ],
    }],
  },
  {
    id: 'snack_invite', channel: 'attach', actions: ['explore'], category: 'visitor', style: 'romance', severity: 'minor',
    needs: { other: true }, cooldown: 3, weight: 8, modifiers: ['food', 'honest_word'],
    effects: { bond: 2, stats: { stress: -2 } },
    variants: [{
      title: '一起吃点东西', premise: '{other}拿着刚买的点心走过来，硬拉着大家一起分。',
      fallback: [
        { who: 'other', zh: '买多了，一起吃吧。……不吃的话我就全吃掉了哦。', ja: '買いすぎちゃった。一緒に食べよ。……食べないなら全部もらうよ？' },
        { who: 'narrator', zh: '纸袋里还冒着热气。' },
      ],
    }],
  },
  {
    id: 'quiet_moment', channel: 'attach', actions: ['explore'], category: 'warm', style: 'romance', severity: 'minor',
    needs: { present: true }, cooldown: 3, weight: 9, modifiers: ['weather_note', 'honest_word', 'callback'],
    effects: { stats: { trust: 2 } },
    variants: [{
      title: '安静下来的一会儿', premise: '周围忽然没了人，难得安静下来。{idol}看着别处，说了一句平时不会说的话。',
      fallback: [
        { who: 'narrator', zh: '周围忽然安静下来，只剩风声。' },
        { who: 'idol', zh: '……制作人，谢谢你一直陪着我。啊，没什么！就是突然想说！', ja: '……プロデューサー、いつもありがとう。あ、なんでもない！急に言いたくなっただけ！' },
      ],
    }],
  },
  {
    id: 'overheard', channel: 'attach', actions: ['explore'], category: 'rival', style: 'heroic', severity: 'moderate',
    needs: { present: true }, days: [3, 9], cooldown: 4, weight: 6, modifiers: ['public_eye', 'honest_word'],
    effects: { stats: { stress: 2 }, attr: 5, attrPick: 'seed' },
    variants: [{
      title: '听到的议论', premise: '路过时听到几个学生在议论{idol}，说她“也就那样吧”。{idol}装作没听见。',
      fallback: [
        { who: 'narrator', zh: '“{idol}？也就那样吧。”几个学生的声音从拐角传来。' },
        { who: 'idol', zh: '……走吧，制作人。我们还有好多事要做呢。', ja: '……行こ、プロデューサー。やること、いっぱいあるし。' },
      ],
    }],
  },
  {
    id: 'photo_spot', channel: 'attach', actions: ['explore'], category: 'warm', style: 'romance', severity: 'minor',
    needs: { present: true }, cooldown: 4, weight: 7, modifiers: ['weather_note', 'small_slip'],
    effects: { stats: { trust: 1 }, attr: 4, attrPick: 'Vi' },
    variants: [{
      title: '适合拍照的地方', premise: '光线刚好，{idol}拉着制作人说“帮我拍一张”，还要研究哪个角度最可爱。',
      fallback: [
        { who: 'idol', zh: '制作人，帮我拍一张！要从这边，这个角度最可爱！', ja: 'プロデューサー、写真撮って！こっちから、この角度が一番かわいいの！' },
        { who: 'narrator', zh: '快门声响了。' },
      ],
    }],
  },

  // ---------- 邀约：某个时段开始时出现 ----------
  {
    id: 'extra_job', channel: 'invite', category: 'chance', style: 'heroic', severity: 'moderate',
    slots: [0, 2, 3], cooldown: 3, weight: 10, locationId: 'outing_shopping_street', modifiers: ['short_time', 'public_eye'],
    issue: { id: 'money', stages: ['hidden', 'revealed', 'improving'], boost: 10 },
    effects: { coins: 420, fame: 10, stats: { trust: 4, stamina: -6 } }, declineEffects: {},
    accept: '接下这份工作', decline: '这次婉拒',
    variants: [{
      title: '临时工作邀约', premise: '商店街的活动临时缺一个上台暖场的人，主办方问{idol}能不能马上过去。',
      fallback: [
        { who: 'narrator', zh: '商店街的临时舞台前已经聚了不少人。' },
        { who: 'idol', zh: '大家好～我是初星学园的{idol}！今天请多关照！', ja: 'みなさーん、初星学園の{idol}です！よろしくお願いします！' },
        { who: 'producer', zh: '临时上台也没慌，做得不错。' },
      ],
    }],
  },
  {
    id: 'senior_lesson', channel: 'invite', category: 'visitor', style: 'heroic', severity: 'moderate',
    slots: [2, 3], cooldown: 4, weight: 9, needs: { other: true }, otherPool: ['十王星南', '姬崎莉波', '有村麻央', '雨夜燕'],
    locationId: 'training_room', modifiers: ['honest_word', 'public_eye'],
    effects: { attr: 90, attrPick: 'lowest', stats: { trust: 2, stress: -2, stamina: -8 } }, declineEffects: {},
    accept: '请前辈指导', decline: '谢绝好意',
    variants: [{
      title: '前辈的指导', premise: '三年级的{other}说正好有空，可以指导{idol}一节课，专挑她最弱的地方。',
      fallback: [
        { who: 'other', zh: '你最弱的地方，我大概看出来了。来吧，一个小时。', ja: 'あなたの弱いところ、だいたい分かったわ。さあ、一時間よ。' },
        { who: 'idol', zh: '请、请多指教！', ja: 'よ、よろしくお願いします！' },
      ],
    }],
  },
  {
    id: 'rival_challenge', channel: 'invite', category: 'rival', style: 'heroic', severity: 'major',
    slots: [2, 3], days: [3, 9], cooldown: 6, once: true, weight: 8, needs: { other: true }, otherPool: ['花海咲季', '月村手毬'],
    locationId: 'dance_room', modifiers: ['public_eye', 'honest_word'],
    effects: { stats: { Vo: 35, Da: 35, Vi: 35, trust: 3, stress: 4 }, fame: 8 }, declineEffects: { stats: { stress: 1 } },
    accept: '接受挑战', decline: '现在还不是时候',
    variants: [{
      title: '同期的挑战书', premise: '{other}找上门来，说要和{idol}比一场。周围已经有人在看热闹。',
      fallback: [
        { who: 'other', zh: '{idol}，和我比一场。输了也别哭哦。', ja: '{idol}、私と勝負しなさい。負けても泣かないでよね。' },
        { who: 'idol', zh: '……好啊。我才不会输！', ja: '……いいよ。負けないから！' },
        { who: 'narrator', zh: '音乐响起，两个人同时迈出了第一步。' },
      ],
    }],
  },
  {
    id: 'secret_practice', channel: 'invite', category: 'snag', style: 'romance', severity: 'moderate',
    slots: [3], cooldown: 4, weight: 9, issue: { id: 'overwork', stages: ['revealed', 'improving'], boost: 25 }, idols: ['藤田琴音'],
    locationId: 'dance_room', modifiers: ['honest_word', 'callback'],
    effects: { stats: { trust: 6, stamina: 18, stress: -12 }, issueNote: { id: 'overwork', text: '撞见她偷偷加练，陪她坐下来，把她劝回去休息' } },
    declineEffects: { stats: { stamina: -6 } },
    accept: '去看看她', decline: '先不管',
    variants: [{
      title: '一个人的加练', premise: '有人说傍晚看见{idol}一个人在舞蹈室，灯一直亮着。',
      fallback: [
        { who: 'narrator', zh: '舞蹈室的灯亮着。{idol}一个人对着镜子，一遍又一遍。' },
        { who: 'idol', zh: '……啊。被、被发现了。', ja: '……あ。み、見つかっちゃった。' },
        { who: 'producer', zh: '坐下。喝口水，然后回去睡觉。' },
      ],
    }],
  },
  {
    id: 'street_photo', channel: 'invite', category: 'chance', style: 'heroic', severity: 'moderate',
    slots: [0, 2], days: [4, 9], cooldown: 4, weight: 7, locationId: 'outing_street', modifiers: ['public_eye', 'weather_note'],
    effects: { fame: 14, coins: 150, stats: { Vi: 55, trust: 3, stamina: -5 } }, declineEffects: {},
    accept: '去拍', decline: '这次不去',
    variants: [{
      title: '杂志街拍', premise: '一本校园杂志在街上找学生拍街拍，编辑看中了{idol}。',
      fallback: [
        { who: 'narrator', zh: '“看这边——很好，再笑一下！”' },
        { who: 'idol', zh: '这样？还是这样？……哪个更可爱？', ja: 'こう？それともこう？……どっちがかわいい？' },
      ],
    }],
  },
  {
    id: 'lunch_together', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1], cooldown: 3, weight: 10, needs: { present: true }, locationId: 'idol_rooftop', modifiers: ['food', 'honest_word'],
    effects: { stats: { trust: 6, stamina: 15, stress: -10 } }, declineEffects: {},
    accept: '一起吃午饭', decline: '今天有事',
    variants: [{
      title: '一起吃午饭吗', premise: '{idol}拎着便当盒，问制作人中午要不要一起在天台吃。',
      fallback: [
        { who: 'idol', zh: '今天做了便当！虽然是豆芽炒豆芽……要分你一半吗？', ja: '今日お弁当作ったの！もやし炒めだけど……半分食べる？' },
        { who: 'producer', zh: '……很好吃。' },
      ],
    }],
  },
  {
    id: 'empty_stage', channel: 'invite', category: 'chance', style: 'heroic', severity: 'moderate',
    slots: [2, 3], days: [7, 9], cooldown: 5, once: true, weight: 12, locationId: 'hall_offstage', modifiers: ['honest_word', 'weather_note'],
    effects: { stats: { Vo: 30, Da: 30, Vi: 30, trust: 4, stress: -6 }, issueNote: { id: 'stage', text: '提前带她站上空无一人的讲堂舞台，看了一眼观众席' } },
    declineEffects: {},
    accept: '去讲堂彩排', decline: '不用了',
    variants: [{
      title: '空出来的讲堂', premise: '讲堂下午空出来一小时，可以让{idol}提前站上公演的舞台走一遍。',
      fallback: [
        { who: 'narrator', zh: '讲堂空无一人，只有舞台上的一盏灯亮着。' },
        { who: 'idol', zh: '……原来从这里看下去，是这样的啊。', ja: '……ここから見ると、こんな感じなんだ。' },
      ],
    }],
  },
  {
    id: 'classmate_help', channel: 'invite', category: 'visitor', style: 'romance', severity: 'minor',
    slots: [0, 2, 3], cooldown: 3, weight: 7, needs: { other: true }, locationId: 'idol_classroom', modifiers: ['helping_hand', 'small_slip'],
    effects: { bond: 6, fame: 5, coins: 120, stats: { trust: 5, stamina: 8, stress: -6 } }, declineEffects: {},
    accept: '帮她一把', decline: '没空',
    variants: [{
      title: '同学的求助', premise: '{other}抱着一堆东西过来，说有件事一个人做不完，想请{idol}帮忙。',
      fallback: [
        { who: 'other', zh: '那个……能帮我一下吗？一个人实在搬不完。', ja: 'あの……ちょっと手伝ってくれない？一人じゃ運びきれなくて。' },
        { who: 'idol', zh: '交给我吧！', ja: '任せて！' },
      ],
    }],
  },

  // ---------- 夜间消息 ----------
  {
    id: 'dinner_photo', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 8, idols: ['藤田琴音'],
    issue: { id: 'money', stages: ['hidden', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '今天的晚饭', text: '制作人！看，今天的晚饭是豆芽炒豆芽～ 很省钱吧？(｀・ω・´)' }],
  },
  {
    id: 'see_you_tomorrow', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 3, weight: 8,
    variants: [{ title: '明天也拜托了', text: '今天辛苦啦！明天也拜托了哦，我会更努力的～' }],
  },
  {
    id: 'thank_you', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 6, minTrust: 10,
    variants: [{ title: '想说的话', text: '今天……谢谢你。没什么啦！就是想说一下而已！晚安！' }],
  },
  {
    id: 'after_part_time', channel: 'phone', category: 'snag', style: 'romance', severity: 'minor', cooldown: 4, weight: 7, idols: ['藤田琴音'],
    issue: { id: 'overwork', stages: ['hidden', 'revealed'], boost: 10 },
    variants: [{ title: '打工回来', text: '刚打完工回来～腿好酸。不过没问题！明天早上也会准时到的！' }],
  },
  {
    id: 'shower_song', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['藤田琴音'],
    issue: { id: 'singing', stages: ['resolved', 'settled'] },
    variants: [{ title: '唱歌了', text: '跟你说哦，今天洗澡的时候唱歌了。被隔壁夸了一句“好听”……嘿嘿。' }],
  },
  {
    id: 'exam_nerves', channel: 'phone', category: 'snag', style: 'romance', severity: 'minor', days: [5, 5], weight: 30,
    variants: [{ title: '考试前一晚', text: '明天就是期中考试了……制作人，我好紧张。啊，不过我会加油的！晚安！' }],
  },
  {
    id: 'cant_sleep', channel: 'phone', category: 'snag', style: 'romance', severity: 'minor', days: [9, 9], weight: 30,
    variants: [{ title: '睡不着', text: '睡不着……制作人，明天我真的可以吗？……不用回也可以的！就是想跟谁说一下。' }],
  },
]);
