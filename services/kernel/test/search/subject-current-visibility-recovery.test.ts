import { expect, test } from 'bun:test';
import { bundledDigest } from '@rezics/definitions/bundled';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { SearchDriver } from '../../../../specs/search-driver.ts';
import type { RelayScheduleObservation } from '../../src/events/relays.ts';
import { assertCompleteSearch } from '../../src/search/complete-search.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import type { SubjectDocument } from '../../src/search/document.ts';
import { readSearchWriterPhysicalTarget } from '../../src/search/identity-epoch-participant-physical.ts';
import { readSubjectIndexUuid, subjectGenerations, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { subjectPartition } from '../../src/search/source.ts';
import { subjectRelayIntent } from '../../src/search/subject-relay-recovery.ts';
import { createDriverClient, type DriverClient } from './support/driver-client.ts';
import { searchProxy } from './support/outcome-proxy.ts';
import type { ReleasedTransportBarrier } from './support/released-discovery-runtime.ts';

type Point = { epoch: number | null; position: string };
type Claim = Extract<RelayScheduleObservation, { kind: 'claim' }>;
type Writer = {
  incarnation: string;
  owner_epoch: number;
  writer_token: string | null;
  writer_transaction_id: string | null;
  writer_position: string | null;
  dispatch_state: string;
  relay_intent: string | null;
  relay_receipt: string | null;
  source_position: string | null;
  visible_transaction_id: string | null;
  visible_position: string | null;
  settled_transaction_id: string | null;
  settled_position: string | null;
};

async function eventually<T>(deadline: number, detail: string, read: () => Promise<T>, ready: (value: T) => boolean) {
  for (;;) {
    const value = await read();
    if (ready(value) && Date.now() <= deadline) return value;
    if (Date.now() >= deadline) throw new Error(detail);
    await Bun.sleep(50);
  }
}

async function reached(barrier: ReleasedTransportBarrier, detail: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      barrier.reached,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(detail)), 60_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function capturedSchedule(client: DriverClient) {
  const capture = (await client.inspect()).workerStats?.subjectSchedule;
  if (!capture) throw new Error('Missing ordinary Subject observations from the owned worker');
  expect(capture.events.every((event) => event.atMs <= capture.sampledAtMs)).toBe(true);
  return capture;
}

function lastClaim(events: RelayScheduleObservation[], consumer: string, home: number) {
  const claim = events.findLast(
    (event) => event.kind === 'claim' && event.consumer === consumer && event.partition === home,
  );
  return claim?.kind === 'claim' ? claim : undefined;
}

function releasedClaim(events: RelayScheduleObservation[], claim: Claim) {
  const released = events.find(
    (event) =>
      event.kind === 'release' &&
      event.session === claim.session &&
      event.sequence > claim.sequence &&
      event.consumer === claim.consumer &&
      event.partition === claim.partition,
  );
  return released?.kind === 'release' ? released : undefined;
}

function observedReadGrant(events: RelayScheduleObservation[], consumer: string, home: number, sinceMs: number) {
  return events.some((event) => {
    if (event.kind !== 'claim' || event.consumer !== consumer || event.partition !== home) return false;
    const release = releasedClaim(events, event);
    return release?.outcome === 'read' && release.atMs >= sinceMs;
  });
}

async function publishBook(driver: SearchDriver) {
  const title = `book${randomUUID()
    .replaceAll('-', '')
    .replace(/[0-9]/g, (digit) => 'abcdefghij'[Number(digit)]!)}`;
  const started = Date.now();
  const response = await driver.request(
    'editor',
    'POST',
    '/v1/subjects',
    { type: 'schema:Book', labels: { en: title } },
    { 'Idempotency-Key': JSON.stringify(randomUUID()) },
  );
  expect(response.status).toBe(201);
  const { id, release } = response.body.subject as { id: string; release: string };
  expect(id).toBeString();
  expect(release).toBe(bundledDigest);
  return { id, title, started, home: subjectPartition(id) };
}

async function publishInAnotherHome(driver: SearchDriver, blockedHome: number) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const book = await publishBook(driver);
    if (book.home !== blockedHome) return book;
  }
  throw new Error('Could not publish a Book on an independent home');
}

