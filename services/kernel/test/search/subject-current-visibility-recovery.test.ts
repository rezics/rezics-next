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
import {
  decodeRejectedSubjectRelay,
  decodeSubjectRelayReady,
  decodeSubjectRelayRetry,
  subjectRelayIntent,
} from '../../src/search/subject-relay-recovery.ts';
import { createDriverClient, type DriverClient } from './support/driver-client.ts';
import { searchProxy } from './support/outcome-proxy.ts';
import type { ReleasedTransportBarrier } from './support/released-discovery-runtime.ts';
import { captureSubjectCohortCut } from './support/subject-cohort-capture.ts';
import { capturePlannedSubjectCohortCut, finalizePlannedSubjectCohort } from './support/subject-planned-cohort.ts';
import { offerSubjectPublications } from './support/subject-publication-offers.ts';
import { retainSubjectPublicationReceipt } from './support/subject-publication-receipt.ts';
import { observeIndependentSubjectGrant } from './support/subject-schedule-capture.ts';

type Point = { epoch: number | null; position: string };
type Birth = { epoch: number; position: string };
type CheckpointLineage = {
  ownerEpoch: number | null;
  ownerState: string | null;
  resetRevision: string;
  present: boolean;
};
type CheckpointObservation = CheckpointLineage & { point: Point; startedAtMs: number };
type Claim = Extract<RelayScheduleObservation, { kind: 'claim' }>;
type SearchProxyBarrier = ReturnType<Awaited<ReturnType<typeof searchProxy>>['barrier']>;
type PublicationCase =
  | 'lost bulk ACK'
  | 'claimed retry'
  | 'unclaimed rejection'
  | 'ready before send'
  | 'finite drain'
  | 'paced writes';
type Writer = {
  incarnation: string;
  owner_epoch: number;
  writer_token: string | null;
  writer_transaction_id: string | null;
  writer_position: string | null;
  dispatch_state: string;
  relay_intent: string | null;
  relay_receipt: string | null;
  relay_rejected_action: string | null;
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

async function reached(barrier: ReleasedTransportBarrier, detail: string, timeoutMs = 60_000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      barrier.reached,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(detail)), timeoutMs);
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

function observedReadGrant(
  events: RelayScheduleObservation[],
  consumer: string,
  home: number,
  sinceMs: number,
  through?: bigint,
) {
  return events.some((event) => {
    if (event.kind !== 'claim' || event.consumer !== consumer || event.partition !== home) return false;
    const release = releasedClaim(events, event);
    return (
      release?.outcome === 'read' &&
      release.atMs >= sinceMs &&
      (through === undefined || BigInt(event.through) >= through)
    );
  });
}

function planBook() {
  const title = `book${randomUUID()
    .replaceAll('-', '')
    .replace(/[0-9]/g, (digit) => 'abcdefghij'[Number(digit)]!)}`;
  return Object.freeze({ title, key: randomUUID() });
}

async function publishBook(driver: SearchDriver, { title, key } = planBook()) {
  const started = Date.now();
  const sentAtMs = performance.now();
  const response = await driver.request(
    'editor',
    'POST',
    '/v1/subjects',
    { type: 'schema:Book', labels: { en: title } },
    { 'Idempotency-Key': JSON.stringify(key) },
  );
  const acknowledgedAtMs = performance.now();
  expect(response.status).toBe(201);
  const { id, release, revision } = response.body.subject as { id: string; release: string; revision: number };
  expect(id).toBeString();
  expect(release).toBe(bundledDigest);
  expect(revision).toBe(1);
  const etag = response.headers.get('etag');
  expect(etag).toBe(`"${revision}"`);
  if (!etag) throw new Error('The published Book did not return a revision ETag');
  return {
    id,
    title,
    started,
    revision,
    etag,
    home: subjectPartition(id),
    enqueueBracketMs: [sentAtMs, acknowledgedAtMs] as const,
  };
}

async function reviseBookTitle(driver: SearchDriver, book: Awaited<ReturnType<typeof publishBook>>) {
  const title = 'revised' + book.title;
  const started = Date.now();
  const sentAtMs = performance.now();
  const response = await driver.request(
    'editor',
    'PATCH',
    `/v1/subjects/${book.id}/terms`,
    { labels: { en: title } },
    { 'Idempotency-Key': JSON.stringify(randomUUID()), 'If-Match': book.etag },
  );
  const acknowledgedAtMs = performance.now();
  const revision = book.revision + 1;
  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({ subject: book.id, revision });
  expect(response.headers.get('etag')).toBe(`"${revision}"`);
  return { id: book.id, title, started, revision, requestBracketMs: [sentAtMs, acknowledgedAtMs] as const };
}

function settlementEvidence(
  book: { id: string; home: number },
  row: Writer,
  version: number,
  previousNegativeReadStartedAtMs?: number,
) {
  return {
    atMs: performance.now(),
    timing: 'first-observed',
    id: book.id,
    home: book.home,
    incarnation: row.incarnation,
    epoch: row.owner_epoch,
    sourcePosition: row.source_position,
    physicalVersion: String(version),
    visibleTransactionId: row.visible_transaction_id,
    settledTransactionId: row.settled_transaction_id,
    ...(previousNegativeReadStartedAtMs !== undefined && { previousNegativeReadStartedAtMs }),
  };
}

function followsCheckpoint(before: CheckpointObservation, after: CheckpointObservation, epoch: number) {
  const currentOwner = ({ point, ownerEpoch, ownerState }: CheckpointObservation) =>
    ownerEpoch === epoch &&
    ownerState === 'active' &&
    (point.epoch === epoch || (point.epoch === null && point.position === '0'));
  return (
    currentOwner(before) &&
    currentOwner(after) &&
    before.resetRevision === after.resetRevision &&
    (!before.present || after.present) &&
    (before.point.epoch === null || after.point.epoch === before.point.epoch) &&
    BigInt(after.point.position) >= BigInt(before.point.position)
  );
}

async function publishInAnotherHome(driver: SearchDriver, blockedHome: number) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const book = await publishBook(driver);
    if (book.home !== blockedHome) return book;
  }
  throw new Error('Could not publish a Book on an independent home');
}

