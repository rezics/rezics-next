import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import { migratePlatform } from '../../scripts/migrations.ts';
import { installRestoreCustody, installRestoreReceiving } from '../../src/access/restore-receiving.ts';
import { createAuthHistoryProofBindings, readAuthHistoryCompletion } from '../../src/access/shared-history-auth.ts';
import { createPool } from '../../src/database/pool.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { closeDatabaseResources, dropTestDatabase } from '../support/drop-test-database.ts';
import { cookies, nativeFixture, password, scopes } from './native-account-bindings-fixture.ts';

async function deletedAccount(pool: Pool) {
  const auth = await nativeFixture(pool);
  try {
    const { accountId } = await auth.person('restore_receiving');
    const clientId = 'receiver-delete';
    const scope = [...scopes, 'account:delete'];
    await auth.host.service.internal.registerClient({ clientId, scopes: scope, firstParty: true });
    const session = await auth.request('/signin', { account_id: accountId, password, client_id: clientId, scope });
    const token = await auth.request('/token', {}, cookies(session));
    const { access_token } = (await token.json()) as { access_token: string };
    const key = crypto.randomUUID();
    const operation = { kind: 'delete' as const, accountId, authorization: 'approval-request' };
    const approval = await auth
      .approval()
      .approve(access_token, { operationKey: key, operation }, { pool, deadline: Date.now() + 10000 });
    await auth.host.workflows.deleteAccount({ key, accountId, authorization: approval.reference });
    return accountId;
  } finally {
    await auth.close();
  }
}

test('Platform pins a private restore receiver and exact custody to one image, barrier and revision', async () => {
  const url = new URL(process.env.DATABASE_URL!);
  const admin = new Pool({ connectionString: url.href, max: 1 });
  const name = 'restore_platform_' + crypto.randomUUID().replaceAll('-', '');
  url.pathname = '/' + name;
  const pool = createPool(url.href);
  try {
    await admin.query(`CREATE DATABASE ${name}`);
    await migratePlatform(url.href);
    const accountId = await deletedAccount(pool);
    const ports = createAuthHistoryProofBindings(pool);
    const barrier = (await ports.readAuthErasureBarrier(accountId))!;
    const route = routeOf(accountId)!;
    const partition = partitionOf(route);
    const generation = crypto.randomUUID();
    const deadline = Date.now() + 15000;
    await pool.query('SELECT access.initialize_auth_erasure_partition($1)', [partition]);
    await ports.invalidateAuthReceivingClosure({ partition, restoreGeneration: generation, deadline });
    const script = (file: string) => Bun.file(new URL('../../scripts/restore/' + file, import.meta.url)).text();
    await pool.query(await script('stamp.sql'));
    await pool.query(await script('receiving.sql'));
    const { incarnation } = (
      await pool.query<{ incarnation: string }>(
        'SELECT incarnation FROM restore_operations.incarnation WHERE singleton',
      )
    ).rows[0]!;
    const input = {
      partition,
      generation,
      receivingIncarnation: generation,
      databaseIdentity: 'isolated-auth',
      ownerInstallation: 'a'.repeat(64),
      writerFence: 'b'.repeat(64),
      accessIncarnation: incarnation,
      deadline,
    };
    await pool.query('GRANT USAGE ON SCHEMA restore_operations TO PUBLIC');
    expect(await installRestoreReceiving(pool, input)).toBe(false);
    await pool.query('REVOKE USAGE ON SCHEMA restore_operations FROM PUBLIC');
    expect(await installRestoreReceiving(pool, { ...input, accessIncarnation: crypto.randomUUID() })).toBe(false);
    await expect(
      pool.query(
        `UPDATE access.auth_receiving_control SET state='active',revision=revision+1,
       database_identity=$2,restore_generation=requested_restore,receiving_incarnation=requested_restore,
       owner_installation=$3,writer_fence=$4 WHERE partition_no=$1`,
        [partition, input.databaseIdentity, input.ownerInstallation, input.writerFence],
      ),
    ).rejects.toThrow('installation unavailable');
    expect(await installRestoreReceiving(pool, input)).toBe(true);
    expect(await installRestoreReceiving(pool, input)).toBe(true);
    expect(await installRestoreReceiving(pool, { ...input, writerFence: 'f'.repeat(64) })).toBe(false);
    await expect(
      pool.query('UPDATE restore_operations.auth_receiver SET writer_fence=$1', ['f'.repeat(64)]),
    ).rejects.toThrow('immutable');
    const registration = await ports.registerAuthReceivingClosure({ barrier, deadline });
    if (registration.state !== 'bound') throw new Error('Missing restored control');
    const custody = {
      barrier,
      binding: registration.binding,
      accessIncarnation: incarnation,
      physicalClosure: 'c'.repeat(64),
      receivingClosure: 'd'.repeat(64),
      deadline,
    };
    expect(
      await installRestoreCustody(pool, { ...custody, barrier: { ...barrier, version: barrier.version + 1 } }),
    ).toBe(false);
    expect(
      await installRestoreCustody(pool, { ...custody, binding: { ...custody.binding, controlRevision: '1' } }),
    ).toBe(false);
    expect(await installRestoreCustody(pool, custody)).toBe(true);
    expect(await installRestoreCustody(pool, custody)).toBe(true);
    expect(await installRestoreCustody(pool, { ...custody, physicalClosure: 'e'.repeat(64) })).toBe(false);
    await expect(
      pool.query('UPDATE access.auth_receiving_obligation SET receiving_closure=$3 WHERE route=$1 AND account_id=$2', [
        route,
        accountId,
        'e'.repeat(64),
      ]),
    ).rejects.toThrow('custody operation unavailable');
    // Installation and custody still need the real Auth producer's separate native publication.
    expect(await readAuthHistoryCompletion(pool, barrier)).toBe(false);
    await ports.invalidateAuthReceivingClosure({ partition, restoreGeneration: crypto.randomUUID(), deadline });
    expect(await installRestoreCustody(pool, custody)).toBe(false);
    await ports.invalidateAuthReceivingClosure({ partition, restoreGeneration: generation, deadline });
    expect(await installRestoreReceiving(pool, input)).toBe(false);
  } finally {
    await closeDatabaseResources(
      () => pool.end(),
      () => dropTestDatabase(admin, name),
      () => admin.end(),
    );
  }
}, 120000);
