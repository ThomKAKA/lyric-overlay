# 工作日志 · Lyric Overlay

> 用途：跨会话交接与上下文压缩前的状态快照。**任何会话开始，先读本文件，再读根目录 `AGENTS.md`**；每完成一次修改（含打包、验证、提交）立刻在顶部追加一段，再进入下一步。
> 最后更新：2026-12-19（歌词取不到：超时分层 + 退避重试 + 界面区分状态）

## 当前状态

- 技术栈：Electron 45 + esbuild + Node 原生测试（144 项），Windows x64 / SMTC 播放源。
- 已交付：逐字卡拉 OK、8 大行星主题 + 经典/自适应主题、11 种通用动效 + 15 种主题专属动效、BB-8 控制、迷你播放器（上一首/静音/音量/分段播放模式/下一首）、进度条拖动跳转、队列点击切歌、右下角缩放、编辑模式、托盘与全局快捷键、按歌曲记忆的词偏、跟随 Spotify 启停（计划任务拉起 + Spotify 退出后自动退出）、歌词卡片贴住窗口上沿（可齐平贴屏幕顶）、歌词网络失败退避重试与状态区分提示。
- 最近提交：本地 HEAD `ebf26f9`；`origin/main` 停在 `961576d`——`05d55f0`、`ebf26f9` 与本轮歌词韧性改动**一起待推送**（github.com 直连 `Recv failure: Connection was reset`，需走 `127.0.0.1:7890` 代理）。
- 工作区：本轮改动未提交（`src/main/main.mjs`、`src/main/lrclib/client.ts`、`src/shared/lyricRetry.ts`(新)、`src/renderer/main.ts`、两个 spec、README/AGENTS/WORKLOG）。
- 已启用状态：本机打包版 `release\LyricOverlay\LyricOverlay.exe` 已用本轮源码重新打包并重启，日志里能看到重试节拍（`missing network attempt=1 retry in 3000ms` → `ok level=word`）；计划任务 `LyricOverlayFollowSpotify` **仍是禁用**（用户要求「全部退出」），`cfg.followSpotify` 仍为 true，悬浮层需手动启动。

## 未完成 / 下一步

1. **推送积压**：`05d55f0`、`ebf26f9` 与本轮歌词韧性提交都还在本地。github 直连被重置，先 `git ls-remote origin refs/heads/main` 核对，再用 `HTTPS_PROXY/HTTP_PROXY=http://127.0.0.1:7890` 推送。
2. **新提示文案未目检**：「歌词重试中 / 歌词获取失败 / 暂无同步歌词 / 暂无歌词」只由日志 `[r] lyric missing gen=1 reason=network retrying` 证明渲染层收到了 `willRetry`，没有截到图（验证时段里播的歌都有词）。要补图需换一首 LRCLIB 无收录的歌，或直接 `--demo` 断网跑一次。
3. **生成器仍会写回 cmd（暂搁）**：本机任务已禁用，所以短期不会复现弹窗；但 `src/shared/autostart.ts` 的 `launcherScript()`/`taskXml()` 依旧生成 `follow-spotify.cmd` 作为 `<Command>`，一旦重新启用后用户再开关 `followSpotify`、重装或重新注册，cmd.exe 的控制台窗口就会重新每 30 秒闪一次。届时三选一：注册时用探测到的 `pythonw.exe` + 生成 `.pyw`；任务动作改为 `LyricOverlay.exe --follow-spotify` 并在主进程极早期判定后退出（无外部依赖，但每次空转要起一次 Electron）；或维持 cmd 并接受弹窗。
4. **可选跟进（等用户决定）**：非队列态把窗口拉高时，多余高度会变成卡片下方的隐形空白，缩放句柄在跨过 `h≥340 且 h≥0.8w` 之前不跟着变长（实测 1103×603 时卡片只到 93px）。若要消除，可在缩放松手时对 `tallMix=0` 的窗口把高度收到卡片自然高度。
5. **自动退出分支未实测**：`shouldQuitWithSpotify` 有单元测试，但缺少真机证据——需要用户正常关闭 Spotify（`taskkill /IM Spotify.exe` 只能杀掉子进程，主程序仍在播放），观察悬浮层是否在 15 秒内退出；Spotify 重新打开后应在 ≤30 秒内被计划任务拉起。（当前任务是禁用状态，这条要等重新启用后再验。）
6. 用户实机确认分段键左右两半的点击与高亮；如需更明显的分组感可调分隔线/底色。
7. 用户实机确认逐字推进与词偏手感；若某首歌仍整体偏，直接用词偏校准，数值会按歌曲记住。
8. 可选项：主题切换回退「流光」的 UI 复核；15 个专属动效逐一目检。

