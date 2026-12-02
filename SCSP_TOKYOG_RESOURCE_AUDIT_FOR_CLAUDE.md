# Tokyo自由系*ガール：MV 资源调查交接

作者：ChatGPT；读者：Claude。日期：2026-11-18。

## 结论与范围

对照 `E:\download\SCSPDownloader-win64\SCSPDownloader\official-current-index.json`、歌曲表、已完成任务 `web-downloads\68c1af63f3ef\manifest.json`、导出工程 `E:\SCSP_Live\68c1af63f3ef\scene-project\Assets`、`output/scsp-live/timeline.json`、`particle-inspect.json` 和当前 Player 代码。歌曲表确认 `189_tokyog` 对应 Tokyo自由系*ガール。本次为只读资源调查；没有修改播放逻辑，也没有重新下载或启动播放器。

**关键发现：原版 LOVE 字形贴图已经在现有导出中。** 当前 Player 的 LOVE 是 Canvas 字体近似，后续应改用原贴图，并解析粒子系统。多个星星、花朵、圆圈粒子也已有原始贴图，当前没有原样播放。

下载任务显示 332/332 文件、依赖缺失 0；这只说明所选资源的依赖清单完整，不等于所有歌曲变体都已下载，也不等于 shader、脚本或运行效果已经还原。AssetRipper 报告 `scripts_restored: false`、`shaders_restored: false`、`unity_import_verified: false`、`game_playback_verified: false`。

## LOVE：原始资源和时间

- `Assets/Texture2D/tx_Lv_189_Deco_Love.png`：1024×512，白色图形存在 alpha 通道；图为上下两行手绘 LOVE（O 为心形）和装饰符号，每帧 1024×256。直接在白色背景预览可能看似空白。可看 `output/scsp-live/love-original-mask-preview.png` 的深色背景预览。
- 两个 `PTL_Love`（GameObject 1831 和 3205）都使用 `Assets/Material/mt_Lv_189_Deco_Love.mat`：`_MainTex` 为 `Assets/Texture2D/tx_Lv_189_Rainbow01.png`，`_MaskTex` 和 `_SubTex` 均指向 LOVE 图（GUID `bf448ba5e49cf1140b46db00611e95fb`）。材质引用的 `allinone.shader` 是导出占位，实际组合公式和颜色空间仍需验证；不应仅根据材质字段断言准确采样方式。
- 粒子 UVModule 启用 1×2 图集、cycles 1，frameOverTime 曲线从 0 到 1，startFrame 0。实际帧取样顺序、生命周期、颜色、材质滚动及子发射器需结合 Unity 语义和 MV 验证。
- 启用的 NormalCamera Timeline：小 LOVE 在 99.01667 秒和 100.26667 秒，各约 0.63333 秒；大 LOVE 在 106.95 秒，约 0.9 秒。时间为播放器 / Live 时间，不保证与外部录像时间零点完全一致。
- 当前 `live-stage-particles.js` 的 `loveTexture()` 使用系统字体、手画渐变和相机固定位置，没有使用该贴图；时间点是手工抄录，缩放和淡入淡出是近似。`stage.glb` 的转换流程不导出 Unity ParticleSystem，不能期待其自动出现。

## 其他动态特效

场景中 `particle-inspect.json` 记录 23 个 ParticleSystem，下面为已证实的组及纹理。粒子材质路径均相对于上面 Assets 目录。

- **Set G 角色周围形状**：`PTL_Parts` 使用 `Texture2D/tx_Lv_189_Deco_Parts_Star_A.png`、`...Star_B.png`、`...Circle_A.png`；分别关联 `Material/mt_Lv_189_Deco_Parts_Star_A.mat`、`...Star_B.mat`、`...Circle_A.mat`。路径中有 Char_00 等目标及 Constraint/LookAt。启用的 `Act_Deco_Set_G` 轨道从 87.41667 秒开始，持续 0.8 秒。当前近似粒子模块没有实现这组。
- **Set H 星星、花朵和影子**：`PTL_Star_A_H`、`PTL_Star_A_BH`、`PTL_Star_A_BH_Burst`、`PTL_Flower_A` 及 Image/Shadow 子粒子；贴图分别包含 Star_A、Star_B、`Texture2D/tx_Lv_189_Deco_Parts_Flower_A.png`，花朵材质还引用 `uzkqwla/tx_Lv_141_rainbow01.png`。其 NormalCamera 激活窗口约为 56.87–59.58、60.20–60.78、61.35–66.37、109.70–122.40 秒（由相邻片段归并，详细起止以 JSON 为准）。当前只在相机前绘制程序化闪光，并非原本星星、花朵、爆发、影子或子发射器。
- 原始纹理概览见 `output/scsp-live/particle-original-textures.jpg`；白色图案依赖 alpha。完整路径、发射参数和渲染器可检索 `output/scsp-live/particle-inspect.json`，不要将巨大 JSON 逐行打印。
- 场景还包含镜头装饰、相框及其状态动画（如 `ygbjpia/an_Lv_189_Deco_Frame_C_State_*.anim`）、光束/灯光动画、快门、背景屏幕和分屏资源。它们已在所选依赖中，Player 对部分已有 Timeline、材质或近似实现；不应因导出存在就视为渲染完整。`live-stage-rig.js` 明确隐藏依赖尚未驱动的分屏摄像机约束。

