import { sourceObservationFixture, sourceRecordMetadataFixture } from './transport-driver.ts';
import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SourceRecord } from '@rezics/conversion';
import type { BatchWriteRequest, BatchWriteResult } from '@rezics/definitions/bulk';
import { Importer } from '../src/runtime/importer.ts';
import type { Run } from '../src/runtime/run-store.ts';
import type { ImportTransport } from '../src/api/import-contract.ts';
import { createSourceRegistration } from '../src/providers/source-registry.ts';
import { createImportTransport } from './transport-driver.ts';
import { formatSeedError, seedImportRunFailure, seedTransportError } from '../src/dev-fixtures/seed/seed-cli.ts';

const subjectId = '00000000-0000-4000-8000-000000000101';

function vnRecord(average: number, votes: number, revision: number): SourceRecord {
  return {
    source: 'vndb',
    key: 'v123',
    revision: String(revision),
    payload: {
      vn: { id: 'v123', olang: 'en', c_average: average, c_votecount: votes, c_rating: 900 },
      entry_meta: { id: 'v123', revision },
      vn_titles: [{ id: 'v123', lang: 'en', official: true, title: 'Test visual novel', latin: null }],
      vn_extlinks: [],
      extlinks: [],
    },
  };
}

function resultFor(request: BatchWriteRequest, sequence: { value: number }): BatchWriteResult {
  return {
    results: request.commands.map((command) => {
      sequence.value++;
      if (command.op === 'create') return { key: command.key, status: 201, value: { id: subjectId, revision: 1 } };
      if (command.op === 'propose')
        return {
          key: command.key,
          status: 201,
          value: {
            candidate: `00000000-0000-4000-8000-${sequence.value.toString().padStart(12, '0')}`,
            revision: 1,
          },
        };
      return { key: command.key, status: 200, value: { revision: 1 } };
    }),
  };
}

test('VNDB imports and refreshes its licensed source statistic through the API without writing votes', async () => {
  const requests: { method: string; path: string; body?: unknown; key?: string }[] = [];
  const stored = new Map<string, unknown>();
  const sequence = { value: 0 };
  const observations = sourceObservationFixture();
  const transport = {
    setSourceRecordMetadata: sourceRecordMetadataFixture().setSourceRecordMetadata,
    async batchWrite(request: BatchWriteRequest) {
      requests.push({ method: 'POST', path: '/v1/subjects:batchWrite', body: request });
      return resultFor(request, sequence);
    },
    async readFence() {
      return { fenced: false, securityRevision: null };
    },
    async readSourceObservationHead(input: { subjectId: string }) {
      return observations.read(input.subjectId);
    },
    async writeSourceStatistic(input: { subjectId: string; value: Record<string, unknown>; idempotencyKey: string }) {
      requests.push({
        method: 'PUT',
        path: `/v1/subjects/${input.subjectId}/source-statistics/vndb`,
        body: input.value,
        key: input.idempotencyKey,
      });
      const { expectedObservation: _cas, ...value } = input.value;
      stored.set(input.subjectId, value);
      observations.observe(input.subjectId, value as never);
    },
  } as unknown as ImportTransport;
  const importer = new Importer({ path: ':memory:', transport });
  const registration = createSourceRegistration('vndb', { sourceSnapshotAsOf: '2026-10-25' });

  try {
    const first = await importer.runRecords(
      registration,
      (async function* () {
        yield vnRecord(735, 20, 7);
      })(),
    );
    expect(first.status).toBe('committed');
    expect(stored.get(subjectId)).toEqual({
      sourceRecordId: 'v123',
      scale: { min: 1, max: 10 },
      mean: 7.35,
      count: 20,
      asOf: '2026-10-25',
      licence: 'ODbL-1.0',
      attribution: 'VNDB',
    });

    const second = await importer.runRecords(
      registration,
      (async function* () {
        yield vnRecord(812, 25, 8);
      })(),
    );
    expect(second.status).toBe('observation-conflict');
    expect(stored.get(subjectId)).toEqual({
      sourceRecordId: 'v123',
      scale: { min: 1, max: 10 },
      mean: 7.35,
      count: 20,
      asOf: '2026-10-25',
      licence: 'ODbL-1.0',
      attribution: 'VNDB',
    });
    const pending = await importer.pageObservationConflicts('vndb');
    expect(pending.operations).toHaveLength(1);
    const resolved = await importer.resolveObservation(
      'vndb',
      pending.operations[0]!.operationId,
      pending.operations[0]!.reviewedHead!.digest,
    );
    expect(resolved.status).toBe('delivered');
    expect(stored.get(subjectId)).toEqual({
      sourceRecordId: 'v123',
      scale: { min: 1, max: 10 },
      mean: 8.12,
      count: 25,
      asOf: '2026-10-25',
      licence: 'ODbL-1.0',
      attribution: 'VNDB',
    });
    const third = await importer.runRecords(
      registration,
      (async function* () {
        yield vnRecord(812, 25, 8);
      })(),
    );
    expect(third.status).toBe('committed');
    const statisticRequests = requests.filter((request) => request.path.endsWith('/source-statistics/vndb'));
    expect(statisticRequests).toHaveLength(2);
    expect(new Set(statisticRequests.map((request) => request.key)).size).toBe(2);
    expect(requests.some((request) => request.path.includes('/ratings/'))).toBe(false);
    for (const request of requests.filter((item) => item.path === '/v1/subjects:batchWrite')) {
      expect(JSON.stringify(request.body)).not.toContain('c_rating');
      expect(JSON.stringify(request.body)).not.toContain('ratings/vote');
    }
  } finally {
    await importer.close();
  }
});

