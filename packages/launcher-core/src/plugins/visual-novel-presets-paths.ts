import { constants } from 'node:fs';
import { access, lstat, open, realpath } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, normalize, relative } from 'node:path';
import { boundaryFor, checkedFolder } from '../library-import-scan.ts';
import { revisionOf } from '../extensions/registry.ts';
import { pathOverlaps, type Instances, type LocalInstance } from '../instances.ts';

const wrapper =
  /^(?:cmd|powershell(?:_ise)?|pwsh|wscript|cscript|mshta|rundll32|msiexec|regsvr32|explorer|conhost|wt|wsl|bash|sh|zsh|dash|fish|env|open|xdg-open|wine(?:64)?|proton|flatpak|steam|python(?:w|[0-9.]+)?|node|bun|javaw?|leproc|leconfig|localeemulator|localeremulator|lrproc|ntleas(?:win)?|apploc)$/i;
const helper = /(?:launcher|bootstrapper|unins|installer|setup|crashreport|updater|injector)/i;

export function presetPath(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !isAbsolute(value) ||
    value.length > 1024 ||
    /^[\\/]{2}/.test(value) ||
    value.split(/[\\/]/).some((part) => part === '..' || part === '.') ||
    /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value) ||
    (process.platform === 'win32' && (!/^[a-z]:[\\/]/i.test(value) || /[:*?"<>|]/.test(value.slice(2))))
  ) {
    throw new Error('Choose a local file or folder.');
  }
  return normalize(value);
}

export class PresetLocationError extends Error {
  constructor() {
    super('Choose the game and working folder inside this installation, away from other registered games.');
  }
}

export async function presetTarget(
  root: string,
  instance: LocalInstance,
  preset: { executable?: string | undefined; workingDirectory?: string | undefined },
  registrations: Instances['localRegistrations'],
) {
  const executable = presetPath(preset.executable ?? instance.executable);
  const workingDirectory = presetPath(preset.workingDirectory ?? instance.workingDirectory);
  const extension = extname(executable);
  const stem = basename(executable, extension);
  if (
    !stem ||
    wrapper.test(stem) ||
    helper.test(stem) ||
    /[ .]$/.test(stem) ||
    (process.platform === 'win32'
      ? extension.toLowerCase() !== '.exe'
      : !['', '.appimage', '.x86', '.x86_64', '.aarch64'].includes(extension.toLowerCase()))
  ) {
    throw new Error('Choose the game binary itself. Launchers, scripts and locale tools are unsupported.');
  }
  const alternate = executable !== instance.executable;
  const customFolder = workingDirectory !== instance.workingDirectory;
  const installation = await boundaryFor(dirname(presetPath(instance.executable)), root);
  // A custom working directory is not permission to pick binaries anywhere beneath it.
  if (alternate || customFolder) {
    const installed = await registrations();
    try {
      await checkedFolder(installation, dirname(executable));
      if (customFolder) await checkedFolder(installation, workingDirectory);
      if (!(await lstat(instance.executable)).isFile()) throw new Error();
    } catch {
      throw new PresetLocationError();
    }
    for (const other of installed) {
      if (other.instance.id === instance.id && !other.archived) continue;
      for (const folder of [dirname(other.executable), other.workingDirectory]) {
        if (pathOverlaps(folder, executable) || pathOverlaps(folder, workingDirectory)) {
          throw new PresetLocationError();
        }
      }
    }
  }
  try {
    const info = await lstat(executable, { bigint: true });
    if (
      !info.isFile() ||
      info.dev !== installation.device ||
      info.size === 0n ||
      info.nlink !== 1n ||
      relative(executable, await realpath(executable))
    ) {
      throw new Error();
    }
    await access(executable, constants.X_OK);
    if (process.platform !== 'win32') {
      // An extensionless shell script can otherwise look like a native game binary.
      const file = await open(executable, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const header = Buffer.alloc(4);
        const observed = await file.stat({ bigint: true });
        if (observed.dev !== info.dev || observed.ino !== info.ino || !observed.isFile()) throw new Error();
        await file.read(header, 0, header.length, 0);
        const formats = process.platform === 'darwin' ? [0xcafebabe, 0xcafebabf, 0xfeedfacf, 0xcffaedfe] : [0x7f454c46];
        if (!formats.includes(header.readUInt32BE())) throw new Error();
      } finally {
        await file.close();
      }
    }
    const cwd = await boundaryFor(workingDirectory, root);
    const dir = await lstat(cwd.root, { bigint: true });
    if (!dir.isDirectory()) throw new Error();
    await access(workingDirectory, constants.X_OK);
    const stamp = revisionOf(
      instance.id,
      instance.executable,
      instance.workingDirectory,
      executable,
      workingDirectory,
      [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs, dir.dev, dir.ino].map(String),
    );
    return { executable, workingDirectory, stamp };
  } catch {
    throw new Error('Choose an accessible game executable and working folder outside Launcher storage, without links.');
  }
}
