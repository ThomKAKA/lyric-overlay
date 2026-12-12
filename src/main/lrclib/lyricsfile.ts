import { parse as parseYaml } from 'yaml';
import type { LyricDoc, LyricLine, Word } from '../../shared/models.ts';

export type ParseResult =
  | { ok: true; doc: LyricDoc }
  | { ok: false; reason: 'yaml' | 'shape' };

const finite = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * LRCLIB 的 lyricsfile 里，words 只有 text 与 start_ms，没有 end_ms。
 * 词的结束时间由下一个词的起点推导，最后一个词取所在行的 end_ms。
 */
function buildWords(raw: unknown, lineEnd: number): Word[] | null {
  if (!Array.isArray(raw)) return null;

  const parsed: { t0: number; text: string }[] = [];
  for (const w of raw) {
    if (!w || typeof w !== 'object') continue;
    const t0 = finite((w as Record<string, unknown>).start_ms);
    if (t0 === null) continue;
    parsed.push({ t0, text: String((w as Record<string, unknown>).text ?? '') });
  }

  // 实测 CJK 记录的 words 常退化成「一个词 = 整行」，或所有词起点相同。
  // 这类数据没有行内时间信息，必须降级为行级插值，否则整行会瞬间填满。
  if (parsed.length < 2) return null;
  if (new Set(parsed.map((p) => p.t0)).size < 2) return null;

  return parsed.map((p, i) => ({
    t0: p.t0,
    t1: i + 1 < parsed.length ? parsed[i + 1].t0 : lineEnd,
    text: p.text,
  }));
}

/**
 * 无时间轴歌曲兜底：把 plain 纯文本按行等分铺到整首歌时长。
 * 节奏只是近似，但远比只显示歌名强。需要 plain 与 duration_ms 同时存在。
 */
function estimateLines(plain: string, durationMs: number): LyricLine[] {
  const texts = plain
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s !== '');
  if (texts.length === 0 || !(durationMs > 0)) return [];
  const step = durationMs / texts.length;
  return texts.map((text, i) => ({
    t0: Math.round(i * step),
    t1: Math.round((i + 1) * step),
    text,
    words: null,
  }));
}

export function parseLyricsfile(
  yamlText: string,
  trackKey: string,
  recordId = 0,
  fallbackDurationMs = 0,
): ParseResult {
  let root: unknown;
  try {
    root = parseYaml(yamlText);
  } catch {
    return { ok: false, reason: 'yaml' };
  }

  if (!root || typeof root !== 'object') return { ok: false, reason: 'shape' };
  const obj = root as Record<string, unknown>;
  const hasPlain = typeof obj.plain === 'string';
  // 部分记录省略 lines 只给 plain；没有 lines 也没有 plain 才判定结构不符。
  if (!Array.isArray(obj.lines) && !hasPlain) return { ok: false, reason: 'shape' };

  const lines: LyricLine[] = [];
  const rawLines = Array.isArray(obj.lines) ? obj.lines : [];
  for (const raw of rawLines) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const t0 = finite(r.start_ms);
    if (t0 === null) continue;
    const t1 = finite(r.end_ms) ?? t0;
    lines.push({
      t0,
      t1,
      text: String(r.text ?? ''),
      words: buildWords(r.words, t1),
    });
  }

  lines.sort((a, b) => a.t0 - b.t0);

  const meta = (obj.metadata ?? {}) as Record<string, unknown>;
  const instrumental = meta.instrumental === true;

  // 无任何带轴行时，用 plain 占位等分，产出 estimated 让渲染层仍有词可显示。
  if (lines.length === 0 && !instrumental && typeof obj.plain === 'string') {
    const durMs =
      finite(meta.duration_ms) ?? (fallbackDurationMs > 0 ? fallbackDurationMs : 0);
    const estimated = estimateLines(obj.plain, durMs);
    if (estimated.length > 0) {
      return {
        ok: true,
        doc: { trackKey, recordId, level: 'estimated', offsetMs: 0, lines: estimated, instrumental: false },
      };
    }
  }

  const withText = lines.filter((l) => l.text !== '');
  const withWords = withText.filter((l) => l.words !== null);
  const level =
    withText.length > 0 && withWords.length * 2 >= withText.length ? 'word' : 'line';

  return {
    ok: true,
    doc: {
      trackKey,
      recordId,
      level,
      offsetMs: 0,
      lines,
      instrumental,
    },
  };
}
