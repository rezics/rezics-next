import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, open, opendir, rmdir, unlink, type FileHandle } from 'node:fs/promises';
import { resolve } from 'node:path';
import { VIDEO_MAX_PARTS, VIDEO_MAX_TRACKS } from '@rezics/definitions/video';
import { checkDirectory, checkLocalRoot, LOCAL_MEDIA_ROOT } from '../../local-media.ts';
import { MediaStorageError } from '../../r2-transport.ts';
import {
  checkedPage,
  checkedRead,
  manifest,
  parseVideoKey,
  reconcilePlaylist,
  validLength,
  videoKey,
  VideoObjectConflict,
  type VideoObject,
  type VideoPage,
  type VideoRead,
  type VideoStorage,
} from './port.ts';

// A single link publishes the measured SHA-256 header and its bytes together.
const headerBytes = 64;
const blockSize = 256;
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

function coordinates(key: string) {
  const { id, name } = parseVideoKey(key);
  const [track, index] = name.split('.')[0]!.split('-');
  const block = String(Math.floor(Number(index ?? 0) / blockSize));
  return { id, track: track!, block, name };
}

/** Only validated coordinates or names from a checked parent are ever traversed. */
async function directory(create: boolean, ...segments: string[]) {
  if (!(await checkLocalRoot(create))) return null;
  let path = LOCAL_MEDIA_ROOT;
  for (const segment of ['v', ...segments]) {
    path = resolve(path, segment);
    if (!(await checkDirectory(path, create))) return null;
  }
  return path;
}

async function readExactly(file: FileHandle, offset: number, count: number) {
  const bytes = new Uint8Array(count);
  let position = 0;
  while (position < count) {
    const { bytesRead } = await file.read(bytes, position, count - position, offset + position);
    if (!bytesRead) throw new MediaStorageError();
    position += bytesRead;
  }
  return bytes;
}

async function writeExactly(file: FileHandle, bytes: Uint8Array, offset: number) {
  let position = 0;
  while (position < bytes.byteLength) {
    const { bytesWritten } = await file.write(bytes, position, bytes.byteLength - position, offset + position);
    if (!bytesWritten) throw new MediaStorageError();
    position += bytesWritten;
  }
}

