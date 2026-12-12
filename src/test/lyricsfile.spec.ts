import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLyricsfile } from '../main/lrclib/lyricsfile.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const fixture = (name: string) =>
  JSON.parse(readFileSync(path.join(root, 'fixtures/lrclib', `${name}.json`), 'utf8'));
const yamlOf = (name: string) => fixture(name).lyricsfile as string;

const ok = (r: ReturnType<typeof parseLyricsfile>) => {
  assert.equal(r.ok, true, `期望解析成功，实际 ${r.ok ? '' : r.reason}`);
  return r.doc;
};

test('英文词级：行内词起点各不相同，保留词级', () => {
  const doc = ok(parseLyricsfile(yamlOf('word-en'), 'k1'));
  assert.equal(doc.level, 'word');
  const line = doc.lines[0];
  assert.equal(line.text, 'The city lights are drifting slowly across the quiet sky');
  assert.equal(line.t0, 19040);
  assert.equal(line.t1, 22894);
  assert.ok(line.words, '应保留词级');
  assert.equal(line.words.length, 10);
  assert.equal(line.words[0].text, 'The ');
  assert.equal(line.words[0].t0, 19040);
});

test('词级：词文本拼接后必须等于行文本', () => {
  const doc = ok(parseLyricsfile(yamlOf('word-en'), 'k1'));
  for (const line of doc.lines) {
    if (!line.words) continue;
    assert.equal(line.words.map((w) => w.text).join(''), line.text);
  }
});

test('词级：词的结束时间由下一个词的起点推导，末词取行结束', () => {
  const doc = ok(parseLyricsfile(yamlOf('word-en'), 'k1'));
  const w = doc.lines[0].words!;
  assert.equal(w[0].t1, w[1].t0);
  assert.equal(w[1].t1, w[2].t0);
  assert.equal(w[w.length - 1].t1, 22894);
});

test('CJK 假词级：单行只有一个词且等于整行，必须降级为行级', () => {
  const doc = ok(parseLyricsfile(yamlOf('word-cjk'), 'k2'));
  const line = doc.lines[0];
  assert.equal(line.text, '晚风轻轻吹过安静的街道');
  assert.equal(line.words, null, '退化词数组必须降级');
  assert.equal(doc.level, 'line');
});

test('CJK 假词级：所有词起点相同也必须降级', () => {
  const y = `version: '1.0'
lines:
- text: '你好世界'
  start_ms: 1000
  end_ms: 2000
  words:
  - text: '你好'
    start_ms: 1000
  - text: '世界'
    start_ms: 1000
`;
  const doc = ok(parseLyricsfile(y, 'k3'));
  assert.equal(doc.lines[0].words, null);
});

test('行级：无 words 字段，words 为 null', () => {
  const doc = ok(parseLyricsfile(yamlOf('line-only'), 'k4'));
  assert.equal(doc.level, 'line');
  assert.equal(doc.lines[0].text, 'Hello');
  assert.equal(doc.lines[0].t0, 35950);
  assert.equal(doc.lines[0].t1, 38500);
  assert.equal(doc.lines[0].words, null);
});

test('行级：空文本行必须保留（间奏占位），不能被丢弃', () => {
  const doc = ok(parseLyricsfile(yamlOf('line-only'), 'k4'));
  const empties = doc.lines.filter((l) => l.text === '');
  assert.ok(empties.length >= 2, `应保留空行，实际 ${empties.length}`);
  assert.ok(empties[0].t1 > empties[0].t0, '空行仍需有效时间区间');
});

test('纯音乐：lines 为空且标记 instrumental', () => {
  const doc = ok(parseLyricsfile(yamlOf('instrumental'), 'k5'));
  assert.equal(doc.instrumental, true);
  assert.deepEqual(doc.lines, []);
});

test('畸形 YAML：返回类型化失败而不是抛异常', () => {
  const r = parseLyricsfile('lines:\n  - text: "unterminated\n   bad: [', 'k6');
  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.reason, 'yaml');
});

