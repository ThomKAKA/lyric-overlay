// 「跟随 Spotify 启动」的纯逻辑：计划任务/脚本内容与退出判定，主进程只负责执行。

export const FOLLOW_TASK_NAME = 'LyricOverlayFollowSpotify';
export const LAUNCHER_FILE = 'follow-spotify.cmd';
export const TASK_XML_FILE = 'follow-spotify.xml';
export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
export const RUN_VALUE = 'LyricOverlay';
export const FOLLOW_INTERVAL_SEC = 30;
export const QUIT_GRACE_MS = 15_000;
export const SPOTIFY_EXE = 'Spotify.exe';
export const OVERLAY_EXE = 'LyricOverlay.exe';

// 把 Windows 路径片段拼成反斜杠路径（纯函数，避免在 shared 层引入 path 的平台差异）。
export function joinWin(dir: string, file: string): string {
  const base = dir.replace(/[\\/]+$/, '');
  return `${base}\\${file}`;
}

// 计划任务每次唤醒执行的一次性检查：Spotify 没在跑就立刻退出，overlay 已在跑也退出，否则拉起。
export function launcherScript(exeName = OVERLAY_EXE): string {
  return [
    '@echo off',
    `tasklist /FI "IMAGENAME eq ${SPOTIFY_EXE}" /NH | find /i "${SPOTIFY_EXE}" >nul || exit /b 0`,
    `tasklist /FI "IMAGENAME eq ${exeName}" /NH | find /i "${exeName}" >nul && exit /b 0`,
    `start "" "%~dp0${exeName}"`,
    '',
  ].join('\r\n');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const pad = (n: number) => String(n).padStart(2, '0');
const BASE_BOUNDARY = '2026-01-01T00:00:00';
// 计划任务的最小重复周期是 1 分钟（PT30S 会被判为超出范围），秒级节奏靠多个错相位的触发器拼出来。
export const MIN_REPEAT_SEC = 60;

function boundaryAt(offsetSec: number): string {
  const d = new Date(Date.parse(BASE_BOUNDARY) + offsetSec * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function triggerOffsets(intervalSec: number): number[] {
  const step = Math.max(1, Math.round(intervalSec));
  if (step >= MIN_REPEAT_SEC) return [0];
  return Array.from({ length: Math.ceil(MIN_REPEAT_SEC / step) }, (_v, i) => i * step);
}

const triggerXml = (offsetSec: number, repeatSec: number) => `    <TimeTrigger>
      <StartBoundary>${boundaryAt(offsetSec)}</StartBoundary>
      <Repetition>
        <Interval>PT${repeatSec}S</Interval>
      </Repetition>
      <Enabled>true</Enabled>
    </TimeTrigger>`;

// schtasks 只接受声明为 UTF-16 的任务文件（UTF-8 会报「无法切换编码」）；
// 省略 Repetition/Duration 表示无限重复，Hidden 与秒级周期都无法用命令行参数表达。
export function taskXml(command: string, intervalSec = FOLLOW_INTERVAL_SEC): string {
  const step = Math.max(1, Math.round(intervalSec));
  const triggers = triggerOffsets(step).map((o) => triggerXml(o, Math.max(MIN_REPEAT_SEC, step))).join('\n');
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Start Lyric Overlay when Spotify is running.</Description>
  </RegistrationInfo>
  <Triggers>
${triggers}
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>false</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>true</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT5M</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${esc(`"${command}"`)}</Command>
    </Exec>
  </Actions>
</Task>
`;
}

export interface FollowStatus {
  taskExists: boolean;
  legacyRunEntry: boolean;
}

export type FollowStep =
  | { kind: 'write'; path: string; content: string; encoding: 'utf8' | 'utf16le' }
  | { kind: 'remove'; path: string }
  | { kind: 'run'; tool: 'schtasks' | 'reg'; args: string[] };

export function planFollowInstall(paths: { launcher: string; xml: string }, status: FollowStatus, intervalSec = FOLLOW_INTERVAL_SEC): FollowStep[] {
  const steps: FollowStep[] = [
    { kind: 'write', path: paths.launcher, content: launcherScript(), encoding: 'utf8' },
    { kind: 'write', path: paths.xml, content: taskXml(paths.launcher, intervalSec), encoding: 'utf16le' },
    { kind: 'run', tool: 'schtasks', args: ['/create', '/tn', FOLLOW_TASK_NAME, '/xml', paths.xml, '/f'] },
  ];
  // 旧的「开机自启」注册表条目会让进程常驻，启用跟随模式时一并清掉。
  if (status.legacyRunEntry) steps.push({ kind: 'run', tool: 'reg', args: ['delete', RUN_KEY, '/v', RUN_VALUE, '/f'] });
  return steps;
}

export function planFollowUninstall(paths: { launcher: string }, status: FollowStatus): FollowStep[] {
  const steps: FollowStep[] = [];
  if (status.taskExists) steps.push({ kind: 'run', tool: 'schtasks', args: ['/delete', '/tn', FOLLOW_TASK_NAME, '/f'] });
  steps.push({ kind: 'remove', path: paths.launcher });
  if (status.legacyRunEntry) steps.push({ kind: 'run', tool: 'reg', args: ['delete', RUN_KEY, '/v', RUN_VALUE, '/f'] });
  return steps;
}

export interface FollowQuitContext {
  followEnabled: boolean;
  running: boolean;
  mode: 'edit' | 'locked';
  devMode: boolean;
  authPending: boolean;
  absentMs: number;
  graceMs?: number;
}

// Spotify 消失超过宽限期才退出：编辑态与授权途中不能打断用户，开发模式不受影响。
export function shouldQuitWithSpotify(c: FollowQuitContext): boolean {
  if (!c.followEnabled || c.running || c.devMode) return false;
  if (c.mode === 'edit' || c.authPending) return false;
  return c.absentMs >= (c.graceMs ?? QUIT_GRACE_MS);
}
