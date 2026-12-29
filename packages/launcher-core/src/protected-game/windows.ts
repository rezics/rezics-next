import { execFile } from 'node:child_process';
import { lstat, mkdtemp, open, realpath, rmdir, unlink } from 'node:fs/promises';
import { release, userInfo } from 'node:os';
import { win32 } from 'node:path';
import { pathOverlaps } from '../instances.ts';
import { isPortableSaveName } from '../saved-worlds.ts';
import { isMissing } from '../storage.ts';
import type { ProtectedGameInput, ProtectedGamePlan } from './contract';

const windows = 'C:\\Windows';
const system = win32.join(windows, 'System32');
const sandbox = win32.join(system, 'WindowsSandbox.exe');
const powershell = win32.join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const unavailable = 'Use Windows 11 x64 with Windows Sandbox enabled in the standard Windows installation.';
const unsafe = 'Choose a local portable .exe in its own folder with a saves subfolder and no links or % in the path.';

function localPath(path: string) {
  // Sandbox can expand environment variables even in otherwise valid XML text.
  return (
    /^[a-z]:\\/i.test(path) &&
    path.length < 260 &&
    !/[%\p{Cs}\ufffe\uffff\u202a-\u202e\u2066-\u2069]/u.test(path) &&
    path.slice(3).split('\\').every(isPortableSaveName)
  );
}

function mapping(host: string, guest: string, readOnly: boolean) {
  // localPath rejects angle brackets, quotes and control characters.
  return `    <MappedFolder>
      <HostFolder>${host.replaceAll('&', '&amp;')}</HostFolder>
      <SandboxFolder>${guest}</SandboxFolder>
      <ReadOnly>${readOnly}</ReadOnly>
    </MappedFolder>`;
}

export function windowsSandboxConfiguration({ directory, executable, saves, network }: ProtectedGameInput) {
  if (
    ![directory, executable, saves].every(localPath) ||
    /^[a-z]:\\(?:Windows|ProgramData|Program Files(?: \(x86\))?)(?:\\|$)/i.test(directory) ||
    /^[a-z]:\\Users(?:\\[^\\]+)?$/i.test(directory) ||
    /\\(?:AppData|\.ssh|\.aws|\.azure|\.gnupg|\.kube|\.config|\.vault)(?:\\|$)/i.test(directory) ||
    win32.dirname(executable) !== directory ||
    win32.extname(executable).toLowerCase() !== '.exe' ||
    win32.dirname(saves) !== directory ||
    win32.basename(saves).toLowerCase() !== 'saves' ||
    typeof network !== 'boolean'
  ) {
    throw new Error(unsafe);
  }

  return `<Configuration>
  <ProtectedClient>Enable</ProtectedClient>
  <vGPU>Disable</vGPU>
  <Networking>${network ? 'Enable' : 'Disable'}</Networking>
  <AudioInput>Disable</AudioInput>
  <VideoInput>Disable</VideoInput>
  <PrinterRedirection>Disable</PrinterRedirection>
  <ClipboardRedirection>Disable</ClipboardRedirection>
  <MappedFolders>
${mapping(directory, 'C:\\Game', true)}
${mapping(saves, 'C:\\Saves', false)}
  </MappedFolders>
</Configuration>`;
}

// libuv fills omitted Windows variables from the parent, including PATH and TEMP.
function systemEnvironment(temp: string): NodeJS.ProcessEnv {
  return {
    SYSTEMROOT: windows,
    WINDIR: windows,
    SYSTEMDRIVE: 'C:',
    PATH: system,
    TEMP: temp,
    TMP: temp,
    HOMEDRIVE: '',
    HOMEPATH: '',
    USERPROFILE: '',
    USERDOMAIN: '',
    USERNAME: '',
    LOGONSERVER: '',
    NODE_V8_COVERAGE: '',
  };
}

async function canonical(path: string, directory: boolean) {
  const entry = await lstat(path);
  return (directory ? entry.isDirectory() : entry.isFile()) && win32.relative(path, await realpath(path)) === '';
}

