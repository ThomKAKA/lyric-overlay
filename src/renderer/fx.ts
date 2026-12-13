// Canvas 动效引擎：11 种通用动效 + 每个主题 1 种专属动效，颜色取自当前主题。
import type { FxId } from '../shared/fx.ts';

export interface FxPalette {
  a: string;
  b: string;
  c: string;
  alpha: number;
}

interface Part {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  ph: number;
  s: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class FxCanvas {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private effect: FxId = 'none';
  private pal: FxPalette = { a: 'rgba(255,255,255,.5)', b: 'rgba(255,255,255,.32)', c: 'rgba(255,255,255,.2)', alpha: 0.55 };
  private t = 0;
  private last = 0;
  private parts: Part[] = [];
  private rings: { r: number; a: number }[] = [];
  private lastRing = 0;
  private raf = 0;
  private active = true;
  private minDt = 0.031;
  // 慢速渐变类动效 30fps 足够顺滑；粒子类保持 60fps。
  private static readonly SLOW: ReadonlySet<FxId> = new Set([
    'flow', 'aurora', 'breath', 'mist', 'sheen', 'stripes',
    'craters', 'veils', 'gyre', 'bands', 'spotlight', 'softlight', 'lilies', 'rays', 'field',
  ]);

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    this.schedule();
  }

  setEffect(id: FxId) {
    if (id === this.effect) return;
    this.effect = id;
    this.minDt = FxCanvas.SLOW.has(id) ? 0.031 : 0.014;
    this.reset();
    this.schedule();
  }

