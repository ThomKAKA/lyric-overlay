import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FX_LIST, FX_FALLBACK, fxDef, isFxAllowed, fxGroupsFor, fxOptionsFor, normalizeFxFor,
} from '../shared/fx.ts';
import { THEMES } from '../shared/themes.ts';

const GENERIC_IDS = ['flow', 'ripple', 'stars', 'aurora', 'breath', 'rain', 'bokeh', 'stripes', 'petals', 'sheen', 'mist'];
const nonAuto = THEMES.filter((t) => t.id !== 'auto');
const exclusives = FX_LIST.filter((f) => f.ownerTheme !== undefined);

test('动效注册表完整且 id/名称唯一', () => {
  assert.equal(FX_LIST.length, 27);
  assert.equal(new Set(FX_LIST.map((f) => f.id)).size, FX_LIST.length);
  assert.equal(new Set(FX_LIST.map((f) => f.name)).size, FX_LIST.length);
  assert.equal(FX_LIST[0].id, 'none');
});

test('11 种通用动效全部保留且不归属任何主题', () => {
  for (const id of GENERIC_IDS) {
    const def = fxDef(id);
    assert.ok(def, `缺少通用动效 ${id}`);
    assert.equal(def.ownerTheme, undefined, `${id} 不应有 ownerTheme`);
  }
  assert.equal(fxDef('none')?.ownerTheme, undefined);
});

test('每个非 auto 主题恰好一个专属动效', () => {
  for (const t of nonAuto) {
    const owned = FX_LIST.filter((f) => f.ownerTheme === t.id);
    assert.equal(owned.length, 1, `${t.id} 专属动效数量 ${owned.length}`);
  }
  assert.equal(exclusives.length, nonAuto.length);
});

test('专属动效归属合法且互不重复', () => {
  const themeIds = new Set(THEMES.map((t) => t.id));
  const owners = new Set<string>();
  for (const f of exclusives) {
    assert.ok(themeIds.has(f.ownerTheme!), `${f.id} 的 ownerTheme 不存在: ${f.ownerTheme}`);
    assert.notEqual(f.ownerTheme, 'auto');
    assert.ok(!owners.has(f.ownerTheme!), `主题 ${f.ownerTheme} 拥有多个专属动效`);
    owners.add(f.ownerTheme!);
  }
});

test('通用动效在任意主题下都可用', () => {
  for (const id of [...GENERIC_IDS, 'none']) {
    for (const theme of ['auto', 'earth', 'saturn', 'no-such-theme', undefined]) {
      assert.equal(isFxAllowed(id, theme), true, `${id} 在 ${theme} 下应可用`);
    }
  }
});

test('专属动效只在所属主题下可用', () => {
  assert.equal(isFxAllowed('halo', 'saturn'), true);
  assert.equal(isFxAllowed('halo', 'earth'), false);
  assert.equal(isFxAllowed('halo', 'auto'), false);
  assert.equal(isFxAllowed('halo', null), false);
  assert.equal(isFxAllowed('no-such-fx', 'saturn'), false);
});

test('fxOptionsFor 按主题过滤', () => {
  const auto = fxOptionsFor('auto').map((f) => f.id);
  assert.equal(auto.length, 12);
  assert.ok(!auto.some((id) => exclusives.some((f) => f.id === id)));

  const saturn = fxOptionsFor('saturn').map((f) => f.id);
  assert.equal(saturn.length, 13);
  assert.ok(saturn.includes('halo'));
  assert.ok(saturn.includes('flow'));

  const earth = fxOptionsFor('earth').map((f) => f.id);
  assert.ok(earth.includes('gyre'));
  assert.ok(!earth.includes('halo'));
});

test('fxGroupsFor 分组正确', () => {
  const auto = fxGroupsFor('auto');
  assert.equal(auto.generic.length, 12);
  assert.equal(auto.exclusive.length, 0);

  const saturn = fxGroupsFor('saturn');
  assert.equal(saturn.generic.length, 12);
  assert.deepEqual(saturn.exclusive.map((f) => f.id), ['halo']);
});

test('normalizeFxFor 对非法组合确定性回退', () => {
  assert.equal(normalizeFxFor('halo', 'saturn'), 'halo');
  assert.equal(normalizeFxFor('halo', 'earth'), FX_FALLBACK);
  assert.equal(normalizeFxFor('halo', 'auto'), FX_FALLBACK);
  assert.equal(normalizeFxFor('bogus', 'earth'), FX_FALLBACK);
  assert.equal(normalizeFxFor(undefined, 'earth'), FX_FALLBACK);
  assert.equal(normalizeFxFor(null, 'earth'), FX_FALLBACK);
  assert.equal(normalizeFxFor('none', 'auto'), 'none');
});

test('回退值自身是通用动效', () => {
  assert.equal(fxDef(FX_FALLBACK)?.ownerTheme, undefined);
  assert.equal(isFxAllowed(FX_FALLBACK, 'auto'), true);
});
