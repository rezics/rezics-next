import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import {
  AUTH_RECEIVING_CLOSURE_NATIVE_GUARD,
  createAuthHistoryProofBindings,
  mirrorRestoredAuthClosure,
  readAuthHistoryCompletion,
  readAuthNativeConsumption,
  readHistoricalAuthHistoryCompletion,
} from '../../src/access/shared-history-auth.ts';
import { installRestoreCustody, installRestoreReceiving } from '../../src/access/restore-receiving.ts';
import { createPool, withConnection } from '../../src/database/pool.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const route = 19;
const partition = partitionOf(route);
const deadline = () => Date.now() + 10_000;

/** Seed the exact lifecycle projection on each endpoint. Its deferred trigger must
 * capture the original tombstone receipt and floor in the same transaction. */
async function project(pool: Pool, accountId: string, receiptId: string, currentFloor: number) {
  await withConnection(pool, async (tx) => {
    const keys = [route, accountId, receiptId, crypto.randomUUID()];
    await tx.query('BEGIN');
    try {
      await tx.query(
        `INSERT INTO access.account(route,account_id,kind,state,authn_fenced,minimum_authn_epoch,fence_receipt_id,transaction_id)
         VALUES($1,$2,'actor','deleted',true,$5,$3,$4)`,
        [...keys, currentFloor],
      );
      await tx.query(
        `INSERT INTO access.lifecycle_fence_receipt(route,account_id,receipt_id,transaction_id,kind,minimum_authn_epoch)
         VALUES($1,$2,$3,$4,'tombstone',11)`,
        keys,
      );
      await tx.query(
        "INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,'2026-05-01 00:00:00.000123+00')",
        [route, accountId],
      );
      await tx.query('COMMIT');
    } catch (error) {
      await tx.query('ROLLBACK');
      throw error;
    }
  });
}

