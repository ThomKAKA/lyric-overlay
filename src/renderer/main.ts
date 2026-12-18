import { PlaybackClock } from './clock.ts';
import { FxCanvas } from './fx.ts';
import { normalizeFxFor, fxGroupsFor, isFxAllowed, FX_FALLBACK, type FxId, type FxDef } from '../shared/fx.ts';
import { THEMES, getTheme, type Theme } from '../shared/themes.ts';
import type { LyricDoc, LyricLine } from '../shared/models.ts';
import { layoutFor } from '../shared/layout.ts';
import { karaokeBounds } from '../shared/timing.ts';
import {
  EMPTY_QUEUE, nextRepeat, repeatLabel,
  type RepeatState, type SpotifyUiState,
} from '../shared/spotify.ts';

interface Tick { gen: number; status: any; posMs: number; durMs: number; appVolume?: number; appMuted?: boolean; canSkipNext?: boolean; canSkipPrev?: boolean }
interface Track { gen: number; artist: string; title: string; album: string; durMs: number }
interface Settings { color: string; boxColor: string; radius: number; textOpacity: number; bgOpacity: number; fontSize: number; theme: string; effect: string; showFrame: boolean; mode: 'locked' | 'edit'; lyricOffsets?: Record<string, number> }
type StylePatch = { color?: string; boxColor?: string; radius?: number; textOpacity?: number; bgOpacity?: number; fontSize?: number; theme?: string; effect?: string; showFrame?: boolean; lyricOffsets?: Record<string, number> };

interface OverlayApi {
  onTick(cb: (t: Tick) => void): void;
  onTrack(cb: (t: Track) => void): void;
  onLyric(cb: (d: { gen: number; doc: LyricDoc }) => void): void;
  onMissing(cb: (d: { gen: number; reason: string; willRetry?: boolean }) => void): void;
  onMode(cb: (d: { mode: 'locked' | 'edit' }) => void): void;
  onVisibility(cb: (d: { visible: boolean }) => void): void;
  getSettings(): Promise<Settings>;
  setSettings(patch: StylePatch): void;
  setMode(mode: 'locked' | 'edit'): void;
  resizeTo(w: number, h: number): void;
  getCover(q: { title: string; artist: string; album?: string }): Promise<{ dataUrl: string } | null>;
  playPause(): void;
  transport(cmd: 'next' | 'previous'): void;
  setVolume(value: number): void;
  setMuted(muted: boolean): void;
  seek(positionMs: number): void;
  moveWindow(dx: number, dy: number): void;
  startMove(): void;
  endMove(): void;
  startResizeBR(): void;
  resizeBR(dx: number, dy: number): void;
  endResizeBR(): void;
  setHover(hover: boolean): void;
  onSpotify(cb: (s: SpotifyUiState) => void): void;
  spotifyStatus(): Promise<{ connected: boolean; clientId: string; redirectUri: string; state: SpotifyUiState | null }>;
  spotifyConnect(clientId: string): Promise<{ ok: boolean; error?: string }>;
  spotifyDisconnect(): void;
  spotifyShuffle(on: boolean): Promise<{ ok: boolean; error?: string; premium?: boolean }>;
  spotifyRepeat(state: RepeatState): Promise<{ ok: boolean; error?: string; premium?: boolean }>;
  spotifyPlay(uri: string): Promise<{ ok: boolean; error?: string; premium?: boolean }>;
  hide(): void;
  ready(): void;
  report(msg: string): void;
  quit(): void;
}
declare global { interface Window { overlay: OverlayApi } }

const api = window.overlay;
const root = document.getElementById('root')!;
const card = document.getElementById('card')!;
const stageEl = document.getElementById('stage')!;
const bodyEl = document.getElementById('body')!;
const lineEl = document.getElementById('line')!;
const dim = document.getElementById('dim')!;
const fill = document.getElementById('fill')!;
const nextEl = document.getElementById('next')!;
const barFill = document.getElementById('barFill') as HTMLElement;
const barEl = document.getElementById('bar')!;
const barTrackEl = document.getElementById('barTrack') as HTMLElement;
const barHead = document.getElementById('barHead') as HTMLElement;
const colorEl = document.getElementById('color') as HTMLInputElement;
const boxColorEl = document.getElementById('boxColor') as HTMLInputElement;
const radiusEl = document.getElementById('radius') as HTMLInputElement;
const textOpacityEl = document.getElementById('textOpacity') as HTMLInputElement;
const bgOpacityEl = document.getElementById('bgOpacity') as HTMLInputElement;
const fontSizeEl = document.getElementById('fontSize') as HTMLInputElement;
const lyricOffsetEl = document.getElementById('lyricOffset') as HTMLInputElement;
const lyricOffsetValEl = document.getElementById('lyricOffsetVal') as HTMLElement;
const themeEl = document.getElementById('theme') as HTMLSelectElement;
const effectEl = document.getElementById('effect') as HTMLSelectElement;
const sizeEl = document.getElementById('size')!;
const frameBtn = document.getElementById('frameBtn') as HTMLButtonElement;
const doneEl = document.getElementById('done')!;
const hideEl = document.getElementById('hide')!;
const resizeEl = document.getElementById('resize')!;
const bb8El = document.getElementById('bb8') as HTMLButtonElement;
const textcolEl = document.getElementById('textcol')!;
const fxCanvas = document.getElementById('fx') as HTMLCanvasElement;
const dragTopEl = document.getElementById('dragTop') as HTMLElement;
const controlsEl = document.getElementById('controls') as HTMLElement;
const prevBtn = document.getElementById('prevBtn') as HTMLButtonElement;
const nextBtn = document.getElementById('nextBtn') as HTMLButtonElement;
const volumeWrap = document.getElementById('volumeWrap') as HTMLElement;
const volumeEl = document.getElementById('volume') as HTMLInputElement;
const muteBtn = document.getElementById('muteBtn') as HTMLButtonElement;
const modeCtrl = document.getElementById('modeCtrl') as HTMLElement;
const shuffleBtn = document.getElementById('shuffleBtn') as HTMLButtonElement;
const repeatBtn = document.getElementById('repeatBtn') as HTMLButtonElement;
const queueEl = document.getElementById('queue') as HTMLElement;
const queueListEl = document.getElementById('queueList') as HTMLElement;
const spotifyBtn = document.getElementById('spotifyBtn') as HTMLButtonElement;
const spotifyModal = document.getElementById('spotifyModal') as HTMLElement;
const spotifyClose = document.getElementById('spotifyClose') as HTMLButtonElement;
const spotifyClientEl = document.getElementById('spotifyClientId') as HTMLInputElement;
const spotifyRedirectEl = document.getElementById('spotifyRedirect') as HTMLElement;
const spotifyConnectBtn = document.getElementById('spotifyConnect') as HTMLButtonElement;
const spotifyDisconnectBtn = document.getElementById('spotifyDisconnect') as HTMLButtonElement;
const spotifyMsgEl = document.getElementById('spotifyMsg') as HTMLElement;
const toastEl = document.getElementById('toast') as HTMLElement;

