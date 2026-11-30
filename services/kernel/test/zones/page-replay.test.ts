import { afterAll, beforeAll, expect, test } from 'bun:test';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { Compile } from 'typebox/compile';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { ZonePageResponseSchema } from '../../src/zones/contract.ts';
import { zoneDigest, zoneWork } from '../../src/zones/membership.ts';
import { ZonePageReadProgressSchema } from '../../src/zones/page-continuation.ts';
import { zonePageWork } from '../../src/zones/page-work.ts';
import { initialUnionPosition } from '../../src/zones/union.ts';
import { createBody, page, resourceFixture, type ResourceFixture } from './resource-fixture.ts';

let f: ResourceFixture;
const route = 'books';
const pageResponse = Compile(ZonePageResponseSchema());
const progress = Compile(ZonePageReadProgressSchema());
type Answer = Awaited<ReturnType<ResourceFixture['call']>>;

beforeAll(async () => {
  f = await resourceFixture();
  await f.available();
  for (const who of ['owner', 'editor'] as const) {
    await f.access.grant({ route: 0, id: GLOBAL_CONTEXT }, who, 'gate:collections');
    await f.access.grant({ route: 0, id: GLOBAL_CONTEXT }, who, 'gate:zone_sources');
  }
}, 120_000);

afterAll(async () => {
  await f?.close();
});