## 2026-12-19 歌词取不到：超时分层 + 退避重试 + 界面区分状态

- 反馈：「无法显示歌词了，请修复。」
- 结论先说：**悬浮层没有坏**。两个独立事实叠在一起，看起来像坏了。
  1. 当时在播的歌（许飞 — 那年夏天）在 LRCLIB **确实 0 候选**——直连和走 `127.0.0.1:7890` 代理各查过一次，`/api/get` 与 `/api/search` 都空。卡片显示 `♪ 歌名` 兜底是正确行为。
  2. 但更早（`16:44Z`）有一次真实失败被永久卡住：`overlay.log` 记 `2026-12-18T16:44:38.092Z [lyric] gen=3 missing network`，时间戳在切歌后 **16.7 秒**——正好是 8s 超时 ×2。歌词原先只在切歌那一刻解析一次，没有重试，于是这一次网络抖动让整首歌期间都是空白。
  3. `onMissing` 把 `reason` 直接丢掉，所有失败都显示同一句「暂无歌词」——所以「刚才问不到」和「这首歌本来就没词」在界面上长得一模一样，用户只能读成「坏了」。
- 环境实测（决定了超时怎么切）：LRCLIB `/api/search` 对同一查询的耗时能在 **0.79s ↔ 14.28s** 之间跳，与走不走代理无关；`/api/get` 是精确签名查询，一直是几十毫秒量级。github.com 直连 `Recv failure: Connection was reset`，本机 `127.0.0.1:7890` 可用。
- 用户选定范围（三项都做，明确不要「手动重取入口」；都只动 lyric 解析链路，不碰布局/主题）：
  1. **超时分层** — [src/main/lrclib/client.ts](../src/main/lrclib/client.ts)：`LrclibOptions` 增加 `searchTimeoutMs`，默认 `timeoutMs: 8000` / `searchTimeoutMs: 15000`；`once()`/`get()` 接收各自的超时参数，`/api/get` 与 `/api/search` 分别用它。以前共用一个 8s 死线，等于白丢一次合法命中。
  2. **退避重试** — 新增 [src/shared/lyricRetry.ts](../src/shared/lyricRetry.ts)：`nextLyricRetry(reason, failedAttempts)` 只在 `network` / `rate_limited` 上重试，`3s / 10s / 30s` 三次用完即放弃；`not_found` / `unsynced` / `parse` 一律不重试（重试也不会变出来）。刻意不 import 任何 `src/main` 的东西，避免主进程 ↔ shared 成环。主进程侧把原来内联的 promise 链抽成 `startLyricResolve(myGen, q, attempt)`（[src/main/main.mjs](../src/main/main.mjs)），切歌分支里 `clearTimeout(lyricTimer)` 作废上一首尚未触发的重试，`myGen !== gen` 的迟到响应直接丢弃。
  3. **界面区分状态** — `lyric:missing` 载荷加 `willRetry`；渲染层新增纯函数 `missingHint(reason, willRetry)` 映射「歌词重试中 / 歌词获取失败 / 暂无同步歌词 / 歌词解析失败 / 暂无歌词」，`showTitle` 加 `hint` 参数把它拼在 `♪ 歌名` 后面（Bootstrap 回放 `lastOutcome` 时也带上 `willRetry`）。preload 是整包转发载荷的，不需要改。
- 测试（先红后绿，`diagnosing-bugs` Phase 5）：
  - 新增 `src/test/lyric-retry.spec.ts`（6 项）：退避序列、限流可重试、用完放弃、`not_found`/`unsynced`/`parse` 从不重试、非法 `failedAttempts`、`isTransientLyricReason` 分类。
  - `src/test/lrclib-client.spec.ts` 加 3 项「超时分层」：`slowStub()` 用**真实计时器并真正响应 `AbortSignal`**（否则超时形同虚设，测了等于没测）。三个断言分别是——慢搜索 900ms 在 `searchTimeoutMs: 5000` 下仍命中；把 `searchTimeoutMs` 压到 400 才判 `network`（证明限的是搜索自己的线，不是没设限）；`/api/get` 在 `timeoutMs: 300` 下 900ms 仍超时（证明它没被搜索的放宽拖累）。
  - 红/绿证据：`git stash push -- src/main/lrclib/client.ts` 后跑该 spec → 超时分层用例失败；恢复后全绿。`npm test` **144/144**（原 135 + 9）。