// Node's lstat misses some reparse tags and mode bits cannot set a Windows DACL.
// The host checks the whole tree. Recheck both mounts via saves and its ancestors.
// This program is constant. Path data arrives on stdin.
const preflight = String.raw`
$ErrorActionPreference = 'Stop'
function Read-PathData {
  return [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine()))
}
$saves = Read-PathData
$stage = Read-PathData
$network = [int][Console]::ReadLine()
if ([Environment]::SystemDirectory -ne 'C:\Windows\System32') { exit 1 }
$policy = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SOFTWARE\Policies\Microsoft\Windows\Sandbox')
if ($null -ne $policy) {
  $settings = @{
    AllowNetworking = $network
    AllowAudioInput = 0
    AllowVideoInput = 0
    AllowClipboardRedirection = 0
    AllowPrinterRedirection = 0
    AllowVGPU = 0
    AllowMappedFolders = 1
    AllowWriteToMappedFolders = 1
  }
  foreach ($key in $settings.Keys) {
    if ($policy.GetValue($key, $settings[$key]) -ne $settings[$key]) { exit 2 }
  }
}
$reject = [IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Device -bor [IO.FileAttributes]::Offline
foreach ($path in @($stage, $saves)) {
  $dir = [IO.DirectoryInfo]::new($path)
  $drive = [IO.DriveInfo]::new($dir.Root.FullName)
  if ($drive.DriveType -ne [IO.DriveType]::Fixed) { exit 1 }
  if ($path -eq $stage -and $drive.DriveFormat -ne 'NTFS') { exit 1 }
  while ($null -ne $dir) {
    $attributes = [IO.File]::GetAttributes($dir.FullName)
    if (($attributes -band $reject) -or !($attributes -band [IO.FileAttributes]::Directory)) { exit 1 }
    $dir = $dir.Parent
  }
}
$user = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = [Security.AccessControl.DirectorySecurity]::new()
$acl.SetAccessRuleProtection($true, $false)
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
  $user, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
[IO.Directory]::SetAccessControl($stage, $acl)
[Console]::WriteLine('ready')
`;

async function secureStage(input: ProtectedGameInput, stage: string, env: NodeJS.ProcessEnv) {
  const status = await new Promise<number>((resolve) => {
    const child = execFile(
      powershell,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', preflight],
      { cwd: system, env, shell: false, windowsHide: true, timeout: 15_000, maxBuffer: 4096 },
      (error, stdout) => resolve(!error && stdout.trim() === 'ready' ? 0 : error?.code === 2 ? 2 : 1),
    );
    child.stdin?.on('error', () => child.kill());
    const paths = [input.saves, stage].map((path) => Buffer.from(path).toString('base64'));
    child.stdin?.end([...paths, Number(input.network), ''].join('\n'));
  }).catch(() => 1);
  if (status === 2) throw new Error('Windows Sandbox policy conflicts with the reviewed permissions.');
  if (status !== 0) throw new Error('Check Windows PowerShell access, local NTFS storage and the game folder for links.');
}

function ignoreMissing(error: unknown) {
  if (!isMissing(error)) throw new Error('Close Windows Sandbox and remove its private file from local temp storage.');
}

async function localTemp() {
  try {
    const temp = win32.join(userInfo().homedir, 'AppData', 'Local', 'Temp');
    if (localPath(temp) && (await canonical(temp, true))) return temp;
  } catch {
    // Keep the host profile path out of the refusal.
  }
  throw new Error('Use a local Windows profile with an accessible, unlinked temporary folder.');
}

export async function prepareWindows(input: ProtectedGameInput): Promise<ProtectedGamePlan> {
  if (
    process.platform !== 'win32' ||
    process.arch !== 'x64' ||
    !(Number(release().split('.')[2]) >= 22000) ||
    process.env.SystemRoot?.toLowerCase() !== windows.toLowerCase()
  ) {
    throw new Error(unavailable);
  }
  const reviewed = { ...input };
  const configuration = windowsSandboxConfiguration(reviewed);
  try {
    if (!(await canonical(sandbox, false)) || !(await canonical(powershell, false))) throw new Error();
  } catch {
    throw new Error(unavailable);
  }
  const temp = await localTemp();
  if (pathOverlaps(reviewed.directory, temp)) throw new Error(unsafe);
  const env = systemEnvironment(temp);
  const stage = await mkdtemp(win32.join(temp, 'rezics-sandbox-')).catch(() => {
    throw new Error('Allow REZICS Library to create a private Windows Sandbox configuration in local temporary storage.');
  });
  const config = win32.join(stage, 'play.wsb');
  let created = false;
  let removed = false;
  const cleanup = async () => {
    if (removed) return;
    if (created) {
      await unlink(config).catch(ignoreMissing);
      created = false;
    }
    await rmdir(stage).catch(ignoreMissing);
    removed = true;
  };
  try {
    await secureStage(reviewed, stage, env);
  } catch (error) {
    await cleanup();
    throw error;
  }
  try {
    const file = await open(config, 'wx');
    created = true;
    try {
      await file.writeFile(configuration);
    } finally {
      await file.close();
    }
  } catch {
    await cleanup();
    throw new Error('Allow REZICS Library to write its private Windows Sandbox configuration.');
  }
  return { command: sandbox, args: [config], cwd: system, env, cleanup };
}
