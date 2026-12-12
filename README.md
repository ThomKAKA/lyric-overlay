# Lyric Overlay

一个面向 Windows 的 Spotify 桌面歌词悬浮层：置顶、透明、逐字卡拉 OK、自适应封面配色，并带一个会冲刺的 BB-8 播放按钮。

![深色主题](docs/screenshot-dark.png)

![浅色主题](docs/screenshot-light.png)

> 非官方项目，与 Spotify 无关联。歌词在运行时从 [LRCLIB](https://lrclib.net/) 获取，仓库内不包含任何真实歌曲歌词。

## 特性

- **逐字 / 逐行 / 估算歌词**：优先使用 LRCLIB 的词级同步；没有词级时按行推进；只有纯文本时按曲长等分。
- **自适应主题**：读取专辑封面主色与明暗，自动生成与歌曲情绪贴合的卡片配色；浅色封面使用深色文字，避免发灰、发糊。
- **8 套主题、11 种动效**：睡莲、日出、罂粟花田、日本桥、撑阳伞的女人、苹果明/暗与自适应主题；流光、涟漪、星尘、极光、呼吸、雨丝、光斑、条纹、花瓣、扫光、薄雾均由 Canvas 绘制。
- **卡拉 OK 推进**：`clip-path` 驱动已唱渐变，颜色由“文字基色 → 主题强调色”平滑过渡。
- **BB-8 播放控制**：歌词左侧的矢量 BB-8，悬停时身体前倾、球体滚动、头部摆动并扬起灰尘；点击即播放/暂停。未悬停时完全可穿透点击。
- **编辑模式**：拖动移动、右下角缩放、实时调整主题/动效/颜色/圆角/透明度/字号，所见即所得。
- **托盘与全局快捷键**：无需切回播放器即可显示、隐藏、编辑或退出。
- **原生轻量**：不登录、不申请 OAuth、不抓网页，只通过系统媒体会话读取播放状态。

## 截图里的文字

截图使用项目自带的 `--demo` 演示曲目与原创占位歌词，仅用于展示界面，不对应任何真实歌曲。

## 环境要求

- Windows 10 / 11（x64）
- [Spotify 桌面客户端](https://www.spotify.com/download/windows/) 正在运行并播放
- Node.js 20+（仅开发与打包需要）

## 快速开始

```bash
git clone https://github.com/ThomKAKA/lyric-overlay.git
cd lyric-overlay
npm install
npm run build:renderer   # 生成 dist/renderer.js（仓库不提交构建产物）
npm start
```

启动后窗口默认处于**锁定态**：置顶显示、鼠标点击穿透。按 `Ctrl+Alt+L` 进入编辑态调整位置与样式。

### 演示模式

没有 Spotify 或想先看界面时：

```bash
npm run build:renderer
npx electron src/main/main.mjs --demo
```

### 打包便携版

```bash
npm run build:renderer
npm run build:portable
```

产物在 `release/LyricOverlay/`，双击 `LyricOverlay.exe` 即可运行。打包脚本直接复用本地 Electron 运行时，不依赖 electron-builder，也不会临时下载二进制。

开机自启（仅对打包后的 exe 生效）：

```bash
LyricOverlay.exe --install-autostart
LyricOverlay.exe --remove-autostart
```

## 使用说明

| 快捷键 | 作用 |
| --- | --- |
| `Ctrl+Alt+L` | 进入 / 退出编辑模式 |
| `Ctrl+Alt+Space` | 播放 / 暂停 |
| `Ctrl+Alt+Q` | 退出 |

编辑模式工具栏从左到右依次为：主题、动效、文字强调色、框色、圆角、歌词透明度、框透明度、字号；右侧是“框边”（显示/隐藏虚线边界）、“完成”和“隐藏”。所有设置立即写入本地配置，下次启动自动恢复。

托盘菜单提供同样的显示、隐藏、编辑、播放/暂停与退出操作。

## 工作原理

```text
Spotify Desktop
      │  Windows SMTC（系统媒体会话）
      ▼
playback-helper.cjs  ── JSON tick（200ms）──►  Electron 主进程
（libspotifyctl）                                  │
                                                   ├─ LRCLIB 歌词解析 / 匹配
                                                   ├─ iTunes Search 封面
                                                   ▼
                                            preload / IPC
                                                   ▼
                              渲染层：时钟同步 + 卡拉 OK + 主题 + Canvas 动效
```

- **播放状态**：通过 `libspotifyctl` 读取 Windows 系统媒体传输控件（SMTC），在独立子进程中运行，主进程以 `200ms` 节拍接收状态、进度与曲目信息。全程零 OAuth、零账号、零 Web API。
- **歌词获取**：先请求 LRCLIB `/api/get`，未命中时搜索并按标题相似度、时长、艺人、词级同步等特征排序选优；支持繁体/括号/现场版等脏数据归一化。
- **封面配色**：iTunes Search API 按曲名与艺人打分获取封面，渲染层缩小到 `32×32` 后按饱和度加权统计色相向量与平均亮度，生成主题；失败时用曲目哈希生成稳定的兜底配色。
- **时钟**：渲染层维护带漂移校正的播放时钟，在状态跳变、暂停恢复与切歌时平滑收敛，避免歌词忽快忽慢。

## 制作细节

- **两列布局保护 BB-8**：图标列固定 `40px`，歌词列 `flex: 1; min-width: 0`，长句只在歌词列内省略，不会压住图标。
- **渐变文字的平滑换色**：用 `@property --accent / --text-base` 注册颜色变量，主题切换时渐变文字也能插值过渡，而不是生硬跳变。
- **毛玻璃光影分层**：卡片背景、边框与内侧阴影在 `#card::before`；顶部轮廓光、斜向玻璃反光、左上受光与右下暗角在 `#card::after`。刻意不使用外投影，避免透明窗口在桌面上留下灰晕。
- **进度条**：`transform: scaleX()` 驱动填充，避免布局重排；头部光点独立位移并随播放状态淡入淡出。
- **换句过渡**：轻微上浮 + 模糊消散，约 `340ms`；动效切换用画布淡出淡入，避免闪跳。
- **BB-8 绘制**：纯 SVG 矢量，头部最后绘制以保证不被球体遮挡；悬停冲刺的滚动、摆动与灰尘都是短时 CSS 动画，移开即停。
- **性能取舍**：
  - 主循环只在“正在播放且窗口可见”时运行；暂停或隐藏时完全停表，状态变化时单帧重绘。
  - 渐变类动效限制在 `30fps`，粒子类保持 `60fps`；画布内部固定 `1x` 分辨率，柔和动效几乎无视觉损失。
  - 透明窗口中的持续 SVG 动画会显著抬高 GPU 占用，因此 BB-8 默认静态，只在悬停或点击时播放短动画。
  - 锁定态通过 `setIgnoreMouseEvents(true, { forward: true })` 实现点击穿透，仅在鼠标进入 BB-8 热区时临时恢复交互。

## 目录结构

```text
src/
  main/        Electron 主进程、播放源、LRCLIB 客户端、播放辅助进程
  preload/     受限 IPC 桥
  renderer/    界面、时钟、卡拉 OK、主题与 Canvas 动效
  shared/      主题、动效、歌词模型与进程协议
  test/        Node 原生测试
fixtures/      完全合成的测试夹具（不含真实歌词）
scripts/       便携版打包与托盘图标生成
docs/          README 截图
```

## 测试

```bash
npm test
```

当前共 93 项测试，覆盖歌词文件解析、LRCLIB 匹配排序、播放时钟平滑、辅助进程协议与文本归一化。测试夹具使用原创占位歌词，仅保留真实的时间轴结构和脏数据形态。

## 隐私

- 不需要 Spotify 账号授权，不读取、不存储任何凭据。
- 仅访问 LRCLIB（歌词）与 iTunes Search（封面）两个公开接口。
- 播放状态、歌词与窗口设置只保存在本机 `%APPDATA%\lyric-overlay\`，不会上传。

## 已知限制

- 目前仅支持 Windows x64；播放状态依赖 Windows SMTC。
- 歌词质量取决于 LRCLIB 的收录与同步精度；纯文本歌词只能按曲长估算。
- 封面匹配基于公开搜索接口，冷门曲目可能回退到哈希配色。
- `--shot` 截图模式与 `--demo` 演示模式属于开发辅助能力，界面与行为可能随版本调整。

## 持续更新

这个项目会持续更新。后续会围绕主题与动效扩展、歌词匹配准确率、多显示器与布局体验、打包与安装流程继续打磨；也欢迎通过 Issue 反馈歌曲匹配失败、歌词不同步或视觉细节问题。

## 免责声明

- 本项目为非官方爱好者作品，与 Spotify、Lucasfilm / Disney 均无关联。
- 歌词版权归原作者与权利方所有；本项目只在运行时从 LRCLIB 获取并展示，不附带、不分发歌词内容。
- BB-8 形象版权归 Lucasfilm / Disney 所有；仓库内为原创 SVG 致敬绘制，仅用于非商业的个人项目展示。

## License

[MIT](LICENSE) © 2026 ThomKAKA