test('the production transport reads explicit empty, published and cleared canonical heads', async () => {
  const observations = sourceObservationFixture();
  const transport = createImportTransport({
    origin: 'https://observation.import.test',
    tokenProvider: async () => 'local-protocol-token',
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      expect(request.method).toBe('GET');
      expect(new URL(request.url).pathname).toBe(`/v1/subjects/${subjectId}/source-statistics/vndb/observations`);
      return Response.json(observations.inspect(subjectId));
    }) as typeof fetch,
  });
  expect((await transport.readSourceObservationHead({ subjectId })).state).toBe('empty');
  const value = {
    sourceRecordId: 'v123',
    count: 2,
    asOf: '2026-10-25',
    scale: { min: 1, max: 10 },
    mean: 7,
    licence: 'ODbL-1.0',
    attribution: 'VNDB',
  };
  observations.observe(subjectId, value);
  expect((await transport.readSourceObservationHead({ subjectId })).state).toBe('published');
  observations.observe(subjectId, { sourceRecordId: value.sourceRecordId, count: 0, asOf: value.asOf });
  expect((await transport.readSourceObservationHead({ subjectId })).state).toBe('cleared');
});

test('the production import transport PUTs the VNDB statistic route with its idempotency key', async () => {
  const requests: { method: string; path: string; key: string | null; body: unknown }[] = [];
  const value = {
    sourceRecordId: 'v123',
    scale: { min: 1, max: 10 },
    mean: 7.35,
    count: 20,
    asOf: '2026-10-25',
    licence: 'ODbL-1.0',
    attribution: 'VNDB',
  };
  const transport = createImportTransport({
    origin: 'https://api.importer.test',
    tokenProvider: async () => 'test-token',
    fetch: (async (request: Request) => {
      requests.push({
        method: request.method,
        path: new URL(request.url).pathname,
        key: request.headers.get('idempotency-key'),
        body: JSON.parse(await request.text()),
      });
      return Response.json({
        source: 'vndb',
        ...value,
        observation: { kind: 'unversioned', digest: 'a'.repeat(64) },
      });
    }) as typeof fetch,
    maxAttempts: 1,
  });

  await transport.writeSourceStatistic({
    subjectId,
    source: 'vndb',
    value,
    idempotencyKey: 'source-statistic:refresh-1',
  });

  expect(requests).toEqual([
    {
      method: 'PUT',
      path: `/v1/subjects/${subjectId}/source-statistics/vndb`,
      key: '"source-statistic:refresh-1"',
      body: value,
    },
  ]);
});

test('Bangumi score fields remain omitted because its licence does not cover ratings', async () => {
  const source = Bun.YAML.parse(
    await Bun.file(new URL('../../../packages/definitions/sources/bangumi.yaml', import.meta.url)).text(),
  ) as {
    files: { id: string; fields: { id: string; mapping: { status: string; reason?: string } }[] }[];
  };
  const subject = source.files.find((file) => file.id === 'subject');
  expect(subject).toBeDefined();
  for (const fieldName of [
    'rank',
    'score',
    'score_details',
    ...Array.from({ length: 10 }, (_, index) => `score_details.${index + 1}`),
  ]) {
    expect(subject!.fields.find((field) => field.id === fieldName)?.mapping).toEqual({
      status: 'omitted',
      reason: "Bangumi's licence covers entry information and not ratings.",
    });
  }
});

