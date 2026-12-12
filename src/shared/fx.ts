// 动效清单（主题与动效解耦）：id 用于持久化，name 显示在工具栏。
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
  | 'mist';

export const FX_LIST: { id: FxId; name: string }[] = [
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
];

const IDS = new Set<string>(FX_LIST.map((f) => f.id));

export function normalizeFx(id: unknown): FxId {
  return typeof id === 'string' && IDS.has(id) ? (id as FxId) : 'flow';
}
