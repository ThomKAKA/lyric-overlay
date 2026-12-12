export interface RawTrack {
  title: string;
  artist: string;
}

export interface NormalizedTrack {
  /** 主查询形式：保留括号与标点（实测去掉标点后命中归零）。 */
  title: string;
  /** 主艺人：剥括号、截断 feat.、多艺人取第一段。 */
  artist: string;
  /** 搜索回退用的标题：剥除括号组与官方后缀。 */
  titleAlt: string;
  /** 搜索回退用的完整艺人原串。 */
  artistAlt: string;
}

const ZERO_WIDTH = /[\u200B-\u200D\uFEFF\u00AD]/g;
const CONTROL = /[\u0000-\u001F\u007F]/g;
const BRACKET_GROUP =
  /[([{<【「『〈《〔][^()[\]{}<>【】「」『』〈《〕]*[)\]}>】」』〉》〕]/g;
const FEAT = /\s+(?:feat\.?|ft\.?|featuring|f\/|w\/)\s+/i;
const MULTI_ARTIST = /\s*[,\/]\s*/;
const OFFICIAL_SUFFIX =
  /\s+[-–]\s+(?:official\s+audio|official\s+video|official\s+lyric\s+video|lyric\s+video|visualizer|audio|hd|4k|mv)\s*$/i;
const LEADING_TRACK_NO = /^\s*\d{1,2}[.)]\s+/;

/** NFKC + 去零宽/控制字符 + 折叠空白 + 去首尾空白。 */
export function clean(s: string): string {
  return String(s ?? '')
    .normalize('NFKC')
    .replace(ZERO_WIDTH, '')
    .replace(CONTROL, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 反复剥除最内层括号组直到稳定，可处理 (Live at X [Remix]) 这类嵌套。 */
export function stripBrackets(s: string): string {
  let cur = s;
  let prev: string;
  do {
    prev = cur;
    cur = cur.replace(BRACKET_GROUP, '');
  } while (cur !== prev);
  return cur.replace(/\s+/g, ' ').trim();
}

/** 用于比较的形式：clean + 小写。保留括号与标点，差异会体现在相似度上。 */
export function cmpText(s: string): string {
  return clean(s).toLowerCase();
}

/** 用于艺人比较的形式：再剥一次括号，使「Jay Chou (周杰倫)」能匹配「Jay Chou」。 */
export function cmpArtist(s: string): string {
  return stripBrackets(clean(s)).toLowerCase();
}

export function normalizeTrack(raw: RawTrack): NormalizedTrack {
  const title = clean(raw.title);
  const artistAlt = clean(raw.artist);

  let artist = stripBrackets(artistAlt);
  const feat = artist.split(FEAT)[0];
  if (feat) artist = feat;
  artist = artist.split(MULTI_ARTIST)[0]?.trim() ?? '';
  artist = artist.replace(/^[\s\-–—:;]+|[\s\-–—:;]+$/g, '');

  let titleAlt = stripBrackets(title);
  titleAlt = titleAlt.replace(OFFICIAL_SUFFIX, '');
  titleAlt = titleAlt.replace(LEADING_TRACK_NO, '');
  titleAlt = titleAlt.replace(/^[\s\-–—:;]+|[\s\-–—:;]+$/g, '');

  return { title, artist, titleAlt, artistAlt };
}
