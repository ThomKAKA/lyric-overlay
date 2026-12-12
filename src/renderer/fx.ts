// Canvas 动效引擎：11 种自然动效，颜色取自当前主题。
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
  private static readonly SLOW: ReadonlySet<FxId> = new Set(['flow', 'aurora', 'breath', 'mist', 'sheen', 'stripes']);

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
    c.globalAlpha = this.pal.alpha;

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
      default:
        break;
    }
    c.restore();
  }
}