const THEME_GROUPS: { key: 'planet' | 'smart' | 'classic' | 'art'; label: string }[] = [
  { key: 'planet', label: '太阳系行星' },
  { key: 'smart', label: '智能' },
  { key: 'classic', label: '经典' },
  { key: 'art', label: '油画' },
];
for (const g of THEME_GROUPS) {
  const items = THEMES.filter((t) => (t.group ?? 'art') === g.key);
  if (!items.length) continue;
  const og = document.createElement('optgroup');
  og.label = g.label;
  for (const t of items) {
    const o = document.createElement('option');
    o.value = t.id;
    o.textContent = t.name;
    og.appendChild(o);
  }
  themeEl.appendChild(og);
}
// 动效列表随主题重建：通用动效常驻，专属动效只在所属主题下出现。
function rebuildEffectOptions(themeId: string, selected: FxId) {
  const { generic, exclusive } = fxGroupsFor(themeId);
  effectEl.replaceChildren();
  const add = (list: FxDef[], label: string, suffix: string) => {
    if (!list.length) return;
    const og = document.createElement('optgroup');
    og.label = label;
    for (const f of list) {
      const o = document.createElement('option');
      o.value = f.id;
      o.textContent = f.name + suffix;
      og.appendChild(o);
    }
    effectEl.appendChild(og);
  };
  add(generic, '通用动效', '');
  add(exclusive, '专属动效', '（专属）');
  effectEl.value = selected;
}

const fx = new FxCanvas(fxCanvas);
// 卡片高度会随歌词行数变化，用 ResizeObserver 保证画布始终贴合。
try {
  new ResizeObserver(() => fx.resize()).observe(card);
} catch {}

const clock = new PlaybackClock({ skipInitialSamples: 2 });

let gen = 0;
let doc: LyricDoc | null = null;
let displayable: LyricLine[] = [];
let activeIndex = -2;
let bounds: { t: number; x: number }[] = [];
let lineWidth = 0;
let barWidth = 0;
let lastTitle = '';
let durMs = 0;
let currentLine: LyricLine | null = null;
let lastTrack: Track | null = null;

function report(m: string) { api.report(m); }

// ---------- 行渲染 ----------
function measure(spans: HTMLElement[], words: LyricLine['words'], t0: number, t1: number) {
  const rights = spans.map((s) => s.offsetLeft + s.offsetWidth);
  bounds = karaokeBounds(words, rights, t0, t1);
  lineWidth = bounds.length ? bounds[bounds.length - 1].x : 0;
}

function pulse(el: HTMLElement) {
  el.classList.remove('swap');
  void el.offsetWidth;
  el.classList.add('swap');
}

function renderCurrent(line: LyricLine, animate: boolean) {
  currentLine = line;
  dim.textContent = '';
  fill.textContent = '';
  if (line.words && line.words.length) {
    for (const w of line.words) {
      const s = document.createElement('span');
      s.textContent = w.text;
      dim.appendChild(s);
      fill.appendChild(s.cloneNode(true));
    }
  } else {
    const s = document.createElement('span');
    s.textContent = line.text;
    dim.appendChild(s);
    fill.appendChild(s.cloneNode(true));
  }
  const spans = Array.from(fill.querySelectorAll('span')) as HTMLElement[];
  fitFont();
  measure(spans, line.words, line.t0, line.t1);
  lastFillX = -1;
  if (animate) pulse(lineEl);
}

function renderNext(line: LyricLine | null, animate: boolean) {
  nextEl.textContent = line ? line.text : '';
  if (line && animate) pulse(nextEl);
}

function showTitle(title: string, hint = '') {
  lastTitle = title;
  currentLine = null;
  dim.textContent = '';
  fill.textContent = '';
  const s = document.createElement('span');
  const label = title ? `♪ ${title}` : '';
  s.textContent = hint ? (label ? `${label} · ${hint}` : hint) : label;
  dim.appendChild(s);
  fill.appendChild(s.cloneNode(true));
  fill.style.setProperty('--x', '9999px');
  bounds = [];
  lineWidth = 0;
  activeIndex = -2;
  nextEl.textContent = '';
  card.classList.add('title-only');
  setProgress(0);
  fitFont();
  if (title || hint) pulse(lineEl);
}

/** 把「这次为什么没歌词」说清楚：暂时问不到 ≠ 这首歌没词。 */
function missingHint(reason: string, willRetry: boolean): string {
  if (willRetry) return '歌词重试中';
  if (reason === 'network' || reason === 'rate_limited') return '歌词获取失败';
  if (reason === 'unsynced') return '暂无同步歌词';
  if (reason === 'parse') return '歌词解析失败';
  return '暂无歌词';
}

function setProgress(p: number) {
  const v = Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0;
  barFill.style.transform = `scaleX(${v.toFixed(4)})`;
  if (barWidth > 0) barHead.style.transform = `translateX(${(v * barWidth).toFixed(1)}px)`;
  barHead.style.opacity = v > 0.002 ? '0.95' : '0';
}

// 卡拉OK推进只在位置真的变化时写样式，暂停/句间不再逐帧触发重绘。
let lastFillX = -1;
function setFillX(x: number) {
  const v = Math.max(0, Math.min(lineWidth, x));
  if (Math.abs(v - lastFillX) < 0.15) return;
  lastFillX = v;
  fill.style.setProperty('--x', `${v}px`);
}

function xAt(t: number): number {
  if (!bounds.length) return 0;
  if (t <= bounds[0].t) return bounds[0].x;
  for (let i = 1; i < bounds.length; i++) {
    if (t <= bounds[i].t) {
      const a = bounds[i - 1], b = bounds[i];
      const f = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
      return a.x + (b.x - a.x) * f;
    }
  }
  return lineWidth;
}

function findActive(pos: number): number {
  let lo = 0, hi = displayable.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (displayable[mid].t0 <= pos) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  return ans;
}

// ---------- 主循环 ----------
// 只在「播放中且窗口可见」时持续跑 rAF；暂停/隐藏时停表，按事件补一帧。
let lastKaraoke = 0;
let rafId = 0;
let loopOn = false;
let overlayHidden = false;
let isPlaying = false;