async function openObject(key: string) {
  const { id, track, block, name } = coordinates(key);
  const parent = await directory(false, id, track, block);
  if (!parent) return null;
  let file: FileHandle;
  try {
    file = await open(resolve(parent, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (missing(error)) return null;
    throw new MediaStorageError();
  }
  try {
    const info = await file.stat();
    const byteCount = info.size - headerBytes;
    if (!info.isFile() || info.nlink !== 1 || !validLength(byteCount)) throw new MediaStorageError();
    const sha256 = new TextDecoder().decode(await readExactly(file, 0, headerBytes));
    if (!/^[a-f0-9]{64}$/.test(sha256)) throw new MediaStorageError();
    return { file, object: { key, byteCount, etag: sha256, sha256 } };
  } catch {
    await file.close();
    throw new MediaStorageError();
  }
}

async function names(parent: string, folders: boolean, max: number) {
  const found: string[] = [];
  for await (const entry of await opendir(parent)) {
    if ((folders ? !entry.isDirectory() : !entry.isFile()) || found.length >= max) throw new MediaStorageError();
    found.push(entry.name);
  }
  return found.sort();
}

async function removeEmpty(path: string) {
  try {
    await rmdir(path);
  } catch (error) {
    if (!missing(error) && (error as NodeJS.ErrnoException).code !== 'ENOTEMPTY') throw new MediaStorageError();
  }
}

/** Development-only. Each track has at most 129 blocks of 256 sequence numbers. */
export class LocalVideoStorage implements VideoStorage {
  async head(key: string) {
    const opened = await openObject(key);
    if (!opened) return null;
    await opened.file.close();
    return opened.object;
  }

  async #selected(key: string, options: VideoRead) {
    checkedRead(key, options);
    const opened = await openObject(key);
    if (!opened) throw new VideoObjectConflict();
    if (opened.object.etag !== options.etag || options.offset + options.length > opened.object.byteCount) {
      await opened.file.close();
      throw new VideoObjectConflict();
    }
    return opened.file;
  }

  async read(key: string, options: VideoRead) {
    const file = await this.#selected(key, options);
    try {
      return await readExactly(file, headerBytes + options.offset, options.length);
    } finally {
      await file.close();
    }
  }

  async stream(key: string, options: VideoRead) {
    const file = await this.#selected(key, options);
    let read = 0;
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const length = Math.min(options.length - read, 64 * 1024);
          controller.enqueue(await readExactly(file, headerBytes + options.offset + read, length));
          read += length;
          if (read === options.length) {
            await file.close();
            controller.close();
          }
        } catch (error) {
          await file.close();
          throw error;
        }
      },
      cancel: () => file.close(),
    });
  }

  async put(key: string, bytes: Uint8Array, { mediaType }: { mediaType: string }) {
    const { body, sha256 } = manifest(key, bytes, mediaType);
    const stored = await this.create(key, new Blob([body]).stream(), body.byteLength, sha256);
    return stored ?? reconcilePlaylist(this, key, body.byteLength, sha256);
  }

  async create(key: string, body: ReadableStream<Uint8Array>, byteCount: number, sha256: string) {
    const { id, track, block, name } = coordinates(key);
    if (!validLength(byteCount) || !/^[a-f0-9]{64}$/.test(sha256)) throw new VideoObjectConflict();
    const parent = await directory(true, id, track, block);
    if (!parent) throw new MediaStorageError();
    const temp = resolve(parent, '.' + randomUUID() + '.tmp');
    const file = await open(
      temp,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    );
    try {
      const reader = body.getReader();
      try {
        await writeExactly(file, Buffer.from(sha256), 0);
        const hash = createHash('sha256');
        let size = 0;
        for (;;) {
          const item = await reader.read();
          if (item.done) break;
          size += item.value.byteLength;
          if (size > byteCount) throw new VideoObjectConflict();
          hash.update(item.value);
          await writeExactly(file, item.value, headerBytes + size - item.value.byteLength);
        }
        if (size !== byteCount || hash.digest('hex') !== sha256) throw new VideoObjectConflict();
        await file.sync();
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      try {
        await link(temp, resolve(parent, name));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null;
        throw new MediaStorageError();
      }
      return { key, byteCount, sha256, etag: sha256 };
    } finally {
      try {
        await file.close();
      } finally {
        await unlink(temp);
      }
    }
  }

  async #page(prefix: string, cursor: string | null, limit: number, purging: boolean) {
    const { id, continuation } = checkedPage(prefix, cursor, limit);
    const [lastTrack, lastBlock] = continuation?.split('/') ?? [];
    const entries: { parent: string; name: string; position: string }[] = [];
    const root = await directory(false, id);
    if (!root) return { entries, cursor: null };
    // The cursor is only a comparison key. Paths always come from this package's own checked directories.
    let blocks = 0;
    for (const track of await names(root, true, VIDEO_MAX_TRACKS + 1)) {
      if (lastTrack && track < lastTrack) continue;
      const tracks = await directory(false, id, track);
      if (!tracks) continue;
      for (const block of await names(tracks, true, Math.floor(VIDEO_MAX_PARTS / blockSize) + 1)) {
        if (track === lastTrack && lastBlock && block < lastBlock) continue;
        const group = track + '/' + block + '/';
        // Even directories left empty after interrupted uploads consume a bounded page.
        if (++blocks > 16) return { entries, cursor: prefix + group };
        const parent = await directory(false, id, track, block);
        if (!parent) continue;
        for (const name of await names(parent, false, 4 * blockSize + 65)) {
          const position = group + name;
          if (continuation && position <= continuation) continue;
          if (/^\.[0-9a-f-]{36}\.tmp$/.test(name)) {
            // A process can die before it unlinks a partial write. Only the expired package purge owns it.
            if (!purging) continue;
          } else {
            const expected = coordinates(videoKey(id, name));
            if (expected.track !== track || expected.block !== block) throw new MediaStorageError();
          }
          if (entries.length === limit) return { entries, cursor: prefix + entries.at(-1)!.position };
          entries.push({ parent, name, position });
        }
      }
    }
    return { entries, cursor: null };
  }

  async list(prefix: string, cursor: string | null = null, limit = 64): Promise<VideoPage> {
    const page = await this.#page(prefix, cursor, limit, false);
    const objects: VideoObject[] = [];
    for (const { name } of page.entries) {
      const object = await this.head(prefix + name);
      if (object) objects.push(object);
    }
    return { objects, cursor: page.cursor };
  }

  async purge(prefix: string, cursor: string | null = null, limit = 64) {
    const page = await this.#page(prefix, cursor, limit, true);
    const folders = new Set<string>();
    for (const { parent, name } of page.entries) {
      await unlink(resolve(parent, name)).catch((error) => {
        if (!missing(error)) throw new MediaStorageError();
      });
      folders.add(parent);
      folders.add(resolve(parent, '..'));
      folders.add(resolve(parent, '../..'));
    }
    for (const folder of [...folders].sort().reverse()) await removeEmpty(folder);
    return { deleted: page.entries.length, cursor: page.cursor };
  }
}
