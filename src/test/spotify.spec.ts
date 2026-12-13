import test from 'node:test';
import assert from 'node:assert/strict';
import { challengeFor, base64Url } from '../shared/pkce.ts';
import { nextRepeat, repeatLabel, normalizeQueue, EMPTY_QUEUE } from '../shared/spotify.ts';

test('PKCE S256 与 RFC 7636 测试向量一致', () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  assert.equal(challengeFor(verifier), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('base64url 与 RFC 7636 附录 A 示例一致', () => {
  assert.equal(base64Url(Buffer.from([3, 236, 255, 224, 193])), 'A-z_4ME');
});

test('循环模式按 关闭→列表→单曲 轮转', () => {
  assert.equal(nextRepeat('off'), 'context');
  assert.equal(nextRepeat('context'), 'track');
  assert.equal(nextRepeat('track'), 'off');
  assert.match(repeatLabel('track'), /单曲/);
});

test('队列响应只保留有名字的曲目并拼接多艺人', () => {
  const q = normalizeQueue({
    currently_playing: { name: 'A', uri: 'spotify:track:1', artists: [{ name: 'X' }, { name: 'Y' }], album: { images: [{ url: 'pic' }] } },
    queue: [
      { name: 'B', uri: 'spotify:track:2', artists: [{ name: 'Z' }] },
      { name: '', uri: 'spotify:track:3' },
      null,
    ],
  });
  assert.equal(q.current?.title, 'A');
  assert.equal(q.current?.artist, 'X / Y');
  assert.equal(q.current?.image, 'pic');
  assert.equal(q.upcoming.length, 1);
  assert.equal(q.upcoming[0].title, 'B');
});

test('空队列响应得到空结构', () => {
  assert.deepEqual(normalizeQueue(null), EMPTY_QUEUE);
  assert.deepEqual(normalizeQueue({ queue: [] }), EMPTY_QUEUE);
});
