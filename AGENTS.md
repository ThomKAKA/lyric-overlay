# AGENTS.md · Lyric Overlay

> 给后续 AI/维护者的操作手册。**任何会话开始，先读 `docs/WORKLOG.md`，再读本文件。**

## 0. 开机顺序（不可跳过）

1. 读 `docs/WORKLOG.md`：当前状态、最近改动、未完成与下一步。
2. 读本文件：硬约束、不变量与验收标准。
3. 跑 `npm test`：确认 144/144 通过后再动手。
4. 再修改代码。

## 1. 项目是什么

Windows 桌面歌词悬浮层：Electron 透明置顶窗口，读取系统 SMTC 播放状态，运行时从 LRCLIB 取歌词、iTunes Search 取封面，提供逐字/逐行卡拉 OK、自适应与行星主题、Canvas 动效、迷你播放器、可拖动进度条与纵向播放队列（队列/循环/随机需可选 Spotify 授权）。

- 仅 Windows x64；基础控制不依赖 Spotify 账号。
- 非官方项目，与 Spotify / Lucasfilm 无关联；仓库与测试夹具不含真实歌词。

## 2. 日志与提交纪律

- **每完成一次修改（代码、样式、文档、打包、验证）先更新 `docs/WORKLOG.md`，再进入下一步**；上下文将满时立即更新。
- 日志顶部写「当前状态 / 未完成 / 下一步」，新记录插在状态段之后，按时间倒序。
- 用户长期授权：每轮收口后自动提交并推送到 `https://github.com/ThomKAKA/lyric-overlay.git` 的 `main`，无需逐轮确认。
- 收口流程：`npm run build` → `npm test` → `git status`（只 stage 本轮源码/文档/截图）→ 中文提交 → `git push origin main` → `git ls-remote origin refs/heads/main` 核对与本地 HEAD 一致。
- 不强推、不改写已发布历史、不提交凭据（Spotify 令牌在 `%APPDATA%\lyric-overlay\`，不走仓库）。
- 推送连接重置时限次重试，仍失败用 `HTTPS_PROXY/HTTP_PROXY=http://127.0.0.1:7890`。

## 3. 常用命令

```bash
cd "D:/Qoder work space/lyric-overlay"

npm run build            # 构建 dist/renderer.js（与 build:renderer 等价）
npm test                 # Node 原生测试，当前 144 项
npm start                # 启动（需先 build）
npm run build:portable   # 打包便携版到 release/LyricOverlay/
npx electron src/main/main.mjs --demo   # 演示曲目，无需 Spotify

# 指定尺寸截图（独立 profile，避免污染真实配置）
npx electron src/main/main.mjs --demo --shot --user-data-dir=".tmp/profile"
# 截图落在 <user-data-dir>/shot.png
```

## 4. 文件地图

| 路径 | 职责 |
|---|---|
| `src/main/main.mjs` | Electron 主进程：窗口/托盘/快捷键/配置/IPC/缩放通道 |
| `src/main/playback-helper.cjs` | SMTC 子进程，200ms 状态节拍、seek/音量/切歌 |
| `src/main/spotify.mjs` | 可选 Spotify Web API（PKCE、队列、循环/随机） |
| `src/preload/preload.mjs` | 受限 IPC 桥（挂在 `window.overlay`） |
| `src/renderer/main.ts` | 界面逻辑：时钟、卡拉 OK、队列、缩放、设置持久化 |
| `src/renderer/fx.ts` | Canvas 动效引擎与 26 种动效绘制 |
| `src/renderer/overlay.css` | 卡片/控制条/队列/编辑态样式与响应式规则 |
| `src/shared/layout.ts` | `layoutFor`：mini / tall / compact / wide 判定 |
| `src/shared/autostart.ts` | 跟随 Spotify 启动：计划任务 XML、检查脚本与自动退出判定 |
| `src/shared/timing.ts` | 词级卡拉 OK 的时间→像素折线（`karaokeBounds`） |
| `src/shared/themes.ts` | 主题注册表、自适应配色、8 大行星主题 |
| `src/shared/fx.ts` | 动效注册表、专属归属与回退归一化 |
| `src/shared/lyricRetry.ts` | 歌词失败后的重试判定（哪些原因可重试、退避多久） |
| `src/test/*.spec.ts` | 144 项测试 |
| `docs/WORKLOG.md` | 会话日志（先读） |

## 5. 硬约束与关键不变量

