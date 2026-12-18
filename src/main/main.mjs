import { app, BrowserWindow, dialog, globalShortcut, ipcMain, nativeImage, Tray, Menu, screen } from 'electron';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SpotifyctlSource } from './playback-source.ts';
import { resolveLyrics } from './lrclib/client.ts';
import { normalizeTrack, clean } from './lrclib/normalize.ts';
import { dice } from './lrclib/rank.ts';
import { DEFAULT_THEME, getTheme } from '../shared/themes.ts';
import { normalizeFxFor } from '../shared/fx.ts';
import { nextLyricRetry } from '../shared/lyricRetry.ts';
import {
  FOLLOW_TASK_NAME,
  LAUNCHER_FILE,
  RUN_KEY,
  RUN_VALUE,
  TASK_XML_FILE,
  planFollowInstall,
  planFollowUninstall,
  shouldQuitWithSpotify,
} from '../shared/autostart.ts';
import { SpotifyWeb } from './spotify-api.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = app.getPath('userData');
try { fs.mkdirSync(DATA, { recursive: true }); } catch {}
const LOG = path.join(DATA, 'overlay.log');
const SHOT = path.join(DATA, 'shot.png');
const SHOT_MODE = process.argv.includes('--shot');
const DEMO = process.argv.includes('--demo');
const UA = 'LyricOverlay/0.1.0 (https://github.com/ThomKAKA/lyric-overlay)';

// ---------- 配置持久化 ----------
const CONFIG = path.join(DATA, 'config.json');
const DEFAULTS = { color: '', boxColor: '', radius: 22, textOpacity: 1, bgOpacity: 1, fontSize: 44, theme: DEFAULT_THEME, effect: 'flow', showFrame: true, mode: 'locked', x: null, y: null, w: 1100, h: 220, spotifyClientId: '', spotifyAuth: '', lyricOffsets: {}, followSpotify: false };
let cfg = { ...DEFAULTS };
try {
  const raw = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  if (raw && typeof raw === 'object') {
    cfg = { ...DEFAULTS, ...raw };
    // 旧配置没有 theme：颜色从固定配色改为跟随主题，避免所有主题都被白色覆盖。
    if (!('theme' in raw)) cfg.color = '';
    // 旧的单一 opacity：迁移成歌词/背景两个透明度。
    if (Number.isFinite(raw.opacity)) {
      if (!('textOpacity' in raw)) cfg.textOpacity = raw.opacity;
      if (!('bgOpacity' in raw)) cfg.bgOpacity = raw.opacity;
    }
    delete cfg.opacity;
    // 旧的 flow 开关：迁移成动效选择。
    if (!('effect' in raw)) cfg.effect = raw.flow === false ? 'none' : 'flow';
    delete cfg.flow;
  }
} catch {}
// 动效与主题联动：专属动效只在所属主题下有效（旧配置全是通用动效，不受影响）。
cfg.theme = getTheme(cfg.theme).id;
cfg.effect = normalizeFxFor(cfg.effect, cfg.theme);
if (!cfg.lyricOffsets || typeof cfg.lyricOffsets !== 'object' || Array.isArray(cfg.lyricOffsets)) cfg.lyricOffsets = {};
cfg.followSpotify = cfg.followSpotify === true;

const clampNum = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
function saveConfig(patch = {}) {
  cfg = { ...cfg, ...patch };
  try { fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2)); } catch (e) { log(`[config] save failed ${e?.message ?? e}`); }
}
// 把 bounds 夹进当前显示器工作区，尺寸下限 72×72：最小态只保留 BB-8。
// 除 BB-8 单体态外，窗口至少保留 300px 宽度，避免歌词与队列被压成竖排。
const MIN_W = 72;
const MIN_H = 72;
const CONTENT_MIN_W = 300;
const minWidthFor = (h) => (h > 120 ? CONTENT_MIN_W : MIN_W);
function clampBounds(b) {
  const wantH = clampNum(Math.round(b.h ?? DEFAULTS.h), MIN_H, 12000);
  const wantW = clampNum(Math.round(b.w ?? DEFAULTS.w), minWidthFor(wantH), 12000);
  const probe = { x: Number.isFinite(b.x) ? b.x : 0, y: Number.isFinite(b.y) ? b.y : 0, width: wantW, height: wantH };
  const wa = screen.getDisplayMatching(probe).workArea;
  const h = clampNum(wantH, MIN_H, wa.height);
  const w = clampNum(wantW, minWidthFor(h), wa.width);
  let x = Number.isFinite(b.x) ? Math.round(b.x) : Math.round(wa.x + (wa.width - w) / 2);
  let y = Number.isFinite(b.y) ? Math.round(b.y) : Math.round(wa.y + wa.height - h - 60);
  x = clampNum(x, wa.x, wa.x + wa.width - w);
  y = clampNum(y, wa.y, wa.y + wa.height - h);
  return { x, y, w, h };
}

