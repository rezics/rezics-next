import { expect, test } from 'bun:test';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { bindCanonicalSourceWork } from '../../src/library/canonical-source-store.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { createWorkerAuthorization } from '../../src/work/authorization.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import type { WorkContext } from '../../src/work/registry.ts';
import { prepareCollectionSource } from '../library/support/collection-source-preparation.ts';
import {
  bindNativeLibraryFixture,
  createNativeLibraryWorkClient,
} from '../library/support/native-library-fixture-binding.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { createBody, day, resourceFixture } from './resource-fixture.ts';

test('a visitor gets the UTC pick and distinct curated occurrences only while the source is readable', async () => {
  const f = await resourceFixture();
  const restore = bindNativeLibraryFixture({ pool: f.db.pool, clock: f.clock });
  let client: WorkContext['client'] | undefined;
  try {
    client = await createNativeLibraryWorkClient(f.db.pool);
    await client.registerQueue('maintenance', WORK_QUEUES.maintenance);
    const source = { pool: f.db.pool, client, env: workerTestEnv(), clock: f.clock };
    const context: WorkContext = {
      ...source,
      queues: WORK_QUEUES,
      getAuthorization: () => createWorkerAuthorization(source),
      addEffects() {},
      addService() {},
    };
    bindCanonicalSourceWork(context);
    await f.available();
    const global = { route: 0, id: GLOBAL_CONTEXT };
    await f.access.grant(global, 'owner', 'collection:create');
    for (const who of ['owner', 'editor'] as const) {
      await f.access.grant(global, who, 'gate:collections');
      await f.access.grant(global, who, 'gate:zone_sources');
    }

    async function book(en: string) {
      const created = await f.call('owner', 'POST', '/v1/subjects', { type: 'schema:Book', labels: { en } });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      return created.body.subject.id as string;
    }
    const workId = await book('The Pilgrim');
    const outside = await book('Outside the Zone');
    const created = await f.call('owner', 'POST', '/v1/collections', { title: 'Two readings', visibility: 'private' });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const collectionId = created.body.collection.id as string;
    async function append(note: string, after: string | null) {
      const added = await f.call('owner', 'POST', `/v1/collections/${collectionId}/members`, {
        target: { family: 'subject', id: workId },
        note,
        after,
      });
      expect(added.status, JSON.stringify(added.body)).toBe(201);
      return added.body.member.id as string;
    }
    const first = await append('Read for the plot', null);
    const second = await append('Return for the illustrations', first);
    await prepareCollectionSource(context, f.accounts.owner, collectionId);
    const projection = linkProjection(f.db.pool);
    for (const partition of new Set([workId, outside].map((id) => partitionOf(routeOf(id)!)))) {
      for (let step = 0; ; step++) {
        const result = await projection.run(partition);
        if (result.status !== 'busy' && !result.envelopes) break;
        if (step === 7) throw new Error('Subject links did not catch up');
      }
    }

    const midnight = (Math.floor(f.clock().getTime() / day) + 1) * day;
    const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    const document: CompositionDocument = {
      root: { props: {} },
      content: [
        {
          type: 'BookEditorial',
          props: {
            id: 'pick',
            section: 'daily',
            entries: [
              { id: 'today', workId, day: date(midnight - 1), note: { en: 'Before midnight' } },
              { id: 'tomorrow', workId, day: date(midnight), note: { en: 'After midnight' } },
            ],
          },
        },
        {
          type: 'BookEditorial',
          props: {
            id: 'list',
            section: 'themed',
            entries: [{ id: 'double', collectionId, note: { en: 'Read twice' } }],
          },
        },
        {
          type: 'BookEditorial',
          props: {
            id: 'featured',
            section: 'featured',
            entries: [
              { id: 'outside', workId: outside, note: { en: 'Outside rationale' } },
              { id: 'inside', workId, collectionId, note: { en: 'Inside rationale' } },
            ],
          },
        },
      ],
    };
    const input = createBody();
    input.configuration.scope = [];
    input.configuration.pages = [{ id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document }];
    input.mounts = [collectionId];
    const zone = await f.create(input);
    await f.grant(zone.id, 'editor', 'zone:read');
    await f.grant(collectionId, 'owner', 'access:grant');
    const grant = {
      resource: { route: routeOf(collectionId)!, id: collectionId },
      subject: { kind: 'account', id: f.accounts.editor },
      actions: ['collection:read'],
      valid: '(,)',
    };
    expect((await f.call('owner', 'POST', '/v1/grants', grant)).status).toBe(201);

    async function visit() {
      const response = await f.read(zone.id, 'editor', { route: '' }, ['en']);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      const { nodes } = planReads(platformRegistry, response.body.document, { subject: null });
      const entries = (node: string) => response.body.reads[nodes[node]!].body.entries;
      const serialized = JSON.stringify(response.body);
      for (const value of [outside, 'Outside rationale']) expect(serialized).not.toContain(value);
      return { entries, serialized };
    }
    f.advance(midnight - 1 - f.clock().getTime());
    const before = await visit();
    expect(before.entries('pick')).toMatchObject([{ id: 'today', day: date(midnight - 1), workId }]);
    expect(before.serialized).not.toContain('After midnight');
    expect(before.entries('featured')).toMatchObject([{ id: 'inside', workId, collection: { id: collectionId } }]);
    expect(before.entries('list')).toMatchObject([
      {
        collection: {
          title: 'Two readings',
          occurrences: [
            { occurrenceId: first, workId, note: 'Read for the plot', summary: { id: workId } },
            { occurrenceId: second, workId, note: 'Return for the illustrations', summary: { id: workId } },
          ],
        },
      },
    ]);
    f.advance(1);
    const after = await visit();
    expect(after.entries('pick')).toMatchObject([{ id: 'tomorrow', day: date(midnight), workId }]);
    expect(after.serialized).not.toContain('Before midnight');

    async function expectConcealed() {
      const revoked = await visit();
      for (const node of ['pick', 'list', 'featured']) expect(revoked.entries(node)).toEqual([]);
      for (const value of [
        first,
        second,
        collectionId,
        workId,
        'Two readings',
        'Inside rationale',
        'Read twice',
        'Read for the plot',
      ])
        expect(revoked.serialized).not.toContain(value);
    }
    // The editor still holds collection:read when only the surface gate is withdrawn.
    await f.access.revoke(global, 'editor', 'gate:collections');
    await expectConcealed();
    await f.access.grant(global, 'editor', 'gate:collections');
    const restored = await visit();
    expect(restored.entries('list')).toHaveLength(1);
    expect(restored.entries('pick')).toMatchObject([{ id: 'tomorrow', workId }]);
    f.advance(day);
    expect((await visit()).entries('pick')).toEqual([]);

    expect((await f.call('owner', 'POST', '/v1/grants:revoke', grant)).status).toBe(200);
    await expectConcealed();
  } finally {
    await client?.close();
    restore();
    await f.close();
  }
}, 180_000);
