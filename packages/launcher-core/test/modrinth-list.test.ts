import { expect, test } from 'bun:test';
import { Modrinth } from '../src/modrinth.ts';
import { ModrinthRequests } from '../src/modrinth-requests.ts';

const target = { loader: 'fabric', version: '1.21.1' } as const;

test('compatible Modrinth summaries retain stable and older releases below 25 previews', async () => {
  const item = {
    project_id: 'atlas',
    name: 'Trail atlas',
    game_versions: [target.version],
    loaders: [target.loader],
    files: [],
    dependencies: [],
  };
  const stable = { ...item, id: 'river22', version_type: 'release', version_number: '2.2' };
  const previews = Array.from({ length: 25 }, (_, i) => ({
    ...item,
    id: 'beta' + i,
    version_type: 'beta',
    version_number: '3.0-beta.' + i,
  }));
  const fetcher = (async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    expect(url.pathname).toBe('/v2/project/atlas/version');
    expect(url.searchParams.get('loaders')).toBe('["fabric"]');
    expect(url.searchParams.get('game_versions')).toBe('["1.21.1"]');
    return Response.json([
      ...previews,
      { ...stable, id: 'unrelated', project_id: 'other' },
      { ...stable, id: 'different', loaders: ['forge'] },
      stable,
      { ...stable, id: 'stone11', version_number: '1.1' },
    ]);
  }) as typeof fetch;
  const client = new Modrinth(new ModrinthRequests(fetcher, 'test'));
  const versions = await client.list('atlas', target);
  expect(versions).toHaveLength(27);
  expect(versions.slice(25)).toMatchObject([
    { id: 'river22', version: '2.2', channel: 'release' },
    { id: 'stone11', version: '1.1', channel: 'release' },
  ]);
});

test('Modrinth project search validates positions and reports an unfinished provider window', async () => {
  const offsets: string[] = [];
  const fetcher = (async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    expect(url.pathname).toBe('/v2/search');
    const offset = url.searchParams.get('offset')!;
    offsets.push(offset);
    return Response.json({
      offset: 9999,
      total_hits: 10001,
      hits: [{ project_id: 'atlas', title: 'Trail atlas', description: 'Survey map' }],
    });
  }) as typeof fetch;
  const client = new Modrinth(new ModrinthRequests(fetcher, 'test'));
  await expect(client.search('Trail atlas', target, '10000')).rejects.toThrow('Invalid Modrinth page');
  await expect(client.search('Trail atlas', target, '25')).rejects.toThrow('unexpected projects');
  expect(await client.search('Trail atlas', target, '9999')).toMatchObject({
    items: [{ id: 'atlas' }],
    nextCursor: null,
    truncated: true,
  });
  expect(offsets).toEqual(['25', '9999']);
});
