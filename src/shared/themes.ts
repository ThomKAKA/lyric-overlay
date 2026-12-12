// 主题：配色、流彩取色与进度条。auto 会按当前歌曲动态生成颜色。
export interface ThemeFlow {
  a: string;
  b: string;
  c: string;
  alpha: number;
}

export interface Theme {
  id: string;
  name: string;
  /** 卡片背景（CSS gradient 字符串） */
  cardBg: string;
  /** 卡片代表色（框色跟随主题时显示在取色器中） */
  cardColor: string;
  border: string;
  shadow: string;
  /** 已唱渐变的起始色 */
  textBase: string;
  /** 未唱文字颜色 */
  dim: string;
  /** 下一句预告颜色 */
  next: string;
  /** 强调色（已唱渐变终点，可被自定义颜色覆盖） */
  accent: string;
  /** 进度条填充色 */
  bar: string;
  track: string;
  textShadow: string;
  /** 动效取色（Canvas 动效引擎使用） */
  flow: ThemeFlow;
  /** 可选：该主题的字体栈（不填则继承全局字体） */
  font?: string;
}

const APPLE_FONT = '"Segoe UI Variable Display", "Segoe UI", "Microsoft YaHei UI", sans-serif';

export const THEMES: Theme[] = [
  {
    id: 'auto',
    name: '随心·自适应',
    cardBg: 'linear-gradient(180deg, rgba(32,36,44,0.86), rgba(22,25,31,0.80))',
    cardColor: '#20242c',
    border: 'rgba(255,255,255,0.12)',
    shadow: 'rgba(0,0,0,0.5)',
    textBase: '#f4f7fa',
    dim: 'rgba(240,245,250,0.36)',
    next: 'rgba(240,245,250,0.5)',
    accent: '#7cc4ff',
    bar: '#7cc4ff',
    track: 'rgba(255,255,255,0.14)',
    textShadow: '0 1px 8px rgba(0,0,0,0.45)',
    flow: { a: 'rgba(124,196,255,0.5)', b: 'rgba(160,150,255,0.4)', c: 'rgba(110,220,210,0.32)', alpha: 0.55 },
  },
  {
    id: 'apple-dark',
    name: '苹果·暗',
    cardBg: 'linear-gradient(180deg, rgba(30,30,32,0.84), rgba(22,22,24,0.80))',
    cardColor: '#1e1e20',
    border: 'rgba(255,255,255,0.10)',
    shadow: 'rgba(0,0,0,0.5)',
    textBase: '#f5f5f7',
    dim: 'rgba(235,235,245,0.34)',
    next: 'rgba(235,235,245,0.48)',
    accent: '#0a84ff',
    bar: '#0a84ff',
    track: 'rgba(235,235,245,0.16)',
    textShadow: '0 1px 8px rgba(0,0,0,0.45)',
    flow: { a: 'rgba(10,132,255,0.55)', b: 'rgba(100,210,255,0.38)', c: 'rgba(120,90,255,0.38)', alpha: 0.55 },
    font: APPLE_FONT,
  },
  {
    id: 'apple-light',
    name: '苹果·明',
    cardBg: 'linear-gradient(180deg, rgba(255,255,255,0.82), rgba(242,242,247,0.76))',
    cardColor: '#ffffff',
    border: 'rgba(0,0,0,0.08)',
    shadow: 'rgba(0,0,0,0.14)',
    textBase: '#1c1c1e',
    dim: 'rgba(60,60,67,0.36)',
    next: 'rgba(60,60,67,0.55)',
    accent: '#007aff',
    bar: '#007aff',
    track: 'rgba(60,60,67,0.16)',
    textShadow: 'none',
    flow: { a: 'rgba(0,122,255,0.22)', b: 'rgba(255,149,0,0.18)', c: 'rgba(52,199,89,0.16)', alpha: 0.6 },
    font: APPLE_FONT,
  },
  {
    id: 'lily',
    name: '睡莲',
    cardBg: 'linear-gradient(160deg, rgba(26,46,52,0.82), rgba(11,22,28,0.76))',
    cardColor: '#22333a',
    border: 'rgba(178,220,218,0.22)',
    shadow: 'rgba(4,16,20,0.52)',
    textBase: '#f4fbfa',
    dim: 'rgba(214,235,232,0.38)',
    next: 'rgba(220,238,235,0.45)',
    accent: '#e6a6cf',
    bar: '#a8d8cf',
    track: 'rgba(255,255,255,0.12)',
    textShadow: '0 2px 10px rgba(0,12,16,0.55)',
    flow: { a: 'rgba(168,216,207,0.5)', b: 'rgba(230,166,207,0.45)', c: 'rgba(120,205,225,0.35)', alpha: 0.6 },
  },
  {
    id: 'sunrise',
    name: '日出·印象',
    cardBg: 'linear-gradient(160deg, rgba(38,50,68,0.84), rgba(15,23,38,0.78))',
    cardColor: '#2a3444',
    border: 'rgba(255,200,150,0.20)',
    shadow: 'rgba(6,12,24,0.54)',
    textBase: '#fff6ec',
    dim: 'rgba(240,230,220,0.36)',
    next: 'rgba(245,232,216,0.45)',
    accent: '#ff9d5c',
    bar: '#ffb37a',
    track: 'rgba(255,255,255,0.12)',
    textShadow: '0 2px 10px rgba(8,10,20,0.55)',
    flow: { a: 'rgba(255,157,92,0.55)', b: 'rgba(255,205,150,0.4)', c: 'rgba(120,150,205,0.3)', alpha: 0.6 },
  },
  {
    id: 'poppy',
    name: '罂粟花田',
    cardBg: 'linear-gradient(160deg, rgba(247,239,226,0.82), rgba(236,226,209,0.76))',
    cardColor: '#f5ecdc',
    border: 'rgba(120,90,70,0.20)',
    shadow: 'rgba(90,66,48,0.28)',
    textBase: '#4a3b33',
    dim: 'rgba(74,59,51,0.38)',
    next: 'rgba(74,59,51,0.52)',
    accent: '#c8452f',
    bar: '#c8452f',
    track: 'rgba(74,59,51,0.16)',
    textShadow: 'none',
    flow: { a: 'rgba(200,69,47,0.38)', b: 'rgba(240,180,90,0.34)', c: 'rgba(230,140,120,0.28)', alpha: 0.55 },
  },
  {
    id: 'bridge',
    name: '日本桥',
    cardBg: 'linear-gradient(160deg, rgba(22,50,41,0.82), rgba(10,26,22,0.76))',
    cardColor: '#1a3a30',
    border: 'rgba(190,170,240,0.24)',
    shadow: 'rgba(4,14,10,0.52)',
    textBase: '#f2fbf5',
    dim: 'rgba(210,235,220,0.36)',
    next: 'rgba(216,236,226,0.45)',
    accent: '#c9a7f0',
    bar: '#9fd8b8',
    track: 'rgba(255,255,255,0.12)',
    textShadow: '0 2px 10px rgba(2,12,8,0.55)',
    flow: { a: 'rgba(201,167,240,0.5)', b: 'rgba(159,216,184,0.45)', c: 'rgba(90,170,140,0.32)', alpha: 0.6 },
  },
  {
    id: 'parasol',
    name: '撑阳伞的女人',
    cardBg: 'linear-gradient(160deg, rgba(228,241,249,0.82), rgba(209,230,244,0.75))',
    cardColor: '#e2eef7',
    border: 'rgba(90,120,150,0.20)',
    shadow: 'rgba(60,90,120,0.28)',
    textBase: '#2f4656',
    dim: 'rgba(47,70,86,0.36)',
    next: 'rgba(47,70,86,0.5)',
    accent: '#e0a63c',
    bar: '#e0a63c',
    track: 'rgba(47,70,86,0.16)',
    textShadow: 'none',
    flow: { a: 'rgba(224,166,60,0.34)', b: 'rgba(160,200,230,0.34)', c: 'rgba(255,255,255,0.34)', alpha: 0.55 },
  },
];

export const DEFAULT_THEME = 'lily';

export function getTheme(id: string | undefined | null): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES.find((t) => t.id === DEFAULT_THEME)!;
}
