/**
 * 偶像课题数据：偶像在这一阶段身上的问题。可以直接改这里的措辞。
 *
 * 每个课题：
 * - title / symptom：课题卡上的名字和「她表现出了什么」（不写解法）。
 * - unlock：什么时候可以暴露。day = 到这一天自动解锁；event = 某个行为发生时解锁（先到先算）。
 *     event 可以是 training（第一次上课或训练）、commission（第一次完成委托）、exam（期中考试结束）。
 * - fallback：解锁后 AI 一直没写出来时，什么时候由前端补一段戏。
 *     after_action = 解锁它的行为一结束就演（比如第一次训练后）；night = 当天夜晚；next_night = 第二天夜晚。
 * - target：解决需要几次进展。
 * - reveal：交给 AI 的暴露提示（怎么在剧情里自然流露）。
 * - resolveHint：什么样的做法算真正触到了这个问题（给 AI 判断进展用）。
 * - states：四档状态的表现提示。revealed = 暴露未解决；improving = 好转中；
 *     resolved = 刚解决（还会偶尔反复）；settled = 解决两天以后。
 * - signals：游戏里的实际行为也算进展（最多算到差一步，最后一步要靠剧情）。键是信号名，值是写进记录的一句话。
 * - fallbackScene：AI 补写失败时的模板演出。who = idol / narrator / producer。
 */