fs.writeFileSync(LOG, '');
const log = (m) => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${m}\n`); } catch {} };

const OFFSET_MS = Number(process.env.LYRICOVERLAY_OFFSET_MS ?? 0);

// 跟随 Spotify 启动（仅打包后的 exe 生效）：注册一个每 30 秒跑一次性检查脚本的计划任务，
// Spotify 在跑且悬浮层没跑时才拉起悬浮层；LyricOverlay.exe --install-autostart / --remove-autostart。
const FOLLOW_PATHS = { launcher: path.join(path.dirname(process.execPath), LAUNCHER_FILE), xml: path.join(DATA, TASK_XML_FILE) };
const readRunEntry = () => {
  try { execFileSync('reg', ['query', RUN_KEY, '/v', RUN_VALUE], { windowsHide: true, encoding: 'utf8' }); return true; } catch { return false; }
};
const readTaskExists = () => {
  try { execFileSync('schtasks', ['/query', '/tn', FOLLOW_TASK_NAME], { windowsHide: true, encoding: 'utf8' }); return true; } catch { return false; }
};
function applyFollowMode(on) {
  if (!app.isPackaged) return { ok: false, error: '开发模式不注册计划任务，请在打包后的 exe 上启用' };
  const status = { taskExists: readTaskExists(), legacyRunEntry: readRunEntry() };
  const steps = on ? planFollowInstall(FOLLOW_PATHS, status) : planFollowUninstall({ launcher: FOLLOW_PATHS.launcher }, status);
  try {
    for (const s of steps) {
      // schtasks 需要带 BOM 的 UTF-16 任务文件；检查脚本保持纯 ASCII。
      if (s.kind === 'write') fs.writeFileSync(s.path, s.encoding === 'utf16le' ? String.fromCharCode(0xfeff) + s.content : s.content, s.encoding);
      else if (s.kind === 'remove') { try { fs.rmSync(s.path, { force: true }); } catch {} }
      else execFileSync(s.tool, s.args, { windowsHide: true, encoding: 'utf8' });
    }
  } catch (e) {
    const msg = String(e?.message ?? e);
    log(`[follow] ${on ? '启用' : '关闭'}失败: ${msg}`);
    return { ok: false, error: msg };
  }
  saveConfig({ followSpotify: on });
  log(`[follow] ${on ? '已注册' : '已注销'} ${FOLLOW_TASK_NAME} task=${status.taskExists} legacyRun=${status.legacyRunEntry}`);
  return { ok: true };
}
if (process.argv.includes('--install-autostart') || process.argv.includes('--remove-autostart')) {
  const install = process.argv.includes('--install-autostart');
  const r = applyFollowMode(install);
  log(`[follow] 命令行${install ? '启用' : '关闭'} ok=${r.ok} ${r.error ?? ''}`);
  process.exit(r.ok ? 0 : 1);
}

// 悬浮层即使被遮挡/失焦也必须保持 60fps
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

if (!app.requestSingleInstanceLock()) app.exit(0);

let win = null;
let tray = null;
let demoTimer = null;
let demoPlaying = true;
let demoElapsed = 0;
let demoMark = 0;
let currentMode = cfg.mode === 'edit' ? 'edit' : 'locked';
const source = new SpotifyctlSource();
let spotify = null;

// 退出过程中定时器/迟到回调可能仍持有旧 win：统一判活后再触碰，避免主进程未捕获异常。
const alive = () => !!win && !win.isDestroyed() && !win.webContents.isDestroyed();
function send(channel, payload) {
  if (!alive()) return;
  win.webContents.send(channel, payload);
}

let gen = 0;
let key = '';
let doc = null;
let lastTrack = null;
let lastTick = null;
let lastOutcome = null;
let lyricTimer = null;

const trackKey = (f) => `${f.artist}|${f.title}|${Math.round(f.durMs / 1000)}`;

// 跟随 Spotify：Spotify 不在时隐藏悬浮层，一出现就自动显示；启用跟随模式时直接退出，不留常驻进程。
let spotifyRunning = false;
let spotifyAbsentSince = 0;
function refreshSpotifyPresence() {
  execFile('tasklist', ['/FI', 'IMAGENAME eq Spotify.exe', '/NH'], { windowsHide: true }, (err, stdout) => {
    if (SHOT_MODE || DEMO) { if (alive() && !win.isVisible()) win.showInactive(); return; }
    const running = !err && /spotify\.exe/i.test(stdout);
    if (running !== spotifyRunning) {
      spotifyRunning = running;
      log(`[spotify] running=${running}`);
    }
    if (running) spotifyAbsentSince = 0;
    else if (!spotifyAbsentSince) spotifyAbsentSince = Date.now();
    if (!alive()) return;
    if (shouldQuitWithSpotify({
      followEnabled: cfg.followSpotify === true,
      running,
      mode: currentMode,
      devMode: false,
      authPending: !!spotify?.server,
      absentMs: spotifyAbsentSince ? Date.now() - spotifyAbsentSince : 0,
    })) {
      log('[follow] Spotify 已退出，悬浮层随之退出');
      app.quit();
      return;
    }
    // 编辑态始终可见，否则用户在 Spotify 未开时无法调整布局。
    if (running || currentMode === 'edit') { if (!win.isVisible()) showOverlay(); }
    else hideOverlay();
  });
}

function createWindow() {
  const b = clampBounds(cfg);
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.w, height: b.h,
    frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, hasShadow: false, skipTaskbar: true,
    alwaysOnTop: true, focusable: true, show: false,
    webPreferences: {
      preload: path.join(here, '..', 'preload', 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver', 1);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // 锁定态整窗点击穿透（不转发合成事件）：背后的窗口/网页照常可点。
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(here, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    if (SHOT_MODE || DEMO || spotifyRunning || currentMode === 'edit') win.showInactive();
    spotify?.setActive(win.isVisible());
  });
  win.webContents.on('console-message', (_e, _lvl, msg) => log(`[renderer] ${msg}`));
  return win;
}

// 锁定：全穿透不可拖；编辑：可点、可拖、可缩放，并显示边框与工具栏。
function applyMode(mode, persist = true) {
  currentMode = mode === 'edit' ? 'edit' : 'locked';
  const edit = currentMode === 'edit';
  if (alive()) {
    if (edit) win.setIgnoreMouseEvents(false);
    // 锁定态保持穿透，但转发移动事件，供渲染层判断是否悬停在 BB-8 上。
    else win.setIgnoreMouseEvents(true, { forward: true });
    win.setMovable(edit);
    win.setResizable(edit);
    if (edit && !win.isVisible()) showOverlay();
    send('overlay:mode', { mode: currentMode });
  }
  if (persist) saveConfig({ mode: currentMode });
  refreshTrayMenu();
  log(`[mode] ${currentMode}`);
}

function toggleMode() {
  applyMode(currentMode === 'edit' ? 'locked' : 'edit');
}

function playPause() {
  if (DEMO) {
    demoPlaying = !demoPlaying;
    demoMark = Date.now();
    log(`[transport] demo ${demoPlaying ? 'play' : 'pause'}`);
    return;
  }
  const ok = source.send({ cmd: 'toggle' });
  log(`[transport] toggle sent=${ok}`);
}

function transport(cmd) {
  if (DEMO) { log(`[transport] demo ${cmd} ignored`); return; }
  const ok = source.send({ cmd });
  log(`[transport] ${cmd} sent=${ok}`);
}

// 窗口显隐带内容淡入淡出：隐藏时先让渲染层淡出，再真正隐藏。
let visTimer = null;
function showOverlay() {
  if (!alive()) return;
  spotify?.setActive(true);
  if (visTimer) { clearTimeout(visTimer); visTimer = null; }
  if (!win.isVisible()) win.showInactive();
  setTimeout(() => send('overlay:visibility', { visible: true }), 40);
}
function hideOverlay() {
  if (!alive() || !win.isVisible()) return;
  spotify?.setActive(false);
  send('overlay:visibility', { visible: false });
  if (visTimer) clearTimeout(visTimer);
  visTimer = setTimeout(() => {
    visTimer = null;
    if (alive()) win.hide();
  }, 190);
}

function persistBounds() {
  if (!alive()) return;
  const b = win.getBounds();
  saveConfig({ x: b.x, y: b.y, w: b.width, h: b.height });
}

function refreshTrayMenu() {
  if (!tray) return;
  try {
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '播放 / 暂停', click: () => playPause() },
      { type: 'separator' },
      { label: '编辑布局', type: 'checkbox', checked: currentMode === 'edit', click: () => toggleMode() },
      { label: '显示', click: () => showOverlay() },
      { label: '隐藏', click: () => hideOverlay() },
      {
        label: '跟随 Spotify 自动启动',
        type: 'checkbox',
        checked: cfg.followSpotify === true,
        click: () => {
          const on = cfg.followSpotify !== true;
          const r = applyFollowMode(on);
          if (!r.ok) dialog.showMessageBox({ type: 'warning', title: '跟随 Spotify 自动启动', message: r.error || '操作失败' });
          refreshTrayMenu();
        },
      },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() },
    ]));
  } catch (e) {
    log(`[tray] menu failed ${e?.message ?? e}`);
  }
}

function createTray() {
  const iconPath = path.join(here, '..', '..', 'assets', 'tray.png');
  if (!fs.existsSync(iconPath)) { log(`[tray] icon missing: ${iconPath}`); return; }
  try {
    tray = new Tray(nativeImage.createFromPath(iconPath));
    tray.setToolTip('桌面歌词');
    tray.on('click', () => toggleMode());
    refreshTrayMenu();
    log('[tray] created');
  } catch (e) {
    log(`[tray] failed ${e?.message ?? e}`);
  }
}

// ---------- 专辑封面取色：iTunes 搜索（无需账号），失败由渲染层哈希兜底 ----------
const coverCache = new Map();
async function fetchCover(q) {
  const title = String(q?.title || '').slice(0, 200);
  const artist = String(q?.artist || '').slice(0, 200);
  if (!title) return null;
  const key = `${artist}|${title}|${String(q?.album || '').slice(0, 200)}`;
  if (coverCache.has(key)) return coverCache.get(key);
  let out = null;
  try {
    const term = `${artist} ${title}`.trim();
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=10`;
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(7000) });
    if (res.ok) {
      const j = await res.json();
      const items = Array.isArray(j?.results) ? j.results : [];
      const nq = normalizeTrack({ title, artist });
      let best = null;
      let bestScore = 0;
      for (const it of items) {
        const ts = dice(nq.title, clean(String(it.trackName || '')));
        const as = dice(nq.artist, clean(String(it.artistName || '')));
        const score = ts * 0.65 + as * 0.35;
        if (score > bestScore) { bestScore = score; best = it; }
      }
      if (best && bestScore >= 0.45) {
        let art = String(best.artworkUrl100 || '');
        if (art) {
          art = art.replace(/100x100bb/, '600x600bb');
          const ir = await fetch(art, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
          const ct = (ir.headers.get('content-type') || '').split(';')[0];
          if (ir.ok && ct.startsWith('image/')) {
            const buf = Buffer.from(await ir.arrayBuffer());
            if (buf.length <= 4_000_000) out = { dataUrl: `data:${ct};base64,${buf.toString('base64')}` };
          }
        }
      }
    }
  } catch (e) {
    log(`[cover] ${e?.message ?? e}`);
  }
  if (coverCache.size > 300) coverCache.clear();
  coverCache.set(key, out);
  log(`[cover] ${out ? 'hit' : 'miss'} ${artist} — ${title}`);
  return out;
}

