import { afterAll, expect, test } from 'bun:test';
import pg from 'pg';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { accountDiscoverySource } from '../../src/access/account-discovery-source.ts';
import { runCommand, type CommandEvent } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { createDiscoveryProjection, type DiscoveryTarget } from '../../src/search/account-discovery.ts';
import type { CreditSearchIndexProjection } from '../../src/search/credit-search.ts';
import { discoveryDocumentId, parseDiscoveryDocumentId } from '../../src/search/discovery-documents.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import type { DiscoveryKey } from '../../src/search/discovery.ts';
import { createDiscoveryIndexer } from '../../src/search/indexer.ts';
import { discoveryAlias, discoveryIndexName } from '../../src/search/indices.ts';
import {
  allocateDiscovery,
  advanceDiscovery,
  discoveryConsumer,
  discoveryGenerations,
} from '../../src/search/generations.ts';
import { createOpenSearch, type OpenSearch } from '../../src/search/opensearch.ts';
import { CREDIT_HOLDER_REFRESH } from '../../src/semantic/events.ts';
import { DISCOVERY_CREDIT_POSITION_ADVANCED } from '../../src/search/query-events.ts';
import type { IndexedSubject, SubjectSnapshot } from '../../src/search/source.ts';
import { DiscoveryVersionCollision } from '../../src/search/write-actions.ts';
import { createDiscoveryRepairWriter } from '../../src/search/writer-guard.ts';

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
    const result = await runCommand(pool, { maintenance: true, partition }, async () => ({ value: null, events }));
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
    const { rows } = await admin.query<{ kind: string; deleted: boolean; settled: boolean; rank: string | null }>(
      `SELECT kind,deleted,settled,book_rank_revision::text AS rank FROM search.discovery_copy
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
    const published = await copies();
    expect(published).toEqual([
      { kind: 'account', deleted: false, settled: true, rank: null },
      { kind: 'schema:Book', deleted: false, settled: true, rank: expect.stringMatching(/^[1-9][0-9]*$/) },
      { kind: 'schema:Person', deleted: true, settled: true, rank: null },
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
    const repairedBook = (await copies()).find(({ kind }) => kind === 'schema:Book');
    expect(BigInt(repairedBook!.rank!)).toBeGreaterThan(BigInt(published[1]!.rank!));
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

    const retryAccount = () => writer.repairAccount(id, 'lost-response', { deadline: Date.now() + 10_000 });
    const book = await hit(bookId);
    loseResponse = true;
    await expect(retryAccount()).rejects.toThrow('lost discovery bulk response');
    loseResponse = false;
    const dispatched = bodies.at(-1)!;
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

test('active creator replay advances an idle Book home once and reopens the entire group before checkpoint', async () => {
  const origin = 3782;
  const home = origin + 1;
  const route = home * 16;
  const creator = newId(origin * 16);
  const prefix = `creditpos-${crypto.randomUUID().slice(0, 8)}-`;
  const ids = [newId(route), newId(route), newId(route)].sort();
  const statements = new Map(ids.map((id) => [id, newId(route)]));
  const keys = ids.map((id): DiscoveryKey => ({ owner: 'semantic', kind: 'schema:Book', route, id }));
  const reads: { position: bigint; group: string[] }[] = [];
  const bulks: string[] = [];
  let walks = 0;
  let label: string | null = 'Initial';
  let renamePosition = 0n;
  let wrongEpoch = false;
  let competingCommand = false;
  let incomplete = false;
  let lost = false;
  let delivery: 'hold' | 'release' | undefined;
  let delayed = '';
  let beforeAdvance: (() => Promise<void>) | undefined;
  let observeSource: ((position: bigint) => Promise<void>) | undefined;
  let adverse: 'title' | 'missing' | 'credit' | 'timeout' | 'version' | undefined;
  async function point() {
    const { rows } = await admin.query<{ epoch: number; position: string }>(
      'SELECT epoch,position::text FROM core.partition WHERE partition_no=$1',
      [home],
    );
    return { epoch: rows[0]!.epoch, position: BigInt(rows[0]!.position) };
  }
  function credits(workId: string, value: string | null): CreditSearchIndexProjection {
    if (incomplete) return { state: 'unsupported' };
    if (value === null) return { state: 'complete', names: [] };
    return {
      state: 'complete',
      names: [
        {
          workId,
          statementId: statements.get(workId)!,
          revision: 1,
          release: bundledDigest,
          property: 'schema:author',
          targetId: creator,
          direction: 'outgoing',
          qualifiers: [],
          nameRevision: value,
          name: { language: 'en', value },
        },
      ],
    };
  }
  const registry = createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: {
        read: noRead,
        count: noRead,
        async readForIndex(partition, group): Promise<SubjectSnapshot> {
          expect(partition).toBe(home);
          const snapshot = await point();
          await observeSource?.(snapshot.position);
          if (wrongEpoch) snapshot.epoch++;
          if (competingCommand) await tick();
          reads.push({ position: snapshot.position, group: [...group] });
          // Make reusing the prepared body at the new position observable.
          const value = label === 'Renamed' && snapshot.position > renamePosition ? 'Latest' : label;
          return {
            partition,
            ...snapshot,
            subjects: group.map((id) => ({
              id,
              type: 'schema:Book',
              visibility: 'visible',
              redirect: null,
              securityRevision: 1,
              labels: [{ language: 'en', value: 'Published Book' }],
              aliases: [],
              descriptions: [],
              statements: [],
            })),
            creditSearch: new Map(group.map((id) => [id, credits(id, value)])),
          };
        },
      },
      hydrate: noRead,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: accountDiscoverySource(pool),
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
  const search: OpenSearch = {
    ...native,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      const request = args[2] as { size?: number; version?: boolean } | undefined;
      if (args[1].endsWith('/_search') && request?.size === 500) walks++;
      if (beforeAdvance && args[1] === `/${discoveryAlias(prefix)}`) {
        await beforeAdvance();
        beforeAdvance = undefined;
      }
      if (!adverse || !request?.version) return native.request<T>(...args);
      const reply = await native.request<{
        timed_out: boolean;
        hits: { hits: { _version: number; _source: { names: string[]; credited_names: { workId: string }[] } }[] };
      }>(...args);
      const hits = reply.body.hits.hits;
      if (adverse === 'title') hits[0]!._source.names = ['Unrelated change'];
      if (adverse === 'credit') hits[0]!._source.credited_names[0]!.workId = creator;
      if (adverse === 'missing') hits.length = 0;
      if (adverse === 'timeout') reply.body.timed_out = true;
      if (adverse === 'version') hits[0]!._version++;
      return { ...reply, body: reply.body as T };
    },
    async bulkRaw<T>(body: string, options?: Parameters<NonNullable<OpenSearch['bulkRaw']>>[1]) {
      bulks.push(body);
      if (delivery === 'hold') {
        delayed = body;
        throw new Error('Book request delayed');
      }
      if (delivery === 'release') {
        delivery = undefined;
        await native.bulkRaw!(delayed, options);
      }
      const result = await native.bulkRaw!<T>(body, options);
      if (lost) throw new Error('lost advanced Book response');
      return result;
    },
  };
  await allocateDiscovery(pool, prefix, registry);
  await advanceDiscovery({ pool, search, prefix, registry, listing });
  const allocated = (await discoveryGenerations(pool, prefix))[0];
  if (!allocated?.uuid) throw new Error('Native generation was not allocated');
  const target: DiscoveryTarget = allocated;
  const index = discoveryIndexName(prefix, target.generation);
  const consumer = discoveryConsumer(prefix, target.generation);
  const projection = createDiscoveryProjection({ pool, search, registry, listing, target });
  const relay = createDiscoveryIndexer(pool, projection, consumer);
  const start = await point();
  const revisions: string[] = [];
  async function changeCreator(next: string | null) {
    label = next;
    const change: CommandEvent =
      next === null
        ? {
            type: 'com.rezics.subject.visibility_changed.v1',
            subject: creator,
            data: { id: creator, visibility: 'hidden', security_revision: 2 },
          }
        : {
            type: 'com.rezics.subject.revised.v1',
            subject: creator,
            data: { id: creator, revision: revisions.length + 2, kind: 'terms' },
          };
    const event = await runCommand(pool, { maintenance: true, partition: origin }, async () => ({
      value: null,
      events: [change],
    }));
    revisions.push(String(event.position));
    return event.position;
  }
  async function checkpoint() {
    const { rows } = await admin.query<{ position: string }>(
      'SELECT position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2',
      [consumer, origin],
    );
    return rows[0]?.position;
  }
  async function attempts() {
    const { rows } = await admin.query<{ position: string; settled: boolean; attempt: string }>(
      `SELECT position::text,settled,book_write_attempt::text AS attempt FROM search.discovery_copy
       WHERE prefix=$1 AND kind='schema:Book' ORDER BY source_id`,
      [prefix],
    );
    return rows;
  }
  const tick = () =>
    runCommand(pool, { maintenance: true, partition: home }, async () => ({
      value: null,
      events: [{ type: 'com.rezics.fixture.created.v1', subject: 'credit-position', data: {} }],
    }));
  try {
    await tick();
    await projection.project(home, keys.slice(0, 1));
    const { position: p } = await tick();
    renamePosition = p;
    await projection.project(home, keys.slice(1));
    const first = await changeCreator('Renamed');
    // The first key can already have a pending write when the second hits a settled winner.
    await expect(relay.run(origin)).rejects.toThrow('winner changed');
    await admin.query("UPDATE search.discovery_generation SET state='active' WHERE prefix=$1", [prefix]);
    await expect(relay.run(origin)).rejects.toThrow();
    await native.request('POST', '/_aliases', { actions: [{ add: { index, alias: discoveryAlias(prefix) } }] });
    for (adverse of ['title', 'missing', 'credit', 'version', 'timeout'] as const)
      await expect(relay.run(origin)).rejects.toThrow();
    adverse = undefined;
    incomplete = true;
    await expect(relay.run(origin)).rejects.toThrow('credit observation is incomplete');
    incomplete = false;
    expect((await point()).position).toBe(p);
    expect(await checkpoint()).not.toBe(String(first));
    reads.length = 0;
    bulks.length = 0;
    walks = 0;
    expect(await relay.run(origin)).toMatchObject({ position: first });
    const q = p + 1n;
    expect(walks).toBe(1);
    expect(reads).toEqual([
      { position: p, group: ids },
      { position: q, group: ids },
    ]);
    expect(bulks.map((body) => bulkKeys(registry, body).map(({ key }) => key.id))).toEqual([[ids[0]], ids]);
    expect(await checkpoint()).toBe(String(first));
    const visible = await native.request<{ hits: { hits: unknown[] } }>('POST', `/${discoveryAlias(prefix)}/_search`, {
      version: true,
      size: ids.length,
      sort: [{ identity: 'asc' }],
    });
    expect(visible.body.hits.hits).toMatchObject(
      ids.map((id) => ({
        _version: Number(q),
        _source: { id, source_position: String(q), credited_names: [{ nameRevision: 'Latest' }] },
      })),
    );
    const second = await changeCreator('Second');
    lost = true;
    await expect(relay.run(origin)).rejects.toThrow('lost advanced Book response');
    expect(await checkpoint()).toBe(String(first));
    expect((await point()).position).toBe(q + 1n);
    lost = false;
    expect(await relay.run(origin)).toMatchObject({ position: second });
    expect((await point()).position).toBe(q + 1n);
    const copies = await admin.query(
      `SELECT settled,position::text,book_rank_filter IS NOT NULL AS rank FROM search.discovery_copy WHERE prefix=$1`,
      [prefix],
    );
    expect(copies.rows).toEqual(ids.map(() => ({ settled: true, position: String(q + 1n), rank: true })));
    const maintenance = await admin.query(
      'SELECT type,subject,data FROM core.outbox WHERE partition_no=$1 AND position>$2 ORDER BY position',
      [home, String(p)],
    );
    const advanced = { type: DISCOVERY_CREDIT_POSITION_ADVANCED, subject: null, data: {} };
    expect(maintenance.rows).toEqual([advanced, advanced]);
    const previousWalks = walks;
    expect(await relay.run(home)).toMatchObject({ position: q + 1n });
    expect(walks).toBe(previousWalks);

    // A competing home command after the observation consumes p without a second advance.
    const third = await changeCreator('Third');
    wrongEpoch = true;
    await expect(relay.run(origin)).rejects.toThrow('credit position changed');
    wrongEpoch = false;
    expect((await point()).position).toBe(q + 1n);
    competingCommand = true;
    await expect(relay.run(origin)).rejects.toThrow('credit position changed');
    competingCommand = false;
    expect(await checkpoint()).toBe(String(second));
    expect(await relay.run(origin)).toMatchObject({ position: third });
    expect((await point()).position).toBe(q + 2n);

    // The engine committed the old alias. A second edit arrives while every Book is still pending.
    await changeCreator('Ambiguous');
    lost = true;
    await expect(relay.run(origin)).rejects.toThrow('lost advanced Book response');
    lost = false;
    const oldBody = bulks.at(-1)!;
    const ambiguous = q + 3n;
    const prior = await attempts();
    expect(prior).toEqual(
      ids.map(() => ({ position: String(ambiguous), settled: false, attempt: expect.any(String) })),
    );
    const next = await changeCreator('After loss');
    bulks.length = 0;
    for (adverse of ['title', 'credit', 'timeout', 'version'] as const)
      await expect(relay.run(origin)).rejects.toThrow();
    adverse = undefined;
    expect(await attempts()).toEqual(prior);
    expect((await point()).position).toBe(ambiguous);

    // Simulate replacement of the last observed attempt before the conditional command.
    beforeAdvance = async () => {
      await admin.query(
        'UPDATE search.discovery_copy SET book_write_attempt=gen_random_uuid() WHERE prefix=$1 AND source_id=$2',
        [prefix, ids.at(-1)],
      );
    };
    await expect(relay.run(origin)).rejects.toThrow('credit position changed');
    const current = await attempts();
    expect(current.slice(0, 2)).toEqual(prior.slice(0, 2));
    expect(current[2]!.attempt).not.toBe(prior[2]!.attempt);
    expect((await point()).position).toBe(ambiguous);
    expect(await checkpoint()).toBe(String(third));
    expect(bulks).toHaveLength(0);

    reads.length = 0;
    walks = 0;
    const higher = ambiguous + 1n;
    observeSource = async (position) => {
      if (position === higher) expect(await attempts()).toEqual(current);
    };
    expect(await relay.run(origin)).toMatchObject({ position: next });
    observeSource = undefined;
    expect(walks).toBe(1);
    expect(reads).toEqual([
      { position: ambiguous, group: ids },
      { position: higher, group: ids },
    ]);
    expect(bulks).toHaveLength(1);
    expect(await attempts()).toEqual(
      ids.map(() => ({ position: String(higher), settled: true, attempt: expect.any(String) })),
    );
    const late = await native.bulkRaw!<{ items: { index: { status: number } }[] }>(oldBody, {
      query: { refresh: 'wait_for', require_alias: true },
    });
    expect(late.items.map(({ index }) => index.status)).toEqual(ids.map(() => 409));
    const winners = await native.request<{ hits: { hits: unknown[] } }>('POST', `/${index}/_search`, {
      version: true,
      sort: [{ identity: 'asc' }],
    });
    expect(winners.body.hits.hits).toMatchObject(
      ids.map((id) => ({
        _version: Number(higher),
        _source: { id, source_position: String(higher), credited_names: [{ nameRevision: 'After loss' }] },
      })),
    );

    // No effect yet. The older visible copy permits strict re-dispatch. The delayed request
    // wins the race, so this turn must stop at the collision without advancing or settling.
    await changeCreator('In flight');
    delivery = 'hold';
    await expect(relay.run(origin)).rejects.toThrow('Book request delayed');
    const latest = await changeCreator('After delay');
    delivery = 'release';
    await expect(relay.run(origin)).rejects.toThrow(DiscoveryVersionCollision);
    expect((await point()).position).toBe(higher + 1n);
    expect(await checkpoint()).toBe(String(next));
    expect((await attempts()).every((row) => !row.settled)).toBe(true);
    expect(await relay.run(origin)).toMatchObject({ position: latest });
    expect((await point()).position).toBe(higher + 2n);

    // Complete absence during keyed inspection cannot by itself settle or spend another position.
    const unsent = await changeCreator('Unsent');
    delivery = 'hold';
    await expect(relay.run(origin)).rejects.toThrow('Book request delayed');
    delivery = undefined;
    adverse = 'missing';
    bulks.length = 0;
    expect(await relay.run(origin)).toMatchObject({ position: unsent });
    adverse = undefined;
    expect(bulks).toEqual([delayed]);
    expect((await point()).position).toBe(higher + 3n);
    expect((await attempts()).every((row) => row.settled)).toBe(true);

    // This Source has no statements. A real author facet can also change facts on withdrawal.
    const hide = await changeCreator(null);
    expect(await relay.run(origin)).toMatchObject({ position: hide });
    expect((await point()).position).toBe(higher + 4n);
    expect((await projection.creditDependents({ creators: [creator] })).length).toBe(0);

    // An empty reverse lookup can no longer recover these Books. Replaying a holder
    // in the same home envelope must still produce exactly one document per identity.
    const restore = await changeCreator('Returned');
    expect(await relay.run(origin)).toMatchObject({ position: restore });
    expect((await projection.creditDependents({ creators: [creator] })).length).toBe(0);
    const beforeRefresh = walks;
    const refreshed = await runCommand(pool, { maintenance: true, partition: home }, async () => ({
      value: null,
      events: [{ type: CREDIT_HOLDER_REFRESH, data: { subjects: [...ids, ids[0]!] } }],
    }));
    expect(await relay.run(home)).toMatchObject({ position: refreshed.position });
    expect(walks).toBe(beforeRefresh);
    expect((await projection.creditDependents({ creators: [creator] })).length).toBe(ids.length);
    const restored = await native.request<{ hits: { hits: unknown[] } }>('POST', `/${index}/_search`, {
      sort: [{ identity: 'asc' }],
    });
    expect(restored.body.hits.hits).toMatchObject(
      ids.map((id) => ({
        _source: { id, source_position: String(refreshed.position), credited_names: [{ nameRevision: 'Returned' }] },
      })),
    );
  } finally {
    await native.request('DELETE', `/${index}`).catch(() => undefined);
    await admin.query('DELETE FROM search.discovery_copy WHERE prefix=$1', [prefix]);
    await admin.query('DELETE FROM search.discovery_population WHERE prefix=$1', [prefix]);
    await admin.query('DELETE FROM search.discovery_generation WHERE prefix=$1', [prefix]);
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1', [consumer]);
    await admin.query('DELETE FROM core.outbox WHERE partition_no=$1 AND position=ANY($2::bigint[])', [
      origin,
      revisions,
    ]);
    await admin.query(
      'DELETE FROM core.outbox WHERE partition_no=$1 AND position>$2 AND type=ANY($3::text[])',
      [home, String(start.position), ['com.rezics.fixture.created.v1', DISCOVERY_CREDIT_POSITION_ADVANCED, CREDIT_HOLDER_REFRESH]],
    );
  }
}, 60_000);
