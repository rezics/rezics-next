import { afterAll, expect, test } from 'bun:test';
import pg from 'pg';
import { bundledRelease } from '@rezics/definitions/bundled';
import { accountDiscoverySource } from '../../src/access/account-discovery-source.ts';
import { runCommand, type CommandEvent } from '../../src/command/command.ts';
import { createPool, withConnection } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { createDiscoveryProjection, type DiscoveryTarget } from '../../src/search/account-discovery.ts';
import { discoveryDocumentId, parseDiscoveryDocumentId } from '../../src/search/discovery-documents.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import type { DiscoveryKey } from '../../src/search/discovery.ts';
import { createDiscoveryIndexer } from '../../src/search/indexer.ts';
import { discoveryIndexName } from '../../src/search/indices.ts';
import {
  allocateDiscovery,
  advanceDiscovery,
  discoveryConsumer,
  discoveryGenerations,
} from '../../src/search/generations.ts';
import { createOpenSearch, type OpenSearch } from '../../src/search/opensearch.ts';
import type { IndexedSubject } from '../../src/search/source.ts';
import { createDiscoveryRepairWriter, verifyDiscoveryRepairWriterReceipts } from '../../src/search/writer-guard.ts';

const databaseUrl = process.env.DATABASE_URL;
const searchUrl = process.env.OPENSEARCH_URL;
if (!databaseUrl || !searchUrl) throw new Error('DATABASE_URL and OPENSEARCH_URL must name the check services');

const pool = createPool(databaseUrl);
const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const native = createOpenSearch(searchUrl);
afterAll(async () => {
  await pool.end();
  await admin.end();
});

const noRead = async (): Promise<never> => {
  throw new Error('Projection must not hydrate summaries');
};

function bulkKeys(registry: ReturnType<typeof createDiscoveryRegistry>, body: string) {
  const actions: { op: 'index' | 'delete'; key: DiscoveryKey }[] = [];
  for (const line of body.trim().split('\n')) {
    const parsed = JSON.parse(line) as Record<string, { _id?: string }>;
    const op = 'index' in parsed ? 'index' : 'delete' in parsed ? 'delete' : null;
    if (!op) continue;
    const id = parsed[op]?._id;
    if (typeof id !== 'string') throw new Error('Discovery bulk line is missing _id');
    actions.push({ op, key: parseDiscoveryDocumentId(registry, id) });
  }
  return actions;
}

