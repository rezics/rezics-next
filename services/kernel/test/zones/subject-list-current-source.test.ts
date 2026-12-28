import { expect, mock, test } from 'bun:test';
import type { Pool } from 'pg';
import { createZoneCollectionAdapter } from '../../src/library/zone-collection-adapter.ts';
import * as summaries from '../../src/semantic/summaries.ts';
import {
  bindZoneCollectionPort,
  peekZoneCollectionPort,
  unbindZoneCollectionPort,
} from '../../src/zones/collection-port.ts';
import * as membership from '../../src/zones/membership.ts';
import { readZoneSubjects } from '../../src/zones/page-runtime.ts';
import {
  bindZoneResourceApplication,
  tryZoneResourceApplication,
  unbindZoneResourceApplication,
  type ZoneResourceApplication,
  type ZoneResourceRuntime,
} from '../../src/zones/resource-application.ts';

test('Zone subject list rechecks source membership after the subject summary is read', async () => {
  const zoneId = '0193c000-0002-7000-8000-000000000000';
  const id = '0193c100-0002-7000-8000-000000000001';
  const at = '2026-11-29T00:00:00.000Z';
  const calls: string[] = [];
  let withdrawn = false;
  const candidate = { id, key: [id] as const, source: 0 };
  const summary = {
    id,
    type: 'schema:Book',
    types: ['schema:Book'],
    label: { language: 'en', value: 'A readable book' },
    creativeWork: true,
    cover: null,
  };
  const contains: membership.ZoneMembership['contains'] = async () => {
    calls.push(withdrawn ? 'source-withdrawn' : 'source-current');
    return withdrawn ? { value: false } : { value: true, source: 0 };
  };
  const originalMembership = { ...membership };
  const originalSummaries = { ...summaries };
  mock.module('../../src/zones/membership.ts', () => ({
    ...originalMembership,
    createZoneMembership: async (): Promise<membership.ZoneMembership> => ({
      basis: 'books-source',
      order: 'id',
      streams: [
        {
          basis: 'books-source',
          async prefix() {
            return { rows: [candidate], covered: null, exhausted: true };
          },
          member: contains,
        },
      ],
      prefixAvailable: () => true,
      contains,
    }),
  }));
  mock.module('../../src/semantic/summaries.ts', () => ({
    ...originalSummaries,
    readSubjectSummaryObservation: async (_dependencies: unknown, ids: readonly string[]) => {
      expect(ids).toEqual([id]);
      calls.push('summary');
      // Collection access can change during this read without making the public Subject summary stale.
      withdrawn = true;
      return {
        summaries: new Map([[id, summary]]),
        components: [],
        async current() {
          return true;
        },
      };
    },
  }));

  async function query(query: string | { text: string; rowMode?: 'array' }) {
    const text = typeof query === 'string' ? query : query.text;
    if (text.includes('AS fresh_table'))
      throw Object.assign(new Error('test catalog unavailable'), { code: '42501', severity: 'ERROR' });
    if (text.includes('FROM access.exposure_opening')) {
      const rows = typeof query !== 'string' && query.rowMode === 'array' ? [[at, 't']] : [{ at, open: true }];
      return { rows, rowCount: 1 };
    }
    if (text.includes('INSERT INTO zones.page_preparation')) {
      calls.push('progress');
      return { rows: [{ revision: '1' }], rowCount: 1 };
    }
    if (text.includes('FROM zones.page_preparation')) return { rows: [], rowCount: 0 };
    throw new Error(`Unexpected test query: ${text}`);
  }
  const pool = { query, connect: async () => ({ query, release() {} }) } as unknown as Pool;
  const page: ZoneResourceRuntime['reads']['page'] = async () => ({
    zone: {
      id: zoneId,
      visibility: 'public',
      revision: '1',
      labels: { en: 'Books' },
      primaryLanguage: 'en',
      navigation: [],
      appearance: {},
    },
    route: null,
    document: null,
    bookContinuation: undefined,
    sources: { scopes: [], mounts: ['0193c100-0002-7000-8000-000000000002'], revision: '1:1', releaseDigest: 'unused' },
    time: {} as Awaited<ReturnType<ZoneResourceRuntime['reads']['page']>>['time'],
    component: { partition: 0, epoch: 1, position: 0n },
  });
  const priorZone = tryZoneResourceApplication();
  const priorCollection = peekZoneCollectionPort();
  bindZoneResourceApplication({
    runtime: () => ({ reads: { page } }) as ZoneResourceRuntime,
  } as unknown as ZoneResourceApplication);
  bindZoneCollectionPort(createZoneCollectionAdapter());
  try {
    const result = await readZoneSubjects(
      {
        pool,
        access: {
          authenticate() {
            throw Error('Unexpected authentication');
          },
          authorize() {
            throw Error('Unexpected authorization');
          },
        },
        clock: () => new Date(at),
        tokens: { current: 1, keys: new Map([[1, new Uint8Array(32)]]) },
        routeKey: new Uint8Array(32),
      },
      { actor: { kind: 'anonymous' }, id: zoneId, deadline: Date.now() + 5_000, clientAction: 'zone:read' },
    );
    expect(result.status).toBe(202);
    expect(result.value).toEqual({ next: expect.any(String) });
    expect(calls).toEqual(['source-current', 'summary', 'source-withdrawn', 'progress']);
  } finally {
    if (priorZone) bindZoneResourceApplication(priorZone);
    else unbindZoneResourceApplication();
    if (priorCollection) bindZoneCollectionPort(priorCollection);
    else unbindZoneCollectionPort();
    mock.module('../../src/semantic/summaries.ts', () => originalSummaries);
    mock.module('../../src/zones/membership.ts', () => originalMembership);
  }
});
