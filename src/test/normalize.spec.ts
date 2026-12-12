import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTrack } from '../main/lrclib/normalize.ts';

test('艺人括号必须剥除（实测 3 条 -> 20 条结果）', () => {
  const r = normalizeTrack({ title: '七里香', artist: 'Jay Chou (周杰倫)' });
  assert.equal(r.artist, 'Jay Chou');
});

test('多艺人取第一段：斜杠分隔', () => {
  assert.equal(normalizeTrack({ title: 'x', artist: 'A / B' }).artist, 'A');
});

test('多艺人取第一段：逗号分隔', () => {
  assert.equal(normalizeTrack({ title: 'x', artist: 'A, B' }).artist, 'A');
});

test('feat. 之后截断', () => {
  assert.equal(normalizeTrack({ title: 'x', artist: 'Artist feat. Other' }).artist, 'Artist');
  assert.equal(normalizeTrack({ title: 'x', artist: 'Artist ft. Other' }).artist, 'Artist');
  assert.equal(normalizeTrack({ title: 'x', artist: 'Artist featuring Other' }).artist, 'Artist');
});

test('标题保留标点（实测去标点后 0 条结果）', () => {
  const r = normalizeTrack({ title: '愛, 很簡單', artist: '陶喆' });
  assert.equal(r.title, '愛, 很簡單');
});

test('标题不做繁简转换（实测繁简各自都能命中）', () => {
  assert.equal(normalizeTrack({ title: '飛機場的10:30', artist: '陶喆' }).title, '飛機場的10:30');
});

test('零宽字符与控制字符被清除', () => {
  const r = normalizeTrack({ title: 'Song', artist: 'A' });
  assert.equal(r.title, 'Song');
});

test('连续空白折叠为单个空格', () => {
  assert.equal(normalizeTrack({ title: 'a    b', artist: 'c' }).title, 'a b');
});

test('全角字符经 NFKC 归一', () => {
  assert.equal(normalizeTrack({ title: '１０：３０', artist: 'A' }).title, '10:30');
});

test('标题交替形式剥除所有括号组直到稳定', () => {
  const r = normalizeTrack({ title: 'Song (Live at X [Remix])', artist: 'A' });
  assert.equal(r.titleAlt, 'Song');
});

test('标题交替形式剥除尾部官方后缀', () => {
  assert.equal(normalizeTrack({ title: 'Song - Official Video', artist: 'A' }).titleAlt, 'Song');
  assert.equal(normalizeTrack({ title: 'Song - Official Lyric Video', artist: 'A' }).titleAlt, 'Song');
});

test('标题交替形式剥除前置音轨序号', () => {
  assert.equal(normalizeTrack({ title: '01. Song', artist: 'A' }).titleAlt, 'Song');
  assert.equal(normalizeTrack({ title: '7) Song', artist: 'A' }).titleAlt, 'Song');
});

test('标题主形式保留括号，仅去首尾空白', () => {
  const r = normalizeTrack({ title: '  Song (Live)  ', artist: 'A' });
  assert.equal(r.title, 'Song (Live)');
});

test('艺人交替形式保留完整原串供搜索回退', () => {
  const r = normalizeTrack({ title: '七里香', artist: 'Jay Chou (周杰倫)' });
  assert.equal(r.artistAlt, 'Jay Chou (周杰倫)');
});

test('CJK 括号同样被剥除', () => {
  assert.equal(normalizeTrack({ title: 'x', artist: '周杰倫【國語】' }).artist, '周杰倫');
});

test('空输入不抛异常', () => {
  const r = normalizeTrack({ title: '', artist: '' });
  assert.equal(r.title, '');
  assert.equal(r.artist, '');
});