test('mixed replay replaces an old Subject kind and recovers a lost Account write for the same UUID', async () => {
  const partition = 394;
  const route = partition * 16;
  const id = newId(route);
  const prefix = `typechg-${crypto.randomUUID().slice(0, 8)}-`;
  const subject: IndexedSubject = {
    id,
    type: 'schema:Person',
    visibility: 'visible',
    redirect: null,
    securityRevision: 1,
    labels: [{ language: 'en', value: 'Released type change' }],
    aliases: [],
    descriptions: [],
    statements: [],
  };
  const accounts = accountDiscoverySource(pool);
  async function position() {
    const { rows } = await admin.query<{ position: string }>(
      'SELECT position::text FROM core.partition WHERE partition_no=$1',
      [partition],
    );
    return BigInt(rows[0]!.position);
  }
  let observeAccountRead: (() => Promise<void>) | undefined;
  const registry = createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: {
        async read(requested, ids) {
          expect(requested).toBe(partition);
          expect([...ids]).toEqual([id]);
          return { partition, position: await position(), subjects: ids.includes(id) ? [{ ...subject }] : [] };
        },
        async count(): Promise<never> {
          throw new Error('Ordinary projection must not census Source');
        },
      },
      hydrate: noRead,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: {
        async read(requested, ids) {
          expect(requested).toBe(partition);
          const observe = observeAccountRead;
          observeAccountRead = undefined;
          if (observe) await observe();
          return accounts.read(requested, ids);
        },
        async count(): Promise<never> {
          throw new Error('Ordinary projection must not census Source');
        },
        async page(): Promise<never> {
          throw new Error('Ordinary replay must not page Accounts');
        },
      },
      hydrate: noRead,
      labels: { en: 'Accounts' },
      icon: 'account',
    },
  });
  const listing = {
    async read() {
      return new Map<string, number>();
    },
  };
  const bodies: string[] = [];
  let partialLookup = false;
  let completeLookupRequested = false;
  let failWrite = false;
  let loseResponse = false;
  let rejectMappingRead = false;
  let failedMappingReads = 0;
  const search: OpenSearch = {
    ...native,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      if (partialLookup && args[0] === 'POST' && args[1].endsWith('/_search')) {
        const response = await native.request<Record<string, unknown>>(...args);
        completeLookupRequested =
          args[3]?.query?.allow_partial_search_results === false &&
          (args[2] as { track_total_hits?: boolean }).track_total_hits === false;
        return { ...response, body: { ...response.body, timed_out: true } as T };
      }
      if (rejectMappingRead && args[0] === 'GET' && args[1].endsWith('/_mapping')) {
        failedMappingReads++;
        throw new Error('transient mapping read failure');
      }
      return native.request<T>(...args);
    },
    async bulkRaw<T>(body: string, options?: Parameters<NonNullable<OpenSearch['bulkRaw']>>[1]) {
      bodies.push(body);
      if (failWrite) throw new Error('injected discovery write failure');
      const response = await native.bulkRaw!<T>(body, options);
      if (loseResponse) throw new Error('lost discovery bulk response');
      return response;
    },
  };
  const personKey: DiscoveryKey = { owner: 'semantic', kind: 'schema:Person', route, id };
  const bookKey: DiscoveryKey = { owner: 'semantic', kind: 'schema:Book', route, id };
  const accountKey: DiscoveryKey = { owner: 'accounts', kind: 'account', route, id };
  const positions: bigint[] = [];
  async function append(events: CommandEvent[]) {
    const result = await runCommand(pool, { partition }, async () => ({ value: null, events }));
    positions.push(result.position);
    return result.position;
  }
  await allocateDiscovery(pool, prefix, registry);
  await advanceDiscovery({ pool, search, prefix, registry, listing });
  const allocated = (await discoveryGenerations(pool, prefix))[0];
  if (!allocated?.uuid) throw new Error('Native generation was not allocated');
  const target: DiscoveryTarget = allocated;
  const index = discoveryIndexName(prefix, target.generation);
  const consumer = discoveryConsumer(prefix, target.generation);
  const projection = createDiscoveryProjection({ pool, search, registry, listing, target });
  const relay = createDiscoveryIndexer(pool, projection, consumer);
  async function checkpoint() {
    const { rows } = await admin.query<{ position: string }>(
      'SELECT position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2',
      [consumer, partition],
    );
    return rows[0]?.position ?? null;
  }
  async function copies() {
    const { rows } = await admin.query<{ kind: string; deleted: boolean; settled: boolean }>(
      `SELECT kind,deleted,settled FROM search.discovery_copy
       WHERE source_id=$1 AND prefix=$2 AND generation=$3 ORDER BY kind`,
      [id, prefix, target.generation],
    );
    return rows;
  }
  async function hit(documentId: string) {
    const { body } = await native.request<{
      hits: { hits: { _id: string; _version: number; _source: { kind: string; source_position: string } }[] };
    }>('POST', `/${index}/_search`, { size: 1, version: true, query: { ids: { values: [documentId] } } });
    return body.hits.hits.find((row) => row._id === documentId);
  }
  try {
    await admin.query(
      `INSERT INTO access.account(route,account_id,kind,state,transaction_id,membership_inverse_complete,display_name)
       VALUES ($1,$2,'actor','active',$2,true,'Same UUID account')`,
      [route, id],
    );
    const baseline = await append([{ type: 'com.rezics.fixture.created.v1', subject: 'walk-b-374d19', data: {} }]);
    expect(await relay.run(partition)).toMatchObject({ status: 'read', envelopes: 1, position: baseline });
    rejectMappingRead = true;
    const attempts = await Promise.allSettled([
      projection.creditDependents({ creators: [id] }),
      projection.creditDependents({ creators: [id] }),
    ]);
    expect(attempts.map((attempt) => attempt.status)).toEqual(['rejected', 'rejected']);
    expect(failedMappingReads).toBe(1);
    rejectMappingRead = false;
    await projection.project(partition, [personKey]);
    const personId = discoveryDocumentId(registry, personKey);
    const bookId = discoveryDocumentId(registry, bookKey);
    const accountId = discoveryDocumentId(registry, accountKey);
    expect(new Set([personId, bookId, accountId]).size).toBe(3);
    expect(await hit(personId)).toMatchObject({ _id: personId });
    subject.type = 'schema:Book';
    await admin.query(
      `INSERT INTO search.discovery_copy(route,source_id,prefix,generation,kind)
       VALUES ($1,$2,$3,$4,'schema:Book'),($1,$2,$3,$4,'account') ON CONFLICT DO NOTHING`,
      [route, id, prefix, target.generation],
    );
    const end = await append([
      { type: 'com.rezics.subject.created.v1', subject: id, data: { id } },
      { type: 'com.rezics.access.account-updated.v1', subject: id, data: { accountId: id } },
    ]);
    partialLookup = true;
    await expect(relay.run(partition)).rejects.toThrow('timed out');
    expect(await checkpoint()).toBe(String(baseline));
    expect(completeLookupRequested).toBe(true);
    partialLookup = false;
    failWrite = true;
    await expect(relay.run(partition)).rejects.toThrow('injected discovery write failure');
    expect(await checkpoint()).toBe(String(baseline));
    expect(await hit(personId)).toMatchObject({ _id: personId });
    failWrite = false;
    expect(await relay.run(partition)).toMatchObject({ status: 'read', envelopes: 1, position: end });
    expect(await checkpoint()).toBe(String(end));
    const changed = bulkKeys(registry, bodies.at(-2)!);
    expect(changed).toEqual(
      expect.arrayContaining([
        { op: 'delete', key: personKey },
        { op: 'index', key: bookKey },
      ]),
    );
    expect(bulkKeys(registry, bodies.at(-1)!)).toEqual([{ op: 'index', key: accountKey }]);
    expect(await hit(personId)).toBeUndefined();
    expect(await hit(bookId)).toMatchObject({ _source: { kind: 'schema:Book' } });
    expect(await hit(accountId)).toMatchObject({ _source: { kind: 'account' } });
    expect(await copies()).toEqual([
      { kind: 'account', deleted: false, settled: true },
      { kind: 'schema:Book', deleted: false, settled: true },
      { kind: 'schema:Person', deleted: true, settled: true },
    ]);
    const beforeRetry = bodies.length;
    expect(await relay.run(partition)).toMatchObject({ status: 'read', envelopes: 0, position: end });
    expect(bodies.length).toBe(beforeRetry);
    const repaired = await projection.prepareRepair(id, end);
    expect(repaired.map(({ op, id: documentId }) => ({ op, id: documentId }))).toEqual(
      expect.arrayContaining([
        { op: 'delete', id: personId },
        { op: 'index', id: bookId },
      ]),
    );
    await projection.applyRepair(repaired);
    expect(await hit(personId)).toBeUndefined();
    expect(await hit(bookId)).toMatchObject({ _id: bookId });
    const absent = newId(route);
    const absentKey = discoveryDocumentId(registry, { owner: 'accounts', kind: 'account', route, id: absent });
    const deletedAt = await position();
    const deletion = await projection.prepareRepair(absent, end, 'accounts');
    expect(deletion).toEqual([{ op: 'delete', id: absentKey, version: deletedAt }]);
    expect(await position()).toBe(deletedAt);
    expect(await projection.applyRepair(deletion)).toHaveLength(1);
    expect(await hit(absentKey)).toBeUndefined();

    const entered = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    observeAccountRead = () => {
      entered.resolve();
      return resume.promise;
    };
    const writer = createDiscoveryRepairWriter({ pool, search, projection, consumer });
    const repair = writer.repairAccount(absent, 'withheld-account', { deadline: Date.now() + 10_000 });
    try {
      await Promise.race([entered.promise, repair]);
      await expect(
        projection.project(partition, [{ owner: 'accounts', kind: 'account', route, id: absent }]),
      ).rejects.toThrow('Discovery Account repair is pending');
    } finally {
      resume.resolve();
      await repair;
    }

    // Simulate loss immediately before the first transport call. A fresh writer
    // can only dispatch the committed actions and Account observation verbatim.
    const retryAccount = () =>
      createDiscoveryRepairWriter({ pool, search, projection, consumer }).repairAccount(id, 'lost-response', {
        deadline: Date.now() + 10_000,
      });
    failWrite = true;
    await expect(retryAccount()).rejects.toThrow('injected discovery write failure');
    failWrite = false;
    const retained = await pool.query(
      `SELECT dispatch_state,repair_action IS NOT NULL AS action,repair_account IS NOT NULL AS account,
         writer_token IS NOT NULL AS owned FROM search.identity_writer
       WHERE (partition_no,physical_target,original_id,repair_locator)=($1,$2,$3,'lost-response')`,
      [partition, index, id],
    );
    expect(retained.rows).toEqual([{ dispatch_state: 'dispatched', action: true, account: true, owned: true }]);
    const firstDispatch = bodies.at(-1)!;
    const book = await hit(bookId);
    loseResponse = true;
    await expect(retryAccount()).rejects.toThrow('lost discovery bulk response');
    loseResponse = false;
    const dispatched = bodies.at(-1)!;
    expect(dispatched).toBe(firstDispatch);
    const version = BigInt(JSON.parse(dispatched.split('\n')[0]!).index.version);
    expect(await position()).toBeGreaterThan(version);
    expect(await hit(accountId)).toMatchObject({
      _version: Number(version),
      _source: { source_position: String(version) },
    });
    const recovered = await retryAccount();
    expect(bodies.at(-1)).toBe(dispatched);
    expect(recovered).toMatchObject({
      owner: 'accounts',
      sourcePosition: version,
      effects: [{ key: accountKey, evidence: { kind: 'recovered' }, action: { version } }],
    });
    expect(await hit(bookId)).toEqual(book);

    const preparing = Promise.withResolvers<void>();
    const resumeLosing = Promise.withResolvers<void>();
    observeAccountRead = async () => {
      preparing.resolve();
      await resumeLosing.promise;
    };
    const race = () => writer.repairAccount(id, 'concurrent-action', { deadline: Date.now() + 10_000 });
    const slower = race();
    try {
      await Promise.race([preparing.promise, slower]);
      const winner = await race();
      const sent = bodies.length;
      resumeLosing.resolve();
      await expect(slower).rejects.toThrow();
      expect(await race()).toEqual(winner);
      expect(bodies).toHaveLength(sent);
    } finally {
      resumeLosing.resolve();
      await slower.catch(() => undefined);
    }

    const original = await writer.repair(id, await position(), 'subject-replay', { deadline: Date.now() + 10_000 });
    const verifySubject = () =>
      withConnection(pool, async (client) => {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
        try {
          await verifyDiscoveryRepairWriterReceipts(client, search, index, [original]);
        } finally {
          await client.query('ROLLBACK');
        }
      });
    await verifySubject();
    const replay = () => projection.project(partition, [bookKey]);
    failWrite = true;
    await expect(replay()).rejects.toThrow('injected discovery write failure');
    await expect(verifySubject()).rejects.toThrow();
    failWrite = false;
    await replay();
    expect(BigInt((await hit(bookId))!._version)).toBeGreaterThan(original.sourcePosition);
    await verifySubject();

    await append([{ type: 'com.rezics.subject.created.v1', subject: id, data: { id } }]);
    subject.labels = [{ language: 'en', value: 'Changed public label' }];
    await replay();
    await expect(verifySubject()).rejects.toThrow();
  } finally {
    await native.request('DELETE', `/${index}`).catch(() => undefined);
    await admin.query('DELETE FROM search.discovery_copy WHERE prefix=$1', [prefix]);
    await admin.query('DELETE FROM search.discovery_population WHERE prefix=$1', [prefix]);
    await admin.query('DELETE FROM search.discovery_generation WHERE prefix=$1', [prefix]);
    await admin.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, id]);
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1', [consumer]);
    for (const value of positions)
      await admin.query('DELETE FROM core.outbox WHERE partition_no=$1 AND position=$2', [partition, String(value)]);
  }
}, 60_000);
