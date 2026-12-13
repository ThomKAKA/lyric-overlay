import type { Word } from './models.ts';

export interface KaraokeBound {
  t: number;
  x: number;
}

/**
 * 词级卡拉 OK 的时间→像素折线。
 * 每个词的演唱区间是 [word.t0, word.t1]，因此折点必须落在词的结束时刻与右边界：
 * 若把折点放在词的开始时刻，整行会提前一个词填满。
 */
export function karaokeBounds(
  words: Word[] | null,
  rights: number[],
  lineT0: number,
  lineT1: number,
): KaraokeBound[] {
  if (words && words.length > 0 && words.length === rights.length) {
    const b: KaraokeBound[] = [{ t: words[0].t0, x: 0 }];
    for (let i = 0; i < words.length; i++) b.push({ t: words[i].t1, x: rights[i] });
    return b;
  }
  const width = rights.length ? Math.max(...rights) : 0;
  return [{ t: lineT0, x: 0 }, { t: lineT1, x: width }];
}
