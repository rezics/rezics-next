import { afterAll, expect, test } from 'bun:test';
import {
  isProjectionCommandDeclined,
  isUnconfirmedCommandCommit,
  projectionCommandAttempt,
  projectionSettlementAttempt,
  runCommand,
  runProjectionCommand,
  runProjectionReservation,
} from '../../src/command/command.ts';
import { createPool, withQueryAccounting } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { searchIdentityWriterChanged } from '../../src/search/identity-epoch-participant-events.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name a migrated database');
const pool = createPool(url);
afterAll(() => pool.end());

function enrollment(partition: number) {
  return {
    partition,
    operation: 'search_subject_enroll' as const,
    events: searchIdentityWriterChanged(),
    payload: {
      original: newId(partition * 16 + 2),
      target: 'command_subjects-g1',
      consumer: 'command_projection',
      token: crypto.randomUUID(),
      incarnation: 'command_native',
      alias: 'command_native_subjects',
    },
  };
}
type Enrollment = ReturnType<typeof enrollment>;

async function evidence({ partition, payload }: Enrollment) {
  const { rows } = await pool.query(
    `SELECT p.epoch,p.position::text,w.writer_transaction_id AS "transactionId",g.enrollment_generation::text AS generation,
        e.event_count,e.type,e.data,e.subject
     FROM core.partition p JOIN search.identity_writer w USING(partition_no)
     JOIN search.identity_writer_gate g USING(partition_no,physical_target)
     JOIN core.outbox e ON (e.partition_no,e.epoch,e.position,e.event_seq)=(p.partition_no,p.epoch,w.writer_position,0)
     WHERE p.partition_no=$1 AND w.physical_target=$2 AND w.original_id=$3`,
    [partition, payload.target, payload.original],
  );
  return rows;
}

async function observe(command: Enrollment, calls: string[], drop = false) {
  return withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      async query(text, _, dispatch) {
        calls.push(text);
        const result = await dispatch();
        if (drop && text === 'COMMIT') throw new Error('Lost projection commit response');
        return result;
      },
    },
    () => runProjectionCommand(pool, command),
  );
}

test('one native projection advances its home once, including rollback of a rejected re-enrollment', async () => {
  const command = enrollment(3901);
  const calls: string[] = [];
  const result = await observe(command, calls);
  expect(calls).toHaveLength(3);
  expect(calls[0]).toContain('BEGIN ISOLATION LEVEL SERIALIZABLE');
  expect(calls[1]).toContain('search.subject_birth_enroll(');
  expect(calls[2]).toBe('COMMIT');
  const installed = await evidence(command);
  expect(installed).toEqual([
    {
      ...result,
      position: String(result.position),
      generation: '1',
      event_count: 1,
      ...searchIdentityWriterChanged()[0],
      subject: null,
    },
  ]);
  const retry = { ...command, payload: { ...command.payload, token: crypto.randomUUID() } };
  const failure = await runProjectionCommand(pool, retry).catch((error) => error);
  expect(isProjectionCommandDeclined(failure)).toBe(true);
  expect(projectionCommandAttempt(failure)).toBeUndefined();
  expect(await evidence(command)).toEqual(installed);
});

test('lost final reply retains only the attempted projection coordinate and never retries the native intent', async () => {
  const command = enrollment(3902);
  const calls: string[] = [];
  const error = await observe(command, calls, true).catch((error) => error);
  expect(isUnconfirmedCommandCommit(error)).toBe(true);
  expect(projectionSettlementAttempt(error)).toBeUndefined();
  expect(isProjectionCommandDeclined(error)).toBe(false);
  const attempted = projectionCommandAttempt(error)!;
  expect(attempted).toBeDefined();
  expect(calls.filter((call) => call === 'COMMIT')).toHaveLength(1);
  expect(await evidence(command)).toMatchObject([
    { ...attempted, position: String(attempted.position), generation: '1' },
  ]);
});

test('the mechanical owner refuses a foreign event, home or oversized payload before any durable change', async () => {
  const command = enrollment(3903);
  await expect(runProjectionCommand(pool, { ...command, events: [] })).rejects.toThrow('writer notification');
  await expect(runProjectionReservation(pool, { ...command, operation: 'search_subject_confirm' })).rejects.toThrow(
    'cannot emit events',
  );
  await expect(
    runProjectionCommand(pool, { ...command, events: [{ ...command.events[0]!, subject: command.payload.original }] }),
  ).rejects.toThrow('writer notification');
  await expect(
    runProjectionCommand(pool, { ...command, payload: { ...command.payload, field: 'x'.repeat(262144) } }),
  ).rejects.toThrow('payload');
  const refusal = await runProjectionCommand(pool, { ...command, partition: 3904 }).catch((error) => error);
  expect(refusal).toMatchObject({ code: '22023' });
  expect(isProjectionCommandDeclined(refusal)).toBe(false);
  expect(await evidence(command)).toEqual([]);
});

