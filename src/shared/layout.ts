export interface LayoutMode {
  compact: boolean;
  wide: boolean;
  tall: boolean;
}

/** 窗口形状决定控制密度：矮/窄收起次要控制，高窗切队列，宽窗展开全部。 */
export function layoutFor(w: number, h: number): LayoutMode {
  const tall = h >= 340;
  return {
    tall,
    compact: !tall && (w < 620 || h < 150),
    wide: !tall && w >= 820,
  };
}
