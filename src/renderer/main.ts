import { PlaybackClock } from './clock.ts';
import { FxCanvas } from './fx.ts';
import { FX_LIST, normalizeFx, type FxId } from '../shared/fx.ts';
import { THEMES, getTheme, type Theme } from '../shared/themes.ts';
import type { LyricDoc, LyricLine } from '../shared/models.ts';

interface Tick { gen: number; status: any; posMs: number; durMs: number }
interface Track { gen: number; artist: string; title: string; album: string; durMs: number }
interface Settings { color: string; boxColor: string; radius: number; textOpacity: number; bgOpacity: number; fontSize: number; theme: string; effect: string; showFrame: boolean; mode: 'locked' | 'edit' }
type StylePatch = { color?: string; boxColor?: string; radius?: number; textOpacity?: number; bgOpacity?: number; fontSize?: number; theme?: string; effect?: string; showFrame?: boolean };

interface OverlayApi {
  onTick(cb: (t: Tick) => void): void;
  onTrack(cb: (t: Track) => void): void;
  onLyric(cb: (d: { gen: number; doc: LyricDoc }) => void): void;
  onMissing(cb: (d: { gen: number; reason: string }) => void): void;
  onMode(cb: (d: { mode: 'locked' | 'edit' }) => void): void;
  onVisibility(cb: (d: { visible: boolean }) => void): void;
  getSettings(): Promise<Settings>;
  setSettings(patch: StylePatch): void;
  setMode(mode: 'locked' | 'edit'): void;
  resizeTo(w: number, h: number): void;
  getCover(q: { title: string; artist: string; album?: string }): Promise<{ dataUrl: string } | null>;
  playPause(): void;
  setHover(hover: boolean): void;
  hide(): void;
  ready(): void;
  report(msg: string): void;
  quit(): void;
}
declare global { interface Window { overlay: OverlayApi } }

const api = window.overlay;
const root = document.getElementById('root')!;
const card = document.getElementById('card')!;
const lineEl = document.getElementById('line')!;
const dim = document.getElementById('dim')!;
const fill = document.getElementById('fill')!;
const nextEl = document.getElementById('next')!;
const barFill = document.getElementById('barFill') as HTMLElement;
const barEl = document.getElementById('bar')!;
const barHead = document.getElementById('barHead') as HTMLElement;
const colorEl = document.getElementById('color') as HTMLInputElement;
const boxColorEl = document.getElementById('boxColor') as HTMLInputElement;
const radiusEl = document.getElementById('radius') as HTMLInputElement;
const textOpacityEl = document.getElementById('textOpacity') as HTMLInputElement;
const bgOpacityEl = document.getElementById('bgOpacity') as HTMLInputElement;
const fontSizeEl = document.getElementById('fontSize') as HTMLInputElement;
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

