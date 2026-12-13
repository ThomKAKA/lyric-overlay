import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseHelperLine, type PlaybackFrame } from '../shared/helper-protocol.ts';

export type TransportCommand =
  | { cmd: 'toggle' | 'play' | 'pause' | 'next' | 'previous' | 'mute' | 'unmute' }
  | { cmd: 'volume'; value: number }
  | { cmd: 'seek'; positionMs: number };

export interface PlaybackSource {
  readonly id: string;
  start(): void;
  stop(): void;
  latest(): PlaybackFrame | null;
  send(cmd: TransportCommand): boolean;
  onFrame(cb: (frame: PlaybackFrame) => void): () => void;
  onError(cb: (msg: string) => void): () => void;
}

const HELPER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'playback-helper.cjs');

export class SpotifyctlSource implements PlaybackSource {
  readonly id = 'spotifyctl';

  #child: ChildProcess | null = null;
  #buf = '';
  #latest: PlaybackFrame | null = null;
  #frameCbs = new Set<(f: PlaybackFrame) => void>();
  #errorCbs = new Set<(m: string) => void>();
  #stopping = false;
  #restartTimer: NodeJS.Timeout | null = null;
  #backoffMs = 1000;

  start(): void {
    if (this.#child) return;
    this.#stopping = false;
    this.#spawn();
  }

  stop(): void {
    this.#stopping = true;
    if (this.#restartTimer) { clearTimeout(this.#restartTimer); this.#restartTimer = null; }
    const c = this.#child;
    this.#child = null;
    if (c) {
      try { c.stdin?.end(); } catch {}
      try { c.kill(); } catch {}
    }
  }

  latest(): PlaybackFrame | null {
    return this.#latest;
  }

  send(cmd: TransportCommand): boolean {
    const c = this.#child;
    if (!c?.stdin || c.stdin.destroyed) return false;
    try {
      c.stdin.write(`${JSON.stringify(cmd)}\n`);
      return true;
    } catch {
      return false;
    }
  }

  onFrame(cb: (f: PlaybackFrame) => void): () => void {
    this.#frameCbs.add(cb);
    return () => this.#frameCbs.delete(cb);
  }

  onError(cb: (m: string) => void): () => void {
    this.#errorCbs.add(cb);
    return () => this.#errorCbs.delete(cb);
  }

  #emitError(msg: string) {
    for (const cb of this.#errorCbs) { try { cb(msg); } catch {} }
  }

  #spawn() {
    // ELECTRON_RUN_AS_NODE 让打包后的进程以纯 Node 运行 helper，规避 Electron 主进程的 COM 死锁。
    const child = spawn(process.execPath, [HELPER], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.#child = child;
    this.#buf = '';

    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      this.#buf += chunk;
      let nl: number;
      while ((nl = this.#buf.indexOf('\n')) >= 0) {
        const line = this.#buf.slice(0, nl);
        this.#buf = this.#buf.slice(nl + 1);
        this.#handleLine(line);
      }
    });

    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => this.#emitError(chunk.trim()));

    child.on('exit', (code) => {
      this.#child = null;
      if (this.#stopping) return;
      this.#emitError(`helper 退出 (code=${code})，${this.#backoffMs}ms 后重启`);
      this.#restartTimer = setTimeout(() => {
        this.#backoffMs = Math.min(10_000, this.#backoffMs * 2);
        if (!this.#stopping) this.#spawn();
      }, this.#backoffMs);
    });
  }

  #handleLine(line: string) {
    if (!line) return;
    if (line.includes('"type":"ready"')) { this.#backoffMs = 1000; return; }
    if (line.includes('"type":"error"')) {
      try { this.#emitError(String(JSON.parse(line).message ?? 'helper error')); } catch {}
      return;
    }
    const frame = parseHelperLine(line);
    if (!frame) return;
    this.#latest = frame;
    for (const cb of this.#frameCbs) { try { cb(frame); } catch {} }
  }
}
