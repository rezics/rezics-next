import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { createKernel } from '../../src/http/kernel.ts';
import { createSemanticTitleInputsAdapter } from '../../src/semantic/adapters/title-inputs.ts';
import { openCollectionBarrier, readCollectionChanges } from '../../src/semantic/collection-changes.ts';
import { readCollectionTitlePoints } from '../../src/semantic/collection-title-points.ts';
import { readSubjectPageStates } from '../../src/semantic/public-subject-facts.ts';
import { slotId } from '../../src/semantic/slots.ts';
import readTitleInputs from '../../src/semantic/title-inputs-read.sql';
import readProvenance from '../../src/semantic/title-inputs-provenance-read.sql';
import { readLiveCopyLineage } from '../../src/access/live-copy-lineage.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createSemanticDriver, type SemanticOutcomeDriver } from './outcome-driver.ts';

let driver: SemanticOutcomeDriver;
const idempotency = () => ({ 'Idempotency-Key': `"${randomUUID()}"` });

beforeAll(async () => {
  driver = await createSemanticDriver(createKernel, { originalCapabilities: true });
});

afterEach(async () => {
  await driver?.fixtures.stopIdentityWorker();
}, 60_000);

afterAll(async () => {
  await driver?.close();
});

async function currentBasis(subjects: readonly string[] = []) {
  const observed = await createSemanticTitleInputsAdapter(driver.fixtures.pool).observe({
    subjects,
    deadline: Date.now() + 10_000,
  });
  if (observed.status !== 'current') throw new Error('Expected a current native Semantic title basis');
  return observed.basis;
}

async function createSubject(label: string): Promise<string> {
  const created = await driver.request(
    'editor',
    'POST',
    '/v1/subjects',
    { type: 'schema:Book', labels: { en: label } },
    idempotency(),
  );
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  return (created.body.subject as { id: string }).id;
}

async function currentTitle(subjectId: string) {
  const observed = await createSemanticTitleInputsAdapter(driver.fixtures.pool).observe({
    subjects: [subjectId],
    deadline: Date.now() + 10_000,
  });
  if (observed.status !== 'current') throw new Error('Expected current native Semantic title inputs');
  return observed;
}

async function titleClock(): Promise<Map<number, bigint>> {
  const result = await driver.fixtures.pool.query<{ partitionNo: number; revision: string }>(
    'SELECT partition_no AS "partitionNo", revision::text AS revision FROM semantic.title_input_home_revision',
  );
  return new Map(result.rows.map((row) => [row.partitionNo, BigInt(row.revision)]));
}

test('ordered Collection changes exclude rolled back writes and preserve a replacement beyond the barrier', async () => {
  const id = await createSubject('Mutation coverage');
  const route = routeOf(id)!;
  const pool = driver.fixtures.pool;
  const input = { pool, deadline: Date.now() + 10_000, charge() {} };
  const opening = await openCollectionBarrier(input);
  if (!opening.stamp) throw new Error('Expected an idle Collection barrier');
  const since = { ...input, statements: false, after: opening.stamp, limit: 101 };
  const writer = await pool.connect();
  const setVisibility = (visibility: string) =>
    writer.query(
      'UPDATE semantic.subject SET visibility=$3,security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2',
      [route, id, visibility],
    );
  try {
    await writer.query('BEGIN');
    expect((await setVisibility('hidden')).rowCount).toBe(1);
    expect(await openCollectionBarrier(input)).toEqual({ lineage: opening.lineage, stamp: null });
    await writer.query('ROLLBACK');
    expect((await readCollectionChanges(since)).changes.some((row) => row.id === id)).toBe(false);

    await setVisibility('hidden');
    expect(await readCollectionTitlePoints(pool, [id], input.deadline)).toEqual([{ kind: 'withheld' }]);
    const closing = await openCollectionBarrier(input);
    if (!closing.stamp) throw new Error('Expected a drained writer');
    await setVisibility('visible');
    expect(await readCollectionTitlePoints(pool, [id], input.deadline)).toEqual([
      { kind: 'visible', title: 'Mutation coverage' },
    ]);
    const result = await readCollectionChanges(since);
    expect(result.reset).toBe(false);
    expect(result.lineage).toBe(opening.lineage);
    const rows = result.changes.filter((row) => row.id === id);
    expect(rows).toHaveLength(1);
    expect(BigInt(rows[0]!.stamp)).toBeGreaterThan(BigInt(closing.stamp));

    expect(
      (await writer.query('DELETE FROM semantic.collection_change WHERE route=$1 AND subject_id=$2', [route, id]))
        .rowCount,
    ).toBe(1);
    expect((await readCollectionChanges(since)).reset).toBe(true);
  } finally {
    if (writer.getTransactionStatus() !== 'I') await writer.query('ROLLBACK');
    writer.release();
  }
});