/**
 * 解析一首歌的歌词，失败时按退避重试。
 *
 * LRCLIB 的响应时间在本机实测能从 0.8s 跳到 14s 甚至整段超时，而歌词原先只在切歌那一刻解析一次——
 * 一次网络抖动就会让悬浮层在整个播放期间空着，且和「这首歌本来就没词」显示得一模一样。
 */
function startLyricResolve(myGen, q, attempt = 1) {
  resolveLyrics(q, { userAgent: UA })
    .then((r) => {
      if (myGen !== gen) return; // 迟到的旧曲目响应
      if (r.status === 'ok') {
        doc = r.doc;
        if (OFFSET_MS) r.doc.offsetMs = OFFSET_MS;
        lastOutcome = { kind: 'ok', doc: r.doc };
        send('lyric:ready', { gen: myGen, doc: r.doc });
        log(`[lyric] gen=${myGen} ok level=${r.doc.level} lines=${r.doc.lines.length}`);
        return;
      }
      const d = nextLyricRetry(r.reason, attempt);
      if (d.retry) {
        lastOutcome = { kind: 'missing', reason: r.reason, willRetry: true };
        send('lyric:missing', { gen: myGen, reason: r.reason, willRetry: true });
        log(`[lyric] gen=${myGen} missing ${r.reason} attempt=${attempt} retry in ${d.delayMs}ms`);
        lyricTimer = setTimeout(() => {
          lyricTimer = null;
          startLyricResolve(myGen, q, attempt + 1);
        }, d.delayMs);
        return;
      }
      lastOutcome = { kind: 'missing', reason: r.reason };
      send('lyric:missing', { gen: myGen, reason: r.reason });
      log(`[lyric] gen=${myGen} missing ${r.reason} attempt=${attempt}`);
    })
    .catch((e) => log(`[lyric] resolve error ${e?.message ?? e}`));
}

