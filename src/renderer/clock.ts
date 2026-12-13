export type ClockStatus = 'PLAYING' | 'PAUSED' | 'STOPPED' | 'CHANGING_TRACK' | 'UNKNOWN';

export interface ClockSample {
  gen: number;
  status: ClockStatus;
  posMs: number;
  durMs: number;
  /** 已换算到渲染进程单调时钟基准的毫秒时间戳。 */
  tMs: number;
  isAd?: boolean;
}

export interface ClockOptions {
  offsetMs?: number;
  /** M0b 实测：attach 后第 1 个 positionSmoothMs 样本是陈旧基线，默认丢弃前 2 个。 */
  skipInitialSamples?: number;
  snapMs?: number;
  backSnapMs?: number;
  fastBandMs?: number;
  slewFast?: number;
  slewSlow?: number;
  pausedDriftMs?: number;
}

const DEFAULTS = {
  offsetMs: 0,
  skipInitialSamples: 2,
  snapMs: 1200,
  backSnapMs: 400,
  fastBandMs: 120,
  slewFast: 0.12,
  slewSlow: 0.05,
  pausedDriftMs: 200,
};

export class PlaybackClock {
  #o: typeof DEFAULTS;
  #anchorPos = 0;
  #anchorT = 0;
  #rate = 0;
  #durMs = 0;
  #gen = 0;
  #seen = 0;
  #ready = false;
  #dim = false;
  #lastStatus: ClockStatus = 'UNKNOWN';
  #floor = -Infinity;

  constructor(opts: ClockOptions = {}) {
    this.#o = { ...DEFAULTS, ...opts };
  }

  get ready() { return this.#ready; }
  get gen() { return this.#gen; }
  get rate() { return this.#rate; }
  get dim() { return this.#dim; }

  ingest(s: ClockSample): void {
    if (this.#gen !== 0 && s.gen < this.#gen) return;

    this.#seen++;
    if (this.#seen <= this.#o.skipInitialSamples) return;

    this.#durMs = s.durMs;
    this.#dim = s.status === 'CHANGING_TRACK' || s.isAd === true;

    if (s.status === 'CHANGING_TRACK') {
      // 冻结在过渡时刻，不采纳源给的位置（实测可能是 0）。
      this.#anchorPos = this.#rawAt(s.tMs);
      this.#anchorT = s.tMs;
      this.#rate = 0;
      this.#lastStatus = s.status;
      this.#ready = true;
      return;
    }

    const isNewGen = s.gen !== this.#gen;
    if (isNewGen || s.status !== this.#lastStatus) {
      this.#hardAnchor(s);
      return;
    }

    if (this.#rate === 0) {
      // 暂停态：位置应冻结；只有源明显移动了播放头才静默重锚。
      if (Math.abs(s.posMs - this.#rawAt(s.tMs)) > this.#o.pausedDriftMs) this.#hardAnchor(s);
      return;
    }

    const err = s.posMs - this.#rawAt(s.tMs);
    if (err < -this.#o.backSnapMs || Math.abs(err) > this.#o.snapMs) {
      this.#hardAnchor(s);
      return;
    }
    const gain = Math.abs(err) > this.#o.fastBandMs ? this.#o.slewFast : this.#o.slewSlow;
    this.#anchorPos = this.#rawAt(s.tMs) + err * gain;
    this.#anchorT = s.tMs;
  }

  positionAt(nowMs: number): number {
    if (!this.#ready) return 0;
    const raw = this.#rawAt(nowMs) + this.#o.offsetMs;
    const p = Math.min(Math.max(raw, 0), this.#durMs);
    if (p < this.#floor) return this.#floor;
    this.#floor = p;
    return p;
  }

  /** 用户拖动进度条后立即锚定目标位置，避免等待下一帧旧样本把播放头拉回。 */
  seekTo(posMs: number, nowMs: number): void {
    const p = Math.min(Math.max(posMs, 0), this.#durMs || posMs);
    this.#anchorPos = p;
    this.#anchorT = nowMs;
    this.#floor = -Infinity;
    this.#ready = true;
  }

  #rawAt(t: number): number {
    return this.#anchorPos + (t - this.#anchorT) * this.#rate;
  }

  #hardAnchor(s: ClockSample): void {
    this.#anchorPos = s.posMs;
    this.#anchorT = s.tMs;
    this.#rate = s.status === 'PLAYING' ? 1 : 0;
    this.#gen = s.gen;
    this.#lastStatus = s.status;
    this.#ready = true;
    this.#floor = -Infinity;
  }
}
