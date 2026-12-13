export type PlaybackStatus = 'PLAYING' | 'PAUSED' | 'STOPPED' | 'CHANGING_TRACK' | 'UNKNOWN';

export interface PlaybackFrame {
  seq: number;
  /** helper 进程的单调时钟（ms），用于主进程时间换算。 */
  monoMs: number;
  status: PlaybackStatus;
  artist: string;
  title: string;
  album: string;
  posMs: number;
  durMs: number;
  isAd: boolean;
  appVolume: number;
  appMuted: boolean;
  canSkipNext: boolean;
  canSkipPrev: boolean;
}

const KNOWN: ReadonlySet<string> = new Set([
  'PLAYING',
  'PAUSED',
  'STOPPED',
  'CHANGING_TRACK',
]);

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** 解析 helper stdout 的一行；控制行（ready/error）与非法行返回 null。 */
export function parseHelperLine(line: string): PlaybackFrame | null {
  const t = line.trim();
  if (!t) return null;

  let obj: unknown;
  try {
    obj = JSON.parse(t);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;

  const o = obj as Record<string, unknown>;
  if (typeof o.status !== 'string') return null;

  const up = o.status.toUpperCase().replace(/\s+/g, '_');
  return {
    seq: num(o.seq),
    monoMs: num(o.monoMs),
    status: (KNOWN.has(up) ? up : 'UNKNOWN') as PlaybackStatus,
    artist: String(o.artist ?? ''),
    title: String(o.title ?? ''),
    album: String(o.album ?? ''),
    posMs: num(o.posMs),
    durMs: num(o.durMs),
    isAd: o.isAd === true,
    appVolume: Math.min(1, Math.max(0, num(o.appVolume))),
    appMuted: o.appMuted === true,
    canSkipNext: o.canSkipNext === true,
    canSkipPrev: o.canSkipPrev === true,
  };
}