- 端到端真机验证（不看代码看日志）：`npm run build` 后把本轮改动的文件同步进 `release/LyricOverlay/resources/app/`（`src/main/main.mjs`、`src/main/lrclib/client.ts`、`src/shared/lyricRetry.ts`、`dist/renderer.js`），重启打包版，`%APPDATA%\lyric-overlay\overlay.log` 出现
  `17:07:23.103Z [lyric] gen=1 missing network attempt=1 retry in 3000ms` → `17:07:23.108Z [r] lyric missing gen=1 reason=network retrying` → `17:07:34.544Z [lyric] gen=1 ok level=word lines=24`。
  一次真实的 network 失败在 11 秒后自己恢复成词级同步；`.tmp/fixed.png` 截图确认卡拉 OK 文本正常渲染（"You know I believe in how"）。
- 文档：README 特性加「歌词取不到时会自己再来一次」、架构节写清两个超时与失败原因分层、测试数 135→144、已知限制补「只重试 3 次」；AGENTS.md 测试数同步到 144、文件地图补 `lyricRetry.ts`、§5 新增「歌词韧性」不变量。
- 顺带清掉一条积压：原「未完成」里的「贴顶改动尚未在打包版生效」——同步打包版时 `dist/renderer.js` 已是当前源码产物，贴顶与歌词韧性一起在打包版生效。
- 踩坑记录：
  - git bash 把 `tasklist /FI` 的 `/FLAG` 当路径改写 → 一律 `MSYS_NO_PATHCONV=1`；`tasklist`/`netstat` 输出是 GBK，要 `| iconv -f GBK -t UTF-8`。
  - 独立 Electron harness 的 stdout 在 detached 启动时拿不到（ heartbeat 卡在 `imported-electron`，60s 不进 `whenReady`），`new URL(...).pathname` 还会给出 percent-encoded 的 `D:/Qoder%20work%20space/...` 路径。放弃 harness，直接用打包版本身 + 它的 `overlay.log` 当反馈回路——更干净也更可信。
  - 把整份 LRCLIB JSON 当 argv 传给脚本会 `Argument list too long`，改成 stdin 管道。
  - 编辑 AGENTS.md 时用条目前缀做 `old_string` 把「跟随 Spotify 启动」的开头吞掉了，已修复并核对 diff。

## 2026-12-18 计划任务改为无控制台启动（消除终端弹窗）

- 反馈：「一直有终端窗口弹出，影响使用」+「检查是否有后台进程未关闭」。
- 定位（`schtasks /query /xml` + `Get-CimInstance Win32_Process`，中文输出需 `iconv -f GBK -t UTF-8`、git bash 里加 `MSYS_NO_PATHCONV=1`）：
  - 主因是本机计划任务 `LyricOverlayFollowSpotify`：两个相位差 30 秒的 `PT1M` TimeTrigger → 每 30 秒起一次 `follow-spotify.cmd`。cmd.exe 是控制台子系统程序，Task Scheduler 每次触发都要为它新建控制台窗口；XML 里的 `<Hidden>true</Hidden>` 只表示「在任务计划程序界面里隐藏该任务」，不隐藏窗口。实测 Last Run `17:36:31` / Next `17:37:00` / Result `0`，与弹窗节奏一致。
  - 当时 Spotify 并未运行（只有 SpotifyLauncher），脚本走 `exit /b 0` 立刻退出，但窗口照样闪——纯空转。
  - Qoder 侧已排除：`qoder_cron` 列表为空，本会话没有常驻后台任务；当前 conhost/cmd/bash 绝大多数属于排查命令自身与其他应用（AMD `AMDRSServ`、Codex/Chrome native host、`npx @playwright/mcp`）。
  - 另两个非本项目的弹窗源（未改动，等用户决定）：`KaoyanRadar-MySQL-SyncIfChanged` 每 30 分钟用 `python.exe` 执行一次（Last Run `17:30:01`，**Result 2 失败**）、`KaoyanRadar-MySQL-DailyMaintenance` 每天 03:30 用 `powershell.exe`。
