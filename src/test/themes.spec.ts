import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, DEFAULT_THEME, getTheme } from '../shared/themes.ts';

const planets = THEMES.filter((t) => t.group === 'planet');

test('八大行星主题齐全且 id 唯一', () => {
  const ids = planets.map((t) => t.id);
  assert.deepEqual(ids, ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
});

test('行星主题都带完整配色与卡片渐变', () => {
  for (const t of planets) {
    for (const key of ['cardBg', 'cardColor', 'border', 'shadow', 'textBase', 'dim', 'next', 'accent', 'bar', 'track', 'textShadow'] as const) {
      assert.ok(String(t[key]).trim().length > 0, `${t.id}.${key} 为空`);
    }
    assert.match(t.cardBg, /gradient\(/, `${t.id} 缺少渐变`);
    for (const c of [t.flow.a, t.flow.b, t.flow.c]) assert.match(c, /^rgba?\(/, `${t.id} 流彩取色非法`);
  }
});

test('未知主题回退到默认主题', () => {
  assert.equal(getTheme('no-such-theme').id, DEFAULT_THEME);
  assert.equal(getTheme(undefined).id, DEFAULT_THEME);
  assert.equal(getTheme(DEFAULT_THEME).id, DEFAULT_THEME);
});
