/**
 * 训练成长线数据：Vo / Da / Vi 各一条，从基础到进阶。可以直接改这里的措辞。
 *
 * 每个成长点分两步：
 * - 学到（learn）：上课时老师教会她这个点，她能做出来但还不稳。
 * - 练熟（master）：个人训练时把学到的点练到身体记住。
 *
 * 字段：
 * - title：成长点的名字，会出现在成长卡和手账上。
 * - learn：上课时老师怎么教、她要学会什么（交给 AI 的情景）。
 * - practice：个人训练时怎么练（交给 AI 的情景）。
 * - sign：练熟以后看得见的样子。下一次训练开场、考试和公演里会让它体现出来。
 * - fallback：AI 没写成时的模板台词，learn / master 各一套。{idol} 会换成偶像的简称。
 *
 * IDOL_TRACK_NOTES：可以给某个偶像的某个成长点补一句她特有的难点，写进提示词。
 * ISSUE_TRAINING_LINKS：偶像课题会卡在哪些训练上（没写的课题三项训练都会卡）。
 * PRACTICE_METHODS：每次训练随机挑一种练法，让同一个成长点每次练得不一样。
 */

const line = (who, zh, ja = '') => Object.freeze({ who, zh, ja });

export const ATTRIBUTE_LABELS = Object.freeze({ Vo: '声乐', Da: '舞蹈', Vi: '表现' });

