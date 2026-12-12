import test from 'node:test';
import assert from 'node:assert/strict';
import { rankCandidates, pickBest, type Candidate } from '../main/lrclib/rank.ts';

const C = (o: Partial<Candidate> & { id: number }): Candidate => ({
  trackName: 'Song',
  artistName: 'Artist',
  albumName: 'Album',
  duration: 200,
  hasWordSync: false,
  syncedLyrics: '[00:01.00] x',
  ...o,
});

test('空候选集返回 null', () => {
  assert.equal(pickBest({ title: 'x', artist: 'y' }, []), null);
});

test('标题完全一致且时长吻合者胜出', () => {
  const cands = [
    C({ id: 1, trackName: 'Song', artistName: 'Artist', duration: 200 }),
    C({ id: 2, trackName: 'Song', artistName: 'Other', duration: 200 }),
  ];
  assert.equal(pickBest({ title: 'Song', artist: 'Artist', durationSec: 200 }, cands)?.id, 1);
});

test('时长是强判别器：标题更精确但时长差 198s 者必须落败', () => {
  // 实测：SMTC 给出「愛, 很簡單」269.5s
  // LRCLIB 同时存在 269s 的「愛. 很簡單」与 467s 的「愛, 很簡單」
  const cands = [
    C({ id: 18051, trackName: '愛. 很簡單', artistName: '陶喆', duration: 269.0 }),
    C({ id: 19102048, trackName: '愛,很簡單', artistName: '陶喆', duration: 432.3 }),
    C({ id: 19102064, trackName: '愛, 很簡單', artistName: '陶喆', duration: 467.6 }),
  ];
  const best = pickBest({ title: '愛, 很簡單', artist: '陶喆', durationSec: 269.5 }, cands);
  assert.equal(best?.id, 18051, '应选时长吻合的那条，而不是标题字面精确的那条');
});

test('标题相似度低于下限直接判未命中', () => {
  const cands = [C({ id: 1, trackName: 'Completely Different Song', artistName: 'Artist' })];
  assert.equal(pickBest({ title: 'Song', artist: 'Artist', durationSec: 200 }, cands), null);
});

test('API 返回顺序不影响结果：纯音乐与翻唱不得压过原唱', () => {
  // 实测 Blinding Lights 搜索结果第 1 名是无词 Instrumental，原唱排第 3
  const cands = [
    C({ id: 36522846, trackName: 'Instrumental - Blinding Lights', artistName: 'The Weeknd', duration: 263, syncedLyrics: null }),
    C({ id: 7725680, trackName: 'Blinding Lights', artistName: 'Teddy Swims', duration: 263 }),
    C({ id: 7517841, trackName: 'Blinding Lights', artistName: 'The Weeknd', duration: 263 }),
  ];
  const best = pickBest({ title: 'Blinding Lights', artist: 'The Weeknd', durationSec: 263 }, cands);
  assert.equal(best?.id, 7517841);
});

test('无同步歌词的候选排在有歌词的之后', () => {
  const cands = [
    C({ id: 1, trackName: 'Song', artistName: 'Artist', duration: 200, syncedLyrics: null }),
    C({ id: 2, trackName: 'Song', artistName: 'Artist', duration: 200 }),
  ];
  assert.equal(pickBest({ title: 'Song', artist: 'Artist', durationSec: 200 }, cands)?.id, 2);
});

test('词级同步是加分项', () => {
  const cands = [
    C({ id: 1, trackName: 'Song', artistName: 'Artist', duration: 200 }),
    C({ id: 2, trackName: 'Song', artistName: 'Artist', duration: 200, hasWordSync: true }),
  ];
  assert.equal(pickBest({ title: 'Song', artist: 'Artist', durationSec: 200 }, cands)?.id, 2);
});

test('缺失时长时不因时长惩罚任何候选', () => {
  const cands = [
    C({ id: 1, trackName: 'Song', artistName: 'Artist', duration: 999 }),
    C({ id: 2, trackName: 'Song', artistName: 'Artist', duration: 5 }),
  ];
  const best = pickBest({ title: 'Song', artist: 'Artist' }, cands);
  assert.ok(best !== null);
});

test('同分取更小 id，保证结果稳定', () => {
  const cands = [
    C({ id: 99, trackName: 'Song', artistName: 'Artist', duration: 200 }),
    C({ id: 7, trackName: 'Song', artistName: 'Artist', duration: 200 }),
  ];
  assert.equal(pickBest({ title: 'Song', artist: 'Artist', durationSec: 200 }, cands)?.id, 7);
});

test('rankCandidates 按分数降序返回全部候选', () => {
  const cands = [
    C({ id: 1, trackName: 'Totally Other', artistName: 'X' }),
    C({ id: 2, trackName: 'Song', artistName: 'Artist', duration: 200 }),
  ];
  const ranked = rankCandidates({ title: 'Song', artist: 'Artist', durationSec: 200 }, cands);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 2);
});

test('艺人字段包含主艺人即视为匹配（去括号后的宽松匹配）', () => {
  const cands = [C({ id: 1, trackName: '七里香', artistName: 'Jay Chou (周杰倫)', duration: 297.2 })];
  const best = pickBest({ title: '七里香', artist: 'Jay Chou', durationSec: 297.2 }, cands);
  assert.equal(best?.id, 1);
});
