import test from 'node:test';
import assert from 'node:assert/strict';
import { PlaybackClock } from '../renderer/clock.ts';
import { loadSession, loadActionTimes, near } from './helpers/replay.ts';

const S = (over: Partial<Parameters<PlaybackClock['ingest']>[0]> = {}) => ({
  gen: 1,
  status: 'PLAYING' as const,
  posMs: 10_000,
  durMs: 200_000,
  tMs: 1_000,
  ...over,
});

test('没有任何可用样本时 not ready 且位置为 0', () => {
  const c = new PlaybackClock();
  assert.equal(c.ready, false);
  assert.equal(c.positionAt(5_000), 0);
});

test('丢弃 attach 后的头部样本（实测第 1 个样本是陈旧基线）', () => {
  const c = new PlaybackClock({ skipInitialSamples: 2 });
  c.ingest(S({ tMs: 0, posMs: 145_031 }));      // 陈旧
  c.ingest(S({ tMs: 200, posMs: 149_579 }));    // 陈旧
  c.ingest(S({ tMs: 400, posMs: 149_780 }));    // 可用
  assert.equal(c.ready, true);
  // 位置必须锚在可用样本上，而不是被前两个陈旧样本带偏
  assert.equal(c.positionAt(400), 149_780);
});

test('PLAYING 时按锚点线性外推', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000 }));
  assert.equal(c.positionAt(1_000), 10_000);
  assert.equal(c.positionAt(1_500), 10_500);
  assert.equal(c.rate, 1);
});

test('暂停时位置冻结，不随时间前进', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000, status: 'PAUSED' }));
  assert.equal(c.positionAt(1_000), 10_000);
  assert.equal(c.positionAt(9_000), 10_000);
  assert.equal(c.rate, 0);
});

test('恢复播放的首个样本硬吸附，而不是慢慢滑过去', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000, status: 'PAUSED' }));
  // 暂停期间源位置前进了 8000ms（实测暂停态下源可能移动播放头）
  c.ingest(S({ tMs: 9_000, posMs: 18_000, status: 'PLAYING' }));
  assert.equal(c.positionAt(9_000), 18_000);
});

test('seekTo 立即锚定目标位置并保持播放速率', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000 }));
  c.seekTo(80_000, 2_000);
  assert.equal(c.positionAt(2_000), 80_000);
  assert.equal(c.positionAt(3_000), 81_000);
  assert.equal(c.positionAt(999_000), 200_000);
});

test('倒退超过阈值立即吸附，倒退永不 slew', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000 }));
  c.ingest(S({ tMs: 2_000, posMs: 4_000 }));   // 用户倒退 6s
  assert.equal(c.positionAt(2_000), 4_000);
});

test('小幅正误差用慢 slew 吸收，不产生可见跳变', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000 }));
  // 2s 后源位置比预测多 50ms
  c.ingest(S({ tMs: 3_000, posMs: 12_050 }));
  const p = c.positionAt(3_000);
  assert.ok(p > 12_000, `应在预测值之上，实际 ${p}`);
  assert.ok(p < 12_050, `但不应直接跳到目标，实际 ${p}`);
});

test('同一 gen 内插值单调不倒退', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000 }));
  // 连续喂入带噪声的样本
  for (let i = 1; i <= 20; i++) {
    c.ingest(S({ tMs: 1_000 + i * 200, posMs: 10_000 + i * 200 + (i % 3 === 0 ? -90 : 60) }));
    let prev = c.positionAt(1_000 + i * 200);
    for (let dt = 16; dt <= 200; dt += 16) {
      const now = c.positionAt(1_000 + i * 200 + dt);
      assert.ok(now >= prev, `gen 内出现倒退: ${prev} -> ${now}`);
      prev = now;
    }
  }
});

test('gen 变化时硬重置到新曲目', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ gen: 1, tMs: 1_000, posMs: 190_000, durMs: 200_000 }));
  c.ingest(S({ gen: 2, tMs: 2_000, posMs: 500, durMs: 150_000 }));
  assert.equal(c.gen, 2);
  assert.equal(c.positionAt(2_000), 500);
});