function wireSource() {
  source.onError((m) => log(`[source] ${m}`));
  source.onFrame((f) => {
    if (!f.title) return;
    const k = trackKey(f);
    if (k !== key) {
      key = k;
      gen++;
      const myGen = gen;
      if (lyricTimer) {
        clearTimeout(lyricTimer);
        lyricTimer = null;
      }
      doc = null;
      lastOutcome = null;
      lastTrack = { gen, artist: f.artist, title: f.title, album: f.album, durMs: f.durMs };
      send('track:changed', lastTrack);
      log(`[track] gen=${gen} ${f.artist} — ${f.title}`);
      startLyricResolve(myGen, {
        title: f.title,
        artist: f.artist,
        album: f.album,
        durationMs: f.durMs,
        trackKey: k,
      });
    }
    lastTick = {
      gen, status: f.status, posMs: f.posMs, durMs: f.durMs,
      appVolume: f.appVolume, appMuted: f.appMuted,
      canSkipNext: f.canSkipNext, canSkipPrev: f.canSkipPrev,
    };
    send('playback:tick', lastTick);
  });
  source.start();
}

function startDemo() {
  if (!alive()) return;
  gen = 1;
  lastTrack = { gen: 1, artist: 'Demo', title: 'Demo Song', album: '', durMs: 30000 };
  lastOutcome = {
    kind: 'ok',
    doc: {
      trackKey: 'demo', recordId: 0, level: 'word', offsetMs: 0,
      lines: [
        {
          t0: 500, t1: 6000, text: 'The city lights are drifting slowly',
          words: [
            { t0: 500, t1: 1500, text: 'The ' },
            { t0: 1500, t1: 2500, text: 'city ' },
            { t0: 2500, t1: 4000, text: 'lights ' },
            { t0: 4000, t1: 5200, text: 'are ' },
            { t0: 5200, t1: 6000, text: 'drifting slowly' },
          ],
        },
        { t0: 6200, t1: 11000, text: 'Let the evening carry us away', words: null },
        { t0: 11200, t1: 16000, text: 'We are exactly where we need to be', words: null },
      ],
    },
  };
  send('track:changed', lastTrack);
  send('lyric:ready', { gen: 1, doc: lastOutcome.doc });
  log('[demo] 合成时间轴已注入');
  demoPlaying = true;
  demoElapsed = 0;
  demoMark = Date.now();
  demoTimer = setInterval(() => {
    if (!alive()) { clearInterval(demoTimer); demoTimer = null; return; }
    const now = Date.now();
    if (demoPlaying) demoElapsed += Math.min(1000, now - demoMark);
    demoMark = now;
    send('playback:tick', {
      gen: 1, status: demoPlaying ? 'PLAYING' : 'PAUSED', posMs: demoElapsed, durMs: 30000,
      appVolume: 1, appMuted: false, canSkipNext: true, canSkipPrev: true,
    });
  }, 200);
}

