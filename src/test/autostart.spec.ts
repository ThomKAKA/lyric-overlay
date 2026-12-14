import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLLOW_TASK_NAME,
  QUIT_GRACE_MS,
  RUN_KEY,
  RUN_VALUE,
  launcherScript,
  planFollowInstall,
  planFollowUninstall,
  shouldQuitWithSpotify,
  taskXml,
  triggerOffsets,
} from '../shared/autostart.ts';

const PATHS = { launcher: 'D:\\Qoder work space\\lyric-overlay\\release\\LyricOverlay\\follow-spotify.cmd', xml: 'D:\\data\\follow-spotify.xml' };
const CLEAN = { taskExists: false, legacyRunEntry: false };

test('检查脚本先确认 Spotify 在跑，再确认 overlay 没跑，最后拉起同目录 exe', () => {
  const lines = launcherScript().split('\r\n');
  assert.equal(lines[0], '@echo off');
  assert.match(lines[1], /IMAGENAME eq Spotify\.exe/);
  assert.match(lines[1], /find \/i "Spotify\.exe" >nul \|\| exit \/b 0/);
  assert.match(lines[2], /IMAGENAME eq LyricOverlay\.exe/);
  assert.match(lines[2], /find \/i "LyricOverlay\.exe" >nul && exit \/b 0/);
  assert.equal(lines[3], 'start "" "%~dp0LyricOverlay.exe"');
});

const boundaries = (xml: string) => [...xml.matchAll(/<StartBoundary>([^<]+)<\/StartBoundary>/g)].map((m) => m[1]);

test('任务 XML 用隐藏窗口与当前用户交互令牌，且不设重复上限', () => {
  const xml = taskXml(PATHS.launcher);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-16"?>'), 'schtasks 只接受 UTF-16 声明');
  assert.ok(xml.includes('<Hidden>true</Hidden>'));
  assert.ok(xml.includes('<LogonType>InteractiveToken</LogonType>'));
  assert.ok(xml.includes('<StartWhenAvailable>false</StartWhenAvailable>'));
  assert.ok(!xml.includes('<Duration>'), '省略 Duration 才是无限重复');
  assert.ok(xml.includes(`<Command>"${PATHS.launcher}"</Command>`));
});

test('30 秒节奏由两个相差 30 秒的 1 分钟触发器拼成', () => {
  const xml = taskXml(PATHS.launcher, 30);
  const b = boundaries(xml);
  assert.equal(b.length, 2);
  assert.equal((Date.parse(b[1]) - Date.parse(b[0])) / 1000, 30);
  assert.equal((xml.match(/<Interval>PT60S<\/Interval>/g) || []).length, 2);
  assert.ok(!xml.includes('PT30S<'), '计划任务不接受小于 1 分钟的周期');
});

test('周期不小于 1 分钟时只用一个触发器，更短则按相位拆分', () => {
  assert.equal(boundaries(taskXml('C:\\a.cmd', 60)).length, 1);
  assert.ok(taskXml('C:\\a.cmd', 90).includes('<Interval>PT90S</Interval>'));
  assert.equal(triggerOffsets(15).join(','), '0,15,30,45');
  assert.equal(triggerOffsets(60).join(','), '0');
});

test('任务 XML 转义路径中的 XML 特殊字符', () => {
  const xml = taskXml('C:\\x&y\\<a>.cmd');
  assert.ok(xml.includes('&amp;'));
  assert.ok(xml.includes('&lt;a&gt;'));
  assert.ok(!xml.includes('<Command>"C:\\x&y'));
});

test('安装按计划任务顺序产出动作，并在存在遗留开机自启时一并清除', () => {
  const steps = planFollowInstall(PATHS, CLEAN);
  assert.deepEqual(steps.map((s) => s.kind), ['write', 'write', 'run']);
  const [launcher, xml] = steps;
  assert.equal(launcher.kind === 'write' ? launcher.encoding : '', 'utf8');
  assert.equal(xml.kind === 'write' ? xml.encoding : '', 'utf16le');
  assert.equal(steps[0].kind === 'write' ? steps[0].path : '', PATHS.launcher);
  assert.equal(steps[1].kind === 'write' ? steps[1].path : '', PATHS.xml);
  assert.deepEqual(steps[2].args, ['/create', '/tn', FOLLOW_TASK_NAME, '/xml', PATHS.xml, '/f']);
  const withLegacy = planFollowInstall(PATHS, { taskExists: true, legacyRunEntry: true });
  assert.deepEqual(withLegacy[3].args, ['delete', RUN_KEY, '/v', RUN_VALUE, '/f']);
});

test('卸载只在任务存在时删除任务，但总是清理脚本与遗留条目', () => {
  const present = planFollowUninstall({ launcher: PATHS.launcher }, { taskExists: true, legacyRunEntry: true });
  assert.deepEqual(present.map((s) => s.kind), ['run', 'remove', 'run']);
  assert.deepEqual(present[0].args, ['/delete', '/tn', FOLLOW_TASK_NAME, '/f']);
  const absent = planFollowUninstall({ launcher: PATHS.launcher }, CLEAN);
  assert.deepEqual(absent.map((s) => s.kind), ['remove']);
});

test('Spotify 消失未超过宽限期不退出，超过才退出', () => {
  const base = { followEnabled: true, running: false, mode: 'locked' as const, devMode: false, authPending: false };
  assert.equal(shouldQuitWithSpotify({ ...base, absentMs: QUIT_GRACE_MS - 1 }), false);
  assert.equal(shouldQuitWithSpotify({ ...base, absentMs: QUIT_GRACE_MS }), true);
  assert.equal(shouldQuitWithSpotify({ ...base, absentMs: 60_000, graceMs: 5_000 }), true);
});

test('编辑态、授权途中、开发模式与未启用跟随时都不自动退出', () => {
  const base = { running: false, mode: 'locked' as const, devMode: false, authPending: false, absentMs: 99_000 };
  assert.equal(shouldQuitWithSpotify({ ...base, followEnabled: false }), false);
  assert.equal(shouldQuitWithSpotify({ ...base, followEnabled: true, mode: 'edit' }), false);
  assert.equal(shouldQuitWithSpotify({ ...base, followEnabled: true, authPending: true }), false);
  assert.equal(shouldQuitWithSpotify({ ...base, followEnabled: true, devMode: true }), false);
});

test('Spotify 在跑时永不退出', () => {
  assert.equal(shouldQuitWithSpotify({ followEnabled: true, running: true, mode: 'locked', devMode: false, authPending: false, absentMs: 99_000 }), false);
});