test('Main mirrors current Platform Auth evidence only under the same recovery installation', async () => {
  const accountId = newId(route);
  const receiptId = newId(route);
  const generation = crypto.randomUUID();
  const cleanup: Array<() => Promise<void>> = [];
  async function endpoint(priorQuarantine: boolean) {
    const db = await openIsolatedDatabase();
    cleanup.push(db.close);
    const pool = createPool(db.url, { max: 1 });
    cleanup.push(() => pool.end());
    await pool.query(await Bun.file(new URL('../../scripts/restore/stamp.sql', import.meta.url)).text());
    await pool.query(await Bun.file(new URL('../../scripts/restore/receiving.sql', import.meta.url)).text());
    const incarnation = (await pool.query<{ id: string }>('SELECT access.auth_restore_incarnation() AS id')).rows[0]!
      .id;
    // The two local account floors can advance independently after the same original tombstone.
    await project(pool, accountId, receiptId, priorQuarantine ? 13 : 12);
    await pool.query('SELECT access.initialize_auth_erasure_partition($1)', [partition]);
    const ports = createAuthHistoryProofBindings(pool);
    const barrier = (await ports.readAuthErasureBarrier(accountId))!;
    if (priorQuarantine)
      await ports.invalidateAuthReceivingClosure({
        partition,
        restoreGeneration: crypto.randomUUID(),
        deadline: deadline(),
      });
    await ports.invalidateAuthReceivingClosure({ partition, restoreGeneration: generation, deadline: deadline() });
    expect(
      await installRestoreReceiving(pool, {
        partition,
        generation,
        databaseIdentity: 'isolated-auth',
        receivingIncarnation: generation,
        ownerInstallation: 'a'.repeat(64),
        writerFence: 'b'.repeat(64),
        accessIncarnation: incarnation,
        deadline: deadline(),
      }),
    ).toBe(true);
    const registration = await ports.registerAuthReceivingClosure({ barrier, deadline: deadline() });
    if (registration.state !== 'bound') throw new Error('Missing restore control');
    return { pool, ports, binding: registration.binding, barrier, incarnation };
  }
  try {
    const platform = await endpoint(false);
    const main = await endpoint(true);
    expect(platform.binding.sourceGeneration).not.toBe(main.binding.sourceGeneration);
    expect(platform.binding.controlRevision).not.toBe(main.binding.controlRevision);
    const { barrier } = platform;
    const source = { ...barrier, receiptId, continuationId: newId(route) };
    const nativeObligationId = '9007199254740993';
    const closureReceiptId = crypto.randomUUID();
    const physicalClosure = 'c'.repeat(64);
    const receivingClosure = 'd'.repeat(64);
    // The fixture starts at the private Auth producer boundary. Platform publishes
    // through its real custody, registration, native history and closure guards.
    await platform.pool.query(
      `INSERT INTO access.auth_history_proof(route,account_id,phase,version,at,continuation_id,receipt_id)
       VALUES($1,$2,'native-consumed',$3,$4,$5,$6)`,
      [route, accountId, barrier.version, barrier.at, source.continuationId, receiptId],
    );
    expect(
      await installRestoreCustody(platform.pool, {
        barrier,
        binding: platform.binding,
        accessIncarnation: platform.incarnation,
        physicalClosure,
        receivingClosure,
        deadline: deadline(),
      }),
    ).toBe(true);
    const producer = createAuthHistoryProofBindings(platform.pool, () => ({
      async readClosure() {
        return {
          format: AUTH_RECEIVING_CLOSURE_NATIVE_GUARD,
          source,
          binding: platform.binding,
          nativeObligationId,
          closureReceiptId,
        };
      },
    }));
    expect(await producer.publishAuthReceivingClosure({ barrier, nativeObligationId, deadline: deadline() })).toBe(
      true,
    );
    const transfer = {
      barrier,
      platformBinding: platform.binding,
      mainBinding: main.binding,
      mainIncarnation: main.incarnation,
      nativeObligationId,
    };
    const mirror = (overrides: Partial<typeof transfer> = {}) =>
      mirrorRestoredAuthClosure(platform.pool, main.pool, { ...transfer, ...overrides, deadline: deadline() });
    expect(await mirror()).toBe(false);
    await producer.recordAuthHistoryCompletion(barrier);
    expect(await mirror({ barrier: { ...barrier, at: '2026-05-01 00:00:00.000124+00' } })).toBe(false);
    expect(await mirror({ nativeObligationId: '9007199254740992' })).toBe(false);
    expect(await mirror({ mainBinding: { ...main.binding, writerFence: 'e'.repeat(64) } })).toBe(false);
    expect(await mirror({ mainIncarnation: platform.incarnation })).toBe(false);
    expect(await readAuthNativeConsumption(main.pool, source)).toBe(false);
    expect(await readHistoricalAuthHistoryCompletion(main.pool, barrier)).toBe(false);
    expect(await mirror()).toBe(true);
    expect(await mirror()).toBe(true);
    expect(await readAuthNativeConsumption(main.pool, source)).toBe(true);
    expect(await readHistoricalAuthHistoryCompletion(main.pool, barrier)).toBe(true);
    expect(await readAuthHistoryCompletion(main.pool, barrier)).toBe(true);
    expect(
      (
        await main.pool.query(
          `SELECT closure_receipt_id,physical_closure,receiving_closure FROM access.auth_receiving_closure
       WHERE route=$1 AND account_id=$2 AND control_revision=$3`,
          [route, accountId, main.binding.controlRevision],
        )
      ).rows,
    ).toEqual([
      { closure_receipt_id: closureReceiptId, physical_closure: physicalClosure, receiving_closure: receivingClosure },
    ]);
    expect(
      (
        await main.pool.query('SELECT 1 FROM access.erasure_acknowledgement WHERE route=$1 AND account_id=$2', [
          route,
          accountId,
        ])
      ).rowCount,
    ).toBe(0);
    await platform.ports.invalidateAuthReceivingClosure({
      partition,
      restoreGeneration: crypto.randomUUID(),
      deadline: deadline(),
    });
    expect(await mirror()).toBe(false);
  } finally {
    await closeDatabaseResources(...cleanup.reverse());
  }
}, 60_000);