export const GROWTH_TRACKS = Object.freeze({
  Vo: Object.freeze([
    Object.freeze({
      id: 'vo_breath',
      title: '稳住气息',
      learn: '老师让她平躺在地上，手放在肚子上，体会吸气时腹部鼓起来；再站起来用同样的方式吸气、慢慢吐出一个长长的 "s" 音。',
      practice: '一个人反复练腹式呼吸，边吐气边数拍子，从八拍拉到十六拍；唱一句就停下来检查肩膀有没有耸起来。',
      sign: '唱长句时肩膀不再往上耸，句尾不会突然断气。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '声乐课。老师让{idol}平躺在地板上，把手放在肚子上。'),
          line('idol', '吸气的时候肚子鼓起来……啊，真的鼓起来了！原来平时我都是用肩膀在吸气吗？', '吸う時にお腹が膨らむ……あ、ほんとに膨らんだ！ 今まで肩で吸ってたってことですか？'),
          line('narrator', '站起来再试的时候，吐气的 "s" 音比刚才长了一截。'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}对着镜子吐气，一拍一拍地数。数到十六拍时，她的肩膀一直没有动。'),
          line('idol', '十五、十六……！制作人，看到了吗？一口气撑完了！', '十五、十六……！ プロデューサー、見ました？ 一息でいけました！'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vo_long',
      title: '长音不抖',
      learn: '老师弹一个音让她拉长，指出她的长音尾巴在抖；教她把气息想成一条细细的线，平稳地往前送。',
      practice: '对着手机录音，拉长音再回放，听哪里开始抖；一遍遍把抖的位置往后推。',
      sign: '长音能平稳地拉到最后，尾音收得干净。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师按下一个琴键。{idol}跟着拉长音，拉到一半，声音开始发抖。'),
          line('idol', '把气想成一条细线往前送……细线、细线……！', '息を細い糸みたいに前へ……細い糸、細い糸……！'),
          line('narrator', '第三次，那个音在抖之前多撑了两拍。'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}把手机放在谱架上，录下自己的长音，再按下回放。'),
          line('idol', '……抖的地方比昨天往后了。再来一遍，这次要撑到最后！', '……震えるところ、昨日より後ろになってる。もう一回、今度は最後までいく！'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vo_diction',
      title: '咬字清楚',
      learn: '老师让她咬着笔念歌词，再拿掉笔唱一遍；指出她唱快了以后字会糊在一起。',
      practice: '把歌词一句一句放慢念出来，再逐渐加速，快的段落单独抠。',
      sign: '唱快段落时每个字都能听清，歌词的意思传得出去。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师递给{idol}一支笔，让她咬着笔把歌词念一遍。'),
          line('idol', '唔唔……这、这样念好累！……咦，拿掉笔以后，字一下子清楚了？', 'んむむ……こ、これ疲れる！……あれ、ペン外したら、言葉がはっきりした？'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}把最快的那一段拆开，一句一句慢慢念，再一点点加快。'),
          line('idol', '这一段以前总是糊成一团……现在每个字都在了！', 'ここ、前はいつもぐちゃっとしてたのに……今は一文字ずつちゃんとある！'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vo_high',
      title: '高音放开',
      learn: '老师发现她唱到高音会缩脖子、往上够；教她把高音想成往下放、往远处抛，喉咙保持打开。',
      practice: '用滑音从低往高爬，到卡住的地方停下来放松再试；对着窗外远处的一个点唱。',
      sign: '高音不再挤着往上够，声音能往远处送出去。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '唱到副歌的高音，{idol}的脖子又不自觉地伸了出去。'),
          line('idol', '往下放、往远处抛……？听起来好奇怪，不过我试试——', '下に置いて、遠くへ投げる……？ 変な感じですけど、やってみます——'),
          line('narrator', '那一声高音没有挤上去，而是轻轻落在了练习室的另一头。'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}盯着窗外远处的一棵树，一遍遍从低音滑上去。'),
          line('idol', '……没有卡住！刚才那个音，是不是飞出去了？', '……詰まらなかった！ 今の音、遠くまで飛びましたよね？'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vo_emotion',
      title: '把情绪唱进去',
      learn: '老师让她先把歌词当成一段话讲给某个人听，再唱；指出技巧够了，但声音里还没有她自己的心情。',
      practice: '一句一句想清楚这句是唱给谁、想说什么，再唱；同一句换三种心情唱给制作人听。',
      sign: '唱歌时表情和声音一起动，听的人能感觉到她想说的话。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师合上琴盖，让{idol}先不要唱，把这段歌词当成一段话说出来。'),
          line('idol', '唱给某个人听……如果是唱给制作人的话……', '誰かに向けて……プロデューサーに向けて歌うなら……'),
          line('narrator', '再开口时，同一句歌词听起来不一样了。'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}把同一句歌词换着心情唱了三遍：开心的、不甘心的、温柔的。'),
          line('idol', '制作人，哪一个最像"我"？……嘿嘿，我也觉得是最后那个。', 'プロデューサー、どれが一番"私"っぽかったですか？……えへへ、私も最後のだと思います。'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vo_audience',
      title: '唱给观众听',
      learn: '老师让她面向空着的座位唱，眼睛一排排看过去；告诉她唱歌不是考试，是把声音交到每个人手里。',
      practice: '在空教室里摆几把椅子当观众，边唱边看向不同的位置，练习在看着人的时候声音不变。',
      sign: '看着观众唱也不会走音，声音像是在对每个人说话。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师让{idol}面向空着的座位，一排一排看过去再唱。'),
          line('idol', '看着座位唱……好像真的有人坐在那里一样。', '客席を見ながら……ほんとに誰か座ってるみたい。'),
        ]),
        master: Object.freeze([
          line('narrator', '空教室里摆着几把椅子。{idol}一边唱，一边把目光交给每一把椅子。'),
          line('idol', '看着人唱的时候，声音也没有晃了。……正式登台那天，也要这样！', '人を見て歌っても、声がぶれなくなった。……本番の日も、こうやって！'),
        ]),
      }),
    }),
  ]),
  Da: Object.freeze([
    Object.freeze({
      id: 'da_rhythm',
      title: '踩准节拍',
      learn: '老师打开节拍器，让她先只用脚踩拍子，再加上拍手；指出她一紧张就会抢拍。',
      practice: '跟着节拍器原地踏步、踏点，慢速到快速，每次只加五个 BPM。',
      sign: '跳的时候身体自己跟着拍子走，不再抢拍。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '舞蹈课。节拍器嗒、嗒地响着，{idol}的脚步总比它快半拍。'),
          line('idol', '一紧张就抢拍……被说中了。那就先只踩拍子！嗒、嗒、嗒——', '緊張すると走っちゃう……図星です。じゃあまず足だけ！ タン、タン、タン——'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}把节拍器调快五格，又调快五格。脚步一直稳稳地落在拍子上。'),
          line('idol', '感觉拍子跑进身体里了！不用数也知道下一拍在哪。', 'リズムが体に入ってきた感じ！ 数えなくても次の拍がわかる。'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'da_core',
      title: '核心收紧',
      learn: '老师让她单脚站着做转身，晃得厉害；教她把肚脐往后背收，身体像一根轴。',
      practice: '平板支撑和单脚站立交替做，再在收紧核心的状态下慢慢转圈。',
      sign: '转身和停顿时身体稳稳的，动作收得住。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '单脚转身。{idol}转到一半，整个人歪了出去。'),
          line('idol', '肚脐往后背收……像一根轴……哇，这次没有歪！', 'おへそを背中に……軸みたいに……わ、今度は崩れなかった！'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}咬着牙撑完一组平板支撑，起身直接转了一圈，稳稳停住。'),
          line('idol', '停住了！以前转完总要晃两下的。', '止まれた！ 前は回った後に絶対ふらついてたのに。'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'da_lines',
      title: '动作做到指尖',
      learn: '老师让她看录像：手臂伸出去了，指尖却是软的；教她每个动作都要延伸到指尖、停在最远的地方。',
      practice: '对着镜子把每个造型定住三秒，检查手指、手腕和视线有没有到位。',
      sign: '动作的线条干净漂亮，定格时从指尖到视线都在一条线上。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师按下暂停。画面里，{idol}的手臂伸出去了，指尖却软软地垂着。'),
          line('idol', '原来我的手指一直在偷懒啊……延伸到指尖、停在最远的地方——', '私の指、ずっとサボってたんだ……指先まで伸ばして、一番遠くで止める——'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}对着镜子定住一个造型，在心里数三秒。指尖一直绷到了最后。'),
          line('idol', '你看你看！镜子里的我，看起来比昨天高了一点吧？', '見て見て！ 鏡の私、昨日よりちょっと背が高く見えません？'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'da_stamina',
      title: '跳完整曲不掉速',
      learn: '老师让她完整跳一遍，后半段明显变慢；教她在前半段留力、利用动作之间的空隙换气。',
      practice: '一口气跳完整曲，再录像看哪里开始掉速，把那一段单独加练。',
      sign: '跳到最后一段动作也不会变小，呼吸跟得上。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '完整跳了一遍。最后一段，{idol}的动作明显小了下去。'),
          line('idol', '哈、哈……前面留力，在空隙里换气……我前面太拼了吗？', 'はぁ、はぁ……前半は力を残して、隙間で息継ぎ……前半、飛ばしすぎでした？'),
        ]),
        master: Object.freeze([
          line('narrator', '又一遍完整曲。{idol}跳到最后一个八拍，动作还是和开头一样大。'),
          line('idol', '……跳完了，而且还能喘上气！制作人，我是不是变强了？', '……踊りきった、しかもまだ息ができる！ プロデューサー、私、強くなりました？'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'da_dynamics',
      title: '动作有强弱',
      learn: '老师说她每个动作都一样用力，看起来很平；教她分清重拍和轻拍，重的地方砸下去，轻的地方像羽毛。',
      practice: '同一段舞先全部轻轻跳、再全部用力跳，最后按强弱标记混着跳。',
      sign: '舞蹈有了起伏，重拍的动作特别有冲击力。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师说{idol}的动作每一下都一样用力，看起来太平了。'),
          line('idol', '重的地方砸下去，轻的地方像羽毛……那这里是羽毛，这里——砸！', '重いところは叩きつけて、軽いところは羽みたいに……ここは羽、ここは——ドン！'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}在乐谱上画满了记号，一轻一重地跳完这一段。'),
          line('idol', '同样的动作，加了强弱就完全不一样了！好好玩！', '同じ振りなのに、強弱つけたら全然違う！ 楽しい！'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'da_freedom',
      title: '跳出自己的风格',
      learn: '老师让她不看镜子、闭上眼睛跟着音乐动；告诉她动作记住以后，要让身体自己去享受。',
      practice: '把镜子遮起来跳，再即兴改一个小动作，加进自己觉得最"像自己"的感觉。',
      sign: '跳舞时带着笑，动作里有她自己的小习惯和个性。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师拉上了镜子前的帘子，让{idol}闭上眼睛跟着音乐动。'),
          line('idol', '看不到自己好不安……啊，可是，好像比平时更开心一点？', '自分が見えないの不安……あ、でも、いつもよりちょっと楽しいかも？'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}在副歌里偷偷加了一个小小的转身，跳完自己先笑了出来。'),
          line('idol', '这个转身是我自己加的！很有我的感觉吧？', 'このターン、自分で足したんです！ 私っぽいでしょ？'),
        ]),
      }),
    }),
  ]),
  Vi: Object.freeze([
    Object.freeze({
      id: 'vi_smile',
      title: '自然的笑容',
      learn: '老师让她对着镜子笑，指出她的笑只有嘴角在动；教她先想一件真正开心的事，让眼睛先笑。',
      practice: '对着镜子想不同的开心回忆，拍照比较哪一张是"真的在笑"。',
      sign: '笑的时候眼睛也在笑，看起来是真的开心。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '表现课。老师让{idol}对着镜子笑一个。'),
          line('idol', '只有嘴角在动……？那、想一件真正开心的事——比如发工资那天！', '口だけ笑ってる……？ じゃ、本当に嬉しいこと——たとえば給料日！'),
          line('narrator', '镜子里的笑容一下子亮了。'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}翻着手机里的照片，一张一张比较自己的笑脸。'),
          line('idol', '这张！这张是真的在笑。……拍的时候，我正好在想制作人说的话。', 'これ！ これは本当に笑ってる。……撮った時、ちょうどプロデューサーの言葉思い出してたんです。'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vi_eyes',
      title: '用眼神说话',
      learn: '老师让她不说话、只用眼神表达"开心""不甘心""拜托了"；指出她的眼神容易飘走。',
      practice: '对着镜头练定点眼神，一句台词配一个眼神，录下来看有没有飘。',
      sign: '眼神稳稳地看向镜头或观众，不说话也能传达心情。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师说出一个词，{idol}只能用眼神回答。'),
          line('idol', '"拜托了"……这样？……啊，眼睛又飘走了。再来！', '"お願い"……こう？……あ、また目が泳いだ。もう一回！'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}对着手机镜头，一句台词配一个眼神，录完一条又一条。'),
          line('idol', '回放里我的眼睛一直看着镜头……有点被自己吓到了。', '再生したら、ずっとカメラ見てる……ちょっと自分にびっくりしました。'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vi_posture',
      title: '站姿和走位',
      learn: '老师让她走一趟台步，指出她低头、驼背；教她头顶像被线吊着，走到定点再转身。',
      practice: '在地上贴胶带当定点，一遍遍走位、停、转身，检查每次停的位置和姿势。',
      sign: '走路和站定都很挺拔，站在台上就有存在感。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '{idol}走了一趟台步。老师说，她一直在看地板。'),
          line('idol', '头顶像被线吊着……抬头、挺胸、走到定点——转身！', '頭のてっぺんを糸で吊られてる感じ……顔上げて、胸張って、バミリまで——ターン！'),
        ]),
        master: Object.freeze([
          line('narrator', '地上贴着几段胶带。{idol}每一次都正好停在胶带上，转身时下巴微微抬起。'),
          line('idol', '每次都停准了！站在这里，感觉自己有点像个偶像了。', '毎回ぴったり止まれた！ ここに立つと、ちょっとアイドルっぽいかも。'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vi_camera',
      title: '找到镜头',
      learn: '老师拿手机当摄像机绕着她走，教她在动作里随时找到镜头、在最好看的角度停一下。',
      practice: '让手机录像放在不同位置，边跳边找镜头，回放检查有没有错过。',
      sign: '跳舞或唱歌时总能在好的时机看向镜头，留下好看的画面。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师举着手机绕着{idol}走。她转来转去，总是找不到镜头在哪。'),
          line('idol', '在动作里找镜头、在最好看的角度停一下……这里！', '動きの中でカメラを探して、一番いい角度で止まる……ここ！'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}把手机放在教室角落，跳完一段再回放。每个关键动作，她都看着镜头。'),
          line('idol', '一次都没错过！这个视频，可以直接发初星圈了吧？', '一回も外さなかった！ この動画、そのまま初星サークルに上げられますよね？'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vi_mc',
      title: '说好 MC',
      learn: '老师让她做一段自我介绍 MC，她说得又快又紧张；教她先想好一句最想让观众记住的话，慢慢说。',
      practice: '对着手机录 MC，删掉多余的话，留下最想说的那一句，再练语速和停顿。',
      sign: '说话时不急不慌，能让观众记住她想说的那句话。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '自我介绍的 MC，{idol}一口气说完，快得谁也没听清。'),
          line('idol', '先想好一句最想让大家记住的话……那就是——"我会成为世界第一可爱的偶像"！', '一番覚えてほしい一言……それは——"世界一かわいいアイドルになります"！'),
        ]),
        master: Object.freeze([
          line('narrator', '{idol}把录好的 MC 删了又删，最后只留下几句，每句之间留了一口气。'),
          line('idol', '少说一点，反而更能说进心里呢。制作人，再听一遍好不好？', '少なくした方が、逆に心に届くんですね。プロデューサー、もう一回聞いてくれます？'),
        ]),
      }),
    }),
    Object.freeze({
      id: 'vi_presence',
      title: '舞台上的自己',
      learn: '老师让她想象最理想的自己站在舞台上会是什么样子，再照着那个样子从上场走到中央。',
      practice: '把一首歌从上场、表演到下场完整演一遍，每一个环节都用"理想的自己"来做。',
      sign: '一站上舞台就像换了一个人，整个人都在发光。',
      fallback: Object.freeze({
        learn: Object.freeze([
          line('narrator', '老师让{idol}闭上眼睛，想象最理想的自己站在舞台上。'),
          line('idol', '最理想的我……一定是闪闪发光、谁都会看过来的那种！', '理想の私……絶対キラキラしてて、みんなが振り向くような！'),
          line('narrator', '她睁开眼，从门口走到中央。那几步，比平时都要慢、都要稳。'),
        ]),
        master: Object.freeze([
          line('narrator', '从上场到下场，{idol}把一整首歌完整地演了一遍。'),
          line('idol', '……演完了。刚才的我，有没有一点点像"理想的我"？', '……やりきった。今の私、ちょっとは"理想の私"に近づけてました？'),
        ]),
      }),
    }),
  ]),
});

