import { expect, test } from 'bun:test';
import { bundledDigest } from '@rezics/definitions/bundled';
import { CALENDAR_INDEX_FORMAT } from '../../src/search/release-search-calendar.ts';
import { readZoneBookWindow } from '../../src/search/zone-book-window.ts';
import { createZoneCollectionAdapter } from '../../src/library/zone-collection-adapter.ts';
import { scopeAllowance } from '../../src/search/scope-work.ts';
import { ZoneWork } from '../../src/zones/membership.ts';

test('A one-row Books slot charges both rank keys and refuses to treat the first as the entire catalogue', async () => {
  const deadline = Date.now() + 5000;
  const initial = scopeAllowance(256 + 9, crypto.randomUUID());
  const work = new (ZoneWork())(createZoneCollectionAdapter().createWork(initial, deadline));
  work.select('works', 'name', 1);
  expect(work.allowance().remaining.candidateKeys).toBe(9);
  const alias = 'book-test-subjects';
  const index = alias + '-g1';
  const reads: string[] = [];
  const runtime = {
    prefix: 'book-test-',
    publicFilters: () => ({ publication: {} }),
    source: {
      readBookAnchorsOnSnapshot() {
        throw new Error('A partial publication cannot authorize the reader');
      },
    },
    client: {
      async request(_method: string, path: string) {
        reads.push(path);
        if (path === '/_resolve/index/' + alias + '*')
          return {
            status: 200,
            body: {
              indices: [{ name: index, aliases: [alias], attributes: ['open'] }],
              aliases: [{ name: alias, indices: [index] }],
              data_streams: [],
            },
          };
        if (path === '/' + index)
          return {
            status: 200,
            body: {
              [index]: {
                settings: { index: { uuid: 'physical' } },
                mappings: { _meta: { calendar_range_format: CALENDAR_INDEX_FORMAT } },
              },
            },
          };
        throw new Error('The partial rank cannot start an ordered search');
      },
    },
    pool: {
      connect: async () => ({
        release() {},
        async query(q: string | { name?: string; values?: unknown[] }) {
          if (typeof q !== 'string' && q.name === 'search_single_type_publication_v1') {
            reads.push('rank');
            expect(q.values).toContain('2');
            return { rows: [{ ready: true }, { ready: true }] };
          }
          return { rows: [] };
        },
      }),
    },
  };
  // The first rank read includes lookahead. Its second key rules out an exhaustive proof
  // under the nine-key ceiling before any private disclosures or ordered NAME query.
  const result = await readZoneBookWindow(
    runtime as unknown as Parameters<typeof readZoneBookWindow>[0],
    { actor: { kind: 'anonymous' }, routeKey: new Uint8Array(32), deadline, access: {} as never },
    bundledDigest,
    1,
    work.allowance(),
  );
  expect(reads).toEqual(['/_resolve/index/' + alias + '*', '/' + index, 'rank']);
  expect(result.work.used.candidateKeys).toBe(2);
  expect(result).not.toHaveProperty('rows');
});

test('only an exact Edition type covered by the pinned saved union admits a direct NAME window', async () => {
  const { coversEditionList } = await import('../../src/zones/complete-book-window.ts');
  const sources = {
    revision: '1',
    scopes: ['book/all', 'book/editions', 'book/before-2000'],
    mounts: [],
    releaseDigest: bundledDigest,
  };
  const filter = { type: { in: ['bf:Instance'] } };
  expect(coversEditionList(sources, filter)).toBe(true);
  expect(coversEditionList({ ...sources, scopes: ['book/editions'] }, filter)).toBe(true);
  expect(coversEditionList({ ...sources, scopes: ['book/all', 'book/before-2000'] }, filter)).toBe(false);
  expect(coversEditionList({ ...sources, scopes: ['book/editions', 'book/missing'] }, filter)).toBe(false);
  expect(coversEditionList({ ...sources, mounts: [crypto.randomUUID()] }, filter)).toBe(false);
  expect(coversEditionList({ ...sources, releaseDigest: 'sha256:' + '0'.repeat(64) }, filter)).toBe(false);
  expect(coversEditionList(sources, { type: { in: ['bf:Instance', 'schema:Book'] } })).toBe(false);
  expect(coversEditionList(sources, { and: [filter, { saved: 'book/before-2000' }] })).toBe(false);
});