  /** 窗口隐藏时彻底停表，显示时恢复（避免不可见时继续绘制）。 */
  setActive(on: boolean) {
    if (on === this.active) return;
    this.active = on;
    if (on) {
      this.last = 0;
      this.schedule();
    } else if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private schedule() {
    if (!this.raf && this.active && this.effect !== 'none') {
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  setPalette(p: FxPalette) {
    this.pal = p;
  }

  /** 整屏柔和光斑：径向渐变铺满画布。 */
  private wash(x: number, y: number, r: number, color: string, alpha: number) {
    const c = this.ctx;
    const g = c.createRadialGradient(x, y, 0, x, y, Math.max(1, r));
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.globalAlpha = alpha;
    c.fillRect(0, 0, this.w, this.h);
  }

  /** 局部光点：只填充圆域，适合萤火/流光点。 */
  private glow(x: number, y: number, r: number, color: string, alpha: number) {
    const c = this.ctx;
    const g = c.createRadialGradient(x, y, 0, x, y, Math.max(1, r));
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.globalAlpha = alpha;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }

  /** 全宽正弦波浪带：云纱、风暴带、花浪共用。 */
  private wave(y: number, amp: number, freq: number, phase: number, thickness: number, color: string, alpha: number) {
    const c = this.ctx;
    const w = this.w;
    c.beginPath();
    c.moveTo(0, y + Math.sin(phase) * amp);
    for (let x = 12; x <= w; x += 12) c.lineTo(x, y + Math.sin(x * freq + phase) * amp);
    for (let x = w; x >= 0; x -= 12) c.lineTo(x, y + thickness + Math.sin(x * freq + phase) * amp);
    c.closePath();
    c.fillStyle = color;
    c.globalAlpha = alpha;
    c.fill();
  }

  /** 旋转椭圆弧：洋流、光环、冰环、莲池水波共用。 */
  private ring(cx: number, cy: number, rx: number, ry: number, rot: number, start: number, span: number, color: string, lw: number, alpha: number) {
    const c = this.ctx;
    c.save();
    c.translate(cx, cy);
    c.rotate(rot);
    c.beginPath();
    c.ellipse(0, 0, Math.max(1, rx), Math.max(1, ry), 0, start, start + span);
    c.strokeStyle = color;
    c.lineWidth = lw;
    c.globalAlpha = alpha;
    c.stroke();
    c.restore();
  }

  resize() {
    // 动效是柔和渐变/粒子，1x 内部分辨率视觉上几乎无差，却省下大量像素填充。
    const dpr = 1;
    const w = Math.max(1, Math.round(this.canvas.clientWidth));
    const h = Math.max(1, Math.round(this.canvas.clientHeight));
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.reset();
  }

  private reset() {
    this.rings = [];
    this.lastRing = 0;
    const w = this.w;
    const h = this.h;
    const make = (n: number, fn: () => Part) => Array.from({ length: n }, fn);
    switch (this.effect) {
      case 'stars':
        this.parts = make(70, () => ({ x: rand(0, w), y: rand(0, h), vx: 0, vy: rand(6, 20), r: rand(0.9, 2.4), ph: rand(0, 6.28), s: Math.random() }));
        break;
      case 'rain':
        this.parts = make(52, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(-70, -30), vy: rand(140, 300), r: rand(8, 22), ph: 0, s: Math.random() }));
        break;
      case 'bokeh':
        this.parts = make(13, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(-6, 6), vy: rand(-5, 5), r: rand(14, 44), ph: rand(0, 6.28), s: Math.random() }));
        break;
      case 'petals':
        this.parts = make(18, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(-8, 8), vy: rand(16, 40), r: rand(3, 7), ph: rand(0, 6.28), s: Math.random() }));
        break;
      case 'craters':
        this.parts = make(20, () => ({ x: rand(0, w), y: rand(0, h), vx: 0, vy: 0, r: rand(6, 24), ph: 0, s: Math.random() }));
        break;
      case 'dust':
        this.parts = make(90, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(60, 190), vy: rand(-16, 16), r: rand(0.6, 2.2), ph: 0, s: Math.random() }));
        break;
      case 'icehalo':
        this.parts = make(12, () => ({ x: rand(0, w), y: rand(0, h), vx: 0, vy: 0, r: rand(0.8, 1.6), ph: 0, s: Math.random() }));
        break;
      case 'fireflies':
        this.parts = make(18, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(-8, 8), vy: rand(-8, 8), r: rand(1.2, 2.4), ph: rand(0, 6.28), s: Math.random() }));
        break;
      case 'lilies':
        this.parts = make(6, () => ({ x: rand(w * 0.1, w * 0.9), y: rand(h * 0.45, h * 0.9), vx: 0, vy: 0, r: rand(10, 22), ph: rand(0, 6.28), s: Math.random() }));
        break;
      case 'rays':
        this.parts = make(14, () => ({ x: 0, y: 0, vx: 0, vy: 0, r: 0, ph: rand(0, 6.28), s: Math.random() }));
        break;
      case 'field':
        this.parts = make(24, () => ({ x: rand(0, w), y: rand(h * 0.55, h * 0.95), vx: 0, vy: 0, r: rand(2.5, 4.5), ph: rand(0, 6.28), s: Math.random() }));
        break;
      case 'breeze':
        this.parts = make(34, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(40, 110), vy: 0, r: rand(10, 26), ph: rand(0, 6.28), s: Math.random() }));
        break;
      default:
        this.parts = [];
    }
    this.ctx.clearRect(0, 0, w, h);
  }

  private loop = (ts: number) => {
    this.raf = 0;
    if (!this.active || this.effect === 'none') return;
    const dt = (ts - this.last) / 1000;
    if (dt < this.minDt) { this.schedule(); return; }
    this.last = ts;
    const step = Math.min(0.05, dt);
    this.t += step;
    this.draw(step);
    this.schedule();
  };

  private draw(dt: number) {
    const c = this.ctx;
    const { w, h } = this;
    if (w <= 1 || h <= 1) return;
    c.clearRect(0, 0, w, h);
    c.save();
    const al = this.pal.alpha;
    c.globalAlpha = al;

    switch (this.effect) {
      case 'flow': {
        for (let i = 0; i < 3; i++) {
          const cx = w * (0.5 + 0.34 * Math.sin(this.t * 0.12 + i * 2.1));
          const cy = h * (0.5 + 0.28 * Math.cos(this.t * 0.1 + i * 1.7));
          const r = Math.max(w, h) * (0.42 + 0.08 * Math.sin(this.t * 0.2 + i));
          const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
          g.addColorStop(0, [this.pal.a, this.pal.b, this.pal.c][i]);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g;
          c.fillRect(0, 0, w, h);
        }
        break;
      }
      case 'ripple': {
        this.lastRing += dt;
        if (this.lastRing > 1.1) { this.lastRing = 0; this.rings.push({ r: 0, a: 1 }); }
        this.rings = this.rings.filter((r) => r.a > 0.02);
        for (const ring of this.rings) {
          ring.r += Math.max(w, h) * 0.24 * dt;
          ring.a -= dt * 0.42;
          c.globalAlpha = this.pal.alpha * Math.max(0, ring.a);
          c.beginPath();
          c.arc(w / 2, h * 0.56, ring.r, 0, Math.PI * 2);
          c.strokeStyle = this.pal.a;
          c.lineWidth = 2;
          c.stroke();
        }
        break;
      }
      case 'stars': {
        for (const p of this.parts) {
          p.y -= p.vy * dt;
          p.x += Math.sin(this.t * 0.6 + p.ph) * 6 * dt;
          if (p.y < -4) { p.y = h + 4; p.x = rand(0, w); }
          const tw = 0.3 + 0.7 * Math.abs(Math.sin(this.t * 1.6 + p.ph));
          c.globalAlpha = this.pal.alpha * tw;
          c.fillStyle = p.s > 0.5 ? this.pal.a : this.pal.b;
          c.beginPath();
          c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }
      case 'aurora': {
        const cols = [this.pal.a, this.pal.b, this.pal.c];
        for (let i = 0; i < 3; i++) {
          c.beginPath();
          c.moveTo(0, h);
          for (let x = 0; x <= w; x += 16) {
            const y = h * (0.34 + i * 0.13) + Math.sin(x * 0.006 + this.t * 0.6 + i * 1.6) * h * 0.2;
            c.lineTo(x, y);
          }
          c.lineTo(w, h);
          c.closePath();
          const g = c.createLinearGradient(0, h * 0.18, 0, h);
          g.addColorStop(0, cols[i]);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g;
          c.globalAlpha = this.pal.alpha * 0.7;
          c.fill();
        }
        break;
      }
      case 'breath': {
        const k = 0.5 + 0.5 * Math.sin(this.t * 0.5);
        const r = Math.max(w, h) * (0.35 + 0.25 * k);
        const g = c.createRadialGradient(w / 2, h * 0.5, 0, w / 2, h * 0.5, r);
        g.addColorStop(0, this.pal.a);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalAlpha = this.pal.alpha * (0.45 + 0.55 * k);
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        break;
      }
      case 'rain': {
        c.strokeStyle = this.pal.b;
        c.lineWidth = 1.2;
        for (const p of this.parts) {
          p.y += p.vy * dt;
          p.x += p.vx * dt;
          if (p.y > h + 24) { p.y = -24; p.x = rand(0, w + 40); }
          if (p.x < -24) p.x += w + 48;
          c.globalAlpha = this.pal.alpha * (0.35 + 0.45 * p.s);
          c.beginPath();
          c.moveTo(p.x, p.y);
          c.lineTo(p.x - p.vx * 0.05, p.y - p.r);
          c.stroke();
        }
        break;
      }
      case 'bokeh': {
        for (const p of this.parts) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.x < -p.r) p.x = w + p.r;
          if (p.x > w + p.r) p.x = -p.r;
          if (p.y < -p.r) p.y = h + p.r;
          if (p.y > h + p.r) p.y = -p.r;
          const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
          g.addColorStop(0, p.s > 0.5 ? this.pal.a : this.pal.c);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g;
          c.beginPath();
          c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }
      case 'stripes': {
        const gap = 26;
        const off = (this.t * 18) % gap;
        c.strokeStyle = this.pal.b;
        c.lineWidth = 2;
        c.globalAlpha = this.pal.alpha * 0.65;
        for (let x = -h; x < w + h; x += gap) {
          const sx = x + off;
          c.beginPath();
          c.moveTo(sx, 0);
          c.lineTo(sx - h, h);
          c.stroke();
        }
        break;
      }
      case 'petals': {
        for (const p of this.parts) {
          p.ph += dt * 0.7;
          p.y += p.vy * dt;
          p.x += Math.sin(this.t * 1.2 + p.ph) * 14 * dt + p.vx * dt;
          if (p.y > h + 12) { p.y = -12; p.x = rand(0, w); }
          if (p.x < -12) p.x = w + 12;
          if (p.x > w + 12) p.x = -12;
          c.save();
          c.translate(p.x, p.y);
          c.rotate(Math.sin(p.ph) * 0.9);
          c.fillStyle = p.s > 0.5 ? this.pal.a : this.pal.b;
          c.beginPath();
          c.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        break;
      }
      case 'sheen': {
        const period = 7;
        const k = (this.t % period) / period;
        const bw = Math.max(120, w * 0.22);
        const x = -bw + (w + 2 * bw) * k;
        const skew = h * 0.45;
        c.beginPath();
        c.moveTo(x, h);
        c.lineTo(x + bw, h);
        c.lineTo(x + bw - skew, 0);
        c.lineTo(x - skew, 0);
        c.closePath();
        const g = c.createLinearGradient(x, 0, x + bw, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, this.pal.c);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.globalAlpha = this.pal.alpha * 0.9;
        c.fill();
        break;
      }
      case 'mist': {
        const cols = [this.pal.b, this.pal.c];
        for (let i = 0; i < 4; i++) {
          const speed = 8 + i * 6;
          const span = w + 400;
          const x = ((this.t * speed + i * 320) % span) - 200;
          const y = h * (0.3 + 0.15 * i);
          const r = Math.max(w, h) * (0.35 + 0.05 * i);
          const g = c.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, cols[i % 2]);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g;
          c.fillRect(0, 0, w, h);
        }
        break;
      }
      case 'craters': {
        for (const p of this.parts) {
          p.x -= (4 + 8 * p.s) * dt;
          if (p.x < -p.r) p.x = w + p.r;
          c.globalAlpha = al * (0.16 + 0.14 * p.s);
          c.fillStyle = this.pal.b;
          c.beginPath();
          c.ellipse(p.x, p.y, p.r, p.r * 0.62, 0, 0, Math.PI * 2);
          c.fill();
          c.globalAlpha = al * 0.3;
          c.strokeStyle = this.pal.a;
          c.lineWidth = 1.2;
          c.beginPath();
          c.ellipse(p.x - p.r * 0.18, p.y - p.r * 0.12, p.r * 0.8, p.r * 0.5, 0, 0, Math.PI * 2);
          c.stroke();
        }
        for (let i = 0; i < 12; i++) {
          const x = (i * 97.3) % w;
          const y = ((i * 53.7) % (h * 0.9)) + h * 0.05;
          c.globalAlpha = al * (0.15 + 0.25 * Math.abs(Math.sin(this.t * 1.3 + i)));
          c.fillStyle = this.pal.c;
          c.beginPath();
          c.arc(x, y, 0.8 + (i % 3) * 0.4, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }
      case 'veils': {
        const cols = [this.pal.a, this.pal.b];
        for (let i = 0; i < 5; i++) {
          const y = h * (0.16 + 0.17 * i);
          this.wave(y, h * 0.035, 0.005, this.t * (0.25 + 0.07 * i) + i * 1.2, h * 0.16, cols[i % 2], al * (0.1 + 0.02 * i));
        }
        break;
      }
      case 'gyre': {
        const m = Math.max(w, h);
        const cols = [this.pal.a, this.pal.b, this.pal.c];
        const cx = w * 0.5 + w * 0.05 * Math.sin(this.t * 0.08);
        const cy = h * 0.55;
        for (let i = 0; i < 3; i++) {
          const rx = m * (0.18 + 0.11 * i);
          this.ring(cx, cy, rx, rx * 0.5, -0.22 + 0.05 * i, this.t * (0.18 - 0.04 * i) + i * 2.1, 3.6 - 0.5 * i, cols[i], 2 - 0.4 * i, al * (0.22 - 0.05 * i));
        }
        for (let i = 0; i < 3; i++) {
          const x = ((this.t * 10 + i * 180) % (w + 400)) - 200;
          const y = h * (0.3 + 0.15 * i);
          c.globalAlpha = al * 0.14;
          c.fillStyle = this.pal.c;
          c.beginPath();
          c.ellipse(x, y, m * 0.2, m * 0.03, 0, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }
      case 'dust': {
        for (const p of this.parts) {
          p.x += p.vx * dt;
          p.y += p.vy * dt + Math.sin(this.t * 1.4 + 6 * p.s) * 10 * dt;
          if (p.x > w + 4) p.x = -4;
          if (p.y < -4) p.y = h + 4;
          if (p.y > h + 4) p.y = -4;
          c.globalAlpha = al * (0.18 + 0.4 * p.s);
          c.fillStyle = p.s > 0.55 ? this.pal.a : this.pal.b;
          c.beginPath();
          c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          c.fill();
        }
        const gust = this.t % 7;
        if (gust < 1.2) {
          const bw = Math.max(80, w * 0.12);
          const x = -bw + (w + bw * 2) * (gust / 1.2);
          c.save();
          c.translate(x, 0);
          c.transform(1, 0, -0.5, 1, 0, 0);
          c.globalAlpha = al * 0.1;
          c.fillStyle = this.pal.a;
          c.fillRect(-bw / 2, h * 0.08, bw, h * 0.84);
          c.restore();
        }
        break;
      }
      case 'bands': {
        const cols = [this.pal.a, this.pal.b, this.pal.c];
        for (let i = 0; i < 7; i++) {
          this.wave(h * (0.1 + 0.115 * i), h * 0.01, 0.004, this.t * 0.12 + i * 0.9, h * 0.07, cols[i % 3], al * (0.12 + 0.015 * i));
        }
        const cx = w * 0.7 + 10 * Math.sin(this.t * 0.06);
        const cy = h * 0.64;
        const m = Math.max(w, h);
        this.glow(cx, cy, m * 0.085, this.pal.b, al * 0.3);
        this.ring(cx, cy, m * 0.05, m * 0.023, 0.3, this.t * 0.3, 2.4, this.pal.a, 1, al * 0.5);
        this.ring(cx, cy, m * 0.05, m * 0.023, 0.3, this.t * 0.3 + Math.PI, 2.4, this.pal.a, 1, al * 0.5);
        break;
      }
      case 'halo': {
        const m = Math.max(w, h);
        const cols = [this.pal.a, this.pal.b, this.pal.c];
        for (let i = 0; i < 3; i++) {
          this.ring(w / 2, h * 1.02, m * (0.52 + 0.15 * i), m * (0.52 + 0.15 * i) * (0.2 + 0.02 * i), -0.1, 0, Math.PI * 2, cols[i], 2.5 - 0.6 * i, al * (0.5 - 0.12 * i) * (1 + 0.03 * Math.sin(0.4 * this.t + i)));
        }
        for (let j = 0; j < 10; j++) {
          const theta = this.t * 0.25 + j * 0.628;
          const rx = m * 0.67;
          const x = w / 2 + Math.cos(theta) * rx;
          const y = h * 1.02 + Math.sin(theta) * rx * 0.22;
          this.glow(x, y, 5, this.pal.a, al * (0.5 + 0.4 * Math.sin(2 * this.t + j)));
        }
        break;
      }
      case 'icehalo': {
        const m = Math.max(w, h);
        const cx = w / 2;
        const cy = h * 0.48;
        this.ring(cx, cy, m * 0.28, m * 0.28 * 0.96, 1.15, 0, Math.PI * 2, this.pal.a, 1.2, al * 0.38);
        this.ring(cx, cy, m * 0.34, m * 0.34 * 0.96, 1.15, 0, Math.PI * 2, this.pal.c, 1, al * 0.22);
        for (const p of this.parts) {
          p.y += (8 + 10 * p.s) * dt;
          p.x += Math.sin(this.t + 6 * p.s) * 4 * dt;
          if (p.y > h + 4) { p.y = -4; p.x = rand(0, w); }
          c.globalAlpha = al * (0.3 + 0.4 * p.s);
          c.fillStyle = this.pal.c;
          c.beginPath();
          c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          c.fill();
        }
        const theta = -this.t * 0.55;
        const hx = cx + Math.cos(theta) * m * 0.28;
        const hy = cy + Math.sin(theta) * m * 0.28 * 0.96;
        this.glow(hx, hy, 10, this.pal.a, al * 0.5);
        c.globalAlpha = al * 0.9;
        c.fillStyle = this.pal.a;
        c.beginPath();
        c.arc(hx, hy, 1.8, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'vortex': {
        const m = Math.max(w, h);
        const cx = w * 0.52;
        const cy = h * 0.52;
        for (let k = 0; k < 4; k++) {
          c.beginPath();
          let first = true;
          for (let r = m * 0.03; r <= m * 0.34; r += m * 0.02) {
            const th = this.t * 0.4 + k * (Math.PI / 2) + r * 0.03;
            const x = cx + Math.cos(th) * r;
            const y = cy + Math.sin(th) * r * 0.72;
            if (first) { c.moveTo(x, y); first = false; } else c.lineTo(x, y);
          }
          c.strokeStyle = k < 2 ? this.pal.a : this.pal.c;
          c.lineWidth = 1.6;
          c.globalAlpha = al * (0.22 - 0.05 * k);
          c.stroke();
        }
        this.glow(cx + m * 0.07, cy - m * 0.03, m * 0.09, this.pal.b, al * 0.18);
        this.ring(cx + m * 0.07, cy - m * 0.03, m * 0.09, m * 0.065, 0.3, 0, Math.PI * 2, this.pal.c, 1, al * 0.35);
        break;
      }
      case 'spotlight': {
        const m = Math.max(w, h);
        this.wash(w * 0.5 + w * 0.16 * Math.sin(this.t * 0.16), h * (0.16 + 0.06 * Math.sin(this.t * 0.11)), m * 0.55, this.pal.a, al * 0.55);
        this.wash(w * 0.72, h * 0.52, m * 0.22, this.pal.c, al * 0.18);
        const g = c.createLinearGradient(0, h * 0.7, 0, h);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, this.pal.b);
        c.globalAlpha = al * 0.1;
        c.fillStyle = g;
        c.fillRect(0, h * 0.7, w, h * 0.3);
        break;
      }
      case 'softlight': {
        const m = Math.max(w, h);
        const cols = [this.pal.a, this.pal.b, this.pal.c];
        const boost = Math.min(1, al * 1.6);
        for (let i = 0; i < 3; i++) {
          const x = w * (0.3 + 0.2 * Math.sin(0.11 * this.t + 2 * i));
          const y = h * (0.45 + 0.22 * Math.cos(0.09 * this.t + 1.6 * i));
          this.wash(x, y, m * 0.3, cols[i], Math.min(1, boost * (0.7 - 0.15 * i)));
        }
        this.wash(w * 0.15, h * 0.1, m * 0.6, this.pal.c, Math.min(1, boost * 0.2));
        break;
      }
      case 'lilies': {
        const m = Math.max(w, h);
        this.lastRing += dt;
        if (this.lastRing > 2.6) {
          this.lastRing = 0;
          this.rings.push({ r: 0, a: 1 });
        }
        this.rings = this.rings.filter((r) => r.a > 0.02);
        for (const r of this.rings) {
          r.r += m * 0.16 * dt;
          r.a -= dt * 0.45;
          this.ring(w * 0.5, h * 0.62, r.r, r.r * 0.4, 0, 0, Math.PI * 2, this.pal.a, 1, al * Math.max(0, r.a));
        }
        for (const p of this.parts) {
          c.save();
          c.translate(p.x, p.y + Math.sin(this.t * 0.6 + p.ph) * 1.5);
          c.rotate(p.ph * 0.2);
          c.beginPath();
          c.arc(0, 0, p.r, 0.4, Math.PI * 2 - 0.4);
          c.lineTo(0, 0);
          c.closePath();
          c.fillStyle = this.pal.b;
          c.globalAlpha = al * 0.22;
          c.fill();
          c.restore();
        }
        for (let i = 0; i < 4; i++) {
          const x = ((this.t * 12 + (i * w) / 4) % (w + 40)) - 20;
          const y = h * 0.55 + Math.sin(this.t * 0.8 + i) * 8;
          c.globalAlpha = al * 0.25;
          c.fillStyle = this.pal.c;
          c.beginPath();
          c.ellipse(x, y, 3 + (i % 2), 1.8, 0.6, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }
      case 'rays': {
        const m = Math.max(w, h);
        const ox = w * 0.22;
        const oy = h * 1.02;
        for (let i = 0; i < this.parts.length; i++) {
          const p = this.parts[i];
          const ang = -1.25 + i * 0.09;
          const half = 0.018 + 0.012 * Math.sin(0.5 * this.t + p.ph);
          c.beginPath();
          c.moveTo(ox, oy);
          c.lineTo(ox + Math.cos(ang - half) * m * 1.2, oy + Math.sin(ang - half) * m * 1.2);
          c.lineTo(ox + Math.cos(ang + half) * m * 1.2, oy + Math.sin(ang + half) * m * 1.2);
          c.closePath();
          const ex = ox + Math.cos(ang) * m * 1.2;
          const ey = oy + Math.sin(ang) * m * 1.2;
          const g = c.createLinearGradient(ox, oy, ex, ey);
          g.addColorStop(0, this.pal.a);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g;
          c.globalAlpha = al * (0.12 + 0.08 * Math.sin(0.9 * this.t + i));
          c.fill();
        }
        this.glow(ox, oy, m * 0.07, this.pal.b, al * 0.35);
        c.strokeStyle = this.pal.b;
        c.lineWidth = 1.5;
        for (let i = 0; i < 3; i++) {
          const y = h * (0.86 + 0.03 * i);
          c.globalAlpha = al * 0.18;
          c.beginPath();
          c.moveTo(w * 0.1, y);
          c.bezierCurveTo(w * 0.35, y - 2, w * 0.65, y + 2, w * 0.9, y);
          c.stroke();
        }
        break;
      }
      case 'field': {
        const cols = [this.pal.b, this.pal.c];
        for (let i = 0; i < 3; i++) {
          this.wave(h * (0.66 + 0.12 * i), h * (0.02 + 0.012 * i), 0.008, this.t * (0.28 + 0.08 * i) + i, h * 0.12, cols[i % 2], al * 0.1);
        }
        for (const p of this.parts) {
          const sway = 5 * Math.sin(1 * this.t + p.ph);
          c.strokeStyle = this.pal.c;
          c.globalAlpha = al * 0.18;
          c.lineWidth = 1;
          c.beginPath();
          c.moveTo(p.x, p.y);
          c.lineTo(p.x + sway * 0.6, p.y + h * 0.05);
          c.stroke();
          c.fillStyle = p.s > 0.5 ? this.pal.a : this.pal.b;
          c.globalAlpha = al * 0.5;
          c.beginPath();
          c.ellipse(p.x + sway * 0.6, p.y + h * 0.05, p.r, p.r * 0.7, 0, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }
      case 'fireflies': {
        const m = Math.max(w, h);
        for (const p of this.parts) {
          p.x += (p.vx + Math.sin(0.7 * this.t + p.ph) * 3) * dt;
          p.y += (p.vy + Math.cos(0.5 * this.t + p.ph) * 2) * dt;
          if (p.x < -20) p.x = w + 20;
          if (p.x > w + 20) p.x = -20;
          if (p.y < -20) p.y = h + 20;
          if (p.y > h + 20) p.y = -20;
          const k = Math.abs(Math.sin(0.8 * this.t + p.ph));
          this.glow(p.x, p.y, p.r * 4, p.s > 0.5 ? this.pal.a : this.pal.b, al * (0.35 + 0.65 * k));
          c.globalAlpha = al * 0.8;
          c.fillStyle = this.pal.c;
          c.beginPath();
          c.arc(p.x, p.y, p.r * 0.6, 0, Math.PI * 2);
          c.fill();
        }
        this.wash(w * 0.18, h * 0.35, m * 0.22, this.pal.b, al * 0.1);
        this.wash(w * 0.82, h * 0.35, m * 0.22, this.pal.b, al * 0.1);
        break;
      }
      case 'breeze': {
        const m = Math.max(w, h);
        for (const p of this.parts) {
          p.x += (40 + 70 * p.s) * dt;
          if (p.x > w + 30) p.x = -30;
          const len = p.r * 2.2;
          const sway = 4 * Math.sin(1.5 * this.t + p.ph);
          c.beginPath();
          c.moveTo(p.x, p.y);
          c.quadraticCurveTo(p.x + len * 0.6, p.y - 6 + sway, p.x + len, p.y + 4);
          c.strokeStyle = this.pal.c;
          c.lineWidth = 1;
          c.globalAlpha = al * (0.16 + 0.14 * p.s);
          c.stroke();
        }
        for (let i = 0; i < 3; i++) {
          const x = ((this.t * (6 + 4 * i) + i * 300) % (w + 500)) - 250;
          this.wash(x, h * (0.22 + 0.18 * i), m * 0.3, this.pal.c, al * 0.12);
        }
        break;
      }
      default:
        break;
    }
    c.restore();
  }
}