ipcMain.on('overlay:ready', () => {
  if (DEMO) { startDemo(); return; }
  // 渲染层就绪晚于首帧时补发当前状态，避免错过切歌/歌词事件。
  if (!alive()) return;
  send('overlay:mode', { mode: currentMode });
  if (lastTrack) send('track:changed', lastTrack);
  if (lastTick) send('playback:tick', lastTick);
  if (lastOutcome?.kind === 'ok') send('lyric:ready', { gen: lastTrack.gen, doc: lastOutcome.doc });
  if (lastOutcome?.kind === 'missing') send('lyric:missing', { gen: lastTrack.gen, reason: lastOutcome.reason, willRetry: !!lastOutcome.willRetry });
  if (spotify?.connected) send('spotify:state', spotify.status);
  log(`[bootstrap] track=${!!lastTrack} tick=${!!lastTick} outcome=${lastOutcome?.kind ?? 'none'}`);
});
ipcMain.handle('overlay:get-settings', () => {
  const theme = getTheme(cfg.theme).id;
  return {
    color: cfg.color,
    boxColor: cfg.boxColor,
    radius: cfg.radius,
    textOpacity: cfg.textOpacity,
    bgOpacity: cfg.bgOpacity,
    fontSize: cfg.fontSize,
    theme,
    effect: normalizeFxFor(cfg.effect, theme),
    showFrame: cfg.showFrame,
    mode: currentMode,
    lyricOffsets: cfg.lyricOffsets || {},
    spotifyClientId: cfg.spotifyClientId || '',
    spotifyConnected: !!spotify?.connected,
  };
});
ipcMain.on('overlay:set-settings', (_e, patch) => {
  if (!patch || typeof patch !== 'object') return;
  const next = {};
  const themeId = typeof patch.theme === 'string' ? getTheme(patch.theme).id : getTheme(cfg.theme).id;
  if (typeof patch.color === 'string') next.color = patch.color;
  if (typeof patch.boxColor === 'string') next.boxColor = patch.boxColor;
  if (typeof patch.theme === 'string') next.theme = themeId;
  if (typeof patch.effect === 'string') next.effect = normalizeFxFor(patch.effect, themeId);
  else if (typeof patch.theme === 'string') {
    const fx = normalizeFxFor(cfg.effect, themeId);
    if (fx !== cfg.effect) next.effect = fx;
  }
  if (Number.isFinite(patch.radius)) next.radius = clampNum(Number(patch.radius), 0, 44);
  if (Number.isFinite(patch.textOpacity)) next.textOpacity = clampNum(Number(patch.textOpacity), 0.1, 1);
  if (Number.isFinite(patch.bgOpacity)) next.bgOpacity = clampNum(Number(patch.bgOpacity), 0, 1);
  if (Number.isFinite(patch.fontSize)) next.fontSize = clampNum(Number(patch.fontSize), 24, 72);
  if (patch.lyricOffsets && typeof patch.lyricOffsets === 'object' && !Array.isArray(patch.lyricOffsets)) {
    const entries = Object.entries(patch.lyricOffsets)
      .filter(([k, v]) => typeof k === 'string' && k.length > 0 && k.length <= 200 && Number.isFinite(Number(v)))
      .map(([k, v]) => [k, clampNum(Math.round(Number(v) / 500) * 500, -10000, 10000)])
      .filter(([, v]) => v !== 0)
      .slice(-300);
    next.lyricOffsets = Object.fromEntries(entries);
  }
  if (typeof patch.showFrame === 'boolean') next.showFrame = patch.showFrame;
  if (Object.keys(next).length) saveConfig(next);
});
ipcMain.on('overlay:set-mode', (_e, mode) => {
  const next = mode === 'edit' ? 'edit' : 'locked';
  if (next === currentMode) return;
  if (next === 'locked') persistBounds();
  applyMode(next);
});
ipcMain.on('overlay:resize', (_e, size) => {
  if (!alive() || !size) return;
  const b = win.getBounds();
  const h = clampNum(Math.round(Number(size.h) || b.height), MIN_H, 12000);
  const w = clampNum(Math.round(Number(size.w) || b.width), minWidthFor(h), 12000);
  const wa = screen.getDisplayMatching({ x: b.x, y: b.y, width: w, height: h }).workArea;
  win.setSize(clampNum(w, minWidthFor(h), wa.width), clampNum(h, MIN_H, wa.height));
});
ipcMain.handle('overlay:cover', (_e, q) => fetchCover(q));
ipcMain.on('overlay:play-pause', () => playPause());

