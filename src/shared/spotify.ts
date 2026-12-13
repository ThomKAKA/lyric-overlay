export type RepeatState = 'off' | 'context' | 'track';

export interface SpotifyTrack {
  title: string;
  artist: string;
  uri: string;
  image: string;
}

export interface SpotifyQueue {
  current: SpotifyTrack | null;
  upcoming: SpotifyTrack[];
}

export interface SpotifyUiState {
  connected: boolean;
  shuffle: boolean;
  repeat: RepeatState;
  isPlaying: boolean;
  track: SpotifyTrack | null;
  queue: SpotifyQueue;
  error?: string;
}

export const EMPTY_QUEUE: SpotifyQueue = { current: null, upcoming: [] };

export function nextRepeat(state: RepeatState): RepeatState {
  if (state === 'off') return 'context';
  if (state === 'context') return 'track';
  return 'off';
}

export function repeatLabel(state: RepeatState): string {
  if (state === 'context') return '循环模式：列表循环';
  if (state === 'track') return '循环模式：单曲循环';
  return '循环模式：关闭';
}

const pickImage = (images: unknown): string => {
  if (!Array.isArray(images)) return '';
  for (const img of images) {
    const url = (img as { url?: unknown })?.url;
    if (typeof url === 'string' && url) return url;
  }
  return '';
};

const toTrack = (raw: any): SpotifyTrack | null => {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.name === 'string' ? raw.name : '';
  if (!title) return null;
  const artists = Array.isArray(raw.artists)
    ? raw.artists.map((a: any) => (typeof a?.name === 'string' ? a.name : '')).filter(Boolean).join(' / ')
    : '';
  return {
    title,
    artist: artists,
    uri: typeof raw.uri === 'string' ? raw.uri : '',
    image: pickImage(raw.album?.images),
  };
};

/** Spotify /me/player/queue 的响应转成受控结构，忽略播客等非曲目项。 */
export function normalizeQueue(payload: any): SpotifyQueue {
  const current = toTrack(payload?.currently_playing);
  const list = Array.isArray(payload?.queue) ? payload.queue : [];
  const upcoming = list.map(toTrack).filter((t: SpotifyTrack | null): t is SpotifyTrack => !!t);
  return { current, upcoming };
}