/** 每次训练从里面挑一种练法，同一个成长点每次练得不一样。 */
export const PRACTICE_METHODS = Object.freeze({
  Vo: Object.freeze(['对着镜子发声', '录音再回放', '老师弹钢琴陪练', '在走廊里听回声', '跟着节拍器一句一句来', '先哼唱再加歌词', '背对着人唱', '边走动边唱']),
  Da: Object.freeze(['对着镜子分解动作', '放慢到半速跳', '录像对比', '跟着节拍器', '只练下半身的步伐', '一口气跳完整曲', '和别人对跳', '闭上眼睛跳']),
  Vi: Object.freeze(['对着镜子', '用手机拍照回看', '在地上贴胶带走位', '用手机录视频', '对着空座位', '换上演出服试镜头', '让制作人当观众', '一边听歌一边演']),
});

/** 上课时的老师。 */
export const LESSON_TEACHERS = Object.freeze({ Vo: '声乐老师', Da: '舞蹈老师', Vi: '表现课老师' });

/** 偶像特有的难点，写进提示词。键：偶像名 → 成长点 id → 一句话。 */
export const IDOL_TRACK_NOTES = Object.freeze({
  藤田琴音: Object.freeze({
    vo_breath: '她唱歌底子弱，以前被说过唱得难听，一开口就会紧张地憋气。',
    vo_emotion: '她总想着"唱得好不好"，很少想"想对谁唱"。',
    vi_smile: '她的营业笑容很熟练，但那是打工练出来的，不是真的开心。',
    da_stamina: '她平时打工排得太满，体力其实一直透支着。',
  }),
});