// ---------- 可选 Spotify Web API ----------
const SPOTIFY_REDIRECT = 'http://127.0.0.1:8737/callback';
ipcMain.handle('spotify:get-status', () => ({
  connected: !!spotify?.connected,
  clientId: cfg.spotifyClientId || '',
  redirectUri: SPOTIFY_REDIRECT,
  state: spotify?.status ?? null,
}));
ipcMain.handle('spotify:connect', async (_e, clientId) => {
  const id = typeof clientId === 'string' ? clientId.trim() : '';
  if (!id) return { ok: false, error: '请先填写 Client ID' };
  if (!spotify) return { ok: false, error: 'Spotify 模块尚未就绪' };
  saveConfig({ spotifyClientId: id });
  try {
    await spotify.beginAuth(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e) };
  }
});
ipcMain.on('spotify:disconnect', () => {
  spotify?.disconnect();
  saveConfig({ spotifyAuth: '' });
});
ipcMain.handle('spotify:shuffle', async (_e, on) => {
  try {
    await spotify?.setShuffle(on === true);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e), premium: e?.code === 'premium' };
  }
});
ipcMain.handle('spotify:repeat', async (_e, state) => {
  try {
    await spotify?.setRepeat(state);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e), premium: e?.code === 'premium' };
  }
});
ipcMain.handle('spotify:play', async (_e, uri) => {
  if (!spotify) return { ok: false, error: 'Spotify 模块尚未就绪' };
  try {
    await spotify.play(uri);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e), premium: e?.code === 'premium' };
  }
});
ipcMain.on('spotify:active', (_e, on) => spotify?.setActive(on === true));
ipcMain.on('overlay:transport', (_e, cmd) => {
  if (cmd === 'next' || cmd === 'previous') transport(cmd);
});
ipcMain.on('overlay:seek', (_e, positionMs) => {
  const ms = Math.max(0, Math.round(Number(positionMs) || 0));
  if (DEMO) {
    demoElapsed = Math.min(30_000, ms);
    demoMark = Date.now();
    return;
  }
  source.send({ cmd: 'seek', positionMs: ms });
});
ipcMain.on('overlay:volume', (_e, v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return;
  if (!DEMO) source.send({ cmd: 'volume', value: clampNum(n, 0, 1) });
});
ipcMain.on('overlay:mute', (_e, muted) => {
  if (!DEMO) source.send({ cmd: muted ? 'mute' : 'unmute' });
});

