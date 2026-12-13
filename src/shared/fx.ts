// 动效清单：id 用于持久化，name 显示在工具栏。
// ownerTheme 为专属动效的所属主题；用字符串避免 shared/fx 依赖 shared/themes。
export type FxId =
  | 'none'
  | 'flow'
  | 'ripple'
  | 'stars'
  | 'aurora'
  | 'breath'
  | 'rain'
  | 'bokeh'
  | 'stripes'
  | 'petals'
  | 'sheen'
  | 'mist'
  | 'craters'
  | 'veils'
  | 'gyre'
  | 'dust'
  | 'bands'
  | 'halo'
  | 'icehalo'
  | 'vortex'
  | 'spotlight'
  | 'softlight'
  | 'lilies'
  | 'rays'
  | 'field'
  | 'fireflies'
  | 'breeze';

export interface FxDef {
  id: FxId;
  name: string;
  /** 专属动效的所属主题 id；缺省表示通用动效。 */
  ownerTheme?: string;
}

export const FX_LIST: FxDef[] = [
  { id: 'none', name: '无' },
  { id: 'flow', name: '流光' },
  { id: 'ripple', name: '涟漪' },
  { id: 'stars', name: '星尘' },
  { id: 'aurora', name: '极光' },
  { id: 'breath', name: '呼吸' },
  { id: 'rain', name: '雨丝' },
  { id: 'bokeh', name: '光斑' },
  { id: 'stripes', name: '条纹' },
  { id: 'petals', name: '花瓣' },
  { id: 'sheen', name: '扫光' },
  { id: 'mist', name: '薄雾' },
  { id: 'craters', name: '环形山', ownerTheme: 'mercury' },
  { id: 'veils', name: '硫磺纱', ownerTheme: 'venus' },
  { id: 'gyre', name: '洋流', ownerTheme: 'earth' },
  { id: 'dust', name: '风沙', ownerTheme: 'mars' },
  { id: 'bands', name: '风暴带', ownerTheme: 'jupiter' },
  { id: 'halo', name: '光环', ownerTheme: 'saturn' },
  { id: 'icehalo', name: '冰环', ownerTheme: 'uranus' },
  { id: 'vortex', name: '深涡', ownerTheme: 'neptune' },
  { id: 'spotlight', name: '聚光', ownerTheme: 'apple-dark' },
  { id: 'softlight', name: '柔光', ownerTheme: 'apple-light' },
  { id: 'lilies', name: '莲池', ownerTheme: 'lily' },
  { id: 'rays', name: '晨芒', ownerTheme: 'sunrise' },
  { id: 'field', name: '花浪', ownerTheme: 'poppy' },
  { id: 'fireflies', name: '萤火', ownerTheme: 'bridge' },
  { id: 'breeze', name: '微风', ownerTheme: 'parasol' },
];

export const FX_FALLBACK: FxId = 'flow';

const IDS: ReadonlySet<string> = new Set(FX_LIST.map((f) => f.id));
const BY_ID: ReadonlyMap<string, FxDef> = new Map(FX_LIST.map((f) => [f.id, f]));

export function fxDef(id: unknown): FxDef | undefined {
  return typeof id === 'string' ? BY_ID.get(id) : undefined;
}

export function isFxAllowed(id: unknown, themeId: string | null | undefined): boolean {
  const def = fxDef(id);
  if (!def) return false;
  return def.ownerTheme === undefined || def.ownerTheme === themeId;
}

export function fxGroupsFor(themeId: string | null | undefined): { generic: FxDef[]; exclusive: FxDef[] } {
  const generic: FxDef[] = [];
  const exclusive: FxDef[] = [];
  for (const f of FX_LIST) {
    if (f.ownerTheme === undefined) generic.push(f);
    else if (f.ownerTheme === themeId) exclusive.push(f);
  }
  return { generic, exclusive };
}

export function fxOptionsFor(themeId: string | null | undefined): FxDef[] {
  const { generic, exclusive } = fxGroupsFor(themeId);
  return [...generic, ...exclusive];
}

export function normalizeFxFor(id: unknown, themeId: string | null | undefined): FxId {
  return isFxAllowed(id, themeId) ? (id as FxId) : FX_FALLBACK;
}

export function normalizeFx(id: unknown): FxId {
  return typeof id === 'string' && IDS.has(id) ? (id as FxId) : FX_FALLBACK;
}