test('结构不符：YAML 合法但缺 lines，返回 shape 失败', () => {
  const r = parseLyricsfile("version: '1.0'\nmetadata:\n  title: x\n", 'k7');
  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.reason, 'shape');
});

test('数值型文本必须强制转成字符串，不能变成 number', () => {
  const y = `version: '1.0'
lines:
- text: 1999
  start_ms: 0
  end_ms: 1000
`;
  const doc = ok(parseLyricsfile(y, 'k8'));
  assert.equal(typeof doc.lines[0].text, 'string');
  assert.equal(doc.lines[0].text, '1999');
});

test('含冒号与特殊字符的文本不能被 YAML 误解析', () => {
  const y = `version: '1.0'
lines:
- text: 'Time: 3:30 - yeah'
  start_ms: 0
  end_ms: 1000
- text: '50% off'
  start_ms: 1000
  end_ms: 2000
`;
  const doc = ok(parseLyricsfile(y, 'k9'));
  assert.equal(doc.lines[0].text, 'Time: 3:30 - yeah');
  assert.equal(doc.lines[1].text, '50% off');
});

test('行按起点升序输出', () => {
  const y = `version: '1.0'
lines:
- text: b
  start_ms: 2000
  end_ms: 3000
- text: a
  start_ms: 1000
  end_ms: 2000
`;
  const doc = ok(parseLyricsfile(y, 'k10'));
  assert.deepEqual(doc.lines.map((l) => l.text), ['a', 'b']);
});

test('doc 携带 trackKey', () => {
  const doc = ok(parseLyricsfile(yamlOf('line-only'), 'my-key'));
  assert.equal(doc.trackKey, 'my-key');
});

test('缺 start_ms 的行被跳过而不是产生 NaN', () => {
  const y = `version: '1.0'
lines:
- text: good
  start_ms: 1000
  end_ms: 2000
- text: broken
  end_ms: 3000
`;
  const doc = ok(parseLyricsfile(y, 'k11'));
  assert.equal(doc.lines.length, 1);
  assert.equal(doc.lines[0].text, 'good');
  assert.ok(Number.isFinite(doc.lines[0].t0));
  assert.ok(Number.isFinite(doc.lines[0].t1));
});

const plainYaml = (durationMs?: number) => `version: '1.0'
metadata:
  instrumental: false${durationMs === undefined ? '' : `\n  duration_ms: ${durationMs}`}
lines: []
plain: |-
  第一行歌词
  第二行歌词
  第三行歌词
`;

test('无时间轴纯文本：按行等分铺满全曲，level 为 estimated', () => {
  const doc = ok(parseLyricsfile(plainYaml(60000), 'ke1'));
  assert.equal(doc.level, 'estimated');
  assert.equal(doc.lines.length, 3);
  assert.equal(doc.lines[0].t0, 0);
  assert.equal(doc.lines[0].t1, 20000);
  assert.equal(doc.lines[1].t0, 20000);
  assert.equal(doc.lines[2].t1, 60000);
  assert.equal(doc.lines[0].words, null);
});

test('缺 lines 但只有 plain 也不判为结构不符', () => {
  const y = `version: '1.0'
metadata:
  duration_ms: 30000
plain: |-
  甲
  乙
`;
  const doc = ok(parseLyricsfile(y, 'ke2'));
  assert.equal(doc.level, 'estimated');
  assert.equal(doc.lines.length, 2);
});

test('plain 缺时长且无兜底时长时不做估计，保持空行级文档', () => {
  const doc = ok(parseLyricsfile(plainYaml(), 'ke3'));
  assert.equal(doc.level, 'line');
  assert.deepEqual(doc.lines, []);
});

test('plain 缺时长但传入兜底时长时仍可估计', () => {
  const doc = ok(parseLyricsfile(plainYaml(), 'ke4', 0, 45000));
  assert.equal(doc.level, 'estimated');
  assert.equal(doc.lines[2].t1, 45000);
});
