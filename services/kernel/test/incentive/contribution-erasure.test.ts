import { afterAll, expect, test } from 'bun:test';
import { createLifecycleCommands, LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { EFFECTS_CONSUMER, registerEffects, relayEffects, type NativeEffect } from '../../src/events/effects.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { contributionErasureWorkModule } from '../../src/incentive/contribution-erasure-work.ts';
import { createFirstPostIncentive } from '../../src/incentive/first-post.ts';
import { correctContributionXp, grantFirstPostXp } from '../../src/progression/track.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { createReceiptTestPool } from '../support/receipt-test-pool.ts';

const pool = createReceiptTestPool(process.env.DATABASE_URL!);
afterAll(() => pool.end());
const accountRoute = 0x7351;
const access = admittedAccess({ actions: LIFECYCLE_ACTIONS });

async function contributor() {
  const accountId = newId(accountRoute);
  await pool.query(
    `INSERT INTO access.account(route, account_id, kind, state, transaction_id)
     VALUES ($1, $2, 'actor', 'active', $2)`,
    [routeOf(accountId), accountId],
  );
  await pool.query(
    `INSERT INTO access.resource_grant(route, resource_id, subject_id, action, valid, transaction_id)
     VALUES ($1, $2, $2, 'account:delete', '(,)'::tstzrange, $2)`,
    [routeOf(accountId), accountId],
  );
  const sourceEventId = newId(16);
  const refused = async () => ({ status: 'refused', reason: 'not_eligible' }) as const;
  const incentive = createFirstPostIncentive(pool, {
    admit: async () => true,
    xp: refused,
    achievement: refused,
    test_credit: refused,
  });
  await incentive.admit({
    accountId,
    sourceEventId,
    postId: newId(16),
    occurredAt: new Date().toISOString(),
    original: { partition: 1, epoch: 1, position: '1', eventId: sourceEventId },
  });
  const receipt = await incentive.read(accountId);
  if (!receipt) throw new Error('Missing first-post fixture');
  const { entryId } = await grantFirstPostXp(pool, { accountId, sourceEventId, actionId: receipt.actions.xp.actionId });
  await correctContributionXp(pool, {
    accountId,
    actionId: newId(accountRoute),
    grantEntryId: entryId,
    reason: 'source_withdrawn',
  });
  return accountId;
}

async function copies(accountId: string) {
  const { rows } = await pool.query(
    `SELECT (SELECT count(*)::int FROM incentive.first_post WHERE account_id = $1) AS claims,
            (SELECT count(*)::int FROM incentive.first_post_action WHERE account_id = $1) AS actions,
            (SELECT count(*)::int FROM progression.xp_entry WHERE account_id = $1) AS entries`,
    [accountId],
  );
  return rows[0];
}

test('the native tombstone erases only the contributor before the effects checkpoint, including relay replay', async () => {
  const accountId = await contributor();
  const other = await contributor();
  const retained = { claims: 1, actions: 3, entries: 2 };
  const erased = { claims: 0, actions: 0, entries: 0 };
  const actor = await authenticateAccount(
    access,
    { pool, deadline: Date.now() + 10000 },
    { accountId, clientId: 'contribution-erasure-test', scopes: [...LIFECYCLE_ACTIONS.keys()] },
  );
  const { partition, epoch, position } = await createLifecycleCommands({ pool, access }).tombstone(
    { actor, deadline: Date.now() + 10000 },
    { accountId, key: Bun.randomUUIDv7() },
  );
  const previous = (position - 1n).toString();
  await pool.query(
    `INSERT INTO core.consumer_checkpoint(partition_no, consumer, position, epoch) VALUES ($1, $2, $3, $4)
     ON CONFLICT (partition_no, consumer) DO UPDATE SET position = excluded.position, epoch = excluded.epoch`,
    [partition, EFFECTS_CONSUMER, previous, position === 1n ? null : epoch],
  );
  async function checkpoint() {
    const { rows } = await pool.query<{ position: string }>(
      'SELECT position::text FROM core.consumer_checkpoint WHERE partition_no = $1 AND consumer = $2',
      [partition, EFFECTS_CONSUMER],
    );
    return rows[0]!.position;
  }
  async function transfer() {
    const { rows } = await pool.query<{ state: string }>(
      'SELECT state FROM core.history_event_consumer WHERE partition_no = $1 AND position = $2 AND consumer = $3',
      [partition, position.toString(), contributionErasureWorkModule.name],
    );
    return rows.map(({ state }) => state);
  }

  const declarations: NativeEffect[] = [];
  contributionErasureWorkModule.register({ addNativeEffects: (effects) => declarations.push(...effects) });
  const effect = declarations[0]!;
  const rolledBack = new Error('Interrupted inside the relay admission transaction');
  let original: CloudEvent | undefined;
  let deliveries = 0;
  const effects = registerEffects(
    [
      {
        ...effect,
        async admit(tx, event) {
          original = event;
          deliveries++;
          await effect.admit(tx, event);
          if (deliveries === 1) throw rolledBack;
        },
      },
    ],
    pool,
  );

  await expect(relayEffects(pool, effects, partition)).rejects.toThrow(rolledBack.message);
  expect(await checkpoint()).toBe(previous);
  expect(await transfer()).toEqual([]);
  expect(await copies(accountId)).toEqual(retained);
  if (!original) throw new Error('Missing original tombstone');

  const client = await pool.connect();
  try {
    await expect(effect.admit(client, { ...original, subject: other })).rejects.toThrow(
      'Invalid contribution erasure envelope',
    );
    await effect.admit(client, { ...original, id: newId(accountRoute) });
    const { subject: _subject, ...event } = original;
    await effects.admit?.(client, [
      {
        partition,
        epoch,
        position,
        events: [{ ...event, type: 'com.rezics.history.minimized.v1', data: {} }],
      },
    ]);
  } finally {
    client.release();
  }
  expect(deliveries).toBe(1);
  expect(await copies(accountId)).toEqual(retained);

  const lostCheckpoint = new Error('Interrupted after purge committed, before checkpoint');
  await expect(
    relayEffects(pool, effects, partition, (progress) => {
      if (progress.stage === 'enqueue') throw lostCheckpoint;
    }),
  ).rejects.toThrow(lostCheckpoint.message);
  expect(await checkpoint()).toBe(previous);
  expect(await transfer()).toEqual(['transferred']);
  expect(await copies(accountId)).toEqual(erased);
  expect(await copies(other)).toEqual(retained);

  expect(await relayEffects(pool, effects, partition)).toMatchObject({ status: 'read', position });
  expect(await checkpoint()).toBe(position.toString());
  expect(deliveries).toBe(3);
  expect(await copies(accountId)).toEqual(erased);
  expect(await copies(other)).toEqual(retained);
});
