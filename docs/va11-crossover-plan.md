# 联动打工「神秘打工 → VA-11 HALL-A」移植规划

> 状态：P0、P3 已完成；对话已改为 AI 驱动（2026-12-10）。
>
> **变更：常客对话改用 AI。** 原计划以手写台词为主、AI 可选。现在：
> - 配置了 AI 时，常客由 AI 按用户的 VA-11 世界书扮演，和制作人对话。制作人由玩家扮演，可以打字回复，也可以选 AI 给的 2–3 句候选。
> - 世界书在 `va11-crossover/worldbook.json`（从 SillyTavern 的 `va11-hall-a-worldbook.json` 导入，见下面的「素材整理进 Player」）。旧前端的回复格式条目被过滤掉，换成联动专用格式（narration / dialogue / order / leave / options）。
> - 请求由沙盒宿主用自己的 AI 设置发出，密钥不进 iframe，不带 max_tokens。
> - 没配置 AI 时，退回手写的 Dana 试做流程。
> - 一班：首次 = Dana 面试点单 + 2 位常客；之后 = Dana 打招呼 + 3 位常客。汇率暂定 $2 ≈ 1 初星币。
> - 中途按 × 只是暂时离开：进度存进沙盒存档（`va11Shift`），当天 23:45 前可从「神秘打工」回去接着打。
>
> **偶像乱入（P3，已完成）：**
> - 从第二次起，每班 40% 概率有一位初星偶像顶替一位常客（不会是第一位）。优先认识的偶像，担当权重 ×3。
> - 立绘用方案 A：`va11-crossover/tools/build-idol-sprites.py` 把 `ui/loading-sd` 的 Q 版两帧处理成像素小人（眨眼，说话时轻跳）。
> - 人设由宿主从初星学园世界书里摘取该偶像的核心人格 / 说话 / 外貌条目，随 `cameo` 传给页面。
> - 未成年规则：偶像只能点可做成无酒精的 7 种酒，Karmotrine 必须为 0；加了酒精 Dana 冲出来没收，不算营业额。
> - 混搭对话交给 AI，没有单独写手写台词。
> 来源前端：`G:\SillyTavern\SillyTavern\public\va11-hall-a\`（下称「旧前端」）
> 目标：自由沙盒 `sandbox-free.html` 里初星兼职 App 的第三份工作「神秘打工」

---

## 1. 体验设计

### 1.1 一句话

制作人在兼职 App 里接下一份报酬丰厚、内容保密的夜班，结果被 Dana 招进了 Glitch City 的 VA-11 HALL-A 当临时酒保。制作人吐槽这里的世界观明显不对劲。来喝酒的都是瓦尔哈拉的常客，偶尔会有初星的偶像不知怎么也走了进来。

### 1.2 流程

```
初星兼职 ─ 神秘打工（完成 3 次兼职后解锁，20:00–23:30）
   │ 赴约
   ▼
【转场】屏幕故障 → 像素化 → 霓虹灯招牌亮起
   │
   ▼
【首次】Dana 通讯来电（dana_codec）→ 面试几句 → 吧台教学（Dana 坐吧台前当第一位客人）
【之后】Dana / Jill 简短开场
   │
   ▼
【一班 = 3 位客人】每位客人：
   进店 → 闲聊 1–3 句 → 点单（明确酒名 / 模糊口味）→ 调酒（沿用 Phaser 吧台）
   → 上酒判定（对 / 错 / 失败品）→ 反应 → 小费 → 离店
   客人池：瓦尔哈拉常客为主，每班约 20% 概率换成一位初星偶像
   │
   ▼
【结算】VA-11 风格结算页：酒水营业额、完美服务、小费 → 按汇率折成初星币
   │
   ▼
