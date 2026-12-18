import test from 'node:test';
import assert from 'node:assert/strict';
import { nextLyricRetry, isTransientLyricReason } from '../shared/lyricRetry.ts';

test('网络失败按 3s / 10s / 30s 退避重试三次', () => {
  assert.deepEqual(nextLyricRetry('network', 1), { retry: true, delayMs: 3_000 });
  assert.deepEqual(nextLyricRetry('network', 2), { retry: true, delayMs: 10_000 });
  assert.deepEqual(nextLyricRetry('network', 3), { retry: true, delayMs: 30_000 });
});

test('限流同样可重试', () => {
  assert.equal(nextLyricRetry('rate_limited', 1).retry, true);
});

test('退避用完即放弃，不再无限排定时器', () => {
  assert.deepEqual(nextLyricRetry('network', 4), { retry: false });
  assert.deepEqual(nextLyricRetry('rate_limited', 99), { retry: false });
});

test('库里确实没有词时不重试（重试也不会变出来）', () => {
  for (const reason of ['not_found', 'unsynced', 'parse']) {
    assert.deepEqual(nextLyricRetry(reason, 1), { retry: false }, `${reason} 不应重试`);
  }
});

test('非法尝试次数一律放弃', () => {
  assert.deepEqual(nextLyricRetry('network', 0), { retry: false });
  assert.deepEqual(nextLyricRetry('network', -1), { retry: false });
});

test('区分「暂时问不到」与「问到了但没有」', () => {
  assert.equal(isTransientLyricReason('network'), true);
  assert.equal(isTransientLyricReason('rate_limited'), true);
  assert.equal(isTransientLyricReason('not_found'), false);
  assert.equal(isTransientLyricReason('unsynced'), false);
});
