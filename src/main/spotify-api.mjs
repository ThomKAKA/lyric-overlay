// 可选 Spotify Web API：PKCE 授权、令牌加密存储、循环/随机与队列读取。
// 不参与基础播放控制；未连接时应用仍可完全离线使用。
import { net, safeStorage, shell } from 'electron';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { challengeFor, makeVerifier } from '../shared/pkce.ts';
import { EMPTY_QUEUE, normalizeQueue } from '../shared/spotify.ts';

const AUTH = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const SCOPES = 'user-read-playback-state user-modify-playback-state';
const POLL_MS = 3000;

const html = (title, body) =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title>` +
  `<body style="font-family:system-ui,'Microsoft YaHei',sans-serif;background:#10141c;color:#eef2f7;display:grid;place-items:center;height:100vh;margin:0">` +
  `<div style="text-align:center;line-height:1.7;max-width:420px"><h2 style="font-weight:600">${title}</h2><p style="color:#aab4c2">${body}</p></div></body>`;

export class SpotifyWeb {
  constructor({ redirectUri, getClientId, getAuthBlob, saveAuthBlob, onState, log }) {
    this.redirectUri = redirectUri;
    this.getClientId = getClientId;
    this.getAuthBlob = getAuthBlob;
    this.saveAuthBlob = saveAuthBlob;
    this.onState = onState;
    this.log = log;
    this.tokens = null;
    this.server = null;
    this.serverTimer = null;
    this.pollTimer = null;
    this.polling = false;
    this.active = false;
    this.last = { connected: false, shuffle: false, repeat: 'off', isPlaying: false, track: null, queue: EMPTY_QUEUE };
  }

  get connected() {
    return !!this.tokens?.access_token;
  }

  get status() {
    return this.last;
  }

  init() {
    const blob = this.getAuthBlob();
    if (!blob) return;
    try {
      const json = safeStorage.decryptString(Buffer.from(blob, 'base64'));
      const t = JSON.parse(json);
      if (t && typeof t.access_token === 'string') this.tokens = t;
    } catch (e) {
      this.log(`[spotify] token decrypt failed ${e?.message ?? e}`);
    }
    if (this.connected) this.startPolling();
  }

  setActive(on) {
    this.active = !!on;
    if (this.active && this.connected) this.startPolling();
    else this.stopPolling();
  }

  async beginAuth(clientId) {
    const id = String(clientId || '').trim();
    if (!id) throw new Error('请先填写 Client ID');
    const verifier = makeVerifier();
    const challenge = challengeFor(verifier);
    const state = Buffer.from(randomBytes(16)).toString('hex');
    await this.closeServer();

    const url = new URL(`${AUTH}/authorize`);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: id,
      redirect_uri: this.redirectUri,
      scope: SCOPES,
      code_challenge_method: 'S256',
      code_challenge: challenge,
      state,
    }).toString();

    await new Promise((resolve, reject) => {
      const server = http.createServer(async (req, res) => {
        const u = new URL(req.url || '/', this.redirectUri);
        if (u.pathname !== '/callback') {
          res.writeHead(404).end();
          return;
        }
        const deny = u.searchParams.get('error');
        if (deny) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html('授权未完成', `Spotify 返回：${deny}`));
          this.emit({ error: `已取消授权（${deny}）` });
          this.closeServer();
          return;
        }
        if (u.searchParams.get('state') !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }).end(html('授权失败', 'state 校验不通过，请回到应用重试。'));
          return;
        }
        const code = u.searchParams.get('code');
        if (!code) {
          res.writeHead(400).end();
          return;
        }
        try {
          await this.exchange(code, verifier, id);
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html('连接成功', '可以关闭此页面，回到桌面歌词继续操作。'));
          this.closeServer();
          this.startPolling();
          await this.poll();
        } catch (e) {
          const msg = String(e?.message ?? e);
          this.log(`[spotify] exchange failed ${msg}`);
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' }).end(html('连接失败', msg));
          this.emit({ error: `授权失败：${msg}` });
          this.closeServer();
        }
      });
      this.server = server;
      server.once('error', (e) => {
        this.server = null;
        reject(e?.code === 'EADDRINUSE'
          ? new Error('回调端口 8737 已被占用，请关闭占用程序后重试')
          : e);
      });
      server.listen(8737, '127.0.0.1', () => {
        this.log(`[spotify] authorize opened ${this.redirectUri}`);
        shell.openExternal(url.toString()).catch(() => {});
        this.serverTimer = setTimeout(() => {
          this.closeServer();
          this.emit({ error: '授权等待超时，请重新点击“保存并授权”' });
        }, 5 * 60 * 1000);
        resolve();
      });
    });
  }

  async exchange(code, verifier, clientId) {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirectUri,
      client_id: clientId,
      code_verifier: verifier,
    });
    const r = await net.fetch(`${AUTH}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!r.ok) throw new Error(`换取令牌失败 (${r.status})`);
    const t = await r.json();
    this.tokens = {
      access_token: t.access_token,
      refresh_token: t.refresh_token,
      expires_at: Date.now() + (Number(t.expires_in) || 3600) * 1000,
    };
    this.saveTokens();
  }

  saveTokens() {
    try {
      if (!safeStorage.isEncryptionAvailable()) {
        this.log('[spotify] safeStorage unavailable; token kept in memory only');
        return;
      }
      const enc = safeStorage.encryptString(JSON.stringify(this.tokens)).toString('base64');
      this.saveAuthBlob(enc);
    } catch (e) {
      this.log(`[spotify] token save failed ${e?.message ?? e}`);
    }
  }

  disconnect() {
    this.tokens = null;
    this.stopPolling();
    this.closeServer();
    try { this.saveAuthBlob(''); } catch {}
    this.last = { ...this.last, connected: false, shuffle: false, repeat: 'off', track: null, queue: EMPTY_QUEUE, error: undefined };
    this.emit({});
  }

  startPolling() {
    if (this.pollTimer || !this.connected || !this.active) return;
    this.poll();
    this.pollTimer = setInterval(() => this.poll(), POLL_MS);
  }

  stopPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  async refreshNow() {
    try { await this.poll(); } catch (e) { this.log(`[spotify] refresh ${e?.message ?? e}`); }
  }

  async poll() {
    if (!this.connected || this.polling || !this.active) return;
    this.polling = true;
    try {
      if (Date.now() > (this.tokens.expires_at || 0) - 60_000) await this.refresh();
      const player = await this.req('/me/player');
      if (!player) {
        this.last = { connected: true, shuffle: false, repeat: 'off', isPlaying: false, track: null, queue: this.last.queue, idle: true };
        this.emit({});
        return;
      }
      let queue = this.last.queue;
      try {
        const raw = await this.req('/me/player/queue');
        if (raw) queue = normalizeQueue(raw);
      } catch (e) {
        this.log(`[spotify] queue ${e?.message ?? e}`);
      }
      const item = player.item;
      this.last = {
        connected: true,
        shuffle: player.shuffle_state === true,
        repeat: player.repeat_state === 'track' || player.repeat_state === 'context' ? player.repeat_state : 'off',
        isPlaying: player.is_playing === true,
        track: item ? {
          title: String(item.name || ''),
          artist: Array.isArray(item.artists) ? item.artists.map((a) => a?.name).filter(Boolean).join(' / ') : '',
          uri: String(item.uri || ''),
          image: item.album?.images?.[0]?.url || '',
        } : null,
        queue,
        idle: false,
        error: undefined,
      };
      this.emit({});
    } catch (e) {
      const msg = String(e?.message ?? e);
      this.log(`[spotify] poll ${msg}`);
      this.emit({ error: e?.code === 'premium' ? '该操作需要 Spotify Premium' : msg });
    } finally {
      this.polling = false;
    }
  }

  async refresh() {
    const rt = this.tokens?.refresh_token;
    if (!rt) throw new Error('登录已过期，请重新连接');
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: rt,
      client_id: this.getClientId(),
    });
    const r = await net.fetch(`${AUTH}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!r.ok) throw new Error(`刷新令牌失败 (${r.status})`);
    const t = await r.json();
    this.tokens = {
      access_token: t.access_token,
      refresh_token: t.refresh_token || rt,
      expires_at: Date.now() + (Number(t.expires_in) || 3600) * 1000,
    };
    this.saveTokens();
  }

  async req(path, init = {}, retry = true) {
    if (!this.connected) throw new Error('未连接 Spotify');
    const r = await net.fetch(`${API}${path}`, {
      ...init,
      headers: {
        ...(init.headers || {}),
        Authorization: `Bearer ${this.tokens.access_token}`,
      },
    });
    if (r.status === 401 && retry) {
      await this.refresh();
      return this.req(path, init, false);
    }
    if (r.status === 204) return null;
    if (!r.ok) {
      let detail = '';
      try { detail = (await r.text()).slice(0, 200); } catch {}
      const e = new Error(`Spotify API ${r.status}${detail ? `: ${detail}` : ''}`);
      e.code = r.status === 403 ? 'premium' : r.status === 429 ? 'rate' : 'http';
      throw e;
    }
    if (r.status === 202) return null;
    return r.json().catch(() => null);
  }

  async setShuffle(on) {
    if (!this.connected) throw new Error('未连接 Spotify');
    await this.req(`/me/player/shuffle?state=${on ? 'true' : 'false'}`, { method: 'PUT' });
    this.last = { ...this.last, shuffle: !!on };
    this.emit({});
    setTimeout(() => this.refreshNow(), 350);
  }

  async setRepeat(state) {
    if (!this.connected) throw new Error('未连接 Spotify');
    const v = state === 'track' || state === 'context' ? state : 'off';
    await this.req(`/me/player/repeat?state=${v}`, { method: 'PUT' });
    this.last = { ...this.last, repeat: v };
    this.emit({});
    setTimeout(() => this.refreshNow(), 350);
  }

  async play(uri) {
    if (!this.connected) throw new Error('未连接 Spotify');
    const id = String(uri || '').trim();
    if (!id) throw new Error('该曲目没有可播放的地址');
    await this.req('/me/player/play', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uris: [id] }),
    });
    setTimeout(() => this.refreshNow(), 350);
  }

  emit(patch) {
    this.last = { ...this.last, ...patch, connected: this.connected };
    try { this.onState(this.last); } catch {}
  }

  closeServer() {
    if (this.serverTimer) { clearTimeout(this.serverTimer); this.serverTimer = null; }
    const s = this.server;
    this.server = null;
    if (s) { try { s.close(); } catch {} }
  }

  stop() {
    this.stopPolling();
    this.closeServer();
  }
}
