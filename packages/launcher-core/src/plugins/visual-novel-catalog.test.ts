import type { VisualNovelCatalogDetails } from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Locks } from '../storage.ts';
import { createVisualNovelCatalog, type VisualNovelCatalogSource } from './visual-novel-catalog.ts';

const details = {
  title: 'Blue Sky',
  originalTitle: '青空',
  developer: 'Snow, Flight',
  developerIds: 'p8, p9',
  released: '2024-02-29',
  vndbId: 'v17',
} satisfies VisualNovelCatalogDetails;
const installation = {
  id: 'game-test',
  kind: 'visual-novel' as const,
  name: 'Private title',
  executable: 'C:\\private\\play.exe',
  workingDirectory: 'C:\\private',
  subjectId: 'private-subject',
};
function profile(folder = '') {
  return {
    async visualNovel(id: string) {
      if (id !== installation.id) throw new Error('Choose a visual novel instance.');
      return installation;
    },
    directory: () => folder,
  };
}
const fixture = {
  id: 'v17',
  title: 'Blue Sky',
  titles: [
    { title: 'Ciel', main: false },
    { title: '青空', main: true },
  ],
  developers: [
    { name: 'Snow', id: 'p8' },
    { name: 'Flight', id: 'p9' },
  ],
  released: '2024-02-29',
  image: { url: 'https://example.invalid/forbidden' },
  description: 'Unrequested data',
};
const unexpected = async () => {
  throw new Error('Unexpected request');
};

test('catalog entries are local, revision checked, isolated from instance fields and clearable', async () => {
  const scratch = fileURLToPath(new URL('../../../../.temp/', import.meta.url));
  await mkdir(scratch, { recursive: true });
  const folder = await mkdtemp(join(scratch, 'vn-catalog-'));
  try {
    const id = installation.id;
    const metadata = join(folder, 'instance.json');
    const file = join(folder, 'visual-novel-catalog.json');
    await writeFile(metadata, JSON.stringify(installation));
    const open = () => createVisualNovelCatalog(profile(folder), new Locks(), unexpected as unknown as typeof fetch);
    const api = open();
    const initial = await api.readVisualNovelCatalog(id);
    expect(initial.details).toBeNull();
    await expect(api.readVisualNovelCatalog('minecraft')).rejects.toThrow('visual novel');
    await expect(
      api.saveVisualNovelCatalog(id, { ...details, released: '2025-02-29' }, initial.revision),
    ).rejects.toThrow('release date');
    await expect(
      api.saveVisualNovelCatalog(id, { ...details, developerIds: 'p1, p1' }, initial.revision),
    ).rejects.toThrow('developer IDs');
    await expect(
      api.saveVisualNovelCatalog(id, { ...details, vndbId: '../../other' }, initial.revision),
    ).rejects.toThrow('VNDB ID');
    const saved = await api.saveVisualNovelCatalog(id, details, initial.revision);
    expect(await open().readVisualNovelCatalog(id)).toEqual(saved);
    expect(saved.details).toEqual(details);
    const next = api.saveVisualNovelCatalog(id, { ...details, released: '2024-09' }, saved.revision);
    const stale = api.saveVisualNovelCatalog(id, null, saved.revision);
    const updated = await next;
    await expect(stale).rejects.toThrow('changed');
    expect((await api.readVisualNovelCatalog(id)).details?.released).toBe('2024-09');
    expect(await api.saveVisualNovelCatalog(id, null, updated.revision)).toEqual(initial);
    expect(await Bun.file(file).exists()).toBe(false);
    expect(await readFile(metadata, 'utf8')).toBe(JSON.stringify(installation));
    await writeFile(file, '{');
    await expect(api.saveVisualNovelCatalog(id, details, initial.revision)).rejects.toThrow('damaged');
    expect(await readFile(file, 'utf8')).toBe('{');
    await writeFile(file, 'x'.repeat(16 * 1024 + 1));
    await expect(api.readVisualNovelCatalog(id)).rejects.toThrow('unavailable');
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('Kana sends only the explicit title or ID with fixed fields, no paths, images or automatic requests', async () => {
  const requests: Request[] = [];
  const fetcher = async (url: URL, init: RequestInit) => {
    requests.push(new Request(url, init));
    return Response.json({ results: [fixture], more: requests.length === 1 });
  };
  const api = createVisualNovelCatalog(profile(), new Locks(), fetcher as unknown as typeof fetch);
  for (const query of ['', installation.executable, 'https://example.invalid/', '/tmp/story', 'a'.repeat(121)]) {
    await expect(api.searchVisualNovelCatalog(query)).rejects.toThrow('title');
  }
  await expect(api.searchVisualNovelCatalog('Sky', AbortSignal.abort())).rejects.toThrow();
  expect(requests).toHaveLength(0);
  await expect(api.searchVisualNovelCatalog('v17', undefined, 2)).rejects.toThrow('Restart');
  expect(await api.searchVisualNovelCatalog(' Blue Sky ')).toEqual({ matches: [details], more: true });
  expect(await api.searchVisualNovelCatalog('Blue Sky', undefined, 2)).toEqual({ matches: [details], more: false });
  expect(await api.searchVisualNovelCatalog('v17')).toEqual({ matches: [details], more: false });
  expect(requests).toHaveLength(3);
  for (const [i, request] of requests.entries()) {
    expect(request.url).toBe('https://api.vndb.org/kana/vn');
    expect(request.method).toBe('POST');
    expect(request.redirect).toBe('error');
    expect(request.headers.has('authorization')).toBe(false);
    expect(await request.json()).toEqual({
      filters: i === 2 ? ['id', '=', 'v17'] : ['search', '=', 'Blue Sky'],
      fields: 'title,titles{main,title},developers{id,name},released',
      page: i === 1 ? 2 : 1,
      sort: i === 2 ? 'id' : 'searchrank',
      results: 8,
    });
  }
});

test('unexpected catalog responses fail closed and a throttled search does not retry', async () => {
  const replies = [
    Response.json({ more: false, results: [{ ...fixture, id: 'v18' }] }),
    Response.json({ more: false, results: [{ ...fixture, titles: [] }] }),
    Response.json({ more: false, results: [{ ...fixture, developers: [{ id: 'p1', name: 'invalid\nname' }] }] }),
    new Response(' '.repeat(5_242_881) + '{"results":[]}'),
    new Response(null, { status: 429 }),
  ];
  const fetcher = mock(async () => replies.shift()!);
  const api = createVisualNovelCatalog(profile(), new Locks(), fetcher as unknown as typeof fetch);
  for (let i = 0; i < 4; i++) await expect(api.searchVisualNovelCatalog('v17')).rejects.toThrow('Could not read');
  await expect(api.searchVisualNovelCatalog('v17')).rejects.toThrow('limiting');
  expect(fetcher).toHaveBeenCalledTimes(5);
});

test('a fixture source can supply normalized results without networking and late replies honor cancellation', async () => {
  const controller = new AbortController();
  const source: VisualNovelCatalogSource = {
    async search(query) {
      if (query === 'cancel') controller.abort();
      return { matches: [details], more: false };
    },
  };
  const api = createVisualNovelCatalog(profile(), new Locks(), unexpected as unknown as typeof fetch, source);
  expect(await api.searchVisualNovelCatalog('Sky')).toEqual({ matches: [details], more: false });
  await expect(api.searchVisualNovelCatalog('cancel', controller.signal)).rejects.toThrow();
});
