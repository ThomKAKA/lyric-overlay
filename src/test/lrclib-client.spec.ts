import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLyrics } from '../main/lrclib/client.ts';

const UA = 'LyricOverlay/0.1.0 (test)';

const yamlLine = (text: string, t0: number, t1: number) =>
  `version: '1.0'\nlines:\n- text: '${text}'\n  start_ms: ${t0}\n  end_ms: ${t1}\n`;

const rec = (o: Record<string, unknown> = {}) => ({
  id: 1,
  trackName: 'Song',
  artistName: 'Artist',
  albumName: 'Album',
  duration: 200,
  instrumental: false,
  hasWordSync: false,
  plainLyrics: 'x',
  syncedLyrics: '[00:01.00] x',
  lyricsfile: yamlLine('hello', 1000, 2000),
  ...o,
});

interface Reply {
  status?: number;
  body?: string;
  contentType?: string;
  throws?: boolean;
}

function stub(replies: Reply[]) {
  const calls: { url: string; ua: string | undefined }[] = [];
  const sleeps: number[] = [];
  let i = 0;
  const fetchImpl = (async (url: unknown, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url: String(url), ua: headers['User-Agent'] });
    const r = replies[Math.min(i, replies.length - 1)];
    i++;
    if (r.throws) throw new TypeError('fetch failed');
    return new Response(r.body ?? '', {
      status: r.status ?? 200,
      headers: { 'content-type': r.contentType ?? 'application/json' },
    });
  }) as unknown as typeof fetch;
  const sleep = async (ms: number) => { sleeps.push(ms); };
  return { fetchImpl, sleep, calls, sleeps, get n() { return i; } };
}

const opts = (s: ReturnType<typeof stub>, extra = {}) => ({
  fetchImpl: s.fetchImpl,
  sleep: s.sleep,
  userAgent: UA,
  minGapMs: 250,
  ...extra,
});

const Q = { title: 'Song', artist: 'Artist', album: 'Album', durationMs: 200_000 };

