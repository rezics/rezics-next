import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { checkDirectory, checkLocalRoot, LOCAL_MEDIA_ROOT } from '../local-media.ts';
import { MediaStorageError, R2Transport } from '../r2-transport.ts';
import type { ContentStorageConfig } from '../work-config.ts';
import { chunkKey, fileChunkBytes, type FileStore } from './objects.ts';

function validateKey(key: string, size = 1) {
  const id = key.split('/')[2] ?? '';
  if (chunkKey(id) !== key || !Number.isSafeInteger(size) || size < 1 || size > fileChunkBytes)
    throw new RangeError('Invalid file object');
  return id;
}

async function localPath(key: string, create: boolean) {
  const id = validateKey(key);
  if (!(await checkLocalRoot(create))) return null;
  const root = resolve(LOCAL_MEDIA_ROOT, 'f');
  const dir = resolve(root, id.slice(-2));
  if (!(await checkDirectory(root, create)) || !(await checkDirectory(dir, create))) return null;
  return resolve(dir, id);
}

/** An unclaimed path is never readable from a consumer. An interrupted write is
 * deleted by the same durable intent even after a host restart. */
const local: FileStore = {
  async put(key, bytes) {
    validateKey(key, bytes.byteLength);
    const path = await localPath(key, true);
    if (!path) throw new MediaStorageError();
    const file = await open(
      path,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    );
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
  },
  async read(key, size) {
    validateKey(key, size);
    const path = await localPath(key, false);
    if (!path) throw new MediaStorageError();
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await file.stat();
      if (!info.isFile() || info.nlink !== 1 || info.size !== size) throw new MediaStorageError();
      const bytes = new Uint8Array(size);
      for (let position = 0; position < size;) {
        const { bytesRead } = await file.read(bytes, position, size - position, position);
        if (!bytesRead) throw new MediaStorageError();
        position += bytesRead;
      }
      return bytes;
    } finally {
      await file.close();
    }
  },
  async remove(key) {
    const path = await localPath(key, false);
    if (path)
      await unlink(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw new MediaStorageError();
      });
  },
};

export function createFileStore(
  config: ContentStorageConfig,
  transport: (request: Request) => Promise<Response> = (request) => fetch(request),
): FileStore {
  if (config.kind === 'local') {
    if (config.root !== LOCAL_MEDIA_ROOT) throw new RangeError('Invalid local file root');
    return local;
  }
  const client = new R2Transport({ ...config, fetch: transport, requestTimeoutMs: 30_000 });
  return {
    async put(key, bytes) {
      validateKey(key, bytes.byteLength);
      const body = new Uint8Array(bytes);
      const headers = {
        'if-none-match': '*',
        'content-length': String(body.byteLength),
        'content-type': 'application/octet-stream',
        'x-amz-content-sha256': createHash('sha256').update(body).digest('hex'),
      };
      await client.request(key, { method: 'PUT', headers, body }, async ({ status }) => {
        if (status !== 200) throw new MediaStorageError();
      });
    },
    async read(key, size) {
      validateKey(key, size);
      return client.request(key, { method: 'GET', headers: { 'accept-encoding': 'identity' } }, async (res, signal) => {
        if (res.status !== 200 || res.headers.get('content-length') !== String(size)) throw new MediaStorageError();
        return client.read(res, size, signal);
      });
    },
    async remove(key) {
      validateKey(key);
      await client.request(key, { method: 'DELETE' }, async ({ status }) => {
        if (![200, 204, 404].includes(status)) throw new MediaStorageError();
      });
    },
  };
}
