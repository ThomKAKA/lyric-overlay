# 工作日志 · Lyric Overlay

> 用途：跨会话交接与上下文压缩前的状态快照。**任何会话开始，先读本文件，再读根目录 `AGENTS.md`**；每完成一次修改（含打包、验证、提交）立刻在顶部追加一段，再进入下一步。
> 最后更新：2026-12-14（跟随 Spotify 启停，提交见下方）

## 当前状态

- 技术栈：Electron 45 + esbuild + Node 原生测试（135 项），Windows x64 / SMTC 播放源。
- 已交付：逐字卡拉 OK、8 大行星主题 + 经典/自适应主题、11 种通用动效 + 15 种主题专属动效、BB-8 控制、迷你播放器（上一首/静音/音量/分段播放模式/下一首）、进度条拖动跳转、队列点击切歌、右下角缩放、编辑模式、托盘与全局快捷键、按歌曲记忆的词偏、跟随 Spotify 启停（计划任务拉起 + Spotify 退出后自动退出）。
- 最近提交：本轮「新增跟随 Spotify 启停」（已推送 `origin/main`，与本地 HEAD 一致）。
- 工作区：干净。
- 已启用状态：本机打包版已注册计划任务 `LyricOverlayFollowSpotify`，`cfg.followSpotify=true`，悬浮层当前正在运行。

## 未完成 / 下一步

1. **自动退出分支未实测**：`shouldQuitWithSpotify` 有单元测试，但缺少真机证据——需要用户正常关闭 Spotify（`taskkill /IM Spotify.exe` 只能杀掉子进程，主程序仍在播放），观察悬浮层是否在 15 秒内退出；Spotify 重新打开后应在 ≤30 秒内被计划任务拉起。
2. 用户实机确认分段键左右两半的点击与高亮；如需更明显的分组感可调分隔线/底色。
3. 用户实机确认逐字推进与词偏手感；若某首歌仍整体偏，直接用词偏校准，数值会按歌曲记住。
4. 可选项：主题切换回退「流光」的 UI 复核；15 个专属动效逐一目检。

## 2026-12-14 跟随 Spotify 启停（计划任务，不常驻）

- 需求演进：先要求「歌词栏跟随 Spotify 自启动」，我给出「常驻隐藏 + 自动显示」方案后被否决——「能不在后台常驻，只和spotify的启动绑定吗？」。Windows 没有「某进程启动时」这种计划任务触发器，只能选择「等待发生在哪里」，最终按用户选定的路线 A 做成计划任务轮询：零常驻 watcher 进程，悬浮层自身也在 Spotify 关闭后退出。
- 新增 `src/shared/autostart.ts`（纯逻辑，主进程只负责执行）：
  - `launcherScript()`：一次性检查脚本，顺序为「Spotify 没在跑就 `exit /b 0` → overlay 已在跑就 `exit /b 0` → `start "" "%~dp0LyricOverlay.exe"`」，每 30 秒只跑几十毫秒。
  - `taskXml()`：隐藏窗口 + `InteractiveToken` + 省略 `Repetition/Duration`（无限重复）+ `MultipleInstancesPolicy=IgnoreNew`；XML 特殊字符转义。
  - `triggerOffsets()`：**计划任务的最小重复周期是 1 分钟（PT30S 被判超出范围）**，30 秒节奏由两个相位差 30 秒的 `PT60S` 触发器拼成；≥60 秒只用一个触发器。
  - `planFollowInstall()` / `planFollowUninstall()`：安装为 write(launcher,utf8) → write(xml,utf16le) → `schtasks /create`，若存在遗留的 HKCU Run 开机自启条目则追加 `reg delete` 一并清掉（避免进程常驻）；卸载仅在任务存在时 `schtasks /delete`，但总是删脚本与清遗留条目。
  - `shouldQuitWithSpotify()`：`followEnabled && !running && absentMs >= 15s` 才退出；编辑态、Spotify 授权途中、开发模式一律不打断。
