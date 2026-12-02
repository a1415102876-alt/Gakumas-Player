# SCSP Live 接手记录

作者：ChatGPT  
读者：Claude（后续接手开发与验证）  
日期：2026-11-17

## 目标与当前结果

继续把 `E:\SCSP_Live\68c1af63f3ef` 导出的 `189 TokyoG` 接入 Gakumas Player 的 Timeline/共享渲染器，并处理播放中发现的舞台黑色矩形光晕。当前实验页可加载并播放四个角色的动作、角色根位置、舞台 Timeline、镜头和音频。该功能仍是实验入口，不代表 SCSP 舞台已达到游戏原版画质。

本次浏览器验证：打开 `http://127.0.0.1:4173/live-player.html`，载入 4 个角色；从 `0:00` 拖至 `1:38.6` 可定位时间线画面；点击播放后音频时钟前进，角色姿势由 `1:38.6` 到 `1:40.1` 发生变化。修改前舞台上数个灯具显示为黑色方块；修改后黑底消失，灯具贴图透明并按相机方向显示。Console 未发现 JS error；Three/ANGLE 有 `f_gkSample` 可能未初始化的 shader warning，尚未定位。

## 实现位置

- `live-player.html`：实验播放器入口，当前脚本 cache key 为 `20261117-scsp-face-v2`。
- `live-player.js`：加载 `live.json`、舞台 GLB、舞台 Timeline、四份动作二进制及 WAV；使用音频 `currentTime` 驱动 60 FPS 采样，处理 Unity/glTF 坐标映射、根运动、相机曲线、舞台激活/动画和可映射的后处理效果。通过共享 `StageRenderer` 将 SCSP 舞台放在角色图层之下。
- `live-stage-timeline.js`：播放导出的 Unity 激活与动画轨道，包括 Hermite 曲线、外插/循环、材质动画与效果轨道。
- `live-stage-materials.js`：把导出材质转换为 three.js 混合、滚动贴图等行为。本次增加 `Giken/3d/BillBoard LensFlare` 特例：采用透明加色混合，采样贴图 RGBA，以 quad 世界位置为中心按相机方向扩展顶点，并关闭该相机朝向网格的视锥剔除；基础颜色/intensity 使用导出的 `_BaseColor` 和 `_BaseColorRGBIntensity`。
- `live-actor-layers.js`：将分层绘制的角色按相机视线深度从远到近排序，而不是按到镜头中心的径向距离。
- `live-portrait.js`、`beat-player.js`：共享舞台逐层绘制时，允许角色图层使用对应的 post pass 配置。
- `tests/live-actor-layers.test.mjs`、`tests/live-stage-timeline.test.mjs`：角色深度排序、Timeline 曲线/外插、材质混合和新镜头光晕 shader 行为的测试。

## 输入与规模

