import type { Instance } from '@rezics/launcher-contract';
import { PRIVATE_FILE_CHUNK_BYTES as chunkSize, type PrivateFileSnapshot } from '@rezics/client';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, mkdtemp, open, readdir, rm, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';

export class SaveProblem extends Error {}

export function digest(data: string | Uint8Array) {
  return createHash('sha256').update(data).digest('hex');
}

export function nativeSaveScope(game: Instance) {
  const release = game.openSource;
  if (!release?.saves?.portable) return null;
  return digest(JSON.stringify([release.packageId, release.releaseId, release.saves.format]));
}

export async function* chunks(source: AsyncIterable<Buffer>) {
  let chunk = Buffer.allocUnsafe(chunkSize);
  let used = 0;
  for await (const part of source) {
    for (let offset = 0; offset < part.length;) {
      const n = part.copy(chunk, used, offset, offset + chunkSize - used);
      offset += n;
      used += n;
      if (used === chunkSize) {
        yield chunk;
        chunk = Buffer.allocUnsafe(chunkSize);
        used = 0;
      }
    }
  }
  if (used) yield chunk.subarray(0, used);
}

export async function measure(content: AsyncIterable<Buffer>) {
  const sha = createHash('sha256');
  const hashes: string[] = [];
  let bytes = 0;
  for await (const part of chunks(content)) {
    bytes += part.length;
    if (bytes > 2 * 1024 ** 3) throw new SaveProblem('Choose a portable backup smaller than 2 GiB.');
    hashes.push(digest(part));
    sha.update(part);
  }
  return { bytes, hashes, sha256: sha.digest('hex') };
}

type Control = { signal: AbortSignal; progress(done: number, total: number): void };

export async function sendReviewedChunks(
  content: AsyncIterable<Buffer>,
  hashes: string[],
  bytes: number,
  next: number,
  control: Control,
  send: (index: number, chunk: Buffer) => Promise<void>,
) {
  const changed = 'This backup changed. Review it again before uploading.';
  let index = 0;
  let done = 0;
  if (!Number.isSafeInteger(next) || next < 0 || next > hashes.length) throw new SaveProblem(changed);
  for await (const chunk of chunks(content)) {
    control.signal.throwIfAborted();
    if (digest(chunk) !== hashes[index]) throw new SaveProblem(changed);
    if (index >= next) await send(index, chunk);
    done += chunk.length;
    control.progress(done, bytes);
    index++;
  }
  if (index !== hashes.length || done !== bytes) throw new SaveProblem(changed);
}

export async function staging<T>(dataDir: string, work: (dir: string) => Promise<T>) {
  const folder = await mkdtemp(join(dataDir, 'save-transfer-'));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

// The host owns the data directory exclusively. Reclaim abandoned workspaces once per process,
// leaving the verified prefix of interrupted downloads available across restarts.
const initialized = new Map<string, Promise<void>>();
export async function cacheDirectory(dataDir: string, account: string) {
  const path = join(dataDir, 'save-downloads-' + digest(account));
  await mkdir(path, { mode: 0o700, recursive: true });
  if (!(await lstat(path)).isDirectory()) throw new SaveProblem('Private download storage is unavailable.');
  if (!initialized.has(path)) {
    initialized.set(
      path,
      (async () => {
        for (const entry of await readdir(path, { withFileTypes: true })) {
          if (entry.isDirectory() && /^save-transfer-[a-zA-Z0-9]{6}$/u.test(entry.name))
            await rm(join(path, entry.name), { recursive: true, force: true });
        }
      })().catch((error) => {
        initialized.delete(path);
        throw error;
      }),
    );
  }
  await initialized.get(path);
  return path;
}

export function partialName(remote: PrivateFileSnapshot) {
  return digest(JSON.stringify([remote.snapshotId, remote.profileId, remote.sha256])) + '.partial';
}

export async function cleanDownloads(dir: string, snapshots: PrivateFileSnapshot[]) {
  const keep = new Set(snapshots.filter((s) => s.state === 'complete').map(partialName));
  for (const name of await readdir(dir)) {
    if (/^[a-f0-9]{64}\.partial$/u.test(name) && !keep.has(name)) await rm(join(dir, name), { force: true });
  }
}

export async function receiveSave<T>(
  dir: string,
  remote: PrivateFileSnapshot,
  control: Control,
  get: (index: number) => Promise<Uint8Array>,
  consume: (file: FileHandle) => Promise<T>,
) {
  const path = join(dir, partialName(remote));
  const file = await open(
    path,
    constants.O_RDWR | constants.O_CREAT | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
    0o600,
  );
  let discard = false;
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || !(await lstat(path)).isFile()) throw new Error();
    const { bytes } = remote;
    // Only an exact final length may include a short chunk. Otherwise retry the torn chunk.
    let offset = stat.size === bytes ? bytes : Math.floor(Math.min(stat.size, bytes) / chunkSize) * chunkSize;
    await file.truncate(offset);
    control.progress(offset, bytes);
    while (offset < bytes) {
      control.signal.throwIfAborted();
      const chunk = await get(offset / chunkSize);
      if (chunk.length !== Math.min(chunkSize, bytes - offset))
        throw new SaveProblem('Incomplete backup chunk. Retry the download.');
      control.signal.throwIfAborted();
      for (let written = 0; written < chunk.length;) {
        const { bytesWritten } = await file.write(chunk, written, chunk.length - written, offset + written);
        if (!bytesWritten) throw new Error();
        written += bytesWritten;
      }
      offset += chunk.length;
      control.progress(offset, bytes);
    }
    const hash = createHash('sha256');
    const block = Buffer.alloc(chunkSize);
    for (let position = 0; position < bytes;) {
      control.signal.throwIfAborted();
      const { bytesRead } = await file.read(block, 0, Math.min(chunkSize, bytes - position), position);
      if (!bytesRead) throw new Error();
      hash.update(block.subarray(0, bytesRead));
      position += bytesRead;
    }
    if (hash.digest('hex') !== remote.sha256) {
      discard = true;
      throw new SaveProblem('Backup checksum failed. Retry to download a fresh copy.');
    }
    control.signal.throwIfAborted();
    const result = await consume(file);
    discard = true;
    return result;
  } finally {
    await file.close();
    if (discard) await rm(path, { force: true });
  }
}