export const IDOL_ISSUE_PACKS = Object.freeze({
  藤田琴音: Object.freeze([
    Object.freeze({
      id: 'confidence',
      title: '不相信自己',
      symptom: '被夸就推开，总说"明明有比我更好的人"，失败时第一反应是怪自己没天分。',
      unlock: Object.freeze({ day: 1 }),
      fallback: 'next_night',
      target: 3,
      reveal: '在被评价、被拿来和别人比较、或者被夸奖的时候，让她下意识地推开：嘴上开玩笑或逞强，话里却透出"我其实不行吧""一定是有更好的人"。不要让她直接说"我没自信"。',
      resolveHint: '具体地肯定她（指出她真实做到的事，而不是空泛地说可爱）、用事实反驳她的自我否定、让她自己体会到"我做到了"。只是随口夸一句不算。',
      states: Object.freeze({
        revealed: '她不相信自己的能力：被夸时下意识推开或转移话题，失败时第一反应是怪自己没天分，总觉得"明明有比我更好的人"。在被评价、被比较的时候体现。',
        improving: '她还是会自我怀疑，但被夸时会愣一下，然后嘴硬地收下；偶尔会想起制作人那时对她说的话。',
        resolved: '她开始慢慢相信自己：被夸时会得意地说"那当然啦～"，遇到挫折会说"再来一次"。刚解决不久，遇到大场面时还会闪过一丝不安，但会自己说服自己。',
        settled: '她已经能坦然接受夸奖，也会主动说出"我能做到"。自信是她努力换来的，偶尔会拿当初的自己开玩笑。',
      }),
      signals: Object.freeze({}),
      fallbackScene: Object.freeze([
        Object.freeze({ who: 'narrator', zh: '夜里，手机亮了一下。是琴音发来的消息。' }),
        Object.freeze({ who: 'idol', zh: '制作人，今天谢谢你啦。……不过说真的，你干嘛选我啊？班上明明有更厉害的孩子。', ja: 'プロデューサー、今日はありがと。……でもさ、なんで私なんですか？ クラスにはもっとすごい子がいるのに。' }),
        Object.freeze({ who: 'idol', zh: '啊，当我没说！我可是世界第一可爱的偶像嘛，哈哈……晚安！', ja: 'あ、今のナシ！ 私、世界一かわいいアイドルですもんね、あはは……おやすみなさい！' }),
      ]),
    }),
    Object.freeze({
      id: 'overwork',
      title: '透支身体',
      symptom: '黑眼圈、脸色发白，带着疲惫硬撑，训练里差点站不稳也说"没事"。',
      unlock: Object.freeze({ event: 'training', day: 3 }),
      fallback: 'after_action',
      target: 3,
      reveal: '让她的疲惫从细节里露出来：打哈欠、黑眼圈、动作慢半拍、差点站不稳、手机里排满了打工。被问起时笑着说"没事没事"。不要让她自己承认透支。',
      resolveHint: '让她真正停下来休息（请假、减少训练和打工）、照顾她的身体、让她明白休息也是偶像工作的一部分。只是嘴上说"注意身体"不算。',
      states: Object.freeze({
        revealed: '她在透支身体：睡眠不足、带着疲惫硬撑，被关心时笑着说"没事没事"，空下来就想着去打工。在训练、熬夜、谈到打工时体现。',
        improving: '她开始愿意休息，但还是会心虚地偷偷多干一点，被发现时会找借口；气色比之前好了一些。',
        resolved: '她学会了照顾自己：会说"今天先到这里，明天才能做得更好"，也会提醒制作人别太累。刚解决不久，忙起来时偶尔还会忘记，但会马上收住。',
        settled: '她的作息稳定下来，精神很好，会把休息当成工作的一部分来安排，还会拿以前硬撑的自己开玩笑。',
      }),
      signals: Object.freeze({
        rest: '这一天没有安排训练，让她好好休息了',
      }),
      fallbackScene: Object.freeze([
        Object.freeze({ who: 'narrator', zh: '训练结束了。琴音扶着墙，深深吸了一口气。' }),
        Object.freeze({ who: 'idol', zh: '哈……没事没事！就是有点没睡够啦。晚上还有打工，我先走一步——', ja: 'はぁ……大丈夫大丈夫！ ちょっと寝不足なだけですって。夜もバイトあるんで、お先に——' }),
        Object.freeze({ who: 'narrator', zh: '她转身的时候，脚下踉跄了一下。' }),
      ]),
    }),
    Object.freeze({
      id: 'money',
      title: '被钱追着跑',
      symptom: '偷偷把打工排满，一谈到钱眼睛就亮，偶像的事反而往后放。',
      unlock: Object.freeze({ event: 'commission', day: 3 }),
      fallback: 'next_night',
      target: 3,
      reveal: '让她对钱的执着自然露出来：算出场费、问报酬、听到有钱拿就两眼放光、把打工排在练习前面。可以带点搞笑，但也透出一点她不得不这样的味道。不要说出她家里的具体原因。',
      resolveHint: '帮她找到和偶像活动相关、又能赚钱的工作；让她看到偶像本身就是出路；理解并接住她对钱的焦虑，而不是责备她贪财。',
      states: Object.freeze({
        revealed: '她被钱追着跑：一谈到钱就两眼放光，偷偷排满打工，常把"能赚多少"挂在嘴边，偶像的事反而往后放。背后有她不愿多说的理由。',
        improving: '她还是很在意钱，但开始觉得偶像的工作也能撑起生活；打工排得没那么满了，说到钱时会看制作人的反应。',
        resolved: '她把力气放回偶像上：会说"等我红了就不用愁了"，对钱的执着变成了前进的动力。刚解决不久，看到高时薪的打工还会动心，但会笑着放下。',
        settled: '她对未来有了底气，谈到钱时轻松多了，会把赚到的出场费骄傲地拿出来说。',
      }),
      signals: Object.freeze({
        commission: '接了一份和偶像有关的工作，让她靠偶像活动拿到了报酬',
      }),
      fallbackScene: Object.freeze([
        Object.freeze({ who: 'narrator', zh: '夜里，琴音发来一张截图：密密麻麻的打工排班表。' }),
        Object.freeze({ who: 'idol', zh: '制作人你看！下周我排了五个班，时薪超高的那种～这样这个月就稳了！', ja: 'プロデューサー見て！ 来週はシフト五つ入れましたよ、時給めっちゃいいやつ～これで今月は安泰です！' }),
        Object.freeze({ who: 'idol', zh: '……课的话，挤一挤总会有时间的啦。', ja: '……レッスンは、まあ、なんとか時間作りますって。' }),
      ]),
    }),
    Object.freeze({
      id: 'meaning',
      title: '看不到眼前的意义',
      symptom: '抱怨"干的全是体力活，我真的是偶像吗"，对眼前的工作提不起劲。',
      unlock: Object.freeze({ day: 4 }),
      fallback: 'next_night',
      target: 3,
      reveal: '在她做杂事、体力活、或者看到别的偶像风光时，让她嘟囔"我到底是不是偶像啊"，对眼前的工作提不起劲，觉得离舞台太远。',
      resolveHint: '让她看到这些经历和舞台的联系（体力、人缘、经验）；陪她一起做、肯定她在其中的成长；让她自己发现收获。',
      states: Object.freeze({
        revealed: '她看不到眼前的意义：抱怨干的全是体力活、离舞台太远，对杂事提不起劲，会羡慕已经站上舞台的人。',
        improving: '她嘴上还会抱怨，但开始注意到这些经历带来的东西，比如体力变好了、认识了帮忙的学姐。',
        resolved: '她明白一步步的积累都通往舞台：会说"这也是修行嘛"，做杂事时也认真。刚解决不久，累的时候还会嘟囔一句，但很快打起精神。',
        settled: '她把每段经历都当成养分，会主动说起某次打工或杂事教会了她什么。',
      }),
      signals: Object.freeze({}),
      fallbackScene: Object.freeze([
        Object.freeze({ who: 'narrator', zh: '傍晚，琴音瘫坐在长椅上，揉着酸痛的胳膊。' }),
        Object.freeze({ who: 'idol', zh: '搬箱子、打扫、发传单……制作人，我真的是偶像吗？感觉离舞台越来越远了。', ja: '箱運び、掃除、チラシ配り……プロデューサー、私ほんとにアイドルなんですか？ ステージがどんどん遠くなってる気がします。' }),
      ]),
    }),
    Object.freeze({
      id: 'singing',
      title: '唱歌是心病',
      symptom: '考试评语戳中了弱点，嘴上逞强，私下躲着一个人练唱。',
      unlock: Object.freeze({ event: 'exam' }),
      fallback: 'night',
      target: 3,
      reveal: '让她对唱歌的心结露出来：一提到唱歌就岔开话题或自嘲、想起被说"唱得难听"的往事、偷偷一个人练。嘴上逞强，不要让她坦白害怕。',
      resolveHint: '陪她练习、指出具体的进步、让她明白心意能传达给观众、在她身边看着她。只是说"你唱得很好"不算。',
      states: Object.freeze({
        revealed: '唱歌是她的心病：被说了好几年唱得难听，一提到唱歌就岔开话题或自嘲，嘴上逞强，私下一个人偷偷练。',
        improving: '她还是怕唱歌，但愿意在制作人面前唱给他听了，唱完会紧张地问"刚才怎么样"。',
        resolved: '她开始享受唱歌：会说"我的心意一定能传达出去"，练习时会哼着歌。刚解决不久，在人前开口前还会深呼吸一下。',
        settled: '她唱歌时很放松，会主动提出想挑战新的歌，也会提起当初那个怕唱歌的自己。',
      }),
      signals: Object.freeze({
        training_vo: '陪她上了声乐课',
      }),
      fallbackScene: Object.freeze([
        Object.freeze({ who: 'narrator', zh: '夜里经过声乐练习室，门缝里漏出一点歌声，断断续续的。' }),
        Object.freeze({ who: 'idol', zh: '……啊！制作人！你、你什么时候在的？刚才那个不算，我只是在清嗓子而已！', ja: '……わっ！ プロデューサー！ い、いつからいたんですか？ 今のはナシ、喉の調子見てただけですから！' }),
      ]),
    }),
    Object.freeze({
      id: 'stage',
      title: '怕站上舞台',
      symptom: '公演前夜睡不着，说起观众时声音发紧，反复确认"要是失败了怎么办"。',
      unlock: Object.freeze({ day: 9 }),
      fallback: 'night',
      target: 2,
      reveal: '公演临近，让她的紧张从细节里露出来：坐立不安、反复确认流程、说起观众时声音发紧、开玩笑掩饰不安。不要让她直接说"我害怕"。',
      resolveHint: '陪在她身边、和她一起回顾这些天的努力、给她一个具体的约定或依靠（比如"我会在最近的地方看着你"）。',
      states: Object.freeze({
        revealed: '她怕站上舞台：坐立不安，反复确认流程，说起观众时声音发紧，用玩笑掩饰"要是失败了怎么办"的不安。',
        improving: '她还是紧张，但会把不安说出口了，会抓着制作人的袖子说"你要一直看着我哦"。',
        resolved: '她把紧张变成了期待：会说"大家一定会喜欢上我的"。临上场时手还会抖一下，但眼神很坚定。',
        settled: '她期待着站上舞台，会和制作人约好演出后要做什么。',
      }),
      signals: Object.freeze({}),
      fallbackScene: Object.freeze([
        Object.freeze({ who: 'narrator', zh: '公演前夜，宿舍楼的灯一盏盏熄了。琴音发来消息。' }),
        Object.freeze({ who: 'idol', zh: '制作人，你睡了吗？……我把流程又过了三遍。要是明天台下一个人都不看我，怎么办啊。哈哈，开玩笑的！', ja: 'プロデューサー、もう寝ました？ ……段取り、三回も確認しちゃいました。明日、誰も私のこと見てなかったらどうしよう。なーんて、冗談です！' }),
      ]),
    }),
  ]),
});

export function issuePackFor(idolId) {
  return IDOL_ISSUE_PACKS[String(idolId || '').trim()] || [];
}