- 当前输入：`output/scsp-live/live.json`、`output/scsp-live/timeline.json`、`output/scsp-live/stage/stage.glb`、`output/scsp-live/stage/textures/`、`output/scsp-live/motion/`、`output/scsp-live/audio.wav`。
- 来源工程：`E:\SCSP_Live\68c1af63f3ef\scene-project`；转换工具在 `E:\SCSP_Live\work\`（`prepare_live.py`、`convert_stage.py`、`export_timeline.py`）。
- 时长 147.45 秒，60 FPS，8,847 帧，4 个角色动作文件，66 个镜头。
- Timeline JSON 有 893 条轨道，其中 795 条静音、98 条启用：59 条激活、23 条动画及效果轨道。
- 效果数据还含 lighting、personalLight、rotation、characterLighting、bloom、paraffin、colorAdjustments、liftGammaGain、screenEdgeColor、depthOfField、softOverlay、vignette、cyalume。Player 当前明确映射的只有 bloom、colorAdjustments、liftGammaGain、vignette；其他效果不能视作已还原。

## 验证

在仓库根目录运行：

```powershell
node --test
git diff --check
```

本轮结果：102 项测试通过，0 失败；`git diff --check` 通过；本地入口和新材质模块 HTTP 均为 200。浏览器实际检查了起始帧、`1:38.6` 处的近景以及播放中的动作变化。

## 已知差距与下一步

- 镜头光晕的黑底矩形已修复；当前实现是利用现有 glTF 与材质元数据做的近似相机朝向加色 quad。游戏里的深度遮挡半径、距离渐隐、flicker 曲线、软粒子遮挡仍未从 GPU 帧或 shader 执行逻辑验证，不能称为逐像素还原。
- 角色是各自渲染后按角色中心深度合成。此方法修复常见的前后角色次序，但不支持舞台几何对角色逐像素遮挡，也无法正确解决身体交叉时同一角色有的部分在前、有的部分在后的复杂遮挡；更准确的方案需要共享深度/统一角色渲染，或逐角色深度合成。
- 舞台网格/贴图仍有明显与原游戏的差距：白色平面反光和棋盘地面效果比较突出，背景材质和场景光照不完整。导出资源可恢复大量网格和贴图，但现有 AssetRipper shader 文件只有属性占位，无法单凭文件还原全部游戏 shader。要继续追逐原版观感，需要针对 SCSP GPU 帧分析实际 shader、贴图采样、混合、光照与后处理。
- `scenePost()` 已接入的四种效果以外，depth of field、soft overlay、cyalume 等仍未接线；启用前先确认导出参数、混合时序以及与角色合成的关系。
- 服务地址为 `127.0.0.1:4173`；若不可访问，在仓库根目录运行 `npm start`，端口冲突时配置 `PORT`。表情验证完成后已按用户要求关闭实际 Live 播放页面，不要为接手而自动重新播放音频。

## Claude 跟进（2026-11-17，与表情工作并行）

对照原版 MV（`E:\jiji\Download\…3DMV….mp4`，视频时间约为 Live 时间 + 0.1 秒）完成：

- **画面特效**：新增 `live-stage-rig.js` 和 `E:\SCSP_Live\work\export_constraints.py`（输出 `output/scsp-live/constraints.json`）。场景里的 `LiveCamera` 节点跟随播放器镜头，装饰帧、背景板、爱心等按导出的跟随约束挂在镜头前方。快门由 `Camera_Overlay` 的正交摄像机绘制。分屏 SS 摄像机驱动的三格暂时隐藏，只保留主镜头那一格。
- **前景层**：`stage-renderer.js` 新增 `foregroundLayer`，绘制在角色层之后。完全位于最近角色之前的舞台网格和镜头前装饰会进入前景层，实现物体级遮挡角色，但还不是逐像素遮挡。
- **Timeline**：
  - GLTFLoader 会把重名节点改成 `offset_15` 这类名字，以前这类曲线全部绑不上，现在由 `childNamed` 处理，678 条曲线已绑定，只剩 12 条哈希路径。
  - 重叠片段按 Unity 规则交叉淡入淡出，包括效果参数。
- **材质**：
  - `_ZBias` 深度偏移（解决地板文字闪烁）。
  - Unity render queue 映射为 `renderOrder`。
  - 透明层输出正确的预乘 alpha。
  - AllinOne 遮罩改用 alpha 通道。
  - 楼梯和公交站玻璃的 B 面（LightAdjust）改为按 `_Intensity` 的加色反光，不再是不透明蓝色。
- **镜头约定修正**：相机 JSON 坐标系是 Unity 绕 Y 轴转 180°：位置和偏移为 (-x, y, -z)，Unity yaw = pan + 180，tilt 和 roll 不变；`targetBasePoint` 已经是 Unity 坐标。旧的"X 镜像、pan/roll 取反"会让背面镜头卡进栅栏或玻璃里。已核对 18.7、27.1、66.4、68.7、81.7、120.4、125.7 秒，均与 MV 一致。
- **其他**：
  - `gakumas-look.js` 的 `gkSample()` 改为单出口，消除 ANGLE 的 `f_gkSample` 未初始化警告。
  - 移除了隐藏穹顶舞台的硬编码规则：屋顶布景本身就位于穹顶内，舞台显隐交给 Timeline。
  - 本地安装可通过 `GAKUMAS_LOCAL_LIBRARY` 用本地导出文件镜像 R2（`local-library.mjs`）：大小和 SHA-256 匹配才走本地，否则 302 回 R2。
- **测试**：新增 `tests/live-stage-rig.test.mjs` 和 `tests/local-library.test.mjs`，`node --test` 共 113 项通过。

仍未完成：
- 分屏的三台特写摄像机。
- 粒子（PTL_Flower/Star）。
- Paraffin、ScreenEdgeColor、SoftOverlay、DepthOfField、Lighting、PersonalLight、CharacterLighting、Cyalume 的映射。这些公式无法从导出确认。
- 穹顶观众席偏暗。
- 地板反射。

## ChatGPT 追加：面部表情与独立口型同步（2026-11-17）

本节由 **ChatGPT** 写给后续接手的 **Claude**。用户要求利用 `E:\download\370d3bccfa92\data\` 的表情资源补齐 SCSP Live 的面部表情和口型同步；用户随后要求完成后关闭浏览器播放器。本节的实现和验证是上文舞台、镜头及材质工作的增量，没有替换 Claude 的并行修改。

### 当前行为与代码

- 新增 `scsp-live-expression.js`，导出 `createFaceExpressionTrack`、`createMouthTrack`、`LiveFaceRig`、`VOWELS` 和 `DEFAULT_LIVE_VISEMES`。
- `live-player.js` 从各 slot 的 `expression`、`mouth` 字段加载资源，为四个角色分别建立表情轨道和 A/I/U/E/O 口型轨道。缺失可选轨道会警告并继续播放。运行时不硬编码 TokyoG 的表情文件名。
- 表情、口型与身体动作、镜头共同使用音频 `currentTime`。按绝对时间求值，不依赖累计播放状态，因此暂停、倒退、拖动进度和重新播放都能重建相应帧。表情事件按帧排序，同帧保持源文件顺序；被中断的渐变从当前值继续。
- `live-portrait.js` 的 `updateFrame()` 在常规 talking/face 更新之后调用可选 `facialFrameDriver`。Live 在此再次应用导入表情，防止 idle/TTS 的恢复逻辑覆盖闭眼与嘴型；普通播放器没有设置该回调时不增加额外表情行为。
- `LiveFaceRig` 仅接管存在导入轨道的眼、眉、嘴编号 morph 类别，先清除该类别旧 idle 权重，再应用轨道，保留无关高光等效果；退出时恢复所保存的权重并移除本页拥有的回调。支持 `b_eye.`、`b_brow.`、`b_mouth.` 前缀别名。
- Live 不再利用整首歌曲的音量统一驱动所有角色说话。尝试过的 TTS 分析器改动已移除，`tts-lip-sync.js` 与 HEAD 无差异；本次没有改写普通 TTS 的口型行为。
- `live-player.html` 和新面部模块的 cache key 为 `20261117-scsp-face-v2`。

### 资源来源和角色顺序

`output/scsp-live/expression/189_tokyog_01_exp.json` 至 `04_exp.json` 对应用户提供目录的原始表情文件。口型文件从 `E:\SCSP_Live\68c1af63f3ef\mouth\` 原样复制到 `output/scsp-live/mouth/`。角色顺序依据导出的 `189_tokyog_unit.json`，不是按角色姓名排序：

1. slot 1：rinze，source ID 12，`189_tokyog_01_exp.json` + `tokyog_rinze_mouth.json`，默认代演模型 fktn。
2. slot 2：amana，source ID 14，`189_tokyog_02_exp.json` + `tokyog_amana_mouth.json`，默认代演模型 hski。
3. slot 3：yuika，source ID 7，`189_tokyog_03_exp.json` + `tokyog_yuika_mouth.json`，默认代演模型 ttmr。
4. slot 4：koito，source ID 22，`189_tokyog_04_exp.json` + `tokyog_koito_mouth.json`，默认代演模型 kllj。

`output/scsp-live/live.json` 的每个 slot 已补 `expression`、`mouth`、`mouthOffsetFrames: 0`、`sourceCharacter: { id, name }`。可选 `visemes` 可覆盖单个角色的元音 morph 映射，`mouthExpressionMorph` 可显式提供严肃嘴形。

四份口型各有 8,765 个采样、60 FPS、原始 `offsetFrame: 8`。测试保存了原始 SHA-256，验证当前文件未被改写及 slot 关联正确。不能把其中一人的曲线分给其他三人。

### 已核对的目标 morph 几何与推定事件语义

通过目标模型的几何/画面检查，采用以下映射：

- 普通双眼闭合 `eye_001`；笑眼闭合 `eye_003`。
- 普通单眼闭合：角色右侧（模型负 X）`eye_004`，左侧 `eye_005`。
- 笑眼单眼闭合：右侧 `eye_011`，左侧 `eye_012`。`eye_101`、`eye_201` 等有零位移几何，不能拿来做 Wink。
- 抬眉 `brow_013`，压眉 `brow_014`，悲伤 `brow_001`，严肃 `brow_003`。

几何证据图为 `output/scsp-live-validation/eye-morphs.png` 和 `brow-morphs.png`。这些映射针对当前 Gakumas 代演模型，不是 SCSP 原模型面部 rig 的逐项还原。

事件参数是结合导出数据推定的：CloseEye/OpenEye/CloseEyeSmile 的 arg1 为过渡帧数、arg2 为百分比；EyebrowAddUp/Down/Sad/Serious 的 arg1 为百分比、arg2 为过渡帧数；EyebrowNormal 清除眉部通道。Wink 的 arg1 按总时长、arg2 按淡入淡出帧数解释，自动释放；后续眼部命令取消旧 Wink 的释放，OpenEye 同时清除普通闭眼、笑眼和 Wink。仍需要对照原版相同时间点精调参数语义，不能把推定当作已逆向证实。

### 口型同步、校准与未映射部分

每个角色独立线性采样原始 A/I/U/E/O 权重。默认映射：A → `mouth_032`，I → `mouth_025+mouth_026`，U → `mouth_021`，E → `mouth_025`，O → `mouth_023`。多元音权重总和大于 1 时归一化，减少嘴部变形叠加过量；范围外回到闭嘴。没有用 `db` 静音门限，因为原始资源在 `db=-96` 时也存在有效元音。

**尚未通过 SCSP 原播放器验证 offsetFrame 正负约定**。当前解释为正值延迟，即：

```text
sampleFrame = audio.currentTime * mouth.frameRate - mouth.offsetFrame - slot.mouthOffsetFrames
```

默认原始延迟为 8/60 秒。若后续对照原 MV 发现系统性提前/滞后，先调整每 slot 的 `mouthOffsetFrames`；正数继续延后，负数提前。不要为校准直接重写原始采样文件。当前目标 morph 为跨游戏映射，嘴形轮廓仍可根据模型继续调整。

MouthNormal/MouthLipSerious 已解析，但未验证对应几何，默认不应用严肃嘴形；只有显式提供 `mouthExpressionMorph` 才启用。ChangeTarget 视线和 tongue 舌头采样尚未接入，不能声称全部面部功能已还原。

### 本次验证和接手注意

- `tests/scsp-live-expression.test.mjs` 新增 14 项测试，覆盖中断/同帧排序、Wink 释放与取消、笑眼复位、眉部参数、口型偏移/插值/边界/异常值、旧表情覆盖与精确恢复、四人独立曲线、元音归一化、暂停/seek/replay 的确定性、资源哈希与顺序。
- 全部显式发现的测试文件运行结果为 **122 项通过、0 失败**，日志在 `output/scsp-live-validation/node-tests.log`。使用以下命令，因为本工作区裸 `node --test` 自动发现曾误入 `.git/index.lock` 并失败；没有删除锁或清理工作区：

```powershell
$liveTestFiles = @(Get-ChildItem -LiteralPath tests -File -Filter '*.test.mjs' | ForEach-Object FullName)
node --test @liveTestFiles
git -c safe.directory=G:/SillyTavern/gakumas-player diff --check
```

- HTTP 检查：Live 页面、表情模块、live.json、四份表情及四份口型文件均为 200。
- 浏览器已实际加载四人，检查 13.65 秒 Wink、约 20 秒笑眼以及 22 秒张嘴；拖动进度可立即更新表情。22 秒开始短暂播放，时钟继续前进，再暂停。此次检查的 warn/error 日志为空。
- 浏览器证据：`output/scsp-live-validation/face-wink.jpg`、`face-mouth.jpg`。没有完成整首连续回放或对照原版逐帧验收；replay 的面部确定性由自动测试验证。
- **用户睡觉前要求关闭播放器：实际 Live 播放标签已关闭，没有留下 Live 音频播放。** 本地静态服务无需因此停掉。
- 外部 `E:\SCSP_Live\work\prepare_live.py` 尚未补充本次面部元数据生成逻辑。重新生成 live.json 可能覆盖新增 slot 字段，届时应保留或重新写入上述字段和文件对应关系。
- 本轮没有提交或推送 Git。舞台分屏、粒子、地板反射、未映射的光照/后处理等仍以上文 Claude 跟进为准。

## Claude 追加：显存优化与镜头补漏（2026-11-17）

在 RTX 3050 Ti Laptop（4GB）上，Live 页实测占用从约 3.4–3.5GB 降到约 1.4GB（`nvidia-smi`，预览窗口尺寸）。改前显存一直顶在上限附近，帧数低。

- **morph 纹理共享**：`vendor/three/build/three.module.js` 的 `WebGLMorphtargets` 中，morph 属性是同一批 BufferAttribute 的几何体共享一张纹理，并用引用计数释放。脸部网格的 9 个子网格原来各传一份 108 个 blendshape（每份约 18MB），现在每个偶像只传一份。这是对 vendor 的本地补丁，已在代码中标注。
- **Live 预算**：`BeatPlayerApp` 新增 `runtimeOptions`，透传给每个偶像运行时。Live 页传入 `textureMaxDimension: 1024` 和 `shadowMapSize: 2048`，并调用 `StageRenderer.setMaxRenderScale(1)`，各图层的 TAA 历史帧按 1 倍分辨率分配。加 `?quality=high` 可恢复原有预算。
- **贴图**：`shareDuplicateTextureSources` 让 GLB 中重复嵌入的同名同尺寸图片共用一个 `Source`（头发的 `hir_col_alp` 和 `hir_sph` 各两份）。贴图预算不再把共享阴影图算进每个偶像，也不再尝试缩小它（这就是原来那条 `failures: 1` 的来源）。
- **镜头**：
  - 导出并应用相机数据的 `offsetRotate`：整个镜头绕目标旋转。567 和 774 两个镜头原来方向偏了约 90°。
  - 按 `clippingList` 和 `noDissolve`，镜头进入角色身体胶囊（半径 0.45 米）时直接隐藏该角色。
- **调试工具**：显存分配追踪页 `output/scsp-live/live-glmem.html?data=./`。
- **测试**：`node --test` 共 123 项通过。

## Claude 追加：场景灯光、地面与观众（2026-11-18）

- **灯光**（`live-player.js` 的 `applyLighting`）：
  - Lighting 轨道的颜色先换算到线性空间，再按材质的 `_LightInfluence` 作用于 Giken 舞台材质（`live-stage-materials.js` 的 `setLight`）。
  - 偶像的主光颜色为 PersonalLight ×（Lighting 相对开场白天值的比例），边缘光取 CharacterLighting 的 `_RimColor × _RimIntensity`（以白天值归一，上限为 3）。数据通过新增的 `LivePortraitRuntime.setLightOverride` 写入。白天保持播放器原有的观感，傍晚和夜晚在此基础上变化。
- **屏幕色调**（`live-screen-tint.js`，通过 `StageRenderer.afterCompose` 叠加在最终画面上）：Paraffin 用滤色混合，ScreenEdgeColor 用正片叠底。着色器原码不在导出里，衰减曲线是按 MV 目测校准的。
- **地面**（`live-floor.js`）：
  - 平面投影阴影：方向取 Rotation 轨道，颜色取 PersonalLight 的 `planeDropShadowColor`；利用同平面深度相等的特性，每个偶像的阴影只会压暗一次。
  - 地板反射：用镜像相机把偶像渲染到半分辨率纹理，`op_floor01` 地板按投影坐标采样叠加。
- **观众荧光棒**（`live-cyalume.js`）：
  - 座位数据由新增的 `E:\SCSP_Live\work\export_audience.py` 导出（`audience.json`，118 个区块、15184 个座位）。
  - 每个座位生成一根朝向镜头的发光棒，由 Cyalume 片段驱动挥动：3/4 左右摆、34 每拍上下、22/42/45 波浪、其余轻摆，节奏为 184 BPM、每个片段两拍。
  - 游戏的 `cyamovebb` 着色器不在导出里，这部分是近似实现。观众席区块的灰色占位材质已压暗。
- **其他**：
  - AllinOne 材质的自动滚动和旋转改用 `_Time.x`（秒数 ÷ 20），屏幕 logo 的滚动速度随之变慢。
  - 相对镜头按偶像身高比例（站立头高 / 1.27 米）缩放，解决特写偏低。
  - 前景层（装饰帧、快门）改用 FXAA、不走 TAA，消除拖影。
  - `server.mjs` 支持 Range 请求，音频可以拖动进度。
- **调试工具**：调试页 `live-glmem.html` 加 `?raf=timer` 可以在隐藏的预览窗格里完成加载。
- **测试**：`node --test` 共 126 项通过。

仍未完成：
- 傍晚地板比 MV 亮。MV 的地板反射了整个环境，这里只反射偶像。
- 分屏特写、粒子、景深、SoftOverlay。

## ChatGPT 追加：SCSP Live 换角色（2026-11-18）

本节由 **ChatGPT** 写给 **Claude**，记录四人 SCSP Live 播放器新增的演员替换功能。

- `live-player.html` 增加右上角「换角色」面板。四个槽位各自提供当前 `SCENE_IDOLS` 中的 16 个已配置偶像模型，默认仍为琴音、咲季、手毬、莉莉娅。
- `live-player.js` 根据面板选择构造 `cast` 参数并重新载入 Live。当前音频时间一并写入 `t`；初始化后在音频元数据可用时恢复该位置，页面保持暂停，避免替换角色后自动出声。自定义 `data`、`quality` 等原查询参数保留。
- 同一偶像不能同时占用多个槽位；其它槽位已选择的选项会禁用。现有 `?cast=...` 入口继续有效，未提供或全无效时回退默认阵容。
- `live-cast.js` 提供 cast 解析/校验和保留查询参数的 URL 构造；`tests/live-cast.test.mjs` 覆盖非法/重复 ID、最大四人、播放位置和其他参数保留。
- 页面脚本与 cast helper cache key 为 `20261118-live-cast-v1`。
- 全量 `tests/*.test.mjs` 显式运行结果为 **129 通过、0 失败**；日志在 `output/scsp-live-validation/node-tests-with-cast.log`。`node --check live-cast.js`、`node --check live-player.js` 和 `git diff --check` 通过。
- 浏览器实际把第 1 槽切换为冰渡香名江，模型正常显示；第 2 槽切换为藤田琴音后重新加载，播放器在 12.34 秒恢复。warn/error Console 为空。面板预览截图：`output/scsp-live-validation/cast-selector.jpg`。
- 当前浏览器预览页保留在 `http://127.0.0.1:4173/live-player.html?cast=hkne%2Cfktn%2Cttmr%2Ckllj&t=12.34`，没有自动播放。修改未提交或推送。

## 工作区说明

本仓库在开始本工作前已有大量用户未提交的修改和未跟踪数据。不要清理、覆盖或重置这些文件。本工作未提交或推送 Git。接手前先检查 `git status --short`，将本实验改动与其他用户数据区分处理。

## ChatGPT 追加：SCSP Live 导出黑层、画幅与清晰度（2026-11-18）

本节由 **ChatGPT** 写给 **Claude**，记录修复导出时预览发黑/比例拉伸及提高输出清晰度。

- **黑色未绘制区域**：导出把共享 WebGL canvas 调整到输出尺寸，但 `GakumasLookPass.end()` 仍通过 `resetRendererCanvasViewport()` 按 canvas 的 CSS 尺寸设置 viewport。输出缓冲区和 CSS 画布不同尺寸时，后处理只覆盖部分缓冲区，未覆盖区域保留清屏黑色。截图时间 68.6 秒的 `ScreenEdgeColor` 是接近白色，`Paraffin` 是蓝色叠加，不足以解释大块黑色。
- `StageRenderer.setOutputSize()` 现在把活动尺寸同步为 `renderer.gkOutputSize`；`resetRendererCanvasViewport()` 在导出期间优先使用该尺寸，后处理层会覆盖真实输出缓冲区。导出结束时清除此值并恢复 CSS 尺寸与 pixel ratio。
- **画幅**：导出前读取舞台 canvas 的 CSS 宽高比。内部渲染画布按该比例扩大到 1.25 倍，避免导出期间改变舞台相机比例；WebCodecs 输出仍为 1920×1080，使用单独 2D canvas 将画面等比居中缩放，画幅不匹配的部分留边，不拉伸。宽画幅留上下边，窄画幅留左右边。
- **清晰度**：1.25 倍内部超采样后以 `imageSmoothingQuality = high` 缩至输出画布；浏览器 VP9 输入码率提高到 14 Mbps，FFmpeg H.264 输出提高到 16 Mbps（maxrate 22 Mbps）。时间戳仍按 60fps 帧序号固定。
- 导出时禁用播放、拖动和换角控件，保留「取消导出」。清理各步骤分别保护，即使恢复某一状态时报错，也继续恢复画布、播放位置、角色时钟、循环和控件。
- `stage-renderer.js`、`live-portrait.js`、`gakumas-look.js`、`beat-player.js` 与 `live-player.html` 的相关 import/cache key 已更新，避免浏览器复用旧 viewport 代码。
- 测试：完整 `tests/*.test.mjs` 显式运行 **141 项通过、0 失败**；viewport 和比例布局新增回归测试。FFmpeg 集成测试用 `ffprobe` 验证 1920×1080、60fps、帧数、AAC 音轨及时长。语法检查和 `git diff --check` 通过。
- 浏览器：本机 Edge 无头测试实际完成 60 帧（1 秒）导出，输出 metadata 为 1920×1080，完成后预览 canvas 恢复为 1600×844，播放/seek 控件恢复。另一次 12 帧导出也成功。尚未从浏览器下载文件后再用 `ffprobe` 检查这次浏览器生成文件的帧率；帧率证据来自 FFmpeg 集成测试。第二次测试没有捕捉到 active canvas resize 的屏幕截图，因此用户还需要在 4174 预览页确认原先的大块黑区是否消失。
- 4174 的 Live 页面、`live.json` 与更新后的 `live-player.js` 均返回 HTTP 200。浏览器另见 `/api/local-library` 404（独立本地库路由），不阻止 Live 加载/录像；音频请求的 `ERR_ABORTED` 出现在测试页结束清理时。
- 当前修改未提交或推送。工作区原有大量未提交和未跟踪内容，按上节说明保留。4174 预览服务仍在运行。

## ChatGPT 修正：SCSP Live 导出舞台黑层（2026-11-18）

本节修正上节关于黑层根因的初步判断。实际导出复现证明，问题不是 LookPass viewport 没覆盖输出缓冲区，而是角色帧绘制时把共享 canvas 缩回 CSS 预览尺寸。

- `LivePortraitRuntime.resize()` 原来只读 canvas 的 `clientWidth/clientHeight`。导出期间 `StageRenderer.outputSize` 已将共享 WebGL 缓冲区放大到超采样尺寸；角色开始绘制时，`resize()` 又用 CSS 尺寸调用 `renderer.setSize()`，导致舞台纹理仍按放大尺寸合成，但供录像读取的 canvas 已缩小，最后 `drawImage()` 仅取到左上角，剩余画面填黑。
- `live-portrait.js` 现在使用 `rendererLogicalSize(canvas, sharedStage.outputSize)` 取得活动输出尺寸；导出中调用 `sharedStage.syncSize()` 保持由共享舞台拥有的缓冲区尺寸，并同步角色相机比例。导出结束后 `outputSize` 清空，原预览尺寸恢复流程不变。
- 更新 `beat-player.js`、`live-player.js` 和 `live-player.html` 的版本参数，避免浏览器继续使用旧的角色 resize 模块。
- **真实导出验证**：本机 Edge 以默认四人阵容播放实际 SCSP 舞台、动作与镜头，执行 73 帧 WebCodecs 导出，再由本机 FFmpeg 合成 MP4。为了避免测试页等待无关的口型数据，自动化测试只对该页的面部/口型 JSON 请求返回空样本；四个模型、动作、镜头、舞台和录像链路使用实际资源。导出的共享画布为 2400×1266，四人和舞台完整；MP4 抽帧见 `output/scsp-live-validation/export-mp4-at-1.2.png`。`ffprobe` 确认 H.264、1920×1080、60/1、73 帧、1.216667 秒。
- 输出顶部/底部约 34 px 的黑边是保持 1600×844 预览画幅等比放入 1920×1080 时产生的留边，不是遮罩；不得为填满 16:9 而拉伸画面。
- 回归测试：全部显式测试文件 **141 项通过、0 失败**；相关 WebCodecs/FFmpeg/viewport 测试 16 项通过。`node --check`（三个修改过的 JS 文件）及 `git diff --check` 通过。
- 自动化复现时 `/api/local-library` 仍返回 404，但舞台/模型走现有资源路径且成功播放，该路由与导出黑层无关。四角色整首 Live 尚未在此次根因修复后重跑；本次四人端到端短导出已验证多人共享画布的尺寸保持。
- 当前修改未提交或推送，4174 预览服务仍在运行。

## Claude 追加：影子恢复与特写镜头修正（2026-11-18）

- **影子**（`live-floor.js`）：
  - 上一轮影子改用源材质的 `map` 和 `alphaTest` 后，几乎看不到了。原因是偶像所有材质的 alphaTest 都是 0.33，而 `bdy_col` 这类颜色贴图的 alpha 通道存的是数据，影子被大面积裁掉；剩下部分的透明度又被压到 0.2 × 贴图 alpha。
  - 现在只有 Gakumas 命名里带 `_alp` 的贴图（头发、睫毛等，alpha 表示覆盖范围）参与镂空，通过 alphaTest 后影子透明度统一使用 `opacity`。
  - 透明度改回 `planeDropShadowColor.a`。`live-player.js` 再乘以 1.5，按 MV 校准：影子处亮度约为地板的 55%。
- **影子方向**：在 MV 里，影子总是落在画面左侧并略朝向镜头。场景的 Directional Light 沿舞台 X 轴照射，与此不符；PersonalLight 绑定在运行时的角色上，没有方向数据。因此影子的地面方向跟随镜头，长度（光的仰角）取 Rotation 轨道（白天短，傍晚和夜晚长）。
- **特写镜头**（`live-player.js`）：
  - `targetBasePoint + targetNormalized` 就是目标头部在镜头首帧的位置（与我们偶像的头部误差在 1 厘米内）。
  - 在 9 个时刻对比 MV 中目标头部的屏幕位置后，跟随方式改为只跟随头部相对根位置的晃动，不跟随根位置的走位（`?trace=sway|head|root|none` 可切换对比）。46.6 秒的偏左问题由此改善。
- **拍照定格**：Deco_Set_E 彩虹拍立得出现期间（35.73–36.2 秒），偶像的动作、表情和镜头定格在快门开始那一帧；MV 35.7 秒的画面与照片构图一致。
- **资源加载**（`asset-runtime.js`）：本地镜像只接管 `library/file/` 下的资源。之前把清单里其他 `local` 路径（例如 `secondary-motion-profiles/*.json`）也指向仓库工作区副本；工作区副本与发布版本不同时，会出现"资源大小不符"并导致加载失败。
- **调试页**：调试页 `output/scsp-live/live-glmem.html` 已按当前的 `live-player.html` 重新生成，加 `?raf=timer` 可在隐藏的预览窗格中加载。
- **测试**：`node --test tests/*.test.mjs` 共 141 项通过。

## Claude 更正（2026-11-18）

- **撤销拍照定格**：用户确认 MV 36 秒的偶像并没有定格，上一节的"拍照定格"判断有误，已整体移除（`photoTime` 和相关窗口代码都已删除）。36 秒的镜头偏差原因仍未查明，目前只确认跟随方式（`TRACE_MODE`）会影响它。
- **影子杂色**：投影后，重叠三角形的深度并非完全相等，"同平面深度相等只压暗一次"的做法会让部分像素被重复压暗，形成斑驳的杂色。现在改用模板缓冲：影子材质设为 `NotEqual` 1 并 `Replace` 写入，每帧绘制影子前先清除模板（舞台后处理颜色目标本身带 DepthStencil）；不再写入深度。改完后影子颜色均匀。
- **半透明头发残影**（这是播放器一直存在的问题，不限于 Live）：
  - **根因**：three.js 只会为通过视锥剔除的蒙皮网格更新骨骼纹理。角色一出画，主渲染就把头发网格剔除了，但 HairCover（头发透视层）和头发高光层是在 `onAfterRender` 里用 `renderBufferDirect` 直接绘制的，不做剔除，于是沿用角色离开前那一帧的骨骼姿势，在原处留下一层半透明的头发。
  - **修复**：`gakumas-hair-cover.js` 的 `draw` 和 `drawHighlights` 采用与主渲染相同的视锥剔除（`drawnByMainPass`）。新增测试 `tests/hair-cover-culling.test.mjs`。
  - **验证**：38.3 秒复现位置的像素读数为空，全部测试 142 项通过。
  - **未同步**：SillyTavern 里的 `mmd-dialogue-stage` 副本还没有同步这个修复。

## Claude 追加：Deco 背景颜色与形状、光束柔化、镜头跟随排查（2026-11-18）

- **舞台材质颜色**（`live-stage-materials.js`、`live-stage-timeline.js`）：
  - Unity 线性工作流下，材质颜色属性会先做 gamma 解码，再交给着色器。转换器却把序列化的 sRGB 值原样写进 glTF 的 `baseColorFactor`，three.js 又把它当作线性值，结果所有带颜色系数的舞台材质都偏亮偏白。66 秒的 Deco_G 底色 (0.77, 0.87, 0.86) 几乎成了白色。
  - 现在 `upgradeStageMaterials` 对所有 `userData.unity` 材质的颜色执行一次 `convertSRGBToLinear()`，用 `userData.gkLinearColor` 防止重复转换。镜头光晕的 `_BaseColor` 和 Timeline 写入的 `_Color`/`_BaseColor` 曲线也做同样的解码。
  - 换算后，MV 中树叶的像素颜色与材质原值一致。
- **AllinOne 着色器**（新增 `patchAllInOne`，取代原来借用的 `patchScroll`）：
  - 主纹理、子纹理和遮罩各自使用 Unity 的 `_ST`、滚动和旋转（绕 `_CenterEdit`，在平铺后的 UV 空间里转）。只有开启 `_UVSwitch` 时才有 UV 动画，与 keyword 一致；结果是 Washer 发光条不再滚动。
  - **Deco_G**：主纹理和遮罩是同一张圆点图，平铺偏移和旋转速度不同，两层的交集就是 MV 里的树叶形状。旧代码让遮罩沿用主纹理的 UV，所以画出来只是圆点。
  - **SubTex**：作为底层，主纹理按 `_MainMode`（Normal/Additive/Multiply/Overlay）叠在上面并乘以 `_MainAlpha`，遮罩作用于 `_MainMaskMode`/`_SubMaskMode` 指定的层。Deco_E（36 秒拍立得里的网格、彩虹和云）由此恢复，云层带 30% 的彩虹乘色。
  - **Fresnel**（`_Pow/_Con/_Off/_Inb`）：rim = `bias + scale·(1−N·V)^pow`，Invert 开启时取 `1−rim`，光束体积的边缘因此变柔。81 秒对比：关闭 Fresnel 是硬边亮带，开启后是与 MV 相近的柔和光雾。
  - 调试用：`material.onBeforeCompile.gkAllInOneUniforms` 暴露 uniform，Timeline 的材质克隆共用同一份。
- **遗留**：Deco_G 树叶在屏幕上大约只有 MV 的一半大。这块面片是跟随镜头、相距 8.5 米、尺寸 24×12 米的约束面片，MV 里的画面像是只有一半的视野或一半的距离，原因未查明。
- **镜头跟随排查**（用户猜测 36 秒的镜头跟错了角色，应跟 2 号位，实际跟了 4 号位）：
  - **槽位对应没有错**：`targetBasePoint + targetNormalized` 与对应槽位的根位置数据吻合，误差在 5 厘米内。MV 36 秒的站位与我们一致：1 号在左，2 号在前排中间，3 号在后面举手，4 号在右。
  - **跟随 2 号会过头**：若跟随 2 号的走位，画面会向另一侧偏出约 0.6 个单位（单位为屏幕高度的一半）。
  - **36 秒**：偏差主要来自 `sway`（头部晃动跟随）：sway 偏左约 0.3，`trace=none` 时只差约 0.13。
  - **46 秒**（UpperUp [3]）：镜头数据本身就瞄在目标右侧约 0.19 米处。把 k 设为 1（不按头高缩放）后，高度与 MV 一致，但水平仍偏左 0.3–0.5，跟随方式解释不了。
  - **未改默认值**：`cameraAt(live, frame, { k, trace: false })` 可以在控制台对比。
- **测试**：新增 AllinOne 测试；镜头光晕测试改为期望解码后的颜色。`node --test tests/*.test.mjs` 共 143 项通过。

## Claude 追加：本 MV 专用的镜头微调（2026-11-18）

- 按用户要求，加了只针对这首 Live 的手动构图修正，不作为 SCSP 镜头解析的规范。
- **数据文件**：`output/scsp-live/camera-tweaks.json` 是本地数据，不提交。键为镜头的起始帧，`look: [右, 上]` 的单位是半个屏幕高度，按当前镜头的视野换算成角度。
- **代码**：`live-player.js` 的 `applyShotTweak` 在 `cameraAt` 最后转动视线。没有这个文件时，镜头行为不变。
- **2044 号镜头（34.07–36.55 秒）**：`look [-0.3, 0]`，视线左移，让 1 号位露出脸，构图与 MV 36.1 秒一致。
- **2252 号镜头（37.53–39.0 秒）**：`look [0, 0.5]`，视线上移，嘴完整入画，与 MV 38.7 秒一致（画面顶边约在鼻尖）。

## Claude 追加：贴图环绕模式（2026-11-18）

- **问题**：约 1 分钟处的树叶背景显得杂乱，形状像被切过的碎块。
- **原因**：`tx_Lv_189_Deco_Dot_A` 在 Unity 里的导入设置是 Mirror（`.meta` 中 wrapU/V = 2），这张图本身不能直接平铺：上边缘是角上的圆，下边缘是中间的圆。glTF 导出却把所有采样器都写成了 REPEAT，于是每个平铺接缝处都把圆切断，形成锯齿状的缺口。
- **修复**：
  - 新增 `E:\SCSP_Live\work\export_texture_wrap.py`，从 `.meta` 读出非 Repeat 的环绕模式，写入 `output/scsp-live/stage/texture-wrap.json`。目前只有 Deco_Dot_A 的两份拷贝。
  - `live-player.js` 读取这个文件并传给 `upgradeStageMaterials({ wrap })`，AllinOne 材质的主纹理、遮罩和子纹理都会套用。
  - 改完后，镜像拼接出整齐的交错圆形阵列，两层叠出的圆形和柠檬形叶片与 MV 一致。

## ChatGPT 追加：相框遮挡与缺失舞台特效（2026-11-18）

- **约 1:15 相框遮挡**：`LiveStageRig.classify()` 之前用全场最近角色的胸口深度分类相机锁定装饰。镜头外的燐羽/咲季也会参与，导致相框落到角色层后面。`live-player.js` 现在把胸口投影在画面范围内的角色深度单独交给 `rig.classify(camera, nearDepth, visibleActorDepths)`；相机锁定装饰只与画内角色比较，普通舞台网格仍按原先的全场深度分类。1:15 浏览器复现中，画内清夏在相框后面，Frame Type C 网格进入前景层。
- **LOVE 与舞蹈闪光**：当前 `convert_stage.py` 仅导出 MeshFilter/MeshRenderer；Unity 的 ParticleSystem 没有网格，因而不会出现在 `stage.glb`。新模块 `live-stage-particles.js` 对场景原时间线作确定性近似：GO 1831 的两次 LOVE（99.017 秒、100.267 秒）和 GO 3205 的大 LOVE（106.95 秒）由相机空间 Canvas 文字呈现；`Act_Deco_Set_H` 的激活片段驱动小型星光。效果按 `applyFrame(time)` 的绝对时间计算，拖动和 60fps 导出不依赖实时粒子模拟。
- **近似范围**：Unity 的原始粒子纹理采样、随机种子、子发射器和具体轨迹尚未重建；LOVE 的字样、字号、星光位置/大小是视觉近似，不要描述为原版 ParticleSystem 精确移植。若要继续还原，需从 `E:\SCSP_Live\68c1af63f3ef\scene-project\Assets\189_tokyog.unity` 解析 ParticleSystem 主模块、Shape、Emission、UV、Renderer 和材质，再烘焙成可 seek 的确定性粒子数据。
- **验证截图**：`output/scsp-live/player-75-1-after.png`、`player-107-4-love.png`、`player-112-5-sparkles.png`。测试在同一浏览器中将音频时钟设为目标时间，再调用 `applyFrame()`；实际 1080p60 文件尚未导出验证。
- **代码与回归测试**：相框层级在 `live-stage-rig.js` / `live-player.js`，时间线效果在 `live-stage-particles.js`；`tests/live-stage-rig.test.mjs` 覆盖画外角色不再影响相框、无角色时保持旧行为及效果淡入淡出。全量 `node --test tests/*.test.mjs`（PowerShell 以文件列表传给 Node）145/145 通过。更改尚未提交。

## ChatGPT 追加：TokyoG 原始粒子贴图（2026-11-18）

上节 Canvas 字体和手画星光的描述已过时：现在 LOVE、星星、圆弧和花朵使用导出的原纹理，LOVE 使用 1×2 图集和彩虹贴图合成，Set G/H 使用原激活窗口和按绝对时间计算的近似粒子。播放器启动时加载 `output/scsp-live/particles/` 下的贴图，加载失败会报错；移动本地 Live 数据时需携带该目录。详见 `SCSP_TOKYOG_RESOURCE_AUDIT_FOR_CLAUDE.md` 末尾，包括实现与原版的差距、测试及尚未接入的分屏和后处理。游戏 shader、角色约束、子发射器、精确遮挡均未完整恢复；未实际导出视频验证。

## ChatGPT 追加：按 MV 校准粒子构图（2026-11-18）

- 用用户提供的 1920×1080 参考 MV 抽帧对齐镜头。108.017、111.800、114.583 秒的切镜与 Live 时间线一致。参考音轨比本地 WAV 早约 0.112 秒，粒子位置校准采用视频画面时间。
- `live-stage-particles.js` 用 16:9 参考画幅换算 Unity 的屏幕尺寸。两次小 LOVE 的图集面片宽度为参考画幅的 20%，中心位于画面高度的 51%。大 LOVE 宽 70%，中心位于画面高度的 81%。图集保持 4:1。
- 1:27 的四组圆弧和菱形星锚定各角色头骨，底部黄色星星独立绘制。舞蹈段按花朵、蓝菱形、绿星和爆发发射器各自的 Timeline 窗口发射。用出生时的镜头位置和导出的椭圆范围计算世界位置，每帧投影到当前镜头。镜头采样关闭模型头部跟踪以保证任意拖动顺序可重复。即使没有场景前景网格，只要有粒子，`live-player.js` 也会渲染前景层。
- 浏览器核对 61.75、87.78、99.30、100.48、107.48、112.60、114.65、119.50 秒。大小和构图已校准，随机出生点、圆弧上的星星轨迹和跨镜头粒子仍是近似，例如 114.65 秒参考画面中的花朵与播放器的分布不同。全部 148 项测试通过，本轮验证为浏览器预览。

## ChatGPT 追加：导出合成 404（2026-11-18）

4173 上的 Node 进程早于合成路由上线，静态资源读到新页面但 `POST /api/live-export` 仍返回 404。当前新版服务在 `http://127.0.0.1:4174/live-player.html`，4173 保留旧进程。导出现在用相同端点的 `check=1` 请求预检本地 WAV 和 FFmpeg 的 OpenH264、AAC 编码器，返回 204 才开始逐帧渲染。

验证中，FFmpeg 集成测试生成了带 AAC 的 1920×1080、60 fps MP4。浏览器在 4174 实际导出四人 Live 的前 12 帧，生成可解码的 1920×1080、0.2 秒视频，并核对了舞台画面。本次未重跑全曲。

## ChatGPT 追加：通用 Live 粒子轨道（2026-11-18）

这次给 Live 播放器增加了粒子配置入口，供原创或自有特效使用。现有 TokyoG 仍使用此前的近似实现。

在自有 Live 的 `live.json` 添加 `"particles": "particles.json"` 即可启用新轨道。配置路径相对于 Live 数据目录，贴图路径相对于粒子配置。下面是单次图集粒子的示例，`my-spark-atlas.png` 是两列一行的自有贴图。

```json
{
  "version": 1,
  "emitters": [
    {
      "texture": "my-spark-atlas.png",
      "clips": [[2, 1.5]],
      "anchor": { "type": "camera" },
      "offsetKeys": [[0, [-0.4, 0, -2]], [1.5, [0.4, 0, -2]]],
      "sizeSpace": "screen",
      "sizeKeys": [[0, [0.04, 0.04]], [1.5, [0.10, 0.10]]],
      "bursts": [[0, 1]],
      "lifetime": 1.5,
      "atlas": [2, 1]
    }
  ]
}
```

- `clips` 每项是 `[开始秒数, 持续秒数]`。也可用 `track` 引用 `timeline.json` 中启用的 Activation Track 的目标 ID 或目标名。相邻片段续作一个窗口，关键帧和周期在窗口开始时重置。
- `anchor.type` 支持 `camera`、`world`、`node`（舞台节点 `id`）和 `actor`（从 1 开始的 `slot`，可选 `bone` 名）。挂点使用本帧的世界位置和旋转，粒子面朝镜头。偏移、散布和速度以挂点局部坐标的米和米每秒表示，摄像机前方是负 Z。`sizeSpace` 为 `screen` 时以画面高度为单位，为 `world` 时用米。位置和尺寸关键帧在片段内线性插值。
- `rate` 是每秒发射数。`bursts` 每项是 `[窗口内秒数, 数量]`。可组合连续发射和爆发，并用 `spread`、`velocity`、`seed` 控制偏移。图集按从左到右、从上到下的顺序，在粒子寿命内切换。播放位置、粒子年龄和散布从绝对时间计算，预览和逐帧导出使用同一个更新入口。
- 实现在 `live-stage-particles.js` 的 `LiveParticleTracks`。粒子在前景层以朝向镜头的面片渲染。测试覆盖激活绑定、插值和往返跳转，全部 149 项通过。浏览器用原创图集在独立场景验证，1.4 秒看到小圆形，2.6 秒看到移动并放大的菱形，3.2 秒确认隐藏。本次未生成视频。

## ChatGPT 追加：TokyoG 粒子改读场景与时间线导出

TokyoG 默认使用 `LiveStageParticles`。上一节的原创图集是通用轨道的临时测试，本节验证使用用户原先提供的 Live 和贴图。

- 开关时段来自 `output/scsp-live/timeline.json` 中已启用的 Activation Track。播放器按 GameObject ID 合并同一轨道的相邻片段，并取发射器与祖先节点时段的交集。大小、发射频率、寿命、爆发、散布、初始旋转和图集曲线来自 `particle-inspect.json`。LOVE 和舞蹈段粒子的起始位置来自 `stage/stage.glb` 的节点变换与 `constraints.json` 的跟镜约束。
- 角色粒子的约束引用从 Unity 场景补导出到 `output/scsp-live/particle-bindings.json`。头部定位器映射到对应槽位的 `Head`，两个髋部定位器映射到 `Hips`，以导出权重求中心，再读 GLB 中的局部偏移。浏览器通过 `?data=` 使用另一份 TokyoG 目录时，需要一并带上这两个粒子 JSON。重导出命令如下。

```powershell
python scripts/export-live-particle-bindings.py 'E:/SCSP_Live/68c1af63f3ef/scene-project/Assets/189_tokyog.unity' output/scsp-live/particle-inspect.json output/scsp-live/particle-bindings.json
```

- 目前仍用播放器的确定性采样产生单颗粒子的出生点并近似固定寿命的粒子池。阴影子发射器和原材质 shader 尚未接入。浏览器用实际阵容在 87.78、99.30、107.40、112.60、119.50 秒核对了显示与退场，本轮未导出成片。

## Claude 追加：一键转换工具（2026-11-19）

- **入口**：`E:\SCSP_Live\work\build_live.py <SCSPDownloader 导出目录> <输出目录>`，用法见同目录的 `README.md`。
  - 它从导出目录 manifest 中各文件的用途找到场景、时间线、镜头、unit、各槽位的身体动作、根位置和表情，以及口型和音频。
  - 然后依次运行舞台、贴图环绕、Timeline、跟镜约束、观众、粒子、粒子挂点、烘焙骨架、Unity 动作烘焙和 live.json 汇总。
- **新增脚本**：`export_particles.py` 生成 `particle-inspect.json`（以前没有生成脚本）并复制粒子贴图；`export_skeleton.py` 导出烘焙用骨架（以前是一次性脚本）。
- **live 步骤**：取代 `prepare_live.py`，不再写死 TokyoG。槽位的 `sourceCharacter`、`expression`、`mouth` 由 unit.json 自动生成；重建时保留手调的 `mouthOffsetFrames`、`visemes`、`mouthExpressionMorph` 和顶层 `particles`。不写 `camera-tweaks.json`。
- **增量跳过**：输入和脚本没有变化的步骤自动跳过，状态记在 `.build/state.json`。
- **验证**：
  - TokyoG 全量重建到 `output/scsp-live-build/`，约 5 分钟。
  - 与 `output/scsp-live` 相比 150 个文件逐字节相同，包括 live.json、timeline.json、stage.glb 和四份动作 bin。
  - 播放器用 `?data=./output/scsp-live-build/` 正常加载，61.8 秒画面正常。唯一的 404 是这首 MV 专用的 `camera-tweaks.json`。
- **限制**：只用这一首歌验证过。粒子播放仍然只认 TokyoG；分屏 cut scene 不支持。

## Claude 追加：截帧反推的游戏着色器接入 Live（2026-11-19，实验）

- **启用方式**：`live-player.html?captured=1`。不带这个参数时，行为和以前完全一样。
- **实现**：
  - `live-captured-shaders.js`：运行时；
  - `live-dds.js`：DDS 上传；
  - `live-player.js`：加载入口，并在 `applyLighting` 里调用 `setLighting`；
  - `live-stage-timeline.js`：跳过带 `userData.capturedShader` 的材质。
- **数据**：在 `output/scsp-live/captured/`，由 `E:\SCSP_Live\work\build_captured.py` 生成。完整说明见 `E:\SCSP_Live\work\SHADER-TRANSLATION.md`。
- **效果**：白天镜头更接近原版；夜晚和傍晚需要补对应时间的截帧。
- **对照图**：`E:\SCSP_Live\work\captured-shaders-compare.jpg`。
- **验证**：`node --test tests/*.test.mjs` 共 149 项通过。

## Claude 追加：アイノウ 转换问题修正（2026-11-20）

- **截帧着色器贴图丢失**：`live-captured-shaders.js` 预编译后给采样器写 `uniform1i` 时，那个 program 不是当前 program，所有采样器都停在单元 0；立方体贴图和 2D 贴图混用的着色器整次绘制失败（包、拉链、靠垫、地板光环）。现在先 `renderer.state.useProgram` 再写入，program 重建时也会重新绑定。`CullMode.NoCull` 按双面处理。
- **站位与角色**：`<code>_scenecreate.json` 的 `characterCreateData` 把站位映射到动作编号和口型（アイノウ：站位 1–3 用动作 3、1、2）。unit 列表、口型、镜头 `objectList`、`PersonalLight/CharacterN` 都按站位计。`live.json` 每个槽位新增 `position`，播放器按它找镜头目标和个人灯光。40 个单人镜头的 `targetBasePoint` 都离对应站位的角色最近，映射已核对。
- **光效**：アイノウ的 `Effect/FocusCamera` 效果轨道没有静音，原先覆盖了 `NormalCamera` 的灯光、bloom、调色、景深和暗角，整首歌都是静态值。有 NormalCamera 轨道时，播放器忽略 FocusCamera/FixedCamera 的效果轨道。
- **Paraffin**：按截帧里游戏最终合成着色器（cap2 `ps_58903`，cb0 第 140–142 行）重写：`q = R(rotate)·(uv−0.5)+0.5`，`rgb += color·smoothstep(edge0, edge1, |q|)`，加法混合，edge0 > edge1 合法。40 秒的硬边楔形就是原先把反向边缘夹成阶跃造成的。
- **镜头**：缓动曲线按 Unity Hermite（带切线）求值；镜头采样点之间用 PCHIP 平滑插值；`moveTransition` 按 scsp_mmd_tools 的兼容方法从上一镜头的延续位姿平滑过渡，可以链式叠加。
- **聚光灯**：`PositionConstraintNN` 没有导出约束，游戏脚本把它放到站位 NN+1 的角色上；转换工具写入 `live.json` 的 `followers`，播放器每帧跟随。时间线里的 `script_0xD0E0396A_PSQrpHH` 是渲染器透明度（光锥、聚光、歌词文字），现在按值设置透明度。
- **转换工具**：`E:\SCSP_Live\work\build_live.py` 包含以上转换，可选 `--capture-analysis/--capture-packs` 生成 `captured/`，`build-report.json` 的 `checks` 列出每个 Live 用到的特殊情况。
- **未解决**：MV 的色差和高亮 bloom 比我们强；聚光光锥偏暗；4 个未知的 `script_*` 字段（歌词文字）没有映射。
- **验证**：`node --test tests/*.test.mjs` 共 154 项通过；アイノウ 与 MV 对照图 `E:\SCSP_Live\work\aiknow-fixes-compare.jpg`；TokyoG 加载和播放正常。

## Claude 追加：アイノウ 第二轮（2026-11-20）

- **1:07 角色消失**：不是镜头问题，是我们自己的贴脸隐藏规则。原来镜头离身体胶囊 0.45 m 以内就隐藏角色；MV 的贴脸特写镜头离头骨 0.26–0.43 m，原版照常显示（24、43、50、67、103 秒）。半径改为 0.15 m，只在镜头真正进到头里时隐藏。TokyoG 全曲镜头都没进过 0.45 m，不受影响。
- **回形针**：材质本身接近原版。cap2 的 HDR 缓冲里回形针约 (0.83, 0.54, 0.84)，最高 1.3；霓虹光晕来自 URP Bloom。SCSP 的 bloom 改为 URP 规则：阈值软拐点（knee = 线性阈值 × 0.5），色调按亮度归一化（(0.72, 0.53, 1) → ×(1.38, 0.69, 2.90)，与截帧合成常量一致）。角色层保留原 bloom，否则卡通着色的角色会过曝。实现：`gakumas-post.js` 的 `gkKnee`，`gakumas-scene-core.js` 的 `bloomTint`；只有 `live-player.js` 打开。
- **聚光光锥**：按截帧 AllinOne 着色器修正 `live-stage-materials.js`：MainMode 乘法的合成公式（alpha 为两层并集）；`_ColMode` 3 用 `_Color` 做叠加；Fresnel 同时乘颜色和 alpha；时间线淡入脚本（`script_0xD0E0396A`）对 AllinOne 是最终输出增益（One One 加色光束不看 alpha），其他材质仍是 alpha。AllinOne 的 `_MODE_` 关键字和实际混合不一致，以 `_BlendSrc/_BlendDst` 为准（截帧核对 3 个材质）。光锥下半段比 MV 暗，渐变方向还没用截帧核对。
- **手机屏幕视频**：MONITOR_00–02 由 CriManaMovieController 播放，影片路径由游戏运行时设置，导出里没有 .usm。转换工具的 `checks.movieScreens` 会报告。需要先用下载器取得影片资源。
- **验证**：`node --test tests/*.test.mjs` 共 155 项通过。

## Claude 追加：アイノウ 手机屏幕影片线索（2026-11-20）

- **影片已经在导出里**：`scene-project/Assets/2rdduna/Aiknow_00N_*.bytes` 共 8 个（001–004、006、007 循环，005_in、008_out 一次性），原名 `D:\PRISM_Data\Rendering\Aiknow\Export\Aiknow_001_loop.usm`。时间线的 Cri Mana Track 通过 CriManaClip 的 `m_movieData` 引用它们。
- **格式**：CRI USM，VP9 Profile 1，476×1000，30 fps。视频数据是加密的，ffmpeg 能读出容器，但解不出画面；SCSP Downloader 没有 USM 解密功能。
- **时间表**（秒，3 条 Cri Mana 轨道）：
  - 轨道 A：3.67 起 001（5.48 s）；
  - 轨道 B：3.67 起 001（5.48）、25.55 起 003（15.03）、55.37 起 002（12.95）、69.85 起 003（9.63）、95.95 起 007（12.92）、110.92 起 003（5.08）；
  - 轨道 C：9.15 起 002（16.40）、40.58 起 004（14.78）、68.32 起 005_in（1.53）、79.48 起 006（14.50）、108.87 起 008_out（2.05）。
- **下一步**：拿到解密后的视频后，转成 WebM，按上表在 MONITOR_00–02 上同步播放（轨道和屏幕的绑定在场景 PlayableDirector 的 m_SceneBindings 里）。

## ChatGPT 追加：アイノウ 开场屏幕与文字（2026-11-20）

- `MONITOR_00` 的原生 Unity `ParentConstraint` 没有被导出，导致 3.67–9.15 秒的视频屏幕停留在舞台中，特写时跑到镜头之外。`E:\SCSP_Live\work\export_constraints.py` 现在导出单源、全权重且位置和旋转轴完整启用的原生父级约束。重新生成的 `output/scsp-aiknow/constraints.json` 新增 go 809 跟随 go 50 的记录，原有自定义约束和摄像机数据保留。
- `live-stage-rig.js` 执行这些父级约束并将其子网格纳入镜头锁定的前景分类。`live-stage-timeline.js` 支持动画驱动的 `m_TranslationOffsets.Array.data[0].x/y/z`，每帧先恢复原始偏移，再写入动画值，支持往返拖动。该实现目前只覆盖导出器筛选的单源完整权重约束。
- 开场文字与其他文字共享 `AllinOne` 材质的着色器 uniform。其他文字的淡出把共享的 `gkGain` 设置为零，导致开场文字一同消失。Timeline 为需要动画的材质副本单独保存 `gkGain` 和 `gkMainAlpha`，并将 `_MainAlpha` 曲线写入对应 uniform。无动画的共享材质不再受到影响。
- 左侧灰色方块来自手机裂纹网格 `Crack`（go 802）。其 `Prism/Unlit/Transparent` 材质附带了无关的 Unity 不透明混合属性，原来错误地按不透明绘制。`live-stage-materials.js` 在没有显式透明混合参数时使用该着色器的透明混合方式。中央 `CaptureDisplay` 保留启用，曾短暂误隐藏，最终已恢复。
- 更新 `live-player.html` 和 `live-player.js` 的模块版本号。浏览器逐帧寻帧检查 0、2.3、3.4、4.3 和 7 秒，确认灰色遮挡消失、中央紫屏以及「アイノウ」「ダイスキ」文字可见，4.3 和 7 秒背后的视频可见，7 秒父级约束偏移为 y = -2.6。检查使用了导出时相同的 `screenVideos.seek` 路径，未重新导出完整视频。
- `node --test (Get-ChildItem tests/live-*.test.mjs | ForEach-Object { $_.FullName })` 通过 46 项。浏览器检查使用 Edge 的 SwiftShader。中央紫屏的饱和度仍高于参考 MV，动态 CaptureDisplay 的完整游戏内捕获行为尚未核实。用户要求暂缓镜头偏移问题，本轮没有修改镜头参数。

## Claude 追加：URP Bloom 散射（2026-11-20）

- 舞台层的 URP bloom 原先沿用 VLBloom 的上采样，把每层叠加起来，所以小熊和回形针过亮。改为 URP 的做法：每层 `mix(high, low, scatter)`，其中 scatter = lerp(0.05, 0.95, Bloom.scatter)，アイノウ为 0.7 → 0.68。
- 实现：`gakumas-post.js` 的 `gkUrpMix`（−1 时保持 VLBloom 的叠加），`scenePost` 的 `bloom.urpScatter`。只有 `live-player.js` 的舞台层传入，学马不受影响。
- 对照图：`E:\SCSP_Live\work\aiknow-bloom-scatter.jpg`。

## Claude 追加：アイノウ 开头先暗后亮（2026-11-20）

- **原因**：开头 0–3.67 s 镜头前有一块 PRISM.CaptureDisplay 手机屏。主层是游戏运行时的实时截取（镜头看到的暗场景），副层是亮紫色屏幕；时间线在 1.68–1.88 s 把 `_MainAlpha` 降到 0，截取消失、亮屏（带「アイノウ」字样）显现。导出里只有 64×64 的占位贴图，我们原先把它画成发光面板，开头因此偏亮。
- **转换工具**：`build_live.py` 通过 RecoveryEvidence 的脚本 meta 识别 CaptureDisplay，写入 `live.json` 的 `captureDisplays`，并在 `checks` 中报告。`screens` 加入保留字段，重建不会再丢掉 GPT 写的屏幕视频配置。
- **播放器**：`hideCaptureDisplays()` 每帧在时间线之后执行，只显示副层，不透明度为 1 − `_MainAlpha`。开头亮度曲线与 MV 一致（0–1.2 s 为 10–12，MV 为 9–12；2.1 s 均为 37）。
- **时间线导出**：`export_timeline.py` 补上 Chromatic Aberration（`fdbd5047`）和 Glitch（`d8f225e9`）。色差已接入后处理（开头强度 1，40.57 s 闪光时强度 5）；Glitch（扫描线抖动、色偏）播放器还没实现。Lift Gamma Gain Track 属于依赖里的 SleepN，不是アイノウ的，不导出是对的。

## Claude 追加：Glitch 效果（2026-11-20）

- 游戏最终合成着色器的第一段（cb0 第 135–137 行）就是 KinoGlitch 的 AnalogGlitch，参数换算与截帧常量完全一致：jitter 0.5 → 位移 0.00825、阈值 0.4；shake −0.25 → −0.05；drift 0.25 → 0.01。
- 实现在 `live-screen-tint.js`：`setGlitch(params, time)` 加一个全屏 pass，在色调之前对合成好的画面重新采样。time 取 Live 时钟，导出视频时结果确定。
- three r152 的 `copyFramebufferToTexture` 在这个 context 上报 INVALID_ENUM，所以改用 WebGL2 的 `blitFramebuffer` 把画布复制进 render target。
- アイノウ 在 1.78–2.05 s 和 3.05–3.25 s 有扫描线抖动加色偏，与 MV 对照一致。

## ChatGPT 追加：アイノウ 开场视频与角色分层（2026-11-20）

- 用户反馈 5.7 秒及 8–9 秒视频平面遮住角色。5.7 秒时角色胸口离开画面，原先只检查胸口的逻辑误认为画内没有角色，将摄像机约束的视频平面分到了前景。`live-actor-layers.js` 现在用头部和胸口附近的范围检查视锥，`live-stage-rig.js` 也将直接挂在 LiveCamera 下的画框纳入镜头锁定物体的分层。
- 8–9 秒时视频平面本身的深度会落在角色前面。アイノウ 的 `live.json` 为 `MONITOR_00` 轨道（go 809）设置 `behindActors: true`，`live-player.js` 将这个轨道的网格传给 `LiveStageRig`，使其在舞台层渲染。画框继续放在角色前面。其他屏幕按原有深度规则处理。
- 浏览器在 5.7、8、8.5 和 9 秒验证视频在角色背后、画框在前景，未发现页面错误。此验证调用了逐帧导出同用的 `screenVideos.seek` 和 `applyFrame`，未重新导出完整视频。`tests/live-*.test.mjs` 共 48 项通过。

## Claude 追加：聚光光锥与个人光对比（2026-11-20）

- **光锥偏暗的主因是 Fresnel 公式错了**。截帧 vs/ps 49067/50078（固定灯光锥 `Light0N_cone`，与 `Conelight0N` 同一个网格、同一个 AllinOne 着色器）显示：顶点着色器输出带符号、不取绝对值的 N·V；像素着色器算 `f = pow(max(N·V·_Con + _Off, 0), _Pow)`，`_Inb` 为 1 时取 f，为 0 时取 1 − f，同时乘颜色和 alpha。原实现是 `1 − (pow(1 − |N·V|, _Pow)·_Con + _Off)`，光锥侧面大多只剩 0.1–0.2，背面也会算进来。截帧像素核对：N·V = 0.076 时 f = 0.076，与输出 alpha 吻合。
- 同一着色器在 `_Alpha`（时间线的 `AlphaReceiver`，即 `script_0xD0E0396A`）之前把 rgb 截到 2，已补上。AllinOne 改为在 gamma 空间计算（贴图和 `_Color` 先转回 gamma，输出再转回线性）。
- 光锥贴图方向已核对：截帧的 32×32 BC7 是 `Grad03`（属于 `LightModel_Cone01`），按 Unity 的方式自下而上上传；我们的 UV 处理是对的，不需要翻转。
- **个人光对比**：PersonalLight 的 0.5（亮）和 0.25（暗）是 gamma 值，换成线性约为 0.22 倍，不是 0.5 倍。`applyLighting` 改为按 sRGB 解码后的比值计算 keyColor（亮 ≈1.0，暗 ≈0.24）。32.4 s 时右侧的人亮、另外两人变暗，与 MV 一致。
- 这两项都在播放器里修改，转换工具不需要改。对照帧：`fr_94.0` / `pg_32.4`（scratchpad）。

## Claude 追加：41–44 s 镜头与全片镜头检查（2026-11-20）

- **原因**：镜头 25（40.57–44.12 s，BustUp，目标站位 3）开头时角色弯腰侧倾，头偏离根节点约 0.2 m，随后直起身。播放器原先对所有角色镜头都跟随头部摆动，结果镜头跟着头横移，角色偏到画面右侧（44 s 时头在 x≈0.94），而 MV 里角色一直居中。
- **规则**：游戏镜头数据里，アイノウ 和 TokyoG 的全部角色镜头都是 `useStartTargetData: true`、`moveTrace: -1`。scsp_mmd_tools 对 `moveTrace < 0` 把锚点固定在镜头首帧；`useStartTargetData` 的分支完全不读取 moveTrace。播放器改为：`startTarget` 为真或 `moveTrace < 0` 时，镜头锚定首帧的 targetBasePoint + targetNormalized，不再跟随；其他情况跟随头部。`?trace=sway|head|root|none` 可强制一种模式，用于对照。
- **转换工具**：`build_live.py` 和 `prepare_live.py` 给每个镜头写入 `startTarget`；`diagnose()` 新增 `cameraTrace` 检查（アイノウ：60 个锚定首帧，0 个跟随），旧 live.json 缺少该字段时报 `cameraTraceField`。アイノウ 的 live.json 已补上该字段，备份在 `.build/live.before-start-target.json`。
- **全片检查**：在 74 个镜头各自 65% 处截图，对照 MV、不跟随、跟随摆动三种画面，见 `E:\SCSP_Live\work\camera-scan-aiknow\scan2_*.jpg`。两种模式只在 #16（27 s）和 #25（41–44 s）有明显差别，两处都是不跟随与 MV 一致。
- **对照注意**：画布必须是 16:9（视口 1280×776 时画布为 1280×720）。1280×664 的画布与 MV 比时，会显得整体右移、偏大。
- **仍有偏差**（待查）：
  - #25 结束时（44 s）比 MV 紧约 25%；
  - #29（51.3 s，UpperUp [1]）MV 是近景，我们是两人中景；
  - #30（53.6 s）我们偏紧，头顶被裁；
  - #39（62.5 s）和 #65（103.3 s），都是 FaceUp [3]，眼睛在画面里比 MV 低很多；
  - #50（74.9 s，Stage）比 MV 紧，裁到膝盖；
  - #72（109.7 s）比 MV 宽。
  - 其他镜头构图与 MV 基本一致（差别主要来自角色体型和服装不同）。

## Claude 追加：着色器可直接从资源包取得（2026-11-23）

- **结论**：游戏的 DX11 着色器字节码就在资源包里，不必截帧。SCSP 资源包是 Unity 6000.1.16f1、平台 StandaloneWindows64，着色器的 `platforms` 为 [4]（D3D11）。AssetRipper 导出的 `.shader` 只有属性块；完整程序在原始包里，下载器的 `cleanup_work` 会删掉原始包，本机游戏缓存 `E:\SCSP\imasscprism\D\<前两位>\<file id>` 仍有。文件开头多 4 字节，后面是普通 UnityFS，不涉及解密。
- **核对**：AllinOne（`o4lx6va/allinone.shader`，file 5W5SXQ4UUXJWDLZI7UWMCE5QUM）解出 168 个 DXBC（91 个不重复，78 个关键字变体）。三份截帧里 9 个 AllinOne 程序的哈希全部在包里，包括光锥的 ps_50078 和 vs_49067。用 Windows 自带 `d3dcompiler_47.dll` 的 D3DDisassemble 反汇编，指令与 RenderDoc 导出逐条一致，只有字面量写法不同；经 `dxbc2glsl.py` 翻译后，与 golden 版本只差 harness 的 2×2 uniform 输入。
- **参数名**：每个 pass 的 `m_NameIndices` 与 `m_CommonParameters` 给出常量缓冲布局和名称，例如 UnityPerMaterial 第 11 行 = (_CenterEditY, _FresnelSwitch, _Pow, _Inb)，第 12 行 = (_Con, _Off, _WaveSwitch, _Wlen)，_Alpha 在 [7].y，_Color 在 [6]。截帧时推测的映射全部正确，以后不用再猜。
- **覆盖**：アイノウ 舞台用到的 bloom、finalpass、lightobjectadjust、texture、texture_cutoff、texture_add_scroll_lightadjust、unlit-alpha、billboadlensflare、allinone 等已能解出。uber 的压缩块分多段，脚本还没拆；groundplane、texture_cubemap、lighteffect、lit、unlit 需要 アイノウ 完整 manifest 里的 file id（现存 manifest 被裁剪过）。
- **脚本**：`E:\SCSP_Live\work\shader-from-bundle\`（disasm.py、to_rdc.py、dxbc_scan2.py、survey.py），尚未接入 `build_live.py`。

## Claude 追加：Summer Night Paradise（167_nightp）免截帧转换（2026-11-23）

- **下载**：用 SCSPDownloader 的本地接口（127.0.0.1:8765，`/api/plan`、`/api/download`）提交。单任务最多 100 个直接选择项、同时最多 5 个任务。主任务 `35a36fd6c7dd`（用户放在 `E:\download\35a36fd6c7dd`）：歌曲 8 站位 + 场景 + 全部音乐 + IK 动画，226 文件，勾选附带原始包；其余 cutscene 与镜头变体分 5 个任务。
- **下载器缺项**：歌曲配套不含 `<code>_scenecreate.json`，已从任务 `39cf62c9c094` 复制到主任务 `raw/root/raw/`。nightp 的站位与动作不是一一对应（位置 1 跳动作 07 等），缺这个文件会全部错位。
- **转换工具**：附带原始包时下载器把 raw 文件放在 `raw/<资源 id>`，不是 `data/`。`build_live.py` 新增 `raw_file()`，两处都查（也查 manifest outputs）。无截帧参数，转换成功：8 站位、60 镜头、158.8 s，输出 `output/scsp-nightp/`。
- **磁盘**：E: 满导致烘焙失败。已把 retarget 工程中旧的 TokyoG、アイノウ 烘焙输入（共 1.5 GB，结果已在 output）移到 `G:\SCSP_bake_clips_archive`，未删除。
- **播放器人数**：`live-cast.js` 去掉 4 人上限，人数等于歌曲站位数；默认阵容之后按角色列表补足。`isValidLiveCast` 新增站位数参数。
- **浏览器检查（1280×720）**：8 人加载、播放、队形和全景正常。未处理：泳池水面 `Prism/Effect/Water` 画成黑底白纹；浮球灯 `ballLamp01–16` 固定绿色（时间线有 8 个未识别脚本字段，可能控制灯色）；激光 `Texture_Add_Scroll_Custom`、`URP/Lit` 无专门处理；10 段分屏 cut scene 和 3 个 IK 动画（`167_nightp_ik_ch01head_ch02lhand` 等）未接入。没有 MV 参考，镜头未对照。

## Claude 追加：nightp 水面与浮球灯（2026-11-23，按资源包着色器实现）

- **方法**：`E:\SCSP_Live\work\shader-from-bundle\extract_shader.py <bundle> <out>` 从下载器保留的原始包里取出 DX11 程序（d3dcompiler 反汇编）和带名称的常量缓冲布局。不需要截帧。
- **LightObjectAdjust**（`3lp2dva`）：编译后的公式是 主贴图（_MainTex_ST + 时间轴时间 × _SpeedM/MY）× 顶点色 × _LightTex（未设为白）× _Intensity × _Color.rgb，在 gamma 空间、不截断；常量缓冲里没有 `_LightInfluence`。原来走 `patchScroll`（只加 LightTex，且无 LightTex 时丢掉 _Intensity），浮球灯只有三分之一亮度。新 `patchLightObject` 照编译结果；`Texture_Add_Scroll_LightAdjust` 仍走 `patchScroll`。影响 アイノウ 的 Floor_Bottom、TokyoG 的 `common_light_plane_low`：アイノウ 32 s、TokyoG 60/135 s 目测无变化，穹顶灯板未单独核对。
- **浮球灯颜色**：时间轴的 8 个未知脚本字段中，4 个是 `PRISM.Module.MaterialPropertyReceiver.ColorReceiver.color`（r `0x36EEC92`、g `0x6EB30879`、b `0x1ED9FCF6`、a `0x87D0AD4C`），每个球灯一条轨道（蓝 6、绿 3、粉 3、Default 4）。`live-stage-timeline.js` 写入 `_Color`；alpha 只用于透明材质（蓝、粉的 a = 0，不透明着色器只读 rgb）。`build_live.py` 不再把它们列为未知。另 3 个是手部 IK 权重（`HandIK_AnimObjs`），1 个是聚光灯 AlphaWave 开关，未接入。
- **水面**（`buzmwbq/water`，`Prism/Effect/Water`）：`patchWater` 照像素着色器实现：整数哈希值噪声扰动法线、GGX 高光、扭曲贴图偏移主贴图、散射、按水面以下深度混合、_TextureColorInfluence、平面反射 ×（1 − V·N）× _ReflectionStrength。反射来自第二个 `LiveFloor`（水面 y = −0.20 m），只含偶像，游戏中是整个场景。顶点波浪（3 cm）未做。主光方向取 Rotation 片段（`setMainLight`）。
- **浏览器检查**：1.5、7、118、147.5 s 截图：水面深蓝带波纹，118 s 偶像倒影；浮球灯分色并发光。
- **排障记录**：Browser pane 隐藏时页面拿不到动画帧，偶像预加载会一直停在“正在加载偶像模型…”，并非代码问题；显示 pane 后立即完成。

## Claude 追加：nightp 激光、烟花、光照与导出流程（2026-11-23）

对照 MV（MV 时间 ≈ Live 时间 − 0.06 s，按音频互相关对齐；MV 1920×888）和 6 份截帧（`E:\SCSP_Cap1\analysis\nightp1..6`，`rdc/analyze_all.py` 批量分析）。

**导出流程修正（都在自动转换里）**
- **着色器固定状态**：新增 `export_shaders.py`（build_live 步骤 `shaders`）：从原始包读每个着色器各 pass 的混合、ZWrite、剔除、队列标签和带名称的常量缓冲，写 `stage/shaders.json`，并把 DXBC 反汇编放到 `.build/shaders/`。播放器 `unityBlend` 优先用它：Texture_Add_Scroll_LightAdjust 的 pass 固定 SrcAlpha/One（原来按材质属性画成不透明，地上的白块）；水面 One/OneMinusSrcAlpha，alpha = 深度系数，池底和 Logo 透出来。`--game-cache` 或 `SCSP_GAME_CACHE` 可补任务里没留的包。
- **时间轴变体**：轨道组里的画质（Grade_01/02/03，GradeHigh）和角色变体（`_Mei`、`_Other`）是游戏运行时选择的，资源里的 mute 只是编辑状态。`live-stage-timeline.js` 新增 `resolveTrackVariants`：同一对象取最高画质；`Name_<偶像>` 在原阵容有该偶像时启用，否则用无后缀或 `_Other`；对象名里的 `_Grade_NN/_GradeHigh` 也按画质比较。阵容取自 live.json 的口型名。アイノウ、TokyoG 结果不变。
- **特效触发**：烟花、激光、泡泡、星星、心形等是 `PRISM.Legacy.EffectController` 物体，由时间轴 NotificationTrack 上的 `EffectPlayMarker`（m_Time、_effectName）触发，持续 `_lifeTime` 秒（999 为一直）。`export_timeline.py` 把它们导出为激活轨道（`source: effectPlayMarker`），共 53 条。
- **粒子材质**：`export_particles.py` 为每个粒子系统写 `materials`（着色器名、贴图 particles/...、_ST、floats、colors、关键字）。
- **反射探针**：新增 `export_reflection_probe.py`（步骤 `reflection`）：RenderSettings.m_CustomReflection 的 EXR 横条拆成 6 面 PNG（按峰值归一，`scale` 记在 `stage/reflection.json`）。

**播放器**
- `live-particle-sim.js`：通用、可寻帧的 Unity 粒子模拟（每粒子从出生按 1/30 s 积分，哈希随机数）：发射率/爆发/循环、形状、起始寿命/速度/大小/旋转/颜色/重力、颜色/大小/旋转随寿命、速度/力、限速+阻尼、贴图序列、出生/死亡子发射器、拖尾、广告牌/拉伸/水平/垂直/网格渲染。激活窗口由加载时 30 Hz 扫一遍时间轴可见性得到（烟花由动画里的 m_IsActive 控制）。粒子材质：Mobile/Particles/Additive、Texture_Add_Scroll_Custom（激光：贴图 × 粒子颜色 × _Intensity）、AllinOne（主贴图 × 遮罩）。有 materials 字段的导出才启用，旧导出仍走原来的简单精灵。
- `patchCubemap`（Giken/3d/Texture_Cubemap）：按字节码的 URP PBR：漫反射 ×(1−金属度)、F0、主光 GGX、反射探针按粗糙度取 mip、Schlick 菲涅尔。泳池浮具（金属 1）不再是纯白。
- 结果：烟花（116 s 起）、激光（52 s 起）、泡泡、池底 Logo 透过水面、浮具、灯板白块都已接近 MV。测试 174 项通过。

**还没解决**
- 后期：SoftOverlay（权重 0.3 的柔光雾）未实现；Bloom 强度 20–50（nightp）在近处光束上会过曝（68 s）；整体调色（LGG 偏紫、饱和/对比 +15）与 MV 仍有差距，idol 偏亮。可用截帧里 uber/softoverlay 着色器（已在 `.build/shaders/Hidden_PostProcessing_*`）对照实现。
- 泡泡数量明显多于 MV；烟花周围偶见烟雾方块（AllinOne 的 SubTex 分层未实现）。
- 聚光灯 AlphaWave 脚本字段（`0xD63177A8`）和手部 IK（3 个字段）未接入；`RadialBlurClip`、`SwitchModelClip`、`PhysicsWindClip`、`ColorCurves` 等时间轴类型未导出。
- 分屏 cut scene（sequence.json 的 10 段）不播放。

## Claude 追加：nightp 调色与泛光（2026-11-23）

截帧 Uber 解读（nightp1–6，`.build` 里的 URP 后处理不在歌曲包里，按截帧 DXBC 读）：场景缓冲存 gamma 值，Uber 先转线性；Bloom 纹理平方解码 × 强度（20）× tint 加到线性图；暗角来自场景 Volume profile（0.2/0.2，上传为 ×3、×5）；曝光后截断到 LDR；内部 32³ LDR LUT 调色；最后加屏幕边缘色层。SoftOverlay 的启用标志在 6 份截帧里都是 0（权重 0.3 已上传但不应用），所以没有实现。
- **Bloom**：URP prefilter 对 gamma 值缓冲做阈值（阈值按 Unity 转线性，1.2 → 1.49），所以只有 gamma 值 > 1.49 的像素泛光。我们原来对线性缓冲做阈值，泛光范围大得多、×20 后过曝。`gakumas-post.js` 新增可选 `gammaSource`（默认关），Live 播放器打开。共享模块缓存键统一改为 `20261123-scsp-gamma-bloom`。
- **Volume profile**：`export_timeline.py` 读取场景全局 Volume 的 profile，把覆盖的参数写入 timeline.json 的 `volume`；`StageTimeline.effects()` 把它作为时间轴片段下面的默认值。nightp 因此有了 0.2 的暗角和 Bloom 默认阈值/散射。
- **调色核对**：截帧 LUT 与时间轴 LGG 片段（0–106 s、108–158 s 相同）+ 饱和/对比 15 吻合，误差 1.6%（8 位精度内），说明我们的调色公式正确；中间调明显偏蓝是游戏本身的设定。
- **白色过曝的真正原因**：68 s 等处整片白是 splash 的子发射器 `circle01`（水波环，mesh 粒子，起始大小 30–35）被画成 1×1 方片 ×30。改为用子发射器自己的网格（1.9 cm 的环，×30 ≈ 0.6 m）。没有粒子材质的系统不再绘制。
- **还没解决**：偶像整体比 MV 亮约 1.5 倍、偏白（MV 偏淡紫）；地面比 MV 亮、阴影不够蓝。这来自场景和偶像光照（我们的偶像着色不是 SCSP 的），不是调色或泛光。泡泡数量仍多于 MV。

## Claude 追加：nightp 硬边照明与多余光斑（2026-11-23）

- **硬边的根源：贴图环绕方式丢失。** `export_texture_wrap.py` 原来只查 `Assets/Texture2D/`，nightp 的贴图多在 bundle 名文件夹（如 `mijrurq/`），环绕方式全丢、一律按重复处理。水下聚光灯、灯柱光束用的是 64×64 光斑图集，UV 在 −0.5～1.5，原本是镜像（wrapU/V = 2），按重复采样就把图集里的白块铺出来，成了硬边白条。现在全 Assets 搜索，并把粒子贴图（`particles/…`）也写进 texture-wrap.json；粒子模拟器优先用它。build_live 的 wrap 步骤移到粒子之后。
- **灯板公式**：`Texture_Add_Scroll_LightAdjust` 按字节码改为 主贴图 × _LightTex（第二套 UV）× _Intensity × _Color（gamma，SrcAlpha/One）。仅对带 shaders.json 的新转换生效，旧歌保持原来的调过的路径。
- **特效物体**：时间轴导出 `effectControllers`；没有任何正在播放的标记轨道的 EffectController 物体保持隐藏（例如被画质变体静音的 Laser_B_Grade_01，原来 20 秒就出现激光）。
- **Receiver 默认值**：导出了场景里 122 个 MaterialPropertyReceiver 的序列化值（`receivers`），但 MV 2 秒处 logo（AlphaReceiver 0）和水下聚光灯（ColorReceiver 黑）都可见，说明它们只在被时间轴动画时生效。播放器默认不应用，`?receivers=1` 可对比。
- **粒子贴图**：默认 clamp（平铺或滚动时 repeat），烟花光晕的方形硬边消失。
- **还没解决**：岛上地面（GroundPlane，URP PBR + 平面反射 + 附加光源）比 MV 亮、偏橙；36 s 一类的扫射聚光灯光束（AllinOne 光束 + AlphaWave 脚本）；天空；偶像亮度。

## Floor (Giken/3d/GroundPlane), 2026-11-23

- The capture's floor program is ps 1372214 in nightp1 (hash de1163dd…). It is a different build of the bundle's GroundPlane (2e44h7g p0_ps_022 has the same structure), so hash matching against the bundle fails. It was identified by its textures: 128² main/normal maps, a 1024² RGBA8 planar-reflection render target in t4, and a 92-byte structured buffer.
- Formula, in gamma: albedo = tex × _Color; diffuse = albedo × (1 − _Metallic); F0 = mix(0.04, albedo, _Metallic). It is lit by main light × mix(1, cb0[131], _LightInfluence) × N·L × (diffuse + sqrt(D·F·V)), where a = max(r², 1/128) and V = 1/(LH²(1−k²)+k²), k = a/2. Then F0 × planar reflection is added, and the result is clamped to [0, 8].
- Across all six captures: cb0[131] equals the main light colour; the SH ambient is 0; there are 0 additional lights; shadow strength is 0. The light (0.627,0.693,1)×0.85 is the 9.6–52.5 s Lighting clip.
- Player changes:
  - `patchGroundPlane` in live-stage-materials.js, used only when shaders.json has the pass. It replaces patchStageLight for these materials; the `_LightInfluence` receiver drives gkGround.z.
  - live-player.js has a `groundMirror` LiveFloor at the largest GroundPlane's height. It renders stage + idols, hides the GroundPlane meshes, and uses layers 0/STAGE/FRONT.
  - `LiveFloor.renderReflection(..., { hidden, layers })`.
- Drop shadows are now multiplicative: dst × mix(1, planeDropShadowColor, α). nightp's shadow colour is pale blue, so alpha-blending it brightened the darker floor. For black shadow colours the result is unchanged.
- MV check at 12/28/56/92/132 s: the floor is dark blue in the first half, magenta at 92 s, and the island is warm at 132 s (still slightly brighter than the MV). Fps did not change measurably.
- Open: the pale disc at the bottom of the 56 s shot is a different (non-GroundPlane) object.

## 聚光灯 / Unity 约束 / 星星爱心（2026-11-23，未完成，额度用尽时中断）

用户反馈：
- 37 s 左右的顶部聚光灯光锥和地面光斑没有做。
- 后排聚光灯不够亮，而且后半段应该会改方向。
- 22–24 s 的星星和 32–33 s 的爱心：原版是"画出来"的动画加粒子消散，我们只显示贴图或完全不出现。

### 已完成（未提交，未跑完整对比）
1. **renderer-off 隐藏子物体的 bug**（live-player.js loadStage）：GLTFLoader 会把带 mesh 的节点直接变成 Mesh 对象。`light_neck` 自己的渲染器是关的，原来对它设 `visible=false`，连带把子节点 LightCone01 也藏了。现在改成给它自己的图元换上 `HIDDEN_MATERIAL`（visible:false），子物体照常显示。修完后 37 s 两道顶部光锥和中间的地面光斑都出来了。
2. **Unity 内置约束**：
   - 场景里有 39 个 AimConstraint（895512359）、9 个 PositionConstraint（1818360608）、19 个 ScaleConstraint（1818360610）。之前完全没导出，constraints.json 里只有 follow 和 parent 两类。
   - `E:\SCSP_Live\work\export_constraints.py` 新增 `unityConstraints` 字段，每条为 {type, go, enabled, active, weight, axes, sources[{go,weight}], rest, offset, aim/up/worldUp/worldUpObject/upType}。nightp 已重新导出（67 条）；build_live 里不需要新增步骤。
   - 新模块 `live-unity-constraints.js`：
     - `UnityConstraints`：按深度排序，每帧跑两遍。语义是 sources 的加权结果按 weight 与 at-rest 值混合，未受影响的轴取 at-rest 值。Aim 用正交基构造，在 X 镜像下保持等变；部分轴约束按 Unity 欧拉角（YXZ）逐轴处理。已核对：大部分约束的 at-rest 等于节点原始姿态。
     - `updateMountPoints`：把 `MountPoint/mtp_char_NN_<Bone>` 移到站位 NN+1 偶像的同名骨骼上（模型里有 `Spine`）。
   - live-player.js 在 `orderActorLayers` 之后、`rig.update` 之前调用 `updateMountPoints` 和 `unityConstraints.update()`。
   - 时间轴：live-stage-timeline.js 识别 `m_Weight` + classID 曲线，写到 `node.userData.unityConstraintWeight[type]`；每帧复位时删除，blendPoses 也会混合它。
3. **轨道最后一个 clip 的后外推**：Unity 把最后一个 clip 的 m_PostExtrapolationTime 序列化成 0，但 Hold 实际持续到时间轴结束。`clipTime(clip, time, last)` 对最后一个 clip 不再限制时间。这个改动对所有歌生效，影响的是 effect 和 animation 轨道。
   - 原因：后排灯的 ConstraintWeight 在 50.3 s 的 On clip 之后回落到场景值 0，灯头退回静止姿态。
   - 改完后 175 个测试通过，但还没在浏览器里复查。
4. 缓存键：live-player 中 timeline 为 `20261123-constraints-v1`，constraints 为 `constraints-v1`，floor 为 `floor-v5`，materials 为 `ground-v1`。

### 下一步
- **复查**：重新加载，看 50 s 之后后排灯是否跟着 Ctrl/Aim_Neck 动画转向。可用 gkCap 截帧，与 `scratchpad/mv/mv_0NN.jpg` 对比（已补抽 21/22/23/24/32/33/34/37/45/60/70 s）。
- **光束亮度**：
  - 后排光束是 `ef_Lv_041_Light_Spot_Beam_Var/offset_Beam` 下的 `ms_Lv_041_Light_Spot_Beam_A(_Inside)`，材质为 AllinOne `mt_Lv_167_Light_Spot_Axis_Beam(_Inside)`，opacity 0.5。
  - 光束长度由 ScaleConstraint 跟随 `Ctrl/Scl_Beam`。
  - 正要读这两个材质的 floats/colors/texs，再加 LightCone01 / LightSpot01 / spike_light01，查为什么比 MV 暗。可能涉及 AlphaWave 脚本 0xD63177A8、Fresnel、_MainAlpha，或 `_ScriptAlpha`（0xD0E0396A，TopLightCone 的 Lit_On 0→1）。
  - MV 里顶部光锥更白更亮。
- **星星 / 爱心**：
  - 星星：`ef_Lv_167_Star/Constrain/offset/Star`，材质 mt_Lv_167_writeStar（AllinOne）。
  - 星星连线：`ef_Lv_167_StarLine/handParticleLine01R_01`（手部粒子线，子发射器 sub01_particle01R_01、sub01_Star01R_01）。
  - 爱心：`ef_Lv_167_Heart/Constrain/offset/Heart/Heart_Marge`，材质 mt_Lv_167_Heart_01。Heart 的 Constrain 是 PositionConstraint（只约束 Y），跟随 mtp_char_00/01_Spine。
  - 激活时间：Star 22.3 s 持续 1.4–1.6 s，StarLine 22.3 s 持续 5 s，Heart 31.7 s 持续 10 s（EffectHigh 组）。
  - 原版"画出来"的效果很可能是 mask 或 dissolve 参数被动画驱动，要查对应 anim 曲线（材质属性 / 脚本字段），以及粒子的 trail 和 sub-emitter（particle-inspect.json）。
- 37 s 前景右下那个大蓝色"圆盘"是 BGLight/Float 球灯，位置和 MV 不一致，待查（Float/Move 动画）。
- 完成后跑 `node --test tests/`，再更新本节。

## 星星（22–24 s）与爱心（31.7–33.6 s）（2026-11-23）

数据来源：
- 截帧对时：用 cb0[132] 的 `_Time.y` 对应歌曲时间。nightp3 ≈ 23.5 s（星星），nightp4 ≈ 32.9 s（爱心）。
- 新探针 `E:\SCSP_Live\work\rdc\draw_probe.py`：在 qrenderdoc 里导出指定 eid 的 ps/vs 常量和画完后的 RT（RT 上下颠倒）。
- 驱动脚本在 scratchpad 的 `run_probe.py`。星星是 nightp3 的 eid 17710，爱心是 nightp4 的 eid 18654，材质常量与我们的推断一致。

转换器：
- **Infinite clip**：没有 clip、直接录在轨道上的动画（m_InfiniteClip）之前完全丢失，nightp 有 21 条，包括星星/爱心的描绘、IK、灯的 Scale/Aim。export_timeline 现在把它们导成 start 0、post hold 的单个 clip（`infinite: true`）。
- **脚本字段哈希**：`script_0xHASH_*` 里的 HASH 就是字段路径的 crc32，例如 `alpha`、`color.r`、`mainTexST.z`、`lightInfluence`。
  - live-stage-timeline 的 `SCRIPT_FLOATS` 改为按哈希查（`scriptFloat()`），新增 MainTexSTReceiver（`_MainTex_ST.xyzw`）和 LightInfluenceReceiver。
  - build_live 诊断用场景 MonoBehaviour 字段名解出未知哈希，目前剩：HumanoidIKTarget.weightHip/HandL/HandR、WaveSwitchReceiver.waveSwitch。
- **PositionConstrainLate**（PRISM 脚本，`baseTransform`）：导出为全轴、权重 1 的 Unity position 约束。星星的 Constrain 跟随 LiveCamera，手部拖尾跟随 `MountPoint/mtp_char_00`。

播放器：
- **星星描绘**：MainTexSTReceiver 的 `mainTexST.z` 在 22.28–23.27 s 从 9.77 滚到 −8.12；text02 是 clamp，u 方向 alpha 1→0。AllinOne 克隆材质现在各自持有 `gkMainST`，时间轴可以逐渲染器写入。
- **AllinOne 普通 alpha 混合**（5/10）在 gamma 空间混合：输出 `toLinear(c·a)/a`。星星的 `_Color` 是 (2, 1.8, 1.2)、`_MainAlpha` 0.3；原来先转线性再混合，烧成了实心黄，现在是截帧里那种半透明淡黄。
- **Unity 约束**：
  - 时间轴的 `m_Active`（约束 classID）为 0 时冻结在上一姿态，爱心在 32.1–32.2 s 停止跟随。
  - 约束改在 `rig.update` 之后求解，这样 LiveCamera 已经就位。
- **MountPoint**：
  - 不带骨骼后缀的 `mtp_char_NN` 映射为站位 NN+1 偶像的右手。
  - 依据：站位 1 的右手食指尖在 22.4–23.2 s 依次经过五角星的五个顶点，与截帧里拖尾闪光沿星形分布一致。
  - 这是推断；游戏在运行时挂载 MountPoint。
- **粒子**：
  - **世界空间发射器**（`moveWithTransform` = 1）：播放时记录发射器世界位置，粒子按出生时刻的位置放置。seek 后从头记录，0.1 s 内的音频时钟回跳不会重置记录。
  - **回看窗口**：birth 子发射器在父粒子死后继续存活。回看窗口 = 寿命 + 子发射器回看，`lookbackOf`。
  - **前后层判定**：粒子系统也按发射器深度分到 LAYER_FRONT，`classifyLayers`。挂在偶像 mount 上的系统用偶像本身的深度判定，不扣 0.35 m 余量。
  - **加性粒子**：在 shader 里预乘颜色（One/One），alpha 写覆盖度（最大通道）。前景层经调色 pass 反预乘，原来 alpha 0 的加性闪光在偶像前面会消失。
- 缓存键：timeline `star-v1`、materials `star-v1`、constraints `star-v2`、particle sim `v11`。新增测试 `tests/live-unity-constraints.test.mjs`，共 180 个，全部通过。

对比结果（scratchpad 的 `steps6.jpg`、`heartcmp.jpg`）：
- 22.8–23.5 s 星星逐笔描出，半透明淡黄，居中在偶像面前，手部轨迹有闪光拖尾。
- 24 s 镜头前的闪光在偶像前方，和 MV 一致。
- 爱心大小和半透明品红与截帧一致，33.5 s 消失。

仍有差异：
- MV 里两位偶像的手在心形底部尖端相握。这靠 HumanoidIKTarget 手部 IK（`Attach_HandIK_ch01_RHand` / `ch02_LHand`，权重曲线在 31.88–32.58 s），我们还没做。
- 我们的爱心略偏高。
- 32.0 s 的描绘进度和起笔方向需要再对照 MV。
- 截帧里星形笔画上还有圆环粒子，来自拖尾发射器的 TrailModule 和 line02 材质，未核对。
- 预览页有时只有 2–9 fps，原因未查。帧截图请用逐帧 `applyFrame` 步进（gkStepCap），不要依赖实时播放。

## 爱心层级、浮床、地面反射、角色亮度、cut scene（2026-11-23 续）

### 已修
- **爱心画在偶像后面**：舞台网格只有包围球整个在最近偶像前面才进前景层，爱心太大，永远进不去。`rig.classify(..., { attached, margin })` 现在对挂在偶像 mount 上的物体（`unityConstraints.idolAttached`）用中心深度判断，余量与偶像相同。
- **37 s 还剩个爱心**：同一物体既有激活轨道又有 EffectPlayMarker 时，以激活轨道为准（marker 的 10 s 寿命不再把它延长到 41.7 s）。
- **黑色发光的"圆盘"是泳池浮床**（floater01/02，Texture_Cubemap，金属度 1），有两个问题：
  - 反射探针被 AssetRipper 的 EXR 弄暗了约 50 倍。`export_reflection_probe.py` 现在直接从 bundle 解 BC7 cubemap，按 gamma 空间 RGBM 解码：rgb × a × 5（nightp 所有截帧的 unity_SpecCube0_HDR 都是 (5,1,0,1)）。face 0 与截帧逐像素一致。PNG 用 sqrt 编码（json 里 `encoding: 'sqrt'`），shader 里平方回去。build_live 给这一步传 export 根目录。
  - 位置也不对：Float_Move 是挂在轨道根物体上的曲线（path ''），片段 m_RemoveStartOffset = 1，应当相对首帧（只在 Y 方向起伏）。原来按绝对值套用 X/Z (−10, −9)，浮床偏了约 10 m。export_timeline 现在导出 clip 的 `removeStartOffset` 和轨道的 `offsetMode` / `offsetPosition`，live-stage-timeline 对根曲线按 Unity 规则相对首帧处理。
- **地面反射在某些角度不对**：原来只用面积最大的地面高度做一面镜子，即 2.5 m 高的外圈平台；岛和主地面在 0 m，反射错位约 5 m。现在每个高度一面镜子（`setFloorReflection(map, matrix, meshes)`），镜像渲染时不画半透明特效和粒子（MV 的地面不反射光束和光柱）。
- **角色亮度过高**：`relativeScene` 原来用 gamma 比值，而 personal light 用的是线性比值。夜间灯光 (0.53, 0.59, 0.85) 按线性算是日间的 (0.31, 0.39, 0.88)，偶像变暗、偏蓝，接近 MV。日间 Live 不受影响（比值仍约为 1）。
- **荧光**：nightp3 EXR 探针确认星星 alpha 为 0.3；游戏里笔画后面的缓冲区本身就亮（最高 2.66），笔画像素约 1.1–1.5，越过 bloom 的 knee。我们的星星单独在前景层、背景透明，bloom 源只有约 0.6。
  - 已加：前景层 bloom 光晕会提高 alpha 覆盖（gakumas-post `gkBloomCover` / scene-core `bloom.coverAlpha`，只对 Live 的 frontPost 打开）。共享模块的导入键改为 `20261123-scsp-bloom-cover`。
  - 要真正还原荧光，需要在"偶像 + 前景"合成之后再做 bloom，这是分层合成结构的问题，尚未做。

### Cut scene（sequence 的 cutSceneData）
- build_live：
  - 新参数 `--extra <下载目录>`（可多个）和 `--cut-position 7`。
  - `splice_cuts`：有 cut 相机 json 时，把它的镜头插进 shots（objectList 按 cut 的 unit 映射回主站位）；被打断的主镜头在 cut 结束后以 `visibleFrom` 接着原来的进度播放。
  - 每人一个 cut 的列表（Middle_UCS_01，1:40.5）按 7 号位偶像选：nightp 是 mei，对应 `Cut_..._UCS_01_19`。把她的语音混进 audio.wav（cut 内 1.483 s 开始，取自 01_01 的 Cri Atom Track），口型写进她的 mouth 轨道。
  - `live.json` 新增 `cuts` 报告。
- 播放器：`cameraAt` 和镜头过渡改用 `visibleFrom`。
- 现状：开头 3 个 cut（2.8–9.6 s）的相机已接上，取景和 MV 一致，但偶像不在画面里——cut 有自己的动作（`Mot_167NightP_UCS_00_x_y`，偶像走下台阶等），两次下载都没有。1:40.5 的 mei 语音和口型已接上，相机缺 cut_01_19。UCS_02/03/04 都缺。
- Downloader 里能搜到：`mot_167nightp_ucs_*`（135 项）、`cut_167nightp_*`（223 项）、`cs_167nightp`。尚未下载的共 327 项，约 7.0 MB。
- 下载后要做：
  - 用 `--extra` 重建；
  - 烘焙 cut 动作：00_x 是 .anim + _root.asset，01_xx 是 _body.asset + _root.asset，格式不同，要看 bake 步骤能否处理；
  - 播放器在 cut 窗口里切到 cut 动作和 cut 站位（scenecreate），没有动作的 cut 保留主动作。

### Cut scene 完成（下载后）
- **下载**：经 Downloader 下了 327 项，任务 497053f03b65 / 42490a710995 / 24af1dc1d114 / b70a362866db，目录在 `E:\download\SCSPDownloader-win64\SCSPDownloader\web-downloads\<id>`。
  - 497053f03b65 在导出动画时报"不覆盖已有动画"：00_3_0 既是 .anim 又是 body asset 引用的 clip。资源都已下完，clip 全在它的 `animation-export-work`（body asset 来的 clip 文件名是 `*.anim.anim`）。
- **build_live**：
  - **新步骤 `cutmotion`**（在 live 之前）：`cut_clips()` 按选中的 cut 读 scenecreate 的 animName，`find_clip` 在 `--extra` 目录的 animations/ 或 animation-export-work/ 里找；`bake_clips` 用同一个 ScspBake 烘焙（Unity 项目里放在 `Clips/167_nightp_cuts`），输出 motion/mot_167nightp_ucs_*.bin/json，共 22 个，用时约 52 s。
  - **`cut_actors`**：scenecreate 第 i 个角色 → cut unit 的 chara_id → 主站位。根位移从 bundle 里的 `_root.asset`（rootCurveData 的 pos_x/pos_z）读取，再加上 scenecreate 的 position。结果写进 `cuts[].actors`。
  - **镜头拼接**：cut 镜头保留自己的 end，保证相机路径速度不变；cut 结束后续上的是结束时刻可见的镜头，可能是包着它的另一个 cut 的镜头（04_B 包着 01_19）。
  - 重建命令：`python build_live.py E:/download/35a36fd6c7dd <out> --only cutmotion,live --extra E:/download/1111 --extra <4 个 web-downloads 目录>`。
- **播放器**：
  - 每个偶像预载各 cut 的动作作为第二个 action；cut 窗口内用局部时间和 cut 的根轨迹，主 action 停用。
  - 重叠的 cut 取开始较晚的（`activeCutAt`）。
  - 相机目标 `targetCentre` 用 cut 根轨迹（`rootTrackAt`）。
  - cut 不动的偶像保留主动作、不隐藏：UCS_02 的镜头先拍主站位 3、4，再拍 cut 偶像。
- **对比 MV**：
  - 开头 3.5 / 5.5 / 8 s 偶像走下台阶、走过泳池边、站在躺椅旁，49.5 s 泳池边两人摆姿势，84.5 / 89 / 106 s 都基本一致。
  - 102.5 s 是 7 号位的 cut 01_19，镜头和场景一致。语音用的是这首歌原始阵容 7 号位（mei）的；MV 里 7 号位是录屏玩家自己编队的偶像，所以 MV 里的人和声音不同。
  - 仍有差异：94 s MV 里两人坐在躺椅上，我们的站着；99 s MV 拍腿部特写，我们拍到了脸。可能是我们偶像的身高和比例与游戏不同，导致相对偶像的取景偏移。
- 未做：cut 的表情（`mot_*_exp.json`）、cut 自己的后期和灯光片段、cut 的 HumanoidIK。

## Claude 追加：nightp 56–68 s Bloom 与灯斑复核（2026-11-23）

- **Bloom 阈值修正**：`live-player.js` 已把 timeline/Volume 的线性阈值转换到与 gamma 场景缓冲一致的比较空间。之前 `gammaSource` 会先转换采样像素，却把阈值 1.2 原样比较；Unity 的转换结果约为 1.49，导致 bloom 过早触发。舞台与角色层共用转换后的阈值。HTML 脚本缓存键更新为 `20261123-bloom-threshold-v1`。
- **浏览器对照**：nightp 在 56 s 的城市窗灯泛光明显收敛，68 s 近景仍有高亮，说明 Bloom 阈值是泛光范围过大的一个来源，不能解释全部角色过曝。控制台没有 JS error。140 s 的三组烟花爆发已确认触发且与时间线标记吻合。
- **剩余地面白斑**：56 s 底部椭圆来自 `LightSpot01`，不是 `GroundPlane`。网格是 2×2 的本地平面，材质 `mt_Lv_167_LightSpot01` 使用 AllinOne、`Grad02` 渐变贴图和 SrcAlpha/One 加色混合。`LightCone_Lit_On` 在 32.87 s 和 36.08 s 把相关 `_ScriptAlpha` 淡入到 1。Bloom 修正后核心白斑仍在，MV 同时段未见同等强度，需继续核查灯斑落点、材质亮度及游戏里的后处理位置。
- **AlphaWave 排查**：`script_0xD63177A8` 只出现在 `AlphaWave_Off` 动画，9 条曲线均为常量 0，没有找到 56–68 s 的动态值。因此它不是本时段亮度差异的来源，本轮未给播放器新增特殊处理。
- **剩余光照差异**：68 s 角色高光仍偏白。它与舞台 Bloom 的泛光范围分开，当前跨游戏代演角色的 toon 光照仍可能是主要因素。后排束光、地面白斑和角色曝光还未完成逐镜头校准。
- **验证**：`node --test` 全部 175 项通过，`git diff --check` 通过。改动未提交。

## Claude 追加：1:32–1:48 插入镜头、偶像遮挡、整屏后期、偶像亮度（2026-11-23）

- **"7号位"是动作槽位**（播放器"角色 N"、body `_07`），不是舞台站位。nightp 的动作槽 7 = 舞台站位 1（场景 characterCreateData 的映射），03_3、04_A 和逐偶像的 01 插入镜头都是围绕这位偶像写的（MV 1:32–1:46 都是同一人）。`build_live.py --cut-position` 现在按动作槽位解释（`cut_slot()`），nightp 默认选中 `Cut_..._UCS_01_25`（mikoto 语音），由站位 1 的偶像演出；换角色后就是"角色7"。
- **完全包住另一段的插入镜头不播放**：04_B（自拍、手机丢进泳池，97.8–108.2 s）完全包住 01，MV 里没有出现，`chosen_cuts` 跳过它（live.json 的 cut 带 `skipped`），`--all-cuts` 可保留。插入镜头之间只重叠几帧的交接仍是后开始的优先。
- **03_3_0 根位移被算了两次**：这条动作烘焙后的 Hips x/z 已经包含根位移（(-8.45,-17.08) 对根 (-8.22,-16.64)），播放器再加根位置，偶像跑到 2 倍远处，所以 1:35 只看到一个人。`relative_hips()` 检测到 Hips 跟随根位移时原地减去（再跑一次不会重复减）。根资源的 `pos_y`（躺椅上 0.34 m）已经包含在烘焙的 Hips 高度里，不要再加（加了会悬空，已验证）。
- **偶像被舞台遮挡**：偶像各自一层合成在舞台上，原来躺椅挡不住腿。现在舞台渲染后把它的深度拷成线性深度（`live-player.js` `copyStageDepth`），偶像层合成时用自己的深度比较，被舞台挡住的像素去掉（`gakumas-look.js` `setOcclusion`、`stage-renderer.js` `accumulateTexture(texture, occlusion)`、`live-portrait.js` `presentLayer`/`layerOcclusion`）。偏差 3 cm + 0.3% 距离，脚踩地面不受影响；没有深度的描边像素取周围最近几何的深度。`?occlusion=0` 关闭。
- **整屏后期**：Live 播放器现在走共享舞台的累积路径：舞台、偶像、前景层以线性 HDR 原样叠加，最后由舞台后期一次做 Bloom、暗角和调色（相当于游戏 URP Uber 对整帧做），泛光可以跨层。`?screenPost=0` 回到逐层后期对照。
  - 测量：0:23.5 合成后的原始缓冲最大值只有 gamma 0.75，游戏同时刻缓冲达 2.66，阈值 1.49，所以星星爱心还是几乎不泛光；1:32 的灯能到 2.85，会泛光。星星/爱心的荧光要等笔画和背后偶像的 HDR 亮度对上游戏才会出来，这一步还没做。
- **偶像亮度随场景光变化太大**：nightp 前 1 分钟场景光是夜间蓝光 (0.63,0.69,1)×0.85，之后变成近白 (1,0.94,0.98)×0.88，偶像原来全跟着变：开头偏暗偏蓝，后面发白。现在场景光只有 65% 作用在偶像上，整体 ×0.75（`IDOL_SCENE_LIGHT`、`IDOL_LIGHT_SCALE`）。这对所有 SCSP Live 生效，白天的 Live（アイノウ）偶像也会暗 25%，需要复查。
- 重新转换命令同上一节（`--only cutmotion,live --force` 加 5 个 `--extra`）。180 个测试通过，未提交。

## Claude 追加：星星/爱心荧光（2026-11-23）

- **Bloom 阈值被转换了两次**：上面"nightp 56–68 s Bloom 复核"一节在 `live-player.js` 里把阈值先 `srgbToLinear`（1.2 → 1.517），而 `gakumas-post.js` 的 `sync()` 本来就会再转一次，实际阈值约 2.6、软拐点从 1.3 开始，所以偶像、星星、爱心几乎不泛光。现在 `live-player.js` 原样传 1.2，`sync()` 只转一次（1.517，knee 0.76），与游戏一致。
- **核对游戏 Uber（nightp3 截帧 `E:\SCSP_Cap1\analysis\nightp3`）**：bloom prefilter（ps 1372193）直接对 gamma 值缓冲做软拐点阈值，输出 `sqrt(color × 贡献)`；上采样（ps 1372226）平方 → 混合 → 再开方；Uber（ps 1378892）对 bloom 平方后 × 强度 × tint 加到转线性的画面上。平方只是解开 sqrt 编码，我们的 bloom 纹理存原值，不能再平方（试过，已撤回）。Uber 里还有一个 68×38 模糊图混合（cb0[137].z 开关，即 SoftOverlay，截帧里关闭）和屏幕边缘色、一张 1280×720 叠加图。
- **特效层改在 gamma 空间混合**：游戏的特效画在 gamma 值缓冲里，星星笔画（颜色 (2,1.8,1.2)，alpha 0.3）叠在 0.62 的脸上得到约 1.03，越过 bloom 拐点；我们原来在线性空间混合只有约 0.77。截帧笔画像素均值 (1.04, 0.89, 0.74)。现在共享舞台累积时前景层用 gamma 空间 source-over（`stage-renderer.js` `accumulateTextureGamma`，`foregroundGammaBlend`，Live 播放器打开）。舞台层内部的半透明特效仍是线性混合。
- **学马 LookPass 在 Live 里设为中性**：整屏后期之后原来还有学马的饱和度 ×1.1、暖色和小 bloom，把 MV 的冷色淡紫夜景变暖。现在 Live 播放器调用 `lookPass.setLook({contrast:1, saturation:1, warmth:[1,1,1]})` 和 `setBloom({intensity:0})`（`?screenPost=0` 时不改）。
- **效果**：0:23.5 星星在脸上发白光、有光晕；0:32.9 爱心有紫色光晕；56/68/140 s 变化不大。
- **还没解决**：
  - 1:35 躺椅在 bloom 强度 50、阈值 1.1 下发白光，MV 没有。插入镜头有自己的时间轴（灯光、后期），我们还在用主时间轴的值，这是下一步。
  - 爱心核心 MV 偏粉白，我们是纯品红。
  - 离镜头很近的头发有硬边暗块（改动前就有）。
- 共享模块缓存键：`gakumas-look.js`、`stage-renderer.js`、`live-portrait.js` 为 `20261123-glow`，`gakumas-post.js` 为 `20261123-bloom-square`。180 个测试通过，未提交。
- 注意：在 Git Bash 里用 `printf ... $(grep -c $'\r' f)` 检查换行会误报每行都有 CR，请用 Python 数 `b'\r'`。

## Claude 追加：1:42 台词与口型（2026-11-23）

- **语音起点按各 cut 时间轴读取**：原来固定在 cut 开始后 1.483 s（只看过 01_01/02）。每个偶像的 cut 时间轴（`Cut_167NightP_UCS_01_NN.playable`，在 --extra 下载里）的 Cri Atom Track 起点不同：01_19 为 1.5 s，01_25 为 2.867 s，01_03 为 2.5 s。`build_live.py` 新增 `cut_voice_start()` 读取 CriAtomClip 的 `m_Start`，没有时间轴时才退回 1.483 s 并给出警告。
- **口型按 cut 自己的时钟放置**：口型资源的第 0 帧对应 cut 开始，不是语音开始，也不加它的 offsetFrame（8）。这样口型起点与语音起点相差一两帧：01_19 1.53/1.52 s，01_03 2.52/2.50 s，01_25 2.90/2.92 s。
- **只覆盖 cut 的帧**：口型资源长 45.6 s，原来一直覆盖到 cut 之后，那位偶像在歌曲后面的口型被清零。现在只写入 cut 时长（`frames=duration`）。
- nightp 现在的语音在 103.417 s，口型 103.45–104.02 s 和 104.68–105.77 s，与两句台词对齐。101.7–102.6 s 口型会动但没有声音，这是资源本身的数据。

## Claude 追加：导出 Failed to fetch、手挡眼睛（2026-11-23）

- **导出失败**：`live-export-server.mjs` 原来把上传的 IVF 直接通过管道送进 FFmpeg，请求体只能按 OpenH264 的编码速度读取。整首歌（9528 帧 1080p60，约 300 MB）的上传因此要几分钟。Node 20 默认 `requestTimeout` 为 300 s，超时后连接被断，浏览器只报 "Failed to fetch"。短导出（120 帧）一直正常。
  - 修复：先把上传完整写到临时文件，再让 FFmpeg 读文件；临时文件随请求结束删除。
  - 验证：用 scratchpad 的 `export_harness.mjs`/`export_client.mjs` 发送整首长度的 IVF。新代码 200 MB 上传几秒完成，99.5 s 后返回完整 MP4。旧服务读取用 MV 生成的真实内容 IVF 时只有约 0.8 MB/s。
  - 运行中的 `npm start` 进程要重启后才会生效。
- **眼睛透过手**：眼睛层关闭深度测试，只按脸部写入的模板值 68 绘制。手、身体、衣服原来不写模板，在脸之后绘制并挡在眼前时，68 还留着，眼睛就画到手上。现在 body/clothing/bodyAccessory 在通过深度测试时把这几位清零（`gakumas-passes.js` `actorStencilState`，测试 `tests/actor-stencil.test.mjs`）。这是所有播放器共用的角色渲染，不只 Live。验证：nightp 0:29 手指盖住眼角，修复前眼睛画在手指上，修复后被手指挡住。
- 缓存键：`gakumas-passes.js`、`gakumas-hair-cover.js` 为 `20261123-hand-over-eyes`。182 个测试通过，未提交。
