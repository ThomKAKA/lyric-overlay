import { normalizeTrack } from './normalize.ts';
import { pickBest, type Candidate } from './rank.ts';
import { parseLyricsfile } from './lyricsfile.ts';
import type { LyricDoc } from '../../shared/models.ts';

export interface LrclibOptions {
  fetchImpl?: typeof fetch;
  userAgent?: string;
  baseUrl?: string;
  minGapMs?: number;
  timeoutMs?: number;
  searchTimeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
}

export interface TrackQuery {
  title: string;
  artist: string;
  album?: string;
  durationMs: number;
  trackKey?: string;
}

export type MissingReason = 'not_found' | 'network' | 'rate_limited' | 'parse' | 'unsynced';

export type ResolveOutcome =
  | { status: 'ok'; doc: LyricDoc }
  | { status: 'missing'; reason: MissingReason };

type HttpOutcome =
  | { kind: 'ok'; data: unknown }
  | { kind: 'notfound' }
  | { kind: 'rate_limited'; retryAfterSec: number }
  | { kind: 'network' }
  | { kind: 'badpayload' };

const DEFAULTS = {
  userAgent: 'LyricOverlay/0.1.0',
  baseUrl: 'https://lrclib.net',
  minGapMs: 250,
  timeoutMs: 8000,
  // 搜索是重查询，实测同一请求可在 0.8s 与 14s 之间跳动；按精确签名的超时判它失败会白丢一次命中。
  searchTimeoutMs: 15000,
};

const jitter = (ms: number) => ms + Math.floor(Math.random() * 400);

export async function resolveLyrics(q: TrackQuery, o: LrclibOptions = {}): Promise<ResolveOutcome> {
  const cfg = { ...DEFAULTS, ...o };
  const fetchImpl = cfg.fetchImpl ?? fetch;
  const sleep = cfg.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const n = normalizeTrack({ title: q.title, artist: q.artist });
  const durSec =
    q.durationMs > 0
      ? Math.min(3600, Math.max(1, Math.round(q.durationMs / 1000)))
      : undefined;
  const trackKey = q.trackKey ?? `${n.artist}|${n.title}|${durSec ?? ''}`;

  let reqCount = 0;
  const before = async () => {
    if (reqCount > 0) await sleep(cfg.minGapMs);
    reqCount++;
  };

  const once = async (url: string, timeoutMs: number): Promise<HttpOutcome> => {
    const signals = [AbortSignal.timeout(timeoutMs)];
    if (cfg.signal) signals.push(cfg.signal);
    let res: Response;
    try {
      await before();
      res = await fetchImpl(url, {
        headers: { 'User-Agent': cfg.userAgent },
        signal: AbortSignal.any(signals),
      });
    } catch {
      return { kind: 'network' };
    }

    if (res.status === 404) return { kind: 'notfound' };
    if (res.status === 429) {
      const ra = Number(res.headers.get('retry-after'));
      return { kind: 'rate_limited', retryAfterSec: Number.isFinite(ra) ? ra : 1 };
    }
    if (res.status >= 500) return { kind: 'network' };
    if (!res.ok) return { kind: 'badpayload' };

    // 文档明确说明：边缘拒绝与参数错误会返回纯文本而非 JSON，必须先看 Content-Type。
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('json')) return { kind: 'badpayload' };
    try {
      return { kind: 'ok', data: await res.json() };
    } catch {
      return { kind: 'badpayload' };
    }
  };

  const get = async (url: string, timeoutMs: number): Promise<HttpOutcome> => {
    let last: HttpOutcome = { kind: 'network' };
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await sleep(
          last.kind === 'rate_limited'
            ? jitter(Math.max(1, last.retryAfterSec) * 1000)
            : jitter(400),
        );
      }
      const r = await once(url, timeoutMs);
      if (r.kind === 'ok' || r.kind === 'notfound' || r.kind === 'badpayload') return r;
      last = r;
    }
    return last;
  };

  const toDoc = (data: unknown): LyricDoc | null => {
    const rec = data as Record<string, unknown> | null;
    const lf = rec?.lyricsfile;
    if (typeof lf !== 'string') return null;
    const p = parseLyricsfile(lf, trackKey, Number(rec?.id) || 0, q.durationMs);
    return p.ok ? p.doc : null;
  };

  // 真实时间轴（含纯音乐）优先；estimated 只是兜底。
  const isReal = (d: LyricDoc): boolean =>
    d.instrumental === true || (d.lines.length > 0 && d.level !== 'estimated');
  const isEstimated = (d: LyricDoc): boolean =>
    d.level === 'estimated' && d.lines.length > 0;

  const missing = (reason: MissingReason): ResolveOutcome => ({ status: 'missing', reason });

  let estimated: LyricDoc | null = null;

  // 1) 精确签名
  const p1 = new URLSearchParams({ track_name: n.title, artist_name: n.artist });
  if (q.album) p1.set('album_name', q.album);
  if (durSec) p1.set('duration', String(durSec));
  const r1 = await get(`${cfg.baseUrl}/api/get?${p1}`, cfg.timeoutMs);

  if (r1.kind === 'rate_limited') return missing('rate_limited');
  if (r1.kind === 'network') return missing('network');
  if (r1.kind === 'ok') {
    const rec = r1.data as Record<string, unknown> | null;
    const lf = rec?.lyricsfile;
    if (typeof lf === 'string') {
      const p = parseLyricsfile(lf, trackKey, Number(rec?.id) || 0, q.durationMs);
      if (!p.ok) return missing('parse');
      if (isReal(p.doc)) return { status: 'ok', doc: p.doc };
      // 只有纯文本（estimated）：先存兜底，仍继续搜索真实时间轴。
      if (isEstimated(p.doc)) estimated = p.doc;
    }
  }

  // 2) 搜索回退：先用主形式，再用剥括号/完整艺人的交替形式。
  const search = async (title: string, artist: string): Promise<
    { cands: Candidate[] } | { failure: MissingReason }
  > => {
    const p = new URLSearchParams({ track_name: title, artist_name: artist });
    const r = await get(`${cfg.baseUrl}/api/search?${p}`, cfg.searchTimeoutMs);
    if (r.kind === 'ok' && Array.isArray(r.data)) return { cands: r.data as Candidate[] };
    if (r.kind === 'rate_limited') return { failure: 'rate_limited' };
    if (r.kind === 'notfound') return { cands: [] };
    return { failure: 'network' };
  };

  const pick = (title: string, artist: string, cands: Candidate[]) =>
    pickBest({ title, artist, album: q.album, durationSec: durSec }, cands);

  const s1 = await search(n.title, n.artist);
  if ('failure' in s1) return missing(s1.failure);
  let best = pick(n.title, n.artist, s1.cands);

  if (!best && (n.titleAlt !== n.title || n.artistAlt !== n.artist)) {
    const s2 = await search(n.titleAlt, n.artistAlt);
    if ('failure' in s2) return missing(s2.failure);
    best = pick(n.titleAlt, n.artistAlt, s2.cands);
  }

  if (best) {
    const doc = toDoc(best);
    if (!doc) return missing('parse');
    if (isReal(doc)) return { status: 'ok', doc };
    if (isEstimated(doc) && !estimated) estimated = doc;
  }

  // 2) 找到真实时间轴才用它；否则退回 estimated（纯文本等分）；都没有判未命中。
  if (estimated) return { status: 'ok', doc: estimated };
  return missing(best ? 'unsynced' : 'not_found');
}
