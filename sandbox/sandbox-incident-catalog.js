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
  {
    id: 'saki_special_bento', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 12, idols: ['花海咲季'], locationId: 'idol_classroom', modifiers: ['small_slip', 'honest_word'],
    effects: {
      stats: { stamina: 16, trust: 4, stress: 3, Vo: 10, Da: 10 },
      issueNote: { id: 'sister_lie', text: '认真吃完了她亲手做的冠军特制营养便当与青汁蛋白饮' },
    },
    declineEffects: { stats: { stress: -4, trust: 1 } },
    accept: '硬着头皮吃光', decline: '委婉建议改良味道',
    variants: [
      {
        title: '咲季的特制便当与营养饮料',
        premise: '{idol}双手叉腰摆出亲手做的双层高蛋白便当，外加一杯泛着可疑深绿光的“花海流特制营养饮料”，以营养管理为名强势请制作人一起补充体能；虽然卖相和味道冲击力十足，但营养配比确实专业。',
        fallback: [
          { who: 'idol', zh: '制作人，你脸色有点累哦！快把这个特制低脂鸡胸便当和花海流青汁蛋白饮喝完，营养配比可是世界第一的水准！', ja: 'プロデューサー、顔色が疲れてるわよ！ この特製ささみ弁当と花海流青汁プロテインを飲み干しなさい、栄養バランスは世界一なんだから！' },
          { who: 'producer', zh: '……味道很有冲击力，但好像真的立刻来精神了。' },
          { who: 'idol', zh: '哼哼哼！我就知道！下次再给你加双倍营养哦！', ja: 'ふふふん！ そうでしょ！ 次は栄養二倍にしてあげるわ！' },
        ],
      },
      {
        title: '冠军级恢复特调',
        premise: '{idol}摇着摇摇杯走过来，里面是她按运动员配方现调的超浓营养恢复饮料，得意地宣称喝完就能元气满满，坚持要看着制作人喝下去。',
        fallback: [
          { who: 'idol', zh: '来，张嘴！这是我专门算好蛋白质和维生素比例调的特饮，绝不许浪费一滴！', ja: 'はい、飲んで！ たんぱく質とビタミンを計算し尽くした特製ドリンクよ、一滴も残しちゃダメ！' },
          { who: 'producer', zh: '咳……好苦，但确实很提神。' },
          { who: 'idol', zh: '良药苦口嘛！……不过味道真的那么奇怪吗？下次稍微调甜一点点也不是不行啦。', ja: '良薬は口に苦しよ！ ……でもそんなに変な味？ 次はほんの少しだけ甘くしてあげてもいいけど。' },
        ],
      },
    ],
  },
  {
    id: 'saki_protein_drink', channel: 'attach', category: 'warm', style: 'romance', severity: 'minor',
    actions: ['training'], cooldown: 3, weight: 10, idols: ['花海咲季'], needs: { present: true }, modifiers: ['small_slip'],
    effects: { stats: { stamina: 8, trust: 2, stress: 2 } },
    variants: [{
      title: '训练后的特制营养饮',
      premise: '训练告一段落，{idol}顺手从保温袋里掏出两杯颜色可疑的特制绿色营养饮料，把其中一杯塞进制作人手里要求一起补充体能；味道直冲天灵盖，效果却意外地好。',
      fallback: [
        { who: 'idol', zh: '练完三十分钟内是黄金补给窗口！快喝掉这杯特制青汁蛋白饮，不准露出那种表情！', ja: 'トレーニング後三十分がゴールデンタイムよ！ この特製青汁プロテインを一気に飲みなさい、変な顔しないの！' },
        { who: 'narrator', zh: '虽然味道令人灵魂出窍，但喝完后疲惫感确实消散了不少。' },
      ],
    }],
  },
  {
    id: 'temari_midnight_snack', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [2, 3], cooldown: 3, weight: 12, idols: ['月村手毬'], locationId: 'outing_shopping_street', modifiers: ['small_slip', 'honest_word'],
    effects: {
      stats: { stress: -10, trust: 4, Da: 10 },
      issueNote: { id: 'cool_shell', text: '撞见她偷吃高热量美食后没有拆台，陪她散步消食并替她保密' },
    },
    declineEffects: { stats: { stress: -4, trust: 1 } },
    accept: '陪她散步消食并保密', decline: '假装没看见放她一马',
    variants: [
      {
        title: '商店街偷吃被抓包',
        premise: '放学后路过商店街，撞见平时嘴上最严格控体重的{idol}正躲在角落捧着超辣拉面/奶油可丽饼大快朵颐；被发现瞬间她从冷酷偶像炸毛成慌张小孩，死撑着要求制作人立刻忘掉刚才的画面。',
        fallback: [
          { who: 'idol', zh: '……！制、制作人？！你什么都没看见！这只是为了补充高强度训练消耗的碳水……！', ja: '……っ！ プ、プロデューサー！？ 何も見てないわよね！ これは激しいレッスンの糖質補給で……！' },
          { who: 'producer', zh: '放心，替你保密。吃完顺路散步消消食吧。' },
          { who: 'idol', zh: '唔……谁要你多管闲事。……就走十分钟，绝对不准告诉美铃！', ja: 'うっ……余計なお世話よ。……十分だけ歩いてあげる、美鈴には絶対言わないで！' },
        ],
      },
      {
        title: '限时甜品的诱惑',
        premise: '商店街甜品店门口，{idol}死死盯着橱窗里的季节限定芭菲纠结了足足五分钟，被制作人搭话后吓了一跳，耳尖通红地嘴硬说“只是路过考察市场”。',
        fallback: [
          { who: 'idol', zh: '才不是想吃！我只是看看最近流行什么甜品而已！……喂，你买两份干什么？！', ja: '食べたいわけじゃないわ！ 流行を調べていただけよ！ ……ちょっと、なんで二つ買ってるの！？' },
          { who: 'narrator', zh: '嘴上抗议了一路，但吃下第一口时她的眉头立刻舒展开来。' },
        ],
      },
    ],
  },
  {
    id: 'temari_revenge_photo', channel: 'attach', category: 'warm', style: 'romance', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['月村手毬'], needs: { present: true }, modifiers: ['small_slip'],
    effects: { stats: { stress: -5, trust: 3 } },
    variants: [{
      title: '小学生式反拍报复',
      premise: '{idol}因为被制作人照顾或夸奖而害羞破防，为了找回冷酷偶像的面子，板着极其严肃的脸举起手机“以牙还牙”拍下制作人措手不及的样子，结果自己耳尖通红嘴硬说“这下扯平了”。',
      fallback: [
        { who: 'idol', zh: '咔嚓——好了，这下我也握住你的把柄了。以后不准再随随便便拿那种眼神看我！', ja: 'カシャ——よし、これであなたの弱みも握ったわ。もう二度とそんな目で見ないでよね！' },
        { who: 'narrator', zh: '她迅速把手机收进兜里，耳尖却红得藏不住。' },
      ],
    }],
  },
  {
    id: 'lilja_anime_expo', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [2, 3], cooldown: 4, weight: 13, idols: ['葛城莉莉娅'], locationId: 'outing_shopping_street', modifiers: ['honest_word', 'small_slip'],
    effects: {
      stats: { stress: -12, trust: 5, Vi: 12 },
      issueNote: { id: 'stage_fright', text: '和前辈一起逛漫展，在热烈的粉丝应援声中感受到了舞台传递心意的力量' },
    },
    declineEffects: { stats: { stress: -3, trust: 1 } },
    accept: '陪她一起逛漫展', decline: '下次再一起去',
    variants: [
      {
        title: '一起去参加漫展吧，前辈！',
        premise: '市区举办动漫与游戏同人展，平时怯生生的{idol}捏着两张门票鼓起勇气邀请前辈同行；一踏进会场看到喜欢的动画周边和热血舞台表演，她眼睛亮得惊人、语速飞快地介绍起来，随后又害羞地脸红道歉，却也从台下粉丝的欢呼里获得了站上舞台的灵感。',
        fallback: [
          { who: 'idol', zh: '那个……前辈，市区今天正好有动漫展！我手里有两张入场券……如果不麻烦的话，可以和我一起去看看吗？', ja: 'あの……先輩、今日ちょうどアニメのイベントがあって！ チケットが二枚あるんです……もしご迷惑でなければ、ご一緒しませんか？' },
          { who: 'narrator', zh: '踏入会场后，平日里怯生生的莉莉娅看着喜欢的动画展台眼睛发亮，忍不住滔滔不绝地讲起了设定。' },
          { who: 'idol', zh: '啊、对不起前辈！我一聊起动画就说太多了……但是看到台下大家那么开心地应援，我好像也有点明白偶像舞台的意义了！', ja: 'あっ、すみません先輩！ アニメの話になるとつい早口になってしまって……でも、客席のみんなが嬉しそうに応援する姿を見て、ステージの意味が少しわかった気がします！' },
        ],
      },
      {
        title: '漫展限定周边大作战',
        premise: '漫展现场人潮涌动，{idol}鼓起勇气拉着前辈的袖子在展位之间穿梭，想买到期待已久的限定动画周边；虽然一度被人群吓得“十分恐慌”，但在前辈护着买到心仪周边后露出了无比灿烂的笑容。',
        fallback: [
          { who: 'idol', zh: '呜……会场人好多，十、十分恐慌……但是那个限定立牌就在前面！前辈，请借我一点勇气！', ja: 'うぅ……すごい人ですね、と、とてもパニックです……でも限定グッズがあそこに！ 先輩、少しだけ勇気をください！' },
          { who: 'narrator', zh: '终于买到心仪周边的莉莉娅双手捧着袋子，开心地弯起了蓝眼睛。' },
        ],
      },
    ],
  },
  {
    id: 'lilja_swedish_fika', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 11, idols: ['葛城莉莉娅'], locationId: 'idol_classroom', modifiers: ['honest_word'],
    effects: {
      stats: { stamina: 12, stress: -10, trust: 4 },
      issueNote: { id: 'foreign_doubt', text: '和前辈一起享用了她亲手烤的瑞典 Fika 肉桂卷，收获了发自内心的肯定' },
    },
    declineEffects: { stats: { stress: -4, trust: 2 } },
    accept: '一起享用瑞典茶点', decline: '先收下留着慢慢吃',
    variants: [{
      title: '瑞典风味手作点心茶会',
      premise: '擅长烘焙糕点的{idol}为了感谢前辈平时的耐心指导，小心翼翼地端来亲手烤的瑞典肉桂卷与红茶，想邀请前辈一起做一次放松的 Fika 茶歇；既担心不合日本人口味，又满怀期待地看着前辈试吃。',
      fallback: [
        { who: 'idol', zh: '那个……前辈，这是我按瑞典老家的配方烤的肉桂卷。不知道合不合前辈的口味……可以请您尝尝看吗？', ja: 'あの……先輩、スウェーデンのレシピで焼いたシナモンロールです。お口に合うかわからないのですが……食べていただけますか？' },
        { who: 'producer', zh: '香气十足，甜度也刚刚好，非常好吃。' },
        { who: 'idol', zh: '真的吗？！太好了……能帮前辈补充一点元气，我就非常开心了！', ja: '本当ですか！？ よかったです……先輩の元気の足しになれたなら、とても嬉しいです！' },
      ],
    }],
  },
  {
    id: 'lilja_gamer_spark', channel: 'attach', category: 'warm', style: 'romance', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['葛城莉莉娅'], needs: { present: true }, modifiers: ['small_slip'],
    effects: { stats: { stress: -6, trust: 3 } },
    variants: [{
      title: '动漫与游戏同好瞬间破防',
      premise: '间隙休息时无意间聊起动画、漫画或动作游戏，平时说话细声细气带停顿的{idol}突然眼睛发亮、如数家珍地聊起通关技巧和名场面，讲完才反应过来红着脸连连道歉“对、对不起前辈我太激动了”。',
      fallback: [
        { who: 'idol', zh: '那个隐藏 Boss 的二阶段只要在第三拍闪避反击就能无伤——啊！！对、对不起前辈！我是不是说得太快太失礼了？！', ja: 'あの隠しボスの第二形態は三拍目で回避反撃すればノーダメージで——あっ！！ す、すみません先輩！ 早口になって失礼でしたよね！？' },
        { who: 'narrator', zh: '看着她慌忙捂住脸的模样，原本紧绷的训练气氛一下子轻松了下来。' },
      ],
    }],
  },
  {
    id: 'ume_romance_manga', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 13, idols: ['花海佑芽'], locationId: 'idol_classroom', modifiers: ['small_slip', 'honest_word'],
    effects: {
      stats: { stress: -10, trust: 4, Vi: 10 },
      issueNote: { id: 'sister_motive', text: '撞见她和小广偷偷看恋爱漫画，在轻松斗嘴中拉近了距离' },
    },
    declineEffects: { stats: { stress: -5, trust: 2 } },
    accept: '坐下来听她辩解', decline: '假装没看见放她们一马',
    variants: [
      {
        title: '和小广偷偷看“健全漫画”被撞见',
        premise: '教室角落里，{idol}正和同为补习组的筱泽广凑在一起偷偷翻看一本封面非常刺激的禁断之恋题材漫画；制作人推门撞见瞬间，{idol}手忙脚乱把书藏到身后、涨红着脸嘴硬强调“才不是小黄漫画呢！是健全的恋爱漫画啦！”，旁边的筱泽广还认真点头附和。',
        fallback: [
          { who: 'idol', zh: '呜呀——！！制、制作人先生怎么突然进来了？！才不是小黄漫画呢！是健全的恋爱漫画啦！我只是借给小广看看而已！', ja: 'うわぁ——っ！！ プ、プロデューサーさん急にどうしたの！？ えっちな漫画じゃないよ！ 健全な恋愛漫画だよ！ 広ちゃんに貸してただけなんだから！' },
          { who: 'narrator', zh: '一旁的筱泽广慢悠悠地把翻开的那页合上，认真补充道：“嗯……很有冲击力，很健全。”' },
          { who: 'idol', zh: '你看小广也这么说！……制作人先生不准露出一脸怀疑的表情啦！', ja: 'ほら広ちゃんもそう言ってるし！ ……プロデューサーさん、疑う顔しないでよ〜！' },
        ],
      },
      {
        title: '补习组课间的秘密漫画会',
        premise: '补习组休息间隙，{idol}正绘声绘色地给筱泽广安利自己珍藏的最新一卷“健全恋爱漫画”，刚好被路过的制作人听见最羞耻的台词，瞬间红透耳根死鸭子嘴硬。',
        fallback: [
          { who: 'idol', zh: '“就算全世界反对，我也只属于你”——哇啊啊制作人先生你听到哪里了？！这、这是纯爱！超级健全的恋爱漫画啦！', ja: '「世界中が反対しても」——わあああプロデューサーさんどこまで聞いてたの！？ こ、これは純愛！ 超健全な恋愛漫画なんだから！' },
          { who: 'narrator', zh: '她一边把漫画紧紧抱在怀里，一边心虚地偷瞄制作人的反应。' },
        ],
      },
    ],
  },
  {
    id: 'ume_stamina_race', channel: 'attach', category: 'warm', style: 'heroic', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['花海佑芽'], needs: { present: true }, modifiers: ['small_slip'],
    effects: { stats: { stamina: 6, Da: 8, trust: 3 } },
    variants: [{
      title: '突发体能大比拼',
      premise: '训练或外出间隙，体力无穷无尽的{idol}眼睛发亮拉着制作人比拼冲刺跑或柔韧拉伸，跑完一圈别人已经气喘吁吁，她却蹦蹦跳跳地笑称“才刚刚热完身呢制作人！”。',
      fallback: [
        { who: 'idol', zh: '制作人先生！来比一局五十米冲刺吧！预备——跑！！……嘿嘿，我赢啦！才刚热完身呢，再来一趟吗？', ja: 'プロデューサーさん！ 五十メートル走で勝負しよう！ よーい——ドン！！ ……えへへ、勝った！ まだあったまったばっかりだよ、もう一本いく？' },
        { who: 'narrator', zh: '被她源源不断的活力感染，连训练的疲惫都一扫而空。' },
      ],
    }],
  },
  {
    id: 'hiro_rehab_stretch', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 13, idols: ['筱泽广'], locationId: 'idol_classroom', modifiers: ['small_slip', 'honest_word'],
    effects: {
      stats: { stamina: 10, stress: -8, trust: 4, Da: 8 },
      issueNote: { id: 'hp1_trial', text: '陪她完成复健级前屈伸展并试吃了一口特供 SSD 营养餐' },
    },
    declineEffects: { stats: { stress: -5, trust: 2 } },
    accept: '陪她复健并试吃一口', decline: '递水冷静旁观',
    variants: [
      {
        title: '复健伸展 & 恐怖营养餐试吃',
        premise: '教室里，{idol}正在认真挑战“前屈摸脚踝”并配着花海咲季特供的高营养难吃 SSD 营养餐；伸展疼到她发出毫无起伏却惊人的“痛！！！！……呵呵，没问题”，随即面不改色地舀起一勺 SSD 问制作人要不要也尝尝这种令人难以置信的味道。',
        fallback: [
          { who: 'idol', zh: '痛！！！！……呵呵，没问题。现在我还没有碎掉。制作人，这是咲季同学给的 SSD 营养餐，非常难吃，要尝一口吗？', ja: '痛っ！！！！ ……ふふ、大丈夫です、まだ砕けていません。プロデューサー、咲季さんからもらったSSDです。とても不味いですよ、一口どうですか？' },
          { who: 'producer', zh: '……味道确实很冲击，你竟然能面不改色吃完。' },
          { who: 'idol', zh: '因为越是难以下咽，越觉得自己正在为了偶像努力。……今天也比上周更健康了一点呢。', ja: '飲み込みにくいほど、アイドルのために頑張っている実感が湧きます。……先週より少し健康になりました。' },
        ],
      },
      {
        title: '单脚站立十秒大挑战',
        premise: '空教室里，{idol}把“单脚站立十秒不晃动”当成关乎生死的重大课题，邀请制作人拿着秒表在旁边冷静计时，倒下时顺便负责接住她。',
        fallback: [
          { who: 'idol', zh: '制作人，请帮忙计时。如果我倒下了，请回收我。……一、二、三……现在腿在思考人生。', ja: 'プロデューサー、時間を計ってください。倒れたら回収をお願いします。……いち、に、さん……いま足が迷っています。' },
          { who: 'narrator', zh: '在制作人稳稳扶住她之前，她竟然真的歪歪扭扭撑满了十秒。' },
        ],
      },
    ],
  },
  {
    id: 'hiro_hp1_recover', channel: 'attach', category: 'warm', style: 'romance', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['筱泽广'], needs: { present: true }, modifiers: ['small_slip'],
    effects: { stats: { stress: -6, trust: 3 } },
    variants: [{
      title: 'HP1 原地没电，请求回收',
      premise: '训练或外出刚走没几步，{idol}突然安静地扶墙蹲下，用极其平静的语气宣布“HP 归零了，再走下去大概需要横着移动，制作人可以回收我吗”，靠着休息五分钟后又一本正经地站起来继续前行。',
      fallback: [
        { who: 'idol', zh: '……HP 归零了。风再大一点我可能会被吹走。制作人，可以稍微回收我五分钟吗？', ja: '……HPがゼロになりました。風が吹いたら飛ばされそうです。プロデューサー、五分だけ回収してもらえますか？' },
        { who: 'narrator', zh: '安静地喝完水休息片刻后，她平静地点点头：“HP 恢复到 1 了，继续吧。”' },
      ],
    }],
  },
  {
    id: 'china_royal_tea', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 13, idols: ['仓本千奈'], locationId: 'idol_classroom', modifiers: ['honest_word', 'small_slip'],
    effects: {
      stats: { stamina: 12, stress: -10, trust: 4 },
      issueNote: { id: 'last_place_shame', text: '陪她享用仓本家特供下午茶并温柔科普平民常识，她开心地记下了老师的话' },
    },
    declineEffects: { stats: { stress: -5, trust: 2 } },
    accept: '陪大小姐优雅喝茶', decline: '笑着提醒别太破费',
    variants: [
      {
        title: '仓本家超豪华午后红茶体验',
        premise: '毫无平民常识的{idol}为了慰劳辛苦的老师，兴冲冲摆出管家刚送来的“普通下午茶”（实则是顶级进口大吉岭红茶配金箔马卡龙和三层银质点心架），还会睁着大眼睛认真询问老师“庶民平时课间也是吃这个吗？”。',
        fallback: [
          { who: 'idol', zh: '老师贵安♪ 管家刚刚送来了一点普通的小点心和红茶，请老师务必和人家一起休息一会儿吧！……咦，金箔马卡龙不是普通点心吗？！', ja: '先生ごきげんよう♪ 執事が普通の茶菓子を届けてくれましたの、ぜひご一緒しましょう！ ……えっ、金箔マカロンは普通ではありませんの！？' },
          { who: 'producer', zh: '平时大家一般喝贩卖机里的饮料，不过你的心意我很高兴。' },
          { who: 'idol', zh: '哈哇哇……原来如此！那下次请老师一定带我去体验贩卖机的神奇饮品吧！', ja: 'はわわ……なるほどですわ！ では次はぜひ先生、自販機とやらをご案内くださいまし！' },
        ],
      },
      {
        title: '大小姐的平民便利店初体验',
        premise: '{idol}对老师提过的平民零食好奇得眼睛发亮，兴致勃勃拉着老师品尝她生平第一次买的肉包和盒装奶茶，吃下一口后感动得几乎热泪盈眶。',
        fallback: [
          { who: 'idol', zh: '哈哇哇哇——！！这、这个热腾腾的便利店肉包怎么这么好吃呀，老师！简直是庶民界的绝世珍馐！', ja: 'はわわわ——っ！！ こ、このコンビニ肉まん、なんて美味しいんでしょう、先生！ まさに絶品ですわ！' },
          { who: 'narrator', zh: '看着她捧着肉包幸福眯起眼睛的样子，教室里的气氛温暖极了。' },
        ],
      },
    ],
  },
  {
    id: 'china_teacher_heal', channel: 'attach', category: 'warm', style: 'romance', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['仓本千奈'], needs: { present: true }, modifiers: ['small_slip'],
    effects: { stats: { stamina: 6, stress: -6, trust: 3 } },
    variants: [{
      title: '见到老师就满血复活的撒娇暴击',
      premise: '训练或外出累到快哭出来、趴在地上喊着“呜幕……本小姐动弹不得了”的{idol}，一看见老师走过来温柔鼓励两句，立刻眼冒星星跳起来撒娇喊“见到老师的脸，疲劳瞬间就飞走啦！”。',
      fallback: [
        { who: 'idol', zh: '呜幕……腿软得动弹不得了……啊，是老师！嘿嘿，一见到老师的脸，疲劳就瞬间全部飞走啦！我们继续吧！', ja: 'うむむ……もう動けませんわ……あっ、先生！ えへへ、先生のお顔を見たら疲れが一瞬で吹き飛びましたの！ 続けましょう！' },
        { who: 'narrator', zh: '她元气满满地拍拍裙摆站起身，笑容治愈得让人忍不住跟着微笑。' },
      ],
    }],
  },
  {
    id: 'sena_unscripted_disaster', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 13, idols: ['十王星南'], locationId: 'idol_classroom', modifiers: ['small_slip', 'honest_word'],
    effects: {
      stats: { stress: -10, trust: 4, Vi: 10 },
      issueNote: { id: 'perfect_shell', text: '撞见她练习舞台外的料理/无脚本直播翻车现场，在她羞耻嘴硬时陪她把窘态化作真实魅力' },
    },
    declineEffects: { stats: { stress: -5, trust: 2 } },
    accept: '留下来帮她收拾残局', decline: '忍笑假装没看见',
    variants: [
      {
        title: '舞台外的料理翻车现场',
        premise: '为了打破完美外壳，{idol}偷偷借用活动室练习基础料理，结果煎锅里冒出不明黑烟、连蛋壳都掉进了碗里；被前辈推门撞见瞬间，她还强装学生会长的优雅架子辩称“这、这只是色泽深沉的创意料理”，被拆穿后耳尖通红、严禁前辈调侃她可爱。',
        fallback: [
          { who: 'idol', zh: '咳、咳咳……前辈怎么这个时候进来了？！锅里这个绝不是焦了，只是、只是色泽比较深沉的创意煎蛋！', ja: 'ごほっ、ごほっ……先輩、どうしてこのタイミングで入ってくるの！？ 焦げてなんかないわ、ただ色が深い創作オムレツよ！' },
          { who: 'producer', zh: '先把火关掉吧，看起来再煎下去火警都要响了。' },
          { who: 'idol', zh: '唔……不许笑！也不许说“笨拙的样子很可爱”之类的话，那是绝对禁止事项噢，前辈！', ja: 'うぅ……笑わないで！ 「不器用でかわいい」なんて言うのも絶対に禁止事項よ、先輩！' },
        ],
      },
      {
        title: '无脚本直播彩排大卡壳',
        premise: '教室角落里，{idol}正对着手机支架独自练习无脚本直播，结果没了台本就紧张到声音发抖、连自己名字都差点念错；发现前辈在门口旁观后羞耻得立刻捂住镜头，气呼呼地喊“我最讨厌前辈偷看我出丑了！”。',
        fallback: [
          { who: 'idol', zh: '“大、大家好，我是初星学园的一等……呜不对重来！”——呀啊？！前辈你从什么时候开始站在那里的？！', ja: '「み、皆さんこんにちは、初星学園の一番……うぅ違うやり直し！」——きゃあっ！？ 先輩、いつからそこにいたの！？' },
          { who: 'narrator', zh: '她手忙脚乱地挡住手机镜头，红透耳根却还是硬撑着摆出学生会长的架势。' },
        ],
      },
    ],
  },
  {
    id: 'sena_game_rematch', channel: 'attach', category: 'warm', style: 'romance', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['十王星南'], needs: { present: true }, modifiers: ['small_slip'],
    effects: { stats: { stress: -6, trust: 3 } },
    variants: [{
      title: '输到眼眶发红的联机复仇战',
      premise: '训练或外出顺路休息时，{idol}兴致勃勃拉着前辈挑战她最不擅长的对战游戏，结果一败涂地、输到眼眶微红还要强撑一等星的从容：“这、这只是战略性试探！再来一局，前辈不许放水！”',
      fallback: [
        { who: 'idol', zh: '怎么又被连招打下去了……唔！这、这只是战略性试探！前辈，再来一局——而且绝对不许因为同情我就放水噢！', ja: 'またコンボで落とされた……うっ！ こ、これは戦略的な様子見よ！ 先輩、もう一戦——手加減は絶対に許さないわよ！' },
        { who: 'narrator', zh: '看着她握紧手柄、眼眶微微发红却满脸不服输的样子，紧张的日程顿时轻松了不少。' },
      ],
    }],
  },
  {
    id: 'sumika_arcade_hooky', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 13, idols: ['紫云清夏'], locationId: 'outing_shopping_street', modifiers: ['small_slip', 'honest_word'],
    effects: {
      stats: { stress: -10, trust: 4, Vi: 10 },
      issueNote: { id: 'lazy_armor', text: '陪她在商店街游戏厅拍大头贴、挑穿搭，她在玩闹间隙第一次露出不愿敷衍的真心' },
    },
    declineEffects: { stats: { stress: -5, trust: 2 } },
    accept: '陪她去游戏厅拍大头贴', decline: '笑着约好练完再去',
    variants: [
      {
        title: '拉 Pっち 翘训去游戏厅拍大头贴',
        premise: '{idol}眨着眼挽住 Pっち 的手臂提议翘训去商店街游戏厅拍大头贴、抓娃娃，嘴上说着“玩累了再回去啦～”，却在拍完合照后小心翼翼把最可爱的那张分给制作人，轻声问“今天和我出来，Pっち开心吗？”。',
        fallback: [
          { who: 'idol', zh: '走嘛走嘛 Pっち♪ 偶尔也得放松一下，陪我去拍张超上镜的大头贴嘛！……嘿嘿，这张最棒的分给你，今天开心吗？', ja: 'いこうよPっち♪ たまには息抜きしてプリクラ撮ろうよ！ ……へへっ、一番よく撮れたのあげる、今日楽しかった？' },
          { who: 'producer', zh: '很开心，不过拍完这张就乖乖回去热身吧。' },
          { who: 'idol', zh: '切～Pっち真严格！不过只要你陪着我，回去好好练也行啦♪', ja: 'ちぇー、Pっち厳しいなぁ！ でも一緒ならちゃんと戻ってレッスンしてもいいよ♪' },
        ],
      },
      {
        title: '辣妹的时尚穿搭大改造',
        premise: '逛商店街时，时尚嗅觉满分的{idol}兴致勃勃拉着制作人走进服装店，一边给制作人挑外套配饰一边笑嘻嘻调侃“Pっち平时穿得太老实啦，今天全交给清夏大改造哦！”。',
        fallback: [
          { who: 'idol', zh: '来来，Pっち站好！这件外套配这个挂饰超帅的吧♪ 作为我的专属制作人，时尚度也得跟上才行哦！', ja: 'ほらPっちじっとして！ このジャケット絶対似合うって♪ 私の専属プロデューサーなんだから、オシャレも完璧にしないとね！' },
          { who: 'narrator', zh: '被她轻快明亮的气场感染，整条商店街都仿佛热闹了几分。' },
        ],
      },
    ],
  },
  {
    id: 'sumika_sns_vibe', channel: 'attach', category: 'warm', style: 'romance', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['紫云清夏'], needs: { present: true }, modifiers: ['small_slip'],
    effects: { stats: { stress: -6, trust: 3, Vi: 6 } },
    variants: [{
      title: '随手一拍就是爆款自拍',
      premise: '间隙休息时，{idol}随手拉制作人入镜拍了一张练舞花絮照并三下五除二调好滤镜，瞬间把紧绷的排练气氛炒热，还眨眼得意地说“论抓镜头和SNS氛围感，我可是学园顶级哦♪”。',
      fallback: [
        { who: 'idol', zh: '茄子——！嘿嘿，看这张光影和角度，发到初星圈绝对秒赞爆棚♪ Pっち也笑得更自然一点嘛！', ja: 'はいチーズ！ へへっ、この角度と光、絶対バズるって♪ Pっちももっと自然に笑ってよ！' },
        { who: 'narrator', zh: '看着屏幕里明艳灿烂的笑容，训练的疲惫顿时烟消云散。' },
      ],
    }],
  },
  {
    id: 'mao_dorm_hero', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 13, idols: ['有村麻央'], locationId: 'dorm_common', modifiers: ['small_slip', 'honest_word'],
    effects: {
      stats: { stress: -10, trust: 4, Da: 10 },
      issueNote: { id: 'little_prince_taboo', text: '见证她帅气替宿舍后辈解围，又在意外失衡被扶住时露出难得一见的害羞反差' },
    },
    declineEffects: { stats: { stress: -5, trust: 2 } },
    accept: '留下来帮宿舍长搭把手', decline: '笑着夸她靠得住再离开',
    variants: [
      {
        title: '宿舍长的帅气救场与害羞反差',
        premise: '宿舍公共区突发小状况，{idol}像骑士一样三下五除二替后辈搬稳重物修好柜门，赢得满堂喝彩；结果自己踩空差点滑倒被制作人一把稳稳抱住，瞬间红透整张脸结结巴巴喊“很、很害羞的啦，公主抱什么的……我明明是王子！”。',
        fallback: [
          { who: 'idol', zh: '见死不救非勇士也，这点小事交给宿舍长就行——哇啊？！制、制作人快放我下来！很害羞的啦，公主抱什么的……我明明是王子！', ja: '困っている後輩を見過ごせるか、これくらい——うわっ！？ プ、プロデューサー降ろしてくれ！ お姫様抱っこなんて恥ずかしい……僕は王子様なんだぞ！' },
          { who: 'producer', zh: '刚才你差点扭到脚，偶像的脚可是生命。' },
          { who: 'idol', zh: '唔……拿我自己的台词堵我嘴，太狡猾了，Producer……不过，谢谢你接住我。', ja: 'うっ……僕の台詞をそのまま返すなんてずるいぞ、Producer……でも、助かったよ。' },
        ],
      },
      {
        title: '宿舍长手巧的缝补小课堂',
        premise: '宿舍里，手巧的{idol}正低头替后辈缝补开线的演出服纽扣，认真专注的侧脸既温柔又可爱；见制作人走近，顺手也帮制作人理好了歪掉的袖口。',
        fallback: [
          { who: 'idol', zh: '别动哦，制作人，你的袖扣线头松了。这种细活我可是很拿手的……好了！这样就干净帅气多了吧？', ja: 'じっとしてて、プロデューサー、ボタンの糸が緩んでるよ。手先は器用な方なんだ……よし！ これでばっちりだ。' },
          { who: 'narrator', zh: '她利落地咬断线头抬起眼，眼神里满是可靠又温柔的笑意。' },
        ],
      },
    ],
  },
  {
    id: 'mao_movie_hand', channel: 'attach', category: 'warm', style: 'romance', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['有村麻央'], needs: { present: true }, modifiers: ['small_slip'],
    effects: { stats: { stress: -6, trust: 3 } },
    variants: [{
      title: '观剧聊到兴头上的偷偷牵手',
      premise: '训练或外出间隙聊起喜欢的歌剧与电影，平时凛然帅气的{idol}提到恐怖桥段时下意识缩了缩肩膀，耳尖发红地小声说“要是真遇到吓人的场景……制作人稍微借我牵一下手也没关系哦”。',
      fallback: [
        { who: 'idol', zh: '我、我才不是怕恐怖片！只是观剧讲究氛围沉浸而已……咳，下次一起看的时候，要是太黑了，稍微牵一下手也可以哦，制作人。', ja: 'べ、別にホラーが怖いわけじゃないぞ！ ただ没入感の問題で……ごほん、今度一緒に観る時は、少し手を繋いでもいいからな、プロデューサー。' },
        { who: 'narrator', zh: '帅气小王子难得露出的害羞反差，让气氛变得格外温暖轻松。' },
      ],
    }],
  },
  {
    id: 'rinami_cafe_care', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 13, idols: ['姬崎莉波'], locationId: 'outing_cafe', modifiers: ['honest_word', 'small_slip'],
    effects: {
      stats: { stamina: 12, stress: -10, trust: 4 },
      issueNote: { id: 'childhood_reunion', text: '在咖啡店一起吃松饼、闲聊逛街时，她忘记了营业表演，露出了最温柔心动的一面' },
    },
    declineEffects: { stats: { stress: -5, trust: 2 } },
    accept: '和莉波姐姐一起逛咖啡店', decline: '温柔叮嘱她别累着',
    variants: [
      {
        title: '莉波姐姐的咖啡店松饼时光',
        premise: '喜欢逛咖啡店的{idol}拉制作人来到她私藏的静谧咖啡馆，点上松软的松饼和红茶，自然地替制作人擦去嘴角奶油、整理领带；等意识到自己正笑得温柔无比时，脸颊瞬间绯红：“哎呀，一不小心又把你当成小时候照顾了呢……”',
        fallback: [
          { who: 'idol', zh: '制作人，嘴角沾到奶油了哦♪ 来，别动，姐姐帮你擦掉……啊，不好意思，现在你已经是出色的制作人了，我还老是忍不住照顾你呢。', ja: 'プロデューサー、口元にクリームがついてますよ♪ はい、じっとして……あっ、ごめんなさい、もう立派なプロデューサーなのについお世話してしまいますね。' },
          { who: 'producer', zh: '刚才的笑容非常自然，就是你最有魅力的样子。' },
          { who: 'idol', zh: '呜……被制作人这么直白地夸奖，连姐姐都要害羞得抬不起头了呢♡', ja: 'うぅ……プロデューサーにそんな真っ直ぐ褒められたら、お姉さんでも照れてしまいますよ♡' },
        ],
      },
      {
        title: '挑选化妆品的温柔午后',
        premise: '爱好收集化妆品的{idol}在百货柜台前犹豫着新季口红色号，微红着脸转头询问制作人的意见：“制作人觉得，哪一种颜色更适合现在的我呢？”',
        fallback: [
          { who: 'idol', zh: '这一支偏温柔、这一支偏成熟……制作人觉得哪一种更衬我呢？想听听你最真实的想法哦♪', ja: 'こちらは優しめ、こちらは大人っぽくて……プロデューサーはどちらが似合うと思いますか？ 本当の感想を聞きたいです♪' },
          { who: 'narrator', zh: '听完制作人的夸奖，她开心地轻抚手里的礼盒，眼角眉梢尽是藏不住的欣喜。' },
        ],
      },
    ],
  },
  {
    id: 'rinami_natural_smile', channel: 'attach', category: 'warm', style: 'romance', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['姬崎莉波'], needs: { present: true }, modifiers: ['honest_word'],
    effects: { stats: { stress: -6, trust: 3, Vi: 6 } },
    variants: [{
      title: '安抚迷路孩子的真笑容瞬间',
      premise: '外出或排练路途中偶遇慌张哭泣的迷路小孩或摔倒的后辈，{idol}立刻蹲下身柔声安抚“牵着姐姐的手，没事的哦”，完全忘记了“表演大姐姐”这件事，流露出令旁观者都为之动容的绝美真笑容。',
      fallback: [
        { who: 'idol', zh: '没事的哦，牵着姐姐的手，姐姐陪你一起找妈妈吧……好孩子，不哭了呢♪', ja: '大丈夫ですよ、お姉さんと手を繋いで一緒に探しましょうね……いい子ですね♪' },
        { who: 'narrator', zh: '孩子破涕为笑跑向妈妈后，制作人轻轻提醒她——刚才那一刻，正是她最耀眼的模样。' },
      ],
    }],
  },
  {
    id: 'tsubame_gacha_cover', channel: 'invite', category: 'warm', style: 'romance', severity: 'minor',
    slots: [1, 2, 3], cooldown: 3, weight: 13, idols: ['雨夜燕'], locationId: 'outing_shopping_street', modifiers: ['small_slip', 'honest_word'],
    effects: {
      stats: { stress: -10, trust: 4, Vi: 10 },
      issueNote: { id: 'secret_otaku', text: '在商店街撞破她包得严严实实抽《隐匿之血》扭蛋并替她保密，严厉副会长露出了难得的坦率' },
    },
    declineEffects: { stats: { stress: -5, trust: 2 } },
    accept: '替她保密顺便聊几句剧情', decline: '装作不认识默默走开',
    variants: [
      {
        title: '扭蛋店全副武装被当场撞破',
        premise: '商店街扭蛋机前，戴着鸭舌帽和口罩、包得严严实实的{idol}正为了抽《隐匿之血》限定角色徽章咬牙投币，回头正好撞上制作人，瞬间耳朵通红死鸭子嘴硬“只是凑巧路过！”。',
        fallback: [
          { who: 'idol', zh: '啧，又没抽中隐藏款——？！制、制作人你怎么在这里？！我只是凑巧路过商店街巡查治安而已！', ja: 'ちっ、またシークレットが出ない——！？ プ、プロデューサーなぜここに！？ ただ商店街の見回りで通りかかっただけだ！' },
          { who: 'producer', zh: '放心，我不会告诉学生会任何人的。这个角色很帅啊。' },
          { who: 'idol', zh: '……哼，你倒还算有点眼光。绝不许说出去，听见没有！', ja: '……ふん、見る目はあるじゃないか。絶対に誰にも言うなよ、わかったな！' },
        ],
      },
      {
        title: '剧场版散场偶遇的秘密同好',
        premise: '影院门口，刚和莉莉娅一起偷偷看完《隐匿之血》剧场版出来的{idol}正努力压住发红的眼眶，撞见制作人后和莉莉娅齐声否认“我们没约好”，反而瞬间露馅。',
        fallback: [
          { who: 'idol', zh: '我、我们只是碰巧买到相邻座位而已！……可恶，喜欢的主角怎么又领便当了……喂，不许看我眼睛！', ja: 'べ、別に約束していたわけじゃない！ ……くそっ、推しがまた退場するとは……おい、目を見るな！' },
          { who: 'narrator', zh: '严厉副会长难得露出像普通少女一样投入的可爱反差，让人忍俊不禁。' },
        ],
      },
    ],
  },
  {
    id: 'tsubame_strict_tutor', channel: 'attach', category: 'warm', style: 'heroic', severity: 'minor',
    actions: ['training', 'explore'], cooldown: 3, weight: 10, idols: ['雨夜燕'], needs: { present: true }, modifiers: ['honest_word'],
    effects: { stats: { stress: -6, trust: 3, Da: 6 } },
    variants: [{
      title: '嘴硬心软的副会长补习与黑咖啡',
      premise: '训练或走廊偶遇挂科慌张的一年级后辈，{idol}先是板着脸严厉训话“身为初星学生像什么话”，转头却把不懂的几页接过来耐心讲透，顺手还给一旁陪着的制作人递了杯温热的黑咖啡。',
      fallback: [
        { who: 'idol', zh: '听懂了就快回去复习！……喂，制作人，拿着这杯黑咖啡。别用那种眼神看我，照顾后辈只是副会长的职责而已。', ja: '理解したなら早く戻って復習しろ！ ……おいプロデューサー、このブラックコーヒーを飲め。そんな目で見るな、副会長の務めだ。' },
        { who: 'narrator', zh: '咖啡带着微苦的香气，让人真切感受到她严厉外壳下的可靠与温柔。' },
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
    variants: [{
      title: '明天也拜托了',
      text: '今天辛苦啦！明天也拜托了哦，我会更努力的～',
      idolText: {
        秦谷美铃: '今天辛苦了，制作人。明天也按我们的步调慢慢来就好，早点休息哦。',
        花海咲季: '今天辛苦了，制作人！今晚按时睡觉恢复体能，明天也给我拿出最棒的训练方案哦！',
        月村手毬: '今天辛苦了。……明天的训练表别偷懒，我也会准时到的。晚安。',
        葛城莉莉娅: '前辈，今天非常辛苦了！明天我也会拼尽全力的，请多多关照……晚安！',
        花海佑芽: '制作人先生，今天超辛苦啦！明天我也会精力满满冲在最前面，晚安哦～🔥',
        筱泽广: '今天辛苦了，制作人。我平安活着回到宿舍了。明天继续吧，晚安。',
        仓本千奈: '老师，今天辛苦啦♪ 明天也请多多指点和鞭策人家哦！晚安，老师！',
        十王星南: '今天辛苦了，前辈。既然签了一年契约，明天也请让我好好学习你的制作手腕哦♪ 晚安。',
        紫云清夏: '今天辛苦啦 Pっち♪ 明天也要好好陪我练习，不准偷懒哦～晚安✨',
        有村麻央: '今天辛苦了，Producer！明天我也会全力以赴的，早点休息哦，晚安！',
        姬崎莉波: '今天辛苦了，制作人♪ 今晚好好休息，明天也请和莉波姐姐一起加油哦。晚安。',
        雨夜燕: '今天辛苦了，制作人。明天的训练也别掉链子，准时见。晚安。',
      },
    }],
  },
  {
    id: 'thank_you', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 6, minTrust: 10,
    variants: [{
      title: '想说的话',
      text: '今天……谢谢你。没什么啦！就是想说一下而已！晚安！',
      idolText: {
        秦谷美铃: '制作人，今天……谢谢你陪着我。呵呵，偶尔也想认真道个谢呢。晚安。',
        花海咲季: '制作人，今天干得不错嘛！……谢、谢谢你啦！哼，快点睡吧，晚安！',
        月村手毬: '……今天的事，谢谢。别多想，只是礼貌而已！不准回复了，晚安。',
        葛城莉莉娅: '那个……前辈，今天真的非常感谢您！能被前辈相信，我非常开心……晚安！',
        花海佑芽: '制作人先生！今天谢谢你为了我做那么多事！嘿嘿，我的直觉果然超准，选你当制作人最棒了！晚安！',
        筱泽广: '制作人，今天谢谢你回收我。……被你冷静地看着，很安心。晚安。',
        仓本千奈: '老师，今天真的非常非常感谢您！能遇到老师当我的制作人，人家真是全世界最幸运的大小姐呢♡ 晚安！',
        十王星南: '前辈，今天……谢谢你。虽然你总能一下猜中我在想什么，让人有点不甘心——但有你在真的很可靠。晚安。',
        紫云清夏: 'Pっち，今天……谢谢你啦♪ 果然还是待在 P酱 身边最安心呢。明天见，晚安！',
        有村麻央: '制作人，今天谢谢你一直理解并支持我。……能遇到你真是太好了，晚安！',
        姬崎莉波: '制作人，今天非常感谢你一直陪在我身边哦♪ 有你在，姐姐觉得无比安心呢。晚安。',
        雨夜燕: '……今天的事，谢了，制作人。别误会，我只是就事论事而已！快去睡吧，晚安。',
      },
    }],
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
    id: 'msz_tea_night', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, idols: ['秦谷美铃'],
    issue: { id: 'slacking', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '睡前花茶', text: '刚泡了一壶洋甘菊茶，香气很好闻呢☕ 明天要是天晴，制作人要不要也偷个懒？呵呵，开玩笑的。' }],
  },
  {
    id: 'msz_temari_worry', channel: 'phone', category: 'snag', style: 'heroic', severity: 'minor', cooldown: 4, weight: 8, idols: ['秦谷美铃'],
    issue: { id: 'syngup_ghost', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '走廊偶遇', text: '刚才在走廊碰到小毬了，看起来又练到很晚……真是让人放心不下呢。制作人，你今晚有好好休息吗？' }],
  },
  {
    id: 'msz_solo_ambition', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['秦谷美铃'],
    issue: { id: 'solo_shell', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '睡前录音', text: '睡前又听了一遍自己的录音。一个人站上舞台的感觉……比想象中还要让人着迷呢。明天请继续指教，共犯先生。' }],
  },
  {
    id: 'msz_dinner_care', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['秦谷美铃'],
    issue: { id: 'overcare_distance', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '晚饭吃了吗', text: '制作人，回到公寓了吗？今晚有没有好好吃晚饭？如果太忙顾不上，哪天我直接去给你做也可以哦。' }],
  },
  {
    id: 'saki_menu_check', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 9, idols: ['花海咲季'],
    issue: { id: 'precocious_wall', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '明日训练表', text: '制作人！明天的训练和饮食表我又微调了一遍💪 睡眠时间也给你留足了，今晚不准熬夜，知道了吗！' }],
  },
  {
    id: 'saki_ume_rival', channel: 'phone', category: 'snag', style: 'heroic', severity: 'minor', cooldown: 4, weight: 8, idols: ['花海咲季'],
    issue: { id: 'sister_lie', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '佑芽的进步', text: '刚才帮佑芽按完摩回来。那家伙进步得真快啊……哼，不愧是我的妹妹！但明天我会练得更狠，绝对不会输的！' }],
  },
  {
    id: 'saki_stage_spark', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['花海咲季'],
    issue: { id: 'stage_edge', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '录像复盘', text: '睡前又复盘了一遍今天的录像。光是零失误还不够……明天我要把气势再拉满一档，制作人你可要好好看着！' }],
  },
  {
    id: 'saki_command_trust', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['花海咲季'],
    issue: { id: 'command_plea', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '明天准时集合', text: '制作人，还没睡吧？……没什么大事！就是确认一下你明天也会准时在教室等我。可别迟到了，晚安！' }],
  },
  {
    id: 'temari_diet_slip', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, idols: ['月村手毬'],
    issue: { id: 'cool_shell', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '饮食声明', text: '制作人，先声明一下，我今晚严格控制了饮食，绝对没有偷吃夜宵。……明天称重也没问题！晚安。' }],
  },
  {
    id: 'temari_overtrain_check', channel: 'phone', category: 'snag', style: 'heroic', severity: 'minor', cooldown: 4, weight: 8, idols: ['月村手毬'],
    issue: { id: 'burnout_drive', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '关于加练', text: '今天让你叫停训练，我其实还有点不甘心……不过嗓子确实比昨天舒服一点。明天加倍练回来，晚安。' }],
  },
  {
    id: 'temari_syngup_echo', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['月村手毬'],
    issue: { id: 'syngup_guilt', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '独自前行', text: '刚听完以前的歌。……现在不再觉得那么沉重了。明天也请看着我怎么用自己的声音站上顶点。' }],
  },
  {
    id: 'temari_call_check', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['月村手毬'],
    issue: { id: 'tsundere_wall', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '确认消息', text: '喂，制作人。怎么还没已读？……我才不是无聊找你聊天，只是确认一下明天的集合时间而已！晚安！' }],
  },
  {
    id: 'lilja_japanese_note', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, idols: ['葛城莉莉娅'],
    issue: { id: 'foreign_doubt', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '日语笔记', text: '前辈，我把今天教的要点都整理进笔记本了！那个……这条消息的日语没有说错吧？明天也请多多关照，晚安！' }],
  },
  {
    id: 'lilja_sumika_talk', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 8, idols: ['葛城莉莉娅'],
    issue: { id: 'sumika_promise', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '和清夏酱聊过', text: '刚才在宿舍和清夏酱聊了今天的练习！她说我最近表情明亮了许多……都是托了前辈的福呢！晚安✨' }],
  },
  {
    id: 'lilja_rest_promise', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['葛城莉莉娅'],
    issue: { id: 'overtrain_prove', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '乖乖休息报告', text: '前辈，向您报告！我今晚已经洗完澡准备睡觉了，绝对没有偷偷加练哦！明天用满满元气继续努力，晚安！' }],
  },
  {
    id: 'lilja_fika_thanks', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['葛城莉莉娅'],
    issue: { id: 'stage_fright', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '下次的茶点', text: '前辈，今天辛苦了！我最近在研究新的瑞典点心配方，等忙完这阵子，请一定要再和我一起喝茶哦！晚安☕' }],
  },
  {
    id: 'ume_no_lose_vow', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 9, idols: ['花海佑芽'],
    issue: { id: 'loser_habit', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '绝对不说输', text: '制作人先生！报告一下，今天我一次“我输了”都没说哦！……差点脱口而出的时候马上改成“才怪呢！”了！晚安！' }],
  },
  {
    id: 'ume_saki_massage', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 8, idols: ['花海佑芽'],
    issue: { id: 'late_bloomer', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '姐姐的按摩', text: '刚才姐姐帮我做了拉伸按摩还做了高蛋白晚饭！哼哼，等我用姐姐帮我养出来的最强体力赢过她，她一定会吓一跳吧！晚安～' }],
  },
  {
    id: 'ume_manga_recommend', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['花海佑芽'],
    issue: { id: 'sister_motive', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '健全漫画推荐', text: '制作人先生！我刚看完最新一卷超感人的健全恋爱漫画！下次休息日借给你看呀，不准再说它不健全哦！晚安♪' }],
  },
  {
    id: 'ume_morning_run', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['花海佑芽'],
    issue: { id: 'equal_rival_fear', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '明天一起冲刺', text: '制作人先生，明天早上要不要一起去公园晨跑呀？跟你并肩跑完步，好像不管多厉害的对手都不会害怕了呢！晚安！' }],
  },
  {
    id: 'hiro_hp_report', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, idols: ['筱泽广'],
    issue: { id: 'hp1_trial', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '生存汇报', text: '制作人，汇报一下。洗完澡后 HP 跌到了 0.5，不过已经顺利躺上床了。明天也会努力活到放学后的。晚安。' }],
  },
  {
    id: 'hiro_ssd_review', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 8, idols: ['筱泽广'],
    issue: { id: 'interest_void', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: 'SSD 感想', text: '今晚的养成餐依然难吃得极具哲学意义。……不过吃完之后觉得自己离“比上周更健康”又近了一毫米。晚安。' }],
  },
  {
    id: 'hiro_contract_check', channel: 'phone', category: 'snag', style: 'romance', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['筱泽广'],
    issue: { id: 'first_frustration', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '不甘心的记录', text: '制作人，睡前一直在想今天的不甘心。……虽然胸口有点痛，但这种感觉很真实。明天请继续给我安排难题。晚安。' }],
  },
  {
    id: 'hiro_cute_thought', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['筱泽广'],
    issue: { id: 'cute_from_zero', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '一个小问题', text: '制作人，刚才对着镜子练习了十秒微笑。……偶尔也请不要只把我当成训练对象看待哦。晚安。' }],
  },
  {
    id: 'china_running_cry', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, idols: ['仓本千奈'],
    issue: { id: 'last_place_shame', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '腿好酸呀老师', text: '呜幕……老师，今天的跑步练得我腿好酸呀💦 不过泡完澡贴了舒缓贴，明天绝对不会逃跑的！晚安，老师！' }],
  },
  {
    id: 'china_cover_pose', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 8, idols: ['仓本千奈'],
    issue: { id: 'cover_backlash', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '睡前练仪态', text: '老师！我睡前对着镜子练了半小时的笑容和挥手！一定要快点变厉害，让说老师坏话的人全都刮目相看！晚安！' }],
  },
  {
    id: 'china_grandpa_report', channel: 'phone', category: 'snag', style: 'romance', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['仓本千奈'],
    issue: { id: 'grandpa_deadline', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '向爷爷炫耀', text: '老师♪ 刚才在电话里跟爷爷狠狠夸了老师有多厉害！我绝对不会和老师分开的，明天也要一起加油哦！晚安！' }],
  },
  {
    id: 'china_only_teacher', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['仓本千奈'],
    issue: { id: 'stomachache_stage', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '只属于我的老师', text: '老师睡了吗？明天也要一直看着千奈哦♪ 毕竟老师是只属于我一个人的专属教官嘛♡ 晚安！' }],
  },
  {
    id: 'sena_eval_notes', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 9, idols: ['十王星南'],
    issue: { id: 'stagnant_star', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '制作人学习笔记', text: '前辈，我把你今天的训练思路全整理进笔记里了。虽然我的能力值还没见涨，但手感确实变了一点……明天继续验证吧♪ 晚安。' }],
  },
  {
    id: 'sena_tsubame_coffee', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 8, idols: ['十王星南'],
    issue: { id: 'perfect_shell', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '被燕笑话了', text: '刚才和燕一起喝黑咖啡，她把今天我出丑的事反复调侃了三遍……真是的！前辈，明天不准再安排奇怪的即兴企划了噢！晚安。' }],
  },
  {
    id: 'sena_crack_proud', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['十王星南'],
    issue: { id: 'clumsy_scout', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '后辈没有逃跑', text: '前辈！今天我和一年级的后辈聊天时，特意忍住没说“成为我的人吧”也没提零花钱——她居然笑着听我讲完了！呀吼，我做到啦♪ 晚安！' }],
  },
  {
    id: 'sena_producer_goal', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['十王星南'],
    issue: { id: 'outside_fear', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '未来的目标', text: '前辈睡了吗？其实每次看着你专心为“我的担当偶像十王星南”奔走的样子，我都觉得很不可思议……今后也请让我留在你身边学习一切吧。晚安。' }],
  },
  {
    id: 'sumika_hooky_tease', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, idols: ['紫云清夏'],
    issue: { id: 'lazy_armor', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '明天翘训吗？', text: 'Pっち♪ 明天要是天气好，要不要翘掉训练去喝限定的珍珠奶茶呀？……开玩笑的啦！我会乖乖准时到的，晚安～' }],
  },
  {
    id: 'sumika_knee_ok', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 8, idols: ['紫云清夏'],
    issue: { id: 'ballet_knee', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '膝盖状态汇报', text: '向 Pっち 汇报！洗完澡认真做了热敷和拉伸，膝盖完全没有不舒服哦♪ 谢谢你一直帮我把关停止线，晚安✨' }],
  },
  {
    id: 'sumika_lilja_chat', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['紫云清夏'],
    issue: { id: 'not_effort_type', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '和莉莉娅聊完', text: '刚和莉莉娅在宿舍聊起以前的瑞典时光～她说我最近练舞时眼里全是光呢♪ 我才不是什么努力家，只是约好了要和 P酱 一起变强嘛！晚安！' }],
  },
  {
    id: 'sumika_my_place', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['紫云清夏'],
    issue: { id: 'goodbye_ballet', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '最安心的地方', text: 'Pっち睡了吗？其实以前我总觉得随时放弃会比较轻松……可现在只要想到有你在，我就想一直跳下去。果然 P酱 身边才是我的容身之处哦♪ 晚安。' }],
  },
  {
    id: 'mao_dorm_patrol', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 9, idols: ['有村麻央'],
    issue: { id: 'prince_curse', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '宿舍巡查完毕', text: 'Producer，今晚的宿舍巡查全部结束了！后辈们也都乖乖睡下啦。明天我也会拿出王子的气势好好训练的，晚安！' }],
  },
  {
    id: 'mao_little_grumble', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 8, idols: ['有村麻央'],
    issue: { id: 'little_prince_taboo', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '关于那个称呼', text: '制作人，今晚又有后辈笑着叫我“小王子”了……真拿她们没办法。不过你夸我原本就很帅气那句话，我一直记在心里哦。晚安。' }],
  },
  {
    id: 'mao_cute_accept', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['有村麻央'],
    issue: { id: 'cute_denial', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '回看录像的发现', text: '睡前又看了一遍今天的回放……不得不承认，可爱和帅气并存的感觉意外地很有杀伤力呢！明天继续打磨，晚安，制作人！' }],
  },
  {
    id: 'mao_like_myself', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['有村麻央'],
    issue: { id: 'true_self_love', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '睡前的约定', text: '制作人，还没睡吧？谢谢你让我越来越喜欢现在的自己。……约好了哦，今后无论多高的墙，我们都要一起跨越！晚安✨' }],
  },
  {
    id: 'rinami_smile_practice', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, idols: ['姬崎莉波'],
    issue: { id: 'sister_stiff', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '放松的笑容', text: '制作人，听你的话今晚没有再对着镜子硬练笑容，而是泡了杯红茶放松了一下♪ 感觉明天能更自然地微笑了呢。晚安。' }],
  },
  {
    id: 'rinami_dinner_check', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 8, idols: ['姬崎莉波'],
    issue: { id: 'childhood_reunion', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '晚餐吃了吗？', text: '制作人，今晚有好好吃热乎乎的晚饭吗？要是不舒服或者累了，随时都可以向莉波姐姐撒娇哦♪ 晚安。' }],
  },
  {
    id: 'rinami_council_rest', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['姬崎莉波'],
    issue: { id: 'secretary_overwork', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '乖乖早睡报告', text: '制作人，今天把学生会的工作按时收尾了，没有偷偷熬夜加班哦♪ 学会依靠制作人以后，整个人轻松了好多呢。晚安！' }],
  },
  {
    id: 'rinami_moon_view', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['姬崎莉波'],
    issue: { id: 'morning_star_vow', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '窗外的月色', text: '刚才推开窗看了一眼，今晚的月色真美呢✨ 制作人，等我一步步成为启明星的那天，请一定要听我亲口说出真正的心意哦。晚安。' }],
  },
  {
    id: 'tsubame_rank_drive', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 9, idols: ['雨夜燕'],
    issue: { id: 'second_place_scar', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 5 },
    variants: [{ title: '明日加训计划', text: '制作人，今天的录像我逐帧分析完了。距离顶点还差一点锐度，明天早上六点准时 One Two 开始！可别起不来，晚安。' }],
  },
  {
    id: 'tsubame_sena_goods', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 4, weight: 8, idols: ['雨夜燕'],
    issue: { id: 'not_partner_rival', stages: ['hidden', 'unlocked', 'revealed', 'improving'], boost: 8 },
    variants: [{ title: '并非搭档声明', text: '刚帮星南核对完明天的议程。重申一遍，我才不是她的搭档，是竞争对手！……顺便，你明天也别太拼命，注意休息。晚安。' }],
  },
  {
    id: 'tsubame_anime_hype', channel: 'phone', category: 'warm', style: 'romance', severity: 'minor', cooldown: 6, once: true, weight: 12, idols: ['雨夜燕'],
    issue: { id: 'secret_otaku', stages: ['improving', 'resolved', 'settled'] },
    variants: [{ title: '秘密感想', text: '制作人……《隐匿之血》最新话实在太燃了，忍不住想找人说一句。绝不许把这件事记进学生会记录里！晚安！' }],
  },
  {
    id: 'tsubame_oath_check', channel: 'phone', category: 'warm', style: 'heroic', severity: 'minor', cooldown: 4, weight: 9, minTrust: 30, idols: ['雨夜燕'],
    issue: { id: 'surpass_vow', stages: ['hidden', 'unlocked', 'revealed', 'improving', 'resolved', 'settled'], boost: 6 },
    variants: [{ title: '超越的誓言', text: '睡了吗，制作人？刚才又去了一趟展望台。毕业前超越十王星南这个誓言，我绝不会食言——你也给我一直陪到最后吧。晚安。' }],
  },
  {
    id: 'exam_nerves', channel: 'phone', category: 'snag', style: 'romance', severity: 'minor', days: [5, 5], weight: 30,
    variants: [{
      title: '考试前一晚',
      text: '明天就是期中考试了……制作人，我好紧张。啊，不过我会加油的！晚安！',
      idolText: {
        秦谷美铃: '明天就是期中考试了呢。制作人该不会比我还紧张吧？别太勉强自己，早点睡哦。',
        花海咲季: '明天就是期中考试了！哼哼，入学第一的花海咲季怎么可能失手？你只要在台下看着我拿下第一就行了！晚安！',
        月村手毬: '明天是期中考试。……我才没有紧张，也没有在彩排前偷偷加练。你明天准时到场就行，晚安。',
        葛城莉莉娅: '前辈……明天就是期中考试了，我有点十分恐慌💦 但是想到前辈一直陪我练到这里，我会深呼吸全力以赴的！晚安！',
        花海佑芽: '制作人先生！明天就是期中考试啦！虽然有点心跳加速，但从最后一名一口气逆袭才最带感嘛！看着我拿下好成绩吧，晚安🔥',
        筱泽广: '明天就是期中考试了。按照客观数据，胜算依然很低……呵呵，所以才令人期待呢。明天见，制作人。',
        仓本千奈: '哈哇哇……老师，明天就是期中考试了，人家好紧张呀💦 但是为了不辜负老师的鞭策，我一定会全力以赴的！晚安，老师！',
        十王星南: '明天就是期中考试了。呵呵，对一等星而言可没有退路哦？就让全校看看打破外壳后的十王星南吧。前辈，明天见，晚安。',
        紫云清夏: '明天就是期中考试啦 Pっち♪ 虽然心跳有点快，但有你在台下看着我，肯定没问题的！明天一起大放异彩吧，晚安✨',
        有村麻央: '明天就是期中考试了，Producer。我会以既可爱又帅气的王子姿态堂堂正正迎战的，看着我的表现吧！晚安。',
        姬崎莉波: '制作人，明天就是期中考试了呢♪ 稍微有点紧张，但一想到你在身边就安心多了。今晚早点睡，明天一起加油吧，晚安。',
        雨夜燕: '明天是期中考试。……我绝不允许自己再次排在第二名。制作人，明天准时到场见证吧！晚安。',
      },
    }],
  },
  {
    id: 'cant_sleep', channel: 'phone', category: 'snag', style: 'romance', severity: 'minor', days: [9, 9], weight: 30,
    variants: [{
      title: '睡不着',
      text: '睡不着……制作人，明天我真的可以吗？……不用回也可以的！就是想跟谁说一下。',
      idolText: {
        秦谷美铃: '夜风很舒服，稍微有点睡不着呢。明天就是 First Live 了……制作人，可要一直看着我哦。',
        花海咲季: '明天就是 First Live 了……心跳快得有点睡不着。不准安慰我！只要记住明天我一定会赢就够了！',
        月村手毬: '……有点睡不着。明天就是 First Live 了，你给我做好觉悟，好好见证我带着这双翅膀飞到顶点。晚安。',
        葛城莉莉娅: '前辈，对不起这么晚发消息……明天就是 First Live 了，我紧张得有点睡不着。但是，我一定会把全部心意唱给清夏酱和大家听的！晚安，前辈。',
        花海佑芽: '制作人先生，明天就是 First Live 了……兴奋又紧张得睡不着呀！请给我五秒钟深呼吸……呼——哈——！明天一定彻底回应你的期待，晚安！',
        筱泽广: '制作人，明天就是 First Live 的赌局了。有点睡不着……但心里非常平静。好伙伴，明天我们一起享受困境吧。晚安。',
        仓本千奈: '呜……老师，明天就是 First Live 了，紧张得肚子咕噜咕噜响睡不着呀！但是明天本小姐一定会向爷爷狠狠炫耀老师的成果的！晚安，老师！',
        十王星南: '前辈，明天就是人生中最重要的赌局了……说不紧张是骗人的，有点睡不着呢。明天上场前，别让我哭哦？晚安，我的制作人。',
        紫云清夏: 'Pっち，明天就是 First Live 了，兴奋得有点睡不着啦♪ 告别过去之后，明天我一定会毫无顾虑地展翅起舞的！晚安，最喜欢 P酱 了✨',
        有村麻央: '制作人，明天就是 First Live 了，果然有点失眠呢……不过听到你的声音就安心了。明天我会作为无敌的小王子闪耀全场的！晚安。',
        姬崎莉波: '制作人，明天就是 First Live 了呢……望了会儿窗外的月亮，有点睡不着。大家的姐姐绝不会退缩，明天请一直看着我哦♪ 晚安。',
        雨夜燕: '……明天就是 First Live 了，脑子里一直在过动作睡不着。哼，别小看我，明天我会把一切不甘全化成舞台上的光芒！晚安，制作人。',
      },
    }],
  },
]);