test('/api/get 命中时直接返回，且不发搜索请求', async () => {
  const s = stub([{ body: JSON.stringify(rec()) }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'ok');
  assert.equal(s.n, 1, '不应发起搜索');
  assert.ok(s.calls[0].url.includes('/api/get'));
});

test('请求携带 User-Agent', async () => {
  const s = stub([{ body: JSON.stringify(rec()) }]);
  await resolveLyrics(Q, opts(s));
  assert.equal(s.calls[0].ua, UA);
});

test('/api/get 404 后走搜索，并直接用候选自带的 lyricsfile（不再回拉 /api/get/{id}）', async () => {
  const s = stub([
    { status: 404, body: '{"statusCode":404}' },
    { body: JSON.stringify([rec({ id: 42, lyricsfile: yamlLine('from-search', 500, 900) })]) },
  ]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'ok');
  assert.equal(r.status === 'ok' && r.doc.lines[0].text, 'from-search');
  assert.equal(s.n, 2, '不应有第三次 /api/get/{id} 请求');
  assert.ok(s.calls[1].url.includes('/api/search'));
});

test('/api/get 404 且搜索为空 -> not_found', async () => {
  const s = stub([{ status: 404, body: '{}' }, { body: '[]' }, { body: '[]' }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'missing');
  assert.equal(r.status === 'missing' && r.reason, 'not_found');
});

test('搜索有候选但全部低于标题相似度下限 -> not_found', async () => {
  const s = stub([
    { status: 404, body: '{}' },
    { body: JSON.stringify([rec({ id: 9, trackName: 'Totally Unrelated Thing' })]) },
    { body: '[]' },
  ]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'missing');
  assert.equal(r.status === 'missing' && r.reason, 'not_found');
});

test('首次搜索无果时用 titleAlt / artistAlt 再搜一次', async () => {
  const s = stub([
    { status: 404, body: '{}' },
    { body: '[]' },
    { body: JSON.stringify([rec({ id: 7, trackName: 'Song', artistName: 'Artist' })]) },
  ]);
  const r = await resolveLyrics(
    { title: 'Song (Live)', artist: 'Artist feat. X', album: 'A', durationMs: 200_000 },
    opts(s),
  );
  assert.equal(r.status, 'ok');
  assert.equal(s.n, 3);
  // URLSearchParams 把空格编码为 +，需还原后再比对
  const second = decodeURIComponent(s.calls[2].url).replace(/\+/g, ' ');
  assert.ok(second.includes('artist_name=Artist feat. X'),
    `第二次搜索应使用完整艺人原串，实际 ${s.calls[2].url}`);
});

test('429 遵守 Retry-After 后重试一次并成功', async () => {
  const s = stub([
    { status: 429, body: '{}', contentType: 'application/json' },
    { body: JSON.stringify(rec()) },
  ]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'ok');
  assert.equal(s.n, 2);
});

test('429 持续 -> rate_limited，且不无限重试', async () => {
  const s = stub([{ status: 429, body: '{}' }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'missing');
  assert.equal(r.status === 'missing' && r.reason, 'rate_limited');
  assert.equal(s.n, 2, '429 只应重试一次');
});

test('500 重试一次后成功', async () => {
  const s = stub([{ status: 500, body: '{}' }, { body: JSON.stringify(rec()) }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'ok');
});

test('500 持续 -> network', async () => {
  const s = stub([{ status: 500, body: '{}' }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'missing');
  assert.equal(r.status === 'missing' && r.reason, 'network');
});

test('网络抛错 -> network，不向上抛异常', async () => {
  const s = stub([{ throws: true }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'missing');
  assert.equal(r.status === 'missing' && r.reason, 'network');
});

test('响应为纯文本（边缘拒绝/参数错误）时不抛异常', async () => {
  const s = stub([
    { status: 200, body: 'Failed to deserialize query string: missing field', contentType: 'text/plain' },
    { status: 200, body: 'still text', contentType: 'text/plain' },
    { status: 200, body: 'still text', contentType: 'text/plain' },
  ]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'missing');
});

test('lyricsfile 畸形 -> parse', async () => {
  const s = stub([{ body: JSON.stringify(rec({ lyricsfile: 'lines:\n  - text: "broken\n   x: [' })) }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'missing');
  assert.equal(r.status === 'missing' && r.reason, 'parse');
});

test('durationMs 为 0 时请求不带 duration 参数（否则会误判 404）', async () => {
  const s = stub([{ body: JSON.stringify(rec()) }]);
  await resolveLyrics({ ...Q, durationMs: 0 }, opts(s));
  assert.ok(!s.calls[0].url.includes('duration='), `不应带 duration，实际 ${s.calls[0].url}`);
});

test('durationMs 正常时带整数秒 duration', async () => {
  const s = stub([{ body: JSON.stringify(rec()) }]);
  await resolveLyrics({ ...Q, durationMs: 200_600 }, opts(s));
  assert.ok(s.calls[0].url.includes('duration=201'), `期望 duration=201，实际 ${s.calls[0].url}`);
});

test('任意两次请求之间至少间隔 minGapMs', async () => {
  const s = stub([
    { status: 404, body: '{}' },
    { body: JSON.stringify([rec()]) },
  ]);
  await resolveLyrics(Q, opts(s, { minGapMs: 250 }));
  assert.ok(s.sleeps.some((ms) => ms >= 250), `应出现 >=250ms 的间隔，实际 ${s.sleeps}`);
});

test('纯音乐记录返回 ok 且 instrumental 为 true', async () => {
  const s = stub([
    { body: JSON.stringify(rec({ instrumental: true, syncedLyrics: null, lyricsfile: "version: '1.0'\nmetadata:\n  instrumental: true\nlines: []\n" })) },
  ]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'ok');
  assert.equal(r.status === 'ok' && r.doc.instrumental, true);
});

test('/api/get 拿到无时间轴记录（lines 为空且非纯音乐）时回退搜索', async () => {
  const unsynced = rec({
    id: 1,
    syncedLyrics: null,
    lyricsfile: "version: '1.0'\nmetadata:\n  instrumental: false\nlines: []\nplain: |-\n  只有词没有轴\n",
  });
  const synced = rec({ id: 2, lyricsfile: yamlLine('真正的时间轴', 100, 900) });
  const s = stub([{ body: JSON.stringify(unsynced) }, { body: JSON.stringify([synced]) }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'ok');
  assert.equal(r.status === 'ok' && r.doc.lines[0].text, '真正的时间轴');
});

test('全部候选都无时间轴 -> unsynced（而不是 ok 空文档）', async () => {
  const unsynced = rec({
    syncedLyrics: null,
    lyricsfile: "version: '1.0'\nmetadata:\n  instrumental: false\nlines: []\n",
  });
  const s = stub([
    { body: JSON.stringify(unsynced) },
    { body: JSON.stringify([unsynced]) },
    { body: JSON.stringify([unsynced]) },
  ]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'missing');
  assert.equal(r.status === 'missing' && r.reason, 'unsynced');
});

const plainYaml = `version: '1.0'
metadata:
  instrumental: false
  duration_ms: 60000
lines: []
plain: |-
  第一行歌词
  第二行歌词
`;

test('纯文本 estimated：/api/get 先存兜底，搜索到真实时间轴仍优先真实', async () => {
  const est = rec({ id: 1, syncedLyrics: null, lyricsfile: plainYaml });
  const synced = rec({ id: 2, lyricsfile: yamlLine('真正的时间轴', 100, 900) });
  const s = stub([{ body: JSON.stringify(est) }, { body: JSON.stringify([synced]) }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'ok');
  assert.equal(r.status === 'ok' && r.doc.lines[0].text, '真正的时间轴');
  assert.equal(r.status === 'ok' && r.doc.level, 'line');
});

test('纯文本 estimated：搜索无真实时间轴时兜底返回 estimated 而不是 unsynced', async () => {
  const est = rec({ id: 1, syncedLyrics: null, lyricsfile: plainYaml });
  const s = stub([{ body: JSON.stringify(est) }, { body: '[]' }, { body: '[]' }]);
  const r = await resolveLyrics(Q, opts(s));
  assert.equal(r.status, 'ok');
  assert.equal(r.status === 'ok' && r.doc.level, 'estimated');
  assert.equal(r.status === 'ok' && r.doc.lines.length, 2);
});

/* ---- 超时分层：/api/get 与 /api/search 的耗时量级不同，必须分开判 ---- */

/** 用真实计时器模拟慢响应，并真正响应 AbortSignal，否则超时形同虚设。 */
function slowStub(delays: { get?: number; search?: number }, searchBody: string) {
  return (async (url: unknown, init?: RequestInit) => {
    const isSearch = String(url).includes('/api/search');
    const ms = (isSearch ? delays.search : delays.get) ?? 0;
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(t);
        reject(new DOMException('This operation was aborted', 'AbortError'));
      });
    });
    return new Response(isSearch ? searchBody : '{"statusCode":404}', {
      status: isSearch ? 200 : 404,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
}

const searchHit = JSON.stringify([rec({ id: 5, lyricsfile: yamlLine('慢搜索也命中', 500, 900) })]);
const splitTimeouts = { timeoutMs: 300, searchTimeoutMs: 5_000, minGapMs: 0, userAgent: UA };

test('搜索比精确签名的超时更慢时仍应命中（LRCLIB /api/search 实测可在 0.8s~14s 之间跳）', async () => {
  const r = await resolveLyrics(Q, {
    ...splitTimeouts,
    fetchImpl: slowStub({ get: 0, search: 900 }, searchHit),
  });
  assert.equal(r.status, 'ok');
  assert.equal(r.status === 'ok' && r.doc.lines[0].text, '慢搜索也命中');
});

test('搜索超过自己的 searchTimeoutMs 才判失败（超时确实生效，不是没设限）', async () => {
  const r = await resolveLyrics(Q, {
    ...splitTimeouts,
    searchTimeoutMs: 400,
    fetchImpl: slowStub({ get: 0, search: 900 }, searchHit),
  });
  assert.equal(r.status, 'missing');
  assert.equal(r.status === 'missing' && r.reason, 'network');
});

test('/api/get 仍用较短的 timeoutMs，不被搜索的放宽拖累', async () => {
  const r = await resolveLyrics(Q, {
    ...splitTimeouts,
    fetchImpl: slowStub({ get: 900, search: 0 }, searchHit),
  });
  assert.equal(r.status, 'missing');
  assert.equal(r.status === 'missing' && r.reason, 'network');
});
