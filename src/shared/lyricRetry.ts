/**
 * 歌词解析失败后的重试策略。
 *
 * LRCLIB 的 /api/search 是重查询，实测同一请求可在 0.8s 与 14s 之间跳动，也会整段超时；
 * 而悬浮层只在切歌时解析一次，于是一次几十秒的网络抖动会让歌词永久空着。
 * 这里把「该不该再试、隔多久」抽成纯函数，主进程只负责按它排定定时器。
 */

/** 可重试的失败原因：都是「这次没问到」，不是「问到了但没有」。 */
const RETRYABLE = new Set(['network', 'rate_limited']);

/** 第 n 次连续失败之后的等待时间；超出数组长度即放弃。 */
const DELAYS_MS = [3_000, 10_000, 30_000];

export type LyricRetryDecision =
  | { retry: true; delayMs: number }
  | { retry: false };

/**
 * @param reason 解析失败原因
 * @param failedAttempts 已经连续失败的次数，首次失败传 1
 */
export function nextLyricRetry(reason: string, failedAttempts: number): LyricRetryDecision {
  if (!RETRYABLE.has(reason)) return { retry: false };
  const delayMs = DELAYS_MS[failedAttempts - 1];
  return delayMs === undefined ? { retry: false } : { retry: true, delayMs };
}

/** 放弃重试后界面该怎么解释这次失败。 */
export function isTransientLyricReason(reason: string): boolean {
  return RETRYABLE.has(reason);
}
