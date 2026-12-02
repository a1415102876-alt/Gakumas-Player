# 交接：学马仕 Live 转换（fktn-001）

更新于 2026-12-01。整体说明见同目录的 [README.md](README.md)。所有改动都**未提交**。`output/gakumas-live/` 只在本机的 `.git/info/exclude` 里排除了，`.gitignore` 没有改。

## 已完成，并在浏览器里验证过

- 转换器 `build_live.py` 一次性输出：
  - 相机（与 F9 捕获比对，位置 ≤1 µm、旋转 ≤0.03°）
  - 角色动作和站位
  - 音频
  - 舞台
  - 灯光设备（`equipment.json` 和 `prefab/scene.glb`）
  - 环境 Volume（`volumes.json`）
  - Other/Deco 招牌动画（`deco.json`）
- 播放页 `gakumas-live-player.html?data=./output/gakumas-live/fktn-001/`，用 `npm start` 启动，端口 4173：
  - 舞台、偶像、相机、音频都能播放；
  - 摇头灯会摇头和俯仰，有光束、光晕和灯体。
- 设备求值测试 7 项通过；招牌时间线测试 2 项通过。

## 环境光照：已接入播放器（2026-11-30）

- `gakumas-live-player.js` 的 `applyVolumes(time)` 每帧解析 Volume，只在生效集合、权重或优先级变化时：
  - 更新舞台的 grade、雾和偶像灯光；
  - 原地更新 post pass，不重置 TAA 历史。
- 嵌套参数（例如 VLParaffin 的光斑颜色）由 `gakumas-live-volumes.js` 的 `resolveStack` / `interpolate` 递归插值。舞台共用的 `lerpValue` 没有改。
- 对比 F9 捕获的 716 帧：paraffin 光斑、光照贴图色、两种雾全部一致，误差为 0。
- 显示屏材质（`*_mni*`）当时画成暗色不受光面板；现已接入 Monitor 画布，见下文“显示屏画面”。
- 对比参考视频：
  - 播放器视口设成 2.35:1，与游戏的宽银幕黑边一致，例如 1280×545；
  - 21.1、30.8、55.2 秒的色调和明暗都与视频一致，包括洋红舞台、暗场加彩色光束、金色段落。
  - 仍然缺的：观众荧光棒、烟花和粒子特效。

**接下来可以做**：
- 观众和荧光棒：Crowd 与 AudiencePenlight 导演；
- 真实光源；
- 播放器加 2.35:1 黑边选项。

## Deco 招牌自发光（2026-11-30）

- `deco.py` 将 Other 导演的 5 组 Deco 颜色与强度烘焙进 `deco.json`，播放器拖动进度和播放都按 Live 时间采样。
- 舞台招牌通过 `Geo_fktn000_08_signboard*` / `m_live_fktn000_08_std00` 和 `Geo_kawaii*`、`Geo_flag*` / `m_live_fktn000_09_std00` 接入。紫色灯具使用 `m_livestg_fktn001_00_emi06`，现与招牌共用 Deco 时间线颜色和强度。
- 之前播放器把颜色改为白色，并把强度最低钳到 0.72，因此原轨道为 0 时仍亮、紫蓝色轨道也不着色。现在使用导出的颜色与强度，0 强度会熄灭，`09` 材质仍通过 `_DefMap` 的 G 通道保留霓虹笔画。
- 当前将 5 条 Deco 轨道按活动强度合成一个舞台色值，再驱动这些发光材质。导出的 track path 尚未与舞台 GLB 的具体网格建立逐条映射。
- 浏览器核对了 21.1 秒的关闭状态和 82 秒的蓝紫灯光状态。参考画面来自视频不同时间段，后续仍需用带时间戳的游戏捕获核对每个 Deco 轨道与具体招牌的归属。
- `tests/live-deco.test.mjs`、导出格式与集成测试共 9 项通过。

## 台阶圆形灯泡（2026-12-01）

- **现象**：台阶上的圆形灯泡不亮。
- **原因有两层**：
  1. 灯泡材质（`emi06`，着色器 `Environment/CanvasEmission`）的颜色来自 Monitor 画布（uv2 采样）。舞台导出没带 uv2，舞台着色器也只给 `Environment/Default` 开自发光遮罩。
  2. 上一节的 Deco 代码把 `emi06` 也接到了 Deco 轨道，而 `Deco_00..04` 其实是 VLB 追光光束。追光熄灭时（例如 22.6 s），发光色被设为 0，灯泡全黑。
- **修正**：
  - 新增 `monitor.py` 和 `gakumas-live-monitor.js`，画布每帧渲染到半精度目标，灯泡材质原地加上画布发光；
  - Deco 代码已改成通过设备组（`rig.setDecoTimeline` / `rig.updateDeco`）驱动追光光束，不再修改任何舞台材质，`emi06` 只由画布点亮；
  - `build_live.py` 和 `live.json` 都已加入 `monitor`。
- **结果**：22.6 s 时 7 个网格全部点亮，T2 画布在台阶 decal 采样点处为粉色 (0.90, 0.33, 0.60)。
- **未定**：19.3–38.7 s 里游戏是整排粉色，我们是青→粉→橙的渐变；其他段落（14、60、86、122 s）游戏里各列确实不同色。详见 README“显示屏画布与舞台灯泡”。最可靠的定案办法是让 F9 捕获在 decal light 的 `_uvPivot` 处逐帧读取画布。

## 显示屏画面（2026-12-01）

- **结论**：大屏上的偶像是固定虚拟相机 `CM vcam1` 实时拍的正面画面（`Monitor3DImage`，画布矩形 [0, 504, 498, 264]），不是视频。
  - 只在 34.33–35.63 s 和 140.27–147.5 s 两段显示。
  - 同一矩形上叠加 sprite 边框：开头是星星和彩虹，结尾是爱心和 "Thank You"。
  - 资源包里的 mp4 `eff_cav_mov_fktn-001` 在这场 Live 里不显示：它的 VideoImage 被禁用，目标图层透明度为 0。参考视频 19.6 s、55.3 s 时屏幕是暗的，与此一致。
- **转换器**：
  - `anim_clip.py` 支持 PPtr 曲线（`Clip.pptr_keys`）；
  - `monitor.py` 导出 `chara`、`images`、`videos`；`_simplify` 改为 O(n) 斜率窗口算法，原算法会把叠加图层的缓慢渐变压成一条直线；
  - `build_live.py` 加载 `eff_cav_mov_<live>` 包。
- **播放器**：
  - 画布上的 Chara 层由 `renderMonitorChara` 用 vcam 位姿渲染偶像（隐藏舞台）；
  - 叠加图层画在其上；
  - `attachCanvasMonitor` 把屏幕材质改成 画布(uv0) × LED 点阵 × 4。原来的暗色占位只在接入失败时使用。
- **校准**：焦距换算视角时，传感器高度取 24 mm（`MONITOR_SENSOR_HEIGHT`）。34.6、35.3、141 s 的取景与参考视频一致；19.6、55.3 s 屏幕为暗，也一致。
- **差异**：141 s 的爱心和文字比游戏略亮，屏幕里的偶像比游戏略淡。两个着色器都是 ShaderGraph，亮度系数是按材质参数推的。35.3 s 偶像的手臂挡住了脸，游戏里是行走姿势；这是动作时间的差异，主画面也一样。
- **测试**：`python -m unittest discover -s tests`（在 `scripts/gakumas-live` 下）共 7 项通过，新增了 PPtr 曲线和 `_simplify` 的用例。
- **出图方法**：浏览器面板被隐藏时截图会失败。改为在页面里执行 `applyFrame(t)`、`sharedStage.compose()`，再 `drawImage` 到二维画布并取 `toDataURL`，从 CDP 响应文件解码。

## 观众与荧光棒（2026-12-01）

