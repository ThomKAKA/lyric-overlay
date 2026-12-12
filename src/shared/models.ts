export interface Word {
  t0: number;
  t1: number;
  text: string;
}

export interface LyricLine {
  t0: number;
  t1: number;
  text: string;
  /** null 表示该行没有可用的行内时间信息，渲染时退回行级插值。 */
  words: Word[] | null;
}

export interface LyricDoc {
  trackKey: string;
  recordId: number;
  /** estimated: 无真实时间轴，按纯文本等分铺到全曲，仅供兜底显示。 */
  level: 'word' | 'line' | 'estimated';
  offsetMs: number;
  lines: LyricLine[];
  instrumental?: boolean;
}
