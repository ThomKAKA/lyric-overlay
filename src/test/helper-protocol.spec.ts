import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHelperLine } from '../shared/helper-protocol.ts';

const line = (o: Record<string, unknown>) =>
  JSON.stringify({ seq: 1, monoMs: 1000, status: 'playing', artist: 'A', title: 'T', album: 'Al', posMs: 5000, durMs: 200000, isAd: false, ...o });

test('合法 tick 行解析为帧，状态转大写', () => {
  const f = parseHelperLine(line({}));
  assert.ok(f);
  assert.equal(f.status, 'PLAYING');
  assert.equal(f.title, 'T');
  assert.equal(f.posMs, 5000);
});

test('changing_track 归一为 CHANGING_TRACK', () => {
  assert.equal(parseHelperLine(line({ status: 'changing_track' }))?.status, 'CHANGING_TRACK');
});

test('未知状态归为 UNKNOWN', () => {
  assert.equal(parseHelperLine(line({ status: 'buffering' }))?.status, 'UNKNOWN');
});

test('非法 JSON 返回 null', () => {
  assert.equal(parseHelperLine('{not json'), null);
});

test('非对象 JSON 返回 null', () => {
  assert.equal(parseHelperLine('123'), null);
  assert.equal(parseHelperLine('null'), null);
});

test('空行与空白返回 null', () => {
  assert.equal(parseHelperLine(''), null);
  assert.equal(parseHelperLine('   \r\n'), null);
});

test('缺少 status 视为协议错误返回 null', () => {
  assert.equal(parseHelperLine(JSON.stringify({ seq: 1, posMs: 0 })), null);
});

test('CRLF 结尾仍可解析', () => {
  const f = parseHelperLine(line({}) + '\r\n');
  assert.ok(f);
  assert.equal(f.title, 'T');
});

test('ready 与 error 控制行不作为帧返回', () => {
  assert.equal(parseHelperLine(JSON.stringify({ type: 'ready' })), null);
  assert.equal(parseHelperLine(JSON.stringify({ type: 'error', message: 'x' })), null);
});

test('音量与跳曲能力字段被解析并夹紧', () => {
  const f = parseHelperLine(line({ appVolume: 1.7, appMuted: true, canSkipNext: true, canSkipPrev: false }));
  assert.ok(f);
  assert.equal(f.appVolume, 1);
  assert.equal(f.appMuted, true);
  assert.equal(f.canSkipNext, true);
  assert.equal(f.canSkipPrev, false);
});

test('旧 tick 缺音量字段时给出安全默认值', () => {
  const f = parseHelperLine(line({}));
  assert.ok(f);
  assert.equal(f.appVolume, 0);
  assert.equal(f.appMuted, false);
  assert.equal(f.canSkipNext, false);
  assert.equal(f.canSkipPrev, false);
});
