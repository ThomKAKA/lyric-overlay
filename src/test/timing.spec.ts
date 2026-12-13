import test from 'node:test';
import assert from 'node:assert/strict';
import { karaokeBounds } from '../shared/timing.ts';

const words = [
  { t0: 1000, t1: 1500, text: '甲' },
  { t0: 1500, t1: 2000, text: '乙' },
  { t0: 2000, t1: 2500, text: '丙' },
];

test('词级折点落在每个词的结束时刻与右边界', () => {
  assert.deepEqual(karaokeBounds(words, [50, 100, 150], 1000, 2500), [
    { t: 1000, x: 0 },
    { t: 1500, x: 50 },
    { t: 2000, x: 100 },
    { t: 2500, x: 150 },
  ]);
});

test('词开始时不会把该词提前填满', () => {
  const b = karaokeBounds(words, [50, 100, 150], 1000, 2500);
  const atWordStart = b.find((p) => p.t === 1500);
  assert.equal(atWordStart?.x, 50, '乙开始时只应填完甲');
});

test('无词级时间时退回整行线性插值', () => {
  assert.deepEqual(karaokeBounds(null, [200], 500, 2500), [
    { t: 500, x: 0 },
    { t: 2500, x: 200 },
  ]);
});

test('词数与宽度不匹配时退回整行并取最右边界', () => {
  assert.deepEqual(karaokeBounds(words, [40, 90], 1000, 2500), [
    { t: 1000, x: 0 },
    { t: 2500, x: 90 },
  ]);
});
