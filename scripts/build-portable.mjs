// 打包便携版：不需要 electron-builder，也不需要从 GitHub 下载任何东西。
// 原理：Electron 会自动加载 exe 同级 resources/app 作为应用。
import { cpSync, rmSync, mkdirSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const DIST = path.join(ROOT, 'release', 'LyricOverlay');

const must = (p) => { if (!existsSync(p)) { console.error(`缺失: ${p}`); process.exit(1); } };
must(path.join(ROOT, 'node_modules/electron/dist/electron.exe'));
must(path.join(ROOT, 'dist/renderer.js'));

console.log('清理旧产物…');
rmSync(path.join(ROOT, 'release'), { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

console.log('复制 Electron 运行时…');
cpSync(path.join(ROOT, 'node_modules/electron/dist'), DIST, { recursive: true });
renameSync(path.join(DIST, 'electron.exe'), path.join(DIST, 'LyricOverlay.exe'));

console.log('写入 resources/app…');
const APP = path.join(DIST, 'resources', 'app');
mkdirSync(APP, { recursive: true });
cpSync(path.join(ROOT, 'src'), path.join(APP, 'src'), { recursive: true });
cpSync(path.join(ROOT, 'dist'), path.join(APP, 'dist'), { recursive: true });
must(path.join(ROOT, 'assets', 'tray.png'));
cpSync(path.join(ROOT, 'assets'), path.join(APP, 'assets'), { recursive: true });

for (const dep of ['libspotifyctl', 'yaml']) {
  const from = path.join(ROOT, 'node_modules', dep);
  must(from);
  cpSync(from, path.join(APP, 'node_modules', dep), { recursive: true });
}

writeFileSync(
  path.join(APP, 'package.json'),
  JSON.stringify({ name: 'lyric-overlay', version: '0.1.0', type: 'module', main: 'src/main/main.mjs' }, null, 2) + '\n',
);

console.log(`\n完成 -> ${DIST}`);
console.log('双击 LyricOverlay.exe 即可运行。');
console.log('跟随 Spotify 自动启动：LyricOverlay.exe --install-autostart');
console.log('取消跟随：LyricOverlay.exe --remove-autostart');