async function publiclyVisible(
  driver: SearchDriver,
  book: Pick<Awaited<ReturnType<typeof publishBook>>, 'id' | 'title' | 'started'>,
  deadline: number,
) {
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

const subjectOpeningWaitMs = 360_000;
const publicationCaseWaitMs = subjectOpeningWaitMs + 360_000;

test.each(['lost bulk ACK', 'claimed retry'] as const)(
  'installed Subject publication recovers a %s while an independent home completes',
  verifyInstalledSubjectPublication,
  publicationCaseWaitMs,
);

test(
  'installed Subject replaces an unclaimed rejection after a terms revision and worker interruption',
  () => verifyInstalledSubjectPublication('unclaimed rejection'),
  publicationCaseWaitMs,
);
test(
  'installed Subject replaces a parked unsent action after a terms revision and worker interruption',
  () => verifyInstalledSubjectPublication('ready before send'),
  publicationCaseWaitMs,
);

test(
  'installed Subject drains a fixed cohort of eight Books across independent homes',
  () => verifyInstalledSubjectPublication('finite drain'),
  publicationCaseWaitMs,
);

test(
  'installed Subject observes native admissions across paced ordinary Book writes',
  () => verifyInstalledSubjectPublication('paced writes'),
  publicationCaseWaitMs,
);

async function verifyInstalledSubjectPublication(scenario: PublicationCase) {
  const fixtureStartedAtMs = performance.now();
  const readyBeforeSend = scenario === 'ready before send';
  const endpoint = process.env.OPENSEARCH_URL;
  const databaseUrl = process.env.DATABASE_URL;
  if (!endpoint || !databaseUrl) throw new Error('Requires the native Search test node and kernel database');
  const proxy = await searchProxy(endpoint);
  let client: ReturnType<typeof createDriverClient> | undefined;
  let pool: pg.Pool | undefined;
  let interruptedWire: SearchProxyBarrier | undefined;
  let disarmRejection: (() => void) | undefined;
  let proof: SearchProxyBarrier | undefined;
  let replayResponse: ReleasedTransportBarrier | undefined;
  let nextSend: ReleasedTransportBarrier | undefined;
  let successorResponse: ReleasedTransportBarrier | undefined;
  try {
    const managed = (client = createDriverClient(proxy.url, {
      observeSubjectSchedule: true,
      ...(readyBeforeSend && { subjectTransportMode: 'durable-ready' }),
    }));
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
    // Qualify cold opening separately from the interruption and delivery bounds below.
    const generation = await eventually(
      Date.now() + subjectOpeningWaitMs,
      'The installed Subject generation never became current',
      async () => (await subjectGenerations(search, prefix)).active,
      (active) => active !== null,
    ).catch(async (cause) => {
      const { rows } = await native.query(
        'SELECT phase,home,pass,revision FROM search.generation_publication WHERE prefix=$1 AND family=$2',
        [prefix, 'subjects'],
      );
      throw new Error(`Subject opening ended at ${JSON.stringify(rows)}`, { cause });
    });
    if (generation === null) throw new Error('Missing current Subject generation');
    const index = subjectIndexName(prefix, generation);
    const { incarnation, writeAlias } = await readSearchWriterPhysicalTarget(search, index);
    const consumer = subjectConsumer(prefix, generation);
    const readCheckpoint = async (home: number): Promise<CheckpointObservation> => {
      const startedAtMs = performance.now();
      const { rows } = await native.query<Point & CheckpointLineage>(
        `SELECT c.epoch,COALESCE(c.position,0)::text AS position,
                p.epoch AS "ownerEpoch",p.write_state AS "ownerState",
                r.revision::text AS "resetRevision",c.partition_no IS NOT NULL AS present
         FROM core.relay_checkpoint_reset AS r
         LEFT JOIN core.partition AS p ON p.partition_no=$1
         LEFT JOIN core.consumer_checkpoint AS c ON (c.partition_no,c.consumer)=($1,$2)
         WHERE r.singleton`,
        [home, consumer],
      );
      if (!rows[0]) throw new Error('The native Subject checkpoint reset identity is missing');
      const { epoch, position, ...lineage } = rows[0];
      return { point: { epoch, position }, startedAtMs, ...lineage };
    };
    const checkpoint = async (home: number) => (await readCheckpoint(home)).point;
    const birth = async (book: Awaited<ReturnType<typeof publishBook>>) => {
      const { rows } = await native.query<Birth>(
        `SELECT epoch,position::text FROM core.outbox WHERE partition_no=$1 AND subject=$2
         AND type='com.rezics.subject.created.v1'`,
        [book.home, book.id],
      );
      expect(rows).toHaveLength(1);
      return rows[0]!;
    };
    const revise = async (book: Awaited<ReturnType<typeof publishBook>>, published: Birth) => {
      const revised = await reviseBookTitle(driver, book);
      const { rows } = await native.query<Birth & { event_seq: number }>(
        `SELECT epoch,position::text,event_seq FROM core.outbox
         WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.subject.revised.v1' AND data=$3::jsonb`,
        [book.home, book.id, JSON.stringify({ id: book.id, revision: revised.revision, kind: 'terms' })],
      );
      expect(rows).toHaveLength(1);
      const event = rows[0]!;
      expect(event).toMatchObject({ epoch: published.epoch, event_seq: 0 });
      expect(BigInt(event.position)).toBeGreaterThan(BigInt(published.position));
      return { ...revised, event };
    };
    const covers = (current: Point, published: Point) =>
      current.epoch === published.epoch && BigInt(current.position) >= BigInt(published.position);
    const observeCheckpoint = async (
      home: number,
      published: Birth,
      deadline: number,
      detail: string,
      pending?: { anchor: CheckpointObservation; latest: CheckpointObservation },
    ) => {
      let previous = pending?.latest;
      let negative =
        pending &&
        followsCheckpoint(pending.anchor, pending.latest, published.epoch) &&
        !covers(pending.latest.point, published)
          ? pending.latest
          : undefined;
      const observed = await eventually(
        deadline,
        detail,
        async () => {
          const current = await readCheckpoint(home);
          if (negative && previous) {
            if (!followsCheckpoint(previous, current, published.epoch)) negative = undefined;
            else if (!covers(current.point, published)) negative = current;
          }
          previous = current;
          return current;
        },
        ({ point }) => covers(point, published),
      );
      return {
        ...observed.point,
        atMs: performance.now(),
        timing: 'first-observed',
        consumer,
        home,
        ...(negative && { previousNegativeReadStartedAtMs: negative.startedAtMs }),
      };
    };
    const writer = async (book: { home: number; id: string }) =>
      (
        await native.query<Writer>(
          `SELECT incarnation,owner_epoch,writer_token,writer_transaction_id,writer_position::text,dispatch_state,
                relay_intent,relay_receipt,relay_rejected_action,source_position::text,
                visible_transaction_id,visible_position::text,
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
    const observeSettled = async (book: Awaited<ReturnType<typeof publishBook>>, born: Birth) => {
      const row = await writer(book);
      expect(row).toMatchObject({
        incarnation,
        owner_epoch: born.epoch,
        dispatch_state: 'settled',
        writer_token: null,
        relay_rejected_action: null,
        visible_transaction_id: expect.any(String),
      });
      expect(row!.visible_transaction_id).toBe(row!.settled_transaction_id);
      const hits = await visible(book);
      expect(hits).toEqual([
        expect.objectContaining({
          _index: index,
          _id: book.id,
          _version: Number(row!.source_position),
          _source: expect.objectContaining({ id: book.id, names: [book.title] }),
        }),
      ]);
      return settlementEvidence(book, row!, hits[0]!._version);
    };
    const inspectSchedule = async () => {
      const sent = performance.now();
      const observation = await managed.inspect();
      const returned = performance.now();
      const worker = observation.resources.filter((item) => item.kind === 'worker_process').at(-1);
      const snapshot = observation.workerStats?.subjectSchedule;
      if (!worker || worker.pid !== pid || !snapshot)
        throw new Error('The Subject publication lost its worker observation');
      expect(snapshot.events.every((event) => event.atMs <= snapshot.sampledAtMs)).toBe(true);
      return {
        snapshot,
        sample: { pid: worker.pid, sampledAtMs: snapshot.sampledAtMs, fixtureBracketMs: [sent, returned] as const },
      };
    };

    if (scenario === 'finite drain') {
      const plan = Object.freeze(Array.from({ length: 8 }, planBook));
      expect(new Set(plan.map(({ key }) => key)).size).toBe(plan.length);
      expect(new Set(plan.map(({ title }) => title)).size).toBe(plan.length);
      await driver.indexing('paused');
      const books: (Awaited<ReturnType<typeof publishBook>> & { key: string; birth: Birth })[] = [];
      const observePublications = async () => {
        const startedAtMs = performance.now();
        const entries = await managed.subjectPublicationRoster(plan, bundledDigest);
        const readBracketMs = [startedAtMs, performance.now()] as const;
        if (!entries) throw new Error('The fixed Subject publication roster was unavailable');
        expect(entries).toEqual(
          plan.map((entry, offset) => {
            const accepted = books[offset];
            return { ...entry, birth: accepted ? { id: accepted.id, home: accepted.home, ...accepted.birth } : null };
          }),
        );
        return { readBracketMs, entries };
      };
      const counts = new Map<number, number>();
      const publishPlanned = async (requests: typeof plan) => {
        for (const request of requests) {
          const book = await publishBook(driver, request);
          books.push({ ...book, key: request.key, birth: await birth(book) });
          counts.set(book.home, (counts.get(book.home) ?? 0) + 1);
        }
      };
      const beforePublications = await observePublications();
      const midpoint = plan.length / 2;
      await publishPlanned(plan.slice(0, midpoint));
      const partialPublications = await observePublications();
      await publishPlanned(plan.slice(midpoint));
      const admittedPublications = await observePublications();
      expect(new Set(books.map(({ id }) => id)).size).toBe(plan.length);
      expect(counts.size).toBeGreaterThanOrEqual(2);
      const homeCounts = Array.from(counts, ([home, count]) => ({ home, books: count })).sort(
        (a, b) => a.home - b.home,
      );
      const origins = books.map(({ id, home, birth }) => ({ id, home, epoch: birth.epoch, birth }));
      const scope = {
        runId: database.name,
        workload: 'installed-subject-eight-book-drain',
        release: bundledDigest,
        consumer,
        incarnation,
        index,
      };
      const readCut = () => captureSubjectCohortCut(native, search, scope, origins);
      const earlierWorker = await inspectSchedule();
      const first = await readCut();
      if (!first) throw new Error('The paused Subject cohort cut was unavailable');
      expect(first.books.map(({ id, home, epoch, birth }) => ({ id, home, epoch, birth }))).toEqual(origins);
      expect(first.books.every(({ settlement, checkpoint }) => settlement === null && checkpoint === null)).toBe(true);
      type Member = (typeof first.books)[number];
      type FirstObservation = {
        atMs: number;
        timing: 'first-observed';
        previousNegativeReadStartedAtMs: number;
      };
      const settlements = new Map<string, NonNullable<Member['settlement']> & FirstObservation>();
      const checkpoints = new Map<string, NonNullable<Member['checkpoint']> & FirstObservation>();
      const observeCut = async () => {
        const cut = await readCut();
        if (!cut) return;
        expect(cut.resetRevision).toBe(first.resetRevision);
        expect(cut.books.map(({ id, home, epoch, birth }) => ({ id, home, epoch, birth }))).toEqual(origins);
        const observed = {
          atMs: cut.readBracketMs[1],
          timing: 'first-observed',
          previousNegativeReadStartedAtMs: first.readBracketMs[0],
        } as const;
        for (const { id, settlement, checkpoint } of cut.books) {
          const priorSettlement = settlements.get(id);
          if (priorSettlement) {
            if (!settlement || BigInt(settlement.sourcePosition) < BigInt(priorSettlement.sourcePosition))
              throw new Error(`The finite Subject drain lost the observed settlement for ${id}`);
          } else if (settlement) settlements.set(id, { ...settlement, ...observed });
          const priorCheckpoint = checkpoints.get(id);
          if (priorCheckpoint) {
            if (!checkpoint || BigInt(checkpoint.position) < BigInt(priorCheckpoint.position))
              throw new Error(`The finite Subject drain lost the observed checkpoint for ${id}`);
          } else if (checkpoint) checkpoints.set(id, { ...checkpoint, ...observed });
        }
        return cut;
      };

      const resumeSentAtMs = performance.now();
      await driver.indexing('running');
      const resumeBracketMs = [resumeSentAtMs, performance.now()] as const;
      const last = await eventually(
        Date.now() + 60_000,
        'The finite Subject drain did not settle and checkpoint every Book',
        observeCut,
        (cut) => cut?.books.every(({ settlement, checkpoint }) => settlement !== null && checkpoint !== null) === true,
      );
      if (!last) throw new Error('The terminal Subject cohort cut was unavailable');
      const laterWorker = await inspectSchedule();
      expect(last.readBracketMs[0]).toBeGreaterThan(first.readBracketMs[1]);
      expect(resumeBracketMs[0]).toBeGreaterThanOrEqual(first.readBracketMs[1]);
      expect(last.readBracketMs[0]).toBeGreaterThanOrEqual(resumeBracketMs[1]);
      expect(earlierWorker.sample.fixtureBracketMs[1]).toBeLessThanOrEqual(first.readBracketMs[0]);
      expect(laterWorker.sample.fixtureBracketMs[0]).toBeGreaterThanOrEqual(last.readBracketMs[1]);
      expect(laterWorker.sample.sampledAtMs).toBeGreaterThan(earlierWorker.sample.sampledAtMs);

      const sampleBook = books[0]!;
      await publiclyVisible(driver, sampleBook, Date.now() + 15_000);
      const publicVisibility = { id: sampleBook.id, timing: 'first-observed', atMs: performance.now() };
      expect(await driver.request('anonymous', 'GET', '/v1/definitions/active')).toMatchObject({
        status: 200,
        body: release.body,
      });
      expect((await subjectGenerations(search, prefix)).active).toBe(generation);
      expect(await readSubjectIndexUuid(search, prefix, generation)).toBe(incarnation);
      await retainSubjectPublicationReceipt({
        version: 1,
        fixture: 'installed-subject-finite-drain',
        release: release.body,
        generation,
        'installed-book-observations': {
          clock: 'fixture-monotonic',
          homeCounts,
          publicationRoster: {
            before: beforePublications,
            partial: partialPublications,
            admitted: admittedPublications,
          },
          publications: books.map(({ key, title, id, home, birth, enqueueBracketMs }) => ({
            key,
            title,
            id,
            home,
            ...birth,
            enqueueBracketMs,
          })),
          publicVisibility,
          ordinarySubjectCohort: {
            mode: 'finite-drain',
            cuts: [first, last],
            resumeBracketMs,
            workerSamples: { before: earlierWorker.sample, after: laterWorker.sample },
          },
          ordinarySubjectQueue: {
            consumer,
            incarnation,
            intervalMs: [fixtureStartedAtMs, performance.now()],
            books: books.map(({ id, home, birth, enqueueBracketMs }) => ({
              id,
              home,
              birth,
              enqueueBracketMs,
              settlement: settlements.get(id),
              checkpoint: checkpoints.get(id),
            })),
          },
        },
        'finite-drain-subject-schedule': {
          clock: 'worker-monotonic',
          workerPid: laterWorker.sample.pid,
          dropped: { before: earlierWorker.snapshot.dropped, after: laterWorker.snapshot.dropped },
          projectionProgress: laterWorker.snapshot.projections ?? null,
          ordinarySubjectQueue: {
            consumer,
            incarnation,
            intervalMs: [earlierWorker.sample.sampledAtMs, laterWorker.sample.sampledAtMs],
            books: [],
            scheduleObservations: laterWorker.snapshot.events,
          },
        },
      });
      return;
    }

    if (scenario === 'paced writes') {
      const plan = Object.freeze(Array.from({ length: 14 }, planBook));
      const warmupPlan = plan.slice(0, 2);
      const offers = Object.freeze(
        plan.slice(warmupPlan.length).map((slot, offset) => Object.freeze({ ...slot, offsetMs: offset * 100 })),
      );
      const readRoster = () => managed.subjectPublicationRoster(plan, bundledDigest);
      const initial = await readRoster();
      expect(initial).toEqual(plan.map((slot) => ({ ...slot, birth: null })));
      const warmup: { key: string; book: Awaited<ReturnType<typeof publishBook>> }[] = [];
      for (const slot of warmupPlan) warmup.push({ key: slot.key, book: await publishBook(driver, slot) });
      const scope = {
        runId: database.name,
        workload: 'installed-subject-twelve-paced-book-writes',
        release: bundledDigest,
        consumer,
        incarnation,
        index,
      };
      const readCut = () =>
        capturePlannedSubjectCohortCut(readRoster, (known) => captureSubjectCohortCut(native, search, scope, known));
      const earlierWorker = await inspectSchedule();
      const opening = await eventually(
        Date.now() + 60_000,
        'The opening Subject workload cut was unavailable',
        readCut,
        (cut) => cut !== undefined,
      );
      if (!opening) throw new Error('The opening Subject workload cut was unavailable');
      expect(opening.roster.map(({ birth }) => birth?.id ?? null)).toEqual(
        plan.map((_, offset) => warmup[offset]?.book.id ?? null),
      );

      const started = Date.now();
      const originMs = performance.now();
      const maxOutstanding = 4;
      const sampleDuringOffers = async () => {
        const samples = [];
        for (const offsetMs of [400, 800]) {
          const delayMs = originMs + offsetMs - performance.now();
          if (delayMs > 0) await Bun.sleep(delayMs);
          const before = offsetMs === 800 ? (await inspectSchedule()).sample : undefined;
          const startedAtMs = performance.now();
          const cut = (await readCut()) ?? null;
          const observationBracketMs = [startedAtMs, performance.now()] as const;
          const after = offsetMs === 400 && cut ? (await inspectSchedule()).sample : undefined;
          samples.push({ offsetMs, observationBracketMs, cut, before, after });
        }
        return samples;
      };
      const [offerRun, observations] = await Promise.allSettled([
        offerSubjectPublications(offers, (planned) => publishBook(driver, planned), { originMs, maxOutstanding }),
        sampleDuringOffers(),
      ]);
      if (offerRun.status === 'rejected') throw offerRun.reason;
      if (observations.status === 'rejected') throw observations.reason;
      const ledger = offerRun.value;
      const acknowledged = new Map(warmup.map(({ key, book }) => [key, book]));
      for (const entry of ledger) {
        if (entry.status === 'completed') acknowledged.set(entry.planned.key, entry.book);
      }
      const terminal = await eventually(
        Date.now() + 60_000,
        'The paced Subject workload did not settle and checkpoint its admitted Books',
        readCut,
        (cut) =>
          cut !== undefined &&
          cut.roster.every(({ key, birth }) => {
            const book = acknowledged.get(key);
            return !book || (birth?.id === book.id && birth.home === book.home);
          }) &&
          cut.books.every(({ settlement, checkpoint }) => settlement !== null && checkpoint !== null),
      );
      if (!terminal) throw new Error('The terminal Subject workload cut was unavailable');
      const laterWorker = await inspectSchedule();
      const sample = terminal.roster.slice(warmupPlan.length).find(({ birth }) => birth !== null);
      let publicVisibility: { id: string; atMs: number } | undefined;
      if (sample?.birth) {
        const { id } = sample.birth;
        await publiclyVisible(driver, { id, title: sample.title, started }, Date.now() + 15_000);
        publicVisibility = { id, atMs: performance.now() };
      }
      expect((await driver.request('anonymous', 'GET', '/v1/definitions/active')).body).toEqual(release.body);
      expect((await subjectGenerations(search, prefix)).active).toBe(generation);
      expect(await readSubjectIndexUuid(search, prefix, generation)).toBe(incarnation);

      const samples = observations.value;
      const observedCuts = [opening, ...samples.flatMap(({ cut }) => (cut ? [cut] : [])), terminal];
      const cuts = finalizePlannedSubjectCohort(observedCuts);
      const [earlier, later] = samples;
      const bookBacklogEvidence =
        earlier?.cut && earlier.after && later?.cut && later.before
          ? {
              before: { cut: earlier.cut, workerSample: earlier.after },
              after: { cut: later.cut, workerSample: later.before },
            }
          : null;
      await retainSubjectPublicationReceipt({
        version: 1,
        fixture: 'installed-subject-paced-writes',
        release: release.body,
        generation,
        'installed-book-observations': {
          clock: 'fixture-monotonic',
          admission: { originMs, maxOutstanding, initial, warmup, ledger },
          plannedCohortCuts: { opening, samples, terminal },
          publicVisibility,
          ordinarySubjectCohort: cuts
            ? {
                mode: 'paced-writes',
                cuts,
                workerSamples: { before: earlierWorker.sample, after: laterWorker.sample },
              }
            : null,
        },
        'paced-subject-schedule': {
          clock: 'worker-monotonic',
          workerPid: laterWorker.sample.pid,
          dropped: { before: earlierWorker.snapshot.dropped, after: laterWorker.snapshot.dropped },
          bookBacklogEvidence,
          projectionProgress: laterWorker.snapshot.projections ?? null,
          ordinarySubjectQueue: {
            consumer,
            incarnation,
            intervalMs: [earlierWorker.sample.sampledAtMs, laterWorker.sample.sampledAtMs],
            books: [],
            scheduleObservations: laterWorker.snapshot.events,
          },
        },
      });
      if (!publicVisibility) throw new Error('The paced Subject workload admitted no new Book');
      for (const entry of ledger) {
        if (entry.status === 'skipped')
          expect(terminal.roster.find(({ key }) => key === entry.planned.key)?.birth).toBeNull();
      }
      return;
    }

    const normal = await publishBook(driver);
    await publiclyVisible(driver, normal, normal.started + 15_000);
    const normalBirth = await birth(normal);
    const normalCheckpoint = await observeCheckpoint(
      normal.home,
      normalBirth,
      Date.now() + 60_000,
      'Normal Subject checkpoint did not cover the Book birth',
    );
    const normalSettlement = await observeSettled(normal, normalBirth);

    await driver.indexing('paused');
    const book = await publishBook(driver);
    const published = await birth(book);
    const checkpointAnchor = await readCheckpoint(book.home);
    const before = checkpointAnchor.point;
    expect(covers(before, published)).toBe(false);
    expect(await writer(book)).toBeUndefined();
    expect(await visible(book)).toEqual([]);

    const bulk = {
      method: 'POST',
      path: '/_bulk?require_alias=true&wait_for_active_shards=all&refresh=wait_for',
      bulkItem: { index: writeAlias, id: book.id },
    } as const;
    const intactWire = { dropped: 0, unobservedRequests: 0, pendingRequests: 0 };
    if (readyBeforeSend || scenario === 'unclaimed rejection') {
      const preparation = { method: 'POST', path: `/${index}/_analyze`, phase: 'request' } as const;
      const wire = proxy.observeBulkWire(bulk);
      proof = proxy.barrier(preparation);
      if (!readyBeforeSend) disarmRejection = proxy.rejectBulkRequestOnce(bulk);
      await driver.indexing('running');
      await reached(proof, 'Original Subject worker did not reach name preparation');
      const allocation = {
        method: 'GET',
        path: `/${index}?` + new URLSearchParams({ filter_path: '*.settings.index.uuid,*.aliases,error,status' }),
        phase: 'request',
      } as const;
      // The initial allocation lookup precedes name preparation. Bind the next lookup
      // to the ready boundary with the retained action and the original parked grant below.
      interruptedWire = readyBeforeSend ? proxy.barrier(allocation) : proxy.barrier({ ...preparation, repeat: true });
      let readyDisconnected = false;
      if (readyBeforeSend)
        void interruptedWire.disconnected.then(() => {
          readyDisconnected = true;
        });
      const holdDeadline = Date.now() + 8_000;
      proof.release();
      proof = undefined;
      await reached(
        interruptedWire,
        'Original Subject worker did not reach its before-claim boundary',
        readyBeforeSend ? Math.max(1, holdDeadline - Date.now()) : undefined,
      );
      const original = await writer(book);
      if (!original?.relay_rejected_action) throw new Error('The Subject lacks its unclaimed durable action');
      expect(original).toMatchObject({
        incarnation,
        owner_epoch: published.epoch,
        writer_token: expect.any(String),
        writer_transaction_id: expect.any(String),
        dispatch_state: 'dispatched',
        relay_receipt: null,
        source_position: null,
        visible_transaction_id: null,
        settled_transaction_id: null,
      });
      if (!readyBeforeSend)
        expect(JSON.parse(original.relay_rejected_action)).toMatchObject({
          rejected: 'http_request',
          proof: 'initial_index_not_sent',
        });
      const action = (readyBeforeSend ? decodeSubjectRelayReady : decodeRejectedSubjectRelay)(
        original.relay_rejected_action,
      );
      expect(action).toMatchObject({ op: 'index', id: book.id, document: { names: [book.title] } });
      expect(original.relay_intent).toBe(subjectRelayIntent(action));
      const rejectedWire = {
        op: 'index',
        version: String(action.version),
        intent: subjectRelayIntent(action),
        disposition: 'rejected',
      } as const;
      const originalWire = readyBeforeSend ? [] : [rejectedWire];
      expect(wire.snapshot()).toEqual({ ...intactWire, actions: originalWire });
      const documentPath = `/${index}/_doc/${book.id}`;
      await expect(search.request('GET', documentPath)).rejects.toMatchObject({ status: 404 });
      expect(await checkpoint(book.home)).toEqual(before);

      const successor = await revise(book, published);
      expect(BigInt(successor.event.position)).toBeGreaterThan(action.version);
      expect(await writer(book)).toEqual(original);
      let parkedEvidence: Record<string, unknown> | undefined;
      if (readyBeforeSend) {
        const parkedSample = await capturedSchedule(managed);
        const parkedClaim = lastClaim(parkedSample.events, consumer, book.home);
        if (!parkedClaim) throw new Error('Missing the Subject grant immediately before the ready wait');
        const parkedRelease = releasedClaim(parkedSample.events, parkedClaim);
        expect(BigInt(parkedClaim.through)).toBeGreaterThanOrEqual(BigInt(published.position));
        expect(parkedRelease).toMatchObject({ outcome: 'parked' });
        parkedEvidence = { workerPid: pid, parkedClaim, parkedRelease };
        expect(await checkpoint(book.home)).toEqual(before);
        expect(wire.snapshot()).toEqual({ ...intactWire, actions: [] });
        // The replacement must not resolve the old row until its custody has been read.
        proof = proxy.barrier(preparation);
      }
      nextSend = proxy.barrier({ ...bulk, phase: 'request' });
      if (readyBeforeSend && (readyDisconnected || Date.now() >= holdDeadline))
        throw new Error('The original Subject allocation request expired before worker interruption');
      const replacement = await managed.restartWorker({ interrupt: true });
      expect(replacement.interruptedWorker).toEqual({ pid, signal: 'SIGKILL' });
      const nextPid = replacement.resources.filter((item) => item.kind === 'worker_process').at(-1)?.pid;
      if (!nextPid || nextPid === pid) throw new Error('The installed Subject worker was not replaced');
      if (proof) await reached(proof, 'Replacement Subject did not reobserve current Source');
      expect(await writer(book)).toEqual(original);
      expect(await checkpoint(book.home)).toEqual(before);
      const staleReadback = proxy.barrier({
        method: 'GET',
        path: documentPath + '?realtime=true&refresh=false&_source=false',
        phase: 'request',
      });
      if (readyBeforeSend) interruptedWire.discard();
      else interruptedWire.release();
      proof?.release();
      proof = staleReadback;

      await Promise.race([
        reached(nextSend, 'Replacement Subject worker did not send a fresh terms action'),
        proof.reached.then(() => {
          throw new Error('The replacement probed a known-not-sent Subject action before fresh dispatch');
        }),
      ]);
      proof.discard();
      proof = proxy.barrier({ ...bulk, phase: 'request', repeat: true });
      successorResponse = proxy.barrier({ ...bulk, phase: 'response' });
      const fresh = await writer(book);
      if (!fresh?.writer_position || !fresh.settled_position)
        throw new Error('The fresh Subject action lacks its cancellation predecessor');
      expect(fresh).toMatchObject({
        incarnation,
        owner_epoch: published.epoch,
        writer_token: expect.any(String),
        writer_transaction_id: expect.any(String),
        dispatch_state: 'dispatched',
        relay_receipt: null,
        relay_rejected_action: null,
        source_position: null,
        visible_transaction_id: null,
        settled_transaction_id: expect.any(String),
      });
      expect(fresh.writer_token).not.toBe(original.writer_token);
      expect(fresh.writer_transaction_id).not.toBe(original.writer_transaction_id);
      expect(fresh.settled_transaction_id).not.toBe(original.writer_transaction_id);
      expect(fresh.settled_transaction_id).not.toBe(fresh.writer_transaction_id);
      expect(BigInt(fresh.settled_position)).toBeGreaterThan(BigInt(successor.event.position));
      expect(BigInt(fresh.writer_position)).toBeGreaterThan(BigInt(fresh.settled_position));
      await expect(search.request('GET', documentPath)).rejects.toMatchObject({ status: 404 });
      expect(await checkpoint(book.home)).toEqual(before);

      nextSend.release();
      await reached(successorResponse, 'The revised Subject bulk did not produce a physical effect');
      const heldHits = await visible(book);
      expect(heldHits).toHaveLength(1);
      const first = heldHits[0]!;
      expect(first).toMatchObject({
        _index: index,
        _id: book.id,
        _source: { id: book.id, names: [successor.title] },
      });
      expect(Number.isSafeInteger(first._version)).toBe(true);
      expect(BigInt(first._version)).toBeGreaterThan(action.version);
      expect(BigInt(first._version)).toBeGreaterThanOrEqual(BigInt(fresh.writer_position));
      const intent = subjectRelayIntent({
        op: 'index',
        id: book.id,
        version: BigInt(first._version),
        document: first._source,
      });
      expect(fresh.relay_intent).toBe(intent);
      const negativeSettlement = performance.now();
      expect(await writer(book)).toEqual(fresh);
      const pending = await readCheckpoint(book.home);
      expect(pending.point).toEqual(before);
      successorResponse.release();
      const deadline = Date.now() + 60_000;
      const covered = await observeCheckpoint(
        book.home,
        successor.event,
        deadline,
        'The replacement Subject checkpoint did not cover the durable terms revision',
        { anchor: checkpointAnchor, latest: pending },
      );
      const settled = await writer(book);
      expect(settled).toMatchObject({
        dispatch_state: 'settled',
        writer_token: null,
        writer_transaction_id: fresh.writer_transaction_id,
        relay_intent: null,
        relay_receipt: null,
        relay_rejected_action: null,
        source_position: String(first._version),
        visible_transaction_id: expect.any(String),
      });
      expect(settled!.visible_transaction_id).toBe(settled!.settled_transaction_id);
      expect(settled!.visible_transaction_id).not.toBe(fresh.settled_transaction_id);
      expect(await visible(book)).toEqual(heldHits);
      const settlement = settlementEvidence(book, settled!, first._version, negativeSettlement);
      await publiclyVisible(driver, successor, deadline);
      const publicVisibility = { timing: 'first-observed', atMs: performance.now() };
      expect(await driver.request('anonymous', 'GET', '/v1/definitions/active')).toMatchObject({
        status: 200,
        body: release.body,
      });
      expect((await subjectGenerations(search, prefix)).active).toBe(generation);
      expect(await readSubjectIndexUuid(search, prefix, generation)).toBe(incarnation);
      const wireEvidence = wire.snapshot();
      expect(wireEvidence).toEqual({
        ...intactWire,
        actions: [...originalWire, { op: 'index', version: String(first._version), intent, disposition: 'forwarded' }],
      });
      wire.stop();
      await retainSubjectPublicationReceipt({
        version: 1,
        fixture: readyBeforeSend ? 'installed-subject-ready-before-send' : 'installed-subject-unclaimed-rejection',
        release: release.body,
        generation,
        wire: wireEvidence,
        ...(parkedEvidence && { beforeClaimGrant: parkedEvidence }),
        interruption: {
          kind: scenario,
          book: book.id,
          originalWorkerPid: pid,
          replacementWorkerPid: nextPid,
          predecessor: before,
          originalTransaction: original.writer_transaction_id,
          originalIntent: original.relay_intent,
          originalVersion: String(action.version),
          cancellationTransaction: fresh.settled_transaction_id,
          cancellationPosition: fresh.settled_position,
        },
        termsSuccessor: {
          event: successor.event,
          requestBracketMs: successor.requestBracketMs,
          freshWriterTransaction: fresh.writer_transaction_id,
          physicalVersion: String(first._version),
          intent,
          settlement,
          checkpoint: covered,
          publicVisibility,
        },
      });
      return;
    }
    const beforeEngine = scenario === 'claimed retry';
    const wire = proxy.observeBulkWire(bulk);
    if (beforeEngine) {
      disarmRejection = proxy.rejectBulkRequestOnce(bulk);
      interruptedWire = proxy.barrier({ ...bulk, phase: 'request', repeat: true });
    } else interruptedWire = proxy.barrier({ ...bulk, phase: 'response' });
    await driver.indexing('running');
    await reached(interruptedWire, 'Original Subject worker did not reach its interruption boundary');
    let wireDisconnected = false;
    void interruptedWire.disconnected.then(() => {
      wireDisconnected = true;
    });

    // Repeated attempts to prove the old dispatch stay gated while the other home runs.
    const proofBoundary = {
      phase: 'request',
      method: 'POST',
      path: `/${index}/_search?allow_partial_search_results=false`,
      repeat: true,
    } as const;
    proof = proxy.barrier(proofBoundary);
    const original = await writer(book);
    expect(original).toMatchObject({
      incarnation,
      owner_epoch: published.epoch,
      writer_token: expect.any(String),
      writer_transaction_id: expect.any(String),
      dispatch_state: 'dispatched',
      relay_receipt: null,
      relay_rejected_action: beforeEngine ? expect.any(String) : null,
      settled_transaction_id: null,
      visible_transaction_id: null,
    });
    if (!original) throw new Error('The interrupted Book lacks native writer custody');
    const hitsAtCut = await visible(book);
    expect(hitsAtCut).toHaveLength(beforeEngine ? 0 : 1);
    let hit = hitsAtCut[0];
    const originalAction = beforeEngine
      ? decodeSubjectRelayRetry(original.relay_rejected_action!)
      : { op: 'index' as const, id: book.id, version: BigInt(hit!._version), document: hit!._source };
    expect(originalAction).toMatchObject({ id: book.id, document: { id: book.id, names: [book.title] } });
    const originalWireAction = {
      op: 'index',
      version: String(originalAction.version),
      intent: subjectRelayIntent(originalAction),
    } as const;
    expect(original.relay_intent).toBe(originalWireAction.intent);
    const rejectedOriginal = { ...originalWireAction, disposition: 'rejected' } as const;
    const pendingOriginal = { ...originalWireAction, disposition: 'pending' } as const;
    const forwardedOriginal = { ...originalWireAction, disposition: 'forwarded' } as const;
    const interruptionWire = wire.snapshot();
    expect(interruptionWire).toEqual({
      ...intactWire,
      actions: beforeEngine ? [rejectedOriginal, pendingOriginal] : [forwardedOriginal],
    });
    expect(await checkpoint(book.home)).toEqual(before);

    const interruptedSchedule = await capturedSchedule(managed);
    const interruptedClaim = lastClaim(interruptedSchedule.events, consumer, book.home);
    if (!interruptedClaim) throw new Error('Original worker did not record the Subject transport claim');
    expect(BigInt(interruptedClaim.through)).toBeGreaterThanOrEqual(BigInt(published.position));
    expect(
      interruptedSchedule.events.some(
        (event) =>
          event.kind === 'scan' &&
          event.consumer === consumer &&
          event.session === interruptedClaim.session &&
          event.sequence < interruptedClaim.sequence &&
          event.homes.some(({ partition, through }) => partition === book.home && through === interruptedClaim.through),
      ),
    ).toBe(true);
    const interruptedRelease = releasedClaim(interruptedSchedule.events, interruptedClaim);
    expect(interruptedRelease).toMatchObject({ outcome: 'parked' });
    if (beforeEngine) {
      expect(
        interruptedSchedule.events.some(
          (event) =>
            event.kind === 'release' &&
            event.consumer === consumer &&
            event.session === interruptedClaim.session &&
            event.partition === book.home &&
            event.sequence < interruptedClaim.sequence &&
            event.outcome === 'failed',
        ),
      ).toBe(true);
      replayResponse = proxy.barrier({ ...bulk, phase: 'response' });
    } else nextSend = proxy.barrier({ ...bulk, phase: 'request' });
    expect(wireDisconnected).toBe(false);
    const replacement = await managed.restartWorker({ interrupt: true });
    expect(replacement.interruptedWorker).toEqual({ pid, signal: 'SIGKILL' });
    const nextPid = replacement.resources.filter((item) => item.kind === 'worker_process').at(-1)?.pid;
    if (!nextPid || nextPid === pid) throw new Error('The installed Subject worker was not replaced');

    // Discard any older parked proof requests before accepting the replacement gate's receipt.
    const replacementProof = proxy.barrier(proofBoundary);
    proof.discard();
    proof = replacementProof;
    let replacementProofDisconnected = false;
    void replacementProof.disconnected.then(() => {
      replacementProofDisconnected = true;
    });
    expect(await writer(book)).toEqual(original);
    expect(await visible(book)).toEqual(hitsAtCut);
    expect(await checkpoint(book.home)).toEqual(before);

    await reached(proof, 'Replacement Subject worker did not reach the original dispatch proof');
    const recoveringSchedule = await capturedSchedule(managed);
    const recoveringClaim = lastClaim(recoveringSchedule.events, consumer, book.home);
    if (!recoveringClaim) throw new Error('Replacement worker did not record the Subject recovery claim');
    expect(recoveringClaim.session).not.toBe(interruptedClaim.session);
    const successor = beforeEngine ? undefined : await revise(book, published);
    const independent = await publishInAnotherHome(driver, book.home);
    const independentBirth = await birth(independent);
    const independentBirthPosition = BigInt(independentBirth.position);
    const independentDeadline = Date.now() + 60_000;
    const independentCheckpoint = await observeCheckpoint(
      independent.home,
      independentBirth,
      independentDeadline,
      'The independent Subject home did not complete while original dispatch proof was held',
    );
    const independentSettlement = await observeSettled(independent, independentBirth);
    let originalNegativeReadStartedAtMs = performance.now();
    expect(await writer(book)).toEqual(original);
    expect(await checkpoint(book.home)).toEqual(before);
    expect(await visible(book)).toEqual(hitsAtCut);
    const independentSchedule = await eventually(
      independentDeadline,
      'Replacement worker did not record a completed grant for the independent Subject home',
      () => capturedSchedule(managed),
      ({ events }) =>
        observedReadGrant(events, consumer, independent.home, recoveringSchedule.sampledAtMs, independentBirthPosition),
    );
    // A repeating gate can outlast its original request. Preserve the durable frontier
    // comparison while censoring any worker-clock overlap after that request closed.
    const independentGrant = replacementProofDisconnected
      ? undefined
      : observeIndependentSubjectGrant(independentSchedule, recoveringClaim, recoveringSchedule.sampledAtMs, {
          home: independent.home,
          birthPosition: independentBirthPosition,
        });
    const cohortScope = {
      runId: database.name,
      workload: 'installed-subject-three-book-fault',
      release: bundledDigest,
      consumer,
      incarnation,
      index,
    };
    const cohortOrigins = (
      [
        [normal, normalBirth],
        [book, published],
        [independent, independentBirth],
      ] as const
    ).map(([{ id, home }, birth]) => ({ id, home, epoch: birth.epoch, birth }));
    const readCohortCut = async (deadline: number, detail: string) => {
      const cut = await eventually(
        deadline,
        detail,
        () => captureSubjectCohortCut(native, search, cohortScope, cohortOrigins),
        (observed) => observed !== undefined,
      );
      if (!cut) throw new Error(detail);
      expect(cut.books.map(({ id, home, epoch, birth }) => ({ id, home, epoch, birth }))).toEqual(cohortOrigins);
      return cut;
    };
    const cohortFrontiers = ({ books }: Awaited<ReturnType<typeof readCohortCut>>) =>
      books.map(({ checkpoint, settlement }) => ({ covered: checkpoint !== null, settled: settlement !== null }));
    const coveredAndSettled = { covered: true, settled: true };
    const firstCohortCut = await readCohortCut(independentDeadline, 'The held Subject cohort cut was unavailable');
    expect(cohortFrontiers(firstCohortCut)).toEqual([
      coveredAndSettled,
      { covered: false, settled: false },
      coveredAndSettled,
    ]);

    if (beforeEngine) {
      interruptedWire.discard();
      await expect(search.request('GET', `/${index}/_doc/${book.id}`)).rejects.toMatchObject({
        status: 404,
        body: { _index: index, _id: book.id, found: false },
      });
    }
    proof.release();
    if (replayResponse) {
      await reached(replayResponse, 'Replacement Subject worker did not replay the retained index action');
      nextSend = proxy.barrier({ ...bulk, phase: 'request' });
      const replayed = await visible(book);
      expect(replayed).toHaveLength(1);
      hit = replayed[0];
      expect(hit).toMatchObject({
        _index: index,
        _id: book.id,
        _version: Number(originalAction.version),
      });
      expect(hit?._source).toEqual(originalAction.document);
      originalNegativeReadStartedAtMs = performance.now();
      expect(await writer(book)).toEqual(original);
      expect(await checkpoint(book.home)).toEqual(before);
      replayResponse.release();
    }
    if (!hit || !nextSend) throw new Error('Missing the original physical Subject effect or successor barrier');
    expect(hit).toMatchObject({ _index: index, _id: book.id, _source: { id: book.id, names: [book.title] } });
    expect(Number.isSafeInteger(hit._version)).toBe(true);
    await reached(nextSend, 'Replacement Subject worker did not resume the current Source batch');
    if (successor) successorResponse = proxy.barrier({ ...bulk, phase: 'response' });
    const recovered = await writer(book);
    expect(recovered).toMatchObject({
      incarnation,
      owner_epoch: published.epoch,
      writer_token: expect.any(String),
      writer_transaction_id: expect.any(String),
      dispatch_state: 'dispatched',
      relay_receipt: null,
      relay_rejected_action: null,
      source_position: String(hit._version),
      settled_transaction_id: expect.any(String),
    });
    expect(recovered!.visible_transaction_id).toBe(recovered!.settled_transaction_id);
    expect(recovered!.writer_token).not.toBe(original!.writer_token);
    expect(recovered!.writer_transaction_id).not.toBe(original!.writer_transaction_id);
    expect(BigInt(recovered!.writer_position!)).toBeGreaterThan(BigInt(original!.writer_position!));
    if (successor) expect(BigInt(recovered!.writer_position!)).toBeGreaterThan(BigInt(successor.event.position));
    const recoveredOriginal = beforeEngine
      ? [rejectedOriginal, { ...originalWireAction, disposition: 'discarded' } as const, forwardedOriginal]
      : [forwardedOriginal];
    const atFreshDispatch = wire.snapshot();
    const freshAction = atFreshDispatch.actions.at(-1);
    if (!freshAction?.version || !recovered!.relay_intent)
      throw new Error('The fresh Subject dispatch lacks an observed version or durable intent');
    const freshWireAction = { op: 'index', version: freshAction.version, intent: recovered!.relay_intent } as const;
    expect(BigInt(freshWireAction.version)).toBeGreaterThan(originalAction.version);
    expect(atFreshDispatch).toEqual({
      ...intactWire,
      actions: [...recoveredOriginal, { ...freshWireAction, disposition: 'pending' }],
    });
    let latestPendingCheckpoint = await readCheckpoint(book.home);
    expect(latestPendingCheckpoint.point).toEqual(before);
    expect(await visible(book)).toEqual([hit]);
    const originalSettlement = settlementEvidence(book, recovered!, hit._version, originalNegativeReadStartedAtMs);

    interruptedWire.release();
    nextSend.release();
    let firstSuccessor: { timing: 'first-observed'; atMs: number; physicalVersion: string; intent: string } | undefined;
    let successorNegativeReadStartedAtMs: number | undefined;
    if (successorResponse && successor) {
      await reached(successorResponse, 'The revised Subject bulk did not produce its first physical effect');
      const hits = await visible(book);
      expect(hits).toHaveLength(1);
      const first = hits[0]!;
      expect(first).toMatchObject({
        _index: index,
        _id: book.id,
        _source: { id: book.id, names: [successor.title] },
      });
      expect(first._version).toBeGreaterThan(hit._version);
      const intent = subjectRelayIntent({
        op: 'index',
        id: book.id,
        version: BigInt(first._version),
        document: first._source,
      });
      expect(recovered!.relay_intent).toBe(intent);
      successorNegativeReadStartedAtMs = performance.now();
      expect(await writer(book)).toEqual(recovered);
      latestPendingCheckpoint = await readCheckpoint(book.home);
      expect(latestPendingCheckpoint.point).toEqual(before);
      firstSuccessor = {
        timing: 'first-observed',
        atMs: performance.now(),
        physicalVersion: String(first._version),
        intent,
      };
      successorResponse.release();
    }
    const deadline = Date.now() + 60_000;
    const pendingCheckpoint = { anchor: checkpointAnchor, latest: latestPendingCheckpoint };
    const recoveredCheckpoint = await observeCheckpoint(
      book.home,
      published,
      deadline,
      'Recovered Subject checkpoint did not cover the Book birth',
      pendingCheckpoint,
    );
    const successorCheckpoint = successor
      ? await observeCheckpoint(
          book.home,
          successor.event,
          deadline,
          'The Subject checkpoint did not cover the terms revision',
          pendingCheckpoint,
        )
      : undefined;
    const settled = await writer(book);
    expect(settled).toMatchObject({
      incarnation,
      owner_epoch: published.epoch,
      writer_token: null,
      dispatch_state: 'settled',
      relay_receipt: null,
      relay_rejected_action: null,
    });
    expect(settled!.visible_transaction_id).toBe(settled!.settled_transaction_id);
    expect(settled!.visible_position).toBe(settled!.settled_position);
    expect(BigInt(settled!.visible_position!)).toBeGreaterThan(BigInt(settled!.source_position!));
    expect(BigInt(settled!.source_position!)).toBeGreaterThanOrEqual(BigInt(settled!.writer_position!));
    const current = await visible(book);
    expect(current).toHaveLength(1);
    expect(current[0]!._version).toBe(Number(settled!.source_position));
    expect(current[0]!._version).toBeGreaterThan(hit._version);
    const currentBook = successor ?? book;
    expect(current[0]).toMatchObject({
      _index: index,
      _id: book.id,
      _source: { id: book.id, names: [currentBook.title] },
    });
    if (successor) {
      expect(firstSuccessor).toBeDefined();
      expect(BigInt(settled!.source_position!)).toBeGreaterThanOrEqual(BigInt(successor.event.position));
      expect(current[0]!._version).toBeGreaterThanOrEqual(Number(firstSuccessor!.physicalVersion));
    } else {
      expect(settled!.writer_transaction_id).toBe(recovered!.writer_transaction_id);
      expect(settled!.writer_position).toBe(recovered!.writer_position);
      expect(recovered!.relay_intent).toBe(
        subjectRelayIntent({
          op: 'index',
          id: book.id,
          version: BigInt(current[0]!._version),
          document: current[0]!._source,
        }),
      );
    }
    const successorSettlement = successor
      ? settlementEvidence(book, settled!, current[0]!._version, successorNegativeReadStartedAtMs)
      : undefined;
    await publiclyVisible(driver, currentBook, deadline);
    const publicVisibility = { timing: 'first-observed', atMs: performance.now() };
    await publiclyVisible(driver, independent, deadline);
    const replacementSchedule = await eventually(
      deadline,
      'Replacement worker did not record a completed grant for the recovered Subject home',
      () => capturedSchedule(managed),
      ({ events }) => observedReadGrant(events, consumer, book.home, independentSchedule.sampledAtMs),
    );
    const lastCohortCut = await readCohortCut(deadline, 'The recovered Subject cohort cut was unavailable');
    expect(cohortFrontiers(lastCohortCut)).toEqual([coveredAndSettled, coveredAndSettled, coveredAndSettled]);
    expect(lastCohortCut.books[1]?.settlement).toMatchObject({
      physicalVersion: String(current[0]!._version),
      visibleTransactionId: settled!.visible_transaction_id,
    });
    expect(lastCohortCut.readBracketMs[0]).toBeGreaterThan(firstCohortCut.readBracketMs[1]);
    expect(lastCohortCut.resetRevision).toBe(firstCohortCut.resetRevision);
    expect((await driver.request('anonymous', 'GET', '/v1/definitions/active')).body).toEqual(release.body);
    expect((await subjectGenerations(search, prefix)).active).toBe(generation);
    expect(await readSubjectIndexUuid(search, prefix, generation)).toBe(incarnation);

    const terminalWire = await eventually(
      deadline,
      'Subject bulk observations were still pending',
      async () => wire.snapshot(),
      ({ pendingRequests, actions }) =>
        pendingRequests === 0 && actions.every(({ disposition }) => disposition !== 'pending'),
    );
    expect(terminalWire).toMatchObject(intactWire);
    const expectedWire = [...recoveredOriginal, { ...freshWireAction, disposition: 'forwarded' } as const];
    expect(terminalWire.actions.slice(0, expectedWire.length)).toEqual(expectedWire);
    // A later turn may legitimately project a newer version of the terms revision.
    for (const action of terminalWire.actions.slice(expectedWire.length)) {
      expect(successor).toBeDefined();
      expect(action).toMatchObject({
        op: 'index',
        disposition: 'forwarded',
        version: expect.any(String),
        intent: expect.any(String),
      });
      expect(BigInt(action.version!)).toBeGreaterThan(BigInt(freshWireAction.version));
    }
    wire.stop();

    const scope = { consumer, incarnation };
    const bookEvidence = (
      { id, home, enqueueBracketMs }: Awaited<ReturnType<typeof publishBook>>,
      birth: Birth,
      checkpoint: Awaited<ReturnType<typeof observeCheckpoint>>,
      settlement: ReturnType<typeof settlementEvidence>,
    ) => ({ id, home, enqueueBracketMs, birth, checkpoint, settlement });
    const scheduleEvidence = (workerPid: number, snapshot: Awaited<ReturnType<typeof capturedSchedule>>) => ({
      clock: 'worker-monotonic',
      workerPid,
      dropped: snapshot.dropped,
      projectionProgress: snapshot.projections ?? null,
      ordinarySubjectQueue: {
        ...scope,
        intervalMs: [0, snapshot.sampledAtMs],
        books: [],
        scheduleObservations: snapshot.events,
      },
    });
    await retainSubjectPublicationReceipt({
      version: 1,
      fixture: 'installed-subject-recovery',
      release: release.body,
      generation,
      wire: { interruption: interruptionWire, beforeFreshHandoff: atFreshDispatch, terminal: terminalWire },
      interruption: {
        kind: scenario,
        book: book.id,
        engineHadOriginalAtCut: hitsAtCut.length === 1,
        originalRelayRelease: interruptedRelease,
        predecessor: before,
        originalTransaction: original!.writer_transaction_id,
        originalIntent: original!.relay_intent,
        originalVersion: String(hit._version),
        currentVersion: String(current[0]!._version),
      },
      ...(successor && {
        termsSuccessor: {
          book: book.id,
          home: book.home,
          title: successor.title,
          revision: successor.revision,
          requestBracketMs: successor.requestBracketMs,
          event: successor.event,
          firstPhysical: firstSuccessor,
          settlement: successorSettlement,
          checkpoint: successorCheckpoint,
          publicVisibility,
        },
      }),
      'installed-book-observations': {
        clock: 'fixture-monotonic',
        ordinarySubjectCohort: { mode: 'fault-injection', cuts: [firstCohortCut, lastCohortCut] },
        ordinarySubjectQueue: {
          ...scope,
          intervalMs: [fixtureStartedAtMs, performance.now()],
          books: [
            bookEvidence(normal, normalBirth, normalCheckpoint, normalSettlement),
            bookEvidence(book, published, recoveredCheckpoint, originalSettlement),
            bookEvidence(independent, independentBirth, independentCheckpoint, independentSettlement),
          ],
        },
      },
      'interrupted-subject-schedule': scheduleEvidence(pid, interruptedSchedule),
      'replacement-subject-schedule': {
        ...scheduleEvidence(nextPid, replacementSchedule),
        independentGrantWhileProofHeld: independentGrant ?? null,
      },
    });
  } finally {
    disarmRejection?.();
    if (scenario === 'claimed retry') interruptedWire?.discard();
    else interruptedWire?.release();
    proof?.discard();
    replayResponse?.release();
    nextSend?.release();
    successorResponse?.release();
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
}
