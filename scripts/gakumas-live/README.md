# 学马仕 Live 转换器（gakumas-live）

把游戏里一首 Live 的资源转换成网页播放器可读的 `gakumas-live/1` 数据。按阶段推进，每个阶段都用 F9 Live 捕获（`tools/gkms-localify-dmm/LIVE-CAPTURE.md`）的运行时数据校验。

## 当前阶段：可播放的第一版（舞台 + 角色舞蹈与走位 + 相机 + 音频）

| 文件 | 内容 |
|---|---|
| `unity_assets.py` | 读取资源包，跨序列化文件 / 依赖包解析引用；层级路径、组件、脚本名 |
| `anim_clip.py` | 解码通用 AnimationClip（streamed 三次分段、dense 采样、constant），按 genericBindings 顺序分配曲线，用 CRC32 还原属性名 |
| `timeline.py` | 导出所有 PlayableDirector：Timeline、轨道树、每个片段的时间与资源字段、轨道绑定的场景对象 |
| `camera.py` | Live 相机：Cinemachine 镜头表决定当前机位，每个机位的动画曲线给出位置 / 旋转 / 焦距 |
| `actors.py` | Actor 导演：站位动画（`ActorLayout/Actor_NN`）逐帧求值，记录每个位置播放的身体 / 表情动作 |
| `motion.py` | 把动作工作台的 Unity Humanoid 烘焙（30 fps）重采样成 60 fps 的 `motion/*.bin` |
| `equipment.py` | 灯光设备：灯具（摇头灯 / 真实光源 / 主平行光）、EquipmentValue 编号集合、设备时间线的轨道与片段参数、BPM 分段，写成 `equipment.json` |
| `prefab_geometry.py` | 调用 `gakumas-scene-export` 把 Live 预制体里的灯架、摇头灯、音箱、摇臂、观众荧光棒导出成 `prefab/scene.glb` |
| `build_live.py` | 入口，写出 `live.json`、`timeline.json`、`camera.json`、`equipment.json`、`deco.json`、`crowd.json`、`motion/`、`prefab/`、`audio.wav`、`stage/`、`build-report.json` |
| `crowd.py` | 从 CrowdData 与 CrowdModelData 导出场地实例、低模观众网格及 AudiencePenlight 色彩时间片 |
| `download_bundles.py` | 用 GkmasObjectManager 按名称下载缓存里没有的资源包 |
| `validate_camera.py` | 与 F9 捕获的 `frames.jsonl` 逐帧比较 |
| `tests/` | 解码器单元测试：`python -m unittest discover -s tests` |

播放页：仓库根目录的 `gakumas-live-player.html` / `gakumas-live-player.js`；灯光设备由 `gakumas-live-equipment-core.js`（纯求值，`node --test tests/live-equipment-core.test.mjs`）和 `gakumas-live-equipment.js`（three.js 渲染）实现。

## 离线录制与分段导出

