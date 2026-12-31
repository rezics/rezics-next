import { expect, test } from 'bun:test';
import { registerAccountDiscoveryDelivery } from '../../src/access/account-discovery-delivery.ts';
import { createPool } from '../../src/database/pool.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { registerEffects, relayEffects, type NativeEffect } from '../../src/events/effects.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { SUBJECT_REVISED } from '../../src/semantic/events.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

test('discovery wakes close only fresh relay slots and leave the durable intent for the native worker', async () => {
  const database = await openIsolatedDatabase();
  const pool = createPool(database.url, { max: 1 });
  try {
    const native: NativeEffect[] = [];
    const wakes: Array<[string, number]> = [];
    registerAccountDiscoveryDelivery(
      {
        addNativeEffects(effects) {
          native.push(...effects);
        },
      },
      (kind, home) => wakes.push([kind, home]),
    );
    const effects = registerEffects(native, pool);
    const route = 60448;
    const partition = partitionOf(route);
    const accountId = newId(route);
    const subject = newId(route);
    await pool.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
      [route, accountId],
    );
    const pending = async () =>
      (
        await pool.query('SELECT revision FROM access.account_discovery_intent WHERE route=$1 AND account_id=$2', [
          route,
          accountId,
        ])
      ).rows;
    const intent = await pending();
    expect(intent).toHaveLength(1);
    const updated = 'com.rezics.access.account-updated.v1';
    const events = [
      { type: 'com.rezics.access.actor-activated.v1', subject: accountId, data: { accountId } },
      { type: SUBJECT_REVISED, subject, data: { id: subject, kind: 'adopt', revision: 1 } },
      { type: updated, subject: accountId, data: { accountId } },
      { type: updated, subject: accountId, data: { accountId } },
    ];
    const {
      rows: [source],
    } = await pool.query<{ epoch: number; position: string }>(
      `WITH home AS (
         UPDATE core.partition SET position=position+1 WHERE partition_no=$1 RETURNING partition_no,position,epoch
       )
       INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
       SELECT partition_no,position,seq-1,jsonb_array_length($2::jsonb),epoch,gen_random_uuid(),
              event->>'type',event->>'subject',event->'data'
       FROM home CROSS JOIN jsonb_array_elements($2::jsonb) WITH ORDINALITY AS e(event,seq)
       RETURNING epoch,position::text`,
      [partition, JSON.stringify(events)],
    );
    const home = { partition, epoch: source!.epoch, position: BigInt(source!.position) };
    const consumers = [
      'account_discovery_registration',
      'public_filter_statement_redrive',
      'account_discovery_redrive',
      'account_discovery_redrive',
    ];
    const ids = consumers.map((name, seq) => effectWorkflowId(home, seq, name));
    // The last sibling already belongs to a potentially payload-bearing workflow.
    await pool.query(
      'INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id) VALUES ($1,$2,3,$3,$4)',
      [partition, source!.position, consumers[3], ids[3]],
    );
    const receipts = async () =>
      (
        await pool.query(
          `SELECT event_seq,consumer,workflow_id,state,coordinate_only
       FROM core.history_event_consumer WHERE partition_no=$1 AND position=$2 ORDER BY event_seq`,
          [partition, source!.position],
        )
      ).rows;
    const prior = await receipts();
    const relay = () => relayEffects(pool, effects, partition);
    const admit = effects.admit!;
    // A substituted event cannot claim the receipt even if every coordinate
    // matches. The mismatch must also roll back both preceding native wakes.
    effects.admit = (client, envelopes, close) =>
      admit(
        client,
        envelopes.map((envelope) => ({
          ...envelope,
          events: envelope.events.map((event, index) => (index === 2 ? { ...event, id: crypto.randomUUID() } : event)),
        })),
        close,
      );
    await expect(relay()).rejects.toThrow('Account discovery wake receipt unavailable');
    expect(await receipts()).toEqual(prior);
    effects.admit = admit;
    wakes.length = 0;
    const enqueue = effects.enqueue;
    effects.enqueue = async () => {
      throw new Error('lost admission reply');
    };
    await expect(relay()).rejects.toThrow('lost admission reply');
    effects.enqueue = enqueue;
    expect(wakes).toEqual([
      ['account', partition],
      ['statement', partition],
      ['account', partition],
    ]);
    wakes.length = 0;
    const committed = consumers.map((consumer, event_seq) => ({
      event_seq,
      consumer,
      workflow_id: ids[event_seq],
      state: event_seq === 3 ? 'open' : 'completed',
      coordinate_only: event_seq !== 3,
    }));
    expect(await receipts()).toEqual(committed);
    expect(await relay()).toEqual({ status: 'read', envelopes: 1, position: home.position });
    expect(await receipts()).toEqual(committed);
    expect(wakes).toEqual([]);
    expect(await pending()).toEqual(intent);
    expect(
      (await pool.query('SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=ANY($1::text[])', [ids])).rows,
    ).toEqual([]);
  } finally {
    await closeDatabaseResources(() => pool.end(), database.close);
  }
}, 30_000);
