import { cmpText, cmpArtist } from './normalize.ts';

export interface Candidate {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  hasWordSync: boolean;
  syncedLyrics: string | null;
}

export interface RankQuery {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
}

/** 低于此标题相似度视为未命中：显式空白远好于自信地显示错歌的词。 */
export const TITLE_SIM_FLOOR = 0.6;

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i + 1 < s.length; i++) {
    const b = s.slice(i, i + 2);
    m.set(b, (m.get(b) ?? 0) + 1);
  }
  return m;
}

/** Sørensen–Dice 二元组系数，对标点差异与 CJK 都稳定。 */
export function dice(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  for (const [k, v] of A) inter += Math.min(v, B.get(k) ?? 0);
  return (2 * inter) / (a.length - 1 + (b.length - 1));
}

/**
 * 时长是最强的「这是哪个版本」判别器。
 * 实测：标题字面完全一致但时长差 198s 的记录，是错误版本。
 * ≤2s 满分，2–15s 线性衰减，>15s 记负分。
 */
function durationScore(querySec: number | undefined, candSec: number): number {
  if (querySec === undefined || !Number.isFinite(candSec)) return 0;
  const d = Math.abs(querySec - candSec);
  if (d <= 2) return 1;
  if (d <= 15) return 1 - (d - 2) / 13;
  return -1;
}

function score(q: RankQuery, c: Candidate): number {
  const qt = cmpText(q.title);
  const ct = cmpText(c.trackName);
  const titleExact = qt === ct ? 1 : 0;
  const titleSim = dice(qt, ct);

  const qa = cmpArtist(q.artist);
  const ca = cmpArtist(c.artistName);
  const artistMatch = qa && ca && (ca.includes(qa) || qa.includes(ca)) ? 1 : 0;

  const albumExact =
    q.album && cmpText(q.album) === cmpText(c.albumName) ? 1 : 0;

  return (
    1000 * titleExact +
    600 * titleSim +
    400 * artistMatch +
    1500 * durationScore(q.durationSec, c.duration) +
    300 * (c.hasWordSync ? 1 : 0) +
    200 * albumExact +
    300 * (c.syncedLyrics ? 1 : 0)
  );
}

function passesFloor(q: RankQuery, c: Candidate): boolean {
  const qt = cmpText(q.title);
  const ct = cmpText(c.trackName);
  if (qt === ct) return true;
  return dice(qt, ct) >= TITLE_SIM_FLOOR;
}

/** 按分数降序返回全部候选；同分取更小 id 以保证结果稳定。 */
export function rankCandidates(q: RankQuery, candidates: Candidate[]): Candidate[] {
  return [...candidates].sort((a, b) => {
    const d = score(q, b) - score(q, a);
    if (d !== 0) return d;
    return a.id - b.id;
  });
}

/** 取最优候选；全部低于标题相似度下限时返回 null（按未命中处理）。 */
export function pickBest(q: RankQuery, candidates: Candidate[]): Candidate | null {
  const ranked = rankCandidates(q, candidates);
  for (const c of ranked) {
    if (passesFloor(q, c)) return c;
  }
  return null;
}
