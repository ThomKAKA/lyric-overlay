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
  /** 下拉分组：行星 / 智能 / 经典 / 油画 */
  group?: 'planet' | 'smart' | 'classic' | 'art';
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
  // ---------- 太阳系八大行星 ----------
  {
    id: 'mercury',
    name: '水星 · 银辉',
    group: 'planet',
    cardBg: 'linear-gradient(115deg, rgba(255,245,235,0.10) 0%, rgba(255,255,255,0) 34%), linear-gradient(165deg, rgba(62,58,54,0.88), rgba(26,24,23,0.82))',
    cardColor: '#3a3531',
    border: 'rgba(226,212,198,0.22)',
    shadow: 'rgba(8,8,10,0.55)',
    textBase: '#f6f2ec',
    dim: 'rgba(238,230,220,0.36)',
    next: 'rgba(238,230,220,0.52)',
    accent: '#d9c3a5',
    bar: '#cdb89c',
    track: 'rgba(255,255,255,0.13)',
    textShadow: '0 2px 10px rgba(0,0,0,0.5)',
    flow: { a: 'rgba(207,186,160,0.5)', b: 'rgba(150,160,170,0.4)', c: 'rgba(220,210,195,0.3)', alpha: 0.55 },
  },
  {
    id: 'venus',
    name: '金星 · 晨光',
    group: 'planet',
    cardBg: 'radial-gradient(120% 100% at 18% 0%, rgba(255,220,150,0.18), rgba(255,220,150,0) 58%), linear-gradient(160deg, rgba(70,50,20,0.88), rgba(34,23,9,0.82))',
    cardColor: '#463214',
    border: 'rgba(255,210,120,0.24)',
    shadow: 'rgba(30,16,4,0.55)',
    textBase: '#fff7e5',
    dim: 'rgba(250,236,208,0.38)',
    next: 'rgba(250,236,208,0.54)',
    accent: '#ffc75a',
    bar: '#ffd47e',
    track: 'rgba(255,245,220,0.14)',
    textShadow: '0 2px 10px rgba(30,16,0,0.55)',
    flow: { a: 'rgba(255,199,90,0.55)', b: 'rgba(255,160,90,0.4)', c: 'rgba(255,238,190,0.3)', alpha: 0.6 },
  },
  {
    id: 'earth',
    name: '地球 · 蔚蓝',
    group: 'planet',
    cardBg: 'radial-gradient(90% 70% at 78% 108%, rgba(96,220,180,0.16), rgba(96,220,180,0) 60%), linear-gradient(160deg, rgba(18,46,68,0.86), rgba(8,24,36,0.82))',
    cardColor: '#12304a',
    border: 'rgba(130,210,255,0.22)',
    shadow: 'rgba(2,12,22,0.55)',
    textBase: '#f1f9ff',
    dim: 'rgba(214,236,250,0.36)',
    next: 'rgba(214,236,250,0.52)',
    accent: '#6fd6ff',
    bar: '#74dcff',
    track: 'rgba(220,240,255,0.14)',
    textShadow: '0 2px 10px rgba(0,10,20,0.55)',
    flow: { a: 'rgba(111,214,255,0.5)', b: 'rgba(122,224,168,0.42)', c: 'rgba(255,255,255,0.28)', alpha: 0.6 },
  },
  {
    id: 'mars',
    name: '火星 · 赤尘',
    group: 'planet',
    cardBg: 'radial-gradient(100% 80% at 82% 8%, rgba(255,140,90,0.14), rgba(255,140,90,0) 60%), linear-gradient(160deg, rgba(74,32,22,0.88), rgba(30,13,9,0.82))',
    cardColor: '#4a2016',
    border: 'rgba(255,140,90,0.24)',
    shadow: 'rgba(20,6,2,0.55)',
    textBase: '#fff2ea',
    dim: 'rgba(248,220,208,0.36)',
    next: 'rgba(248,220,208,0.52)',
    accent: '#ff8258',
    bar: '#ff9268',
    track: 'rgba(255,225,215,0.14)',
    textShadow: '0 2px 10px rgba(22,6,0,0.55)',
    flow: { a: 'rgba(255,130,88,0.52)', b: 'rgba(210,90,60,0.4)', c: 'rgba(255,200,170,0.28)', alpha: 0.6 },
  },
  {
    id: 'jupiter',
    name: '木星 · 风暴',
    group: 'planet',
    cardBg: 'linear-gradient(180deg, rgba(255,230,190,0.10) 0 18%, rgba(120,70,40,0.12) 18% 34%, rgba(255,230,190,0.08) 34% 52%, rgba(120,70,40,0.10) 52% 70%, rgba(255,230,190,0.06) 70% 100%), linear-gradient(160deg, rgba(68,48,32,0.9), rgba(32,22,15,0.84))',
    cardColor: '#453022',
    border: 'rgba(240,200,150,0.22)',
    shadow: 'rgba(20,12,6,0.55)',
    textBase: '#fff5e8',
    dim: 'rgba(246,230,210,0.36)',
    next: 'rgba(246,230,210,0.52)',
    accent: '#f0b276',
    bar: '#f2b983',
    track: 'rgba(255,235,210,0.14)',
    textShadow: '0 2px 10px rgba(24,12,4,0.55)',
    flow: { a: 'rgba(240,178,118,0.5)', b: 'rgba(214,106,74,0.42)', c: 'rgba(245,226,196,0.3)', alpha: 0.6 },
  },
  {
    id: 'saturn',
    name: '土星 · 光环',
    group: 'planet',
    cardBg: 'radial-gradient(120% 90% at 50% 130%, rgba(255,235,170,0.20), rgba(255,235,170,0) 55%), linear-gradient(165deg, rgba(60,50,28,0.9), rgba(28,24,14,0.84))',
    cardColor: '#3c321c',
    border: 'rgba(255,232,160,0.24)',
    shadow: 'rgba(18,12,4,0.55)',
    textBase: '#fffaea',
    dim: 'rgba(248,238,206,0.36)',
    next: 'rgba(248,238,206,0.52)',
    accent: '#f6dd94',
    bar: '#f9e6a6',
    track: 'rgba(255,245,215,0.14)',
    textShadow: '0 2px 10px rgba(18,12,0,0.55)',
    flow: { a: 'rgba(246,221,148,0.5)', b: 'rgba(206,190,150,0.4)', c: 'rgba(255,246,214,0.3)', alpha: 0.6 },
  },
  {
    id: 'uranus',
    name: '天王星 · 冰蓝',
    group: 'planet',
    cardBg: 'linear-gradient(120deg, rgba(190,255,248,0.12) 0%, rgba(190,255,248,0) 38%), linear-gradient(160deg, rgba(20,54,60,0.86), rgba(8,26,30,0.82))',
    cardColor: '#163a40',
    border: 'rgba(150,240,230,0.24)',
    shadow: 'rgba(2,14,16,0.55)',
    textBase: '#effdff',
    dim: 'rgba(212,244,240,0.36)',
    next: 'rgba(212,244,240,0.52)',
    accent: '#8df0e4',
    bar: '#9ef3e9',
    track: 'rgba(215,250,245,0.14)',
    textShadow: '0 2px 10px rgba(0,14,16,0.55)',
    flow: { a: 'rgba(141,240,228,0.5)', b: 'rgba(120,210,220,0.4)', c: 'rgba(226,255,250,0.3)', alpha: 0.6 },
  },
  {
    id: 'neptune',
    name: '海王星 · 深蓝',
    group: 'planet',
    cardBg: 'radial-gradient(110% 100% at 20% 0%, rgba(110,150,255,0.20), rgba(110,150,255,0) 60%), linear-gradient(160deg, rgba(18,30,74,0.9), rgba(7,13,40,0.85))',
    cardColor: '#121e4a',
    border: 'rgba(120,160,255,0.24)',
    shadow: 'rgba(2,6,20,0.6)',
    textBase: '#eef4ff',
    dim: 'rgba(210,224,255,0.36)',
    next: 'rgba(210,224,255,0.52)',
    accent: '#6f9bff',
    bar: '#7aa4ff',
    track: 'rgba(215,228,255,0.14)',
    textShadow: '0 2px 10px rgba(0,4,18,0.6)',
    flow: { a: 'rgba(111,155,255,0.5)', b: 'rgba(150,120,255,0.4)', c: 'rgba(120,220,255,0.3)', alpha: 0.6 },
  },
  // ---------- 智能与经典 ----------
  {
    id: 'auto',
    name: '随心·自适应',
    group: 'smart',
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
    group: 'classic',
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
    group: 'classic',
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
    group: 'art',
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
    group: 'art',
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
    group: 'art',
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
    group: 'art',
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
    group: 'art',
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

export const DEFAULT_THEME = 'earth';

export function getTheme(id: string | undefined | null): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES.find((t) => t.id === DEFAULT_THEME)!;
}