- 改 `src/main/main.mjs`：`DEFAULTS` 增加 `followSpotify: false` 并强制布尔归一；`applyFollowMode(on)` 统一装配 `FOLLOW_PATHS`（launcher 与 exe 同目录、XML 落在 `%APPDATA%\lyric-overlay\`）、读状态、按步骤执行、失败弹 `dialog` 提示，仅打包态生效；`--install-autostart` / `--remove-autostart` 改为走同一函数并以退出码反馈结果；`refreshSpotifyPresence`（4 秒节拍）新增 `spotifyAbsentSince` 缺席计时与自动退出分支；托盘菜单在「隐藏」之后新增「跟随 Spotify 自动启动」复选开关。
- 文档同步：README 新增特性条目、「跟随 Spotify 启停（仅对打包后的 exe 生效）」小节、托盘说明与测试数 125→135；AGENTS 的 §0/§3/§6 改 135，§4 文件地图补 `src/shared/autostart.ts`，§5 新增跟随模式不变量，§8 记录「首次拉起最多等 30 秒」；`scripts/build-portable.mjs` 打包后的提示文案改为「跟随 Spotify 自动启动 / 取消跟随」。
- 验证：
  - `npm test` 135/135（新增 `src/test/autostart.spec.ts` 10 项：脚本行序与守卫、UTF-16 声明、双 30 秒相位触发器且断言不出现 `PT30S<`、≥60 秒单触发器与 PT90S、`triggerOffsets(15)='0,15,30,45'`、安装步骤顺序与编码、卸载在有/无任务时的分支、宽限期边界、四种豁免、Spotify 在跑时永不退出）。
  - `npm run build` 通过（`dist/renderer.js 80.0kb`），便携包重建。
  - 真机端到端：计划任务确实拉起过 `LyricOverlay.exe`（5 个 Electron 进程），日志 `[spotify] running=true` 且曲目/歌词/封面正常解析；`schtasks /query /v` 核对「要运行的任务」路径、「作为用户运行 cslki」、重复每 1 分钟截止无、两个开始时间 `0:00:00` 与 `0:00:30`。
  - 可逆性：关闭 → 退出码 0、任务消失、`follow-spotify.cmd` 被删、配置回 false；再启用 → `[follow] 已注册 LyricOverlayFollowSpotify task=false legacyRun=false`，最终按用户意愿保持启用。
- 踩坑记录：
  - `encoding="UTF-8"` 的任务 XML 被 schtasks 判为「解析 XML 格式错误 (1,40)::无法切换编码」——必须声明 UTF-16 并以带 BOM 的 UTF-16LE 写盘（`String.fromCharCode(0xfeff) + content`，别在模板字面量里塞肉眼不可见的 BOM 字符）。
  - Git Bash 会把 `/FI` 之类斜杠参数当路径转换，需要 `MSYS_NO_PATHCONV=1`；控制台 GBK 输出用 `iconv -f GBK -t UTF-8` 读。
  - `taskkill /IM Spotify.exe`（不带 `/F`）只杀掉了子进程，主程序继续播放并切到下一首，因此无法用它验证自动退出——**不要强杀用户正在播放的 Spotify**。

## 2026-12-13 播放模式键改为分段控制（`b370149`）

- 澄清：上一轮把随机 + 列表循环做成一个联动按键，用户要求「按键可以只有一个，但控制要分离」。
- 改动：
  - `#modeBtn` 拆成 `#modeCtrl` 分段组：左半 `#shuffleBtn` 只切换随机，右半 `#repeatBtn` 只切换循环，中间细竖线分隔；悬停时整键一起提亮，各自 `on` 时单独用主题强调色。
  - 恢复循环三态 `off → 列表循环 → 单曲循环 → off`，恢复 `nextRepeat` 引用；两半的提示文案各自独立。
  - 整组仍按 Spotify 连接状态隐藏；紧凑窗口两半各 17px，整组 34px，控制条宽度与合并键接近。
  - README 同步为「一个分段键分别独立控制随机与循环」。