// 拖动进度条时的预览位置；提交后短暂冻结，等源端的 seek 生效再交给时钟。
let seekPos: number | null = null;
let holdPos: number | null = null;
let holdUntil = 0;

function playbackPos(now: number): number {
  if (seekPos !== null) return seekPos;
  if (holdPos !== null && now >= holdUntil) holdPos = null;
  return clock.positionAt(now);
}

function renderFrame(now: number) {
  if (!doc || !displayable.length) return;
  const rawPos = playbackPos(now);
  if (durMs > 0) setProgress(rawPos / durMs);
  const pos = rawPos + lyricOffset;

  const idx = findActive(pos);
  if (idx !== activeIndex && idx >= 0) {
    activeIndex = idx;
    const line = displayable[idx];
    renderCurrent(line, true);
    renderNext(displayable[idx + 1] ?? null, true);
    card.classList.remove('title-only');
    const x = pos >= line.t1 ? lineWidth : xAt(pos);
    lastKaraoke = now;
    setFillX(x);
  } else if (idx >= 0 && now - lastKaraoke >= 12) {
    lastKaraoke = now;
    const line = displayable[idx];
    const x = pos >= line.t1 ? lineWidth : xAt(pos);
    setFillX(x);
  }
}

function scheduleFrame() {
  if (rafId || !loopOn) return;
  rafId = requestAnimationFrame(frame);
}

function frame(now: number) {
  rafId = 0;
  if (!loopOn) return;
  renderFrame(now);
  scheduleFrame();
}

function syncLoop() {
  const on = isPlaying && !overlayHidden;
  if (on === loopOn) return;
  loopOn = on;
  if (on) scheduleFrame();
  else if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
}

function renderOnce() {
  if (overlayHidden) return;
  lastKaraoke = 0;
  renderFrame(performance.now());
}

// ---------- 主题与样式 ----------
// 自定义覆盖：空字符串表示跟随主题。
let accentOverride = '';
let boxOverride = '';
// 词偏：按歌曲 key 记忆，0.5 秒步进；正值让歌词提前（显示为「快」）。
let lyricOffsets: Record<string, number> = {};
let lyricOffset = 0;
const clampOffset = (ms: number) => Math.max(-10_000, Math.min(10_000, Math.round(ms / 500) * 500));
const offsetLabel = (ms: number) => {
  if (!ms) return '同步';
  const s = (Math.abs(ms) / 1000).toFixed(1);
  return ms > 0 ? `快 ${s}s` : `慢 ${s}s`;
};
function applyTrackOffset(key?: string) {
  lyricOffset = key ? clampOffset(Number(lyricOffsets[key]) || 0) : 0;
  lyricOffsetEl.value = String(lyricOffset / 1000);
  lyricOffsetValEl.textContent = offsetLabel(lyricOffset);
  activeIndex = -2;
}
// 「随心·自适应」按当前歌曲动态生成的主题。
let autoTheme: Theme | null = null;

function activeTheme(): Theme {
  return themeEl.value === 'auto' && autoTheme ? autoTheme : getTheme(themeEl.value);
}

function refreshTheme() {
  const t = activeTheme();
  const r = document.documentElement.style;
  // 自定义框色时用纯色填充，透明度交给「框透」单独控制。
  r.setProperty('--card-bg', boxOverride ? `linear-gradient(180deg, ${boxOverride}, ${boxOverride})` : t.cardBg);
  r.setProperty('--card-border', t.border);
  r.setProperty('--card-shadow', t.shadow);
  r.setProperty('--text-base', t.textBase);
  r.setProperty('--dim', t.dim);
  r.setProperty('--next', t.next);
  r.setProperty('--bar', t.bar);
  r.setProperty('--bar-track', t.track);
  r.setProperty('--text-shadow', t.textShadow);
  if (t.font) r.setProperty('--card-font', t.font);
  else r.removeProperty('--card-font');
  const accent = accentOverride || t.accent;
  r.setProperty('--accent', accent);
  colorEl.value = accent;
  boxColorEl.value = boxOverride || t.cardColor;
  fx.setPalette({ a: t.flow.a, b: t.flow.b, c: t.flow.c, alpha: t.flow.alpha });
}

// ---------- 随心·自适应：从专辑封面提取配色（失败用哈希兜底） ----------
interface Palette { h: number; s: number; l: number }

const clamp01 = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

