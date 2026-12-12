// 测试专用：把 M0c 录制的真实素材转成时钟模型可消费的样本序列。
// 不属于生产代码。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ClockSample } from '../../renderer/clock.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

interface FixtureTick {
  t: number;
  kind: 'tick';
  status: string;
  posMs: number;
  durMs: number;
  artist: string;
  title: string;
  isAd: boolean;
}

/** 读取素材并按「曲目变化」推导 gen，模拟主进程会发出的样本流。 */
export function loadSession(name = 'session-a'): ClockSample[] {
  const file = path.join(root, 'fixtures/clock', `${name}.jsonl`);
  const rows = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const ticks = rows.filter((r): r is FixtureTick => r.kind === 'tick');

  let gen = 1;
  let prevKey = '';
  const out: ClockSample[] = [];
  for (const r of ticks) {
    const key = `${r.artist}|${r.title}|${r.durMs}`;
    if (prevKey && key !== prevKey) gen++;
    prevKey = key;
    out.push({
      gen,
      status: r.status as ClockSample['status'],
      posMs: r.posMs,
      durMs: r.durMs,
      tMs: r.t,
      isAd: r.isAd,
    });
  }
  return out;
}

/** 素材里脚本动作发生的时刻（毫秒），用于把「刻意过渡」排除在断言之外。 */
export function loadActionTimes(name = 'session-a'): number[] {
  const file = path.join(root, 'fixtures/clock', `${name}.jsonl`);
  const rows = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  return rows.filter((r) => r.kind === 'action').map((r) => r.t as number);
}

export const near = (t: number, marks: number[], windowMs = 600) =>
  marks.some((m) => Math.abs(m - t) <= windowMs);
