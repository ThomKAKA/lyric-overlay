// 播放轮询 helper：必须以纯 Node 方式运行（ELECTRON_RUN_AS_NODE=1）。
// Electron 主进程里直接调用 SpotifyClient.start() 会因 COM 套间冲突死锁；
// 本进程隔离出去后 start() 正常，且原生 DLL 崩溃不会波及悬浮层 UI。
// 每行一条 JSON 到 stdout；退出时主进程重启它。
'use strict';

const out = (obj) => {
  try { process.stdout.write(JSON.stringify(obj) + '\n'); } catch {}
};
const nowMs = () => Number(process.hrtime.bigint()) / 1e6;

let client;
try {
  const { SpotifyClient } = require('libspotifyctl');
  client = new SpotifyClient();
  client.start();
  for (const token of [...client._tokens.keys()]) client.disconnect(token);
  out({ type: 'ready' });
} catch (e) {
  out({ type: 'error', message: String((e && e.message) || e) });
  process.exit(1);
}
let seq = 0;
let timer = null;

const tick = () => {
  let s = {};
  try { s = JSON.parse(client.latestStateJson()); } catch {}
  let pos = 0;
  try { pos = client.positionSmoothMs; } catch {}
  out({
    seq: seq++,
    monoMs: nowMs(),
    status: s.status ?? 'unknown',
    artist: s.artist ?? '',
    title: s.title ?? '',
    album: s.album ?? '',
    posMs: pos,
    durMs: Number(s.duration_ms ?? 0),
    isAd: s.is_ad === true,
    appVolume: safe(() => client.appVolume, 0),
    appMuted: safe(() => client.appMuted, false),
    canSkipNext: s.can_skip_next === true,
    canSkipPrev: s.can_skip_prev === true,
  });
};

function safe(fn, fallback) {
  try { return fn(); } catch { return fallback; }
}

tick();
timer = setInterval(tick, 200);

const shutdown = () => {
  if (timer) clearInterval(timer);
  try { client.close(); } catch {}
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// 父进程通过 stdin 每行一条 JSON 下发传输命令。
let inbuf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  inbuf += chunk;
  let nl;
  while ((nl = inbuf.indexOf('\n')) >= 0) {
    const line = inbuf.slice(0, nl).trim();
    inbuf = inbuf.slice(nl + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    const cmd = msg && msg.cmd;
    try {
      if (cmd === 'toggle') {
        const playing = client.latestState().status === 3;
        playing ? client.pause() : client.play();
      } else if (cmd === 'play') {
        client.play();
      } else if (cmd === 'pause') {
        client.pause();
      } else if (cmd === 'next') {
        client.next();
      } else if (cmd === 'previous') {
        client.previous();
      } else if (cmd === 'seek') {
        const ms = Math.max(0, Math.round(Number(msg.positionMs)));
        if (Number.isFinite(ms)) client.seekMs(ms);
      } else if (cmd === 'volume') {
        const v = Math.min(1, Math.max(0, Number(msg.value)));
        if (Number.isFinite(v)) client.appVolume = v;
      } else if (cmd === 'mute') {
        client.appMuted = true;
      } else if (cmd === 'unmute') {
        client.appMuted = false;
      }
      out({ type: 'ack', cmd });
    } catch (e) {
      out({ type: 'error', message: `command ${cmd}: ${(e && e.message) || e}` });
    }
  }
});
// 父进程关掉 stdin 即视为失联，自行退出，避免孤儿进程常驻
process.stdin.on('end', shutdown);
process.stdin.resume();