function rgbToHsl(r: number, g: number, b: number): Palette {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0;
  let s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  s = clamp01(s, 0, 1);
  l = clamp01(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: [number, number, number];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${to(rgb[0])}${to(rgb[1])}${to(rgb[2])}`;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const hsla = (h: number, s: number, l: number, a: number) =>
  `hsla(${Math.round(((h % 360) + 360) % 360)}, ${pct(s)}, ${pct(l)}, ${a})`;

function hashPalette(key: string): Palette {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  const dark = ((h >>> 9) & 1) === 0;
  return { h: Math.abs(h) % 360, s: 0.48, l: dark ? 0.4 : 0.63 };
}

function buildAutoTheme(p: Palette): Theme {
  const h = ((p.h % 360) + 360) % 360;
  const light = p.l > 0.6;
  // 封面的饱和度决定“情绪浓度”：艳丽封面给更重的染色与更亮的强调色。
  const vivid = clamp01(p.s, 0, 1);
  const cardS = clamp01(0.12 + vivid * 0.6, 0.12, 0.52);
  const accentS = clamp01(0.5 + vivid * 0.38, 0.5, 0.88);
  const accent = hslToHex(h, accentS, light ? 0.38 : 0.66);
  const topL = light ? 0.95 : 0.16;
  const botL = light ? 0.89 : 0.1;
  return {
    id: 'auto',
    name: '随心·自适应',
    cardBg: `linear-gradient(180deg, ${hsla(h, cardS, topL, 0.9)}, ${hsla(h, cardS, botL, 0.84)})`,
    cardColor: hslToHex(h, cardS, topL),
    border: light ? hsla(h, 0.4, 0.32, 0.22) : hsla(h, 0.5, 0.8, 0.16),
    shadow: light ? 'rgba(18,24,32,0.18)' : 'rgba(0,0,0,0.52)',
    // 浅色卡用深墨字、深色卡用白字；正文不加模糊阴影，保证清晰。
    textBase: light ? '#14161a' : '#f7f9fc',
    dim: light ? 'rgba(20,22,26,0.55)' : 'rgba(247,249,252,0.5)',
    next: light ? 'rgba(20,22,26,0.64)' : 'rgba(247,249,252,0.64)',
    accent,
    bar: accent,
    track: light ? 'rgba(20,22,26,0.14)' : 'rgba(255,255,255,0.16)',
    textShadow: light ? 'none' : '0 1px 2px rgba(0,0,0,0.38)',
    flow: {
      a: hsla(h - 26, accentS, light ? 0.48 : 0.6, 0.42),
      b: hsla(h + 30, accentS, light ? 0.5 : 0.62, 0.36),
      c: hsla(h + 150, 0.5, light ? 0.55 : 0.6, 0.26),
      alpha: 0.55,
    },
  };
}

async function paletteFromCover(dataUrl: string): Promise<Palette | null> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const n = 32;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data;
  let r = 0, gg = 0, b = 0, count = 0;
  // 色相用向量加权平均（避开 0/360 环绕），权重偏向“够艳且不太暗/死白”的像素。
  let hx = 0, hy = 0, satSum = 0, satN = 0;
  for (let i = 0; i < d.length; i += 4) {
    const R = d[i], G = d[i + 1], B = d[i + 2], A = d[i + 3];
    if (A < 160) continue;
    r += R; gg += G; b += B; count++;
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const lum = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
    if (sat > 0.18 && lum > 0.06 && lum < 0.94) {
      const rad = (rgbToHsl(R, G, B).h * Math.PI) / 180;
      const w = sat * (1 - Math.abs(lum - 0.5) * 0.5);
      hx += Math.cos(rad) * w;
      hy += Math.sin(rad) * w;
      satSum += sat;
      satN++;
    }
  }
  if (!count) return null;
  const avg = rgbToHsl(r / count, gg / count, b / count);
  const hasColor = Math.abs(hx) + Math.abs(hy) > 1e-3;
  const h = hasColor ? (Math.atan2(hy, hx) * 180) / Math.PI : 215;
  const s = satN ? satSum / satN : 0;
  return { h, s, l: avg.l };
}

const autoCache = new Map<string, Theme>();
let autoReq = 0;

async function updateAutoTheme() {
  if (themeEl.value !== 'auto' || !lastTrack) return;
  const tr = lastTrack;
  const key = `${tr.artist}|${tr.title}|${tr.album}`;
  const cached = autoCache.get(key);
  if (cached) { autoTheme = cached; refreshTheme(); return; }
  const req = ++autoReq;
  let pal: Palette | null = null;
  try {
    const cover = await api.getCover({ title: tr.title, artist: tr.artist, album: tr.album });
    if (cover?.dataUrl) pal = await paletteFromCover(cover.dataUrl);
  } catch {}
  if (req !== autoReq) return;
  const theme = buildAutoTheme(pal ?? hashPalette(key));
  autoCache.set(key, theme);
  autoTheme = theme;
  if (themeEl.value === 'auto') refreshTheme();
}

// 字号随窗口自适应：高度与文本宽度双重拟合，内边距/间距随字号收缩。
function fitFont() {
  const base = Number(fontSizeEl.value) || 44;
  const r = document.documentElement.style;
  r.setProperty('--font-size', `${base}px`);
  // scrollWidth 在省略号裁切时可能只返回可视宽度，改用实际词块右边界量出完整自然宽度。
  let naturalW = dim.scrollWidth || 0;
  for (const s of Array.from(dim.children) as HTMLElement[]) {
    naturalW = Math.max(naturalW, s.offsetLeft + s.offsetWidth);
  }
  const edit = root.classList.contains('edit');
  const controlsH = (controlsEl?.offsetHeight || 28) + 2;
  // 预留上下留白与下一句高度，避免歌词贴边或压到控制条。
  let availH = window.innerHeight - (edit ? 34 : 0) - controlsH - 10;
  // 队列展开多少，歌词区就让出多少，避免在阈值处字号突然收缩。
  if (tallMix > 0) {
    const cap = window.innerHeight * 0.4;
    availH -= tallMix * Math.max(0, availH - cap);
  }
  // 字号以用户设置为基准：长句按宽度收缩，宽窗允许适度放大铺满，再由高度封顶。
  const maxGrow = Math.max(base, Math.min(80, base * 1.35));
  let f = Math.max(11, availH / 2.9);
  if (naturalW > 0) {
    // 以歌词列实际宽度为准，并留出约 14% 的左右呼吸空间。
    const availW = Math.max(0, (textcolEl.clientWidth || window.innerWidth - 52) - 6);
    if (availW > 24) f = Math.min(f, base * (availW * 0.86 / naturalW));
  }
  f = Math.max(11, Math.min(maxGrow, f));
  r.setProperty('--font-size', `${f.toFixed(1)}px`);
  const padY = Math.min(18, Math.max(8, f * 0.34));
  const padX = Math.min(30, Math.max(14, f * 0.68));
  const gap = Math.min(9, Math.max(4, f * 0.2));
  r.setProperty('--card-pad-y', `${padY}px`);
  r.setProperty('--card-pad-x', `${padX}px`);
  r.setProperty('--card-gap', `${gap}px`);
  fitCard();
}

// 卡片高度贴合内容；队列展开时再用 tallMix 平滑过渡到整窗，避免空荡或断点跳高。
function fitCard() {
  if (root.classList.contains('mini')) {
    card.style.height = '';
    return;
  }
  const stageH = window.innerHeight - (root.classList.contains('edit') ? 34 : 0);
  const cs = getComputedStyle(card);
  const padT = parseFloat(cs.paddingTop) || 0;
  const padB = parseFloat(cs.paddingBottom) || 0;
  const marginTop = parseFloat(getComputedStyle(controlsEl).marginTop) || 0;
  const natural = bodyEl.offsetHeight + controlsEl.offsetHeight + marginTop + padT + padB;
  const target = natural + (stageH - natural) * tallMix;
  card.style.height = `${Math.max(1, Math.min(stageH, target)).toFixed(1)}px`;
}

function applyVars(textOpacity: number, bgOpacity: number, radius: number, _fontSize: number) {
  const r = document.documentElement.style;
  r.setProperty('--text-opacity', String(textOpacity));
  r.setProperty('--bg-opacity', String(bgOpacity));
  r.setProperty('--radius', `${radius}px`);
  relayout();
}

// 自适应后重排当前句的词级刻度，避免卡拉OK位置错位。
function relayout() {
  applyLayout();
  fitFont();
  if (currentLine) {
    const spans = Array.from(fill.querySelectorAll('span')) as HTMLElement[];
    measure(spans, currentLine.words, currentLine.t0, currentLine.t1);
  }
  fx.resize();
  barWidth = barTrackEl.clientWidth;
  updateSize();
}

// 队列随窗口高度平滑展开：0 = 收起，1 = 完全展开；拖拽缩放时逐帧更新，避免断点跳变。
let tallMix = 0;

function applyLayout() {
  const l = layoutFor(window.innerWidth, window.innerHeight);
  const mini = l.mini && !root.classList.contains('edit');
  root.classList.toggle('mini', mini);
  root.classList.toggle('compact', l.compact);
  root.classList.toggle('wide', l.wide);
  root.classList.toggle('tall', l.tall);
  const h = window.innerHeight;
  const w = window.innerWidth;
  tallMix = mini ? 0 : Math.max(0, Math.min(1, Math.min(h - 340, h - w * 0.8) / 60));
  root.style.setProperty('--queue-h', `${Math.round(tallMix * h)}px`);
  root.style.setProperty('--queue-o', String(Math.min(1, tallMix * 2.5)));
  queueEl.inert = tallMix <= 0;
  if (mini) root.classList.remove('top-near');
  bb8El.title = mini
    ? '播放 / 暂停；拖动 BB-8 移动，拖右下角放大'
    : '播放 / 暂停（Ctrl+Alt+空格）';
  fx.setActive(!overlayHidden && !mini);
  if (l.tall) renderQueue();
}

// 自定义缩放不会触发样式重算：跟随窗口 resize 节流重排，确保 compact / mini 及时切换。
let layoutRaf = 0;
window.addEventListener('resize', () => {
  if (layoutRaf) return;
  layoutRaf = requestAnimationFrame(() => {
    layoutRaf = 0;
    relayout();
  });
});

function updateSize() {
  sizeEl.textContent = `${window.innerWidth}×${window.innerHeight}px`;
}

let showFrame = true;
function applyFrame() {
  root.classList.toggle('no-frame', !showFrame);
  frameBtn.classList.toggle('on', showFrame);
}

function setModeClass(mode: 'locked' | 'edit') {
  const wasMini = root.classList.contains('mini');
  root.classList.toggle('edit', mode === 'edit');
  root.classList.toggle('locked', mode !== 'edit');
  if (mode === 'edit') {
    root.classList.remove('interactive', 'top-near');
    bb8El.classList.remove('hot');
    // 最小态没有工具栏空间，进入编辑时先恢复到可操作的常规尺寸。
    if (wasMini) api.resizeTo(620, 150);
  } else {
    spotifyModal.hidden = true;
  }
  relayout();
}

// 改动合并 300ms 后再写盘，避免拖动滑块时高频 IO。
let pendingSave: StylePatch = {};
let saveTimer: number | null = null;
function saveSoon(patch: StylePatch) {
  pendingSave = { ...pendingSave, ...patch };
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    api.setSettings(pendingSave);
    pendingSave = {};
  }, 300);
}

themeEl.addEventListener('change', () => {
  const id = themeEl.value;
  accentOverride = '';
  boxOverride = '';
  autoTheme = null;
  refreshTheme();
  // 保持当前动效；只有它在新主题下（专属动效跨主题）非法时才回退。
  const nextFx = isFxAllowed(currentFx, id) ? currentFx : normalizeFxFor(currentFx, id);
  rebuildEffectOptions(id, nextFx);
  if (nextFx !== currentFx) {
    setEffectSmooth(nextFx);
    saveSoon({ theme: id, effect: nextFx, color: '', boxColor: '' });
  } else {
    saveSoon({ theme: id, color: '', boxColor: '' });
  }
  if (id === 'auto') updateAutoTheme();
});

// 动效切换时先淡出画布，再换效果淡入，避免生硬跳变。
let fxSwitch: number | null = null;
let currentFx: FxId = FX_FALLBACK;
function setEffectSmooth(id: FxId) {
  currentFx = id;
  if (fxSwitch !== null) { clearTimeout(fxSwitch); fxSwitch = null; }
  fxCanvas.classList.add('fading');
  fxSwitch = window.setTimeout(() => {
    fxSwitch = null;
    fx.setEffect(id);
    fxCanvas.classList.remove('fading');
  }, 200);
}

effectEl.addEventListener('change', () => {
  const id = normalizeFxFor(effectEl.value, themeEl.value);
  if (id !== effectEl.value) rebuildEffectOptions(themeEl.value, id);
  setEffectSmooth(id);
  saveSoon({ effect: id });
});

colorEl.addEventListener('input', () => {
  accentOverride = colorEl.value;
  refreshTheme();
  saveSoon({ color: colorEl.value });
});

boxColorEl.addEventListener('input', () => {
  boxOverride = boxColorEl.value;
  refreshTheme();
  saveSoon({ boxColor: boxColorEl.value });
});

const applyFromInputs = () =>
  applyVars(
    Number(textOpacityEl.value),
    Number(bgOpacityEl.value),
    Number(radiusEl.value),
    Number(fontSizeEl.value),
  );

textOpacityEl.addEventListener('input', () => {
  applyFromInputs();
  saveSoon({ textOpacity: Number(textOpacityEl.value) });
});

bgOpacityEl.addEventListener('input', () => {
  applyFromInputs();
  saveSoon({ bgOpacity: Number(bgOpacityEl.value) });
});

radiusEl.addEventListener('input', () => {
  applyFromInputs();
  saveSoon({ radius: Number(radiusEl.value) });
});

fontSizeEl.addEventListener('input', () => {
  applyFromInputs();
  saveSoon({ fontSize: Number(fontSizeEl.value) });
});

lyricOffsetEl.addEventListener('input', () => {
  lyricOffset = clampOffset(Number(lyricOffsetEl.value) * 1000);
  lyricOffsetValEl.textContent = offsetLabel(lyricOffset);
  const key = doc?.trackKey;
  if (key) {
    if (lyricOffset) lyricOffsets[key] = lyricOffset;
    else delete lyricOffsets[key];
    saveSoon({ lyricOffsets: { ...lyricOffsets } });
  }
  if (!loopOn) renderOnce();
});

frameBtn.addEventListener('click', () => {
  showFrame = !showFrame;
  applyFrame();
  saveSoon({ showFrame });
});

doneEl.addEventListener('click', () => api.setMode('locked'));
hideEl.addEventListener('click', () => api.hide());

// ---------- 锁定态交互热区：BB8、控制条、顶部拖动、右下缩放 ----------
let interactive = false;
function setInteractive(on: boolean) {
  if (on === interactive) return;
  interactive = on;
  root.classList.toggle('interactive', on);
  if (!root.classList.contains('edit')) api.setHover(on);
}

const inRect = (el: Element, x: number, y: number, pad = 4) => {
  const r = el.getBoundingClientRect();
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
};

let dragging = false;
let resizing = false;
let volumeActive = false;
let seekingBar = false;

document.addEventListener('mousemove', (e) => {
  if (root.classList.contains('edit')) return;
  const mini = root.classList.contains('mini');
  const bb8Hit = inRect(bb8El, e.clientX, e.clientY, 6);
  bb8El.classList.toggle('hot', bb8Hit);
  const topNear = !mini && e.clientY <= 16 && e.clientX >= 24 && e.clientX <= window.innerWidth - 24;
  root.classList.toggle('top-near', topNear);
  if (dragging || resizing || volumeActive || seekingBar) return;
  const hot = bb8Hit || topNear ||
    (!mini && inRect(controlsEl, e.clientX, e.clientY)) ||
    (!mini && inRect(barEl, e.clientX, e.clientY, 2)) ||
    inRect(resizeEl, e.clientX, e.clientY, 8) ||
    (!mini && inRect(queueEl, e.clientX, e.clientY));
  setInteractive(hot);
});
document.addEventListener('mouseleave', () => {
  root.classList.remove('top-near');
  bb8El.classList.remove('hot');
  if (!dragging && !resizing && !volumeActive && !seekingBar) setInteractive(false);
});

let bb8TapTimer: number | null = null;
function tapBb8() {
  bb8El.classList.remove('tap');
  void bb8El.offsetWidth;
  bb8El.classList.add('tap');
  if (bb8TapTimer !== null) clearTimeout(bb8TapTimer);
  bb8TapTimer = window.setTimeout(() => {
    bb8TapTimer = null;
    bb8El.classList.remove('tap');
  }, 480);
}
let suppressBb8Click = false;
bb8El.addEventListener('click', () => {
  if (suppressBb8Click) return;
  api.playPause();
  tapBb8();
});

// ---------- 进度条拖动 ----------
function barTarget(e: PointerEvent): number {
  const r = barTrackEl.getBoundingClientRect();
  const f = r.width > 0 ? (e.clientX - r.left) / r.width : 0;
  return Math.min(Math.max(f, 0), 1) * durMs;
}

barEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !(durMs > 0)) return;
  e.preventDefault();
  e.stopPropagation();
  seekingBar = true;
  setInteractive(true);
  try { barEl.setPointerCapture(e.pointerId); } catch {}
  barEl.classList.add('seeking');
  seekPos = barTarget(e);
  setProgress(seekPos / durMs);
  renderFrame(performance.now());
});

barEl.addEventListener('pointermove', (e) => {
  if (!seekingBar) return;
  seekPos = barTarget(e);
  renderFrame(performance.now());
});

function endBarSeek() {
  if (!seekingBar) return;
  seekingBar = false;
  barEl.classList.remove('seeking');
  const target = seekPos ?? clock.positionAt(performance.now());
  seekPos = null;
  const now = performance.now();
  clock.seekTo(target, now);
  holdPos = target;
  holdUntil = now + 800;
  api.seek(Math.round(target));
  if (durMs > 0) setProgress(target / durMs);
  renderFrame(now);
  if (!loopOn) renderOnce();
}
barEl.addEventListener('pointerup', endBarSeek);
barEl.addEventListener('pointercancel', endBarSeek);

// ---------- 拖动窗口：顶部小标识 / 按住 BB8 ----------
interface DragState { mode: 'bb8' | 'top'; id: number; sx: number; sy: number; lx: number; ly: number; started: boolean; moved: boolean }
let drag: DragState | null = null;
let moveX = 0, moveY = 0, moveRaf = 0;

function queueMove(dx: number, dy: number) {
  moveX += dx; moveY += dy;
  if (moveRaf) return;
  moveRaf = requestAnimationFrame(flushMove);
}

function flushMove() {
  if (moveRaf) { cancelAnimationFrame(moveRaf); moveRaf = 0; }
  const x = moveX, y = moveY;
  moveX = 0; moveY = 0;
  if (x || y) api.moveWindow(x, y);
}

function beginDrag(e: PointerEvent, mode: 'bb8' | 'top', el: HTMLElement) {
  if (e.button !== 0) return;
  setInteractive(true);
  dragging = true;
  api.startMove();
  drag = {
    mode, id: e.pointerId,
    sx: e.screenX, sy: e.screenY, lx: e.screenX, ly: e.screenY,
    started: mode === 'top', moved: false,
  };
  try { el.setPointerCapture(e.pointerId); } catch {}
  if (mode === 'top') el.classList.add('dragging');
  e.preventDefault();
}

function moveDrag(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  const total = Math.hypot(e.screenX - drag.sx, e.screenY - drag.sy);
  if (!drag.started && total > 3) drag.started = true;
  if (!drag.started) return;
  const dx = e.screenX - drag.lx;
  const dy = e.screenY - drag.ly;
  drag.lx = e.screenX;
  drag.ly = e.screenY;
  if (dx || dy) { drag.moved = true; queueMove(dx, dy); }
  e.preventDefault();
}

function endDrag(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  const wasBb8 = drag.mode === 'bb8';
  const didMove = drag.started || drag.moved;
  const el = e.currentTarget as HTMLElement;
  try { el.releasePointerCapture(e.pointerId); } catch {}
  el.classList.remove('dragging');
  drag = null;
  dragging = false;
  if (didMove) {
    flushMove();
    api.endMove();
    if (wasBb8) {
      suppressBb8Click = true;
      window.setTimeout(() => { suppressBb8Click = false; }, 60);
    }
  }
}

for (const [el, mode] of [[bb8El, 'bb8'], [dragTopEl, 'top']] as const) {
  el.addEventListener('pointerdown', (e) => beginDrag(e, mode, el));
  el.addEventListener('pointermove', moveDrag);
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);
}

// 编辑态用自定义拖动代替 -webkit-app-region：原生拖拽区会吞掉卡片内所有指针事件，
// 导致右下角缩放和控制条失效。
stageEl.addEventListener('pointerdown', (e) => {
  if (!root.classList.contains('edit')) return;
  const t = e.target as Element | null;
  if (t?.closest('#bar, #resize, #controls, #queue, button, input, select, a')) return;
  beginDrag(e, 'top', stageEl);
});
stageEl.addEventListener('pointermove', moveDrag);
stageEl.addEventListener('pointerup', endDrag);
stageEl.addEventListener('pointercancel', endDrag);

// ---------- 右下角缩放：保持左上角不动，仅改变宽高 ----------
let rszSX = 0, rszSY = 0, rszX = 0, rszY = 0, rszRaf = 0;

function flushResize() {
  rszRaf = 0;
  api.resizeBR(rszX, rszY);
}

resizeEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  resizing = true;
  setInteractive(true);
  rszSX = e.screenX; rszSY = e.screenY; rszX = 0; rszY = 0;
  api.startResizeBR();
  resizeEl.setPointerCapture(e.pointerId);
  e.preventDefault();
});
resizeEl.addEventListener('pointermove', (e) => {
  if (!resizing) return;
  rszX = e.screenX - rszSX;
  rszY = e.screenY - rszSY;
  if (!rszRaf) rszRaf = requestAnimationFrame(flushResize);
});
const endResize = (e: PointerEvent) => {
  if (!resizing) return;
  resizing = false;
  if (rszRaf) {
    cancelAnimationFrame(rszRaf);
    rszRaf = 0;
    api.resizeBR(rszX, rszY);
  }
  api.endResizeBR();
  try { resizeEl.releasePointerCapture(e.pointerId); } catch {}
};
resizeEl.addEventListener('pointerup', endResize);
resizeEl.addEventListener('pointercancel', endResize);

// ---------- 控制条 ----------
let muted = false;
prevBtn.addEventListener('click', () => api.transport('previous'));
nextBtn.addEventListener('click', () => api.transport('next'));
muteBtn.addEventListener('click', () => {
  muted = !muted;
  api.setMuted(muted);
  syncMute();
});
volumeEl.addEventListener('pointerdown', () => {
  volumeActive = true;
  setInteractive(true);
});
window.addEventListener('pointerup', () => {
  volumeActive = false;
});
volumeEl.addEventListener('input', () => {
  const v = Number(volumeEl.value);
  if (Number.isFinite(v)) api.setVolume(v / 100);
});

function syncMute() {
  muteBtn.classList.toggle('muted', muted);
  muteBtn.dataset.tip = muted ? '取消静音' : '静音';
}

const trackHistory: Track[] = [];
function updatePrevTip() {
  const p = trackHistory[trackHistory.length - 1];
  prevBtn.dataset.tip = p
    ? `上一首 · ${p.title}${p.artist ? ` — ${p.artist}` : ''}`
    : '上一首';
}
updatePrevTip();

// ---------- 可选 Spotify：循环 / 随机 / 队列 ----------
let spotify: SpotifyUiState = {
  connected: false, shuffle: false, repeat: 'off', isPlaying: false,
  track: null, queue: EMPTY_QUEUE,
};
let lastSpotifyError = '';
let toastTimer = 0;

function showToast(text: string) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  requestAnimationFrame(() => toastEl.classList.add('show'));
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove('show');
    window.setTimeout(() => { toastEl.hidden = true; }, 220);
  }, 3200);
}

function setSpotifyMsg(text: string, error = false) {
  spotifyMsgEl.textContent = text;
  spotifyMsgEl.classList.toggle('error', error);
}

function updateNextTip() {
  const n = spotify.queue.upcoming[0];
  nextBtn.dataset.tip = n
    ? `下一首 · ${n.title}${n.artist ? ` — ${n.artist}` : ''}`
    : '下一首';
}

async function playQueueItem(title: string, uri: string) {
  const r = await api.spotifyPlay(uri);
  if (r.ok) showToast(`正在播放 · ${title}`);
  else showToast(r.premium ? '切歌需要 Spotify Premium' : (r.error || '切歌失败'));
}

function renderQueue() {
  if (!root.classList.contains('tall')) return;
  queueListEl.textContent = '';
  if (!spotify.connected) {
    const d = document.createElement('div');
    d.className = 'q-empty';
    d.textContent = '连接 Spotify 后显示播放队列';
    queueListEl.append(d);
    return;
  }
  const current = spotify.queue.current || spotify.track;
  const rows: { title: string; artist: string; uri: string; now: boolean }[] = [];
  if (current) rows.push({ title: current.title, artist: current.artist, uri: current.uri, now: true });
  for (const t of spotify.queue.upcoming.slice(0, 40)) {
    rows.push({ title: t.title, artist: t.artist, uri: t.uri, now: false });
  }
  if (!rows.length) {
    const d = document.createElement('div');
    d.className = 'q-empty';
    d.textContent = '队列为空';
    queueListEl.append(d);
    return;
  }
  for (const row of rows) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `q-item${row.now ? ' now' : ''}`;
    item.title = row.now ? '正在播放（点击从头播放）' : `点击播放 · ${row.title}`;
    if (!row.uri) item.disabled = true;
    else item.addEventListener('click', () => { void playQueueItem(row.title, row.uri); });
    const name = document.createElement('span');
    name.className = 'q-name';
    name.textContent = row.title;
    const artist = document.createElement('span');
    artist.className = 'q-artist';
    artist.textContent = row.artist;
    item.append(name, artist);
    queueListEl.append(item);
  }
}

function applySpotifyState(s: SpotifyUiState) {
  const wasConnected = spotify.connected;
  spotify = {
    ...spotify,
    ...s,
    queue: s.queue ?? spotify.queue ?? EMPTY_QUEUE,
  };
  const on = spotify.connected;
  modeCtrl.hidden = !on;
  shuffleBtn.classList.toggle('on', spotify.shuffle);
  shuffleBtn.dataset.tip = spotify.shuffle ? '随机播放：开' : '随机播放：关';
  repeatBtn.classList.toggle('on', spotify.repeat !== 'off');
  repeatBtn.dataset.tip = repeatLabel(spotify.repeat);
  spotifyBtn.classList.toggle('connected', on);
  spotifyBtn.title = on ? 'Spotify 已连接（可选）' : '连接 Spotify（可选）';
  updateNextTip();
  renderQueue();
  if (!wasConnected && on) {
    setSpotifyMsg('已连接。循环 / 随机与队列已启用。');
    showToast('Spotify 已连接');
  }
  if (wasConnected && !on) {
    setSpotifyMsg('已断开 Spotify。');
    showToast('Spotify 已断开');
  }
  if (s.error && s.error !== lastSpotifyError) {
    lastSpotifyError = s.error;
    showToast(s.error);
    setSpotifyMsg(s.error, true);
  } else if (!s.error) {
    lastSpotifyError = '';
  }
}

function openSpotifyModal() {
  spotifyModal.hidden = false;
  spotifyClientEl.focus();
  setSpotifyMsg(spotify.connected ? '当前已连接。重新授权会覆盖旧令牌。' : '');
}

spotifyBtn.addEventListener('click', openSpotifyModal);
spotifyClose.addEventListener('click', () => { spotifyModal.hidden = true; });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !spotifyModal.hidden) spotifyModal.hidden = true;
});
spotifyModal.addEventListener('pointerdown', (e) => {
  if (e.target === spotifyModal) spotifyModal.hidden = true;
});

spotifyConnectBtn.addEventListener('click', async () => {
  const id = spotifyClientEl.value.trim();
  if (!id) { setSpotifyMsg('请先填写 Client ID。', true); return; }
  spotifyConnectBtn.disabled = true;
  setSpotifyMsg('已打开浏览器，请在页面中完成授权…');
  try {
    const r = await api.spotifyConnect(id);
    if (!r.ok) setSpotifyMsg(r.error || '启动授权失败', true);
  } catch (e) {
    setSpotifyMsg(String((e as Error)?.message ?? e), true);
  } finally {
    spotifyConnectBtn.disabled = false;
  }
});
spotifyClientEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') spotifyConnectBtn.click();
});

spotifyDisconnectBtn.addEventListener('click', () => {
  api.spotifyDisconnect();
});

shuffleBtn.addEventListener('click', async () => {
  if (!spotify.connected) return;
  const r = await api.spotifyShuffle(!spotify.shuffle);
  if (!r.ok) showToast(r.premium ? '循环 / 随机需要 Spotify Premium' : (r.error || '切换随机失败'));
});
repeatBtn.addEventListener('click', async () => {
  if (!spotify.connected) return;
  const r = await api.spotifyRepeat(nextRepeat(spotify.repeat));
  if (!r.ok) showToast(r.premium ? '循环 / 随机需要 Spotify Premium' : (r.error || '切换循环失败'));
});

api.onSpotify(applySpotifyState);
api.spotifyStatus().then((st) => {
  spotifyRedirectEl.textContent = st.redirectUri;
  spotifyClientEl.value = st.clientId || '';
  if (st.state) applySpotifyState(st.state);
  else applySpotifyState({ ...spotify, connected: st.connected });
}).catch((e) => report(`spotify status failed ${e?.message ?? e}`));

// ---------- 事件 ----------
api.onTrack((t) => {
  if (lastTrack && lastTrack.gen !== t.gen) {
    trackHistory.push(lastTrack);
    if (trackHistory.length > 30) trackHistory.shift();
    updatePrevTip();
  }
  gen = t.gen;
  doc = null;
  displayable = [];
  activeIndex = -2;
  bounds = [];
  durMs = t.durMs;
  seekPos = null;
  holdPos = null;
  seekingBar = false;
  barEl.classList.remove('seeking');
  lastTrack = t;
  showTitle(t.title);
  report(`track gen=${t.gen} ${t.artist} — ${t.title}`);
  if (themeEl.value === 'auto') updateAutoTheme();
});

api.onLyric(({ gen: g, doc: d }) => {
  if (g !== gen) return;
  doc = d;
  displayable = d.lines.filter((l) => l.text !== '');
  bounds = [];
  applyTrackOffset(d.trackKey);
  if (!loopOn) renderOnce();
});

api.onMissing(({ gen: g, reason, willRetry }) => {
  if (g !== gen) return;
  doc = null;
  displayable = [];
  showTitle(lastTitle, missingHint(reason, willRetry === true));
  report(`lyric missing gen=${g} reason=${reason}${willRetry ? ' retrying' : ''}`);
});

let lastStatus = '';
api.onTick((t) => {
  if (t.gen !== gen) return;
  durMs = t.durMs;
  if (!volumeActive && typeof t.appVolume === 'number') {
    volumeEl.value = String(Math.round(Math.min(1, Math.max(0, t.appVolume)) * 100));
  }
  if (typeof t.appMuted === 'boolean') {
    muted = t.appMuted;
    syncMute();
  }
  if (typeof t.canSkipPrev === 'boolean') prevBtn.disabled = !t.canSkipPrev;
  if (typeof t.canSkipNext === 'boolean') nextBtn.disabled = !t.canSkipNext;
  const st = String(t.status);
  const playing = st === 'PLAYING' || st === 'CHANGING_TRACK';
  bb8El.classList.toggle('playing', playing);
  bb8El.classList.toggle('paused', st === 'PAUSED' || st === 'STOPPED');
  if (lastStatus && lastStatus !== st && (st === 'PLAYING' || st === 'PAUSED' || st === 'STOPPED')) tapBb8();
  lastStatus = st;
  if (holdPos !== null) {
    const now = performance.now();
    if (now >= holdUntil) holdPos = null;
    else if (Math.abs(t.posMs - holdPos) > 2_500) {
      // 源端还没跟上 seek：先忽略位置更新，避免播放头被旧样本拉回。
      isPlaying = playing;
      syncLoop();
      if (!loopOn) renderOnce();
      return;
    } else {
      holdPos = null;
    }
  }
  clock.ingest({
    gen: t.gen,
    status: t.status,
    posMs: t.posMs,
    durMs: t.durMs,
    tMs: performance.now(),
  });
  isPlaying = playing;
  syncLoop();
  if (!loopOn) renderOnce();
});

api.onMode((d) => setModeClass(d.mode));

api.onVisibility((d) => {
  overlayHidden = !d.visible;
  root.classList.toggle('hidden', overlayHidden);
  fx.setActive(!overlayHidden);
  syncLoop();
  if (!overlayHidden) renderOnce();
});

api.getSettings().then((s) => {
  const themeId = getTheme(s.theme).id;
  themeEl.value = themeId;
  accentOverride = s.color || '';
  boxOverride = s.boxColor || '';
  textOpacityEl.value = String(s.textOpacity);
  bgOpacityEl.value = String(s.bgOpacity);
  radiusEl.value = String(s.radius);
  fontSizeEl.value = String(s.fontSize);
  lyricOffsets = s.lyricOffsets || {};
  applyTrackOffset(doc?.trackKey);
  const fxId = normalizeFxFor(s.effect, themeId);
  rebuildEffectOptions(themeId, fxId);
  currentFx = fxId;
  fx.setEffect(fxId);
  showFrame = s.showFrame !== false;
  applyFrame();
  refreshTheme();
  setModeClass(s.mode);
  if (themeEl.value === 'auto') updateAutoTheme();
}).catch((e) => report(`getSettings failed ${e?.message ?? e}`));

report('renderer ready');
api.ready();
