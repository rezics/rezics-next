import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createCurrentConsentReader } from '@rezics/auth/current-consent';
import { startConsentServer, type ConsentServer } from '../community/membership-fixture.ts';
import { identitySupport } from '../imports/identity-fixture.ts';
import { startErasureWorker } from './support/erasure-worker.ts';
import { createSubjectIndex } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { Compile } from 'typebox/compile';
import {
  collectionPublicationStatusSchema,
  collectionPublishQueryRequestSchema,
} from '../../src/library/collection-publication-http.ts';
import { routeOf } from '../../src/route/route.ts';
import { createCollectionRulesFixture, type CollectionRulesFixture } from './support/collection-rules-fixture.ts';

test('whole-query input is closed, never coerces revision, and cannot select an owner or subset', () => {
  const input = Compile(collectionPublishQueryRequestSchema);
  expect(input.Check({ revision: 0, visibility: 'unlisted' })).toBe(true);
  expect(input.Check({ revision: 1, visibility: 'public' })).toBe(true);
  for (const body of [
    { revision: '1', visibility: 'public' },
    { revision: -1, visibility: 'public' },
    { revision: 1.5, visibility: 'public' },
    { revision: 1, visibility: 'private' },
    { revision: 1 },
    { revision: 1, visibility: 'public', subjectIds: [] },
    { revision: 1, visibility: 'public', ownerAccountId: randomUUID() },
    { revision: 1, visibility: 'public', filter: { owner: { presence: true } } },
  ])
    expect(input.Check(body)).toBe(false);
});

test('status grammar requires a completed reference only for complete and excludes internal creation data', () => {
  const status = Compile(collectionPublicationStatusSchema);
  const common = { id: randomUUID(), collectionId: randomUUID(), visibility: 'public' };
  const publication = { generation: randomUUID() };
  for (const phase of ['staging', 'awaiting_activation', 'refused']) {
    expect(status.Check({ ...common, phase })).toBe(true);
    expect(status.Check({ ...common, phase, publication })).toBe(false);
  }
  expect(status.Check({ ...common, phase: 'complete' })).toBe(false);
  const complete = { ...common, phase: 'complete', publication };
  expect(status.Check(complete)).toBe(true);
  for (const field of ['source', 'initiator', 'durableInitiator', 'rule', 'pins', 'custody', 'itemCount', 'selected'])
    expect(status.Check({ ...complete, [field]: {} })).toBe(false);
  expect(status.Check({ ...complete, publication: { ...publication, members: '0' } })).toBe(false);
});

