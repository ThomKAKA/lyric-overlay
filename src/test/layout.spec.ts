import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutFor } from '../shared/layout.ts';

test('常规横向窗口不触发紧凑或纵向', () => {
  const l = layoutFor(1100, 220);
  assert.equal(l.compact, false);
  assert.equal(l.tall, false);
  assert.equal(l.wide, true);
});

test('窄窗或矮窗进入紧凑模式', () => {
  assert.equal(layoutFor(520, 220).compact, true);
  assert.equal(layoutFor(1100, 130).compact, true);
});

test('高窗进入纵向队列模式，窄高窗仍保持紧凑控制', () => {
  const l = layoutFor(520, 420);
  assert.equal(l.tall, true);
  assert.equal(l.compact, true);
  assert.equal(layoutFor(900, 900).compact, false);
});

test('刚好到宽窗阈值时展开', () => {
  assert.equal(layoutFor(820, 220).wide, true);
  assert.equal(layoutFor(819, 220).wide, false);
});

test('极小窗收成只剩 BB-8 的单体态', () => {
  const l = layoutFor(160, 100);
  assert.equal(l.mini, true);
  assert.equal(l.compact, false);
  assert.equal(l.tall, false);
  assert.equal(layoutFor(220, 120).mini, true);
});

test('普通窄窗不会误触发最小态', () => {
  assert.equal(layoutFor(260, 68).mini, false);
  assert.equal(layoutFor(300, 140).mini, false);
});

test('宽而高的横窗保持宽窗布局，不切队列', () => {
  const l = layoutFor(1100, 600);
  assert.equal(l.tall, false);
  assert.equal(l.wide, true);
  assert.equal(layoutFor(520, 420).tall, true);
});
