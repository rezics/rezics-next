import { afterAll, beforeAll, expect, test } from 'bun:test';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { Compile } from 'typebox/compile';
import { bindCanonicalSourceWork } from '../../src/library/canonical-source-store.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { createWorkerAuthorization } from '../../src/work/authorization.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import type { WorkContext } from '../../src/work/registry.ts';
import { ZonePageResponseSchema } from '../../src/zones/contract.ts';
import { ZonePageReadProgressSchema } from '../../src/zones/page-continuation.ts';
import { prepareCollectionSource } from '../library/support/collection-source-preparation.ts';
import {
  bindNativeLibraryFixture,
  createNativeLibraryWorkClient,
} from '../library/support/native-library-fixture-binding.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { createBody, page, resourceFixture, type ResourceFixture } from './resource-fixture.ts';

let f: ResourceFixture;
let restoreLibrary: (() => void) | undefined;
let sourceContext: WorkContext;
const route = 'books';
const pageResponse = Compile(ZonePageResponseSchema());
const progress = Compile(ZonePageReadProgressSchema());
type Answer = Awaited<ReturnType<ResourceFixture['call']>>;

beforeAll(async () => {
  f = await resourceFixture();
  restoreLibrary = bindNativeLibraryFixture({ pool: f.db.pool, clock: f.clock });
  const client = await createNativeLibraryWorkClient(f.db.pool);
  await client.registerQueue('maintenance', WORK_QUEUES.maintenance);
  const source = { pool: f.db.pool, client, env: workerTestEnv(), clock: f.clock };
  sourceContext = {
    ...source,
    queues: WORK_QUEUES,
    getAuthorization: () => createWorkerAuthorization(source),
    addEffects() {},
    addService() {},
  };
  bindCanonicalSourceWork(sourceContext);
  await f.available();
  for (const who of ['owner', 'editor'] as const) {
    await f.access.grant({ route: 0, id: GLOBAL_CONTEXT }, who, 'gate:collections');
    await f.access.grant({ route: 0, id: GLOBAL_CONTEXT }, who, 'gate:zone_sources');
  }
}, 120_000);

afterAll(async () => {
  try {
    await sourceContext?.client.close();
  } finally {
    try {
      await f?.close();
    } finally {
      restoreLibrary?.();
    }
  }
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
    const added = await f.call('owner', 'POST', `/v1/collections/${collection}/members`, {
      target: { family: 'subject', id: id },
    });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    ids.push(id);
  }
  await prepareCollectionSource(sourceContext, f.accounts.owner, collection);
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
    { id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document: page('Home') },
    { id: 'df593e9d-b52c-467d-bf3b-6bc3b23d661d', route, document },
  ];
  input.mounts = [collection];
  const { id } = await f.create(input);
  await f.grant(id, 'editor', 'zone:read');
  await f.grant(collection, 'owner', 'access:grant');
  const grant = {
    resource: { route: routeOf(collection)!, id: collection },
    subject: { kind: 'account', id: f.accounts.editor },
    actions: ['collection:read'],
    valid: '(,)',
  };
  const granted = await f.call('owner', 'POST', '/v1/grants', grant);
  expect(granted.status, JSON.stringify(granted.body)).toBe(201);

  const projection = linkProjection(f.db.pool);
  for (const partition of new Set(ids.map((id) => partitionOf(routeOf(id)!)))) {
    for (let step = 0; ; step++) {
      const result = await projection.run(partition);
      if (result.status !== 'busy' && result.envelopes === 0) break;
      if (step === 7) throw new Error('Zone replay fixture Subject links did not catch up');
    }
  }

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
  expect(first.ids).toEqual([a!]);
  expect(first.next).toEqual(expect.any(String));
  const second = await site.window(first.next!);
  expect(second.ids).toEqual([b!]);
  expect(second.next).toEqual(expect.any(String));
  const visit = await site.visit(b!);
  expect(visit.status, JSON.stringify(visit.body)).toBe(200);
  expect(visit.body.subject).toBe(b!);
  expect(await site.window(first.next!)).toEqual(second);
  expect(await site.window(first.next!)).toEqual(second);
  expect(await site.window(second.next!)).toEqual({ ids: [c!], next: null });
}, 120_000);

test('terminal replay keeps page B and rechecks both the source and Zone grants', async () => {
  const site = await fixture(['Terminal A', 'Terminal B']);
  const [a, b] = site.ids;
  const first = await site.window();
  expect(first.ids).toEqual([a!]);
  expect(first.next).toEqual(expect.any(String));
  const second = await site.window(first.next!);
  expect(second).toEqual({ ids: [b!], next: null });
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
