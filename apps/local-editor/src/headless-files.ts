/// <reference lib="es2024.string" />
import { constants } from 'node:fs';
import { link, lstat, open, realpath, unlink } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { LocalSession, type LocalFilePort } from './local-session.ts';

export type MarkdownGrant = { original: string; copy: string };
export const byteLimit = 16 * 1024 * 1024;

class FileFailure extends Error {
  constructor(
    readonly code:
      | 'destination-exists'
      | 'invalid-grant'
      | 'file-unavailable'
      | 'invalid-encoding'
      | 'too-large'
      | 'original-changed'
      | 'read-only',
  ) {
    super(code);
  }
}

// Only return known codes. Native I/O errors can include private paths.
export function fileError(error: unknown) {
  if (error instanceof FileFailure) return error.code;
  switch ((error as NodeJS.ErrnoException)?.code) {
    case 'EEXIST':
      return 'destination-exists';
    case 'ENOENT':
      return 'file-unavailable';
    default:
      return 'io';
  }
}

function admitted(path: string) {
  return (
    typeof path === 'string' &&
    path.isWellFormed() &&
    isAbsolute(path) &&
    resolve(path) === path &&
    !path.includes('\0') &&
    extname(path).toLowerCase() === '.md' &&
    (process.platform !== 'win32' || (/^[a-z]:\\/i.test(path) && !path.slice(2).includes(':')))
  );
}

// The host owns a private, stable temporary directory. Only these two names
// cross the grant boundary. Never substitute a path from a request or a draft.
export async function openGrantedDraft({ original, copy }: MarkdownGrant) {
  if (
    !admitted(original) ||
    !admitted(copy) ||
    original.toLowerCase() === copy.toLowerCase() ||
    dirname(original) !== dirname(copy)
  )
    throw new FileFailure('invalid-grant');
  const directory = dirname(original);
  const parent = await lstat(directory, { bigint: true });
  async function checkDirectory() {
    const current = await lstat(directory, { bigint: true });
    if (
      !current.isDirectory() ||
      parent.dev !== current.dev ||
      parent.ino !== current.ino ||
      (await realpath(directory)) !== directory
    )
      throw new FileFailure('invalid-grant');
  }

  async function readOriginal() {
    await checkDirectory();
    const entry = await lstat(original, { bigint: true });
    if (!entry.isFile() || entry.nlink !== 1n) throw new FileFailure('file-unavailable');
    if (entry.size > BigInt(byteLimit)) throw new FileFailure('too-large');
    const file = await open(original, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const opened = await file.stat({ bigint: true });
      if (!opened.isFile() || opened.dev !== entry.dev || opened.ino !== entry.ino)
        throw new FileFailure('file-unavailable');
      const bytes = Buffer.alloc(Number(entry.size));
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) throw new FileFailure('file-unavailable');
        offset += bytesRead;
      }
      const last = await lstat(original, { bigint: true });
      if (
        last.dev !== entry.dev ||
        last.ino !== entry.ino ||
        last.size !== entry.size ||
        last.mtimeNs !== entry.mtimeNs ||
        last.ctimeNs !== entry.ctimeNs
      )
        throw new FileFailure('file-unavailable');
      try {
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
      } catch {
        throw new FileFailure('invalid-encoding');
      }
    } finally {
      await file.close();
    }
  }

  async function refresh(): Promise<boolean> {
    const source = await readOriginal().catch((reason) => {
      if (fileError(reason) === 'invalid-grant') throw reason;
      return null;
    });
    return session.observeOriginal(source);
  }

  const files: LocalFilePort = {
    open: async () => ({ handle: 'original', name: 'original.md', source: await readOriginal() }),
    release: async () => {},
    save: async () => {
      throw new FileFailure('read-only');
    },
    async saveAs(_, source) {
      if (Buffer.byteLength(source) > byteLimit) throw new FileFailure('too-large');
      await checkDirectory();
      const stage = join(directory, '.draft-' + crypto.randomUUID());
      const file = await open(stage, 'wx', 0o600);
      try {
        try {
          await file.writeFile(source);
          await file.sync();
        } finally {
          await file.close();
        }
        if (await refresh()) throw new FileFailure('original-changed');
        // Publish only a complete file. A competing creator wins even after staging.
        await link(stage, copy);
        return { handle: 'copy', name: 'copy.md' };
      } finally {
        await unlink(stage).catch(() => undefined);
      }
    },
  };
  await checkDirectory();
  const occupied = await lstat(copy).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (occupied) throw new FileFailure('destination-exists');
  const session = new LocalSession(files);
  await session.open();
  if (session.failure) throw session.failure.reason;
  return { session, refresh };
}
