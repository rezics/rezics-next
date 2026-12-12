import { afterAll, expect, test } from 'bun:test';
import pg from 'pg';
import { createPool, withoutQueryAccounting, withQueryAccounting } from '../src/database/pool.ts';
import { createRelayDiscovery } from '../src/events/relay-discovery.ts';
import { projectBatch, type ProjectionTrace } from '../src/events/log.ts';
import { withScheduledRelay } from '../src/events/scheduled-checkpoints.ts';
import { SEARCH_IDENTITY_WRITER_CHANGED } from '../src/search/identity-epoch-participant-events.ts';
import { createBookBirthAdmission, type BookBirthWrite } from '../src/search/discovery-book-dispatch.ts';
import { awaitRelayTransport } from '../src/events/relay-transport.ts';
import { startRelays, type Relay, type RelayScheduleObservation } from '../src/events/relays.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(databaseUrl);
const admin = new pg.Pool({ connectionString: databaseUrl, max: 4 });
afterAll(async () => {
  await pool.end();
  await admin.end();
});

const CREATED = 'com.rezics.subject.created.v1';
const freshConsumer = () => `test_${crypto.randomUUID().replaceAll('-', '')}`;

/** Appends one envelope as the fence does. */
async function append(partition: number, type: string | null = CREATED): Promise<bigint> {
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    const position = await appendInTransaction(client, partition, type);
    await client.query('COMMIT');
    return position;
  } finally {
    client.release();
  }
}

async function appendInTransaction(
  client: pg.PoolClient,
  partition: number,
  type: string | null = CREATED,
): Promise<bigint> {
  const { rows } = await client.query<{ epoch: number; position: string }>(
    'UPDATE core.partition SET position = position + 1 WHERE partition_no = $1 RETURNING epoch, position::text',
    [partition],
  );
  const { epoch, position } = rows[0]!;
  if (type !== null) {
    const id = type === CREATED ? crypto.randomUUID() : null;
    await client.query(
      `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
         VALUES ($1, $2, 0, 1, $3, $4, $5, $6, $7)`,
      [partition, position, epoch, Bun.randomUUIDv7(), type, id, JSON.stringify(id ? { id } : {})],
    );
  }
  return BigInt(position);
}

/** A consumer that starts at every partition's head, so only envelopes appended later are ahead of it. */
async function consumerAtHead(): Promise<string> {
  const consumer = freshConsumer();
  await admin.query(
    `INSERT INTO core.consumer_checkpoint (partition_no, consumer, epoch, position)
     SELECT partition_no, $1, CASE WHEN position = 0 THEN NULL ELSE epoch END, position FROM core.partition`,
    [consumer],
  );
  return consumer;
}

async function checkpoint(consumer: string, partition: number): Promise<string | undefined> {
  const { rows } = await admin.query<{ position: string }>(
    'SELECT position::text FROM core.consumer_checkpoint WHERE consumer = $1 AND partition_no = $2',
    [consumer, partition],
  );
  return rows[0]?.position;
}

test('projectBatch reads an affected suffix without a transaction wrapper', async () => {
  const partition = 977;
  const consumer = await consumerAtHead();
  const position = await append(partition);
  const statements: string[] = [];
  const result = await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, _operands, dispatch) {
        statements.push(sql);
        return dispatch();
      },
    },
    () =>
      projectBatch(pool, {
        consumer,
        partition,
        noEffects: () => false,
        async apply(envelopes) {
          expect(envelopes.map((envelope) => envelope.position)).toEqual([position]);
          expect(await checkpoint(consumer, partition)).toBe(String(position - 1n));
        },
      }),
  );
  expect(result).toEqual({ status: 'read', envelopes: 1, position });
  expect(await checkpoint(consumer, partition)).toBe(String(position));
  expect(statements.filter((text) => /^(?:BEGIN|COMMIT|ROLLBACK)\b/i.test(text))).toEqual([]);
});