// 无边框窗口自行拖动：渲染层按屏幕坐标增量下发，主进程夹进当前工作区。
// 尺寸锚定在按下时的值：透明窗口在分数缩放下 setBounds 取整会让宽高逐帧膨胀。
let moveSize = null;
ipcMain.on('overlay:move-start', () => {
  if (!alive()) return;
  const b = win.getBounds();
  moveSize = { width: b.width, height: b.height };
});
ipcMain.on('overlay:move', (_e, d) => {
  if (!alive() || !d) return;
  const b = win.getBounds();
  const dx = clampNum(Math.round(Number(d.dx) || 0), -400, 400);
  const dy = clampNum(Math.round(Number(d.dy) || 0), -400, 400);
  const wa = screen.getDisplayMatching(b).workArea;
  const width = moveSize?.width ?? b.width;
  const height = moveSize?.height ?? b.height;
  const x = clampNum(b.x + dx, wa.x, Math.max(wa.x, wa.x + wa.width - width));
  const y = clampNum(b.y + dy, wa.y, Math.max(wa.y, wa.y + wa.height - height));
  win.setBounds({ x, y, width, height });
});
ipcMain.on('overlay:move-end', () => {
  moveSize = null;
  persistBounds();
});

// 右下角缩放：固定左上角，仅改宽高；句柄在卡片内，跟随卡片移动。
let brStart = null;
ipcMain.on('overlay:resize-br-start', () => {
  if (alive()) brStart = win.getBounds();
});
ipcMain.on('overlay:resize-br', (_e, d) => {
  if (!alive() || !brStart || !d) return;
  const dx = clampNum(Math.round(Number(d.dx) || 0), -6000, 6000);
  const dy = clampNum(Math.round(Number(d.dy) || 0), -6000, 6000);
  const wa = screen.getDisplayMatching(brStart).workArea;
  const maxH = wa.y + wa.height - brStart.y;
  const maxW = wa.x + wa.width - brStart.x;
  const h = clampNum(brStart.height + dy, MIN_H, Math.max(MIN_H, maxH));
  const w = clampNum(brStart.width + dx, minWidthFor(h), Math.max(minWidthFor(h), maxW));
  const x = clampNum(brStart.x, wa.x, wa.x + wa.width - w);
  const y = clampNum(brStart.y, wa.y, wa.y + wa.height - h);
  win.setBounds({ x, y, width: w, height: h });
});
ipcMain.on('overlay:resize-br-end', () => {
  brStart = null;
  persistBounds();
});
ipcMain.on('overlay:hover', (_e, hover) => {
  if (!alive() || currentMode === 'edit') return;
  if (hover) win.setIgnoreMouseEvents(false);
  else win.setIgnoreMouseEvents(true, { forward: true });
});
ipcMain.on('overlay:hide', () => hideOverlay());
ipcMain.on('overlay:report', (_e, m) => log(`[r] ${m}`));
ipcMain.on('overlay:quit', () => app.quit());