## 索引中未选中的歌曲相关资源

按索引条目的 label/name 包含 `tokyog` 做字面匹配：142 项中 36 项出现在现有 332 项清单，106 项未列入（44 asset、4 prefab、4 playable、4 anim、1 acb、49 json）。搜索 `lv_189` 的 61 个匹配条目均出现在清单。这个统计是名字匹配而非“缺少的原版 MV 数量”，更不能推断它们全部必需。

未选中项包括 `189_tokyog_fixed*_camera.json`、`189_tokyog_focus*_camera*.json` 等备用/竖屏/单人镜头候选，`cut_189tokyog_ucs_01_{07,12,14,22}*` 的镜头、动作、prefab、playable、后处理等片段候选，`189_tokyog_runway.acb` 及 `mota_189_tokyog_01..04.anim` 等。命名表明存在其他版本或片段，但具体用途与是否需要当前原版 MV 尚未验证，不应直接混入主时间线。主场景、主音频、四人 body/root/exp、主 camera、unit、sequence、四人口型及主 playable 已在原下载选择或依赖中。

## 当前实现与建议

当前代码已经近似映射舞台及角色光照、Paraffin、ScreenEdgeColor、Cyalume、地板反射，和 bloom、color adjustments、lift/gamma/gain、vignette；不要沿用本交接文档较早章节的过时缺项列表。`depthOfField`、`softOverlay` 没有在 `live-player.js` 中接线。各已接入效果也不代表原公式已验证。

建议顺序：

1. 将 LOVE alpha 图和彩虹纹理纳入播放器可访问资源，按 1×2 UV 逐帧采样；保留按绝对时间求值，以支持拖动与逐帧导出。复核粒子生命周期、变换、材质混合、原图方向和颜色，与 MV 99、100、107 秒画面核对。
2. 从场景解析 Set G/H 的发射、随机、寿命、大小、曲线、相机/角色约束及 Image/Shadow 子粒子；用可重复求值的粒子重建，复核 87.4、110–122 秒。复用上面列出的源纹理和材质，避免把临时 Canvas 闪光当成原版。
3. 检查已存在的分屏 playable/虚拟摄像机与画面合成；对比景深、SoftOverlay 和效果遮挡。必要时再用对应 SCSP 截帧验证 shader、混合与渲染顺序；文件导出中的 shader/脚本并未恢复，不能保证仅靠资源准确还原。
4. 有实际需要时单独下载并检查上列备用摄像机/`cut_...` 资源，确认其用途后再决定是否接入；不要覆盖当前下载任务或清理缓存。

相框遮挡问题先前已采用基于角色深度的物体级前景分层处理，仍不是逐像素共享深度；本次没有重新验证或修改。

## ChatGPT 后续：原贴图粒子接入（2026-11-18）

以上调查中“尚未接入”的描述记录了调查时状态。现在 `live-stage-particles.js` 从 `output/scsp-live/particles/` 异步读取七张导出纹理，在播放器允许播放/导出之前完成加载；失败时显示具体文件路径。资源来自 `E:\SCSP_Live\68c1af63f3ef\scene-project\Assets`，该数据目录是本地生成物，迁移 Live 数据时须一并携带 `particles/`。仅标题匹配 `189 TokyoG` 的 Live 启用这些专用效果。

- LOVE 使用原 1×2 图集的 alpha 和原彩虹图进行 Canvas 预合成，粒子寿命按 0.326 秒切换两帧；三个片段使用现有确定时间和近似镜头空间摆放。原 shader 不可用，彩虹采样及重叠发射近似，并非原版 AllinOne 的重建。
- `Act_Deco_Set_G` 的角色周围星形和圆弧使用源贴图，按 slot 投影到镜头前景；大小和轨迹为近似，未恢复原角色约束及遮挡。`Act_Deco_Set_H` 使用 Star A/B 和彩虹花朵，按已知发射率及寿命从绝对时间确定性求值，合并相邻激活片段；位置、爆发、Image/Shadow 子粒子和原随机种子未完整恢复。
- `applyFrame()` 将同一时间用于预览和逐帧导出，拖动不依赖之前播放历史。预览实测 87.6、107.4、112.5 秒，特效显示且角色周围星形尺寸已缩小；尚未实际导出完整视频验证像素和编码输出。
- 回归：`node --test` 全部 148 项通过；新增 `tests/live-stage-particles.test.mjs` 检查激活窗口合并、随机访问时间的确定性和 LOVE 图集帧切换。
- 未接入分屏、景深、SoftOverlay，也没有盲目混入索引里的备用镜头或 cut；要精确还原须进一步解析分屏组合及原 shader/截帧。独立预览页面已关闭，现有服务未停止。