- 验证：`npm test` 125/125；demo 强制显示后截取四种组合（全关/仅随机/仅循环/全开），两半独立高亮、分隔线清晰、紧凑宽 34px；打包重启后确认真实 Spotify 连接下整组显示为一个分段键。

## 2026-12-13 逐字校准与 0.5 秒词偏（`b97c42c`）

- 反馈：歌词不准，需校准每一个字；新增歌词相对歌曲快慢的 0.5 秒步进校准。
- 改动：
  - 新增 `src/shared/timing.ts` 的 `karaokeBounds`：词级折点从 `word.t0` 改为 `word.t1` 与词右边界。原实现会在每个词开始时就把该词填满，整行实际提前一个词；现在每个词在自己的演唱区间内逐字推进，行级/纯文本仍退回整行线性插值。
  - 编辑工具栏新增「词偏」滑杆（位于动效之后，窄窗无需横向滚动即可看到）：-10s~+10s、0.5s 步进，正值让歌词提前（显示「快 x.xs」），负值延后（「慢 x.xs」）。按 `doc.trackKey` 记忆，只保存非零项、最多 300 首；主进程 `get-settings`/`set-settings` 负责读取、归整与持久化。
  - 进度条仍使用真实播放位置，只有歌词时间轴叠加偏移；拖动滑杆时立即重绘。
- 验证：`npm test` 125/125；demo 暂停在同一位置时，偏移 0 / 快 1.5s / 慢 1.0s 的卡拉 OK 填充分别为 257.7px / 396.9px / 156px；配置写入 `{"demo":1500}`；编辑工具栏截图确认词偏控件与标签。README、AGENTS 已同步（测试数 125，词级折点不变量）。

## 2026-12-13 随机 + 列表循环合并一键（`61cae0b`）

- 反馈：随机播放和列表循环做成一个按键。
- 改动：
  - 删除 `#shuffleBtn` / `#repeatBtn`，新增 `#modeBtn`，图标内并排绘制随机箭头与循环箭头，开启时整体高亮主题强调色。
  - 点击行为：任一模式开启时统一关闭（`shuffle=false`、`repeat=off`）；都关闭时统一开启（`shuffle=true`、`repeat=context`）。混合状态在提示文案中说明。
  - 紧凑窗口下按钮宽 33px（常态 38px），两枚小图标缩放显示，控制条总宽度反而略降。
  - 保留 `nextRepeat` / `repeatLabel` 共享函数与测试；单曲循环不再由悬浮层设置，可在 Spotify 客户端切换。
- 验证：`npm test` 121/121；打包重启后确认模式键出现在音量与下一首之间；demo 强制显示并放大截取开/关两态，双图标清晰、开启态跟随主题强调色。README 已同步说明。
- 备注：`.tmp/clip.mjs` 为局部截图脚本，位于已忽略的 `.tmp/`。

## 2026-12-13 缩放句柄主题化与歌词比例（`1b80787`）

- 反馈：右下角缩放双斜杠固定为蓝色，应跟随主题；歌词与歌词框相对大小不协调。
- 改动：
  - `#resize` 双斜杠改用 `var(--accent)` 派生的两级透明度，切换主题即时换色。
  - `fitFont`：高度预算扣除 10px 留白、除数 2.3→2.9，宽度仅用歌词列 86%，`maxGrow` 1.6→1.35（上限 80px），上下内边距下限 8px，行距 0.18→0.2。
  - 下一句字号 0.6→0.56；控制条与歌词间距随字号缩放（3–8px）。
  - 新增 `fitCard()`：非队列态卡片高度贴合内容，不再整窗铺满；队列展开时按 `tallMix` 从内容高度平滑过渡到整窗。
- 验证：CDP 注入中文长句实测 309×322 / 560×126 / 571×154 / 420×520 / 1100×220，字号分别为 17 / 32.8 / 34 / 22.3 / 59.4，均无横向溢出；火星主题编辑态确认句柄为暖橙强调色。
- 备注：`.tmp/cdp-shot.mjs`、`.tmp/one.mjs` 等为本地验证脚本，均在 `.tmp/`（已忽略）内。

