import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createFileStore } from '../../src/content/files/object-store.ts';
import { chunkKey, fetchChunk } from '../../src/content/files/objects.ts';
import { newId } from '../../src/route/route.ts';

test('private object writes are create-only and retrieval checks the exact retained length and digest', async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const held = { id: newId(3), size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  const key = chunkKey(held.id);
  const requests: Request[] = [];
  let body = bytes;
  const store = createFileStore(
    {
      kind: 'r2',
      endpoint: 'https://r2.test',
      bucket: 'files-fixture',
      accessKeyId: 'test',
      secretAccessKey: 'test',
      maxObjectBytes: 1024 * 1024,
    },
    async (request) => {
      requests.push(request);
      if (request.method === 'PUT') return new Response(null, { status: requests.length === 1 ? 200 : 412 });
      if (request.method === 'DELETE') return new Response(null, { status: 404 });
      return new Response(body, { headers: { 'content-length': String(body.length) } });
    },
  );
  await store.put(key, bytes);
  expect(requests[0]!.headers.get('if-none-match')).toBe('*');
  expect(requests[0]!.headers.get('x-amz-content-sha256')).toBe(held.sha256);
  await expect(store.put(key, bytes)).rejects.toThrow();
  expect(await fetchChunk(store, held)).toEqual(bytes);
  body = new Uint8Array([2, 3, 1]);
  await expect(fetchChunk(store, held)).rejects.toMatchObject({ code: 'private_file_integrity' });
  body = new Uint8Array([1, 2, 3, 4]);
  await expect(fetchChunk(store, held)).rejects.toMatchObject({ code: 'dependency_unavailable' });
  await store.remove(key);
  await expect(store.remove(key + '/../other')).rejects.toThrow();
  expect(requests).toHaveLength(6);
  expect(requests.every((request) => new URL(request.url).pathname === '/files-fixture/' + key)).toBeTrue();
});
