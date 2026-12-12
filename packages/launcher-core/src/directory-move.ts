import { lstat, rename } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { getSystemErrorName } from 'node:util';
import { fileInfo } from './storage.ts';

const currentDirectory = -100; // AT_FDCWD
const noReplace = 1; // RENAME_NOREPLACE

export type LinuxDirectoryRename = (source: string, destination: string) => Promise<number>;

export async function renameLinuxDirectory(source: string, destination: string): Promise<number> {
  // Electron supplies a Bun helper. Loading Bun's intrinsic only at the call site keeps the desktop bundle runnable.
  const moduleName = 'bun:ffi';
  const { dlopen, FFIType, read } = (await import(moduleName)) as typeof import('bun:ffi');
  const libc = dlopen('libc.so.6', {
    renameat2: {
      args: [FFIType.i32, FFIType.ptr, FFIType.i32, FFIType.ptr, FFIType.u32],
      returns: FFIType.i32,
    },
    __errno_location: { args: [], returns: FFIType.ptr },
  });
  try {
    const from = Buffer.from(source + '\0');
    const to = Buffer.from(destination + '\0');
    const errno = libc.symbols.__errno_location()!;
    const result = libc.symbols.renameat2(currentDirectory, from, currentDirectory, to, noReplace);
    if (result === 0) return 0;
    const status = read.i32(errno, 0);
    if (status <= 0) throw new Error('Linux could not report the result of moving the directory.');
    return status;
  } finally {
    libc.close();
  }
}

export async function renameWindowsDirectory(source: string, destination: string, move = rename) {
  const original = await lstat(source, { bigint: true });
  if (!original.isDirectory())
    throw Object.assign(new Error('Expected a directory without a link.'), { code: 'ENOTDIR' });
  for (let attempt = 0; ; attempt++) {
    // Windows rejects existing directories and junctions. A regular file created between
    // lstat and rename can still be replaced, so reject every visible entry on every attempt.
    if (await fileInfo(destination)) {
      throw Object.assign(new Error('The destination already exists.'), { code: 'EEXIST' });
    }
    try {
      return await move(source, destination);
    } catch (error) {
      // Windows can briefly deny a rename just after files in a staged directory were closed.
      if ((error as NodeJS.ErrnoException).code !== 'EPERM' || attempt >= 3 || !original.ino) throw error;
      await delay(10 * 2 ** attempt);
      const current = await lstat(source, { bigint: true }).catch(() => null);
      if (!current?.isDirectory() || current.dev !== original.dev || current.ino !== original.ino) throw error;
    }
  }
}

export async function moveDirectoryIfVacant(
  source: string,
  destination: string,
  linuxRename: LinuxDirectoryRename = renameLinuxDirectory,
) {
  if (process.platform === 'win32') return renameWindowsDirectory(source, destination);
  if (process.platform !== 'linux') return rename(source, destination);
  const status = await linuxRename(source, destination);
  if (status === 0) return;
  const code = getSystemErrorName(-status);
  const message = ['EINVAL', 'ENOSYS', 'ENOTSUP'].includes(code)
    ? 'The destination filesystem does not support moving a directory without replacing an existing directory.'
    : `Could not move the directory (${code}).`;
  throw Object.assign(new Error(message), { code });
}
