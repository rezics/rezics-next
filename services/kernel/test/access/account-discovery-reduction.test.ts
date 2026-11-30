import { createReceiptTestPool } from '../support/receipt-test-pool.ts';
import { afterAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { migrate } from '../../scripts/database.ts';
import { dropTestDatabase } from '../support/drop-test-database.ts';
import {
  readAccountDiscoveryReductionBinding,
  type AccountDiscoveryReductionBinding,
} from '../../src/access/account-discovery-reduction.ts';
import {
  accountDiscoverySource,
  readAccountDiscoveryBindings,
  readAccountDiscoveryRepairObservation,
  readAccountDiscoveryRepairObservations,
  retainedAccountDiscoveryRepairCurrent,
} from '../../src/access/account-discovery-source.ts';
import { redriveAccountDiscovery } from '../../src/access/account-discovery-work.ts';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import { withConnection } from '../../src/database/pool.ts';
import { newId, partitionOf } from '../../src/route/route.ts';

const pool = createReceiptTestPool(process.env.DATABASE_URL!);
const source = accountDiscoverySource(pool);
const read = (partitions: readonly number[], database = pool) =>
  readAccountDiscoveryReductionBinding(database, partitions, { deadline: Date.now() + 2000 });
const head = (binding: AccountDiscoveryReductionBinding, partition: number) =>
  binding.heads.find((entry) => entry.partition === partition)!;
afterAll(() => pool.end());

async function seed(route: number, handle: string | null = null) {
  const id = newId(route);
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,handle,display_name,transaction_id)
     VALUES($1,$2,'actor','active',$3,'Original display',$2)`,
    [route, id, handle],
  );
  return id;
}

test('native repair observes Account keys across homes and rechecks a fenced key', async () => {
  const firstRoute = 61760;
  const secondRoute = 61792;
  const first = await seed(firstRoute);
  const second = await seed(secondRoute);
  const missing = newId(firstRoute);
  const context = () => ({ deadline: Date.now() + 5000 });
  try {
    const original = await readAccountDiscoveryRepairObservations(pool, [first, second, missing], context());
    expect(original.get(first)).toEqual(await readAccountDiscoveryRepairObservation(pool, first, context()));
    expect(original.get(second)?.account?.id).toBe(second);
    expect(original.get(missing)).toMatchObject({ id: missing, account: null, binding: null });
    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
      firstRoute,
      first,
    ]);
    const fenced = await readAccountDiscoveryRepairObservations(pool, [first, second, missing], context());
    expect(fenced.get(first)).toMatchObject({ id: first, account: null, binding: null });
    expect(fenced.get(first)!.head.revision).toBeGreaterThan(original.get(first)!.head.revision);
    expect(fenced.get(second)).toEqual(original.get(second));
    expect(retainedAccountDiscoveryRepairCurrent(original.get(first)!, fenced.get(first)!)).toBe(false);
    expect(fenced.get(missing)!.head.revision).toBeGreaterThan(original.get(missing)!.head.revision);
    expect(retainedAccountDiscoveryRepairCurrent(original.get(missing)!, fenced.get(missing)!)).toBe(true);
  } finally {
    await pool.query('DELETE FROM access.account WHERE (route,account_id) IN (($1,$2),($3,$4))', [
      firstRoute,
      first,
      secondRoute,
      second,
    ]);
  }
});

test('bounded native binding copies sorted full home coverage, including empty populations', async () => {
  const requested = Array.from({ length: 100 }, (_, index) => 3900 + index).reverse();
  const binding = await read([...requested, requested[0]!]);
  requested.reverse();
  expect(binding.owner).toBe('accounts');
  expect(binding.heads.map(({ partition }) => partition)).toEqual(requested);
  expect(Object.isFrozen(binding)).toBe(true);
  expect(Object.isFrozen(binding.heads)).toBe(true);
  expect(binding.heads.every(Object.isFrozen)).toBe(true);
  const native = await pool.query<{ epoch: number; revision: string; claimRevision: string }>(
    `SELECT epoch FROM core.partition WHERE partition_no=$1`,
    [requested[0]],
  );
  expect(binding.heads[0]!.epoch).toBe(native.rows[0]!.epoch);
  expect(binding.heads.every(({ revision, claimRevision }) => revision > 0n && claimRevision > 0n)).toBe(true);
  await expect(read([])).rejects.toBeInstanceOf(RangeError);
  await expect(read(Array.from({ length: 101 }, (_, index) => index))).rejects.toBeInstanceOf(RangeError);
  for (const invalid of [-1, 4096, 1.5, NaN]) await expect(read([invalid])).rejects.toBeInstanceOf(RangeError);
  await expect(readAccountDiscoveryReductionBinding(pool, [3900], { deadline: Date.now() - 1 })).rejects.toBeInstanceOf(
    AccessUnavailableError,
  );
  await expect(readAccountDiscoveryReductionBinding(pool, [3900], { deadline: Infinity })).rejects.toBeInstanceOf(
    TypeError,
  );
});

test('native Account reduction binding includes excluded and order populations and never reuses restored heads', async () => {
  const route = 62160;
  const partition = partitionOf(route);
  const id = await seed(route);
  try {
    const original = await read([partition]);
    await withConnection(pool, async (client) => {
      await client.query('BEGIN');
      try {
        await client.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [route, id]);
      } finally {
        await client.query('ROLLBACK');
      }
    });
    expect(await read([partition])).toEqual(original);
    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [route, id]);
    expect((await source.read(partition, [id])).accounts).toEqual([]);
    const reduced = await read([partition]);
    expect(head(reduced, partition).revision).toBeGreaterThan(head(original, partition).revision);
    // An excluded row still affects NOT/zero-hit/count and future name/id order.
    await pool.query("UPDATE access.account SET display_name='Earlier name' WHERE route=$1 AND account_id=$2", [
      route,
      id,
    ]);
    const renamed = await read([partition]);
    expect(head(renamed, partition).revision).toBeGreaterThan(head(reduced, partition).revision);
    expect(head(renamed, partition).claimRevision).toBe(head(original, partition).claimRevision);
    await pool.query(
      "UPDATE access.account SET authn_fenced=false,display_name='Original display' WHERE route=$1 AND account_id=$2",
      [route, id],
    );
    expect((await source.read(partition, [id])).accounts).toMatchObject([
      { id, handle: null, displayName: 'Original display' },
    ]);
    const restored = await read([partition]);
    expect(head(restored, partition).revision).toBeGreaterThan(head(renamed, partition).revision);
    // Native restoration can serve a fresh query, but cannot equal the original
    // immutable capture. Source must retain that original rather than latest ACK.
    expect(restored).not.toEqual(original);
    expect(await read([partition])).toEqual(restored);
    expect(head(original, partition).revision).toBeLessThan(head(reduced, partition).revision);
  } finally {
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, id]);
  }
});

test('exact-claim reductions advance their foreign home before delivery and repair never revives the original binding', async () => {
  const route = 62176;
  const partition = partitionOf(route);
  let handle: string;
  let claimRoute: number;
  do {
    handle = `reduction_${newId(route).replaceAll('-', '')}`;
    claimRoute = createHash('sha256').update(handle).digest().readUInt16BE(0);
  } while (partitionOf(claimRoute) === partition);
  const claimPartition = partitionOf(claimRoute);
  const id = await seed(route, handle);
  const insert = () =>
    pool.query(
      `INSERT INTO access.handle_claim(route,normalized_handle,account_id,state,transaction_id)
     VALUES($1,$2,$3,'active',$3)`,
      [claimRoute, handle, id],
    );
  try {
    await insert();
    await redriveAccountDiscovery({ pool }, claimPartition);
    expect((await source.read(partition, [id])).accounts[0]!.handle).toBe(handle);
    const original = await read([partition, claimPartition]);
    let previous = original;
    // Pending, former/reserved, release and reactivation are actual claim writers.
    for (const assignment of [
      "state='pending',expires_at=now()+interval '1 day',reserved_until=NULL",
      "state='reserved',expires_at=NULL,reserved_until=now()+interval '1 day',former_until=now()+interval '1 hour'",
    ]) {
      await pool.query(`UPDATE access.handle_claim SET ${assignment} WHERE route=$1 AND normalized_handle=$2`, [
        claimRoute,
        handle,
      ]);
      expect((await source.read(partition, [id])).accounts).toMatchObject([{ id, handle: null }]);
      const changed = await read([partition, claimPartition]);
      expect(head(changed, claimPartition).claimRevision).toBeGreaterThan(head(previous, claimPartition).claimRevision);
      expect(head(changed, partition)).toEqual(head(original, partition));
      previous = changed;
    }
    await pool.query('DELETE FROM access.handle_claim WHERE route=$1 AND normalized_handle=$2', [claimRoute, handle]);
    const released = await read([partition, claimPartition]);
    expect(head(released, claimPartition).claimRevision).toBeGreaterThan(head(previous, claimPartition).claimRevision);
    await insert();
    const restored = await read([partition, claimPartition]);
    expect(head(restored, claimPartition).claimRevision).toBeGreaterThan(head(released, claimPartition).claimRevision);
    expect(head(restored, partition)).toEqual(head(original, partition));
    expect((await source.read(partition, [id])).accounts[0]!.handle).toBe(handle);
    const stale = (await readAccountDiscoveryBindings(pool, partition, [id])).get(id)!;
    expect(stale.consumedClaimRevision).toBeLessThan(stale.claim!.revision);
    // Current native claim heads invalidate the old capture even before the
    // Account writer catches up; an account-only page cannot cover claim homes.
    expect(restored).not.toEqual(original);
    await redriveAccountDiscovery({ pool }, claimPartition);
    const repaired = await read([partition, claimPartition]);
    const current = (await readAccountDiscoveryBindings(pool, partition, [id])).get(id)!;
    expect(current.consumedClaimRevision).toBeGreaterThanOrEqual(current.claim!.revision);
    expect(head(repaired, partition).revision).toBeGreaterThan(head(original, partition).revision);
    expect(head(repaired, claimPartition)).toEqual(head(restored, claimPartition));
    expect(repaired).not.toEqual(original);
    expect(await read([partition, claimPartition])).toEqual(repaired);
  } finally {
    await pool.query('DELETE FROM access.handle_claim WHERE route=$1 AND normalized_handle=$2', [claimRoute, handle]);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, id]);
  }
});

test('missing, moved, fenced, partial and uninstalled claim homes refuse instead of returning partial evidence', async () => {
  const other = 3888;
  const partition = 3889;
  const missing = 3890;
  const original = await read([partition]);
  const epoch = head(original, partition).epoch;
  const name = `account_reduction_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = '/postgres';
  const owner = new Client({ connectionString: url.href });
  url.pathname = `/${name}`;
  await owner.connect();

  const temporary = resolve(import.meta.dir, '../../../../.temp');
  let bootstrap: string | undefined;
  const receiver = createReceiptTestPool(url.href);
  try {
    // Stage the receiving topology before the native migrations admit its lineage.
    // The missing home has never been registered in this deployment.
    mkdirSync(temporary, { recursive: true });
    bootstrap = mkdtempSync(resolve(temporary, 'account-reduction-'));
    const initialMigrations = resolve(bootstrap, 'db/migrations');
    mkdirSync(initialMigrations, { recursive: true });
    const initialMigration = '0001_core_partition.sql';
    symlinkSync(
      resolve(import.meta.dir, '../../db/migrations', initialMigration),
      resolve(initialMigrations, initialMigration),
    );
    migrate(url.href, bootstrap);
    await withConnection(receiver, async (client) => {
      await client.query('UPDATE core.partition SET epoch=$2 WHERE partition_no=$1', [partition, epoch + 1]);
      await client.query('DELETE FROM core.partition WHERE partition_no=$1', [missing]);
    });
    migrate(url.href);

    // The receiving deployment has admitted the next epoch. Its outgoing route
    // stays at the old epoch until activation matches that admitted lineage.
    await receiver.query(
      "UPDATE core.partition SET write_state='moved',moved_to='elsewhere',epoch=$2 WHERE partition_no=$1",
      [partition, epoch],
    );
    await expect(read([other, partition], receiver)).rejects.toMatchObject({
      name: 'CommandUnavailableError',
      reason: 'moved',
      partition,
      movedTo: 'elsewhere',
    });
    await receiver.query("UPDATE core.partition SET write_state='fenced',moved_to=NULL WHERE partition_no=$1", [
      partition,
    ]);
    await expect(read([other, partition], receiver)).rejects.toMatchObject({
      name: 'CommandUnavailableError',
      reason: 'fenced',
      partition,
    });
    await expect(
      receiver.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [partition]),
    ).rejects.toMatchObject({ code: '23514' });
    await receiver.query("UPDATE core.partition SET write_state='active',epoch=$2 WHERE partition_no=$1", [
      partition,
      epoch + 1,
    ]);
    const movedBack = await read([partition], receiver);
    expect(head(movedBack, partition).epoch).toBe(epoch + 1);
    expect(movedBack).not.toEqual(original);
    expect((await read([other, partition], receiver)).heads.map((entry) => entry.partition)).toEqual([
      other,
      partition,
    ]);
    const unavailable = { name: 'AccessUnavailableError', reason: 'contention' };
    const missingHome = await receiver.query('SELECT 1 FROM core.partition WHERE partition_no=$1', [missing]);
    expect(missingHome.rowCount).toBe(0);
    await expect(read([other, missing], receiver)).rejects.toMatchObject(unavailable);

    await receiver.query('UPDATE access.account_discovery_population SET claim_revision=0 WHERE partition_no=$1', [
      partition,
    ]);
    await expect(read([other, partition], receiver)).rejects.toMatchObject(unavailable);
    const complete = async () =>
      (
        await receiver.query<{ current: boolean }>(
          'SELECT access.discovery_population_current(pg_current_snapshot()) AS current',
        )
      ).rows[0]!.current;
    expect(await complete()).toBe(false);
    await receiver.query('UPDATE access.account_discovery_population SET claim_revision=1 WHERE partition_no=$1', [
      partition,
    ]);
    expect(await complete()).toBe(true);
    const removed = await receiver.query('DELETE FROM access.account_discovery_population WHERE partition_no=$1', [
      partition,
    ]);
    expect(removed.rowCount).toBe(1);
    expect(await complete()).toBe(false);
    await expect(read([other, partition], receiver)).rejects.toMatchObject(unavailable);
  } finally {
    try {
      await receiver.end();
      await dropTestDatabase(owner, name);
    } finally {
      await owner.end();
      if (bootstrap) rmSync(bootstrap, { recursive: true, force: true });
    }
  }
}, 60_000);

