export interface LayoutMode {
  compact: boolean;
  wide: boolean;
  tall: boolean;
  mini: boolean;
}

/** 窗口形状决定控制密度：极小窗只留 BB-8，竖高窗切队列，矮/窄收起次要控制，宽窗展开全部。 */
export function layoutFor(w: number, h: number): LayoutMode {
  // 只有明显偏竖的窗口才切队列，避免宽而高的横窗出现大片空队列。
  const tall = h >= 340 && h >= w * 0.8;
  const mini = w <= 220 && h <= 120;
  return {
    mini,
    tall,
    compact: !tall && !mini && (w < 620 || h < 150),
    wide: !tall && !mini && w >= 820,
  };
}
