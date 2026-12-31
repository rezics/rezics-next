import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createAccountAgentEffect } from '../../src/access/account-agent-effect.ts';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { deliverAccessEffect } from '../../src/access/effect-delivery.ts';
import { createSessionRevocationDelivery } from '../../src/access/session-revocation-work.ts';
import { createSuspensionCommands } from '../../src/access/suspension.ts';
import { createPool } from '../../src/database/pool.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { registerEffects, relayEffects } from '../../src/events/effects.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { accountAgentId } from '../../src/semantic/agents.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';

const db = await openIsolatedDatabase();
const pool = createPool(db.url, { max: 1 });
configureTestReceiptKeys(pool);
const agent = createAccountAgentEffect(pool);
const attempts: { accountId: string; operationKey: string }[] = [];
const sessions = createSessionRevocationDelivery(pool, {
  async resumeCommittedSessionRevocation(input) {
    attempts.push(input);
    if (attempts.length === 1) throw new Error('Auth reply lost');
  },
});
const effects = registerEffects([agent, sessions], pool);
beforeAll(() => bootstrapRelease(pool, bundledRelease), 30_000);
afterAll(() => closeDatabaseResources(() => pool.end(), db.close));

async function account(route: number) {
  const accountId = newId(route);
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,display_name,transaction_id,membership_inverse_complete)
       VALUES ($1,$2,'actor','active','Native delivery',$2,true)`,
    [route, accountId],
  );
  return accountId;
}

async function reopen(consumer: string) {
  await pool.query(`UPDATE access.effect_delivery SET ready_at=now() WHERE consumer=$1`, [consumer]);
  await pool.query(`UPDATE access.effect_delivery_home SET next_attempt=now() WHERE consumer=$1`, [consumer]);
}

test('the exact activation sibling survives an expired lease and a lost completion reply', async () => {
  const route = 0x7a92;
  const partition = partitionOf(route);
  const first = await account(route);
  const second = await account(route);
  const old = await account(route);
  const {
    rows: [source],
  } = await pool.query<{ position: string; epoch: number }>(
    `WITH home AS (
       UPDATE core.partition SET position=position+1 WHERE partition_no=$1 RETURNING position,epoch
     )
     INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
     SELECT $1,position,ordinal-1,3,epoch,gen_random_uuid(),'com.rezics.access.actor-activated.v1',
            account_id::text,jsonb_build_object('accountId',account_id)
     FROM home,unnest($2::uuid[]) WITH ORDINALITY AS accounts(account_id,ordinal)
     RETURNING position::text,epoch`,
    [partition, [first, second, old]],
  );
  const point = { partition, epoch: source!.epoch, position: BigInt(source!.position) };
  const workflowIds = [0, 1, 2].map((seq) => effectWorkflowId(point, seq, agent.name));
  await pool.query(
    `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)
     VALUES ($1,$2,2,$3,$4)`,
    [partition, source!.position, agent.name, workflowIds[2]],
  );
  const states = async () =>
    (
      await pool.query(
        `SELECT state,coordinate_only FROM core.history_event_consumer
      WHERE partition_no=$1 AND position=$2 AND consumer=$3 ORDER BY event_seq`,
        [partition, source!.position, agent.name],
      )
    ).rows;
  const open = { state: 'open', coordinate_only: false };
  const done = { state: 'completed', coordinate_only: true };
  await relayEffects(pool, effects, partition);
  expect(await states()).toEqual([open, open, open]);
  expect(
    (await pool.query('SELECT count(*)::int AS n FROM access.effect_delivery WHERE consumer=$1', [agent.name])).rows[0]
      .n,
  ).toBe(2);

  // Lose the lease after the real Subject commit. The next worker replays
  // the same slot while the stale attempt can no longer complete it.
  await deliverAccessEffect(pool, {
    ...agent,
    async run(event) {
      expect(event.subject).toBe(first);
      await agent.run(event);
      expect(await deliverAccessEffect(pool, agent)).toBe(false);
      await pool.query(
        `UPDATE access.effect_delivery_home SET lease=gen_random_uuid(),next_attempt=now()
         WHERE consumer=$1 AND partition_no=$2`,
        [agent.name, partition],
      );
    },
  });
  expect(await states()).toEqual([open, open, open]);
  await expect(
    deliverAccessEffect(pool, {
      ...agent,
      async run(event) {
        expect(event.subject).toBe(first);
        await agent.run(event);
        throw new Error('Receiver committed before process loss');
      },
    }),
  ).rejects.toThrow('Receiver committed');
  expect(await states()).toEqual([open, open, open]);
  // A delayed retry leaves unrelated work in this queue eligible.
  expect(await deliverAccessEffect(pool, agent)).toBe(true);
  expect(await states()).toEqual([open, done, open]);
  await reopen(agent.name);
  expect(await deliverAccessEffect(pool, agent)).toBe(true);
  expect(await states()).toEqual([done, done, open]);
  expect(
    (
      await pool.query(`SELECT subject_id FROM semantic.revision WHERE route=$1 AND subject_id=ANY($2::uuid[])`, [
        route,
        [first, second, old].map((id) => accountAgentId(id)),
      ])
    ).rows
      .map((row) => row.subject_id)
      .sort(),
  ).toEqual([accountAgentId(first), accountAgentId(second)].sort());
  expect((await pool.query('SELECT 1 FROM access.effect_delivery_home WHERE consumer=$1', [agent.name])).rows).toEqual(
    [],
  );
  expect(
    (await pool.query('SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=ANY($1::text[])', [workflowIds])).rows,
  ).toEqual([]);
}, 30_000);

test('Auth receives only the original suspended account, operation and credential floor on retry', async () => {
  const route = 0x7bf3;
  const partition = partitionOf(route);
  const accountId = await account(route);
  const staff = await account(0x7cf3);
  const operationKey = crypto.randomUUID();
  const action = 'account:suspend';
  await pool.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
     VALUES ($1,$2,$3,$4,'(,)',$3)`,
    [PLATFORM_RESOURCE.route, PLATFORM_RESOURCE.id, staff, action],
  );
  const access = admittedAccess({ actions: new Map([[action, { anonymous: false }]]) });
  const context = { pool, deadline: Date.now() + 15_000 };
  const actor = await authenticateAccount(access, context, {
    accountId: staff,
    clientId: 'native-delivery',
    scopes: [action],
  });
  const outcome = await createSuspensionCommands({ pool, access, clock: () => new Date() }).suspend(
    { ...context, actor },
    {
      accountId,
      key: crypto.randomUUID(),
      continuation: { operationKey, operationDigest: 'b'.repeat(64), commandKeyPrefix: 'wf:' + 'a'.repeat(64) },
    },
  );
  const status = async () =>
    (
      await pool.query(
        `SELECT state,coordinate_only FROM core.history_event_consumer
       WHERE partition_no=$1 AND consumer=$2 ORDER BY position`,
        [partition, sessions.name],
      )
    ).rows;
  await relayEffects(pool, effects, partition);
  await expect(deliverAccessEffect(pool, sessions)).rejects.toThrow('Auth reply lost');
  expect(await status()).toEqual([{ state: 'open', coordinate_only: false }]);
  await reopen(sessions.name);
  expect(await deliverAccessEffect(pool, sessions)).toBe(true);
  expect(await status()).toEqual([{ state: 'completed', coordinate_only: true }]);
  expect(attempts).toEqual([
    { accountId, operationKey },
    { accountId, operationKey },
  ]);

  // A real open slot with the right operation and receipt still cannot
  // borrow a different suspension floor from the original continuation.
  await pool.query(
    `WITH home AS (
       UPDATE core.partition SET position=position+1 WHERE partition_no=$1 RETURNING position,epoch
     )
     INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
     SELECT $1,position,0,1,epoch,gen_random_uuid(),'com.rezics.access.account.suspended.v1',$2,$3::jsonb FROM home`,
    [partition, accountId, JSON.stringify({ ...outcome.value, minimumAuthnEpoch: '9001' })],
  );
  await relayEffects(pool, effects, partition);
  await expect(deliverAccessEffect(pool, sessions)).rejects.toThrow('Committed suspension continuation unavailable');
  expect(attempts).toHaveLength(2);
  expect(await status()).toEqual([
    { state: 'completed', coordinate_only: true },
    { state: 'open', coordinate_only: false },
  ]);
  expect(
    (
      await pool.query(
        `SELECT 1 FROM dbos.workflow_status w JOIN core.history_event_consumer c ON c.workflow_id=w.workflow_uuid
       WHERE c.partition_no=$1 AND c.consumer=$2`,
        [partition, sessions.name],
      )
    ).rows,
  ).toEqual([]);
}, 30_000);