test('additions preserve fresh mixed captures and the original cut still detects a late commit', async () => {
  const route = 62208;
  const id = newId(route);
  const handle = 'add_' + id.replaceAll('-', '');
  const claimRoute = createHash('sha256').update(handle).digest().readUInt16BE(0);
  const revision = async (home: number) =>
    BigInt(
      (
        await pool.query<{ value: string }>(
          `SELECT coalesce((SELECT enqueue_revision FROM semantic.public_filter_privacy_pending
      WHERE partition_no=$1 AND input_key='["domain","accounts"]'),0)::text AS value`,
          [partitionOf(home)],
        )
      ).rows[0]!.value,
    );
  const snapshot = async () =>
    (await pool.query<{ value: string }>('SELECT pg_current_snapshot()::text AS value')).rows[0]!.value;
  const visible = async (cut: string) =>
    (
      await pool.query<{ yes: boolean }>('SELECT access.account_discovery_additions_visible($1::pg_snapshot) AS yes', [
        cut,
      ])
    ).rows[0]!.yes;
  const writer = await pool.connect();
  const insert = `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
    VALUES ($1,$2,'actor','pending',$2)`;
  try {
    const original = await snapshot();
    await writer.query('BEGIN');
    await writer.query(insert, [route, id]);
    await writer.query('ROLLBACK');
    expect(await visible(original)).toBe(true);
    const before = await revision(route);
    await writer.query('BEGIN');
    await writer.query('SELECT pg_current_xact_id()');
    const cut = await snapshot();
    await writer.query(insert, [route, id]);
    await writer.query('COMMIT');
    expect(await visible(cut)).toBe(false);
    expect(await visible(await snapshot())).toBe(true);
    await pool.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [route, id]);
    expect(await revision(route)).toBe(before);
    const claimBefore = await revision(claimRoute);
    await pool.query(
      `INSERT INTO access.handle_claim(route,normalized_handle,account_id,state,transaction_id)
      VALUES($1,$2,$3,'active',$3)`,
      [claimRoute, handle, id],
    );
    expect(await revision(claimRoute)).toBe(claimBefore);
    await redriveAccountDiscovery({ pool }, partitionOf(claimRoute));
    expect(await revision(route)).toBe(before);
    await pool.query(
      'UPDATE access.account SET discovery_revision=discovery_revision WHERE route=$1 AND account_id=$2',
      [route, id],
    );
    expect(await revision(route)).toBe(before + 1n);
    await pool.query("UPDATE access.account SET display_name='Reduced' WHERE route=$1 AND account_id=$2", [route, id]);
    expect(await revision(route)).toBe(before + 2n);
    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [route, id]);
    expect(await revision(route)).toBe(before + 3n);
    await pool.query('UPDATE access.account SET authn_fenced=false WHERE route=$1 AND account_id=$2', [route, id]);
    expect(await revision(route)).toBe(before + 3n);
    const priorClaim = await revision(claimRoute);
    await pool.query('DELETE FROM access.handle_claim WHERE route=$1 AND normalized_handle=$2', [claimRoute, handle]);
    expect(await revision(claimRoute)).toBe(priorClaim + 1n);
    const priorDelete = await revision(route);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, id]);
    expect(await revision(route)).toBe(priorDelete + 1n);
  } finally {
    await writer.query('ROLLBACK');
    writer.release();
    await pool.query('DELETE FROM access.handle_claim WHERE route=$1 AND normalized_handle=$2', [claimRoute, handle]);
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, id]);
  }
});