test('迟到的旧 gen 样本被丢弃', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ gen: 2, tMs: 2_000, posMs: 500 }));
  c.ingest(S({ gen: 1, tMs: 2_100, posMs: 190_000 }));  // 上一首的迟到响应
  assert.equal(c.gen, 2);
  assert.equal(c.positionAt(2_100), 600);
});

test('CHANGING_TRACK 时保持末值并置 dim', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000 }));
  c.ingest(S({ tMs: 2_000, posMs: 0, status: 'CHANGING_TRACK' }));
  assert.equal(c.dim, true);
  assert.equal(c.positionAt(5_000), 10_000 + 1_000);
});

test('广告期间置 dim 但不重置时钟', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000 }));
  c.ingest(S({ tMs: 2_000, posMs: 11_000, isAd: true }));
  assert.equal(c.dim, true);
  assert.equal(c.gen, 1);
});

test('offsetMs 叠加到渲染位置', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0, offsetMs: -120 });
  c.ingest(S({ tMs: 1_000, posMs: 10_000 }));
  assert.equal(c.positionAt(1_000), 9_880);
});

test('渲染位置被夹在 [0, durMs] 内', () => {
  const c = new PlaybackClock({ skipInitialSamples: 0 });
  c.ingest(S({ tMs: 1_000, posMs: 199_000, durMs: 200_000 }));
  assert.equal(c.positionAt(60_000), 200_000);
  c.ingest(S({ gen: 2, tMs: 1_000, posMs: 0, durMs: 200_000 }));
  assert.equal(c.positionAt(-60_000), 0);
});

test('真实素材回放：暂停期间位置不变', () => {
  const samples = loadSession();
  const c = new PlaybackClock({ skipInitialSamples: 2 });
  for (const s of samples) c.ingest(s);
  // 重新走一遍，逐样本断言暂停冻结
  const c2 = new PlaybackClock({ skipInitialSamples: 2 });
  let pausedAt: number | null = null;
  for (const s of samples) {
    c2.ingest(s);
    if (s.status === 'PAUSED') {
      if (pausedAt === null) pausedAt = c2.positionAt(s.tMs);
      assert.equal(c2.positionAt(s.tMs), pausedAt, `暂停期间位置漂移 @${s.tMs}`);
    } else {
      pausedAt = null;
    }
  }
});

test('真实素材回放：排除刻意过渡后，全程不倒退', () => {
  const samples = loadSession();
  const marks = loadActionTimes();
  const c = new PlaybackClock({ skipInitialSamples: 2 });
  let prev = 0;
  let prevGen = 0;
  for (const s of samples) {
    c.ingest(s);
    if (s.gen !== prevGen) { prev = c.positionAt(s.tMs); prevGen = s.gen; continue; }
    const p = c.positionAt(s.tMs);
    if (!near(s.tMs, marks) && s.status === 'PLAYING') {
      assert.ok(p >= prev - 1e-6, `出现倒退 @${s.tMs}ms: ${prev} -> ${p}`);
    }
    prev = p;
  }
});

test('真实素材回放：与源位置的误差有界', () => {
  const samples = loadSession();
  const marks = loadActionTimes();
  const c = new PlaybackClock({ skipInitialSamples: 2 });
  const errs: number[] = [];
  for (const s of samples) {
    c.ingest(s);
    if (s.status !== 'PLAYING' || near(s.tMs, marks)) continue;
    errs.push(Math.abs(c.positionAt(s.tMs) - s.posMs));
  }
  errs.sort((a, b) => a - b);
  const p95 = errs[Math.floor((errs.length - 1) * 0.95)];
  assert.ok(errs.length > 200, `样本太少: ${errs.length}`);
  assert.ok(p95 < 60, `p95 误差 ${p95.toFixed(1)}ms 应 < 60ms`);
});
