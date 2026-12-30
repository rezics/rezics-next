import type { FileStore } from '../../src/content/files/objects.ts';

export function memoryFileStore() {
  const data = new Map<string, Uint8Array>();
  return {
    data,
    async put(key, bytes) {
      if (data.has(key)) throw new Error('Object already exists');
      data.set(key, bytes.slice());
    },
    async read(key) {
      const bytes = data.get(key);
      if (!bytes) throw new Error('Object missing');
      return bytes.slice();
    },
    async remove(key) {
      data.delete(key);
    },
  } satisfies FileStore & { data: typeof data };
}