test('the projection checkpoint covers only the applied prefix before paused work', async () => {
  const partition = 979;
  const consumer = await consumerAtHead();
  const first = await append(partition);
  const second = await append(partition, SEARCH_IDENTITY_WRITER_CHANGED);
  const third = await append(partition);
  const options = { consumer, partition, checkpointMaintenanceEvent: SEARCH_IDENTITY_WRITER_CHANGED };
  expect(await projectBatch(pool, { ...options, apply: async () => ({ appliedEnvelopes: 0 }) })).toEqual({
    status: 'busy',
  });
  expect(await checkpoint(consumer, partition)).toBe(String(first - 1n));
  expect(
    await projectBatch(pool, {
      ...options,
      async apply(envelopes) {
        expect(envelopes.map(({ position }) => position)).toEqual([first, second, third]);
        return { appliedEnvelopes: 1 };
      },
    }),
  ).toEqual({ status: 'read', envelopes: 1, position: first });
  expect(await checkpoint(consumer, partition)).toBe(String(first));
  expect(
    await projectBatch(pool, {
      ...options,
      async apply(envelopes) {
        expect(envelopes.map(({ position }) => position)).toEqual([second, third]);
      },
    }),
  ).toEqual({ status: 'read', envelopes: 2, position: third });
});

test('the applied relay checkpoint includes only a contiguous bounded tail of its writer markers', async () => {
  const marker = SEARCH_IDENTITY_WRITER_CHANGED;
  const cases = [
    { events: [marker, marker, marker, marker], covered: 4 },
    { events: [marker, CREATED, marker, marker], covered: 1 },
    { events: [marker, null, marker, marker], covered: 1 },
    { events: [marker, marker, marker, marker], limit: 2, covered: 1 },
    { events: [marker, marker, marker, marker], fail: true, covered: -1 },
  ];
  for (const [index, fixture] of cases.entries()) {
    const partition = 970 + index;
    const consumer = await consumerAtHead();
    const applied = await append(partition);
    const trace: ProjectionTrace[] = [];
    const run = withScheduledRelay(pool, () =>
      projectBatch(pool, {
        consumer,
        partition,
        envelopes: fixture.limit ?? 64,
        checkpointMaintenanceEvent: marker,
        trace: (event) => trace.push(event),
        async apply(envelopes) {
          expect(envelopes.map(({ position }) => position)).toEqual([applied]);
          for (const type of fixture.events) await append(partition, type);
          if (fixture.fail) throw new Error('Lost bulk acknowledgement');
        },
      }),
    );
    const expected = applied + BigInt(fixture.covered);
    if (fixture.fail) {
      await expect(run).rejects.toThrow('Lost bulk acknowledgement');
    } else {
      expect(await run).toEqual({ status: 'read', envelopes: 1 + fixture.covered, position: expected });
      expect(trace.at(-1)).toEqual({ phase: 'checkpoint_advanced', committedThrough: String(expected) });
    }
    expect(await checkpoint(consumer, partition)).toBe(String(expected));
  }
});

test('projectBatch skips an unaffected suffix when its checkpoint was superseded', async () => {
  const partition = 978;
  const consumer = await consumerAtHead();
  await append(partition);
  const latest = await append(partition);
  const peer = createPool(databaseUrl!, { max: 1 });
  const options = {
    consumer,
    partition,
    noEffects: () => true,
    async apply() {
      throw new Error('An unaffected suffix must never be applied');
    },
  };
  try {
    let raced = false;
    const result = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _operands, dispatch) {
          if (!raced && sql.includes('FOR NO KEY UPDATE OF checkpoint SKIP LOCKED')) {
            raced = true;
            const committed = await withoutQueryAccounting(() => projectBatch(peer, options));
            expect(committed).toEqual({ status: 'read', envelopes: 2, position: latest });
          }
          return dispatch();
        },
      },
      () => projectBatch(pool, { ...options, envelopes: 1 }),
    );
    expect(raced).toBe(true);
    expect(result).toEqual({ status: 'busy' });
    expect(await checkpoint(consumer, partition)).toBe(String(latest));
  } finally {
    await peer.end();
  }
});