- 方案（用户选定「改造成不弹窗的启动方式」）：新增 [scripts/follow-spotify.pyw](../scripts/follow-spotify.pyw)，用 `CreateToolhelp32Snapshot` 判定 `spotify.exe` / `lyricoverlay.exe` 是否在跑，需要时以 `subprocess.Popen` 拉起 `release\LyricOverlay\LyricOverlay.exe`；任务动作改为 GUI 子系统的 `pythonw.exe`，不分配控制台。保留原 `.cmd` 便于手工执行。
- 尝试与取舍：`conhost --headless` 在 26300 上会反过来附加控制台，不可用；`wscript`/VBS 在 24H2 起被逐步停用，不采用；`schtasks /change /tr` 会索要账户密码（本任务以 InteractiveToken 注册），改用 `Set-ScheduledTask -Action (New-ScheduledTaskAction -Execute … -Argument …)` 免密成功。
- 验证（真机端到端，不只看代码）：
  - 进程枚举：`running_image_names()` 返回 134 个进程，`explorer.exe` 命中、`spotify.exe`/`lyricoverlay.exe` 未命中（符合当时状态）。
  - 拉起分支：把 `pythonw.exe` 复制成临时 `%TEMP%\fakespot\Spotify.exe` 并运行（GUI 子系统，自身不弹窗），再跑 `.pyw` → `LyricOverlay.exe` 确实被启动；只存在一个实例（main pid 28680，父进程是那次 pythonw；其余为 `--type=gpu-process/utility/renderer` 与它自己的子进程），第二次调用没有重复拉起。测试实例与假 Spotify 已全部结束（`overlay=0 fake=0`），临时目录已删。
  - 任务侧：改动作后 `schtasks /run` → Last Result `0`，Spotify 未运行时悬浮层没有被误拉起；`conhost` 的父进程里没有任何 `pythonw`，即任务不再分配控制台窗口。
  - 回读 XML 确认只换了 `Command`/`Arguments`，双触发器（`PT1M` @ `00:00:00` 与 `00:00:30`）、`<Hidden>`、`ExecutionTimeLimit PT5M` 均未变。
  - `npm test` 135/135。本轮无渲染层/主进程改动，未跑 `npm run build`。
- 回滚：改动前的任务定义备份在 `.tmp/LyricOverlayFollowSpotify.task.backup.xml`（`.tmp/` 不入库，重装系统或清目录即失效）。恢复命令：`schtasks /change /tn LyricOverlayFollowSpotify /tr "\"D:\Qoder work space\lyric-overlay\release\LyricOverlay\follow-spotify.cmd\""`——但该命令同样会索要密码，可用 `/change /enable` 之外改走 `Set-ScheduledTask` 或 `schtasks /delete` + `/create /xml`。
- 顺带清掉一个未关闭的后台进程：孤儿 `python.exe` PID 45976（`D:\Codex\...\worktrees\profile-native-facts\tools\task_ui.py`，10:57 启动、父进程已消失、仍监听 `127.0.0.1:3096`），经用户确认后 `Stop-Process` 结束，端口已释放。它不属于本项目。
- 遗留：见「未完成 / 下一步」第 1 项——生成器 `autostart.ts` 仍写 cmd，重新注册会让弹窗回来。

### 收口（同日晚）：用户改口「全部退出」，任务停用而非继续改造

- 决定：不再动 `autostart.ts` 生成器，直接把三个会弹窗的计划任务一并**禁用**（不删除，保留定义与已改好的动作）。
- 动作：`Disable-ScheduledTask` 逐个执行成功（`schtasks /change` 会索要账户密码，这条路不通）。复核 `schtasks /query`：`LyricOverlayFollowSpotify`（两条触发器）、`KaoyanRadar-MySQL-SyncIfChanged`、`KaoyanRadar-MySQL-DailyMaintenance` 全部 `N/A / 已禁用`；`CodexCrossDeviceSync` 本来就是禁用。无残留 `LyricOverlay` / `Spotify` / `pythonw` 进程。
- 顺带的第二个证据：`KaoyanRadar-MySQL-SyncIfChanged` 在 `18:00:01` 又是 **Result 2**（上一次 `17:30:01` 同为 2）——连续两轮一致失败，属稳定报错而非偶发；停用后不再自跑，但那个 bug 仍未查。
- 已知副作用（务必告知用户）：
  1. 歌词悬浮层不再自动拉起，打开 Spotify 后需手动启动 `release\LyricOverlay\LyricOverlay.exe`。
  2. `cfg.followSpotify` 仍是 true，所以「Spotify 关闭后 15 秒自动退出」依旧生效——手动开的悬浮层会在关掉 Spotify 后自己退出，而任务已停用、不会再接管拉起。若要彻底摆脱该行为，需在应用里关掉该开关（会连带卸载任务定义）。
  3. 考研项目的 30 分钟增量同步与每日 03:30 备份/严格健康检查同时停了；`DailyMaintenance` 最后一次成功是 `2026-12-17 12:35:39`（Result 0），即当前已无自动备份在跑。
