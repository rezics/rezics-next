import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { noEffect, principalCommandIdentity, runCommand } from '../../src/command/command.ts';
import { declareCommandHistory } from '../../src/history/adapters/record.ts';
import { declareCommandRecordSources } from '../../src/history/adapters/record-source.ts';
import { prepareRecordPurgeAuthority, type RecordPurgeReference } from '../../src/semantic/record-purge-authority.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { custodyFixture, digest, kind, scope, type CustodyFixture, type Person } from './command-custody-fixture.ts';
import { createDeletionFixture } from '../semantic/support/deletion-fixture.ts';
import { stageHistoryWork } from '../../src/work/history-enqueue.ts';
import {
  type RecordHistorySourceReference,
  recordHistorySourceKey,
} from '../../src/history/contract/record-vocabulary.ts';

let f: CustodyFixture;
let native: Awaited<ReturnType<typeof createDeletionFixture>>;
let person: Person;
const context = () => ({ deadline: Date.now() + 30_000 });
beforeAll(async () => {
  f = await custodyFixture();
  native = await createDeletionFixture(f.db);
  await native.setup();
  person = await f.auth.person(`record_${randomUUID().replaceAll('-', '')}`);
}, 180_000);
afterAll(async () => {
  await native?.close();
  await f?.close();
});

async function original() {
  const record = await native.proposal(await native.person());
  const row = (
    await f.db.admin.query(
      'SELECT revision FROM semantic.candidate WHERE route=$1 AND subject_id=$2 AND candidate_id=$3',
      [routeOf(record.subject), record.subject, record.candidate],
    )
  ).rows[0];
  const source: RecordHistorySourceReference = {
    kind: 'contribution',
    subjectId: record.subject,
    candidateId: record.candidate,
    revision: row.revision,
    documentId: null,
  };
  return { record, source, key: recordHistorySourceKey(source), partition: partitionOf(routeOf(record.subject)!) };
}
type Original = Awaited<ReturnType<typeof original>>;

/** Exercise the actual command fence/codec and original-source enrollment, without patching
 * Semantic's real writers (their owner adopts this receiving declaration independently). */
async function copy(
  input: Original,
  key: string,
  options: { enrolled?: boolean; partition?: number; outbox?: boolean; workId?: string } = {},
) {
  const partition = options.partition ?? input.partition;
  const ctx = await f.context(person, partition);
  return runCommand(
    f.db.pool,
    {
      ...principalCommandIdentity(ctx.actor),
      partition,
      deadline: ctx.deadline,
      authorization: ctx.authorization,
      receipt: { kind, key, digest },
    },
    async (tx) => {
      if (options.enrolled !== false) declareCommandRecordSources(tx, [input.source]);
      const scopes = scope(person);
      await declareCommandHistory(tx, kind, {
        ...scopes,
        events: options.outbox ? [{ artifactType: 'outbox-event/v1', accounts: scopes.response.accounts }] : [],
      });
      if (options.workId)
        await stageHistoryWork(tx, {
          owner: 'record-purge-fixture',
          intent: {
            queue: 'maintenance',
            workflowName: 'record-purge-fixture',
            workflowId: options.workId,
            input: { accounts: [person.accountId], subjectId: input.record.subject },
          },
          scope: { artifactType: 'durable-work/v1', accounts: scopes.response.accounts },
        });
      const value = { payload: input.record.payload };
      return options.outbox
        ? {
            value,
            events: [
              {
                type: 'com.rezics.library.entry.deleted.v1',
                subject: person.accountId,
                data: { subjectId: input.record.subject },
              },
            ],
          }
        : noEffect(value);
    },
  );
}
async function deleted(input: Original) {
  native.status(await native.call('DELETE', native.path(input.record), 'owner'), 200);
  const row = (
    await f.db.admin.query(
      'SELECT deletion_generation FROM semantic.record_lifecycle WHERE route=$1 AND subject_id=$2 AND candidate_id=$3',
      [routeOf(input.record.subject), input.record.subject, input.record.candidate],
    )
  ).rows[0];
  const ref: RecordPurgeReference = {
    subjectId: input.record.subject,
    candidateId: input.record.candidate,
    revision: input.source.kind === 'contribution' ? input.source.revision : 0,
    documentId: null,
    deletionGeneration: row.deletion_generation,
  };
  return ref;
}
async function rows(input: Original) {
  return (
    await f.db.admin.query(
      'SELECT artifact_type,state,gap FROM core.record_history_locator WHERE source_key=$1 ORDER BY artifact_type',
      [input.key],
    )
  ).rows;
}
function expire() {
  native.setNow(new Date(native.clock().getTime() + 31 * 86_400_000));
}

test('ordinary expiry grants no disposal authority for a receipt, event or scheduled work', async () => {
  const input = await original();
  const key = randomUUID();
  const workId = randomUUID();
  const made = await copy(input, key, { workId, outbox: true });
  const ref = await deleted(input);
  const before = await rows(input);
  expect(before.map(({ artifact_type }) => artifact_type)).toContain('durable-work/v1');
  const deps = { pool: f.db.pool, clock: native.clock };
  expect(await prepareRecordPurgeAuthority(deps, ref, context())).toBeNull();
  expire();
  expect(await prepareRecordPurgeAuthority(deps, ref, context())).toBeNull();
  expect(await rows(input)).toEqual(before);
  expect((await f.stored(person, key, input.partition)).response).not.toBeNull();
  expect(
    (
      await f.db.admin.query('SELECT payload_state,data FROM core.outbox WHERE partition_no=$1 AND position=$2', [
        input.partition,
        made.position.toString(),
      ])
    ).rows,
  ).toEqual([{ payload_state: 'present', data: { subjectId: input.record.subject } }]);
  expect(
    (
      await f.db.admin.query('SELECT state,request,scope FROM core.history_work WHERE partition_no=$1 AND work_id=$2', [
        input.partition,
        workId,
      ])
    ).rows[0],
  ).toMatchObject({ state: 'pending', request: expect.any(Object), scope: expect.any(Object) });
});