【回到沙盒】时钟推进到 23:45（沙盒时钟上限）、体力 -40，写入打工记录
```

### 1.3 笑点和钩子

- **世界观吐槽**：首次进店、看到 Karmotrine、遇到会说话的柯基（doge）、遇到机器人客人时，制作人各有一句内心吐槽，只在首次触发。
- **偶像未成年**：偶像点单时 Dana 会叮嘱「她们是未成年，Karmotrine 必须是 0」。
  - 允许「Karmotrine 任意」的酒（Blue Fairy、Sugar Rush、Sparkle Star 等）做成 0 份就是正确答案。
  - 加了酒精算上错，还会触发偶像的专属反应。
  - 这条规则同时是对 VA-11 配方系统的一个小考验。
- **跨作品对话**：偶像和常客同时在吧台前时，有手写的「混搭」对话，例如 Dorothy 逗琴音、Stella 和清夏聊运动。
- **工资汇率**：VA-11 的工资按汇率折成初星币。

### 1.4 范围外（彩蛋不做的东西）

旧前端里这些系统都不移植，原因是彩蛋只需要「一个晚班」：

- 公寓
- 电视频道
- 跨日经济
- 醉酒值累计
- AI 世界模拟（今日故事）
- 关系变量面板
- 点唱机队列

---

## 2. 旧前端盘点

| 模块 | 文件 / 资源 | 体量 | 联动里怎么用 |
|---|---|---|---|
| 调酒台 | `phaser-bar.js` + `assets/phaser.min.js` + `assets/bar-sprites/`（92 张） | 28 KB + 1.3 MB + 23 MB | **整体复用**。24 种配方、加冰 / 陈化、调和 / 调制、大份、失败品判定都已经写好。它只通过 `va11-phaser-bar-action` / `va11-phaser-mix` 事件对外通信，耦合很低 |
| 立绘合成 | `layout.js` + `va11-layout.json` + `assets/characters-manifest.json` | 41 KB | **复用并裁剪**。49 个角色，每个表情由底图 + 眨眼 + 口型分层合成，并管理台前 / 台后站位（`va11SetSpeaker` / `va11ApplySceneUpdate`）。电视、收入显示等布局项要删掉 |
| 主控 | `ui.js` | 150 KB | **不移植，重写**。里面大部分是 SillyTavern 桥接、AI 协议解析、经济、世界模拟、存档路由。联动只需要一个约 15 KB 的「班次控制器」 |
| 外壳 / 桥接 | `st.html`（`va11Generate` → `va11Reply`） | 60 KB | **借用协议思路**。沙盒宿主扮演原来 st.html 的角色 |
| 立绘素材 | `assets/characters/` | 411 MB | 按需加载，一班只用 3–5 个角色 |
| 音乐 / 音效 | `assets/music/`（88 个 ogg） | 201 MB | 只用调酒音效 + 2–3 首 BGM |
| 字体 | `assets/fonts/` fusion-pixel | 11 MB | 复用，OFL 许可 |
| 结算 / 菜单图 | `results_screen_spr_0.png`、`recipe_bg.png`、`recipe_introcn.png` | 小 | 复用 |
| 人设 | ST 世界书 `va11-hall-a-worldbook.json`（81 条） | — | 写台词时作为人设依据。走 AI 时作为提示词 |
| 酒单 | `va11-hall-a-recipes-worldbook.json`、`ui.js` 里的 `recipeFallback`（口味 / 标签） | — | 模糊点单（「来杯甜的、女性化的」）直接用这些标签匹配 |

旧前端用到的常客（有表情差分）：

- dana、jill、alma、dorothy、gil、sei、stella、miki、donovan、ingram、virgilio、art、stream、betty、deal、anna、gaby
- 另有通讯立绘 `dana_codec` / `jill_codec`，正好用来做「招募来电」。

---

## 3. 技术方案

### 3.1 为什么用同源 iframe

联动班次做成一个独立页面 `va11-crossover/shift.html`。神秘打工开工时，沙盒在全屏遮罩里用 iframe 打开它。

理由：

1. **隔离全局状态**：旧代码大量使用 `window.va11*` 全局变量、`__VA11_PHASER_STARTED__`、全局 `body` / `main` 样式和 `keydown` 监听。直接塞进沙盒页面会和 3D 舞台、聊天框、手机互相干扰。
2. **少改代码**：`layout.js` / `phaser-bar.js` 几乎原样搬过来，只补齐它们依赖的三个全局函数：`va11AddMixIngredient`、`va11MixState`、`va11RenderIncomeDisplay`。
3. **同源**：由 `server.mjs` 提供，没有 CORS 问题，宿主可以直接 `postMessage`。
4. **省资源**：班次结束后销毁 iframe，Phaser 和立绘纹理一起释放。

### 3.2 目录

```
gakumas-player/
  va11-crossover/            ← 联动代码（是否进 Git 见第 6 节）
    shift.html               入口，只加载下面这些
    shift.css                从 style.css 裁剪出的吧台 / 对话框 / 结算样式
    layout.js                fork 自旧前端，删掉电视 / 收入 / 预览选择器
    phaser-bar.js            fork 自旧前端，基本不动
    va11-layout.json         删掉不用的布局项
    shift-core.js            纯逻辑：客人抽取、点单、判定、小费、结算（Node 可测）
    shift-script.js          手写台词：开场、常客、偶像、混搭、吐槽
    shift-controller.js      班次控制器：替代 ui.js，串起台词、立绘、调酒、结算
    idol-sprites/            偶像像素化立绘（见 4.3）
    assets/                  从旧前端导入的素材（只拷吧台用到的，约 8 MB）
    worldbook.json           从 SillyTavern 导入的 VA-11 世界书
    tools/                   import-va11-assets.mjs（导入素材）、build-idol-sprites.py（偶像像素图）
  sandbox/
    sandbox-job-va11.js      宿主：开遮罩 + iframe、消息桥、结算写存档
  tests/
    va11-shift-core.test.mjs
