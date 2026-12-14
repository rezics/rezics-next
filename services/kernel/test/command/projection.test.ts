import { afterAll, expect, test } from 'bun:test';
import {
  isProjectionCommandDeclined,
  isUnconfirmedCommandCommit,
  projectionCommandAttempt,
  runProjectionCommand,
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