启动本机 `node server.mjs` 后，用 Chrome 或 Edge 打开 [美铃 Solo 1 片段示例](http://127.0.0.1:4173/gakumas-live-player.html?data=./output/gakumas-live/hmsz-001/&costume=Solo1&start=139.4&end=143.4)。右下角点「导出」，填入起止秒数，或拖动进度条后点「取当前」。点「开始导出」，合成完再点「下载 MP4」。不设范围时默认整曲。自由沙盒内嵌演出不显示录制按钮。

- 需要项目目录下完整的 Live 数据和同源的 M4A 或 WAV 音轨。只填远程曲目 ID 时请换成本地 `data` 路径。播放器仍须能加载角色和服装。修改服务代码后重启服务。
- 本机 FFmpeg 需提供 `libopenh264` 与 `aac`，可用 `FFMPEG_PATH` 指定可执行文件。浏览器需支持 WebCodecs 的 VP9 或 VP8 编码。
- 输出 1920 × 1080、60 fps、H.264 + AAC，只录舞台画布，使用当前演唱音轨。起止秒数四舍五入到最近一帧，包含起点，排除终点。截取中段时会提前模拟最多一秒的物理，因此发丝等细节可能与从头播放有差别。单次最多 15 分钟，中间视频限 512 MB。可加 `&quality=high` 沿用高画质预览设置。

批量导出是可选功能，需要本机 Chrome 和 Node 能解析的 `playwright-core`，也可以把 `PLAYWRIGHT_CORE` 环境变量指向已安装的模块目录。使用 Edge 时设置 `LIVE_BROWSER=msedge`。把片段列表保存为 UTF-8 的 `clips.json`。

```json
[
  { "id": "hmsz-001", "name": "01-intro", "start": 139.4, "end": 143.4, "costume": "Solo1" },
  { "id": "hski-001", "name": "02-saki", "start": 103.05, "end": 105.4, "costume": "Solo1", "quality": "high" }
]
```

```powershell
node scripts/gakumas-live/export-clips.mjs clips.json output/live-clips http://127.0.0.1:4173
```

每项从 `output/gakumas-live/<id>/` 读取，写到目标目录的 `<name>.mp4`。已有同名文件会跳过，要重剪请更换名字或输出目录。一个片段失败后仍处理后续片段，最后以非零退出码提示失败。

## 一键转换（convert_live.py）

```powershell
python -I scripts/gakumas-live/convert_live.py --live hski-001 --costume Solo1
```

- **资源包**：
  - 解密本机清单（`octocacheevai`），清单里每个包都带依赖 ID；
  - 取主包 `tln_live_<live>` 的依赖闭包（音乐、站位、舞蹈动作、观众、显示屏视频、设备部件、shader）、舞台 `env_3d_live_<偶像><编号>-*` 的依赖闭包（舞台部件、观众席、反射立方体图），再加上偶像脸部模型和动作工作台的基准片段；
  - 本机游戏缓存里有的直接复制并解混淆，没有的用 GkmasObjectManager 下载。
- **舞台**：
  - 用 `gakumas-scene-export` 的 Unity probe 解出光照贴图、天空和反射探针；
  - 再运行 `export_scene.py`，输出到 `output/gakumas-live/stages/<env>/`。
- **动作**：
  - 用 `gakumas-motion-workbench` 的 `batch.py prepare --smoke` 加 `run-batch.ps1`，在 Unity 里烘焙 Humanoid 舞蹈片段，输出到 `output/gakumas-live/motion-<live>/samples/`；
  - 烘焙用工作台重建的琴音 Avatar。各偶像骨架相同，局部旋转可以直接用，但身体比例略有差异。
- **转换**：最后调用 `build_live.py`。`--costume` 写进 `live.json`，播放器在 URL 没有 `costume=` 时使用它。
- 已有的输出会跳过；也可以用 `--skip-fetch/stage/motion/build` 跳过某一步。工具路径和 Unity 路径都有默认值，可以用参数覆盖。
- **实测 hski-001（Fighting My Way）**：
  - 29 个包全部在本机缓存里，没有下载；
  - 舞台 probe 和导出约 16 分钟（Unity 写完结果后迟迟不退出，脚本现在在宽限 2 分钟后结束它），动作烘焙约 3.5 分钟，转换约 1 分钟；
  - 播放器读到 1 名演员（咲季，Solo1 演出服）、46 盏时间线灯 + 33 盏设备灯、观众 7460 人、特效 109 个。
- 下面的“用法”是各步骤的手动版本。

## 用法（以 fktn-001 为例）

资源包和转换结果都在 `output/gakumas-live/`，不要提交。播放用的成品上传到 R2 的 `gakumas-live/<id>/`，播放器默认从那边加载。

1. 从本机游戏缓存提取资源包（只复制、解混淆本地文件）：

   ```powershell
   python scripts/extract-cached-outfit-bundles.py --manifest G:/gkmas/gakumas/octo/pdb/400/705100/octocacheevai --cache G:/gkmas/gakumas/octo/v1/400 --gom E:/gakumas-unpack-2026-09-06/GkmasObjectManager --output output/gakumas-live/bundles --report output/gakumas-live/bundle-extract.json --pattern "^(tln_live_fktn-001|env_3d_live_fktn001-00-noon|mot_live_chr_fktn_fktn-001_00_in|mot_live_fktn-001_in_layout|sud_music_live_fktn-001-fktn_true-001)$"
   ```

2. 缓存里缺的包用 GkmasObjectManager 下载（名称带 `.unity3d`），再按资源名（去掉后缀）复制进 `bundles/`。歌曲如果不是 Unity 包，下载结果是 wav；`convert_live.py` 认出 RIFF 头后按资源名放进 `bundles/`，`export_audio` 直接读这份 wav（hkne-001 的 `sud_music_live_hkne-001-hkne_true-001` 就是这样）。

   ```powershell
   python -I scripts/gakumas-live/download_bundles.py G:/gkmas/gakumas/octo/pdb/400/705100/octocacheevai output/gakumas-live/downloaded shader.unity3d eff_flare_atlas_element_00.unity3d fbx_mdl_env_cmn-parts_live-equipment-00.unity3d
   ```

3. 导出舞台：用 `SillyTavern/tools/gakumas-scene-export`（`export_remaining_scenes.py --scene-list <只含 env_3d_live_fktn001-00-noon 的列表>`），得到 `public/mmd-dialogue-stage/scenes/env_3d_live_fktn001-00-noon/`（`scene.json`、`scene.glb`、贴图）。

4. 烘焙角色动作：用 `SillyTavern/tools/gakumas-motion-workbench`（`batch.py prepare` + `run-batch.ps1`，见其 `BATCH.md`），把 `mot_live_chr_fktn_fktn-001_00_in_b` 在偶像自己的 Avatar 上烘焙，输出到 `output/gakumas-live/motion-batch/samples/<clip>/samples.json` 和 `rest.json`。只用烘焙采样，VMD 转换失败不影响这里。

5. 转换：

   ```powershell
   python scripts/gakumas-live/build_live.py --bundles output/gakumas-live/bundles --live fktn-001 --out output/gakumas-live/fktn-001 --motion-samples output/gakumas-live/motion-batch/samples --rest output/gakumas-live/motion-batch/rest.json --stage-dir G:/SillyTavern/SillyTavern/public/mmd-dialogue-stage/scenes/env_3d_live_fktn001-00-noon --face-models output/outfit-export-full-20261122/assets
   ```

   设备几何体默认用 `G:/SillyTavern/SillyTavern/tools/gakumas-scene-export` 导出，可用 `--scene-export-tool` 指定位置，或用 `--skip-prefab-geometry` 跳过（只有光束和光晕，没有灯体）。

6. 播放：`npm start` 后打开 `http://127.0.0.1:4173/gakumas-live-player.html?live=fktn-001`。不带参数时默认同一首，数据来自 `https://pub-2e2f5c45d3714278ab051f56652e15a6.r2.dev/gakumas-live/fktn-001/`。本机目录仍可用 `?data=./output/gakumas-live/fktn-001/`。可选参数：`costume=<服装>`（默认 `Default`），`t=<秒>`（起始时间），`quality=high`（不限制贴图尺寸）。

7. 校验相机（可选）：

   ```powershell
   python scripts/gakumas-live/validate_camera.py --camera output/gakumas-live/fktn-001/camera.json --capture <F9 捕获目录>
   ```

## 播放器如何还原

- 一切以音频时间为准，每帧取 `round(t × 60)`。
- **音频对齐**：Audio 导演里 BGM 常在 Live `m_Start` 才开始，并可能用 `m_ClipIn` 跳过文件开头。`build_live.py` 会在 wav 前面补 `m_Start` 秒静音、丢掉前 `m_ClipIn` 秒，让 `audio.currentTime` 等于 Live 时间。`live.json` 写入 `audioStart` / `audioClipIn` / `audioAligned`。例如 ttmr-001（Luna say maybe）是 start=2.2、clipIn=0，未对齐时整首歌会比画面早 2.2 秒。
- 坐标：Unity → glTF 按 X 镜像（位置 (-x, y, z)，四元数 (x, -y, -z, w)），再乘舞台根节点的世界矩阵（舞台按 layout 摆放，单位 12.5/米）。相机再右乘绕 Y 轴 180°（three.js 相机看向 -Z）。垂直视角 = 2·atan(传感器高 / 2 / 焦距)。
- 站位：`root.position` 是 `ActorLayout/Actor_NN` 的局部位置（fktn-001 为 (0, 2, z)，z 最远到 -9.3）。
- 舞蹈的地面位移在烘焙数据的 Hips 里（最远离原点约 6.6 米）。蒙皮网格按绑定姿势在模型原点附近的包围体做视锥剔除，所以播放器把 Hips 的水平位移挪到模型根节点上，Hips 只保留静止时的 X/Z 和逐帧高度。
- fktn-001 实测：72 个机位中 66 个的头部在画面内；其余 6 个是对焦点（`PostEffect/FocusPoint`）镜头或手部 / 身体特写。在 Unity 坐标里，相机朝向与头部方向一般相差 1–3°。

## 灯光与设备

游戏里没有现成的灯光动画曲线，舞台灯光由 `Campus.Live.Equipment` 系统在运行时合成。下面的规则来自用 Ghidra 反编译 F9 捕获的 `GameAssembly.runtime.dll`，函数名靠 `method-map.tsv` 标注。

- **结构**：`EquipmentReceiver/<组>/…` 下是灯具，每个都有一个整数 `id`：
  - `LiveLightBasic` 是摇头灯：`horizontal` 是水平摇头的关节，`vertical` 是俯仰关节；镜头上有 VLB 体积光束和 7 个 ProFlare 光晕；灯体渲染器是 `body1`。
  - `LiveLightComponent` 驱动一盏真实 Light。
  - `LiveDirectionalLight` 是主平行光。

  `EquipmentController/<组>/…` 下是 `EquipmentValue`：`id` 和 `reverseId` 是 448 位的编号集合。设备导演里每个 EquipmentValue 有一条 `LiveEquipmentLightTrack` 主轨道，外加若干 `int` 子轨道（`isSubTrack`），子轨道共用父轨道的 EquipmentValue。
- **每帧求值**：
  - 每条轨道先把自己编号的动画数据清零。
  - 每个生效的片段按 `权重 × 曲线(t)` 往强度、颜色、v0、v1、v2、v3 上累加。权重来自片段混合曲线，默认是 smoothstep。
  - 同一帧里，最先写某个编号的 EquipmentValue 拥有这个编号。
  - 主轨道片段另外写入光束参数：
    - `valueInt` = (0, flareIndex, 0, round(spotAngle × 权重))，spotAngle 为 0 时用灯具初始值；
    - `valueFloat` 累加 sideThickness、flareScale、rangeLimit 和 noise；
    - sideThickness 和 rangeLimit 小于 0.01 时用灯具初始值。
- **曲线时间**：
  - BPM 片段：相位 = fract(bpm/60/beat × t + 60/bpm × beatOffset)，曲线取 `相位 × 曲线时长`。
  - 非 BPM 片段：取 `t / 片段时长`。
  - BPM 来自主时间线的 CampusBpmTimelineTrack，按片段起点阶梯变化。fktn-001 是 2.2 秒起 155，18.2 秒起 180。
  - 颜色是 Unity Gradient：Blend 模式线性插值；Fixed 模式取第一个时间 ≥ t 的色键。
- **依次延时**：FireType Normal 时，第 i 个编号的时间是 t − delayInterval·i + delayOffset；Reverse 反过来；最小为 0。
- **反向**：编号在 `reverseId` 里，或轨道 `_reverseFlags` 置位，而片段没有用 `_ignoreReverseFlags` 忽略时，v0 到 v3 乘 −1。
- **转换成灯光**（LiveEquipmentStreamJobUtility.ConvertLight）：
  - 没有颜色写入时颜色为 0，也就是灭灯；没有强度写入时强度为 1。
  - 小于 0.004 的值清零。
  - 水平角 = v0 × 90°，绕 Y 轴；俯仰角 = −v1 × 90°，绕 X 轴。
- **灯具表现**（LiveLightBasic.OnApply）：
  - 光束颜色 = 颜色 × 强度，alpha = 强度。
  - spotAngle 写入光束，rangeLimit 写为光束长度，fresnelPow = (1 − sideThickness) × 10。
  - 只显示 `flares[flareIndex]` 这一个光晕，缩放为 flareScale。
  - 灯体材质颜色 = 颜色 × 强度 × 3。

播放器每帧在页面里求值，fktn-001 每帧约 0.2 ms：
- 摇头灯的灯体按关节重新摆放；
- 光束是加法混合的圆锥，按 VLB 的衰减公式渲染，二次衰减，末端 20% 渐隐；
- 光晕是屏幕空间的叠加层（与 ProFlare 一样不做逐像素深度测试）：
  - 大小 = 0.25 × 光晕对象缩放 × 元素缩放 × flareScale，上限为画面高度的 12%；
  - 亮度乘上元素的 Brightness × ElementTint.a，灯头偏离镜头方向时按 smoothstep 衰减；
  - `WhiteStreark` / `FlareSpectrumStreak` 画成横向细条，其余画成圆形柔光。

设备模型没有光照贴图，网页舞台也没有对应的真实光源，所以按贴图颜色不受光照、压暗绘制。

实现上的两个坑：
- 角色的 `OutlineEffect` 会把场景里所有网格再画一遍黑色描边，所以设备材质都要设 `userData.outlineParameters.visible = false`，否则光束的原始圆柱会变成黑色月牙；
- 光束带 `userData.gkNoVelocity`，让 TAA 速度缓冲跳过它们。

**还没做**：
- 真实光源对偶像和舞台的照明：63 个 LiveLightComponent，加上 Light 导演里 RealLight 的动画；
- 主平行光；
- 旋转和看向模式：fktn-001 有 2 个片段；
- 19 条引用模板 GUID 的曲线：模板不在资源包里，暂按片段内嵌的值处理；
- ProFlare 图集里的真实光晕形状；
- 摄像摇臂和道具的动画；
- 55 个在 EquipmentValue 里出现但找不到灯具的编号。

这些规则目前只和反编译代码对过，还没有和运行时数据逐帧比较。要逐帧校验，可以让 F9 捕获额外记录 `LiveEquipmentController.StreamData`。

## 光束的噪声与深度柔化（VLB）

- 摇头灯和 Deco 追光都是 `VLB.VolumetricLightBeamSD`。之前的光束着色器只算了 fresnel、沿长度的衰减和相机近处裁剪，缺了 VLB 的两项：
  - **3D 噪声**：亮度乘 mix(1, noise, `noiseIntensity`)。摇头灯大多是 0.5，Deco 是 1.0；
  - **深度柔化**：`depthBlendDistance` = 2 m 内靠近场景几何体时淡出。
- 缺了这两项，Deco 追光（`fresnelPow` 1、10–15° 宽、强度 1）画成了实心光柱。例如 fktn-001 的 2:00.8，两道黄色追光把偶像整个盖住，而参考视频里几乎看不到。
- 现在：
  - 着色器加上平滑值噪声，随时间按 VLB 的默认速度流动；
  - 光束和场景画在同一个目标里，所以播放器每帧开头把上一帧的场景深度线性化，写进一张半分辨率的半精度纹理（`copySceneDepth`），供光束做柔化。镜头切换后的第一帧，柔化会用到上一个镜头的深度。
- `deco.py` 会导出 `noiseIntensity`、`depthBlendDistance`。旧的 `deco.json` 没有这两项，播放器按 Deco 组件的实际值 1.0 / 2 m 补上。
- 还没做：Deco 的 Recorded 片段会改光束的位置、角度和 `spotAngle`（10→15），这些还没应用；DecoRoot 跟随偶像 Hips 的位置约束也还没做。

## Deco 招牌自发光

- `deco.py` 导出 Other 导演 Deco 轨道的颜色与亮度，写入 `deco.json`。样本按 Live 帧率烘焙，播放和拖动进度条使用同一时间轴。
- 播放器将各组动画合成后应用到招牌材质的独立副本，使用时间线的颜色和强度，避免修改舞台共享材质。零强度会关闭自发光。
- 当前已有时间线采样和播放器联动。五条导出轨道暂合成为舞台色值，尚未逐条映射到 GLB 网格，具体归属仍需游戏捕获验证。
- 注意：在预制体里，`DecoLight/DecoRoot_0x/Deco_0x` 是 5 个带 Animator 和 PositionConstraint 的 `VolumetricLightBeamSD` 光束（追光），不是招牌。`emi06` 灯具已经不再由 Deco 驱动，见下一节“显示屏画布与舞台灯泡”。

## 显示屏画布与舞台灯泡

- 台阶上的圆形灯泡（`Geo_illumination_uc` 等 7 个网格，材质 `emi06`、着色器 `Environment/CanvasEmission`）不是自己发光，而是在第三套 UV（uv2）处采样 Monitor 画布。
- **画布**：预制体的 `Monitor` 是相机加 `CanvasRT.CanvasRenderTexture`，渲染出 768×768 的 HDR 纹理。下半部是 20 条 `Campus.Live.Monitor.MonitorRepeatImage` 色带（336×24，左下角为原点）：
  - 色带由两张调色板 sprite 平铺而成，各色带分别横向滚动；
  - Monitor 导演里的 `img` 轨道用 `m_Color.a` 在两张 sprite 之间切换，`col` 轨道调亮度，`scale`、`spd`、`offset` 轨道调 `_uvScale`、`_scrollSpeed`、`_scrollOffset`（按 CRC32 属性名）；
  - 平铺规则来自反编译 `OnPopulateMesh`：tile = fract(uv × uvScale − fract(scrollOffset + scrollSpeed × time))。
- 舞台里的 86 个 `CampusDecalLight`（台阶的 `stair_L/R/C`、`window`、`star`、`word`）也按 `_uvPivot` 读同一张画布。台阶 8 列灯的 x 与灯泡 uv2 一致，y = 250，即 T2 色带。
- `monitor.py` 导出 `monitor/monitor.json`（画布尺寸、色带矩形与 sprite、按 30 fps 烘焙后稀疏化的动画通道）、`monitor/sprites/*.png`，以及这些网格的 uv2 到 `monitor/uv2.bin`。舞台导出不带 uv2；导出器保持 Unity 顶点顺序，按网格名和顶点数对应。
- 播放器 `gakumas-live-monitor.js`：
  - 每帧把色带画进半精度渲染目标；
  - 给这些网格加上 `gkCanvasUv` 属性，并原地修改其材质：emission = DefMap.g 遮罩 × 发光色 × 画布(uv2)。舞台共用着色器只给 `Environment/Default` 开自发光遮罩，所以这些灯泡原先一直不亮。
- **仍不确定**：色带材质 `UI/UISpriteBlendEmission` 是 ShaderGraph，代码导不出来。
  - 目前按 mix(sprite2, sprite, a) × rgb × 2 实现；
  - 材质 `_EmissionColor` 为 10，实际亮度系数未定。
  - 14 s、60 s、86 s、122 s 的参考画面里各列颜色确实不同，与模型一致；但 19.3–38.7 s（T2 播 `img_2`、`uvScale` 1）游戏里整排是粉色，我们是青→粉→橙。要定案，需要让 F9 捕获在 86 个 decal light 的 `_uvPivot` 处逐帧读取画布颜色。
- 还没做：decal light 光斑。

## 显示屏画面（画布上半部）

- 舞台背后的大屏是 `Geo_dome_03_mni`，材质 `m_livestg_fktn001_00_mni00`、着色器 `Environment/CanvasMonitor`。它在 uv0 处采样同一张 Monitor 画布：Unity 的 uv0 覆盖 u 0–1、v 0.439–1，即画布上半部 768×432（y 336–768）。glb 里的 TEXCOORD_0 上下翻转，Unity v = 1 − v。
- **屏幕上的偶像是实时画面，不是视频**：画布的 `Monitor/Canvas/Chare_Monitor/Chara` 是 `Monitor3DImage`，目标相机为 `CM vcam1`。
  - vcam1 没有 Follow / LookAt。位姿来自它的 AnimationTrack 上的无限片段 "Recorded"（localPosition、localEulerAngles、`m_Lens.FocalLength`）。
  - 它只在 Activation 轨道打开的两段时间里显示：
    - 34.33–35.63 s：从左前方低机位拍，位置 (−2.5, 2.4, 4.39)，欧拉角 (−15.16, 133.5, −2.71)，焦距 150。
    - 140.27–147.5 s：正面近景，位置 (−0.1, 3.33, −1.11)，欧拉角 (0, 178.0, 0)，焦距 120。
  - 画面矩形是画布的 [0, 504, 498, 264]（左下角为原点）。
  - 传感器尺寸不在资源包里。用垂直 24 mm（与主相机相同）时，34.6、35.3、141 s 的取景与参考视频一致；46 mm 时偶像只有一半大。
- **叠加图层**：`Monitor/Canvas/Canvas/Image` 与 Chara 同一矩形，材质 `eff_cav_simple_mat`（`UI/UIEmission`，`_EmissionColor` 10），由 Monitor 导演的 "Recorded (22)" 片段驱动：
  - `m_Enabled` 与 Chara 的时间段相同；
  - `m_Color` 灰度从 0.294（34.33 s）平滑升到 0.547（约 143 s）；
  - `m_Sprite` 是 PPtr 曲线：0 s 为 `fktn-001_monitor_1`（星星和彩虹边框），35.65 s 起为空，140.27 s 起为 `fktn-001_monitor_2`（爱心和 "Thank You"）。
- **视频（已更正）**：之前的判断是视频不显示，依据是预制体里 `VideoImage` 被禁用，以及参考视频里大屏偏暗。反编译 `CampusVideoPlayerTrackBehaviour.PlayVideo` 后确认，播放器准备好后会启用 `VideoImage`，`StopVideo` 再禁用；用户也确认游戏里琴音的背板视频是播放的，那段参考视频本身有问题。现在只要视频轨道的片段在播就显示视频，见下一节。
- **AnimationClip 的 PPtr 曲线**：在 streamed 数据里排在浮点曲线之后（序号 ≥ `curveCount`），值是 `pptrCurveMapping` 的下标，第一个关键帧时间为 −FLT_MAX。`anim_clip.py` 的 `Clip.pptr_keys` 读取这些关键帧。
- `monitor.py` 在 `monitor.json` 里加了：
  - `chara`：矩形、激活时间段、相机近远平面和位姿曲线；
  - `images`：矩形、材质发光色、`m_Enabled` / `m_Color` 通道、sprite 切换表，sprite 导出到 `monitor/sprites/`；
  - `videos`：视频剪辑名、尺寸、是否实际显示（`shown`），只用于报告。
  - `build_live.py` 会一并加载 `eff_cav_mov_<live>` 包，以便解析视频剪辑名。
- 播放器：
  - `gakumas-live-monitor.js`：Chara 层以 2 倍分辨率渲染到带深度的半精度目标，再贴到画布矩形；叠加图层按 m_Color × 发光色画在其上。
  - `attachCanvasMonitor` 修改屏幕材质：emission = `_EmissionColor` × 画布(uv0) × LED 点阵（`_LEDMap` 的 rgb × a，每个画布像素平铺 `_LEDScale` 次，即全宽 96 次）；底色为 `_Color` 0.16，原来的 base × 发光项置 0。
  - `gakumas-live-player.js` 的 `renderMonitorChara`：把 vcam 位姿换算到舞台坐标，临时隐藏舞台根节点、天空和云，用每个偶像自己的 `hairCoverStage.renderFrame`（含描边）在黑底上渲染。
  - 屏幕材质找不到画布或 LED 贴图时，仍回退为暗色面板。
- **仍不确定**：`UI/UIEmission` 和 `Environment/CanvasMonitor` 都是 ShaderGraph，亮度公式是按材质参数推的（叠加图层按 颜色 × 10，屏幕按 4 × 点阵平均约 0.145）。141 s 的爱心和文字比游戏略亮，偶像画面比游戏略淡。
- 还没做：`Sub1` / `Sub2` 等其他相机图层（fktn-001 里没有启用）；视频实际启用的 Live。

## 场景道具运动（props.py）

- Environment / Other / Effect 导演的 AnimationTrack 绑定了预制体里的物体。例如 hski-001 的两扇推拉门在 4–12.5 s 开合，两台显示器在 81.5–86.5 s 从舞台下升起，fktn-001 和 hski-001 都有摄影摇臂和推车。
- `props.py` 自动收集这些轨道：
  - 跳过灯光、相机、角色、显示屏画布、Deco 等已有系统处理的物体，只保留下面有网格的；
  - 按 Timeline 规则混合（淡入淡出、Hold、覆盖轨道、无限 Recorded 片段及其轨道偏移，复用 `lights.py`）；
  - 片段的子路径按相对路径的 CRC32 解析；
  - 每个会动的变换按 30 fps 烘焙世界矩阵（glTF），写入 `props.json` / `props.bin`。
- 播放器 `rig.setProps` / `updateProps`：
  - 每个预制体网格跟随它上方最深的动画节点，矩阵 = world(t) × restWorld⁻¹ × 静止矩阵；
  - 同名物体（4 台摇臂路径完全相同）按静止位置最近来区分；
  - 多材质网格在 glb 里是 Group 加子网格，变换在 Group 上。
- `build_live.py` 自动执行这一步，一键转换也会带上。

## 显示屏视频与剪影

- `monitor.py` 把 `eff_cav_mov_<live>` 的 VideoClip 从资源包的 `.resource` 里提取为 `monitor/<clip>.mp4`（H.264，768×432，30 fps），并记录视频轨道的播放区间（`playing`）。
- 视频每一帧都是多块屏幕的拼图：左上是主画面，右侧和下方是给其他屏幕的小画面，各块屏幕按自己的 uv0 采样画布的不同区域。hski-001 显示器上的角色黑色剪影就在视频里，不是实时摄像头画面。
- 播放器的 `LiveMonitorCanvas`：
  - 用 `HTMLVideoElement` + VideoTexture 把视频画在画布的视频矩形里，排在色带、角色画面和叠加图片下面；
  - Live 时间像时钟一样前进时视频跟着播放，漂移超过 0.3 s 才校正；拖动或单帧步进时暂停并跳转。
- 预制体上的屏幕（hski-001 的两台可动显示器 `Geo_monitor0_2` / `Geo_monitor1_2`，着色器 `Environment/CanvasMonitor`）原来被统一换成了暗灰材质，现在改用 `createCanvasScreenMaterial`：发光 = `_EmissionColor` × 画布 × LED 点阵。
- 叠加图片如果由 ActivationTrack 控制，现在也遵守激活区间。hski-001 的 `Canvas/Image`（"Don't kill my vibe"）只在 73.25–74.55 s 出现；之前整首歌都盖在大屏上。

## 地板反射（平面反射）

- 游戏用 `VL.Rendering.PlanarReflection`，放在 env 包（`env_3d_live_fktn001-00-noon`）的 `Lighting&PostEffects/GILight` 下。fktn001 有两块：
  - 主舞台地板：y 2.029，35×30 m；
  - 后方平台：y 2.264，8×5 m。
- 反编译 `PlanarReflectionUtility.RenderPlanarReflection` 和 `PlanarReflectionEntityManager` 得到的做法：
  - 每块平面带一个接收盒：单位立方体缩放到 (size.x, 0.05, size.y)，即平面上下各 2.5 cm；先把盒子画进模板缓冲；
  - 用相机关于平面的镜像和斜近裁面（`Camera.CalculateObliqueMatrix`）重画 `layerMask` 内、渲染队列 0–2500 的物体，画到降采样目标；
  - 延迟光照（`DeferredLights.ExecutePlanarReflection`）把它作为这些像素的环境反射。
- `reflections.py` 导出 `reflections.json`：平面位置、朝向、尺寸、遮罩，已镜像为 glTF 坐标。`build_live.py` 从与 `--stage-dir` 同名的 env 包读取。
- 过滤条件决定了游戏反射里有什么：
  - 平面的 `renderingLayerMask` 为 4，代码里还会加上渲染层 0x10000 和 0x20000；
  - 但所有舞台渲染器的渲染层都是 1，所以舞台本身不进入平面反射；
  - 地板上那些模糊的灯光倒影来自 SSR（Volume 里 `VLScreenSpaceReflection` 为 High），反射的是屏幕上明亮的灯泡。
- 播放器 `gakumas-live-reflection.js`：
  - 每帧对在视野内、且相机在其上方的平面，用镜像相机加斜近裁面只渲染舞台根节点；
  - 镜像渲染时，舞台材质只输出自发光（灯泡、霓虹、画布灯），不算光照、雾和调色；天空、decal、光束、光晕和设备机身都隐藏，偶像不参与；
  - 结果在半分辨率上做 2 次 Kawase 模糊，再按粗糙度取 mip；
  - 舞台的不透明材质在接收盒内把它加到探针或天空反射上；
  - 舞台地板实际在 y 2.000，比平面低 2.9 cm，超出 ±2.5 cm 的盒子。游戏的模板标记的是透过盒子顶面看到的地板，所以接收盒向下延伸 `receiverDepth`（默认 0.1 m）。
- **参数**：`scale` 0.5、`blur` 2、粗糙度→mip 系数 0.5、最大 mip 3、强度 1.5，都是对照参考视频 22.6 s 台阶灯泡（柔和的圆形光斑）目测调出来的，没有着色器代码可对照。
- **结果**：22.6 s 的地板上是柔和的粉色灯泡光斑，71.6 s 不再出现窗户等舞台物体的清晰倒影。渲染开销（CPU，已预热）每帧约 3 ms。

## 实时舞台灯光

- 游戏每帧画 10–20 盏延迟实时聚光灯和点光源。F9 捕获里有 `_LightPosWS`、`_LightColor`（linear 颜色 × 强度）、`_LightAttenuation`（1/range²、聚光 scale/offset）。它们来自 Live 预制体的 Light 组件，层要看 `UniversalAdditionalLightData.m_RenderingLayers`，含第 1 位的才照舞台：
  - **设备灯** `EquipmentReceiver/*/reallight-*`：`LiveLightComponent.OnApply` 设颜色 = 流 rgba、强度 = `intensityScale` × 流强度，播放器用设备时间线的流实时计算；
  - **时间线灯** `RealLight/*`、`Gobo/*`：Light / Gobo 导演的 AnimationTrack。基础轨道放颜色片段或无限 Recorded 片段，覆盖子轨道放强度片段（`eff_light_int_N`）和 Recorded 片段（位置、角度、范围、颜色）；
  - Recorded 片段是根运动，要先套上轨道的 infinite clip offset；
  - Spot Light_L/R/C 的 `LookAtConstraint` 指向 `VirtualActor_00/Head`，即偶像头部。
- `lights.py` 按 30 fps 把时间线灯烘焙到 `lights.bin`（每帧每灯 12 个 float：位置、朝向、颜色 × 强度、range、spot、inner），设备灯只列出来，写入 `lights.json`。
- 播放器 `gakumas-live-lights.js`：
  - 每帧按相机视锥剔除，按亮度排序取前 24 盏，写进舞台着色器的灯光 uniform；
  - 舞台材质的衰减换成 URP 公式；
  - 强度整体乘 0.6，补偿缺失的阴影。
- 校验：`tools/capture-lights.py` 重建捕获的每帧灯光。位置、颜色与捕获一致（误差 < 1e-4），聚光方向误差 < 0.02。详见 HANDOFF“实时舞台灯光”。
- 还没做：灯的阴影、摇头灯的实时灯、Gobo 图案、偶像身上的实时灯。

## 偶像受光（主光、实时灯、剪影）

- Volume 的 `VLActorParameter` 决定偶像的主光颜色（`lightColor`）、环境光比例（`giScale`）、额外光比例（`additiveLightScale`）和轮廓光。例如 hski-001 7.2 s 门口那一幕：主光 0.01、`giScale` 0.02、额外光 0.1、紫色轮廓光 ×3.5，游戏里因此是剪影效果。
- 之前角色"始终带基础亮度"，原因有两个：
  - `applySceneActorUniforms` 只按 40% 混入 Volume 的主光颜色（`sceneLightTint`，为对话场景调的保底），阴影色也只混入 45%；
  - 角色的额外光读 `stage.sceneLightEntries`，直播舞台上为空，实时舞台灯没有照到角色。
- 现在直播打开三个开关（其他场景不受影响）：
  - `stage.actorLightTint = 1`、`stage.actorShadeTint = 1`：主光和阴影色完全按 Volume 的值；
  - `stage.actorLightPhysical = true`：角色着色器的额外光改用 URP 衰减（1/d² × 平滑范围窗口）。每盏灯乘反照率（加上这盏灯自己的高光），再加到主光结果上；天光和轮廓光另加，不参与这次相乘；
  - `LiveStageLights.actorEntries` 每帧从全部实时灯（不做视锥剔除）中，按偶像 Hips 处的贡献选前 8 盏。
- 主光颜色按 Volume 的原始值使用，不再做 sRGB 转线性。GPA 帧里的 `Campus/Actor/Default` 把反照率直接乘 `lightColor`：四帧的主光分别是 (0.42, 0.11, 0.15)、0.20、0.35、0.52，和 Volume 里的 0.2、0.35 是同一量级。转成线性后 0.2 只剩约 0.033，正面受光的镜头就会发黑；剪影用的 0.01 仍然接近全黑。
- 额外光的卡通阶跃和文章一致：半兰伯特乘 2.356194，再对 `matCapOffset` 做窄 smoothstep，然后加上 `shadeApply`。四帧的 `shadeApply` 都是 1，这一步饱和成 1，等于不切阴。文章 3.16 把额外光乘在主光已经照出的颜色上；GPA 的 `Campus/Actor/Default` 不是这样。主光写进另一个寄存器，额外光乘的是反照率加这盏灯自己的高光，求和后乘 `additiveLightScale`，再加回主光结果。主光大约 0.2 时，按文章相乘会把舞台灯压到大约五分之一，角色就又暗又平。角色灯再乘 0.4：这些灯没有角色阴影，偶像又站在平方反比的近处，满强度加上 bloom 会把 fktn-001 24.4 秒的脸照成白块；0.4 时袖子的青色和粉色还在，脸也能看清。

## 角色投影（ActorShadowPass）

- 游戏每帧把偶像渲染进一张 4096² 的阴影贴图（`_WorldToActorShadow`、`_ActorShadowParams`），环境材质接收这张阴影。
- 方向来自 Volume 组件 `VLActorShadow`：`directionalType` 为 Fixed，`lightDirectional` = [x, y]（度），在相机空间里取 `Quaternion.Euler(y, -x, 0)` × 前方向。F9 捕获逐帧核对，阴影轴与该公式的点积为 −1.000。`shadowStrength` 控制强度。
- 这些值随 Volume 时间线变化，例如 fktn-001 在 5 s 为 [-10, 15]，15 s 为 [-15, 15]，22.6 s 为 [10, 15]。
- 播放器 `gakumas-live-actor-shadow.js`：
  - 沿该方向用正交相机渲染偶像的深度（2048²），包围体取偶像网格的包围球；
  - 舞台材质在 3×3 PCF 下把间接光和直接光乘上 1 − 强度 × 阴影；自发光和反射不变。
- 距离衰减（`UpdateShadowData` / `SetupActorShadowReceiverConstants`）：
  - 角色 AABB 在相机空间的深度范围为 near..far，fadeStart² = near² + (far² − near²) × 比例；
  - `_ActorShadowParams.zw` = (1/(far² − fadeStart²), −fadeStart² × z)，接收点阴影乘 1 − saturate(深度² × z + w)；
  - 因此阴影不会超出角色背面的深度，低机位也不会拉出长条。捕获值反推为 fadeStart 6.4 m、far 6.6 m；比例没从代码里读出来，取 0.8。
- 开销每帧约 0.4 ms。

## 环境光照（Volume 时间线）

- 一场 Live 的明暗和色调来自预制体 `PostEffect/` 下的 266 个 URP Volume。它们平时关闭，由 Light 导演的 `lightmap`、`fog`、`cut`、`override`、`rim`、`paraffin` 轨道打开；Crowd 导演里还有一条。
- 开关规则来自反编译 `CampusVolumeTimelineMixerBehaviour`：
  - 片段播放期间启用对应 Volume；
  - 同一轨道只有一个片段时，权重 = 片段权重；
  - 两个片段重叠时，先开始的权重为 1，后开始的取片段权重，优先级 +1。
- `volumes.py` 把轨道、片段和 Volume 配置写成 `volumes.json`，格式与舞台 scene.json 的 volumes 相同。
- 播放器用 `gakumas-live-volumes.js` 解析 Volume 栈，嵌套参数递归插值；再交给舞台现有的 `scenePost`、`sceneSphereFog`、`sceneDepthFog`、`sceneActorLight`。数值按游戏实际上传的值处理：
  - 光照贴图色 = 原始颜色 × intensity，不做线性化；
  - 两种雾的密度取 4 次方；
  - 雾颜色线性化。
- 校验：`node scripts/gakumas-live/tools/validate-volumes.mjs`。对比 F9 捕获，716 帧全部一致。捕获里的 Live 时间要取 `directors[].time`，不是 `frames.jsonl` 的 `time`。
- 显示屏（`*_mni*` 材质）由 Monitor 画布驱动，见上文“显示屏画面”。

## 粒子特效（烟花、彩带、纸片）

- **数据来源**：主资源包里的 `ParticleSystem` 导演。每条 ControlTrack 片段在 Live 时间内激活 `ParticleSystem/<组>` 下的一个特效预制体（彩带炮、落下的彩带、纸片、烟花、火花、烟雾、空气尘埃等）。片段结束后对象被隐藏（Revert），粒子随之消失。
- **转换器**：`effects.py`（由 `build_live.py` 调用）导出 `effects/effects.json` 和 `effects/textures/`：
  - fktn-001 有 39 个片段、180 个 Shuriken 系统、12 种材质；
  - 每个系统记录预制体内的位姿（相对 `ParticleSystem` 组）、主模块和用到的模块，曲线保留 Hermite 关键帧与 pre/post wrap，无穷大斜率写成 `null`（阶跃）；
  - 材质记录贴图、混合方式（add / alpha / opaque）、`_Color`、`_BaseColor` 和图集分格。
- **播放器** `gakumas-live-effects.js`（`LiveEffects`）：
  - CPU 模拟，固定步长 1/60 s，片段内按片段本地时间求值，随机数按片段种子固定，所以拖动进度可复现；
  - 实现的模块：发射（速率与 burst）、形状（球、半球、锥、锥体积、盒）、重力、Force / Velocity / Orbital / Radial、Limit Velocity（含阻尼）、Drag、Noise、颜色和大小随生命周期、旋转与随速度旋转、Texture Sheet、Trails；
  - 渲染：实例化四边形（视图朝向、拉伸、世界或局部朝向），拖尾在 CPU 上建三角带；网格加 `gkNoVelocity`、关闭描边，renderOrder 30 起；
  - 颜色 = 贴图 × 顶点色 × 线性化的 `_Color` × `_BaseColor`，`_Color` 的 alpha 也参与相乘。烟花烟雾的 alpha 只有 0.102，不乘的话会是一团白雾。
- **与 Unity 对齐的做法**：
  - 预热（prewarm）的循环系统，时钟从片段开始前 `max(周期, 最大寿命)` 秒起算；落下的彩带和纸片都是这种，否则片段开头是空的；
  - Limit Velocity 作用在 基础速度 + 动画速度 的合速度上，阻尼按 30 fps 每帧衰减（`EFFECT_TUNING.dampenFps`，和参考视频的彩带射程比对 30 / 12 / 5 后选定）；
  - 开启 damping 的 Noise 强度乘以频率；
  - Orbital 位移被限制在 速度上限 × dt 以内。这一条是经验处理，否则纸片会被公转托在空中不落下。
- **拖动进度与开销**：
  - 拖动时只回放最近一个最大寿命窗口：先以 1/10 s 粗步长推进，最后 0.5 s 改用 1/30 s；
  - 预热状态在加载后用空闲时间逐个系统算好并缓存（`warmUp()`），片段开始时直接复制，不在播放中途一次模拟 12 秒；
  - 浏览器实测每帧特效更新：彩带约 4 ms，纸片约 4 ms，烟花那 0.5 s 约 9 ms；拖动到纸片段约 0.1–0.4 s，片段开始约 25 ms。
- **对照参考视频**（参考时间 = Live 时间 + 0.09 s）：55.1 / 55.5 s 彩带炮，56 / 57.9 / 63.5 s 落下的彩带，125.65–125.95 s 烟花，130 s 和 141 s 纸片，134 s 无纸片，位置与时机都一致。
- **已知差异**：
  - 烟花比游戏亮，`ps_flare_02` 的光团按数据原样画出；
  - Unity 的随机数序列和粒子着色器无法逐一对齐，粒子分布只是统计上相近；
  - 还没做：地面贴花（彩带 J / K、纸片 S 的 decal）、`flare_shine`（mesh 渲染模式）、偶像身上的汗水、子发射器。

## 游戏的相机是怎么驱动的

- 主资源包 `tln_live_<live>` 里的 `Camera` 导演有一条 CinemachineTrack，每个镜头一个 CinemachineShot，VirtualCamera 指向 `CameraRoot/mot_live_<live>_in_c_NNN`。这些虚拟相机没有 Follow / LookAt，Live 相机直接取该对象的位姿。镜头之间都是硬切（blend_in = -1）。
- 每个机位有一条 AnimationTrack，播放同名 AnimationClip（streamed 曲线）：局部位置、旋转、`Camera.m_FocalLength`、虚拟相机的 `m_Lens.FocalLength`（两者相差 < 0.03 mm），缩放为常量。`CameraRoot` 在原点、无旋转。
- 运行时的 Live 相机 `Game3DManager` 是物理相机，传感器 56.4×24 mm；垂直视角 = 2·atan(12 / 焦距)。传感器尺寸不在 Live 资源包里，默认值取自 F9 捕获，可用 `--sensor` 覆盖。
- 景深对焦目标是每个机位上 `VLCinemachineFocusPoint` 的 target（如 `VirtualActor_00/Head`）加静态 offset，写在 `camera.json` 的 `cuts` 里。

## camera.json（gakumas-camera/1）

- `space: "unity"`：Unity 左手坐标、米。播放器转换到 glTF/three.js 时按 X 镜像（位置 (-x, y, z)，四元数 (x, -y, -z, w)）。
- `frames`：按 `fps`（60）采样的平铺数组：`cut`（机位序号）、`position`（xyz）、`rotation`（xyzw）、`focal_length`、`vcam_focal_length`。在两个采样之间插值时不要跨机位。
- `cuts`：每个机位的起止时间、动画名、近远裁剪面、景深目标；`shots`：镜头表。

## 校验结果（fktn-001，capture-2026-11-30-202238）

713 帧：位置误差 ≤ 1 µm，旋转 ≤ 0.03°，焦距平均 0.0007 mm，视角 ≤ 0.013°。捕获在 Cinemachine 更新前读取相机，所以第 N 帧的相机对应第 N−1 帧的时间线时间，校验脚本已按此对齐。

## 还没转换的部分

`live.json` 的 `not_yet_converted` 列出：
- Unity DecalProjector 面部贴花与独立口型（blendshape 表情曲线已写入 `face-Actor_NN.json` 并由播放器按 Live 时间应用）；
- CrowdDirector 人群已导出骨骼层级、蒙皮骨骼索引、原始 AnimationClip 曲线和 timeline 片段；播放器直接采样片段并用骨骼矩阵蒙皮剪影，灯棒挂在右手骨骼上。
- 真实光源与主平行光、设备的旋转 / 看向模式、摇臂和道具动画（见上文“灯光与设备”）；
- Volume / 后处理时间线（CampusVolumeTimelineTrack，F9 捕获的 volume-stack 可用于校验）；
- 显示屏的 Sub1 / Sub2 相机图层、视频实际启用的 Live（fktn-001 的大屏已接入，见“显示屏画面”）；
- 粒子特效里的地面贴花、`flare_shine`（mesh 粒子）、偶像汗水和子发射器（烟花、彩带、纸片已接入，见“粒子特效”）。

`timeline.json` 已经包含这些轨道的完整结构和字段，后续阶段在此基础上实现求值。偶像目前穿 `costume` 参数指定的服装，不是 Live 原本的演出服。舞台材质用的是通用导出管线，与游戏内的着色器还有差异。
