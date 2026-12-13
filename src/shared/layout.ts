export interface LayoutMode {
  compact: boolean;
  wide: boolean;
  tall: boolean;
  mini: boolean;
}

/** 窗口形状决定控制密度：极小窗只留 BB-8，矮/窄收起次要控制，高窗切队列，宽窗展开全部。 */
export function layoutFor(w: number, h: number): LayoutMode {
  const tall = h >= 340;
  const mini = w <= 220 && h <= 120;
  return {
    mini,
    tall,
    compact: !tall && !mini && (w < 620 || h < 150),
    wide: !tall && !mini && w >= 820,
  };
}
