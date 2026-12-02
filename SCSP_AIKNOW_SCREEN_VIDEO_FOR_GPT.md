# アイノウ：手机屏幕视频接入说明（交给 GPT）

用户会自行解密影片。本文说明解密后的视频怎样接进 Live 播放器（`live-player.html?data=./output/scsp-aiknow/`）。不要尝试获取或提取游戏密钥。

## 1. 素材

- **源文件**：`output/scsp-aiknow/.build/aiknow-source/scene-project/Assets/2rdduna/`。共 8 个 `Aiknow_00N_*.bytes`，都是加密的 CRI USM，原名 `Aiknow_001_loop.usm` 等。
- **格式**：VP9 Profile 1，476×1000 竖屏，30 fps。解密前 ffmpeg 能读出容器，但画面是错误帧。
- **解密后转码**：
  - 已解密的 `.usm` 或 `.ivf`：
    ```
    ffmpeg -f usm -i Aiknow_001_loop.usm -c:v libvpx-vp9 -pix_fmt yuv420p -b:v 0 -crf 32 -an output/scsp-aiknow/screens/Aiknow_001_loop.webm
    ```
    `.ivf` 输入时去掉 `-f usm`。
  - 必须转成 `yuv420p`。Profile 1 是 4:4:4，浏览器不一定支持。
  - 如果原片带 alpha（USM 头里有 `alpha_type` 字段），先看画面是否需要透明；需要的话用 `-pix_fmt yuva420p`。
  - 转码后核对时长和帧数（`ffprobe`），和下表的片段长度对比。

## 2. 哪个视频在哪块屏幕、什么时候播

- **数据来源**：时间线 `aiknow.playable` 里的 3 条 Cri Mana Track。片段在 `Assets/MonoBehaviour/CriManaClip*.asset`，用 `m_movieData` 的 guid 指向 `.bytes`。
- **屏幕绑定**：在场景 `173_aiknow.unity` 的 PlayableDirector `m_SceneBindings` 里，已解析如下：

| 轨道 | 屏幕节点 | 片段（开始秒，长度秒，影片，是否循环） |
|---|---|---|
| Cri Mana Track | MONITOR_00 | 3.67，5.48，001_loop，循环 |
| Cri Mana Track_0 | MONITOR_01 | 3.67，5.48，001_loop，循环；25.55，15.03，003_loop，循环；55.37，12.95，002_loop，循环；69.85，9.63，003_loop，循环；95.95，12.92，007_loop，循环；110.92，5.08，003_loop，循环 |
| Cri Mana Track (1) | MONITOR_02 | 9.15，16.40，002_loop，循环；40.58，14.78，004_loop，循环；68.32，1.53，005_in，不循环；79.48，14.50，006_loop，循环；108.87，2.05，008_out，不循环 |

- 所有片段的 `clipIn` 都是 0。`m_loopWithinClip: 1` 表示在片段时长内循环播放。
- 不在片段时间内时，屏幕显示什么还没确认：可能是黑屏，也可能保持最后一帧。对照 MV 决定，MV 文件是 `E:\jiji\Download\「アイノウ」…P3).mp4`，与 Live 时间对齐，偏移为 0。
- 屏幕材质是 `M_Screen_1`，原 `_MainTex` 是占位图（灰色树）。三块屏幕的 MeshRenderer 共用这个材质。

## 3. 建议的实现方式

1. **转换工具** `E:\SCSP_Live\work\build_live.py`：
   - 在 live 步骤里解析上面的数据，可以复用 `movie_screens()` 和 `diagnose()` 里的场景解析方式。
   - 给 `live.json` 写入：
     ```json
     "screens": [{ "node": <MONITOR_0N 的 goId>, "clips": [{ "start": 3.67, "duration": 5.48, "video": "screens/Aiknow_001_loop.webm", "loop": true }] }]
     ```
   - 视频放在 `<out>/screens/`。找不到解密视频时保留现在的 `checks.movieScreens` 警告。
   - goId 从 `stage/stage.glb` 的节点 extras 里按名字 `MONITOR_00/01/02` 取。
2. **播放器** `live-player.js`：
   - 每块屏幕的材质克隆一份（原材质三块共用），把 `map` 换成 `THREE.VideoTexture`，`colorSpace = SRGBColorSpace`。注意 UV 是否需要翻转，对照 MV 确认。
   - 视频元素静音、`playsInline`、不自动播放。
   - 每帧在 `applyFrame(time)` 里找当前片段：`local = time - clip.start`，循环片段取 `local % video.duration`；如果和 `video.currentTime` 差超过约 0.1 s 就设置 `currentTime`。暂停、拖动进度条、导出视频时都要同步。
   - 片段外隐藏屏幕内容（或按 MV 处理），记得加缓存版本号。
   - 时间线脚本对材质做的改动（`live-stage-timeline.js` 的 `materialsOf` 会克隆材质）不要覆盖视频贴图。
3. **导出 1080p60**（`exportVideo`）：逐帧渲染时必须先等视频 `seeked` 再渲染，不能依赖实时播放。可以用 `requestVideoFrameCallback`，或 seek 后等事件。
4. **验证**：对照 MV 的 4、10、30、45、70、85、100、110 秒截图。确认屏幕画面、切换时刻、方向（上下左右是否翻转）都正确。然后跑 `node --test tests/*.test.mjs`。

## 4. 其他背景

- 本轮其他修改记录在 `SCSP_LIVE_HANDOFF_FOR_CLAUDE.md` 末尾的几节：站位映射、URP bloom、AllinOne 光效、贴脸隐藏半径等。
- 工作约定：
  - 未经用户同意不要提交，SCSP 数据不推送；
  - `live-player.js` 保持 LF 换行，不能有控制字符；
  - 用 Python 写文件时用 `newline='\n'`，路径里的反斜杠注意转义。
