import { expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { withRequestDeadline } from '../../src/request/deadline.ts';
import { LOCAL_MEDIA_MAX_OBJECT_BYTES, LOCAL_MEDIA_ROOT } from '../../src/content/local-media.ts';
import { developmentMediaHandler } from '../../src/content/media-local-http.ts';
import {
  createVideoStorage,
  videoKey,
  VideoObjectConflict,
  videoPrefix,
  VideoStorageError,
} from '../../src/content/video/storage/index.ts';

const digest = (text: string) => createHash('sha256').update(text).digest('hex');
const playlist = { mediaType: 'application/vnd.apple.mpegurl' };
const encode = (text: string) => new TextEncoder().encode(text);

test('a lost local PUT can only reconcile with the winner and package cleanup resumes beyond its first page', async () => {
  const storage = createVideoStorage({
    kind: 'local',
    root: LOCAL_MEDIA_ROOT,
    maxObjectBytes: LOCAL_MEDIA_MAX_OBJECT_BYTES,
  });
  const token = randomUUID();
  const send = developmentMediaHandler(token);
  const id = randomUUID();
  const sibling = randomUUID();
  const prefix = videoPrefix(id);
  const key = videoKey(id, 't1-1.m4s');
  const manifest = videoKey(id, 'master.m3u8');
  const keep = videoKey(sibling, 'master.m3u8');
  const bytes = encode('#EXTM3U\n');
  const write = (name: string, body: string, sha256 = digest(body)) =>
    send(
      new Request('http://127.0.0.1/_local/media/' + name, {
        method: 'PUT',
        body,
        headers: {
          'content-length': String(body.length),
          'if-none-match': '*',
          'x-local-media-key': token,
          'x-amz-content-sha256': sha256,
        },
      }),
    );
  try {
    expect((await write(key, 'AAAA', digest('BBBB'))).status).toBe(400);
    expect(await storage.head(key)).toBeNull();
    expect((await write(manifest, 'AAAA')).status).toBe(400);
    const [first, second] = await Promise.all([write(key, '1234'), write(key, 'abcd')]);
    expect([first.status, second.status].sort()).toEqual([201, 412]);
    const winner = first.status === 201 ? '1234' : 'abcd';
    const etag = digest(winner);
    expect(await storage.head(key)).toEqual({ key, byteCount: 4, sha256: etag, etag });
    expect(await storage.read(key, { etag, offset: 1, length: 2 })).toEqual(encode(winner.slice(1, 3)));
    await expect(storage.read(key, { etag: 'stale', offset: 1, length: 2 })).rejects.toBeInstanceOf(
      VideoObjectConflict,
    );

    const original = await storage.put(manifest, bytes, playlist);
    expect(await storage.put(manifest, bytes, playlist)).toEqual(original);
    await expect(storage.put(manifest, encode('#EXTBAD\n'), playlist)).rejects.toBeInstanceOf(VideoObjectConflict);
    await storage.put(keep, bytes, playlist);
    await storage.put(videoKey(id, 't1.m3u8'), bytes, playlist);
    const page = await storage.purge(prefix, null, 1);
    expect(page.deleted).toBe(1);
    expect(page.cursor).not.toBeNull();
    await expect(storage.purge(videoPrefix(sibling), page.cursor, 1)).rejects.toThrow();
    const rest = await storage.purge(prefix, page.cursor);
    expect(rest).toEqual({ cursor: null, deleted: 2 });
    expect(await storage.list(prefix)).toEqual({ cursor: null, objects: [] });
    expect(await storage.head(keep)).not.toBeNull();
  } finally {
    await storage.purge(prefix);
    await storage.purge(videoPrefix(sibling));
  }
});

function remote(transport: (request: Request) => Promise<Response>) {
  return createVideoStorage(
    {
      kind: 'r2',
      endpoint: 'https://r2.test',
      bucket: 'test-media',
      accessKeyId: 'fixture',
      secretAccessKey: 'fixture',
      maxObjectBytes: 20 * 1024 * 1024,
    },
    transport,
  );
}

test('an expired confirmation cannot open a storage request using the background worker budget', async () => {
  let requests = 0;
  const storage = remote(async () => {
    requests++;
    return new Response(null, { status: 404 });
  });
  const probe = () => storage.head(videoKey(randomUUID(), 't1-0.m4s'));
  await expect(withRequestDeadline(Date.now() - 1, probe)).rejects.toBeInstanceOf(VideoStorageError);
  expect(requests).toBe(0);
  expect(await probe()).toBeNull();
  expect(requests).toBe(1);
});

test('verification accepts only the exact signed range, never a whole or shifted object', async () => {
  const key = videoKey(randomUUID(), 't1-4.m4s');
  const seen: Request[] = [];
  let status = 206;
  let span = 'bytes 1-3/100';
  const storage = remote(async (request) => {
    seen.push(request);
    return new Response('abc', {
      status,
      headers: { etag: '"frozen"', 'content-length': '3', 'content-range': span },
    });
  });
  const read = () => storage.read(key, { etag: 'frozen', offset: 1, length: 3 });
  expect(await read()).toEqual(encode('abc'));
  expect(seen[0]!.headers.get('range')).toBe('bytes=1-3');
  expect(seen[0]!.headers.get('if-match')).toBe('"frozen"');
  expect(seen[0]!.redirect).toBe('manual');
  span = 'bytes 0-2/100';
  await expect(read()).rejects.toBeInstanceOf(VideoStorageError);
  status = 200;
  await expect(read()).rejects.toBeInstanceOf(VideoStorageError);
  status = 412;
  await expect(read()).rejects.toBeInstanceOf(VideoObjectConflict);
});

test('an S3 page with a neighboring revision never starts a delete, even after a valid first key', async () => {
  const prefix = videoPrefix(randomUUID());
  const keys = [prefix + 'master.m3u8', videoKey(randomUUID(), 't1.m3u8')];
  const methods: string[] = [];
  const storage = remote(async (request) => {
    methods.push(request.method);
    const entries = keys.map(
      (key) => '<Contents><Key>' + encodeURIComponent(key) + '</Key><Size>10</Size><ETag>"tag"</ETag></Contents>',
    );
    return new Response(
      '<ListBucketResult><EncodingType>url</EncodingType><Prefix>' +
        encodeURIComponent(prefix) +
        '</Prefix><KeyCount>2</KeyCount><IsTruncated>false</IsTruncated>' +
        entries.join('') +
        '</ListBucketResult>',
    );
  });
  await expect(storage.purge(prefix)).rejects.toBeInstanceOf(VideoStorageError);
  expect(methods).toEqual(['GET']);
});

test('S3 playlist retries bind the digest to an atomic create and reconcile an unchanged object on 412', async () => {
  const name = videoKey(randomUUID(), 'master.m3u8');
  const source = '#EXTM3U\n';
  const bytes = encode(source);
  const checksum = digest(source);
  const methods: string[] = [];
  let accepted = false;
  const storage = remote(async (request) => {
    methods.push(request.method);
    const headers = { etag: '"stored"', 'content-length': String(bytes.length), 'x-amz-meta-sha256': checksum };
    if (request.method === 'HEAD') return new Response(null, { headers });
    expect(request.headers.get('if-none-match')).toBe('*');
    const body = await request.text();
    expect(request.headers.get('x-amz-content-sha256')).toBe(digest(body));
    expect(request.headers.get('x-amz-meta-sha256')).toBe(digest(body));
    if (accepted) return new Response(null, { status: 412 });
    accepted = true;
    return new Response(null, { headers: { etag: '"stored"' } });
  });
  const original = await storage.put(name, bytes, playlist);
  expect(original).toEqual({ key: name, byteCount: bytes.length, etag: 'stored', sha256: checksum });
  expect(await storage.put(name, bytes, playlist)).toEqual(original);
  await expect(storage.put(name, encode('#EXTBAD\n'), playlist)).rejects.toBeInstanceOf(VideoObjectConflict);
  expect(methods).toEqual(['PUT', 'PUT', 'HEAD', 'PUT', 'HEAD']);
});