- **窗口交互**：锁定态点击穿透用 `setIgnoreMouseEvents(true,{forward:true})`，仅在 BB8/控制条/顶部拖动区/缩放句柄/队列上临时恢复；编辑态用自定义 `beginDrag`，不要恢复 `#stage` 的原生 `-webkit-app-region: drag`（会吞掉嵌套控件事件）。
- **缩放**：右下角句柄固定左上角只改宽高，主进程用拖拽开始时记录的 `moveSize`，防止分数 DPI 下反复 `setBounds` 导致窗口累积膨胀。
- **布局**：非 mini 窗口最小宽度 300px；mini 为 ≤220×120（最小 72×72，只剩 BB8）；`tall` 为 h≥340 且 h≥0.8w。`compact` = 非 mini 且 (w<620 或 h<150)，不再排除 tall。
- **卡片贴顶**：`#stage` 非 mini 时 `align-items:flex-start`，卡片上沿即窗口上沿——窗口拖到 `y=0` 歌词就能贴住屏幕顶部，多余窗口高度全部留在卡片下方（纵向队列的展开方向）；mini 仍 `align-items:center` 让 BB8 居中。代价：非队列态（`tallMix=0`）把窗口拉高只增加下方空白，卡片要到 `h≥340 且 h≥0.8w` 才跟着长。`#dragTop` 是压在卡片上沿的 12px 凹口（三个点用 `--text-base` 取色，落在 `--card-pad-y` 留白内，不遮歌词首行），不要改回带底的居中大胶囊。
- **队列平滑**：队列常驻 flex，高度与透明度只由 `--queue-h`/`--queue-o` 驱动，`applyLayout` 以 `tallMix = clamp(min(h-340, h-0.8w)/60, 0, 1)` 逐帧计算；`fitFont` 同步把可用高度从常态过渡到 `h*0.4` 上限。不要恢复 `display:none` 或 `hidden` 断点切换。
- **主题/动效**：专属动效必须声明 `ownerTheme` 且只在所属主题下可选；切换主题保持当前动效，非法时回退 `flow`；主进程与 `get-settings`/`set-settings` 都要调用 `normalizeFxFor`。
- **播放时钟**：seek 后 `seekTo` 硬锚定并短暂忽略旧样本；卡拉 OK 依赖 LRCLIB 词级时间轴，缺词级时按行、纯文本按曲长估算。
- **词级折点**：`karaokeBounds` 必须把每个词的折点放在 `word.t1` 与词右边界，禁止放回 `word.t0`（会整行提前一个词填满）；词偏按歌曲 key 存入 `lyricOffsets`，0.5 秒步进、±10 秒封顶，正值让歌词提前。
- **歌词韧性**：`resolveLyrics` 对 `/api/get` 用 `timeoutMs`（8s）、对 `/api/search` 用 `searchTimeoutMs`（15s），两者不可合并成一个超时——实测同一搜索请求能在 0.8s 与 14s 之间跳。失败只在 `network` / `rate_limited` 时按 `nextLyricRetry` 退避重试（3s/10s/30s，用完即放弃），`not_found` / `unsynced` / `parse` 一律不重试；切歌必须 `clearTimeout` 掉上一首尚未触发的重试。`lyric:missing` 载荷带 `willRetry`，渲染层据此区分「歌词重试中」与「暂无歌词」，不要把 reason 再压成同一个提示。
- **跟随 Spotify 启动**：只走计划任务 `LyricOverlayFollowSpotify`，不再写 HKCU Run；`cfg.followSpotify` 是唯一开关来源（安装/卸载都会写它），自动退出仅在它为 true 时生效。计划任务的最小重复周期是 1 分钟，30 秒节奏由两个相位差 30 秒的 TimeTrigger 拼成，任务 XML 必须声明 UTF-16 并带 BOM（否则 schtasks 报「无法切换编码」）。开发模式（`!app.isPackaged`）、`--demo`/`--shot`、编辑态、Spotify 授权途中一律不得注册任务或自动退出。
- **测试与隐私**：测试夹具只用原创占位歌词；不提交真实歌词、Spotify 令牌、用户配置；`dist/`、`release/`、`node_modules/`、`.tmp/` 不入库。
- **性能**：主循环只在“播放中且窗口可见”时运行；渐变/慢动效 30fps，粒子 60fps；避免透明窗口内的常驻 SVG 动画。

## 6. 变更完成标准（DoD）

- [ ] `npm run build` 成功
- [ ] `npm test`：144/144 通过（新增行为补测试）
- [ ] UI/交互变更：用 `--demo --shot` 或实际窗口截图目检，至少覆盖紧凑态与纵向队列态
- [ ] `docs/WORKLOG.md` 已更新
- [ ] README 中涉及的功能描述/数量/测试数已同步
- [ ] 只 stage 本轮自有文件，中文提交，推送 `main` 并用 `git ls-remote` 核对

## 7. 不要做

- 不要用 `git add -A` 把 `dist/`、`release/`、日志、临时截图或凭据带进提交。
- 不要强推、不改写已发布历史、不改 git config。
- 不要在 HTML/TS 里恢复队列的 `hidden` 断点或 `#root.tall` 几何跳变样式。
- 不要绕过 `layoutFor` 在别处另写一套尺寸阈值。
- 不要给专属动效加“跨主题也可选”的例外，除非用户明确要求。
- 不要把 SMTC helper 的读取改成阻塞主进程的同步调用。

## 8. 已知限制

- 仅 Windows x64；依赖系统媒体会话（SMTC）。
- 循环/随机、队列与下一首歌名需连接 Spotify，播放控制需 Premium；队列不支持拖动排序。
- 上一首歌名来自本次运行期间观察到的历史，刚启动时可能为空。
- 歌词质量取决于 LRCLIB；封面匹配失败时回退曲目哈希配色。
- `--shot` / `--demo` 为开发辅助能力，尺寸与行为可能随版本调整。
- 跟随 Spotify 启动的首次拉起最多等 30 秒（计划任务的最小周期是 1 分钟，靠双触发器错相位拼出）。

## 9. 继续工作的默认动作

- 用户说“继续”时，从 `docs/WORKLOG.md` 的「未完成 / 下一步」取最高优先级一项，先说明要做什么，再执行。
- 每个阶段结束更新 WORKLOG；不可逆操作（删除、覆盖、强推）先确认。