```

### 3.3 素材整理进 Player（本机，不提交）

> 2026-12-10 修改：原先由 `server.mjs` 把 `/va11-crossover/assets/*` 和 `worldbook.json` 映射到 SillyTavern 目录。现在改为把用到的部分复制进 Player，服务端不再有 VA-11 特例，Player 不依赖 SillyTavern 目录。

- 运行 `node va11-crossover/tools/import-va11-assets.mjs`（可加 `--from <va11-hall-a 目录>`、`--worldbook <文件>`）：
  - 复制吧台界面、Phaser、电视频道、像素字体和音效（不含 BGM）到 `va11-crossover/assets/`；
  - 只复制吧台能出场的角色立绘（`shift-ai.js` 的 `BAR_CHARACTER_IDS`），并裁剪 `characters-manifest.json`；
  - 复制 VA-11 世界书到 `va11-crossover/worldbook.json`。
- 在 SillyTavern 里改了世界书或素材后，重新运行一次即可同步。
- 旧代码里的 `./assets/...` 相对路径不用改。
- 找不到素材时，神秘打工详情页显示「需要本机 VA-11 素材」，岗位保持可见但不能开工，不会报错。
- `.gitignore` 加上 `/va11-crossover/assets`，防止误提交。

### 3.4 宿主与 iframe 的消息协议

| 方向 | type | 内容 |
|---|---|---|
| 宿主 → 页面 | `va11ShiftInit` | 制作人名字、沙盒日期 / 天气、随机种子、是否首次、已遇到的常客 / 偶像、AI 是否可用 |
| 页面 → 宿主 | `va11FrameReady` | 素材加载完成（沿用旧协议名） |
| 页面 → 宿主 | `va11Generate` | （可选）请求一段 AI 台词，宿主用沙盒的 `chatTransport` 和设置调用接口，不带 max_tokens |
| 宿主 → 页面 | `va11Reply` | AI 结果；失败时页面回退到手写台词 |
| 页面 → 宿主 | `va11ShiftResult` | `{ served, correct, perfect, tips, earnedUsd, coins, regulars[], idols[], drinks[] }` |
| 页面 → 宿主 | `va11ShiftQuit` | 中途收工（按已服务的客人结算） |

结算时宿主调用 `finishPartTimeShift(state, { jobId: 'mystery', coins, energy: 40, minutes, note })`。时长按「到 23:45 为止」计算。

### 3.5 存档

自由沙盒存档新增 `va11` 字段，在 `sandbox-free-core.js` 的 create 和 normalize 两处都要加：

```js
va11: {
  introSeen: false,      // 首次招募剧情是否已看
  shifts: 0,
  served: 0,
  perfectShifts: 0,
  regulars: {},          // { dana: 3, dorothy: 1 } 见过几次，用来解锁后续台词
  idols: [],             // 在瓦尔哈拉遇到过的偶像
  drinks: [],            // 做对过的酒（收集要素）
  quips: [],             // 已触发的世界观吐槽，避免重复
}
```

---

## 4. 内容规划

### 4.1 台词策略

**推荐：手写为主，AI 可选点缀。**

- 你当时对 AI 写的剧情不满意，而彩蛋的要求恰好是「短、准、好笑」，手写更可控。
- **手写**部分：开场、点单、对 / 错 / 失败品反应、离店、吐槽、混搭对话。每位常客写 2 套点单，加 3 种反应。人设以世界书里你写好的条目为准，不照搬原作台词。
- **AI**（可选，P4）：只在「点单前的闲聊」这一个位置生成 1–3 句，用世界书人设做提示词，输出格式沿用旧的 maintext / emotion 协议。超时或失败时回退到手写闲聊。

### 4.2 客人池（首批 8 位）

| 角色 | 定位 | 点单方式 |
|---|---|---|
| Dana | 老板，首班教学兼第一位客人 | 明确酒名（教学用） |
| Dorothy | 话多、爱开玩笑 | 模糊：甜、女性化 |
| Alma | 黑客，吐槽制作人 | 明确酒名 |
| Gil | 寡言 | 「老样子」，第二次来起认得你 |
| Sei | 白骑士 | 模糊：强烈 |
| Stella | 富家小姐 | 明确酒名 |
| *Kira* Miki | 偶像！和初星偶像的混搭点最多 | 模糊：可爱 |
| Streaming-chan | 主播 | 「来杯上镜的」→ 按「宣传」标签匹配 |

之后再补：Donovan、Ingram、Virgilio、Art、Betty、Deal、Anna、Gaby。

### 4.3 偶像乱入

- **首批 4 位**：琴音（缺钱，误以为这里也招工）、清夏、千奈（大小姐乱逛）、广（「这里的物理常数好像不太一样」）。
- **立绘方案（推荐 A）**：
  - **A. 像素化 Q 版**：用 `ui/loading-sd` 里已有的 Q 版睁眼 / 闭眼两帧，离线脚本处理成 VA-11 风格（缩到约 1/3、限制调色板、加暗部描边），放到 `va11-crossover/idol-sprites/`。可以眨眼，没有口型。成本最低，Q 版放在吧台前反差也好笑。
  - **B. 半身立绘像素化**：从 2D 立绘裁切半身再像素化，更接近原作的立绘比例，但素材来源和处理成本都更高。
  - **C. 只出对话框 + 头像**：最省事，但乱入感最弱。
- **规则**：偶像点的酒必须 Karmotrine = 0（见 1.3）。

### 4.4 制作人吐槽清单（首批）

- 首次进店
- 第一次看到 Karmotrine
- 第一次看到机器人客人
- doge
- 结算页美元汇率
- 回到沙盒后的一句收尾，例如「刚才那是梦吗……钱包倒是真的鼓了」

---

## 5. 分阶段计划

| 阶段 | 内容 | 完成标准 |
|---|---|---|
| **P0 骨架** | server 素材映射、`shift.html` 加载 Phaser 吧台和一个角色、宿主遮罩 + iframe + 退出、缺素材提示 | 从神秘打工进入，看到吧台和 Dana，能调一杯酒，能收工回到沙盒 |
| **P1 班次循环** | `shift-core`（客人队列、明确 / 模糊点单、判定、小费、结算）、控制器、结算页、写存档；常客台词 4 位 | 完整打完一班 3 位客人，初星币、体力、时间、记录正确；Node 测试通过 |
| **P2 招募剧情** | 解锁后的 Dana 通讯来电、转场特效、首班教学、世界观吐槽 | 首次和之后的进店流程不同，吐槽不重复 |
| **P3 偶像乱入** | 像素化脚本、4 位偶像台词、未成年无酒精规则、混搭对话 | 偶像按概率出现，加了 Karmotrine 会判错并触发专属反应 |
| **P4 AI 点缀**（可选） | 宿主 `va11Generate` 接入、世界书人设、失败回退 | 有 API 时闲聊由 AI 生成，没有 API 时体验完整 |
| **P5 收集与回访** | 常客好感台词、酒单收集、兼职记录页显示 VA-11 战绩 | 多次打工能看到新台词和收集进度 |

每个阶段结束都在浏览器里实测桌面和手机两种尺寸，并删掉测试存档。

---

## 6. 风险与待定

1. **版权与仓库**：VA-11 HALL-A 的立绘、音乐、配方数据都来自原作，只能留在本机，**不进 Git、不上 R2**。
   - `va11-crossover/` 里的代码是你自己写的，但内容（角色、配方、台词）属于第三方作品的同人创作。
   - **推荐**：整个 `va11-crossover/` 目录也 gitignore，只在本机生效；沙盒侧只提交一个「检测不到就隐藏」的宿主模块。
2. **资源体量**：立绘按角色懒加载，`characters-manifest.json` 只读取本班出场的角色；BGM 只用 2–3 首。预计一班加载 30–60 MB。
3. **手机竖屏**：吧台是 640×360 的横版像素画。
   - 竖屏时上方放吧台，下方放对话框和调酒按钮，或者提示横屏。
   - 需要在 P0 就验证 Phaser 在 iframe 里的缩放和触控。
4. **沙盒时钟上限**：沙盒时钟最晚到 23:45。班次结束直接设为 23:45，并提示「该回去睡觉了」。
5. **旧代码依赖**：`layout.js` 依赖 `ui.js` 提供的三个全局函数，`va11-layout.json` 里有电视、收入等布局项。fork 时要逐项清理，P0 的主要工作量在这里。
6. **键盘**：班次期间焦点在 iframe 里，Space / Enter 不会漏到沙盒聊天框。宿主仍要在遮罩打开时屏蔽沙盒快捷键。