test('a terminal Discovery read sees every committed Account census change after its own snapshot', async () => {
  const route = 61760;
  const writer = await pool.connect();
  const account = newId(route);
  const snapshot = async () =>
    (await pool.query<{ value: string }>('SELECT pg_current_snapshot()::text AS value')).rows[0]!.value;
  const current = async (cut: string) =>
    (
      await pool.query<{ value: boolean }>('SELECT access.discovery_population_current($1::pg_snapshot) AS value', [
        cut,
      ])
    ).rows[0]!.value;
  try {
    await writer.query('BEGIN');
    await writer.query('SELECT pg_current_xact_id()');
    const original = await snapshot();
    await writer.query(
      "INSERT INTO access.account(route,account_id,kind,state,display_name,transaction_id) VALUES($1,$2,'actor','active','Discovery census',$2)",
      [route, account],
    );
    expect(await current(original)).toBe(true);
    await writer.query('COMMIT');
    expect(await current(original)).toBe(false);
    const fresh = await snapshot();
    expect(await current(fresh)).toBe(true);
    await writer.query('BEGIN');
    await writer.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
      route,
      account,
    ]);
    await writer.query('ROLLBACK');
    expect(await current(fresh)).toBe(true);
    await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [route, account]);
    expect(await current(fresh)).toBe(false);
    const fenced = await snapshot();
    await pool.query('UPDATE access.account SET authn_fenced=false WHERE route=$1 AND account_id=$2', [route, account]);
    expect(await current(fenced)).toBe(false);
    expect(await current(fresh)).toBe(false);
    expect(await current(await snapshot())).toBe(true);
  } finally {
    await writer.query('ROLLBACK');
    writer.release();
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, account]);
  }
});
