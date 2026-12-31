import { afterAll, expect, spyOn, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createPool, withConnection, withQueryAccounting } from '../../src/database/pool.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import {
  ACCOUNT_DISCOVERY_RETRY_MS as RETRY,
  ACCOUNT_DISCOVERY_START_DELAY_MS as START,
  consumeAccountDiscoveryClaim,
  registerAccountDiscoveryWork,
} from '../../src/access/account-discovery-work.ts';
import type { NativeEffect } from '../../src/events/effects.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import type { WorkContext, WorkService } from '../../src/work/registry.ts';
import { admittedAccess } from '../support/admitted-access.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';

const pool = createPool(process.env.DATABASE_URL!);
configureTestReceiptKeys(pool);
const {
  accountDiscoverySource,
  readAccountDiscoveryBindings,
  readAccountDiscoverySummaries,
  readAccountDiscoveryWitness,
  redriveAccountDiscovery,
} = composeSearchNativePorts();
const source = accountDiscoverySource(pool);
afterAll(() => pool.end());

async function seed(route: number, handle: string | null = null) {
  const id = newId(route);
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,handle,display_name,transaction_id)
    VALUES($1,$2,'actor','active',$3,'Discovery display',$2)`,
    [route, id, handle],
  );
  return id;
}

// These focused producer cases use the ordinary native fixture primitives; the
// existing frozen mixed-query suite remains the Search integration proof.
test('current exact claims supply handles while bad claims leave eligible display identities', async () => {
  const route = 62112;
  const partition = partitionOf(route);
  const handle = `discovery_${newId(route).replaceAll('-', '')}`;
  const id = await seed(route, handle);
  const other = await seed(route + 16);
  const claimRoute = createHash('sha256').update(handle).digest().readUInt16BE(0);
  try {
    expect((await source.read(partition, [id, id])).accounts).toMatchObject([
      { id, handle: null, displayName: 'Discovery display' },
    ]);
    await pool.query(
      `INSERT INTO access.handle_claim(route,normalized_handle,account_id,state,transaction_id)
      VALUES($1,$2,$3,'active',$3)`,
      [claimRoute, handle, id],
    );
    expect((await source.read(partition, [id])).accounts[0]?.handle).toBe(handle);
    const homes = [
      { partition: partition + 1, ids: [other] },
      { partition, ids: [id, newId(route)] },
    ];
    expect(await source.readHomes!(homes)).toEqual(
      await Promise.all(homes.map(({ partition, ids }) => source.read(partition, ids))),
    );
    const binding = (await readAccountDiscoveryBindings(pool, partition, [id])).get(id)!;
    expect(binding.claim?.route).toBe(claimRoute);
    expect(binding.consumedClaimRevision).toBe(0n);
    await pool.query(
      `UPDATE access.handle_claim SET state='reserved',reserved_until=now()+interval '1 day'
      WHERE route=$1 AND normalized_handle=$2`,
      [claimRoute, handle],
    );
    expect((await source.read(partition, [id])).accounts).toMatchObject([{ id, handle: null }]);
  } finally {
    await pool.query('DELETE FROM access.handle_claim WHERE route=$1 AND normalized_handle=$2', [claimRoute, handle]);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, id]);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route + 16, other]);
  }
});

test('one Account page keeps exact home order, omissions and foreign handle ownership', async () => {
  const route = 62144;
  const spelling = `route_${newId(route).replaceAll('-', '')}`;
  const address = createHash('sha256').update(spelling).digest().readUInt16BE(0);
  const visible = await seed(route, spelling);
  const fenced = await seed(route);
  const other = await seed(route + 16);
  const homes = [
    { partition: partitionOf(route + 16), ids: [other, other] },
    { partition: partitionOf(route), ids: [newId(route), fenced, visible] },
  ];
  try {
    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [route, fenced]);
    await pool.query(
      `INSERT INTO access.handle_claim(route,normalized_handle,account_id,state,transaction_id)
       VALUES($1,$2,$3,'active',$3)`,
      [address, spelling, other],
    );
    const statements: string[] = [];
    const result = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _, dispatch) {
          if (/\b(?:access\.(?:account|handle_claim)|core\.partition)\b/.test(sql)) statements.push(sql);
          return dispatch();
        },
      },
      () => source.readHomes!(homes),
    );
    expect(statements).toHaveLength(1);
    expect(result).toEqual(await Promise.all(homes.map(({ partition, ids }) => source.read(partition, ids))));
    expect(result[1]!.accounts).toMatchObject([{ id: visible, handle: null }]);
    expect(result[0]!.accounts).toMatchObject([{ id: other, handle: null }]);
    const empty = await source.readHomes!([{ partition: partitionOf(route), ids: [fenced, newId(route)] }]);
    expect(empty[0]!.accounts).toEqual([]);
    expect(empty[0]!.position).toBe(result[1]!.position);

    // Exercise unavailable owners without moving a shared test partition.
    const refuse = (which: 'claim' | 'source') =>
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _, dispatch) {
            const reply = await dispatch();
            if (
              sql.includes('/* access.account-discovery-page */') &&
              reply &&
              typeof reply === 'object' &&
              'rows' in reply &&
              Array.isArray(reply.rows)
            ) {
              for (const item of reply.rows) {
                if (item.requested === visible) Object.assign(item, { claim_state: 'fenced', claim: null });
                if (which === 'source' && !item.account)
                  Object.assign(item, { write_state: 'moved', moved_to: 'receiver' });
              }
            }
            return reply;
          },
        },
        () => source.readHomes!(homes),
      );
    await expect(refuse('claim')).rejects.toMatchObject({ reason: 'fenced', partition: partitionOf(address) });
    await expect(refuse('source')).rejects.toMatchObject({
      reason: 'moved',
      partition: partitionOf(route),
      movedTo: 'receiver',
    });
  } finally {
    await pool.query('DELETE FROM access.handle_claim WHERE route=$1 AND normalized_handle=$2', [address, spelling]);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=ANY($2::uuid[])', [
      route,
      [visible, fenced],
    ]);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route + 16, other]);
  }
});

test.each([true, 'verified-agent', false] as const)('claim withdrawal for Account context %s', async (context) => {
  const route = 62160;
  const spelling = `close_${newId(route).replaceAll('-', '')}`;
  const address = createHash('sha256').update(spelling).digest().readUInt16BE(0);
  const account = await seed(route, spelling);
  const other = await seed(route + 16);
  const writer = createPool(process.env.DATABASE_URL!, { max: 1 });
  try {
    await pool.query(
      `INSERT INTO access.handle_claim(route,normalized_handle,account_id,state,transaction_id)
       VALUES($1,$2,$3,'active',$3)`,
      [address, spelling, account],
    );
    let observations = 0;
    const result = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _, dispatch) {
          const result = await dispatch();
          if (sql.includes('/* access.account-discovery-page */') && ++observations === 1)
            await writer.query(
              `UPDATE access.handle_claim SET state='reserved',reserved_until=now()+interval '1 day'
               WHERE route=$1 AND normalized_handle=$2`,
              [address, spelling],
            );
          return result;
        },
      },
      () =>
        readAccountDiscoverySummaries(
          {
            pool,
            access: admittedAccess({ actions: new Map() }),
            routeKey: new Uint8Array(32).fill(83),
            deadline: Date.now() + 10_000,
            actor: { kind: 'anonymous' },
          },
          [account, other, account],
          { context, coLocatedHomes: true },
        ),
    );
    expect(observations).toBe(2);
    expect(result.get(account)).toBeNull();
    expect(result.get(other)?.id).toBe(other);
    expect(result.get(other)?.context !== undefined).toBe(context === true);
  } finally {
    await writer.end();
    await pool.query('DELETE FROM access.handle_claim WHERE route=$1 AND normalized_handle=$2', [address, spelling]);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, account]);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route + 16, other]);
  }
});

test('native census, bounded lookahead, fences, rollback and restoration agree', async () => {
  const route = 62128;
  const partition = partitionOf(route);
  const baseline = (await source.count(partition)).count;
  const first = await seed(route);
  const second = await seed(route);
  try {
    expect((await source.count(partition)).count).toBe(baseline + 2);
    const page = await source.page(partition, null, 1);
    expect(page.accounts.length).toBe(1);
    expect(page.next).not.toBeNull();
    const following = await source.page(partition, page.next, 100);
    expect(following.accounts.some(({ id }) => id === page.accounts[0]!.id)).toBe(false);
    const revision = (await source.read(partition, [first])).accounts[0]!.revision;
    const witness = (await readAccountDiscoveryWitness(pool, [partition])).get(partition)!;
    await withConnection(pool, async (client) => {
      await client.query('BEGIN');
      await client.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
        route,
        first,
      ]);
      await client.query('ROLLBACK');
    });
    expect((await source.count(partition)).count).toBe(baseline + 2);
    expect((await source.read(partition, [first])).accounts[0]!.revision).toBe(revision);
    expect((await readAccountDiscoveryWitness(pool, [partition])).get(partition)).toEqual(witness);
    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [route, first]);
    expect((await source.read(partition, [first])).accounts).toEqual([]);
    expect((await source.count(partition)).count).toBe(baseline + 1);
    await pool.query('UPDATE access.account SET authn_fenced=false WHERE route=$1 AND account_id=$2', [route, first]);
    expect((await source.read(partition, [first])).accounts[0]!.revision).toBeGreaterThan(revision);
    expect((await source.count(partition)).count).toBe(baseline + 2);
  } finally {
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=ANY($2::uuid[])', [
      route,
      [first, second],
    ]);
  }
});

test('foreign claim redrive advances the Account once and permanently consumes replay', async () => {
  const route = 62144;
  const partition = partitionOf(route);
  const handle = `discovery_${newId(route).replaceAll('-', '')}`;
  const id = await seed(route, handle);
  const claimRoute = createHash('sha256').update(handle).digest().readUInt16BE(0);
  try {
    await pool.query(
      `INSERT INTO access.handle_claim(route,normalized_handle,account_id,state,transaction_id)
      VALUES($1,$2,$3,'active',$3)`,
      [claimRoute, handle, id],
    );
    const intent = (
      await pool.query<{ revision: string }>(
        'SELECT revision::text FROM access.account_discovery_claim_intent WHERE route=$1 AND account_id=$2',
        [claimRoute, id],
      )
    ).rows[0]!;
    const input = { route: claimRoute, accountId: id, revision: intent.revision };
    const before = (await source.read(partition, [id])).accounts[0]!.revision;
    expect(await consumeAccountDiscoveryClaim({ pool }, input)).toBe(true);
    const after = (await source.read(partition, [id])).accounts[0]!.revision;
    expect(after).toBeGreaterThan(before);
    await consumeAccountDiscoveryClaim({ pool }, input);
    expect((await source.read(partition, [id])).accounts[0]!.revision).toBe(after);
    const binding = (await readAccountDiscoveryBindings(pool, partition, [id])).get(id)!;
    expect(binding.consumedClaimRevision).toBeGreaterThanOrEqual(binding.claim!.revision);
    await redriveAccountDiscovery({ pool }, partitionOf(claimRoute));
    expect(
      (
        await pool.query('SELECT 1 FROM access.account_discovery_claim_intent WHERE route=$1 AND account_id=$2', [
          claimRoute,
          id,
        ])
      ).rowCount,
    ).toBe(0);
    expect(await consumeAccountDiscoveryClaim({ pool }, input)).toBe(false);
    expect((await source.read(partition, [id])).accounts[0]!.revision).toBe(after);
  } finally {
    await pool.query('DELETE FROM access.handle_claim WHERE route=$1 AND normalized_handle=$2', [claimRoute, handle]);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, id]);
  }
});

test('a fence withdraws the Account during delivery backoff and recovery delivers only the current revision', async () => {
  const route = 62160,
    home = partitionOf(route),
    id = await seed(route);
  const read = async () => {
    const summaries = await readAccountDiscoverySummaries(
      {
        pool,
        access: admittedAccess({ actions: new Map() }),
        routeKey: new Uint8Array(32).fill(83),
        deadline: Date.now() + 10_000,
        actor: { kind: 'anonymous' },
      },
      [id],
      { context: true, coLocatedHomes: true },
    );
    return summaries.get(id);
  };
  const log = spyOn(console, 'error').mockImplementation(() => {});
  let now = 0,
    due = Infinity;
  let next: (() => Promise<void>) | undefined;
  let start!: () => WorkService | Promise<WorkService>;
  let effects: NativeEffect[] = [];
  registerAccountDiscoveryWork(
    {
      pool,
      clock: () => new Date(),
      addNativeEffects(value: NativeEffect[]) {
        effects = value;
      },
      addService(value: typeof start) {
        start = value;
      },
    } as unknown as WorkContext,
    {
      now: () => now,
      schedule(run, delay) {
        next = run;
        due = now + delay;
        return () => {
          next = undefined;
          due = Infinity;
        };
      },
    },
  );
  const advance = async (ms: number) => {
    now += ms;
    if (due > now) return;
    const run = next!;
    next = undefined;
    due = Infinity;
    await run();
  };
  const pending = async () =>
    (
      await pool.query<{ revision: string }>(
        'SELECT revision::text FROM access.account_discovery_intent WHERE route=$1 AND account_id=$2',
        [route, id],
      )
    ).rows;
  const events = async () =>
    (
      await pool.query<{ data: { revision: string } }>(
        `SELECT data FROM core.outbox WHERE partition_no=$1 AND subject=$2
     AND type='com.rezics.access.account-discovery-changed.v1'`,
        [home, id],
      )
    ).rows;
  let failures = 0;
  const service = await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      async query(sql, operands, dispatch) {
        const result = await dispatch();
        if (!failures && sql.startsWith('DELETE FROM access.account_discovery_intent') && operands[1] === id) {
          failures++;
          throw new Error('injected unexpected database failure after DELETE');
        }
        return result;
      },
    },
    async () => start(),
  );
  try {
    const original = await pending();
    expect(original).toHaveLength(1);
    const redrive = effects.find((effect) => effect.name === 'account_discovery_redrive')!;
    await redrive.run!({ type: 'com.rezics.access.account-updated.v1', data: { accountId: id } } as CloudEvent);
    await advance(START);
    expect(failures).toBe(1);
    expect(await pending()).toEqual(original);
    expect(await events()).toEqual([]);
    expect(due).toBe(now + RETRY);
    expect((await read())?.id).toBe(id);
    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [route, id]);
    expect((await source.read(home, [id])).accounts).toEqual([]);
    expect(await read()).toBeNull();
    const current = await pending();
    expect(BigInt(current[0]!.revision)).toBeGreaterThan(BigInt(original[0]!.revision));
    await advance(RETRY - 1);
    expect(await pending()).toEqual(current);
    expect(await events()).toEqual([]);
    await advance(1); // No second wakeup is supplied.
    expect(await pending()).toEqual([]);
    expect(await events()).toEqual([{ data: expect.objectContaining({ revision: current[0]!.revision }) }]);
    expect(await read()).toBeNull();
  } finally {
    await service.stop();
    log.mockRestore();
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, id]);
  }
  expect(due).toBe(Infinity);
});