/** 课题会卡在哪些训练上。没写的课题三项训练都会卡。 */
export const ISSUE_TRAINING_LINKS = Object.freeze({
  confidence: Object.freeze(['Vo', 'Da', 'Vi']),
  overwork: Object.freeze(['Da', 'Vo']),
  money: Object.freeze([]),
  meaning: Object.freeze(['Vi']),
  singing: Object.freeze(['Vo']),
  stage: Object.freeze(['Vi', 'Da']),
});

/** 当天的状态三档：AI 怎么演，模板台词怎么接。 */
export const SESSION_TIERS = Object.freeze({
  smooth: Object.freeze({
    label: '顺利',
    prompt: '今天状态很好，练得很顺：可以写她一下子抓到感觉、比预想的进步更快，带一点兴奋。',
    line: line('idol', '今天感觉特别顺！再来一次，我想把这个感觉记住！', '今日、すごく調子いいです！ もう一回、この感覚覚えておきたい！'),
  }),
  steady: Object.freeze({
    label: '普通',
    prompt: '今天状态普通：一点一点地磨，有小挫折也有小收获，结尾稳稳地拿下今天的目标。',
    line: line('idol', '一点一点来……嗯，比刚开始的时候好多了。', '少しずつ……うん、最初よりずっと良くなった。'),
  }),
  struggle: Object.freeze({
    label: '吃力',
    prompt: '今天练得很吃力（累了、心里有事或者状况不好）：写她卡住、懊恼、差点放弃，最后在制作人或老师的帮助下勉强做到。成长还是有的，只是来得辛苦。',
    line: line('idol', '……今天好难。不过，最后那一下，好像抓到了一点点。', '……今日はきつかった。でも、最後の一回、ちょっとだけ掴めた気がします。'),
  }),
});