app.whenReady().then(async () => {
  log(`[main] ready offset=${OFFSET_MS} shot=${SHOT_MODE}`);
  spotify = new SpotifyWeb({
    redirectUri: SPOTIFY_REDIRECT,
    getClientId: () => cfg.spotifyClientId || '',
    getAuthBlob: () => cfg.spotifyAuth || '',
    saveAuthBlob: (blob) => saveConfig({ spotifyAuth: blob }),
    onState: (s) => send('spotify:state', s),
    log,
  });
  spotify.init();
  createWindow();
  applyMode(process.argv.includes('--edit') ? 'edit' : currentMode, false);
  createTray();
  if (!DEMO) wireSource();
  setInterval(refreshSpotifyPresence, 4000);
  refreshSpotifyPresence();

  const okL = globalShortcut.register('Control+Alt+L', () => {
    log('[hotkey] toggle mode');
    toggleMode();
  });
  const okQ = globalShortcut.register('Control+Alt+Q', () => { log('[hotkey] quit'); app.quit(); });
  const okP = globalShortcut.register('Control+Alt+Space', () => { log('[hotkey] play/pause'); playPause(); });
  log(`[hotkey] register L=${okL} Q=${okQ} P=${okP}`);

  if (SHOT_MODE) {
    setTimeout(async () => {
      try {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(SHOT, img.toPNG());
        const bmp = img.toBitmap();
        let minA = 255, maxA = 0, zero = 0, opaque = 0;
        for (let i = 3; i < bmp.length; i += 4) {
          const a = bmp[i];
          if (a < minA) minA = a;
          if (a > maxA) maxA = a;
          if (a === 0) zero++;
          if (a > 200) opaque++;
        }
        const px = bmp.length / 4;
        log(`[shot] ${SHOT} alpha min=${minA} max=${maxA} 透明像素=${((100 * zero) / px).toFixed(1)}% 不透明像素=${((100 * opaque) / px).toFixed(1)}%`);
        log(`[shot] ${minA === 0 && zero / px > 0.3 ? '透明生效' : '疑似不透明/黑底'}`);
      } catch (e) {
        log(`[shot] error ${e?.message ?? e}`);
      }
      app.quit();
    }, 3000);
    return;
  }
});

app.on('will-quit', () => {
  if (demoTimer) { clearInterval(demoTimer); demoTimer = null; }
  try { persistBounds(); } catch {}
  globalShortcut.unregisterAll();
  try { spotify?.stop(); } catch {}
  source.stop();
});
app.on('window-all-closed', () => app.quit());