test('reservation requires the complete pending original, current source and the same live token', async () => {
  const { partition, payload } = enrollment(3905);
  const { original, consumer, target } = payload;
  await pool.query(
    `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
     SELECT partition_no,$2,CASE WHEN position>0 THEN epoch END,position FROM core.partition WHERE partition_no=$1`,
    [partition, consumer],
  );
  const birth = await runCommand(pool, { maintenance: true, partition }, async () => ({
    value: null,
    events: [
      { type: 'com.rezics.subject.created.v1', subject: original, data: { id: original } },
      ...searchIdentityWriterChanged(),
    ],
  }));
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM core.outbox WHERE partition_no=$1 AND position=$2 ORDER BY event_seq',
    [partition, String(birth.position)],
  );
  const observation = { epoch: birth.epoch, position: String(birth.position), ids: rows.map(({ id }) => id) };
  const reserve = (observed = observation) =>
    runProjectionReservation(pool, {
      partition,
      operation: 'search_subject_reserve',
      payload: { ...payload, observation: observed },
    });
  for (const wrong of [
    { ...observation, ids: observation.ids.slice(0, 1) },
    { ...observation, ids: observation.ids.toReversed() },
    { ...observation, epoch: birth.epoch + 1 },
    { ...observation, position: String(birth.position + 1n) },
  ]) {
    expect(isProjectionCommandDeclined(await reserve(wrong).catch((error) => error))).toBe(true);
  }
  const inspect = async () =>
    (
      await pool.query(
        `SELECT p.position::text AS head, g.enrollment_generation::text AS generation,w.dispatch_state,w.reservation_origin
       FROM core.partition p
       LEFT JOIN search.identity_writer_gate g ON g.partition_no=p.partition_no AND g.physical_target=$2
       LEFT JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(p.partition_no,$2,$3)
       WHERE p.partition_no=$1`,
        [partition, target, original],
      )
    ).rows[0];
  expect(await inspect()).toMatchObject({ head: observation.position, generation: null, dispatch_state: null });
  const hold = await reserve();
  expect(hold).toMatchObject({ kind: 'reservation', partition, epoch: birth.epoch, through: birth.position });
  expect('position' in hold).toBe(false);
  const before = {
    head: observation.position,
    generation: '1',
    dispatch_state: 'enrolled',
    reservation_origin: rows[0]!.id,
  };
  expect(await inspect()).toEqual(before);
  const intent = (position: bigint) => String(position) + ':' + 'a'.repeat(64);
  const launch = (change: object) =>
    runProjectionReservation(pool, {
      partition,
      operation: 'search_subject_launch',
      payload: {
        ...payload,
        observation,
        writerEpoch: hold.epoch,
        writerPosition: String(hold.through),
        writerTransaction: hold.transactionId,
        sourcePosition: String(hold.through),
        intent: intent(hold.through),
        ...change,
      },
    });
  for (const wrong of [
    { token: crypto.randomUUID() },
    { writerTransaction: crypto.randomUUID() },
    { alias: payload.alias + '_other' },
    { sourcePosition: String(hold.through + 1n), intent: intent(hold.through + 1n) },
    { sourcePosition: String(hold.through - 1n), intent: intent(hold.through - 1n) },
  ]) {
    expect(isProjectionCommandDeclined(await launch(wrong).catch((error) => error))).toBe(true);
    expect(await inspect()).toEqual(before);
  }
  await launch({});
  expect(await inspect()).toEqual({ ...before, dispatch_state: 'dispatched' });
  expect(isProjectionCommandDeclined(await launch({}).catch((error) => error))).toBe(true);
  // A launch and a matching writer key cannot substitute for an acknowledged item.
  const refusal = await runProjectionReservation(pool, {
    partition,
    operation: 'search_subject_confirm',
    payload: {
      ...payload,
      observation,
      writerEpoch: hold.epoch,
      writerPosition: String(hold.through),
      writerTransaction: hold.transactionId,
      sourcePosition: String(hold.through),
      intent: intent(hold.through),
    },
  }).catch((error) => error);
  expect(isProjectionCommandDeclined(refusal)).toBe(true);
  expect(projectionCommandAttempt(refusal)).toBeUndefined();
  expect(projectionSettlementAttempt(refusal)).toBeUndefined();
  expect(await inspect()).toEqual({ ...before, dispatch_state: 'dispatched' });
});