async function until(condition: () => boolean | Promise<boolean>, ms = 30_000): Promise<void> {
  const deadline = performance.now() + ms;
  while (!(await condition())) {
    if (performance.now() > deadline) throw new Error('condition not reached');
    await Bun.sleep(10);
  }
}

/** Records the first run that applies envelopes in each of `watched`. */
function recording(consumer: string, watched: ReadonlySet<number>, order: number[]): Relay {
  return {
    consumer,
    run: (partition) =>
      projectBatch(pool, {
        consumer,
        partition,
        apply: async (envelopes) => {
          if (envelopes.length > 0 && watched.has(partition) && !order.includes(partition)) order.push(partition);
        },
      }),
  };
}

test('discovery rechecks pending homes and recovers a covered checkpoint after rewind or deletion', async () => {
  const home = 975;
  await append(home);
  const consumer = await consumerAtHead();
  const scan = createRelayDiscovery(pool);
  const pending = async () => (await scan([consumer])).get(consumer)!.map((row) => row.partition_no);
  expect(await pending()).toEqual([]);
  await append(home);
  expect(await pending()).toEqual([home]);
  expect(await pending()).toEqual([home]);
  const catchUp = () =>
    admin.query(
      `UPDATE core.consumer_checkpoint c SET position=p.position,epoch=p.epoch FROM core.partition p
     WHERE (c.partition_no,c.consumer)=(p.partition_no,$1) AND p.partition_no=$2`,
      [consumer, home],
    );
  await catchUp();
  expect(await pending()).toEqual([]);
  await admin.query('UPDATE core.consumer_checkpoint SET position=0,epoch=NULL WHERE consumer=$1 AND partition_no=$2', [
    consumer,
    home,
  ]);
  expect(await pending()).toEqual([home]);
  await catchUp();
  expect(await pending()).toEqual([]);
  await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2', [consumer, home]);
  expect(await pending()).toEqual([home]);
});

test('discovery observes a late lower transaction ID and ignores a rolled back write', async () => {
  const lateHome = 974;
  const immediateHome = 976;
  const consumer = await consumerAtHead();
  const scan = createRelayDiscovery(pool);
  const pending = async () => (await scan([consumer])).get(consumer)!.map((row) => row.partition_no);
  const writer = await admin.connect();
  try {
    await writer.query('BEGIN');
    await writer.query('SELECT pg_current_xact_id()');
    await writer.query('SAVEPOINT append_event');
    await appendInTransaction(writer, lateHome);
    expect(await pending()).toEqual([]);
    await append(immediateHome);
    expect(await pending()).toEqual([immediateHome]);
    await writer.query('COMMIT');
    expect((await pending()).sort()).toEqual([lateHome, immediateHome]);
    await writer.query('BEGIN');
    await appendInTransaction(writer, lateHome - 1);
    await writer.query('ROLLBACK');
    expect((await pending()).sort()).toEqual([lateHome, immediateHome]);
  } finally {
    await writer.query('ROLLBACK');
    writer.release();
  }
});

test('a relay starts the partition with the oldest pending envelope first, not the lowest partition number', async () => {
  const consumer = await consumerAtHead();
  const base = 3200 + Math.floor(Math.random() * 800);
  // Appended from the highest partition number down, so number order is the reverse of age order.
  const appended = [base + 30, base + 20, base + 10, base];
  for (const partition of appended) {
    await append(partition);
    await Bun.sleep(5);
  }
  const order: number[] = [];
  const relays = startRelays(pool, [recording(consumer, new Set(appended), order)], { intervalMs: 1, concurrency: 1 });
  try {
    await until(() => order.length === appended.length);
  } finally {
    await relays.stop();
  }
  expect(order).toEqual(appended);
});

test('a newer envelope in a low partition waits behind older pending envelopes when every slot is busy', async () => {
  const consumer = await consumerAtHead();
  const base = 3200 + Math.floor(Math.random() * 800);
  const older = [base + 45, base + 35, base + 25];
  const newer = base + 5;
  for (const partition of older) {
    await append(partition);
    await Bun.sleep(5);
  }
  await append(newer);
  const order: number[] = [];
  const relays = startRelays(pool, [recording(consumer, new Set([...older, newer]), order)], {
    intervalMs: 1,
    concurrency: 1,
  });
  try {
    await until(() => order.length === older.length + 1);
  } finally {
    await relays.stop();
  }
  expect(order.at(-1)).toBe(newer);
  expect(order.slice(0, older.length)).toEqual(older);
});