## 2026-12-13 窗口缩放连续化（`c4d583d`）

- 反馈：竖向从「歌词+队列」到「紧凑卡片」两个尺寸之间缩放时是突然跳变，要求丝滑过渡。
- 改动：
  - `#card` 始终铺满窗口（迷你态除外），移除 `#root.tall` 的 stage/card/body/controls/bar 几何差异，阈值处不再拉高卡片或改变左右留白。
  - 队列改为常驻 flex 项，用 `--queue-h` / `--queue-o` 两个根变量控制展开高度与透明度；`applyLayout` 按 `min(h-340, h-0.8w)/60` 计算 0→1 的 `tallMix`，缩放时逐帧连续展开，不再 `display:none` 切换。
  - `fitFont` 按 `tallMix` 把歌词可用高度从常态平滑过渡到 40% 上限，字号不再在阈值处骤变。
  - `layoutFor` 的 compact 不再排除 tall：窄而高的窗口沿用压缩控制条，避免换行造成高度跳变。
  - 控制按钮、音量条、BB-8 列加入尺寸过渡，宽窗跨 `620px` 时平滑缩放。
- 验证：`npm run build`（renderer 78.0kb）、`npm test` 121/121 通过；用独立 profile 的 `--demo --shot` 在 420×380/410/430/460/520 与 309×322、509×200、300×140、620×150 截图，队列高度随窗口连续增长，卡片边缘跟随窗口。已 `build:portable` 重启打包版，紧凑窗口全部控制正常。
- 备注：`.tmp/smooth-profile` 为本地截图 profile，已加入 `.gitignore`。

## 2026-12-13 紧凑窗口控制条 + 专属动效（`dcf02a1`）

- 紧凑窗口不再隐藏音量/随机/循环，改为压缩按钮、间距与音量条，300px 宽也完整显示；动效下拉限宽省略。
- 15 个非自适应主题各配一个专属 Canvas 动效，仅在所属主题的「专属动效」分组出现；切换主题保留当前动效，非法时回退「流光」；主进程与 `get-settings`/`set-settings` 双向归一化。
- 新增 `src/test/fx.spec.ts`（注册表、归属、过滤、回退），README 同步；打包实测 309×322 全部控制可见。

## 2026-12-13 八大行星主题（`e53128a`）

- 水星·银辉、金星·晨光、地球·蔚蓝、火星·赤尘、木星·风暴、土星·光环、天王星·冰蓝、海王星·深蓝；默认主题改为 `earth`。
- 8 张 shot 截图逐一目检配色与可读性；新增主题测试。

## 2026-12-13 缩放句柄与进度条（`5853b6d` / `092074b`）

- 缩放句柄移入卡片右下角，固定左上角只改宽高；编辑态改用自定义 `beginDrag`，避免原生 `-webkit-app-region` 吞掉控件事件；`moveSize` 防止分数 DPI 下窗口累积膨胀。
- 底部进度条可点击/拖动 seek，本地 SMTC 跳转，时钟硬锚定并忽略约 800ms 旧样本。

## 关键不变量（改动前务必确认）

- 布局：`layoutFor` 的 `mini`（≤220×120）与 `tall`（h≥340 且 h≥0.8w）含义；非 mini 最小宽度 300px，mini 最小 72×72。
- 队列：高度只由 `--queue-h` 与 `--queue-o` 驱动，`queueEl.inert` 控制可交互性，不要再恢复 `hidden`/`display:none` 切换。
- 主题/动效：专属动效必须带 `ownerTheme`，写入前调用 `normalizeFxFor`；切换主题不自动换动效。
- 播放时钟：seek 后 `seekTo` 硬锚定；`clip-path` 卡拉 OK 依赖词级时间轴。
- 测试夹具不得包含真实歌词，只保留合成占位与真实时间轴形态。