describe('native whole-query publication through the existing default worker', () => {
  let f: CollectionRulesFixture;
  let consentServer: ConsentServer | undefined;
  let worker: Awaited<ReturnType<typeof startErasureWorker>> | undefined;
  beforeAll(async () => {
    const url = process.env.OPENSEARCH_URL;
    if (!url) throw new Error('Whole-query publication requires the owned Search service');
    const prefix = `library-publish-${randomUUID().replaceAll('-', '')}`;
    await createSubjectIndex(createOpenSearch(url), prefix, 1);
    f = await createCollectionRulesFixture();
    // Activation restores the original curator against current Auth consent over HTTPS.
    const temporaryRoot = resolve(import.meta.dir, '../../../../.temp');
    await mkdir(temporaryRoot, { recursive: true });
    const consent = createCurrentConsentReader({ database: identitySupport(f.runtime.identity).authDatabase.pool });
    consentServer = await startConsentServer(
      async (input) => (await consent.readCurrentConsent(input))?.scopes ?? null,
      temporaryRoot,
    );
    worker = await startErasureWorker(f.database.url, f.sourceWorkClient, {
      ...consentServer.env,
      KERNEL_ROUTE_KEY: Buffer.from(f.runtime.identity.routeKey).toString('base64url'),
      OPENSEARCH_URL: url,
      KERNEL_SEARCH_PREFIX: prefix,
    });
  }, 120_000);
  afterAll(async () => {
    try {
      await worker?.close();
    } finally {
      try {
        await consentServer?.close();
      } finally {
        await f?.close();
      }
    }
  });

  // Given a curator owns a private dynamic Collection with two matches,
  // When the curator asks to publish the whole current query and retries the original command,
  // Then one job is observed, other credentials cannot inspect it, and the default worker
  // publishes exactly those members for admitted readers.
  test('a curator requests and inspects an actual whole-query publication with current denial and exact retry', async () => {
    const subjectIds = [await f.subject('Whole-query first match'), await f.subject('Whole-query second match')];
    for (const subjectId of subjectIds) await f.entry(subjectId);
    const created = await f.send('POST', '/v1/collections', {
      membershipKind: 'dynamic',
      title: 'Whole-query publication',
      visibility: 'private',
      rule: { filter: { owner: { presence: true } } },
    });
    expect(created.status).toBe(201);
    const collection = (await created.json()).collection as { id: string; revision: number };
    await f.prepareSource(collection.id);
    const path = `/v1/collections/${collection.id}:publish`;
    const input = { revision: collection.revision, visibility: 'unlisted' };
    const key = randomUUID();
    const accepted = await f.send('POST', path, input, f.owner, key);
    expect(accepted.status).toBe(202);
    expect(accepted.headers.get('cache-control')).toBe('private, no-store');
    const progress = await accepted.json();
    expect(progress).toMatchObject({ collectionId: collection.id, visibility: 'unlisted' });
    expect(['staging', 'awaiting_activation']).toContain(progress.phase);
    expect(progress).not.toHaveProperty('publication');
    expect(Compile(collectionPublicationStatusSchema).Check(progress)).toBe(true);
    const retry = await f.send('POST', path, input, f.owner, key);
    expect([200, 202]).toContain(retry.status);
    expect((await retry.json()).id).toBe(progress.id);
    expect((await f.send('POST', path, input, f.reduced, key)).status).toBe(403);
    expect((await f.send('POST', path, input, f.other, key)).status).toBe(404);
    expect((await f.send('POST', path, input, null, key)).status).toBe(401);
    const statusPath = `/v1/collectionPublications/${progress.id}`;
    expect((await f.send('GET', statusPath, undefined, f.other)).status).toBe(404);
    expect((await f.send('GET', statusPath, undefined, f.reduced)).status).toBe(403);

    let complete;
    const deadline = Date.now() + 30_000;
    for (let attempt = 0; attempt < 100 && Date.now() < deadline; attempt++) {
      const response = await f.send('GET', statusPath);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      const status = await response.json();
      expect(Compile(collectionPublicationStatusSchema).Check(status)).toBe(true);
      expect(status.id).toBe(progress.id);
      expect(status.phase).not.toBe('refused');
      if (status.phase === 'complete') {
        complete = status;
        break;
      }
      expect(status).not.toHaveProperty('publication');
      await Bun.sleep(250);
    }
    expect(complete).toBeDefined();
    const members = await f.database.admin.query<{ subjectId: string }>(
      `SELECT subject_id::text AS "subjectId" FROM library.collection_source_output_member
       WHERE route=$1 AND collection_id=$2 AND generation=$3 ORDER BY subject_id LIMIT 3`,
      [routeOf(collection.id), collection.id, complete.publication.generation],
    );
    expect(members.rows.map((row) => row.subjectId)).toEqual([...subjectIds].sort());
    const receipt = await f.database.admin.query(
      `SELECT generation::text FROM library.collection_source_output_publication
       WHERE route=$1 AND collection_id=$2 AND generation=$3`,
      [routeOf(collection.id), collection.id, complete.publication.generation],
    );
    expect(receipt.rows).toEqual([{ generation: complete.publication.generation }]);
    // The completed generation must be useful to its public consumers, not only visible in native tables.
    for (const persona of [null, f.other]) {
      const detail = await f.send('GET', `/v1/collections/${collection.id}`, undefined, persona);
      expect(detail.status).toBe(200);
      const body = await detail.json();
      expect(body.collection.visibility).toBe('unlisted');
      const membersPath = `/v1/collections/${collection.id}/members`;
      let page = await f.send('GET', membersPath, undefined, persona);
      // Activation selects the immutable generation before its identity seal is ready.
      while (page.status === 503 && Date.now() < deadline) {
        await page.body?.cancel();
        await Bun.sleep(250);
        page = await f.send('GET', membersPath, undefined, persona);
      }
      expect(page.status).toBe(200);
      const output = await page.json();
      expect(output.members.map((member: { subjectId: string }) => member.subjectId).sort()).toEqual(
        [...subjectIds].sort(),
      );
      expect(output.next).toBeNull();
    }
  }, 120_000);
});