async function fixture(labels: string[]) {
  const created = await f.call('owner', 'POST', '/v1/collections', {
    title: 'Replay source',
    visibility: 'private',
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const collection = created.body.collection.id as string;
  const ids: string[] = [];
  for (const label of labels) {
    const subject = await f.call('owner', 'POST', '/v1/subjects', { type: 'schema:Book', labels: { en: label } });
    expect(subject.status, JSON.stringify(subject.body)).toBe(201);
    const id = subject.body.subject.id as string;
    const added = await f.call('owner', 'POST', `/v1/collections/${collection}/members`, { subjectId: id });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    ids.push(id);
  }
  const document: CompositionDocument = {
    root: { props: {} },
    content: [
      {
        type: 'Members',
        props: {
          id: 'list',
          title: { en: 'Books' },
          source: { kind: 'collection', id: collection },
          limit: 1,
          paged: true,
        },
      },
    ],
  };
  const input = createBody();
  input.configuration.scope = [];
  input.configuration.pages = [
    { route: '', document: page('Home') },
    { route, document },
  ];
  input.mounts = [collection];
  const { id } = await f.create(input);
  await f.grant(id, 'editor', 'zone:read');
  const grant = {
    resource: { route: routeOf(collection)!, id: collection },
    subject: { kind: 'account', id: f.accounts.editor },
    actions: ['collection:read'],
    valid: '(,)',
  };
  const granted = await f.call('owner', 'POST', '/v1/grants', grant);
  expect(granted.status, JSON.stringify(granted.body)).toBe(201);

  const endpoint = `/v1/zones/${id}:readPage`;
  const read = (cursor?: string) =>
    f.call('editor', 'POST', cursor ? `${endpoint}?cursor=${encodeURIComponent(cursor)}` : endpoint, {
      target: { route },
      languages: ['en'],
    });
  const key = planReads(platformRegistry, document, { subject: null }).nodes.list!;
  async function resolve(request: (cursor?: string) => Promise<Answer>, cursor?: string) {
    let answer = await request(cursor);
    const seen = new Set<string>();
    while (answer.status === 202) {
      expect(progress.Check(answer.body), JSON.stringify(answer.body)).toBe(true);
      expect(answer.headers.get('cache-control')).toBe('private, no-store');
      const next = answer.body.next as string;
      expect(seen.has(next)).toBe(false);
      expect(seen.size).toBeLessThan(8);
      seen.add(next);
      answer = await request(next);
    }
    return answer;
  }
  async function window(cursor?: string) {
    const answer = await resolve(read, cursor);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect(pageResponse.Check(answer.body), JSON.stringify(answer.body)).toBe(true);
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    const list = (answer.body as Record<string, any>).reads[key];
    expect(list.status, JSON.stringify(list)).toBe(200);
    return {
      ids: list.body.members.map((member: { subjectId: string }) => member.subjectId) as string[],
      next: list.body.next as string | null,
    };
  }
  return {
    id,
    ids: ids.sort(),
    read,
    window,
    visit: (subject: string) =>
      resolve((cursor) =>
        f.call('editor', 'POST', cursor ? `${endpoint}?cursor=${encodeURIComponent(cursor)}` : endpoint, {
          target: { subject },
          languages: ['en'],
        }),
      ),
    revokeSource: () => f.call('owner', 'POST', '/v1/grants:revoke', grant),
    revokeZone: () => f.revoke(id, 'editor', 'zone:read'),
  };
}

test('a configured Members cursor replays page B after a Subject visit and keeps the successor for C', async () => {
  const site = await fixture(['Replay A', 'Replay B', 'Replay C']);
  const [a, b, c] = site.ids;
  const first = await site.window();
  expect(first.ids).toEqual([a]);
  expect(first.next).toEqual(expect.any(String));
  const second = await site.window(first.next!);
  expect(second.ids).toEqual([b]);
  expect(second.next).toEqual(expect.any(String));
  const visit = await site.visit(b!);
  expect(visit.status, JSON.stringify(visit.body)).toBe(200);
  expect(visit.body.subject).toBe(b!);
  expect(await site.window(first.next!)).toEqual(second);
  expect(await site.window(first.next!)).toEqual(second);
  expect(await site.window(second.next!)).toEqual({ ids: [c], next: null });
}, 120_000);

test('retained preparation recovers its successor and only the CAS winner can publish a page', async () => {
  const site = await fixture(['Preparation locator']);
  const deps = {
    pool: f.db.pool,
    tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(74)]]) },
    clock: f.clock,
  };
  const basis = zoneDigest('test-only preparation basis');
  const open = (cursor?: string) =>
    zonePageWork(deps, {
      id: site.id,
      actor: { kind: 'anonymous' },
      body: { target: { route } },
      basis,
      work: zoneWork(Date.now() + 30_000),
      replay: true,
      ...(cursor ? { cursor } : {}),
    });
  const initial = initialUnionPosition(basis);
  const opening = await (await open()).progress({ reads: { list: initial } });
  const inProgress = { ...initial, after: [site.ids[0]!] as const };
  const next = await (await open(opening)).progress({ reads: { list: inProgress } });
  const resumed = await open(next);
  const finishedDiscovery = await resumed.progress({
    reads: { list: { ...inProgress, exhausted: true } },
  });
  expect((await open(opening)).replay).toMatchObject({ kind: 'preparing', next: finishedDiscovery });

  const winner = await open(finishedDiscovery);
  const contender = await open(finishedDiscovery);
  const delivered = { list: { basis, rows: [], exhausted: true } };
  expect(await winner.complete(null, delivered)).toBeNull();
  await expect(contender.complete(null, delivered)).rejects.toMatchObject({ code: 'semantic_not_ready' });
  const terminal = { kind: 'page', next: null, reads: delivered };
  expect((await open(opening)).replay).toMatchObject(terminal);
  expect((await open(finishedDiscovery)).replay).toMatchObject(terminal);
  expect((await open(next)).replay).toBeUndefined();
}, 120_000);

test('terminal replay keeps page B and rechecks both the source and Zone grants', async () => {
  const site = await fixture(['Terminal A', 'Terminal B']);
  const [a, b] = site.ids;
  const first = await site.window();
  expect(first.ids).toEqual([a]);
  expect(first.next).toEqual(expect.any(String));
  const second = await site.window(first.next!);
  expect(second).toEqual({ ids: [b], next: null });
  expect(await site.window(first.next!)).toEqual(second);

  expect((await site.revokeSource()).status).toBe(200);
  const sourceDenied = await site.read(first.next!);
  expect(sourceDenied.status, JSON.stringify(sourceDenied.body)).toBe(503);
  expect(sourceDenied.headers.get('retry-after')).not.toBeNull();
  expect(sourceDenied.body).not.toHaveProperty('reads');
  expect(sourceDenied.body).not.toHaveProperty('next');
  expect((await site.visit(b!)).status).toBe(404);

  await site.revokeZone();
  const zoneDenied = await site.read(first.next!);
  expect(zoneDenied.status, JSON.stringify(zoneDenied.body)).toBe(404);
  expect(zoneDenied.body.code).toBe('not_found');
}, 120_000);