for (const t of THEMES) {
  const o = document.createElement('option');
  o.value = t.id;
  o.textContent = t.name;
  themeEl.appendChild(o);
}
for (const f of FX_LIST) {
  const o = document.createElement('option');
  o.value = f.id;
  o.textContent = f.name;
  effectEl.appendChild(o);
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
  if (words && spans.length === words.length) {
    const b: { t: number; x: number }[] = [{ t: t0, x: 0 }];
    for (let i = 0; i < spans.length; i++) {
      const right = spans[i].offsetLeft + spans[i].offsetWidth;
      b.push({ t: words[i].t0, x: right });
    }
    bounds = b;
  } else {
    const w = spans[0] ? spans[0].offsetWidth : 0;
    bounds = [{ t: t0, x: 0 }, { t: t1, x: w }];
  }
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

function showTitle(title: string) {
  lastTitle = title;
  currentLine = null;
  dim.textContent = '';
  fill.textContent = '';
  const s = document.createElement('span');
  s.textContent = title ? `♪ ${title}` : '';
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
  if (title) pulse(lineEl);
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

function renderFrame(now: number) {
  if (!doc || !displayable.length) return;
  const pos = clock.positionAt(performance.now());
  if (durMs > 0) setProgress(pos / durMs);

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
  const naturalW = dim.scrollWidth || 0;
  const edit = root.classList.contains('edit');
  const availH = window.innerHeight - (edit ? 34 : 0) - 4;
  let f = Math.min(base, Math.max(11, availH / 2.85));
  if (naturalW > 0) {
    // 以歌词列实际宽度为准：左侧 BB-8 列已被布局排除，长句不会压到图标。
    const availW = Math.max(0, (textcolEl.clientWidth || window.innerWidth - 52) - 2);
    if (availW > 24) f = Math.min(f, base * (availW / naturalW));
  }
  f = Math.max(11, Math.min(base, f));
  r.setProperty('--font-size', `${f.toFixed(1)}px`);
  const padY = Math.min(16, Math.max(6, f * 0.36));
  const padX = Math.min(30, Math.max(14, f * 0.68));
  const gap = Math.min(8, Math.max(3, f * 0.18));
  r.setProperty('--card-pad-y', `${padY}px`);
  r.setProperty('--card-pad-x', `${padX}px`);
  r.setProperty('--card-gap', `${gap}px`);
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
  fitFont();
  if (currentLine) {
    const spans = Array.from(fill.querySelectorAll('span')) as HTMLElement[];
    measure(spans, currentLine.words, currentLine.t0, currentLine.t1);
  }
  fx.resize();
  barWidth = barEl.clientWidth;
  updateSize();
}

function updateSize() {
  sizeEl.textContent = `${window.innerWidth}×${window.innerHeight}px`;
}

let showFrame = true;
function applyFrame() {
  root.classList.toggle('no-frame', !showFrame);
  frameBtn.classList.toggle('on', showFrame);
}

function setModeClass(mode: 'locked' | 'edit') {
  root.classList.toggle('edit', mode === 'edit');
  root.classList.toggle('locked', mode !== 'edit');
  if (mode === 'edit') setBb8Hot(false);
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
  saveSoon({ theme: id, color: '', boxColor: '' });
  if (id === 'auto') updateAutoTheme();
});

// 动效切换时先淡出画布，再换效果淡入，避免生硬跳变。
let fxSwitch: number | null = null;
function setEffectSmooth(id: FxId) {
  if (fxSwitch !== null) { clearTimeout(fxSwitch); fxSwitch = null; }
  fxCanvas.classList.add('fading');
  fxSwitch = window.setTimeout(() => {
    fxSwitch = null;
    fx.setEffect(id);
    fxCanvas.classList.remove('fading');
  }, 200);
}

effectEl.addEventListener('change', () => {
  const id = normalizeFx(effectEl.value);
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

frameBtn.addEventListener('click', () => {
  showFrame = !showFrame;
  applyFrame();
  saveSoon({ showFrame });
});

doneEl.addEventListener('click', () => api.setMode('locked'));
hideEl.addEventListener('click', () => api.hide());

// ---------- BB-8：锁定态悬停时临时接管鼠标，点击切换播放 ----------
let bb8Hot = false;
function setBb8Hot(hot: boolean) {
  if (hot === bb8Hot) return;
  bb8Hot = hot;
  bb8El.classList.toggle('hot', hot);
  if (!root.classList.contains('edit')) api.setHover(hot);
}
document.addEventListener('mousemove', (e) => {
  if (root.classList.contains('edit')) return;
  const r = bb8El.getBoundingClientRect();
  setBb8Hot(
    e.clientX >= r.left - 5 && e.clientX <= r.right + 5 &&
    e.clientY >= r.top - 5 && e.clientY <= r.bottom + 5,
  );
});
document.addEventListener('mouseleave', () => setBb8Hot(false));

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
bb8El.addEventListener('click', () => {
  api.playPause();
  tapBb8();
});

// ---------- 右下角拖动缩放 ----------
let resizing = false;
let startX = 0, startY = 0, startW = 0, startH = 0;
resizeEl.addEventListener('pointerdown', (e) => {
  resizing = true;
  startX = e.screenX; startY = e.screenY;
  startW = window.innerWidth; startH = window.innerHeight;
  resizeEl.setPointerCapture(e.pointerId);
  e.preventDefault();
});
resizeEl.addEventListener('pointermove', (e) => {
  if (!resizing) return;
  const w = Math.max(400, Math.round(startW + (e.screenX - startX)));
  const h = Math.max(90, Math.round(startH + (e.screenY - startY)));
  api.resizeTo(w, h);
});
const endResize = (e: PointerEvent) => {
  if (!resizing) return;
  resizing = false;
  try { resizeEl.releasePointerCapture(e.pointerId); } catch {}
};
resizeEl.addEventListener('pointerup', endResize);
resizeEl.addEventListener('pointercancel', endResize);

window.addEventListener('resize', relayout);

// ---------- 事件 ----------
api.onTrack((t) => {
  gen = t.gen;
  doc = null;
  displayable = [];
  activeIndex = -2;
  bounds = [];
  durMs = t.durMs;
  lastTrack = t;
  showTitle(t.title);
  report(`track gen=${t.gen} ${t.artist} — ${t.title}`);
  if (themeEl.value === 'auto') updateAutoTheme();
});

api.onLyric(({ gen: g, doc: d }) => {
  if (g !== gen) return;
  doc = d;
  displayable = d.lines.filter((l) => l.text !== '');
  activeIndex = -2;
  bounds = [];
});

api.onMissing(({ gen: g, reason }) => {
  if (g !== gen) return;
  doc = null;
  displayable = [];
  showTitle(lastTitle);
  report(`lyric missing gen=${g} reason=${reason}`);
});

let lastStatus = '';
api.onTick((t) => {
  if (t.gen !== gen) return;
  durMs = t.durMs;
  const st = String(t.status);
  const playing = st === 'PLAYING' || st === 'CHANGING_TRACK';
  bb8El.classList.toggle('playing', playing);
  bb8El.classList.toggle('paused', st === 'PAUSED' || st === 'STOPPED');
  if (lastStatus && lastStatus !== st && (st === 'PLAYING' || st === 'PAUSED' || st === 'STOPPED')) tapBb8();
  lastStatus = st;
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
  themeEl.value = getTheme(s.theme).id;
  accentOverride = s.color || '';
  boxOverride = s.boxColor || '';
  textOpacityEl.value = String(s.textOpacity);
  bgOpacityEl.value = String(s.bgOpacity);
  radiusEl.value = String(s.radius);
  fontSizeEl.value = String(s.fontSize);
  effectEl.value = normalizeFx(s.effect);
  fx.setEffect(effectEl.value as FxId);
  showFrame = s.showFrame !== false;
  applyFrame();
  refreshTheme();
  setModeClass(s.mode);
  if (themeEl.value === 'auto') updateAutoTheme();
}).catch((e) => report(`getSettings failed ${e?.message ?? e}`));

report('renderer ready');
api.ready();