async function publiclyVisible(driver: SearchDriver, book: Awaited<ReturnType<typeof publishBook>>, deadline: number) {
  const { id, title, started } = book;
  const responses = await eventually(
    deadline,
    `Current Search and Suggest did not expose published Book ${id}`,
    () =>
      Promise.all([
        driver.request('anonymous', 'POST', '/v1/subjects:search', { text: title }),
        driver.request('anonymous', 'GET', `/v1/subjects:suggest?q=${encodeURIComponent(title)}`),
      ]),
    (results) =>
      results.every(
        ({ status, body }) =>
          status === 200 &&
          (body.subjects as { id: string }[]).some((hit) => hit.id === id) &&
          Date.parse(body.as_of as string) >= started,
      ),
  );
  for (const { body } of responses) {
    expect(body.subjects).toEqual([expect.objectContaining({ id, type: 'schema:Book', labels: { en: title } })]);
  }
}

test('installed Subject publication recovers a lost bulk ACK while an independent home completes', async () => {
  const endpoint = process.env.OPENSEARCH_URL;
  const databaseUrl = process.env.DATABASE_URL;
  if (!endpoint || !databaseUrl) throw new Error('Requires the native Search test node and kernel database');
  const proxy = await searchProxy(endpoint);
  let client: ReturnType<typeof createDriverClient> | undefined;
  let pool: pg.Pool | undefined;
  let lostAck: ReleasedTransportBarrier | undefined;
  let proof: ReleasedTransportBarrier | undefined;
  let nextSend: ReleasedTransportBarrier | undefined;
  try {
    const managed = (client = createDriverClient(proxy.url, { observeSubjectSchedule: true }));
    const driver = await managed.init();
    const release = await driver.request('anonymous', 'GET', '/v1/definitions/active');
    expect(release.status).toBe(200);
    expect(release.body).toMatchObject({ digest: bundledDigest, head: expect.any(Number) });
    const resources = managed.ledger().resources;
    const database = resources.find((item) => item.kind === 'kernel_database');
    const prefix = resources.find((item) => item.kind === 'index_prefix')?.name;
    const pid = resources.find((item) => item.kind === 'worker_process')?.pid;
    if (!database || database.kind !== 'kernel_database' || !prefix || !pid)
      throw new Error('Missing installed Search fixture ownership');
    const url = new URL(databaseUrl);
    url.pathname = `/${database.name}`;
    const native = (pool = new pg.Pool({ connectionString: url.href, max: 1 }));
    const search = createOpenSearch(endpoint);
    const generation = await eventually(
      Date.now() + 60_000,
      'The installed Subject generation never became current',
      async () => (await subjectGenerations(search, prefix)).active,
      (active) => active !== null,
    );
    if (generation === null) throw new Error('Missing current Subject generation');
    const index = subjectIndexName(prefix, generation);
    const { incarnation, writeAlias } = await readSearchWriterPhysicalTarget(search, index);
    const consumer = subjectConsumer(prefix, generation);
    const checkpoint = async (home: number) =>
      (
        await native.query<Point>(
          `SELECT epoch,position::text FROM core.consumer_checkpoint WHERE (partition_no,consumer)=($1,$2)`,
          [home, consumer],
        )
      ).rows[0] ?? { epoch: null, position: '0' };
    const birth = async (book: Awaited<ReturnType<typeof publishBook>>) => {
      const { rows } = await native.query<Point>(
        `SELECT epoch,position::text FROM core.outbox WHERE partition_no=$1 AND subject=$2
         AND type='com.rezics.subject.created.v1'`,
        [book.home, book.id],
      );
      expect(rows).toHaveLength(1);
      return rows[0]!;
    };
    const covers = (current: Point, published: Point) =>
      current.epoch === published.epoch && BigInt(current.position) >= BigInt(published.position);

    const normal = await publishBook(driver);
    await publiclyVisible(driver, normal, normal.started + 15_000);
    const normalBirth = await birth(normal);
    await eventually(
      Date.now() + 60_000,
      'Normal Subject checkpoint did not cover the Book birth',
      () => checkpoint(normal.home),
      (current) => covers(current, normalBirth),
    );

    await driver.indexing('paused');
    const book = await publishBook(driver);
    const published = await birth(book);
    const before = await checkpoint(book.home);
    expect(covers(before, published)).toBe(false);
    const writer = async (book: { home: number; id: string }) =>
      (
        await native.query<Writer>(
          `SELECT incarnation,owner_epoch,writer_token,writer_transaction_id,writer_position::text,dispatch_state,
                relay_intent,relay_receipt,source_position::text,visible_transaction_id,visible_position::text,
                settled_transaction_id,settled_position::text
         FROM search.identity_writer WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
          [book.home, index, book.id],
        )
      ).rows[0];
    const visible = async ({ id }: { id: string }) => {
      type Hit = { _id: string; _index: string; _version: number; _source: SubjectDocument };
      const { body } = await search.request<{ hits: { hits: Hit[] } }>(
        'POST',
        `/${index}/_search`,
        { version: true, query: { ids: { values: [id] } } },
        { query: { allow_partial_search_results: false } },
      );
      assertCompleteSearch(body);
      return body.hits.hits;
    };
    expect(await writer(book)).toBeUndefined();
    expect(await visible(book)).toEqual([]);

    const bulk = {
      method: 'POST',
      path: '/_bulk?require_alias=true&wait_for_active_shards=all&refresh=wait_for',
      bulkItem: { index: writeAlias, id: book.id },
    } as const;
    // Repeated attempts to prove the old dispatch stay gated while the other home runs.
    proof = proxy.barrier({
      phase: 'request',
      method: 'POST',
      path: `/${index}/_search?allow_partial_search_results=false`,
      repeat: true,
    });
    lostAck = proxy.barrier({ ...bulk, phase: 'response' });
    await driver.indexing('running');
    await reached(lostAck, 'Original Subject bulk did not return from OpenSearch');
    const { events: interruptedSchedule } = await capturedSchedule(managed);
    const interruptedClaim = lastClaim(interruptedSchedule, consumer, book.home);
    if (!interruptedClaim) throw new Error('Original worker did not record the held Subject claim');
    expect(BigInt(interruptedClaim.through)).toBeGreaterThanOrEqual(BigInt(published.position));
    expect(
      interruptedSchedule.some(
        (event) =>
          event.kind === 'scan' &&
          event.consumer === consumer &&
          event.session === interruptedClaim.session &&
          event.sequence < interruptedClaim.sequence &&
          event.homes.some(({ partition, through }) => partition === book.home && through === interruptedClaim.through),
      ),
    ).toBe(true);
    expect(releasedClaim(interruptedSchedule, interruptedClaim)).toBeUndefined();
    nextSend = proxy.barrier({ ...bulk, phase: 'request' });
    const replacement = await managed.restartWorker({ interrupt: true });
    expect(replacement.interruptedWorker).toEqual({ pid, signal: 'SIGKILL' });
    const nextPid = replacement.resources.filter((item) => item.kind === 'worker_process').at(-1)?.pid;
    expect(nextPid).toBeNumber();
    expect(nextPid).not.toBe(pid);

    const original = await writer(book);
    const hits = await visible(book);
    expect(hits).toHaveLength(1);
    const hit = hits[0]!;
    expect(hit).toMatchObject({ _index: index, _id: book.id, _source: { id: book.id, names: [book.title] } });
    expect(Number.isSafeInteger(hit._version)).toBe(true);
    expect(original).toMatchObject({
      incarnation,
      owner_epoch: published.epoch,
      writer_token: expect.any(String),
      writer_transaction_id: expect.any(String),
      dispatch_state: 'dispatched',
      relay_receipt: null,
      settled_transaction_id: null,
      visible_transaction_id: null,
      relay_intent: subjectRelayIntent({
        op: 'index',
        id: book.id,
        version: BigInt(hit._version),
        document: hit._source,
      }),
    });
    expect(await checkpoint(book.home)).toEqual(before);

    await reached(proof, 'Subject worker did not reach the proof boundary for the lost ACK');
    const recoveringSchedule = await capturedSchedule(managed);
    const recoveringClaim = lastClaim(recoveringSchedule.events, consumer, book.home);
    if (!recoveringClaim) throw new Error('Replacement worker did not record the Subject recovery claim');
    expect(recoveringClaim.session).not.toBe(interruptedClaim.session);
    const independent = await publishInAnotherHome(driver, book.home);
    const independentBirth = await birth(independent);
    const independentDeadline = Date.now() + 60_000;
    await eventually(
      independentDeadline,
      'The independent Subject home did not complete while original dispatch proof was held',
      () => checkpoint(independent.home),
      (point) => covers(point, independentBirth),
    );
    const independentWriter = await writer(independent);
    expect(independentWriter).toMatchObject({
      incarnation,
      owner_epoch: independentBirth.epoch,
      dispatch_state: 'settled',
      writer_token: null,
      visible_transaction_id: expect.any(String),
    });
    expect(independentWriter!.visible_transaction_id).toBe(independentWriter!.settled_transaction_id);
    expect(await visible(independent)).toEqual([
      expect.objectContaining({
        _index: index,
        _id: independent.id,
        _version: Number(independentWriter!.source_position),
        _source: expect.objectContaining({ id: independent.id, names: [independent.title] }),
      }),
    ]);
    expect(await writer(book)).toEqual(original);
    expect(await checkpoint(book.home)).toEqual(before);
    expect(await visible(book)).toEqual([hit]);
    const independentSchedule = await eventually(
      independentDeadline,
      'Replacement worker did not record a completed grant for the independent Subject home',
      () => capturedSchedule(managed),
      ({ events }) => observedReadGrant(events, consumer, independent.home, recoveringSchedule.sampledAtMs),
    );

    proof.release();
    await reached(nextSend, 'Replacement Subject worker did not resume the current Source batch');
    const recovered = await writer(book);
    expect(recovered).toMatchObject({
      incarnation,
      owner_epoch: published.epoch,
      writer_token: expect.any(String),
      writer_transaction_id: expect.any(String),
      dispatch_state: 'dispatched',
      relay_receipt: null,
      source_position: String(hit._version),
      settled_transaction_id: expect.any(String),
    });
    expect(recovered!.visible_transaction_id).toBe(recovered!.settled_transaction_id);
    expect(recovered!.writer_token).not.toBe(original!.writer_token);
    expect(recovered!.writer_transaction_id).not.toBe(original!.writer_transaction_id);
    expect(BigInt(recovered!.writer_position!)).toBeGreaterThan(BigInt(original!.writer_position!));
    expect(await checkpoint(book.home)).toEqual(before);
    expect(await visible(book)).toEqual([hit]);

    lostAck.release();
    nextSend.release();
    const deadline = Date.now() + 60_000;
    await eventually(
      deadline,
      'Recovered Subject checkpoint did not cover the Book birth',
      () => checkpoint(book.home),
      (current) => covers(current, published),
    );
    const settled = await writer(book);
    expect(settled).toMatchObject({
      incarnation,
      writer_token: null,
      writer_transaction_id: recovered!.writer_transaction_id,
      writer_position: recovered!.writer_position,
      dispatch_state: 'settled',
      relay_receipt: null,
    });
    expect(settled!.visible_transaction_id).toBe(settled!.settled_transaction_id);
    expect(settled!.visible_position).toBe(settled!.settled_position);
    expect(BigInt(settled!.visible_position!)).toBeGreaterThan(BigInt(settled!.source_position!));
    expect(BigInt(settled!.source_position!)).toBeGreaterThanOrEqual(BigInt(settled!.writer_position!));
    const current = await visible(book);
    expect(current).toHaveLength(1);
    expect(current[0]!._version).toBe(Number(settled!.source_position));
    expect(current[0]!._version).toBeGreaterThan(hit._version);
    expect(current[0]).toMatchObject({ _index: index, _id: book.id, _source: { id: book.id, names: [book.title] } });
    expect(recovered!.relay_intent).toBe(
      subjectRelayIntent({
        op: 'index',
        id: book.id,
        version: BigInt(current[0]!._version),
        document: current[0]!._source,
      }),
    );
    await publiclyVisible(driver, book, deadline);
    await publiclyVisible(driver, independent, deadline);
    await eventually(
      deadline,
      'Replacement worker did not record a completed grant for the recovered Subject home',
      () => capturedSchedule(managed),
      ({ events }) => observedReadGrant(events, consumer, book.home, independentSchedule.sampledAtMs),
    );
    expect((await driver.request('anonymous', 'GET', '/v1/definitions/active')).body).toEqual(release.body);
    expect((await subjectGenerations(search, prefix)).active).toBe(generation);
    expect(await readSubjectIndexUuid(search, prefix, generation)).toBe(incarnation);
  } finally {
    lostAck?.release();
    proof?.release();
    nextSend?.release();
    try {
      await pool?.end();
    } finally {
      try {
        await client?.close();
      } finally {
        await proxy.close();
      }
    }
  }
}, 360_000);
