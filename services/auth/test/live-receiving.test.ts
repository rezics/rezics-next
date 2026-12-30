import { expect, test } from 'bun:test';
import type { AuthReceivingBinding } from '@rezics/auth-contract';
import { Pool } from 'pg';
import { testDatabase } from '../scripts/database.ts';
import { startNativeErasure } from '../src/erasure-native.ts';
import { verifyLiveAuthInstallation } from '../src/live-receiving.ts';
import { beginAuthReceivingClosure } from '../src/receiving-closure.ts';
import { allowNativeErasurePublication, requireAuthRestoreRelease } from '../src/restore-release.ts';

test('ordinary receiving requires the independent installation, its live server and the exact binding', async () => {
  const fixture = testDatabase();
  const owner = new Pool({ connectionString: fixture.url, max: 1 });
  const role = 'live_auth_' + crypto.randomUUID().replaceAll('-', '');
  const url = new URL(fixture.url);
  url.username = role;
  url.password = crypto.randomUUID();
  const service = new Pool({ connectionString: url.href, max: 1 });
  const reader = new Pool({ connectionString: url.href, max: 1, options: '-c default_transaction_read_only=on' });
  const previous = process.env.AUTH_RECEIVING_INCARNATION;
  const admission = process.env.AUTH_RESTORE_ADMISSION;
  const closed = () =>
    expect(requireAuthRestoreRelease(service)).rejects.toMatchObject({ code: 'restore-lineage-unavailable' });
  let created = false;
  try {
    delete process.env.AUTH_RECEIVING_INCARNATION;
    delete process.env.AUTH_RESTORE_ADMISSION;
    const sql = await Bun.file(new URL('../../kernel/scripts/restore/live-auth.sql', import.meta.url)).text();
    await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${url.password}'`);
    created = true;
    await owner.query(`GRANT USAGE ON SCHEMA public TO ${role};
      GRANT SELECT ON auth_restore_generation,auth_restore_replay,auth_erasure TO ${role};
      GRANT SELECT,INSERT,UPDATE ON auth_receiving_work TO ${role}`);
    const barrier = { accountId: '01948000-0000-7000-8000-000100000001', version: 1, at: '2026-03-01T09:00:00Z' };
    const id = await startNativeErasure(owner, barrier.accountId, 17, barrier);
    const register = (binding: AuthReceivingBinding) =>
      beginAuthReceivingClosure(
        service,
        { registerAuthReceivingClosure: async () => ({ state: 'bound' as const, binding }) },
        id,
        Date.now() + 5000,
      );
    const unknown = crypto.randomUUID();
    const unverified: AuthReceivingBinding = {
      databaseIdentity: '1/local',
      receivingIncarnation: unknown,
      restoreGeneration: unknown,
      partition: 0,
      sourceGeneration: crypto.randomUUID(),
      sourceEpoch: 1,
      sourceOwner: 'isolated',
      controlRevision: '2',
      ownerInstallation: 'c'.repeat(64),
      writerFence: 'd'.repeat(64),
    };
    // Unmanaged deployments retain native history cleanup only.
    await requireAuthRestoreRelease(service);
    expect(await allowNativeErasurePublication(service, id)).toBe(true);
    expect(await register(unverified)).toBe(false);
    await expect(service.query(sql)).rejects.toThrow('Auth database owner required');
    await owner.query(sql);
    const image = (
      await owner.query<{ incarnation: string; systemIdentifier: string; timeline: number; database: string }>(
        `SELECT incarnation,system_identifier AS "systemIdentifier",timeline,database_name AS database
         FROM receiving_operations.installation WHERE singleton`,
      )
    ).rows[0]!;
    const expected = { ...image, admission: null };
    const binding = {
      ...unverified,
      databaseIdentity: image.systemIdentifier + '/' + image.database,
      receivingIncarnation: image.incarnation,
      restoreGeneration: image.incarnation,
    };
    await closed();
    process.env.AUTH_RECEIVING_INCARNATION = image.incarnation;
    await closed();
    await owner.query(`GRANT USAGE ON SCHEMA receiving_operations TO ${role};
      GRANT SELECT ON receiving_operations.installation TO ${role};
      GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system(),pg_catalog.pg_control_checkpoint() TO ${role}`);
    await requireAuthRestoreRelease(service);
    await expect(requireAuthRestoreRelease(owner)).rejects.toMatchObject({ code: 'restore-lineage-unavailable' });
    expect(await verifyLiveAuthInstallation(service, expected)).toBe(false);
    expect(await verifyLiveAuthInstallation(reader, expected)).toBe(false);
    await owner.query(`REVOKE INSERT,UPDATE ON auth_receiving_work FROM ${role}`);
    expect(await verifyLiveAuthInstallation(reader, expected)).toBe(true);
    expect(await verifyLiveAuthInstallation(reader, { ...expected, timeline: image.timeline + 1 })).toBe(false);
    expect(await verifyLiveAuthInstallation(reader, { ...expected, database: 'different' })).toBe(false);
    expect(await verifyLiveAuthInstallation(reader, { ...expected, incarnation: crypto.randomUUID() })).toBe(false);
    await expect(owner.query(sql)).rejects.toMatchObject({ code: '42P06' });
    expect(await verifyLiveAuthInstallation(reader, expected)).toBe(true);

    process.env.AUTH_RECEIVING_INCARNATION = crypto.randomUUID();
    await closed();
    expect(await register(binding)).toBe(false);
    expect(await verifyLiveAuthInstallation(reader, expected)).toBe(true);
    process.env.AUTH_RECEIVING_INCARNATION = image.incarnation;
    await owner.query(`GRANT INSERT,UPDATE ON auth_receiving_work TO ${role}`);
    expect(await register({ ...binding, receivingIncarnation: crypto.randomUUID() })).toBe(false);
    expect(await register({ ...binding, restoreGeneration: crypto.randomUUID() })).toBe(false);
    expect(await register({ ...binding, databaseIdentity: unverified.databaseIdentity })).toBe(false);
    expect((await owner.query('SELECT 1 FROM auth_receiving_work LIMIT 1')).rowCount).toBe(0);
    expect(await register(binding)).toBe(true);
    expect((await owner.query('SELECT restore_generation FROM auth_receiving_work')).rows).toEqual([
      { restore_generation: null },
    ]);
    await owner.query(`REVOKE INSERT,UPDATE ON auth_receiving_work FROM ${role}`);
    expect(await verifyLiveAuthInstallation(reader, expected)).toBe(true);

    await owner.query(`GRANT UPDATE(timeline) ON receiving_operations.installation TO ${role}`);
    await closed();
    await owner.query(`REVOKE UPDATE(timeline) ON receiving_operations.installation FROM ${role};
      GRANT SELECT ON receiving_operations.installation TO PUBLIC`);
    expect(await verifyLiveAuthInstallation(reader, expected)).toBe(false);
    await owner.query('REVOKE SELECT ON receiving_operations.installation FROM PUBLIC');
    await requireAuthRestoreRelease(service);
    // A copied pin and internally consistent inventory cannot authorize
    // another server, database or promotion.
    await owner.query('UPDATE receiving_operations.installation SET timeline=timeline+1');
    expect(await verifyLiveAuthInstallation(reader, { ...expected, timeline: image.timeline + 1 })).toBe(false);
    expect(await register(binding)).toBe(false);
    await owner.query("UPDATE receiving_operations.installation SET timeline=timeline-1,system_identifier='1'");
    await closed();
    await owner.query("UPDATE receiving_operations.installation SET system_identifier=$1,database_name='different'", [
      image.systemIdentifier,
    ]);
    await closed();
    await owner.query('UPDATE receiving_operations.installation SET database_name=current_database()');
    await requireAuthRestoreRelease(service);
    await owner.query("INSERT INTO auth_restore_generation(generation) VALUES('pending')");
    await closed();
    await expect(owner.query(sql)).rejects.toThrow('Recovered Auth requires independent admission');
    expect(await verifyLiveAuthInstallation(reader, expected)).toBe(false);
  } finally {
    if (previous === undefined) delete process.env.AUTH_RECEIVING_INCARNATION;
    else process.env.AUTH_RECEIVING_INCARNATION = previous;
    if (admission === undefined) delete process.env.AUTH_RESTORE_ADMISSION;
    else process.env.AUTH_RESTORE_ADMISSION = admission;
    try {
      await reader.end();
      await service.end();
      if (created) await owner.query(`DROP OWNED BY ${role}; DROP ROLE ${role}`);
    } finally {
      await owner.end();
      fixture.close();
    }
  }
}, 60_000);