test('refreshing read demand gives a waiting home its turn before repeating a busy home', async () => {
  const consumer = await consumerAtHead();
  const homes = [3100, 3101].map((partition_no) => ({ partition_no, position: 1n }));
  const release = Promise.withResolvers<void>();
  const order: number[] = [];
  let scans = 0;
  const relay = startRelays(
    pool,
    [
      {
        consumer,
        async scanPriority() {
          scans++;
          return homes;
        },
        async run(partition) {
          order.push(partition);
          await release.promise;
          return { status: 'busy' };
        },
      },
    ],
    { intervalMs: 1, concurrency: 1 },
  );
  try {
    // The first batch still owns the only slot through two complete refreshes.
    await until(() => scans >= 3);
    release.resolve();
    await until(() => order.length >= 2);
    expect(order.slice(0, 2)).toEqual([3100, 3101]);
  } finally {
    release.resolve();
    await relay.stop();
  }
});

test('a Discovery bulk waiting peer returns its grant without advancing either home', async () => {
  const [leaderHome, peerHome, independentHome] = [928, 929, 930] as const;
  const workers = createPool(databaseUrl, { max: 3 });
  const consumer = await consumerAtHead();
  const leaderPosition = await append(leaderHome);
  const peerPosition = await append(peerHome);
  const independentConsumer = await consumerAtHead();
  const bothReady = Promise.withResolvers<void>();
  const leaderDispatched = Promise.withResolvers<void>();
  const releaseDispatch = Promise.withResolvers<void>();
  const observed: RelayScheduleObservation[] = [];
  let dispatchEntered = false;
  const admit = createBookBirthAdmission(
    async (writes) => {
      expect(writes.map(({ home }) => home)).toEqual([leaderHome, peerHome]);
      dispatchEntered = true;
      await releaseDispatch.promise;
      return [
        { status: 'fulfilled', value: 'covered' },
        { status: 'rejected', reason: new Error('Refused Discovery item') },
      ];
    },
    (result) => awaitRelayTransport(workers, () => result),
  );
  const members = new Map<number, ReturnType<typeof admit>>([leaderHome, peerHome].map((home) => [home, admit(home)]));
  let prepared = 0;
  let refused = false;
  const group = startRelays(
    workers,
    [
      {
        consumer,
        async run(partition) {
          const member = members.get(partition);
          if (!member || (partition === peerHome && refused)) return { status: 'busy' };
          try {
            return await projectBatch(workers, {
              consumer,
              partition,
              async apply() {
                if (++prepared === members.size) bothReady.resolve();
                await bothReady.promise;
                if (partition === peerHome) await leaderDispatched.promise;
                const id = crypto.randomUUID();
                const dispatched = member.dispatch({
                  action: { id } as BookBirthWrite['action'],
                  body: '',
                  intent: {
                    key: { route: partition * 16, id },
                    position: 1n,
                    rankFilter: { keywords: [], wordCount: [] },
                  },
                  async retain() {
                    return true;
                  },
                });
                if (partition === leaderHome) leaderDispatched.resolve();
                await dispatched;
              },
            });
          } catch (error) {
            if (partition !== peerHome || !(error instanceof Error) || error.message !== 'Refused Discovery item')
              throw error;
            refused = true;
            return { status: 'busy' };
          }
        },
      },
    ],
    { intervalMs: 5, concurrency: 2, maxTransportHomes: 2, observeSchedule: (edge) => observed.push(edge) },
  );
  let independent: ReturnType<typeof startRelays> | undefined;
  try {
    await until(() => dispatchEntered);
    const otherPosition = await append(independentHome);
    independent = startRelays(
      workers,
      [
        {
          consumer: independentConsumer,
          run: (partition) =>
            projectBatch(workers, {
              consumer: independentConsumer,
              partition,
              async apply() {},
            }),
        },
      ],
      { intervalMs: 5, concurrency: 1, maxTransportHomes: 1 },
    );
    await until(async () => (await checkpoint(independentConsumer, independentHome)) === String(otherPosition));
    expect(observed.filter((edge) => edge.kind === 'release' && edge.outcome === 'parked')).toMatchObject([
      { partition: peerHome },
    ]);
    expect(await checkpoint(consumer, leaderHome)).toBe(String(leaderPosition - 1n));
    expect(await checkpoint(consumer, peerHome)).toBe(String(peerPosition - 1n));
    releaseDispatch.resolve();
    await until(async () => refused && (await checkpoint(consumer, leaderHome)) === String(leaderPosition));
    expect(await checkpoint(consumer, peerHome)).toBe(String(peerPosition - 1n));
  } finally {
    bothReady.resolve();
    leaderDispatched.resolve();
    releaseDispatch.resolve();
    await Promise.all([group.stop(), independent?.stop()]);
    await workers.end();
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=ANY($1::text[])', [
      [consumer, independentConsumer],
    ]);
  }
});