test('a Collection cut survives a lost switch reply and drains while a newer writer remains active', async () => {
  const pool = driver.fixtures.pool;
  const input = { pool, deadline: Date.now() + 10_000, charge() {} };
  const opening = await openCollectionBarrier(input);
  if (!opening.stamp) throw new Error('Expected an idle Collection barrier');
  const stamp = async (client: PoolClient) => {
    const result = await client.query<{ stamp: string }>('SELECT semantic.collection_change_stamp()::text AS stamp');
    return BigInt(result.rows[0]!.stamp);
  };
  const first = await pool.connect();
  const next = await pool.connect();
  try {
    await first.query('BEGIN');
    const old = await stamp(first);
    await next.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    await next.query('SELECT pg_current_snapshot()');
    // Fail the whole opening statement after switching lanes. Its reply
    // cannot authorize a position, but the next writer must see the switch.
    await expect(
      pool.query(`DO $$ BEGIN
        IF semantic.collection_change_barrier() IS NOT NULL THEN RAISE EXCEPTION 'premature cut'; END IF;
        RAISE EXCEPTION 'abort after flip';
      END $$`),
    ).rejects.toThrow('abort after flip');
    const newer = await stamp(next);
    await first.query('SAVEPOINT child');
    expect(await stamp(first)).toBeGreaterThan(newer);
    await first.query('ROLLBACK TO child');
    expect((await openCollectionBarrier(input)).stamp).toBeNull();
    await first.query('COMMIT');

    const drained = await openCollectionBarrier(input);
    expect(drained.lineage).toBe(opening.lineage);
    if (!drained.stamp) throw new Error('The new writer prevented the previous cohort from draining');
    expect(BigInt(drained.stamp)).toBeGreaterThan(old);
    expect(BigInt(drained.stamp)).toBeLessThan(newer);
    expect((await openCollectionBarrier(input)).stamp).toBeNull();
    await next.query('COMMIT');
    const closed = await openCollectionBarrier(input);
    if (!closed.stamp) throw new Error('Expected the second cohort to drain');
    expect(BigInt(closed.stamp)).toBeGreaterThan(newer);
  } finally {
    for (const client of [first, next]) {
      if (client.getTransactionStatus() !== 'I') await client.query('ROLLBACK');
      client.release();
    }
  }
});

test('only a surviving base mark covers later child inserts at the same Collection key', async () => {
  const first = await createSubject('Base mark');
  const second = await createSubject('Moved mark');
  const pool = driver.fixtures.pool;
  const writer = await pool.connect();
  const input = { pool, deadline: Date.now() + 10_000, charge() {} };
  const key = (id: string) => [routeOf(id)!, id];
  const mark = async (id: string) => {
    const result = await writer.query<{ stamp: string; base: string }>(
      'SELECT stamp::text,base_stamp::text AS base FROM semantic.collection_change WHERE route=$1 AND subject_id=$2',
      key(id),
    );
    return result.rows[0]!;
  };
  const base = (id: string) => writer.query('INSERT INTO base_child VALUES ($1,$2)', key(id));
  const statement = () => writer.query('INSERT INTO statement_child VALUES ($1,$2)', key(first));
  try {
    await writer.query(`
      BEGIN;
      CREATE TEMP TABLE base_child (route integer, subject_id uuid) ON COMMIT DROP;
      CREATE TEMP TABLE statement_child (LIKE base_child) ON COMMIT DROP;
      CREATE TRIGGER mark_base AFTER INSERT OR UPDATE ON base_child
        FOR EACH ROW EXECUTE FUNCTION semantic.capture_collection_change('base');
      CREATE TRIGGER mark_statement AFTER INSERT ON statement_child
        FOR EACH ROW EXECUTE FUNCTION semantic.capture_collection_change('statement');
    `);
    const before = await mark(first);
    await writer.query('SAVEPOINT provisional');
    await base(first);
    expect((await openCollectionBarrier(input)).stamp).toBeNull();
    await writer.query('ROLLBACK TO provisional; RELEASE provisional');
    expect(await mark(first)).toEqual(before);
    const floor = (await openCollectionBarrier(input)).stamp;
    if (!floor) throw new Error('Rolled back child retained its shared lock');

    await statement();
    const narrow = await mark(first);
    expect(BigInt(narrow.stamp)).toBeGreaterThan(BigInt(floor));
    expect(narrow.base).toBe(before.base);
    await base(first);
    const parent = await mark(first);
    expect(BigInt(parent.base)).toBeGreaterThan(BigInt(narrow.stamp));
    expect(parent.stamp).toBe(parent.base);

    await writer.query('SAVEPOINT child');
    await statement();
    expect(await mark(first)).toEqual(parent);
    const clock = await writer.query("SELECT currval('semantic.collection_change_clock')::text AS stamp");
    expect(clock.rows).toEqual([{ stamp: parent.stamp }]);
    await base(second);
    const nested = await mark(second);
    await writer.query('RELEASE child');
    // A released child's tuple still has a subtransaction xmin.
    await base(second);
    const other = await mark(second);
    expect(BigInt(other.base)).toBeGreaterThan(BigInt(nested.base));
    await base(first);
    expect(await mark(first)).toEqual(parent);
    expect((await openCollectionBarrier(input)).stamp).toBeNull();

    await writer.query('UPDATE base_child SET route=$1,subject_id=$2 WHERE subject_id=$3', [...key(second), first]);
    expect(BigInt((await mark(first)).base)).toBeGreaterThan(BigInt(parent.base));
    expect(BigInt((await mark(second)).base)).toBeGreaterThan(BigInt(other.base));
    await writer.query('COMMIT');
    const suffix = await readCollectionChanges({ ...input, statements: false, after: floor, limit: 101 });
    expect(suffix.changes.map(({ id }) => id)).toEqual(expect.arrayContaining([first, second]));
  } finally {
    if (writer.getTransactionStatus() !== 'I') await writer.query('ROLLBACK');
    writer.release();
  }
});