- `crowd.py` 从 `crw_layout_env_3d_live_fktn001-00-noon` 导出 7,322 个观众位置、朝向与缩放，从 `crw_mdl_mix_00-00_01` 导出 8 组低模网格和灯棒网格。
- `AudiencePenlight` 的 3 个 Timeline 色表片段写入 `crowd.json`。播放器以实例化网格渲染观众，每位观众都持有随时间变色的灯棒。
- 观众使用纯黑、无受光材质。网格原有的 T pose 通过顶点着色器程序化举臂摆动；灯棒独立异步挥动。
- CrowdDirector 的观众网格已解出骨骼索引，导出 bind pose、原始 AnimationClip 曲线及时间线片段。播放器直接采样骨骼片段做 GPU 矩阵蒙皮，灯棒挂右手骨骼。
- 浏览器验证：fktn-001 场景中加载 7,322 个观众实例；灯棒显示，无控制台加载错误。
- 59 s 和 130 s 的镜头在观众席里（垂直视角约 6°）。观众脚落在看台地面（`Geo_auditorium`，y = 0）上，不是整体放高了。最近的人离镜头不到 1 米，偶像描边又把没有标记的观众身体画成黑色壳，两层叠在一起把画面挡黑。播放器关掉观众身体的描边，并且不画离镜头 4.2 米以内的观众和灯棒，偶像从人头之间露出来。57.9 s 的全景镜头观众席不受影响。
- `tests/live-crowd.test.mjs` 覆盖实例与颜色片段更新。

## Live 表情曲线（2026-12-01）

- 新增 `faces.py`：按角色 `_f` 动画的 `Root_Face` binding，把 `blendShapeWeights.wN.wM` 曲线映射到角色 face model 的 108 个命名 blendshape，并采样为 30 fps JSON。
- `live.json` 的 actor 可带 `face` 数据引用。播放器以 Live 时间应用表情，并按 Timeline 的 start、clipIn、timeScale 计算 clip 时间。
- 本地 fktn-001 已导出 84 条 morph，其中 36 条为随时间变化的曲线。表情从已有的 Live 角色 morph target 名称匹配。
- 剩余 `facial decals and independent lip sync`：Unity DecalProjector 表情贴花和独立口型尚未接入。
- 验证：转换器与播放器语法检查通过；已有 Live equipment/deco/export 测试通过。当前页面路由返回 403，尚未在浏览器实播检查表情。

## 地板反射（2026-12-01）

- 新增 `reflections.py`，从 env 包导出 `PlanarReflection`，写入 `reflections.json`；`build_live.py` 和 `live.json` 都已加入 `reflections`。
- 新增 `gakumas-live-reflection.js`（`LivePlanarReflections`）：
  - 第一版把整个场景（含偶像）镜像，地板上的倒影太清晰；
  - 用户指出应该只反射灯光、而且很模糊。查 `renderingLayerMask` 后确认，舞台不进入游戏的平面反射，灯光倒影来自 SSR；
  - 现在镜像渲染只画舞台自发光，做 Kawase 模糊，再叠加到地板的环境反射上。
- 播放器在 `applyFrame` 里、Monitor 画布之后调用 `renderReflections()`，包在 `stage.withPostProcessing` 内。
- **注意**：
  - 渲染镜像图时先把两个反射贴图的 uniform 置空，避免反馈环；
  - 不能只输出自发光的物体在 `collectHidden` 里一次性收集，镜像渲染时临时隐藏。之后新增的物体需要重新收集。
- 调参入口：
  - `gakumasLive.reflections.uniforms.gkPlanarParams` = (粗糙度→mip 系数, 最大 mip, 法线扰动, 强度)；
  - `reflections.blur` 为模糊次数，`reflections.scale` 为分辨率比例，`reflections.enabled` 为开关。

## 烟花、彩带与纸片（2026-12-01）

- **来源**：`ParticleSystem` 导演的 ControlTrack 片段激活特效预制体。fktn-001 共 39 个片段、180 个 Shuriken 系统，其中 38 个片段有可画的系统。细节见 README“粒子特效”。
- **新增**：
  - 转换器 `effects.py`，`build_live.py` 写出 `effects/effects.json`，`live.json` 加了 `effects` 键；
  - 播放器 `gakumas-live-effects.js`，在 `applyFrame` 里 `applyDeco` 之后调用 `effects.update(time, camera)`，`gakumasLive.effects` 可调试。
- **对照参考视频后修正的问题**：
  - 落下的彩带和纸片开头为空：它们是 prewarm 循环系统，补了预热；
  - 纸片散得太开：Noise 的 damping 应乘频率而不是除；
  - 纸片悬在空中：Orbital 位移限制在速度上限 × dt 内（经验处理）；
  - 落下的彩带不下落：Limit Velocity 原来只压基础速度，±5 m/s 的动画速度没被限制，改为作用在合速度上；
  - 烟花烟雾太浓：补了 `_Color` 的 alpha（0.102）；烟花过亮：补乘 `_BaseColor`。
- **性能**：
  - 去掉热路径里的闭包和临时数组，拖尾点上限 48，拖尾颜色每点只算一次；
  - 拖动时先粗步长再细步长；预热状态加载后空闲时缓存。
  - 结果见 README。最初片段开始会卡约 340 ms，现在约 25 ms。
- **核对过的时间点**：55.5、57.9、125.75、141 s 与参考视频一致。130 s 和 59.5 s 的画面在我们这里是黑的、只有观众：那是观众和相机的问题，与特效无关（隐藏观众后 130 s 的纸片正常）。
- **没做**：
  - 地面贴花、`flare_shine`（mesh 粒子）、汗水、子发射器；
  - 烟花仍比游戏亮。
- **测试**：
  - `node --test tests/live-effects.test.mjs`：曲线求值、MinMax 与渐变模式、片段窗口、拖动可复现、预热；
  - `scripts/gakumas-live/tests/test_effects.py`：无穷斜率、渐变归一化、`world_transform`。

## 角色多光源：GPA 截帧核对（2026-12-01）

- 资料来源：
  - 参考文章（知乎 p/1908718263602489063，3.16 多光源）的写法是 `AdditionalLighting += Radiance * light.color * (OutLighting + AdditionalSpecular)`，其中 OutLighting 已经乘过 `_MatCapLightColor`；
  - 用 `G:/GPA` 的 `gakumas_frame_dump` 插件无界面解包了 Live 截帧 `E:/GPA/gakumas_2026_05_05__21_19_09.gpa_frame`，输出在 `E:/GPA/dump-2026-05-05-211909`。角色着色器（program-49–58）和 9 月那帧的 program-40 逐字相同，额外光是逐盏展开写的，没有循环。
