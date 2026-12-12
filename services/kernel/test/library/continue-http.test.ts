import { afterAll, expect, test } from 'bun:test';
import { Pool, type PoolClient } from 'pg';
import { Value } from 'typebox/value';
import type { Static } from 'typebox';
import type { HttpResponse } from '../../../../specs/semantic-driver.ts';
import { builtinCollectionId } from '../../src/library/builtin-identity.ts';
import { libraryScopeSourceKey } from '../../src/semantic/identity-scoped-observations.ts';
import readRequestedSummaries from '../../src/semantic/summaries-requested-language.sql';
import readSummaries from '../../src/semantic/summaries-read.sql';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createReleasedDiscoveryFixture, discoveryKey } from '../support/released-discovery.ts';
import { createReleasedLibraryPopulation } from './support/released-library-population.ts';
import { continuePageSchema } from '../../src/library/adapters/continue-page.ts';

type ContinuePage = Static<ReturnType<typeof continuePageSchema>>;

afterAll(() => {
  // Linux reports the lifetime RSS high-water mark in KiB, including synchronous work between samples.
  const peakRssBytes = process.resourceUsage().maxRSS * 1024;
  console.info(`Continue HTTP peak RSS: ${peakRssBytes} bytes`);
  expect(peakRssBytes).toBeLessThan(1_500_000_000);
});

function queryText(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string')
    return value.text;
  return null;
}

function summaryReadCount(statements: readonly string[]): number {
  const queries = new Set(
    [readSummaries, readRequestedSummaries].flatMap((query) => [query['~standard'].query.text, query.sql]),
  );
  return statements.filter((statement) => queries.has(statement)).length;
}

function observePool(connectionString: string, statements: string[]): Pool {
  const pool = new Pool({ connectionString });
  // Observe each physical client once. Native work accounting replaces connect/query in place;
  // a proxy that looks up the current method when invoked would recurse into that replacement.
  pool.on('connect', (client: PoolClient) => {
    const query = client.query;
    client.query = function (this: PoolClient, ...args: unknown[]) {
      const text = queryText(args[0]);
      if (text !== null) statements.push(text);
      return (query as (...queryArgs: unknown[]) => unknown).apply(this, args);
    } as PoolClient['query'];
  });
  return pool;
}

function status(response: HttpResponse, expected: number, code?: string) {
  expect(response.status, JSON.stringify(response.body)).toBe(expected);
  if (code !== undefined) expect((response.body as Record<string, unknown>).code).toBe(code);
}
function page(response: HttpResponse): ContinuePage {
  expect(Value.Check(continuePageSchema(), response.body)).toBe(true);
  return response.body as ContinuePage;
}

test('Continue FULL preserves the unavailable result when the current native Source is absent', async () => {
  let kernelPool: Pool | undefined;
  const world = await createReleasedLibraryPopulation({
    version: 1,
    kernelPool: (connectionString) => (kernelPool = new Pool({ connectionString })),
  });
  try {
    await world.state();
    await world.sessions();
    await world.base.prepareOwnerIndex('alice');
    const everything = builtinCollectionId(world.base.personas.alice.accountId, { kind: 'everything' });
    if (!kernelPool) throw new Error('Missing owned fixture pool');
    const deleted = await kernelPool.query('DELETE FROM library.canonical_source_head WHERE collection_id=$1', [
      everything,
    ]);
    expect(deleted.rowCount).toBe(1);

    const response = await world.request('alice', 'GET', '/v1/libraryContinue?view=FULL');
    expect(response.status).toBe(503);
    expect(['dependency_unavailable', 'semantic_not_ready']).toContain(
      String((response.body as Record<string, unknown>).code),
    );
    expect(response.body).not.toHaveProperty('subjects');
    expect(response.body).not.toHaveProperty('next');
  } finally {
    await world.close();
  }
}, 180_000);