test('a title home records committed writers across repeated changes, savepoints and overlapping transactions', async () => {
  const pool = driver.fixtures.pool;
  const home = 3017;
  const read = async (client: PoolClient) => {
    const result = await client.query<{ revision: string }>(
      'SELECT revision::text FROM semantic.title_input_home_revision WHERE partition_no=$1',
      [home],
    );
    return BigInt(result.rows[0]!.revision);
  };
  const bump = (client: PoolClient) => client.query('SELECT semantic.bump_title_input_home_revision($1)', [home]);
  const updates = async (client: PoolClient) =>
    (
      await client.query<{ writes: number }>(`SELECT n_tup_upd::int AS writes FROM pg_stat_xact_user_tables
      WHERE relid='semantic.title_input_home_revision'::regclass`)
    ).rows[0]!.writes;
  const writer = await pool.connect();
  const other = await pool.connect();
  try {
    const before = await read(writer);
    const basis = await currentBasis();
    await writer.query('BEGIN');
    await writer.query('SAVEPOINT first_touch');
    await bump(writer);
    expect(await read(writer)).toBe(before + 1n);
    expect(await read(other)).toBe(before);
    await writer.query('ROLLBACK TO SAVEPOINT first_touch');
    await writer.query('RELEASE SAVEPOINT first_touch');
    expect(await read(writer)).toBe(before);
    await writer.query('ROLLBACK');
    expect(await currentBasis()).toBe(basis);

    await writer.query('BEGIN');
    const updatesBefore = await updates(writer);
    for (let n = 0; n < 8; n++) await bump(writer);
    expect(await read(writer)).toBe(before + 1n);
    expect((await updates(writer)) - updatesBefore).toBe(1);
    await writer.query('SAVEPOINT repeated_touch');
    await bump(writer);
    await writer.query('ROLLBACK TO SAVEPOINT repeated_touch');
    await writer.query('RELEASE SAVEPOINT repeated_touch');
    expect(await read(writer)).toBe(before + 1n);
    expect(await currentBasis()).toBe(basis);

    await other.query('BEGIN');
    const pid: number = (await other.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const second = bump(other);
    try {
      const deadline = Date.now() + 5_000;
      while (
        !(await writer.query('SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS blocked', [pid])).rows[0].blocked
      ) {
        if (Date.now() >= deadline) throw new Error('The second title writer did not reach the first writer');
        await Bun.sleep(10);
      }
    } finally {
      await writer.query('COMMIT');
      await second;
    }
    expect(await read(writer)).toBe(before + 1n);
    expect(await read(other)).toBe(before + 2n);
    const firstBasis = await currentBasis();
    expect(firstBasis).not.toBe(basis);
    await other.query('COMMIT');
    expect(await currentBasis()).not.toBe(firstBasis);
    expect(await read(writer)).toBe(before + 2n);

    // A copied numeric stamp alone cannot impersonate this writer's own tuple.
    await writer.query('BEGIN');
    const xid = (await writer.query('SELECT pg_current_xact_id()::text AS xid')).rows[0].xid;
    await other.query('UPDATE semantic.title_input_home_revision SET writer_xid=$2 WHERE partition_no=$1', [home, xid]);
    await bump(writer);
    expect(await read(writer)).toBe(before + 3n);
    // Losing a fixed clock may never recreate an old revision number.
    await writer.query('DELETE FROM semantic.title_input_home_revision WHERE partition_no=$1', [home]);
    await expect(bump(writer)).rejects.toMatchObject({ code: '23514' });
  } finally {
    try {
      await writer.query('ROLLBACK');
      await other.query('ROLLBACK');
    } finally {
      writer.release();
      other.release();
    }
  }
}, 30_000);

test('native title triggers touch only the distinct typed homes without serializing other fields', async () => {
  const client = await driver.fixtures.pool.connect();
  try {
    await client.query('BEGIN');
    // A legal json number outside the jsonb numeric range makes a whole-row
    // conversion observable. The trigger needs none of the payload.
    await client.query(`
      CREATE TEMP TABLE title_inputs (
        route integer, control_partition integer, partition_no integer, payload json
      ) ON COMMIT DROP;
      CREATE TRIGGER title_route AFTER INSERT ON title_inputs
        FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');
      CREATE TRIGGER title_mapping AFTER UPDATE ON title_inputs
        FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_identity_mapping();
      CREATE TRIGGER title_partition AFTER DELETE ON title_inputs
        FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_partition('partition_no');
    `);
    const touched = async () =>
      (
        await client.query<{ partition_no: number }>(`
      SELECT partition_no FROM semantic.title_input_home_revision
      WHERE xmin=pg_current_xact_id()::xid AND writer_xid=pg_current_xact_id() ORDER BY partition_no
    `)
      ).rows.map((row) => row.partition_no);
    await client.query("INSERT INTO title_inputs VALUES (3000 * 16 + 15, 3001, 3004, '1e1000000')");
    expect(await touched()).toEqual([3000]);
    await client.query('UPDATE title_inputs SET route=3002 * 16, control_partition=3003');
    expect(await touched()).toEqual([3000, 3001, 3002, 3003]);
    await client.query('DELETE FROM title_inputs');
    expect(await touched()).toEqual([3000, 3001, 3002, 3003, 3004]);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('display and shelf reads see a pending revision and preserve missing history', async () => {
  const id = await createSubject('Display revision');
  const route = routeOf(id)!;
  const home = partitionOf(route);
  const writer = await driver.fixtures.pool.connect();
  const observe = async (subject: string, revision: number | null) => {
    const key = { route, id: subject };
    const input = { partition_no: home, context_id: driver.globalContext };
    const language = slotId(subject, 'schema:inLanguage');
    const labels: Record<string, string> = subject === id ? { en: 'Display revision' } : {};
    const expected = { id: subject, revision: revision === null ? null : String(revision) };
    expect(await readSubjectPageStates(writer, home, [subject])).toMatchObject([{ id: subject, revision }]);
    const titles = await readTitleInputs.run(writer, { ...input, subjects: [{ ...key, original: language }] });
    expect(titles).toMatchObject([{ ...expected, labels }]);
    const sources = await readProvenance.run(writer, {
      ...input,
      subjects: [{ ...key, language_slot: language, labels, original: null }],
    });
    expect(sources).toMatchObject([expected]);
    if (subject === id) expect(sources).toMatchObject([{ labelBindings: { en: { revision: '1' } } }]);
  };
  try {
    await observe(id, 1);
    await writer.query('BEGIN');
    // Before deferred validation the head still says 1. The label keeps its original support.
    await writer.query(
      `INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
       SELECT route,subject_id,2,'propose',current_release,gen_random_uuid()
       FROM semantic.subject WHERE (route,subject_id)=($1,$2)`,
      [route, id],
    );
    await observe(id, 2);
    const placeholder = newId(route);
    await writer.query(
      `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id)
       VALUES ($1,$2,'schema:Book',gen_random_uuid())`,
      [route, placeholder],
    );
    await observe(placeholder, null);
  } finally {
    if (writer.getTransactionStatus() !== 'I') await writer.query('ROLLBACK');
    writer.release();
  }
});

test('native title currentness follows term and original-language writers', async () => {
  const subjectId = await createSubject(`Title input ${randomUUID()}`);
  const beforeTitle = await currentTitle(subjectId);
  expect(beforeTitle.entries[0]).toMatchObject({ subjectId, labels: { en: expect.any(String) } });

  const changedTitle = await driver.request(
    'editor',
    'PATCH',
    `/v1/subjects/${subjectId}/terms`,
    { labels: { en: 'Updated title input', de: 'Zweiter Titel', ja: '題名' } },
    { ...idempotency(), 'If-Match': '"1"' },
  );
  expect(changedTitle.status, JSON.stringify(changedTitle.body)).toBe(200);
  const afterTitle = await currentTitle(subjectId);
  expect(afterTitle.basis).not.toBe(beforeTitle.basis);
  expect(afterTitle.entries[0]).toMatchObject({ labels: { en: 'Updated title input' } });

  const proposal = await driver.request(
    'editor',
    'POST',
    `/v1/subjects/${subjectId}/candidates`,
    {
      statement: {
        property: { id: 'schema:inLanguage' },
        value: { type: 'value', content: 'ja' },
        references: [
          {
            parts: [
              {
                property: { id: 'schema:url' },
                value: { type: 'value', content: 'https://example.org/title-inputs' },
              },
            ],
          },
        ],
      },
    },
    idempotency(),
  );
  expect(proposal.status, JSON.stringify(proposal.body)).toBe(201);
  const candidateId = proposal.body.candidate as string;
  const accepted = await driver.request(
    'acceptor',
    'POST',
    `/v1/subjects/${subjectId}/candidates/${candidateId}:accept`,
    { context: driver.globalContext, expected_head: null },
    idempotency(),
  );
  expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
  const adopted = await driver.request(
    'acceptor',
    'POST',
    `/v1/subjects/${subjectId}:adopt`,
    {
      context: driver.globalContext,
      property: 'schema:inLanguage',
      mode: 'replace',
      selection: [{ candidate: candidateId, rank: 'normal' }],
      expected_head: null,
    },
    idempotency(),
  );
  expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
  const afterLanguage = await currentTitle(subjectId);
  expect(afterLanguage.basis).not.toBe(afterTitle.basis);
  expect(afterLanguage.entries[0]).toMatchObject({ originalLanguage: 'ja' });
  // The shared order follows the first language, independent of original-language presentation.
  expect(await readCollectionTitlePoints(driver.fixtures.pool, [subjectId], Date.now() + 10_000)).toEqual([
    { kind: 'visible', title: 'Zweiter Titel' },
  ]);
});

test('native identity birth, control-home changes and redirects retire title currentness', async () => {
  const beforeBirth = await titleClock();
  const movedSubject = await createSubject(`Moved title ${randomUUID()}`);
  const identityRoute = routeOf(movedSubject)!;
  const sourceHome = partitionOf(identityRoute);
  const readMapping = () =>
    driver.fixtures.pool.query<{ controlHome: number; initial: boolean }>(
      `SELECT m.control_partition AS "controlHome",m.xmin=r.xmin AS initial
       FROM semantic.identity_epoch_mapping m
       JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(m.route,m.original,1)
       WHERE m.route=$1 AND m.original=$2`,
      [identityRoute, movedSubject],
    );
  const mapping = await readMapping();
  expect(mapping.rows).toHaveLength(1);
  expect(mapping.rows[0]!.initial).toBe(true);
  const afterBirth = await titleClock();
  const controlHome = mapping.rows[0]!.controlHome;
  expect(afterBirth.get(sourceHome)!).toBeGreaterThan(beforeBirth.get(sourceHome)!);
  expect(afterBirth.get(controlHome)!).toBeGreaterThan(beforeBirth.get(controlHome)!);

  const nextControlHome = (controlHome + 1) % 4096;
  const beforeControlMove = await titleClock();
  const beforeControlBasis = await currentBasis();
  try {
    const moved = await driver.fixtures.pool.query(
      `UPDATE semantic.identity_epoch_mapping SET control_partition=$3 WHERE route=$1 AND original=$2
       RETURNING control_partition`,
      [identityRoute, movedSubject, nextControlHome],
    );
    expect(moved.rowCount).toBe(1);
    expect(await currentBasis()).not.toBe(beforeControlBasis);
    const afterControlMove = await titleClock();
    for (const home of new Set([sourceHome, controlHome, nextControlHome]))
      expect(afterControlMove.get(home)!).toBeGreaterThan(beforeControlMove.get(home)!);
  } finally {
    await driver.fixtures.pool.query(
      'UPDATE semantic.identity_epoch_mapping SET control_partition=$3 WHERE route=$1 AND original=$2',
      [identityRoute, movedSubject, controlHome],
    );
  }

  // Restoring the value cannot restore the original row's insertion
  // transaction. Admission requires two intact native birth proofs.
  expect((await readMapping()).rows).toEqual([{ controlHome, initial: false }]);
  const first = await createSubject(`First title ${randomUUID()}`);
  const second = await createSubject(`Second title ${randomUUID()}`);
  const beforeMerge = await currentBasis();
  // Without an explicit choice the smaller ID survives, regardless of input order.
  const kept = first < second ? first : second;
  const redirected = first < second ? second : first;
  const prior = await currentTitle(redirected);
  expect(prior.entries[0]).toMatchObject({ subjectId: redirected, sourceId: redirected });
  const merged = await driver.request(
    'acceptor',
    'POST',
    '/v1/subjects:merge',
    { subjects: [redirected, kept] },
    idempotency(),
  );
  expect(merged.status, JSON.stringify(merged.body)).toBe(202);
  const operationId = (merged.body.operation as { id: string }).id;
  const completion = await driver.advanceIdentityOperation(operationId);
  expect(completion.status, JSON.stringify(completion.body)).toBe(200);
  expect(completion.body.operation).toMatchObject({
    id: operationId,
    done: true,
    result: { survivor: kept, redirected },
  });
  expect(await currentBasis()).not.toBe(beforeMerge);

  const redirectRow = await driver.fixtures.pool.query<{ terminal: string }>(
    'SELECT target::text AS terminal FROM semantic.redirect WHERE subject_id=$1',
    [redirected],
  );
  expect(redirectRow.rows).toEqual([{ terminal: kept }]);
  const observed = await currentTitle(redirected);
  expect(observed.basis).not.toBe(prior.basis);
  expect(observed.entries[0]).toMatchObject({ subjectId: redirected, sourceId: kept });
  await expect(
    readCollectionTitlePoints(driver.fixtures.pool, [kept, redirected], Date.now() + 10_000),
  ).rejects.toThrow();
}, 240_000);

test('native lifecycle writes retire title basis and lineage fences stop observation', async () => {
  const owner = await driver.fixtures.person('title-input-lifecycle');
  await driver.fixtures.grantAccount(owner, ['subject:create', 'statement:propose'], driver.globalContext);
  const created = await driver.fixtures.send(
    owner,
    'POST',
    '/v1/subjects',
    { type: 'schema:Book', labels: { en: 'Lifecycle title input' } },
    idempotency(),
  );
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const subjectId = (created.body.subject as { id: string }).id;
  const proposal = await driver.fixtures.send(
    owner,
    'POST',
    `/v1/subjects/${subjectId}/candidates`,
    {
      statement: {
        property: { id: 'schema:url' },
        value: { type: 'value', content: `https://example.org/lifecycle/${randomUUID()}` },
        references: [
          {
            parts: [
              { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.org/source' } },
            ],
          },
        ],
      },
    },
    idempotency(),
  );
  expect(proposal.status, JSON.stringify(proposal.body)).toBe(201);
  const candidateId = proposal.body.candidate as string;
  const beforeDelete = await currentBasis();
  const deleted = await driver.fixtures.send(
    owner,
    'DELETE',
    `/v1/subjects/${subjectId}/candidates/${candidateId}`,
    undefined,
    idempotency(),
  );
  expect(deleted.status, JSON.stringify(deleted.body)).toBe(200);
  expect(deleted.body).toMatchObject({ subject: subjectId, candidate: candidateId, deleted: true });
  expect(await currentBasis()).not.toBe(beforeDelete);

  const home = 4095;
  const lineage = await readLiveCopyLineage(driver.fixtures.pool, home);
  const beforeOwnerChange = await currentBasis();
  await expect(
    driver.fixtures.pool.query('UPDATE core.partition SET node=$2 WHERE partition_no=$1', [
      home,
      `${lineage.node}-title-input-test`,
    ]),
  ).rejects.toMatchObject({ code: '23514' });
  expect(await readLiveCopyLineage(driver.fixtures.pool, home)).toEqual(lineage);
  expect(await currentBasis()).toBe(beforeOwnerChange);

  const fenced = await driver.fixtures.pool.query(
    `UPDATE core.partition SET write_state='fenced'
     WHERE partition_no=$1 AND node=$2 AND epoch=$3 AND write_state='active' RETURNING partition_no`,
    [home, lineage.node, lineage.epoch],
  );
  try {
    expect(fenced.rowCount).toBe(1);
    const observed = await createSemanticTitleInputsAdapter(driver.fixtures.pool).observe({
      subjects: [],
      deadline: Date.now() + 10_000,
    });
    expect(observed).toEqual({ status: 'unavailable' });
  } finally {
    const restored = await driver.fixtures.pool.query(
      `UPDATE core.partition SET write_state='active'
       WHERE partition_no=$1 AND node=$2 AND epoch=$3 AND write_state='fenced' RETURNING partition_no`,
      [home, lineage.node, lineage.epoch],
    );
    expect(restored.rowCount).toBe(1);
  }
  expect(await readLiveCopyLineage(driver.fixtures.pool, home)).toEqual(lineage);
  expect(await currentBasis()).toBe(beforeOwnerChange);
});

test('an unrequested Semantic visibility write retires the basis while empty-shelf preparation preserves it', async () => {
  await driver.fixtures.openFeatures(['personal_library']);
  const shelfOwner = await driver.fixtures.person('title-input-shelf-owner', { scopes: ['library_entry:list'] });
  const created = await driver.request(
    'editor',
    'POST',
    '/v1/subjects',
    { type: 'schema:Book', labels: { en: `Title basis ${randomUUID()}` } },
    { 'Idempotency-Key': `"${randomUUID()}"` },
  );
  expect(created.status).toBe(201);
  const subjectId = (created.body.subject as { id: string }).id;
  const subjectRoute = routeOf(subjectId)!;
  const sourceHome = partitionOf(subjectRoute);
  const before = await currentBasis();
  expect(await currentBasis([subjectId])).toBe(before);
  const revisionBefore = (
    await driver.fixtures.pool.query<{ revision: string }>(
      'SELECT revision::text FROM semantic.title_input_home_revision WHERE partition_no=$1',
      [sourceHome],
    )
  ).rows[0]!.revision;

  const shelfHome = partitionOf(routeOf(shelfOwner.accountId)!);
  const priorPosition = (
    await driver.fixtures.pool.query<{ position: string }>(
      'SELECT position::text FROM core.partition WHERE partition_no=$1',
      [shelfHome],
    )
  ).rows[0]!.position;
  const prepared = await driver.fixtures.send(shelfOwner, 'POST', '/v1/libraryShelfTitlePreparation', undefined, {
    'Accept-Language': 'en',
    'Idempotency-Key': `"${randomUUID()}"`,
  });
  expect(prepared.status).toBe(200);
  expect(prepared.body).toMatchObject({ installation: 'pending', prepared: 0 });
  expect(
    (
      await driver.fixtures.pool.query<{ position: string }>(
        'SELECT position::text FROM core.partition WHERE partition_no=$1',
        [shelfHome],
      )
    ).rows[0]!.position,
  ).not.toBe(priorPosition);
  expect(await currentBasis()).toBe(before);
  expect(
    (
      await driver.fixtures.pool.query<{ revision: string }>(
        'SELECT revision::text FROM semantic.title_input_home_revision WHERE partition_no=$1',
        [sourceHome],
      )
    ).rows[0]!.revision,
  ).toBe(revisionBefore);

  const hidden = await driver.fixtures.pool.query(
    `UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1
     WHERE route=$1 AND subject_id=$2 AND visibility='visible'`,
    [subjectRoute, subjectId],
  );
  expect(hidden.rowCount).toBe(1);
  expect(
    (
      await driver.fixtures.pool.query<{ revision: string }>(
        'SELECT revision::text FROM semantic.title_input_home_revision WHERE partition_no=$1',
        [sourceHome],
      )
    ).rows[0]!.revision,
  ).not.toBe(revisionBefore);
  expect(await currentBasis()).not.toBe(before);
});

test('integrated title preparation receives more than one chunk without retiring its source basis', async () => {
  await driver.fixtures.openFeatures(['personal_library', 'reading_progress']);
  const shelfOwner = await driver.fixtures.person('title-input-chunks', {
    scopes: ['library_entry:list', 'library_entry:update', 'progress_session:list', 'subject:read'],
  });
  const samples = ['I Am a Cat', '一座城市之間', '另一座城市之間'];
  const subjectIds: string[] = [];
  for (let index = 0; index < 101; index++) {
    const subjectId = await createSubject(samples[index - 98] ?? `Chunked title input ${index} ${randomUUID()}`);
    subjectIds.push(subjectId);
  }
  const semanticBasis = await currentBasis();
  for (const subjectId of subjectIds) {
    const entry = await driver.fixtures.send(
      shelfOwner,
      'PUT',
      `/v1/libraryEntries/${subjectId}`,
      { state: 'planned' },
      idempotency(),
    );
    expect(entry.status, JSON.stringify(entry.body)).toBe(201);
  }
  expect(await currentBasis()).toBe(semanticBasis);
  const prepare = () =>
    driver.fixtures.send(shelfOwner, 'POST', '/v1/libraryShelfTitlePreparation', undefined, {
      'Accept-Language': 'en',
      ...idempotency(),
    });
  const initial = await prepare();
  expect(initial.status, JSON.stringify(initial.body)).toBe(200);
  expect(initial.body).toMatchObject({ installation: 'pending', prepared: 0 });
  const cleanup = await prepare();
  expect(cleanup.status, JSON.stringify(cleanup.body)).toBe(200);
  expect(cleanup.body).toMatchObject({ installation: 'pending', prepared: 0 });

  const firstChunk = await prepare();
  expect(firstChunk.status, JSON.stringify(firstChunk.body)).toBe(200);
  expect(firstChunk.body).toMatchObject({ installation: 'pending', prepared: 100 });
  const ownerRoute = routeOf(shelfOwner.accountId)!;
  const afterFirstChunk = await driver.fixtures.pool.query<{
    phase: string;
    afterSubjectId: string | null;
    sourceBasis: string;
  }>(
    `SELECT phase,after_subject_id::text AS "afterSubjectId",source_basis AS "sourceBasis"
     FROM library.shelf_title_head WHERE route=$1 AND account_id=$2::uuid`,
    [ownerRoute, shelfOwner.accountId],
  );
  expect(afterFirstChunk.rows).toHaveLength(1);
  expect(afterFirstChunk.rows[0]!.phase).toBe('build');
  const frontier = afterFirstChunk.rows[0]!.afterSubjectId;
  expect(frontier).not.toBeNull();
  expect(await currentBasis()).toBe(semanticBasis);

  const finalChunk = await prepare();
  expect(finalChunk.status, JSON.stringify(finalChunk.body)).toBe(200);
  expect(finalChunk.body).toMatchObject({ installation: 'installed', prepared: 1 });
  const ready = await driver.fixtures.pool.query<{
    phase: string;
    afterSubjectId: string | null;
    sourceBasis: string;
  }>(
    `SELECT phase,after_subject_id::text AS "afterSubjectId",source_basis AS "sourceBasis"
     FROM library.shelf_title_head WHERE route=$1 AND account_id=$2::uuid`,
    [ownerRoute, shelfOwner.accountId],
  );
  expect(ready.rows).toHaveLength(1);
  expect(ready.rows[0]!.phase).toBe('ready');
  expect(ready.rows[0]!.afterSubjectId).not.toBe(frontier);
  expect(ready.rows[0]!.sourceBasis).toBe(afterFirstChunk.rows[0]!.sourceBasis);
  expect(await currentBasis()).toBe(semanticBasis);
  const preparedKeys = await driver.fixtures.pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM library.shelf_title_key shelf_key
     JOIN library.shelf_title_head head
       ON head.route=shelf_key.route AND head.account_id=shelf_key.account_id
        AND head.generation=shelf_key.generation
     WHERE head.route=$1 AND head.account_id=$2::uuid`,
    [ownerRoute, shelfOwner.accountId],
  );
  expect(preparedKeys.rows[0]!.count).toBe('101');
  const firstSubjectId = subjectIds[0]!;
  const firstKey = await driver.fixtures.pool.query<{
    sourceId: string;
    missing: boolean;
    keyBytes: number;
  }>(
    `SELECT shelf_key.source_id::text AS "sourceId",shelf_key.missing,
       octet_length(shelf_key.key) AS "keyBytes"
     FROM library.shelf_title_key shelf_key
     JOIN library.shelf_title_head head
       ON head.route=shelf_key.route AND head.account_id=shelf_key.account_id
        AND head.generation=shelf_key.generation
     WHERE head.route=$1 AND head.account_id=$2::uuid AND shelf_key.subject_id=$3::uuid`,
    [ownerRoute, shelfOwner.accountId, firstSubjectId],
  );
  expect(firstKey.rows).toHaveLength(1);
  expect(firstKey.rows[0]).toMatchObject({ sourceId: firstSubjectId, missing: false });
  expect(firstKey.rows[0]!.keyBytes).toBeGreaterThan(0);

  // Filter before taking a page and bind the rule as well as the normalized term to the continuation.
  const lookup = (filter: Record<string, string>) =>
    driver.fixtures.send(
      shelfOwner,
      'GET',
      '/v1/libraryEntries?orderBy=title&direction=asc&state=planned&view=FULL&limit=1&' + new URLSearchParams(filter),
      undefined,
      { 'Accept-Language': 'en' },
    );
  const cat = await lookup({ titleContains: 'Cat' });
  expect(cat.status, JSON.stringify(cat.body)).toBe(200);
  expect(cat.body).toMatchObject({ libraryEntries: [{ subjectId: subjectIds[98] }], next: null });
  expect((await lookup({ titlePrefix: 'Cat' })).body).toMatchObject({ libraryEntries: [], next: null });
  expect((await lookup({ titleContains: '%' })).body).toMatchObject({ libraryEntries: [], next: null });
  const first = await lookup({ titleContains: '市之' });
  expect(first.body).toMatchObject({ libraryEntries: [{ subjectId: subjectIds[99] }] });
  const cursor = first.body.next;
  if (typeof cursor !== 'string') throw new Error('Expected the next matching title');
  expect((await lookup({ titlePrefix: '市之', cursor })).status).toBe(400);
  expect((await lookup({ titleContains: '市之', cursor })).body).toMatchObject({
    libraryEntries: [{ subjectId: subjectIds[100] }],
    next: null,
  });
});