// Local HTTP protocol doubles exercise the real transport, coordinator and durable
// stores. Native Auth, receipts and events are proved by the separate frozen suite.
async function statisticRefreshFixture() {
  const directory = await mkdtemp(join(tmpdir(), 'statistic-refresh-'));
  const path = join(directory, 'journal.sqlite');
  const sequence = { value: 0 };
  const batches: BatchWriteRequest[] = [];
  const statisticRuns: Run[] = [];
  const writes: { body: string; key: string | null }[] = [];
  let sourceSnapshotAsOf = '2026-11-04';
  let failure: 'denied' | 'lost' | null = null;
  const metadata = sourceRecordMetadataFixture();
  const observations = sourceObservationFixture();
  const transport = createImportTransport({
    origin: 'https://api.importer.test',
    tokenProvider: async () => 'local-protocol-token',
    sleep: async () => {},
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.pathname === '/v1/source-records:setMetadata') return metadata.fetch(request);
      if (request.method === 'GET' && url.pathname === `/v1/subjects/${subjectId}/source-statistics/vndb/observations`)
        return Response.json(observations.inspect(subjectId));
      if (request.method === 'GET' && url.pathname === '/v1/sourceFences:check')
        return Response.json({ fenced: false, securityRevision: null });
      if (request.method === 'POST' && url.pathname === '/v1/subjects:batchWrite') {
        const body = (await request.json()) as BatchWriteRequest;
        batches.push(body);
        return Response.json(resultFor(body, sequence));
      }
      if (request.method !== 'PUT' || url.pathname !== `/v1/subjects/${subjectId}/source-statistics/vndb`)
        throw new Error('Unexpected local protocol request');
      const body = await request.text();
      statisticRuns.push(importer.session.store.activeRun('vndb')!);
      writes.push({ body, key: request.headers.get('idempotency-key') });
      if (failure === 'denied') return Response.json({ code: 'forbidden' }, { status: 403 });
      observations.observe(subjectId, JSON.parse(body));
      if (failure === 'lost') throw new TypeError('Local statistic acknowledgement unavailable');
      return Response.json({ source: 'vndb', ...JSON.parse(body) });
    }) as typeof fetch,
  });
  const open = () =>
    new Importer({
      path,
      transport: {
        setSourceRecordMetadata: transport.setSourceRecordMetadata,
        batchWrite: (request) => transport.batch(request),
        readFence: (tuple) =>
          transport.fence({ source: tuple.source, externalId: tuple.external_id, fieldGroup: tuple.field_group }),
        writeSourceStatistic: (input, signal) => transport.writeSourceStatistic(input, signal),
        readSourceObservationHead: transport.readSourceObservationHead,
      },
    });
  let importer = open();
  const owner = { source: 'vndb', external_id: 'v123' };
  return {
    batches,
    writes,
    statisticRuns,
    get importer() {
      return importer;
    },
    fail(value: typeof failure) {
      failure = value;
    },
    run(average: number) {
      return importer.runRecords(
        createSourceRegistration('vndb', { sourceSnapshotAsOf }),
        (async function* () {
          yield vnRecord(average, 20, 7);
        })(),
      );
    },
    setSourceSnapshotAsOf(value: string) {
      sourceSnapshotAsOf = value;
    },
    semanticState() {
      return {
        claim: importer.session.bindings.claim(owner),
        candidates: importer.session.bindings.candidates(owner, 'facts', { limit: 100 }),
        journals: batches.flatMap((batch) =>
          batch.commands.map((command) => importer.session.bindings.journal(owner, command.key)),
        ),
      };
    },
    async reopen() {
      await importer.close();
      importer = open();
    },
    async close() {
      try {
        await importer.close();
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  };
}

test('same-revision statistic refresh waits for explicit resolution and retains semantic journals', async () => {
  const f = await statisticRefreshFixture();
  try {
    expect((await f.run(735)).status).toBe('committed');
    const semantic = f.semanticState();
    expect(semantic.candidates.length).toBeGreaterThan(0);
    const baseline = f.importer.session.store.source('vndb');
    const originalRow = f.importer.session.store.key('vndb', 'v123').baseline;
    const batchCount = f.batches.length;
    await f.reopen();
    const changed = await f.run(810);
    expect(changed.status).toBe('observation-conflict');
    expect(f.semanticState()).toEqual(semantic);
    expect(f.batches).toHaveLength(batchCount);
    expect(f.writes).toHaveLength(1);
    const pending = await f.importer.pageObservationConflicts('vndb');
    expect(pending.operations).toHaveLength(1);
    expect(() =>
      f.importer.session.store.acknowledgeStatisticRefresh(
        pending.operations[0] ? f.importer.session.store.activeRun('vndb')! : f.statisticRuns[0]!,
        'v123',
      ),
    ).toThrow();
    const resolved = await f.importer.resolveObservation(
      'vndb',
      pending.operations[0]!.operationId,
      pending.operations[0]!.reviewedHead!.digest,
    );
    expect(resolved.status).toBe('delivered');
    expect(JSON.parse(f.writes[1]!.body).mean).toBe(8.1);
    expect(JSON.parse(f.writes[1]!.body).expectedObservation).toBe(pending.operations[0]!.reviewedHead!.digest);
    expect(f.writes[1]!.key).not.toBe(f.writes[0]!.key);
    const committed = await f.run(810);
    expect(committed.status).toBe('committed');
    expect(committed.counts.changed).toBe(1);
    expect(f.semanticState()).toEqual(semantic);
    expect(f.batches).toHaveLength(batchCount);
    const refreshed = f.importer.session.store.source('vndb');
    expect(refreshed.count).toBe(1);
    expect(refreshed.generation).not.toBe(baseline.generation);
    expect(f.importer.session.store.key('vndb', 'v123').baseline?.recordRevision).toBe(originalRow?.recordRevision);
    const complete = f.importer.session.store.database
      .query('SELECT projection_json FROM run_entries WHERE source=? AND run_id=? AND record_key=?')
      .get('vndb', refreshed.generation!, 'v123') as { projection_json: string };
    expect(JSON.parse(complete.projection_json).normalizedRecord).toMatchObject({ vn: { c_average: 810 } });
    await f.reopen();
    expect((await f.run(810)).status).toBe('committed');
    expect(f.importer.session.store.source('vndb')).toEqual(refreshed);
    expect(f.semanticState()).toEqual(semantic);
    expect(f.batches).toHaveLength(batchCount);
    expect(f.writes).toHaveLength(2);
  } finally {
    await f.close();
  }
});

for (const failure of ['denied', 'lost'] as const) {
  test(`unacknowledged statistic refresh (${failure}) preserves the completed baseline and resumes under its original key`, async () => {
    const f = await statisticRefreshFixture();
    try {
      const baseline = f.importer.session.store.source('vndb');
      const priorHead = f.importer.session.store.retainedAggregateHead('vndb', subjectId);
      f.fail(failure);
      const run = await f.run(735);
      expect(run.status).toBe('bulk-failed');
      if (failure === 'denied') {
        const error = seedImportRunFailure('vndb', run);
        expect(seedTransportError(error)).toMatchObject({
          method: 'PUT',
          path: `/v1/subjects/${subjectId}/source-statistics/vndb`,
          status: 403,
          code: 'forbidden',
        });
        expect(formatSeedError(error)).toContain('status=403');
        expect(formatSeedError(error)).not.toContain('local-protocol-token');
      }
      expect(f.importer.session.store.source('vndb')).toEqual(baseline);
      expect(f.importer.session.store.retainedAggregateHead('vndb', subjectId)).toEqual(priorHead);
      const uncertainRun = f.importer.session.store.activeRun('vndb')!;
      expect(uncertainRun).not.toBeNull();
      expect(() => f.importer.session.store.acknowledgeStatisticRefresh(uncertainRun, 'v123')).toThrow();
      const uncertain = f.writes.slice();
      expect(uncertain).toHaveLength(failure === 'denied' ? 1 : 3);
      for (const write of uncertain) expect(write).toEqual(uncertain[0]!);
      expect(JSON.parse(uncertain[0]!.body).asOf).toBe('2026-11-04');
      await f.reopen();
      expect(f.importer.session.store.source('vndb')).toEqual(baseline);
      expect(f.importer.session.store.retainedAggregateHead('vndb', subjectId)).toEqual(priorHead);
      if (failure === 'lost') f.setSourceSnapshotAsOf('2026-11-05');
      f.fail(null);
      expect((await f.run(735)).status).toBe('committed');
      expect(f.writes).toHaveLength(uncertain.length + 1);
      expect(f.writes.at(-1)).toEqual(uncertain[0]!);
      expect(() => f.importer.session.store.acknowledgeStatisticRefresh(uncertainRun, 'v123')).toThrow();
      const refreshed = f.importer.session.store.source('vndb');
      expect(refreshed.generation).not.toBeNull();
      const refreshedHead = f.importer.session.store.retainedAggregateHead('vndb', subjectId);
      expect(refreshedHead).toMatchObject({ sourceRecordId: 'v123', mean: 7.35, asOf: '2026-11-04' });
      const count = f.writes.length;
      // Use the sealed snapshot date to exercise a genuinely unchanged rerun.
      f.setSourceSnapshotAsOf('2026-11-04');
      expect((await f.run(735)).status).toBe('committed');
      expect(f.writes).toHaveLength(count);
      expect(f.importer.session.store.source('vndb')).toEqual(refreshed);
      expect(f.importer.session.store.retainedAggregateHead('vndb', subjectId)).toEqual(refreshedHead);
    } finally {
      await f.close();
    }
  });
}