- 恢复命令：`Enable-ScheduledTask -TaskName LyricOverlayFollowSpotify`（及对应任务名）。整体回滚到 cmd 版：`Set-ScheduledTask -TaskName LyricOverlayFollowSpotify -Action (New-ScheduledTaskAction -Execute 'D:\Qoder work space\lyric-overlay\release\LyricOverlay\follow-spotify.cmd')`，或直接用 `.tmp/LyricOverlayFollowSpotify.task.backup.xml` 重建（`schtasks /create /tn LyricOverlayFollowSpotify /xml <备份> /f`）。
- 教训（工具层）：给 `powershell -File` 的脚本在本机 PowerShell 5.1 下必须避免裸中文字面量或写成 UTF-16/带 BOM，否则中文会被按 GBK 解析成「字符串缺少终止符」；只用 ASCII 输出行更稳，中文判读交给 `iconv -f GBK -t UTF-8` 处理命令输出。

## 2026-12-14 歌词卡片改为贴顶（可齐平贴屏幕顶）

- 反馈：「歌词栏无法拉到顶部」+ 截图。
- 诊断（先量再改，不是拖动钳制的 bug）：屏幕 2560×1440、工作区 `y=0`；实测悬浮窗 `rect=(847,0)-(1458,476)`、`config.json` 里 `y:0`——**窗口已经贴住屏幕顶**。真正原因是 2026-12-13 引入的 `fitCard()` 让卡片只贴合内容高度，而 `#stage` 仍 `align-items:center`，卡片被垂直居中：CDP 实测窗口 367×303 时卡片只有 62 DIP 高，上方恒定残留约 120 DIP 的透明空白，所以歌词永远下不到屏幕顶。
- 方案（用户从三个选项中选定「卡片改为贴顶」）：
  - `src/renderer/overlay.css`：`#stage` 改 `align-items:flex-start`，`#root.mini #stage` 保留 `align-items:center`（BB8 小球仍居中）。窗口上沿即可视歌词上沿，多余高度全部落到卡片下方——正好是纵向队列的展开方向。
  - 贴顶后原来的拖动胶囊（`top:3px`、16px 高、带深色底）会压在歌词首行上（实测 `#dragTop` 0–12 与 `#line` 9.8 起，重叠 2.2px）。改成压在卡片上沿的凹口：`top:0`、高 12、`align-items:flex-start`、`padding:3px 14px 0`、`border-radius:0 0 999px 999px`、背景透明（只在 `:hover`/`.dragging` 时给淡底），三个点改用 `color-mix(in srgb, var(--text-base) 78%, transparent)` 取色，落在 `--card-pad-y`（8–18px）留白内，深浅主题都看得见。
  - 编辑态 `#stage{padding-top:34px}` 不变，卡片改为紧贴工具栏下沿（实测 toolbar 0–32、card 从 34 起）。
- 验证（CDP 驱动真实窗口，`.tmp/winprobe.ps1` 量窗口/工作区、`.tmp/measure.ps1` 量截图可见像素、`.tmp/cdp-shot.mjs` 求值+截图）：
  - 363×299 紧凑态：`--shot` 截图像素可见行 `0..110`，顶部空白 **0**（改动前约 120 DIP）。
  - 428×564 队列态：`tallMix=1`，卡片 `0..564` 填满、队列 `77..556`、歌词首行 `20.8` 起，凹口 `0..12` 不遮歌词。
  - 72×95 mini：BB8 `23.7..71.7`，仍垂直居中。
  - 922×352 编辑态：toolbar `0..32`、card `34..126.9`。
  - 1100×221 默认宽窗：卡片贴顶、比例正常（截图目检）。
  - `npm run build` 通过（`dist/renderer.js 80.0kb`）；`npm test` 135/135（纯 CSS 几何改动，无新增可测纯函数）。
- 已知代价（写进 AGENTS §5）：非队列态拉高窗口只增下方空白，句柄要到 `h≥340 且 h≥0.8w` 才跟着长；实测 1103×603 时卡片仍只 93px、句柄在 72.9–90.9。
- 顺带修正：AGENTS 文件地图里 preload 路径写的是 `src/preload/preload.cjs`，实际为 `src/preload/preload.mjs`（桥挂在 `window.overlay`，不是 `window.api`）。
- 备注：验证用的 `.tmp/winprobe.ps1`、`.tmp/measure.ps1`、`.tmp/notch.png`、`.tmp/wide220.png`、`.tmp/profile/` 都在已忽略的 `.tmp/` 内；验证实例用独立 user-data-dir 启动并已退出，未污染真实配置。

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
