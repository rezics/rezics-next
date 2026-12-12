import { offlineQueue, type QueueStore } from '@rezics/client/offline-queue';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

type StoreOptions = { dataDir: string; catalogUrl: string; namespace: string };

export function syncOrigin(catalogUrl: string) {
  const url = URL.parse(catalogUrl);
  if (
    !url ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !['/', '/v1', '/v1/'].includes(url.pathname) ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    throw new Error('Check the REZICS API origin before syncing.');
  return url.origin;
}

// The Launcher host already holds the exclusive library lock. Keep one bounded,
// atomically replaced file per scope and check the scope again inside the file.
export function syncStore({ dataDir, catalogUrl, namespace }: StoreOptions): QueueStore {
  function identity(accountId: string) {
    if (typeof accountId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/u.test(accountId))
      throw new Error('Choose a REZICS account.');
    const scope = JSON.stringify([syncOrigin(catalogUrl), namespace, accountId]);
    const file = join(dataDir, 'sync-' + createHash('sha256').update(scope).digest('hex') + '.json');
    return { file, scope };
  }
  const limit = 16 * 1024 * 1024;
  return {
    async load(accountId) {
      const { file, scope } = identity(accountId);
      try {
        const info = await lstat(file).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
        });
        if (!info) return undefined;
        if (!info.isFile() || info.size > limit) throw new Error();
        const data = JSON.parse(await readFile(file, 'utf8'));
        if (data.scope !== scope || !Object.hasOwn(data, 'value')) throw new Error();
        return data.value;
      } catch {
        throw new Error('Could not read the local sync data for this account.');
      }
    },
    async save(accountId, value) {
      const { file, scope } = identity(accountId);
      const text = JSON.stringify({ scope, value });
      if (Buffer.byteLength(text) > limit)
        throw new Error('Local sync storage is full. Remove queued changes or clear the cache.');
      const temp = join(dataDir, '.sync-' + randomUUID() + '.tmp');
      try {
        await writeFile(temp, text, { flag: 'wx', flush: true, mode: 0o600 });
        await rename(temp, file);
      } catch {
        throw new Error('Could not save local sync data. Check free space and permissions.');
      } finally {
        await rm(temp, { force: true }).catch(() => {});
      }
    },
  };
}

export function createOutbox<T>(options: StoreOptions & { validate: (payload: unknown) => payload is T }) {
  return offlineQueue(syncStore(options), options.validate);
}