- 实际程序（DXBC）：
  - 主光 = (BRDF 漫反射 + 高光) × cb0[147]（`_MatCapLightColor`，即 Volume 的 `lightColor` 原值，F9 捕获逐帧相等，不做线性化）；
  - 每盏额外光 += (BRDF 漫反射（颜色 × 0.96 × (1 − 金属度））+ 环境高光 + F0 × GGX 高光) × 光色 × saturate(smoothstep(((N·L × 0.5 + 0.5)²) × 2.356194) + cb0[149].z) × 衰减；
  - 底色**不乘**主光颜色，所以文章的写法与实际不符；
  - 衰减是 URP 公式：(1 − (d²/r²)²)² / d²，聚光锥 saturate(dot × z + w)²；
  - 额外光总和 × cb0[154].y（`_GlobalLightParameter.y` = `additiveLightScale`），加到主光上，× cb3[13]，截到 [0, 1000]。
- 截帧里一次角色绘制的数值（cb2）：5 盏灯，光色 = 线性色 × 强度（14–28），在头顶约 10.9 m，range 20、锥体很窄；`_MatCapLightColor` = (0.45, 0.10, 0.165)；`_GlobalLightParameter` = (0, 0.86, 1, 0)。
- 据此修改：
  - 直播模式（`stage.actorLightRaw`）下主光 = Volume 原值，`gkLightStrength` = 1，不再叠加 look 的 key 颜色和强度；
  - 物理模式的额外光底色改为颜色 × 0.96 × (1 − 金属度) + 环境高光，卡通阶跃加上平方；
  - 角色的额外光只从相机可见的灯里挑（URP 的每物体灯光就是从可见灯里选的），之前是从全部灯里挑。
- 没验证：改完后页面在下载远程资源，加载太慢，用户让先改别的，所以以上都还没在浏览器里看效果。`ACTOR_LIGHT_SCALE` 保留用户的 0.4；按截帧，游戏本身不缩放，验证时可以试 1。

## 手毬 ttmr-001：CampusLightTrack 与话筒道具（2026-12-01）

- 参考视频：`E:/download/tsukimura-temari-live.mp4`，从用户 R2 公共地址下载。音频互相关得出视频时间 = Live 时间 − 0.245 s，ttmr 的 audio.wav 已对齐 Live 时间。
- **CampusLightTrack**（ttmr 的 Light 导演有 109 条，lights.py 原来只读 AnimationTrack）：
  - 反编译了 `CampusLightMixerBehaviour.PrepareFrame / ApplyLightInfo / ApplyTransformInfo`、`CampusTransformAnchor.UpdateTransform / get_AnchorPosition / LateUpdate`；
  - 混合：各 clip 的颜色、强度、range、spotAngle、innerSpotAngleRatio、yaw / pitch / roll / distance / anchorOffset 按 clip 权重直接相加，不归一化；没有 clip 时强度为 0。布尔量和锚点取最后一个权重 > 0 的 clip。灯光颜色 = 混合色（gamma）线性化 × 强度，内角 = spot × ratio；
  - 变换（controlTransform）：位置 = 锚点位置 + anchorOffset（世界坐标；无锚点时用 Vector3.zero 且不加 offset）+ distance × (AngleAxis(yaw, up) × AngleAxis(pitch, right) × back)，朝向锚点，roll 作为 Z 角。LateUpdate 的轴取 Vector3 静态字段 0x18 / 0x3c / 0x54，即 up / right / back；
  - ttmr 的锚点：`VirtualActor_00/Head`（115 个 clip，跟随偶像头部）、`RealLight/SL_Controller`（81 个，由 Light 导演的 AnimationTrack 驱动）、一个 lens（useCamera，暂按世界轴处理）。另有 440 个 useCamera 但不控制变换的 clip，只设灯光参数；
  - `lights.py` 新增 `CampusLightLayer`、`AnchorTracker`、`_campus_sample`。lights.bin 增加第 13 个通道 `anchor`：值为 1 时位置相对偶像头部，播放器加上头部位置。`gakumas-live-lights.js` 按 `meta.channels.length` 读取，旧的 12 通道数据仍然可用；
  - ttmr 的角色灯（RealLight_CH 下两侧点光和 Spot Light_cut-044~050，渲染层 4；C / L / R 渲染层 5）原来没有导出，角色只剩主光，所以 1:51 脸是黑的；
  - 已重建 ttmr-001、fktn-001、hski-001 的 lights.json / lights.bin。
- **话筒和话筒架**（新增 `actor_props.py`，已接入 `build_live.py`；播放器新增 `gakumas-live-actor-props.js`）：
  - ActorMotionDefine 的 `propConstraints`：Prop_Microphone → LeftHand1_I，Prop_Microphonestand → RightHand1_I，两者都是 isFieldConstraint；
  - body clip 动画驱动：`Root_Body/FieldConstraint__<key>_<Prop>__...` 的局部变换（相对 Root_Body，即不含舞步位移的角色根）、`ActorAnimationConstraintTransformBone` 的权重（constraintWeight0 = 手，fieldConstraintWeight0 = 场地），以及话筒架的 Microphonestandtrans / holder；
  - 角色模型里 LeftHand1_I 在 LeftHand 下，偏移 (−0.0631, −0.013, 0)，RightHand1_I 与之镜像，各服装相同；
  - 道具模型用 `export_prefab` 导出 `mdl_prp_<key>-*_<key>` 到 `actor-props/<key>/scene.glb`。`tools/gakumas-scene-export/export_scene.py` 原先要求 RenderSettings / LightmapSettings，现在缺失时返回默认值；
  - 播放器：场地位置 = 角色根矩阵（模型 matrixWorld，位置换成不含位移的根位置）× field；手部位置 = 手骨 matrixWorld × 偏移；两者按权重归一化后混合（位置 lerp，旋转 slerp）。运动部件用 world(t) × restWorld⁻¹ 放置；
  - ttmr：话筒 0–30 s 在话筒架上（场地），60 s 起拿在左手。
  - 手部挂点 LeftHand1_I / RightHand1_I 在 body clip 里有关键帧（局部欧拉角 + 位置），手持的道具跟随这个挂点，不是静态偏移。actor-props.bin 每个道具增加 7 个通道（挂点局部位置 + 旋转）。旋转要取逆才对：直接用时话筒倒置或横放；取逆后在 75 s（下方的手横握在嘴边）和 111.1 s（双手竖握，话筒头在下巴处）都与参考视频一致。原因没查清；
  - 1:51 的脸：CampusLight 修好后已有正面受光，不再是黑的。脸颊两块白色三角（CheekWhole 贴花）还在，参考视频里很淡，没处理；
  - 1:52.4 的白色大圆盘：相机在观众席，lightpar-M6 在相机后方 6.8 m、M5 在侧面 9.9 m。圆盘边缘呈块状，和光束着色器用的半分辨率深度一致，推测是 M 灯 VLB 光束从光锥内部或近处被看到，不是 ProFlare。还没在页面里确认；
  - 1:52.4 白色大圆盘（已修）：ttmr 的 equipment.json 是在图集导出功能之前转换的，没有 `flareAtlas`，于是每个光晕元素都退回实心径向贴图，8 个元素叠成大白盘。已重建 ttmr 的 equipment.json 和 flare-atlas.png；播放器在缺图集时只画一个缩小的光点；
  - 话筒材质：GLB 的 PBR 材质在舞台上几乎没有 three.js 光照，显示为黑色。改成和舞台道具一样的不受光贴图并略调暗（0xa0a0a0）。现在偏暖金色，参考视频里是浅灰；
- hski-001 0:08.8 光照（只做了分析，没改）：
  - 参考视频：人物大致是逆光剪影，头部左上方有一颗紫色亮星，地板是亮红底白纹；
  - 我们的两侧有两个淡紫色大圆盘，来自另一会话新增的 backlight halo（`gakumas-live-lights.js` 的 `updateBacklightHalo`）。它选中了 (±2.1, 2.5, 8.6) 处的两盏聚光，参考里没有这两个圆盘；
  - 参考里的亮星位置正好对应 lightpar-O0 的光晕（SimpleFlare，NDC −0.17, 0.32，flareScale 3）。但它的元素尺寸有 0.5–0.74 屏高，颜色只有 0.01–0.04，几乎看不见。直接调高增益会让整个画面泛雾，需要重新标定光晕的尺寸和亮度；
  - 背上的粉色受光与 GPA 截帧一致：cb0[149].z = 1，额外光的卡通阶跃饱和，背面也会被正面的 C 灯照亮。
- hski-001 0:08.8 地面聚光（已解决，见下方「跟随偶像的位置约束」；以下是当时的排查记录）：
  - 参考视频从约 8.0 s 起，她周围的红白地面被一束粉白聚光照亮，影子朝向相机。时间点与 Spot Light_C 的 int 轨道一致：7.63–7.92 s 为 10，7.92–9.47 s 为 15，9.47 s 起为 30。C 用 LookAt 对准头部，位置 (0, 9.62, 5.5)，颜色 (1, 0.75, 1)；
  - 我们的 C 在地面上只有约 0.066 × 反照率（距离约 14 m，再乘 0.6）。页面里把 C 在舞台上放大约 12 倍，才和参考接近；
  - 同样的放大用在 fktn-001 10.95 s 会让整个地板过曝，所以不是三盏主灯（C / L / R）普遍偏暗，没有采用；
  - 已排除：
    - 光照贴图体积：只有 4.7–16.5 s 一个静态 clip（001_03，蓝色 × 0.3）；
    - 地面材质：Environment/Default，介电（metallic≈0），smoothness≈0.8，没有光照倍率属性；
    - GPA 延迟灯光着色器（program 47）：标准 1/d² × 平滑衰减 × 锥体² × 阴影，光色与角色的一致；另有 backlighting 项（m_BackLightingIntensity），最多让漫反射翻倍；灯光还会乘一个逐像素的 G-buffer 纹理（t5，很可能是环境 G-buffer 写入的 o3，即烘焙光照贴图），但 hski 地面该处的光照贴图解码后只有 0.7–1.0；
  - 现有 F9 捕获都是 fktn-001。要定案，需要一份 hski-001 7–10 s 的 F9 捕获，对照 C 的 _LightPosWS / _LightColor；
  - 另外：Spot Light_S_02（强度 100）被另一会话的 `SPOTLIGHT_S_STAGE = 0.4` 一起压暗了，因为匹配的是路径里含 "Spot Light_S"。它的 range 只有 10，照不到她脚下。
  - 另外：工作区里有别人在 12:28 改的 `gakumas-shader.js`，GLSL 注释里的反引号把 JS 模板字符串截断了，导致整个页面加载失败。已把注释里的反引号和长破折号换成 ASCII，没改着色器逻辑。

## ProFlare 光晕按元素绘制（2026-12-01）

- 现象：fktn-001 38.3 s 背后横贯全屏的两条亮线；参考视频在同样位置是放射状星芒。
- 原因：背墙的 lightpar-M0–M15 在这段选用 flareIndex 4（WhiteStreark）。播放器原来只画每个光晕的第 0 个元素，名字带 Streak 时画成 0.12 屏宽的细横线，16 盏叠在一起就成了横贯全屏的亮线。
- 游戏数据：每个 ProFlare 由多个元素组成，例如 WhiteStreark = Streak_LongWhite、Glint_Small、Glint_Long（99°）、Glow_Chroma2 等 8 个元素。元素都取自同一张 ProFlareAtlas（49 个精灵，UV 矩形，原点在左下）。光晕本身还有 GlobalScale 100、GlobalBrightness、距离缩放 / 渐隐（GlobalMaxDistance 150）和角度渐隐（maxAngle 90）。
- 改动：
  - `equipment.py`：每个光晕导出全局参数，以及元素的可见性、anamorphic；`equipment.json` 新增 `flareAtlas`（sprites 表），并输出 `flare-atlas.png`。`build_equipment` 新增 out_dir 参数，`build_live.py` 传入；
  - `gakumas-live-equipment.js`：删掉手画的横线贴图，每个灯建最多 8 个屏幕空间精灵；每个元素用图集 UV、保留精灵宽高比（Streak_LongWhite 是 0.088 × 0.029 的细条）、角度、缩放、色调和亮度，加法混合。元素高度（占屏高）= FLARE_SIZE × GlobalScale × transform 缩放 × 元素缩放 × flareScale，再按投影换算，与相机 FOV 无关；
  - 颜色用灯光原值（ProFlare 通过顶点色传入，Unity 不做线性化），图集按线性读取。按 sRGB 解码时射线从 0.3 压到 0.07，会被柔光元素盖住，看起来只是一团雾。
- 标定：游戏在自己的 compute pass 里画光晕，画布单位没有还原。FLARE_SIZE 0.0016 和 FLARE_GAIN 0.8 是对照参考视频 38.3 s 中间两颗星（亮核 + 放射射线 + 淡横条）目测定的；30 s 的小光点没有过曝。
- 已重建 fktn-001、hski-001 的 equipment.json 和 flare-atlas.png。
- 没查：游戏是否让光晕参与 bloom。现在光晕会进 bloom，亮核会再扩大一些。

## 角色额外光只用演员层的灯（2026-12-01）

- 现象：重新加载后 fktn-001 10.95 s 的角色仍比参考视频亮。逐盏测算发现，主要来自 Spot Light_S：它离角色约 5 m、强度 50–70，在角色腰部的贡献约为 1.6 × 反照率。
- 依据：
  - Ghidra 反编译 `Campus.Common.CampusActorRendererFeature/CampusActorRenderPass::SetupActorLighting`：遍历相机可见灯，只保留 `UniversalAdditionalLightData.m_RenderingLayers & 4` 不为 0 的灯，最多 8 盏；`InitializeLightConstants_Common` 写颜色、位置、衰减和方向，方向.w = `m_CustomLightingType`，再按灯的范围球与每个演员的 AABB 求交，生成每个演员的 8 位灯光掩码（着色器里的 `cb2[0]` 按 `cb3[17].y` 取字节）；
  - 字段偏移取自 F9 捕获的 type-catalog：0x38 = `m_RenderingLayers`，0x5c = `m_CustomLightingType`；
  - 着色器在 `m_CustomLightingType == 1` 时走另一条分支：只乘光色 × 锥体衰减 × 底色，没有距离衰减、卡通阶跃和高光。fktn-001 和 hski-001 的演员灯都是 0。
- fktn-001 的演员灯：Spot Light_C / L / R（layers 5）、Point Light_Chara_01、Point Light_Cut-016（layers 4，只照角色）。Spot Light_S 和全部设备灯都是 layers 1，不照角色。hski-001 是 C / L / R 加 4 盏 Chara 灯。
- F9 捕获里同一盏灯的 `_LightLayerMask` 会在 17 和 21 之间变化，但 clip 里没有 `m_RenderingLayers` 的绑定。global-writes 按值去重，逐灯重建这个值不可靠，所以以静态的 `m_RenderingLayers` 为准。
- 改动：
  - `lights.py` 导出 layers 含 1 或 4 的灯（新增只照角色的 Chara 灯），每项保留 `layers`；
  - `gakumas-live-lights.js` 场景光只用 layers & 1；`actorEntries` 只用 layers & 4，`ACTOR_LIGHT_SCALE` 改为 1（游戏不额外缩放）；
  - 已重建 fktn-001、hski-001 的 lights.json / lights.bin。
- 验证：fktn-001 10.95 s 角色亮度与参考接近；22.6 s、64.1 s 正常，64.1 s 头顶受 Spot Light_L（45）照亮，与参考的头发高光一致。hski-001 7.2 s 仍有 C / L / R 的紫粉色受光，参考几乎是全黑剪影，还没查原因。
- hski-001 8.9 s（镜头 4）：`Spot Light_S` 这一帧强度是 0，而且人在它 10 m 范围外。画面上方的逆光是 `Spot Light_S_02`（约 (68, 57, 100)，层 1，只照舞台）。之前加的圆盘光晕会挡在人身后，已关掉。角色轮廓光改回点乘相机空间法线（和 `Campus/Actor/Default` 一样），不再用视图空间的 `normal`。
- 还没处理：舞台本身（地板、道具、墙）仍比参考亮、颜色发灰，这是场景光和后期的问题，与角色无关。

## 偶像受光与逆光剪影（2026-12-01）

- 用户希望能做出 hski-001 7.2 s 门口的逆光剪影，并指出角色始终带一点基础亮度。
- 改动：
  - 共用模块加了开关，默认关闭，其他场景不变：`gakumas-shader.js` 的 `gkAddLightPhysical`、`live-portrait.js` 的同名 uniform，以及 `gakumas-look.js` 读取 `stage.actorLightTint` / `actorShadeTint` / `actorLightPhysical`；
  - `gakumas-live-lights.js` 新增 `actorEntries`（`ACTOR_LIGHT_SCALE` 0.25）；
  - 播放器在 `applyStageLights` 里写 `stage.sceneLightEntries`，并打开上面三个开关。
- 结果：hski-001 7.2 s 是剪影加紫色轮廓光，脚下点光源照亮腿部；fktn-001 22.6 s、60 s 亮度和视频接近；hski-001 61 s 是偏暗的逆光人物。
- 2026-12-01 补：四份 GPA 帧的 `Campus/Actor/Default` 确认混合方式。主光是 `反照率 × lightColor`（方向只参与阴影阶跃和高光），`lightColor` 按 Volume 原值上传，四帧为 (0.42, 0.11, 0.15)、0.20、0.35、0.52。环境光是 `max(SH,0) × giScale × 反照率`（giScale 0–0.1）。轮廓光另加。反汇编里主光写进 r3，额外光循环仍乘 r0（反照率加环境高光，再加上这盏灯自己的高光），求和后乘 `cb0[154].y`，再加回 r3。文章 3.16 把额外光乘在主光结果上，和这段字节码相反；主光约 0.2 时角色会被压暗。`shadeApply` 为 1 时额外光的卡通阶跃饱和成 1。播放器此前把主光做了 sRGB 转线性，0.2 变成约 0.033。现改为原值，额外光改回乘反照率。剪影的 0.01 仍然接近全黑，轮廓光未改。`ACTOR_LIGHT_SCALE` 定为 0.4：满强度时 fktn-001 24.4 秒的脸被近处灯和 bloom 照白，0.4 时袖子的青、粉色和脸的细节接近参考视频。

## 场景道具、显示屏视频与剪影（2026-12-01）

- 新增 `props.py`（道具运动，已接入 `build_live.py`）。`gakumas-live-equipment.js` 新增 `setProps` / `updateProps` / `canvasScreens`。
- 视频：
  - 反编译确认，视频轨道播放时 `VideoImage` 会被启用；用户也确认琴音的背板视频是播放的，之前那段参考视频有问题；
  - `monitor.py` 提取 mp4 并记录播放区间；
  - `gakumas-live-monitor.js` 新增视频图层和 `createCanvasScreenMaterial`；叠加图片遵守 ActivationTrack。
- hski-001 用参考视频 `E:/download/hanami-saki-live.mp4` 核对。视频时间 = Live 时间 − 0.19 s（按镜头切点 9.28↔9.47、47.5↔47.7、73.12↔73.27 推算）。94 s 的两台显示器位置和剪影与参考一致。
- 已重建 fktn-001 和 hski-001 的数据。
- 还有差异：
  - 显示器屏幕原先过亮，因为把 HDR 发光 4 当 sRGB 线性化成了 25.3，已改为直接用 4；改完后页面卡在加载，没能验证（见下条）；
  - hski-001 舞台中央的黑色亮面地板，参考视频里清楚倒映着墙面大屏的文字，我们的地板反射太弱。反射参数是按琴音的哑光地板调的，需要按材质的光滑度区分。
- 最后验证时，两首 Live 页面都卡在"正在加载偶像模型"，请求停在 `secondary-motion-worker.js` 等物理 worker 文件之后。这些文件刚被另一边的物理 worker 工作改过，不是这次的改动造成的。

## 光束亮度（2026-12-01）

- 用户反映 fktn-001 的 2:00.8 光束太亮，是 Deco_02/03 两道黄色追光。参考视频 120.89 s 看不到它们，只有脚下的光斑和投影。
- 原因：光束着色器没有 VLB 的 3D 噪声（Deco 的 `noiseIntensity` 为 1）和 `depthBlendDistance` 深度柔化。
- 修正：
  - `gakumas-live-equipment.js` 的光束着色器加上噪声和深度柔化（`beamUniforms`、`setSceneDepth`）；
  - 播放器在 `applyFrame` 开头调用 `copySceneDepth()`，复制上一帧的线性深度；
  - `deco.py` 导出这两个参数。
- 结果：2:00.8 偶像清晰可见，光束只剩淡淡的光雾（仍比视频略明显）；80 s 的蓝色设备光束依旧清晰。
- 未做：Deco 的 Recorded 位置、角度和 spotAngle 动画，以及 DecoRoot 的位置约束。

## 角色投影（2026-12-01）

- 新增 `gakumas-live-actor-shadow.js`（`LiveActorShadow`）。播放器在 `applyVolumes` 之后调用 `applyActorShadow(resolved)`，用 Volume 栈里的 `VLActorShadow` 设定方向和强度。
- 反编译 `VL.Rendering.ActorShadowPass.UpdateShadowData` 后确认：方向是相机旋转 × `Quaternion.Euler(lightDirectional.y, -lightDirectional.x, 0)`。F9 捕获逐帧核对，与 `_WorldToActorShadow` 的阴影轴点积为 −1.000。
- 接收：舞台材质的间接光 + 直接光 × (1 − strength × PCF 阴影)。
- 未做：
  - 偶像自身的阴影（`facePartsShadowStrength`）；
  - 阴影边缘的软硬程度没有和游戏逐像素比较。

## 音频对齐（2026-12-01）

- **现象**：ttmr-001（Luna say maybe）音画不同步，歌比画面早约 2.2 秒。
- **原因**：Audio 导演 BGM 的 `m_Start=2.2`、`m_ClipIn=0`，歌曲从 Live 2.2 s 才起播；`export_audio` 原先原样写出 wav，播放器又用 `audio.currentTime` 当 Live 时间。
- **对照**：fktn-001 / hski-001 的 `m_Start == m_ClipIn`，所以碰巧对齐；ttmr-001 不是。
- **修正**：
  - `build_live.py` 按 AudioTrack 在 wav 前补 `m_Start` 秒静音、丢掉前 `m_ClipIn` 秒；`live.json` 写 `audioStart` / `audioClipIn` / `audioAligned`；
  - 播放器在 `audioAligned === false` 时用 `liveTime = audio.currentTime + (audioStart - audioClipIn)` 兜底；
  - 已重建本机 `output/gakumas-live/ttmr-001/audio.wav`（156.7833 s，含 2.2 s 静音；原文件备份为 `audio.source.wav`）。

## 一键转换（2026-12-01）

- 新增 `convert_live.py`，依次完成：资源包（清单依赖闭包，从本机缓存复制或下载）→ 舞台（Unity probe + `export_scene.py`）→ 动作（工作台 Unity 烘焙）→ `build_live.py`。
- 依赖靠清单条目的 `dependencies` 字段求闭包，不需要 CAB 索引。
- 舞台按命名约定 `env_3d_live_<偶像><编号>-*` 查找；hski-001 对应 `env_3d_live_hski001-00-noon`。
- 顺带修正的写死之处：
  - `build_live.py` 的观众模型改为依赖里的任意 `crw_mdl_mix_*`（hski-001 用 `00-00_02`）；
  - 播放器的服装在 URL 未指定时读取 `live.json` 的 `costume`。
- 动作烘焙用的是琴音的重建 Avatar；换偶像时身体比例会有差异。
- 实测 hski-001：一条命令跑完（舞台 16 分钟、动作 3.5 分钟、转换 1 分钟）。在 30 s、34 s、61 s 截图检查：舞台、观众、灯光、屏幕文字、Solo1 演出服、舞蹈都正常。没有和游戏视频对照。
- 角色投影补了相机深度衰减：低机位时阴影曾被拉成横贯画面的长条，按 `_ActorShadowParams.zw` 的规则修正后，只保留到角色背面深度为止。

## 实时舞台灯光（2026-12-01）

- **起因**：用户反映场景接受灯光的能力不足、偏暗。F9 捕获显示，游戏每帧画 10–20 盏延迟实时灯，而播放器的舞台一盏都没有。
- **新增文件**：
  - `lights.py`：导出 `lights.json` 和 `lights.bin`，已接入 `build_live.py` 和 `live.json`；
  - `gakumas-live-lights.js`（`LiveStageLights`）：播放器在 `applyFrame` 里、设备组更新之后调用 `applyStageLights()`；
  - `tools/capture-lights.py`：从捕获重建每帧的灯光列表，供校验。
- **两类灯**：
  - 设备灯 `EquipmentReceiver/*/reallight-*`（`LiveLightComponent`）：颜色 = linear(流颜色) × `intensityScale` × 流强度，方向取静止姿态；运行时从设备组已算好的流读取；
  - 时间线灯 `RealLight/*`、`Gobo/*`：Light / Gobo 导演的 AnimationTrack，在转换器里按 30 fps 烘焙。混合规则包括淡入淡出、Hold 外推、覆盖子轨道；无限 Recorded 片段要先套上轨道的 `m_InfiniteClipOffsetPosition/EulerAngles`。L / R / C 带 `LookAtConstraint`，运行时朝向偶像头部。
- **校验**：60 个捕获帧中，652 盏照舞台的灯匹配上 542 盏。位置误差 < 1e-4 m，颜色相对误差 < 1e-5，聚光灯方向误差 < 0.02。
  - 没匹配上的，是锥轴远在画面外的灯（例如 4.2 s 的 8.5° 长焦特写时的 S0-L）。Unity 的剔除比较粗，仍然会画它们，但它们照不到画面里的像素。
  - 多出来的有 S9/S7：捕获里它们的层遮罩是 16，不照舞台，但运行时改层的机制没找到；S9 在地板下方，对舞台表面几乎没有影响。另外还有 T0/Q1 的个别帧。
- **着色器**：
  - `attach()` 把舞台材质原来手调的衰减（×0.08）换成 URP 的物理衰减：1/d² × saturate(1 − (d²/range²)²)²；聚光锥衰减 saturate(dot × scale + offset)² 本来就一致；
  - `gakumas-scene.js` 的 `MAX_SCENE_LIGHTS` 从 16 提到 24，循环到 `gkLightCount` 就退出，其他场景不受影响。
- **剔除与排序**：
  - 点光源用范围球，聚光灯用沿轴 6 个球覆盖锥体，对相机视锥做剔除；
  - 再按 峰值颜色 × range² 和与相机的距离排序，取前 24 盏。
- **强度**：游戏里每盏灯都有阴影（`_ShadowLightIndex`），我们没有，被布景挡住的光也会照到，按捕获强度画面会发白。整体乘 `DEFAULT_INTENSITY` = 0.6，这是对照参考视频 22.6 s、71.6 s 目测的。
- **调参入口**：`gakumasLive.stageLights.intensity`、`.enabled`、`.active`（当前使用的灯）、`.stats`。
- **未做**：
  - 灯的阴影；
  - 摇头灯的实时灯（`LiveLightBasic` 在 realLight 参数 > 0 时启用，捕获的 4–16 s 里没出现）；
  - 偶像身上的实时灯（层遮罩里的 16 位）；
  - Gobo 图案（cookie）。

## 摇头灯光晕修正（2026-12-01）

开场（t ≈ 0.3 s）观众席左上出现一大块边缘生硬的紫色亮区，参考视频里那里是暗的。用像素探针逐项排查（关掉球形雾、深度雾、光照贴图和光束都没有变化，只有关掉光晕会消失），确认来自 M 组染色灯（`lightpar-M*`）的 ProFlare 光晕。

原因：
- **形状错**：这些灯用的是 `WhiteStreark` 横向细条光晕，播放器却一律画成圆形柔光，大小达到画面高度的 25%，几个叠在一起又经过 bloom，变成大块亮紫色。
- **边缘生硬**：光晕精灵在灯头的深度上做了深度测试，每一块更近的看台都会把它按像素裁掉，形成台阶状硬边。ProFlare 是不做逐像素深度测试的叠加层。

修正（`gakumas-live-equipment.js`）：
- 光晕不做深度测试；
- 名字含 streak 的光晕改为横向细条（宽高比 20:1）；
- 亮度乘上元素自带的 Brightness × ElementTint.a；
- 基础尺寸按参考视频校准：0.3 s 处只有小光点，没有横贯画面的条纹。

校验：同一像素从 (185, 170, 255) 降到 (0, 0, 0)；0.3 s 和 55.2 s 截图与视频一致。仍有两条很淡的横条，视频里同一位置是观众荧光棒，这部分还没做。

**像素探针**：面板约 1 fps，截图不可靠。可以直接调用 `player.sharedStage.compose()` 同步出图，再 `gl.readPixels` 读取指定位置，每次约 4 秒，不依赖渲染循环。用法见本轮会话记录：`readNow()`。

以下是接入前的记录，留作参考。

## 接入前的记录：环境光照（Volume 时间线）

参考视频是 `E:\download\fujita-kotone-live.mp4`。视频时间 = Live 时间 + 0.09 s（由音频互相关得到）。

和游戏画面对比：游戏里整个会场很暗、偏洋红，霓虹招牌在发光；我们现在显示的是导出时 noon 光照贴图的全亮度。

差异主要来自 Light 导演里的 Volume 轨道（`lightmap`、`fog`、`cut`、`override`、`rim`、`paraffin`）。

### 已完成

- `volumes.py`：导出 7 条轨道、440 个片段、266 个 Volume，格式与舞台 scene.json 的 volumes 相同，已接入 `build_live.py`，`live.json` 里加了 `"volumes": "volumes.json"`。
  - Crowd 轨道有 12 个片段解析不到 Volume。它们的 Volume 在别的资源包里，只影响观众，可以忽略。
- `gakumas-live-volumes.js`（`LiveVolumeTimeline`）：算出某一时刻生效的 Volume 及其权重和优先级，再交给 `gakumas-scene-core.js` 的 `resolveVolumeStack`。规则来自反编译 `CampusVolumeTimelineMixerBehaviour`：
  - 片段播放期间启用它的 Volume；
  - 同一轨道只有一个片段时，权重 = 片段权重；
  - 两个片段重叠时，先开始的权重为 1，后开始的取片段权重，优先级 +1。
- 校验：`node scripts/gakumas-live/tools/validate-volumes.mjs`，对比 F9 捕获（Live 时间 4.2–16 s）。
  - **光照贴图色、深度雾和球形雾的密度与颜色完全一致。**
  - paraffin 光斑颜色 716 帧中 558 帧一致；不一致的 158 帧都在交叉淡化期间。
  - 注意：捕获 `frames.jsonl` 里的 `time` 是游戏时钟，不是 Live 时间。Live 时间要取 `directors[].time` 中 `state === 1` 的那一项。

### 游戏实际上传的数值（与舞台现有代码的差异）

| 参数 | 游戏 | 舞台现有代码 |
|---|---|---|
| `_LightmapScaleColor` | **原始**颜色 × intensity，不做线性化 | `sceneGrade` 线性化后再乘，会暗约 3 倍 |
| 深度雾 / 球形雾密度 | density⁴ | 直接用 density；riverbed 另外做了目测缩放 |
| 雾颜色 | 线性化 | 线性化（一致） |
| VLParaffin 的嵌套颜色 | 交叉淡化时插值 | `lerpValue` 只插值一层数值字段，嵌套颜色直接跳变 |

### 下一步（按顺序）

1. **接入播放器** `gakumas-live-player.js`：舞台加载后，用 `new LiveVolumeTimeline(volumesJson, stage.sidecar.volumes)` 建实例。每帧调用 `resolve(time)`，只在 `key` 变化时：
   - 用 `scenePost(stack, activeComponents, stage.sidecar.scene)` 得到 post；
   - 用 `sceneSphereFog(stack)` 和 `sceneDepthFog(stack, activeComponents)` 得到雾，两者的 `density` 都改成 `density ** 4`；
   - grade 的 `lightmapTint` 改成原始颜色 × intensity；
   - `stage.grade = {...post.grading, fog, depthFog}`，然后调用 `stage.applyGrade(grade)`；
   - `stage.actorLight = sceneActorLight(stack)`；
   - 更新 `host.player.postPass`：直接设 `settings` 和 `modules[name]`，再调用 `sync()`。**不要每帧调用 `apply()`**，它会清空 TAA 历史。
2. 用参考视频逐镜头对比：本地抽帧脚本在会话临时目录里，可以用 `ffmpeg -ss <t+0.09>` 重新抽帧。重点看 21.1、30.8、55.2 s。
3. 修 paraffin 等嵌套参数的插值：在 Live 播放器里自己做递归插值，不要改舞台共用的 `lerpValue`，以免影响其他场景。
4. 看偶像打光：`VLActorParameter` 的 lightColor 0.2、giScale 0.1、rim，以及 `sceneActorLight` 是否被肖像播放器每帧读取。
5. 之后再做：
   - 霓虹招牌发光：Other 导演的 Deco 轨道，加上材质自发光；
   - 真实光源：63 个 LiveLightComponent，以及 Light 导演 RealLight 的动画；
   - 游戏画面是宽银幕比例（传感器 56.4:24），可能需要上下黑边。

## 工具和经验

- **反编译游戏代码**：用 Ghidra 12（需要 JDK 21 以上，路径 `C:\Program Files\Eclipse Adoptium\jdk-25.0.0.36-hotspot`），配合 `tools/DecompileMethods.java` 和捕获里的 `method-map.tsv`。
  - 首次导入：`-import GameAssembly.runtime.dll -noanalysis`。
  - 之后改用 `-process GameAssembly.runtime.dll`，速度快得多。
  - 正则写进文件，用 `@文件路径` 传入，因为 cmd 会把 `|` 当成管道。
- **浮点常量**：反编译结果里的 `_DAT_7ff9bd60....` 可以直接从 dll 里按节表换算后读取。镜像基址是 0x7ff9b4d30000。
- **加进舞台场景的网格**：
  - 必须设 `material.userData.outlineParameters = { visible: false, keepAlive: true }`，否则偶像的 OutlineEffect 会把它们画成黑色描边壳；
  - 自定义顶点着色器的网格还要设 `userData.gkNoVelocity`，让 TAA 速度缓冲跳过。`gakumas-taa-velocity.js` 已加入这个判断。
- **浏览器面板只有约 1 fps**：截图会滞后好几帧；渲染循环里一旦抛错，画面就会冻住。验证时先调用 `gakumasLive.applyFrame(t)`，等 8–10 秒，并检查控制台再看截图。

## 本轮改动的文件

| 类别 | 文件 |
|---|---|
| 转换器 | `scripts/gakumas-live/`：`build_live.py`、`actors.py`、`motion.py`、`equipment.py`、`deco.py`、`prefab_geometry.py`、`volumes.py`、`monitor.py`、`anim_clip.py`、`reflections.py`、`effects.py`、`download_bundles.py`、`README.md`、`HANDOFF.md`、`tools/` |
| 播放器 | `gakumas-live-player.html/js`、`gakumas-live-equipment-core.js`、`gakumas-live-equipment.js`、`gakumas-live-volumes.js`、`gakumas-live-deco.js`、`gakumas-live-monitor.js`、`gakumas-live-reflection.js`、`gakumas-live-effects.js` |
| 共用模块 | `gakumas-taa-velocity.js`：只加了 `gkNoVelocity` 跳过条件 |
| 测试 | `tests/live-equipment-core.test.mjs`、`tests/live-deco.test.mjs`、`tests/live-effects.test.mjs`、`scripts/gakumas-live/tests/test_anim_clip.py`、`scripts/gakumas-live/tests/test_monitor.py`、`scripts/gakumas-live/tests/test_effects.py` |

## 跟随偶像的位置约束（2026-12-02，hski-001 F9 捕获）

- 用户提供了 hski-001 的 F9 捕获：`G:/gkmas/gakumas/gakumas-local/live-capture/capture-2026-12-02-054328-30736-845970328`，覆盖 6.0–18.3 s。用 `tools/capture-lights.py` 还原了逐帧的延迟灯光。
- 0:08.8 地上那束聚光是 Spot Light_S_02，不是 C：
  - 颜色 (67.7, 56.8, 100)，range 10，spot 50/30，与捕获一致；
  - 捕获里它随偶像移动：7.5 s 在 (0, 2.78, −8.09)，8.8 s 在 (0, 6.09, −0.01)，10.0 s 在 z 1.59；我们原来固定在静止位置 z 11.42；
  - 原因：父物体 `RealLight/Spot Light_S_02` 带 PositionConstraint，source 为 `VirtualActor_00/Hips-PosXZ`，m_TranslationOffset = (−0.096, 6.09, 5.95)。捕获确认 Hips-PosXZ 的 y 为 0。
- 改动：
  - `lights.py`：新增 `_follow_constraint` / `_follow_sample`。灯本身或最近的祖先上，若有指向 VirtualActor_00/Head 或 Hips-PosXZ 的单源 PositionConstraint，就把烘焙位置改为相对约束源：受影响的轴取 offset，其余轴取 atRest，anchor 通道写 1（头部）或 2（髋部 XZ）；lights.json 的条目里写 `follow`。CampusLight 只在控制变换时才清空 anchor；
  - `gakumas-live-lights.js`：anchor 1 加头部位置，anchor 2 加髋部的 x / z；`update` 新增 `hips` 参数，播放器传入；
  - 删除了另一会话的 `SPOTLIGHT_S_STAGE = 0.4`：它是为 S_02 停在静止位置、把前方地板洗成蓝紫而加的；
  - 已重建 hski / fktn / ttmr 的 lights。
- 验证：
  - hski 烘焙对照捕获：非跟随灯的位置误差基本为 0；C / L / R 的颜色只在 clip 切换的那一帧（7.62 / 9.45 / 14.9 s）有偏差，原因是 30 fps 插值；
  - fktn 对照旧捕获：C / L / R 完全一致，S 误差 0.14 m；fktn 10.95 s 画面和之前相同；
  - hski 0:08.8：S_02 落在 (−0.02, 6.09, 0.05)，照亮她脚下和前方的地面；参考视频更白更亮一些。
- 还没处理：
  - 其他约束：hski 的 Gobo 灯是 RotationConstraint，跟随灯具；ttmr 的 RealLight_Equip / LightShaft 是 ParentConstraint，跟随灯具镜头；
  - 另一会话加的 backlight halo 两个圆盘仍在；
  - fktn 的 `Spot Light_S_cut-047` 和 Chara 灯也改为跟随，但没有逐帧对照捕获。

## 光晕尺寸与 hski 0:08.8 的强光（2026-12-02）

- 反编译 `LiveLightBasic.OnApply`：选中的 ProFlare 设为可见，并把它的 transform localScale 设成 clip 的 flareScale（取代预制件上的缩放，不是相乘），GlobalTintColor 设为颜色 × 强度，alpha 为强度。
- 原来的播放器把预制件缩放 × flareScale，等于把缩放算了两遍（lightpar-O0：3 × 3，光晕元素有 0.5–0.74 屏高）。已改为只用 flareScale，FLARE_SIZE 从 0.0016 减半为 0.0008，fktn M 灯的尺寸不变（0.0016 × 0.5 × 0.8 = 0.0008 × 0.8）。
- 0:08.8 参考视频里她头部左边的紫色强光：
  - 最接近的是背后的 lightpar-M10（NDC −0.01, 0.32，在她头后）和 lightpar-O0（−0.17, 0.32）的光晕，不是实时灯；
  - 导出的 ProFlare 数据是 RaycastPhysics 0、pixelBasedOcclusion 0，即不做遮挡；参考视频里光晕也叠在她的头发上。另一会话加的软遮挡会把 M10 整个藏到她身后；
  - 在页面里关掉遮挡、增益调到 2，星光会出现在她头部附近，但位置偏右、亮度分布和参考不同；
  - 光晕亮度：O0 的颜色只有 0.01–0.04（GlobalBrightness 0.3 × 增益 0.5 × 距离 0.51 × 角度 0.91）。ProFlare 在游戏里由 compute shader 渲染，亮度换算没有还原。
  - 遮挡和增益都是另一会话有意改的，等用户决定，这次没改。
- 景深：hski F9 捕获里 `_DOFCurveParams` 在 7.62–10.9 s 没有写入，说明这个镜头（cut 3，7.63–9.47 s）游戏没开景深；其他镜头有（x 约 44–54、6–7、400–560）。参考里的柔和感来自泛光和视频压缩。VLDOF 的参数语义还没反编译（`VLPostProcessPass.SetDOFCurveProperty`）。

## 手毬话筒朝向与话筒架（2026-12-02）

- `actor_props.py`：身体动画里 `*Hand1_I` 的旋转先取逆，再绕挂点骨骼的 X 轴转 180°（glTF 四元数 `[w, z, -y, -x]`）。只取逆时话筒头朝下（用户反馈 1:16.3）；翻转后在 62 / 75 / 76.3 / 90 / 111.1 / 130 s 话筒头朝上，离头骨 0.16–0.25 m，76.3 s 浏览器里确认网罩在下巴下方。
- `gakumas-live-actor-props.js`：导出器保留每个网格节点的 prefab 世界矩阵（顶点在节点局部），之前把它丢了，话筒架上半部分（独立节点）因此"透明"。现在放置为 prop × part(t) × restPart⁻¹ × 节点矩阵。
- "部分镜头丢下半身"未复现：Geo_Body 是单个网格（剔除只会整体消失）；全曲每 0.5 s 从胯部向下射线检查，没有舞台面盖住双脚的帧。需要具体时间点。

## 莉莉娅 kllj-001：剪叉升降台（2026-12-02）

舞台的 4 台 `mdl_env_cmn-parts_live-kllj001-00_elevator0 Variant (n)` 是"大量形变"的来源，原先转换器缺了三步：

1. **位置约束跟随**（`props.py` `_position_followers`）：动画只驱动 `Top`；`Geo_Top`（台面）和 `Geo_Light`（边缘灯带）靠 PositionConstraint 跟随 `Top + (0, -1.493, 0)`。原来它们停在静止高度，台面和灯带浮在空中（白线）。
2. **TwoBoneIK**（`props.py` `_two_bone_iks` / `_solve_two_bone`）：Animation Rigging 的 `TwoBoneIKConstraint`（root `LeftBase`/`RightBase`，mid `*Middle`，tip `*Top`，target `Top`，无 hint，MaintainTargetPositionOffset=1）。按 `AnimationRuntimeUtils.SolveTwoBoneIK` 逐帧求解：中间关节绕当前弯曲法线转 (旧夹角 − 新夹角)，再 FromTo 对准根关节；目标偏移在静止姿态下按目标的局部坐标绑定。尖端误差 < 1e-14。Base / Middle 的世界矩阵作为 props 节点输出（48 个节点）。
3. **蒙皮网格导出**（`SillyTavern/tools/gakumas-scene-export/export_scene.py` `export_skinned`）：原来导出器跳过所有 SkinnedMeshRenderer。现在 `Root_Body` 以外的蒙皮网格（角色和观众模型除外）导出为 glTF skin：顶点按静止姿态蒙皮到场景空间，每根骨骼一个平铺关节节点（世界矩阵 + Unity 路径），逆绑定矩阵为该矩阵的逆。`Geo_Arm` 只有 BlendIndices 没有 BlendWeight（单骨骼刚性蒙皮），按权重 1 处理。播放器 `setProps` 把关节节点（`isBone`）当作网格一样驱动，`SkinnedMesh` 跟随；蒙皮网格关闭视锥剔除。

另外：`Geo_Light` 是 `Environment/CanvasEmission`（灯点颜色采样 Monitor 画布 uv2）。`monitor.py` 现在也为 prefab 里的这类网格提取 uv2（网格在本 live 的 `fbx_mdl_env_cmn-parts_live-<key>*` 包里），`build_live.py` 把 monitor 步骤挪到 prefab 导出之后；`gakumas-live-monitor.js` `attachPrefabCanvasEmission` 给它们一个小着色器（底色 + 发光色 × 画布(uv2) × DefMap G 遮罩，按 albedo alpha 裁剪）。112 s 与参考对比：剪叉臂、台面高度和彩色灯边一致。

仍有差异：升降台降下时台面和舞台面齐平（3.977 vs 3.958），游戏里是受实时光和 SSR 反射的光滑面（50 s 呈蓝粉色），我们的 prefab 统一用不受光的暗化 albedo，黄黑条纹很明显。要对上需要让 prefab 的 `Environment/Default` 网格走舞台材质管线（实时光、探针、反射），没做。

## 升降台材质、观众贴图、激光（2026-12-02）

- **舞台材质用到 prefab 道具**（`gakumas-live-stage-materials.js` `applyStageMaterialsToProps`）：`props.json` 新增 `roots`（有运动节点的动画物体），其中 `Environment/Default` 网格改用舞台的 `environmentMaterial`（实时灯、该处光照探针 SH、反射探针、雾、调色），蒙皮网格在顶点着色器里补 three 的 skinning 块。kllj 降下的升降台就是舞台地面，50 s 现在是浅蓝带粉的反光面，和参考一致；之后 planar reflection 也会挂上去（rig 在 stage.root 下）。
- **观众**：`crowd.py` 导出每个子网格材质（`Campus/Crowd/Live`：`_BaseMap` × `_BaseColor`）到 `crowd/*.png`，`crowd.json` 变体带 `material`。播放器用同一个舞台材质（实例矩阵 + 骨骼调色板 + 近处隐藏打补丁），SH 取观众站位约 250 个采样的平均（kllj 0.10；全体中心是舞台本身，0.52 太亮）。CrowdVolume 的 profile / colorPreset 为空，F9 捕获里观众代码只写 `_BoundingMin` / `_MeshInfo` / `CrowdParams`，没有专门的光照参数。
- **激光**（之前完全没画）：`equipment.py` 导出 LiveLaser 夹具（关节、Beam 渲染器、默认参数）、`LiveEquipmentLaserClip` 的 `laser`（count / length / radius / angle 曲线 / randomSpeed）以及材质贴图 `laser-map.png` / `laser-noise.png`（`Campus/LaserShader`，加法）。求值核心按 `LiveEquipmentLaserAssetBehaviour.OnUpdateAnimationData`：主片段设 count、randomSpeed，length×1000 / radius / angle 按权重取整累加（×0.001）。渲染按 `LaserVertexJob.UpdatePlane` / `UpdateLaserVertex`：count 条光束绕渲染器 Y 在 angle 度内均分，沿 +Z 长 length，半宽 radius×20，绕光束轴面向摄像机；v2 × 360° 绕 Z 转扇面；u 取条带图集的 0.248 宽窗口，偏移 frac(randomSpeed·t) + i/16；颜色 = 颜色 × 强度，直接作顶点色（不做 sRGB→线性）。kllj 16 台、hski 14 台、ttmr 19 台。常数来自 GameAssembly（0.001、20、0.0625、0.248）。
- **泛光**：kllj 当前 VLBloom 强度 4.3、阈值 0.43、扩散 7，与游戏上传值一致。参考里更"糊"的光主要来自 VLDOF 景深（荧光棒、灯点成大光斑），还没实现；LED 灯点在参考里也更亮更白。
- 观察到：seek 后第一帧裙子偶尔透出内衬（下一帧正常），可能与手毬"丢下半身"同源（二次物理复位），未查。

## 景深 VLDOF（2026-12-02）

- **来源**：Ghidra 反编译 `VLPostProcessPass.DoVLDOF / DrawVLDOFBokeh / SetDOFCurveProperty / PrepareBokehKernel`、`DepthOfFieldData`、`VLCinemachineFocusPoint.PostPipelineStageCallback`；CoC 着色器从 `gakumas_Data/data.unity3d` 的 `Hidden/VL/PostEffect/DOF`（d3d11）取出 DXBC，用 Windows 自带 `d3dcompiler_47.dll` 的 `D3DDisassemble` 反汇编（脚本思路：解 LZ4 blob → 找 `DXBC` 魔数 → 逐个反汇编；反射信息被剥离，按结构认 pass）。
- **流程**：quality 3 = URP Bokeh DOF（全分辨率 CoC → 半分辨率预滤波 → 散景核模糊 → 4 点后滤波 → 合成，合成 smoothstep 用 2/1080、4/1080）。最大半径 = maxBlurSpread × 0.5 × 30/1080 屏高。
  - `useFNumber` 关（曲线）：`far = sat(sat(max(d01 − focus01 − farRange, 0)·curveScale) + offset)`，near 对称；curveScale = 1/(smoothness·focus01)，range = focalSize/(far−near)，offset = −(1 − 2·min(maxBlurSpread, 0.5))²。hski F9 捕获的 `_DOFCurveParams` 与此一致。
  - `useFNumber` 开：`coc = (1 − P/eye)·coeff`，coeff = (f/N)·F/(P−F)，F = f/1000，近侧再 × foregroundBlurExtrude。
  - 焦点：`focalPoint = |相机 − 目标| + offset`（VirtualActor 目标用偶像头骨，其它目标用 `camera.json` 新增的 `focus_position`，没有目标时用 Volume 的 focalPoint）。
- **实现**：`gakumas-bokeh-dof.js`（`BokehDepthOfField`、`dofCurve`、`bokehKernel`），`gakumas-post.js` 在 TAA 之后、泛光之前调用 `bokehDof`；播放器每帧由 Volume 栈 + 焦点算参数。浏览器里 42 点核会把只有几个像素宽的荧光棒印成点环，改成 5 圈 105 点（半径规律不变）。
- **Volume 修正**：被时间线片段控制的 Volume 即使预制体里 GameObject 是开着的，也只在片段内生效（kllj 的 cut-077、fog-006、lightmap-006、paraffin-060 之前一直常驻；cut-077 的 useFNumber 0 / smoothness 12.4 把后面所有切镜的景深都盖掉了）。其它三个 Live 没有这种情况。
- **验证**：kllj 1:06.2（cut-046，f/5.3、焦点 28.6 m）背景荧光棒成柔和光斑、偶像清晰，与参考一致。DOF 的 MRT 路径（quality 1/2）没单独实现，统一走散景路径。
- **对焦修正（hski 偶像糊）**：一个虚拟相机上可以挂多个 `VLCinemachineFocusPoint`（hski 每个都是两个，常常第一个没有目标）。`camera.py` 原来只读第一个，导致 hski 77 个切镜"无目标"，退回 Volume 的 focalPoint 默认 1 m，1 m 外全糊。现在取有目标的那个：hski 63 个对焦头部、8 个对焦 PostEffect 点、7 个确实无目标；四个 Live 的 `camera.json` 已补丁更新。F9 捕获的 Volume 栈（`volume-stack.jsonl`）在 hski 5.99 s：focalPoint 17.178（覆盖）、useFNumber true、f/3.5、maxBlurSpread 0.75、extrude 1.15，与播放器解析结果（焦距 17.135）一致。VLDOF 构造默认值：focalPoint 1、maxBlurSpread 2、useFNumber true、smoothness 0.5、focalSize 1。