test.each(['ordinary transport', 'visibility fallback'] as const)(
  'a visibility resumption lets %s finish and release its ordinary home during shutdown',
  async (mode) => {
    const consumer = await consumerAtHead();
    const [visibilityHome, otherHome, pendingHome] = [963, 964, 965] as const;
    const visibilityPosition = await append(visibilityHome);
    const otherPosition = await append(otherHome);
    const pendingPosition = await append(pendingHome);
    const refresh = Promise.withResolvers<void>();
    const other = Promise.withResolvers<void>();
    const refreshResponded = Promise.withResolvers<void>();
    const started: number[] = [];
    const completed: number[] = [];
    const observed: RelayScheduleObservation[] = [];
    const relay = startRelays(
      pool,
      [
        {
          consumer,
          run: (partition) =>
            projectBatch(pool, {
              consumer,
              partition,
              async apply() {
                started.push(partition);
                if (partition === visibilityHome) {
                  await awaitRelayTransport(
                    pool,
                    async () => {
                      await refresh.promise;
                      refreshResponded.resolve();
                    },
                    'visibility',
                  );
                } else if (partition === otherHome) {
                  await awaitRelayTransport(
                    pool,
                    () => other.promise,
                    mode === 'visibility fallback' ? 'visibility' : undefined,
                  );
                }
                completed.push(partition);
              },
            }),
        },
      ],
      {
        concurrency: 1,
        maxTransportHomes: 1,
        maxParkedVisibilityHomes: 1,
        intervalMs: 5,
        observeSchedule: (edge) => observed.push(edge),
      },
    );
    try {
      await until(() => observed.filter((edge) => edge.kind === 'release' && edge.outcome === 'parked').length === 2);
      expect(started).toEqual([visibilityHome, otherHome]);
      const laterVisibilityPosition = await append(visibilityHome);
      expect(laterVisibilityPosition).toBe(visibilityPosition + 1n);
      refresh.resolve();
      await refreshResponded.promise;
      expect(await checkpoint(consumer, visibilityHome)).toBe(String(visibilityPosition - 1n));
      expect(await checkpoint(consumer, otherHome)).toBe(String(otherPosition - 1n));
      expect(completed).toEqual([]);
      expect(started).toEqual([visibilityHome, otherHome]);

      const stopped = relay.stop();
      other.resolve();
      await until(() => completed.length === 2);
      await stopped;
      expect(completed).toEqual([otherHome, visibilityHome]);
      expect(await checkpoint(consumer, otherHome)).toBe(String(otherPosition));
      expect(await checkpoint(consumer, visibilityHome)).toBe(String(visibilityPosition));
      expect(await checkpoint(consumer, pendingHome)).toBe(String(pendingPosition - 1n));
      expect(started).toEqual([visibilityHome, otherHome]);
    } finally {
      refresh.resolve();
      other.resolve();
      await relay.stop();
      await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1', [consumer]);
    }
  },
);