test('Continue FULL adds current bounded subject summaries while BASIC and view-independent cursors stay unchanged', async () => {
  const statements: string[] = [];
  const f = await createReleasedDiscoveryFixture({
    version: 1,
    kernelPool: (url) => observePool(url, statements),
  });
  try {
    await f.setup.openFeatures(['personal_library', 'reading_progress']);
    const type = 'schema:Book';
    const profileId = f.release.definition.types[type]!.library!.profileId;
    const active = f.release.definition.libraryProfiles![profileId]!.entryStateSet!.states.find(
      (candidate) => candidate.role === 'active',
    )!.id;
    for (const name of ['Continue FULL first', 'Continue FULL second']) {
      const subject = await f.createSubject(type, name);
      const saved = await f.request(
        'alice',
        'PUT',
        `/v1/libraryEntries/${subject.id}`,
        { state: active },
        discoveryKey(),
      );
      status(saved, 201);
    }
    await f.prepareOwnerIndex('alice');

    const accountId = f.personas.alice.accountId;
    const route = routeOf(accountId)!;
    const collectionId = builtinCollectionId(accountId, { kind: 'everything' });
    const incarnation = `${collectionId}:everything`;
    const sourceKey = libraryScopeSourceKey(
      { route, collectionId, incarnation, scope: 'private_builtin' },
      { accountId },
    );
    // Keep the installed custody precondition for a terminal release fixture alongside the real Source producer.
    const custody = await f.inspect(
      `SELECT s.active,s.scan_complete AS "scanComplete",h.released,
              EXISTS(SELECT 1 FROM library.identity_scope_plan p
                WHERE (p.route,p.capture_id)=(c.route,c.capture_id)) AS "retainedPlan"
       FROM library.canonical_source_head head
       JOIN library.canonical_source_generation g USING (route,collection_id,generation)
       JOIN semantic.identity_scope_summary s
         ON (s.partition_no,s.source_key,s.scope_id)=($4,$5,'collection-source')
        AND (s.capture_id,s.revision)=(g.query_capture_id,g.query_capture_revision)
       JOIN library.native_source_capture c
         ON (c.route,c.capture_id)=(g.route,s.capture_id)
        AND (c.collection_id,c.account_id,c.incarnation,c.scope)=($2,$3,$6,'private_builtin')
       JOIN library.native_source_receipt r ON (r.route,r.capture_id)=(c.route,c.capture_id)
       JOIN library.native_source_hold h
         ON (h.route,h.capture_id,h.hold_id,h.transaction_id)=(r.route,r.capture_id,s.registration,r.transaction_id)
       WHERE (head.route,head.collection_id,g.logical_owner_id)=($1,$2,$3)
         AND g.state='complete' AND g.source_exhausted AND c.complete AND s.state='ready'`,
      [route, collectionId, accountId, partitionOf(route), sourceKey, incarnation],
    );
    expect(custody.rows).toEqual([{ active: 0, scanComplete: true, released: false, retainedPlan: false }]);

    const request = (suffix = '', headers: Record<string, string> = {}) =>
      f.request('alice', 'GET', `/v1/libraryContinue?limit=1${suffix}`, undefined, headers);
    const basic = await request();
    status(basic, 200);
    const basicPage = page(basic);
    expect(Object.keys(basic.body).sort()).toEqual(['next', 'subjects']);
    expect(Object.keys(basicPage.subjects[0]!).sort()).toEqual([
      'activeProgressSession',
      'lastActivityAt',
      'state',
      'subjectId',
    ]);
    expect(basic.headers.get('cache-control')).toContain('private');
    expect(basic.headers.get('cache-control')).toContain('no-store');

    const explicitlyBasic = await request('&view=BASIC');
    status(explicitlyBasic, 200);
    const explicitlyBasicPage = page(explicitlyBasic);
    expect(explicitlyBasicPage.subjects).toEqual(basicPage.subjects);
    expect(explicitlyBasicPage.subjects[0]).not.toHaveProperty('subject');

    statements.length = 0;
    const full = await request('&view=FULL', { 'accept-language': 'en' });
    status(full, 200);
    const fullPage = page(full);
    const first = fullPage.subjects[0]!;
    const firstSummary = first.subject!;
    expect(firstSummary.id).toBe(first.subjectId);
    expect(firstSummary.type).toBe(type);
    expect(firstSummary.label?.value).toContain('Continue FULL');
    expect(Object.keys(firstSummary).sort()).toEqual(['cover', 'creativeWork', 'id', 'label', 'type', 'types']);
    expect(full.headers.get('cache-control')).toContain('private');
    expect(full.headers.get('cache-control')).toContain('no-store');
    expect(summaryReadCount(statements)).toBe(new Set([partitionOf(routeOf(first.subjectId)!)]).size);

    const next = basicPage.next;
    if (typeof next !== 'string') throw new Error('Two active subjects require a next cursor at limit 1');
    statements.length = 0;
    const secondPage = await request(`&view=FULL&cursor=${encodeURIComponent(next)}`);
    status(secondPage, 200);
    const resumed = page(secondPage);
    expect(resumed.subjects).toHaveLength(1);
    expect(resumed.subjects[0]!.subject!.id).toBe(resumed.subjects[0]!.subjectId);
    expect(resumed.subjects[0]!.subjectId).not.toBe(first.subjectId);

    const secondHomes = new Set(resumed.subjects.map((row) => partitionOf(routeOf(row.subjectId)!)));
    expect(summaryReadCount(statements)).toBe(secondHomes.size);

    for (const suffix of ['&view=COMPACT', '&accountId=anything', '&orderBy=subject']) {
      const invalid = await request(suffix);
      status(invalid, 400, 'invalid_request');
    }
    const invalidCursor = await request('&view=FULL&cursor=not-a-cursor');
    status(invalidCursor, 400, 'invalid_cursor');
  } finally {
    await f.close();
  }
}, 180_000);
