import { expect, test } from 'bun:test';
import type { AuthErasureBarrier, AuthReceivingBinding, TrustedAccessPorts } from '@rezics/auth-contract';
import { Pool } from 'pg';
import { testDatabase } from '../scripts/database.ts';
import { copyTransaction } from '../src/erasure-copy.ts';
import { installNativeRoleCoverage } from '../src/erasure-coverage.ts';
import { publishErasureProofs, redriveErasureHistory } from '../src/erasure-history.ts';
import { nativeErasurePage, startNativeErasure } from '../src/erasure-native.ts';
import { lockNativeErasureFrontier, NATIVE_PHASE_END } from '../src/erasure-phases.ts';
import { verifyLiveAuthInstallation } from '../src/live-receiving.ts';
import { beginAuthReceivingClosure, createAuthReceivingClosureProducer } from '../src/receiving-closure.ts';
import { requireRestoredAuthAdmission } from '../src/restore-admission.ts';

const plan = 'a'.repeat(64);
const seal = 'b'.repeat(64);
const script = (name: string) => Bun.file(new URL('../../kernel/scripts/restore/' + name, import.meta.url)).text();

// Exercise the startup gate directly. No issuer, workflow runtime or external
// listener is needed to read a synthetic operator receipt in this fixture.
test('Auth admits only the current read-only release and keeps later tombstones on the native engine', async () => {
  const fixture = testDatabase();
  const owner = new Pool({ connectionString: fixture.url });
  const role = 'auth_release_' + crypto.randomUUID().replaceAll('-', '');
  const url = new URL(fixture.url);
  url.username = role;
  url.password = crypto.randomUUID();
  const service = new Pool({ connectionString: url.href, max: 1 });
  const reader = new Pool({ connectionString: url.href, max: 1, options: '-c default_transaction_read_only=on' });
  const previous = process.env.AUTH_RESTORE_ADMISSION;
  const previousInstallation = process.env.AUTH_RECEIVING_INCARNATION;
  const closed = () =>
    expect(requireRestoredAuthAdmission(service)).rejects.toMatchObject({
      name: 'AuthRestoreAdmissionError',
      code: 'restore-lineage-unavailable',
    });
  let created = false;
  try {
    await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${url.password}'`);
    created = true;
    await owner.query(`GRANT USAGE ON SCHEMA public TO ${role};
      GRANT SELECT ON auth_restore_generation,auth_restore_live_generation,auth_restore_live_work,auth_restore_replay,
        auth_erasure,auth_receiving_work,auth_copy_coverage,auth_copy_role,auth_consent TO ${role}`);
    delete process.env.AUTH_RESTORE_ADMISSION;
    delete process.env.AUTH_RECEIVING_INCARNATION;
    await requireRestoredAuthAdmission(service);
    process.env.AUTH_RESTORE_ADMISSION = seal;
    await closed();
    delete process.env.AUTH_RESTORE_ADMISSION;
    // This image still contains the original installation copied by backup.
    await owner.query(await script('live-auth.sql'));
    await owner.query(`GRANT USAGE ON SCHEMA receiving_operations TO ${role};
      GRANT SELECT ON receiving_operations.installation TO ${role};
      GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system(),pg_catalog.pg_control_checkpoint() TO ${role}`);
    const original = (
      await owner.query<{ incarnation: string }>(
        'SELECT incarnation FROM receiving_operations.installation WHERE singleton',
      )
    ).rows[0]!.incarnation;
    process.env.AUTH_RECEIVING_INCARNATION = original;
    await requireRestoredAuthAdmission(service);
    await owner.query(await script('stamp.sql'));
    await closed();
    delete process.env.AUTH_RECEIVING_INCARNATION;
    await closed();
    await owner.query(await script('auth.sql'));
    await owner.query(`GRANT USAGE ON SCHEMA restore_operations TO ${role};
      GRANT SELECT ON restore_operations.incarnation,restore_operations.auth_run TO ${role}`);
    const image = (
      await owner.query<{ generation: string; cluster: string; database: string; timeline: number }>(
        `SELECT incarnation::text AS generation,(pg_control_system()).system_identifier::text AS cluster,
          (pg_control_checkpoint()).timeline_id AS timeline,current_database() AS database
         FROM restore_operations.incarnation WHERE singleton`,
      )
    ).rows[0]!;
    const generation = image.generation;
    const databaseIdentity = image.cluster + '/' + image.database;
    const expected = {
      incarnation: generation,
      systemIdentifier: image.cluster,
      timeline: image.timeline,
      database: image.database,
      admission: seal,
    };
    const cutId = crypto.randomUUID();
    await owner.query(
      `INSERT INTO auth_restore_generation(generation,inventory,native_coverage_started,source_cut_id,
        source_cut,source_cursor,source_verify_partition) VALUES($1,$2,true,$3,$4,NULL,4096)`,
      [
        generation,
        JSON.stringify({ generation, databaseIdentity, sourceCluster: image.cluster, planDigest: plan }),
        cutId,
        JSON.stringify({ cutId, participant: 'auth', partitions: 4096, sealedPartitions: 4096 }),
      ],
    );
    await owner.query(`INSERT INTO auth_restore_live_generation(generation,inventory,source_cut_id,
      live_verified_partitions,replay_inventory_complete)
      SELECT generation,inventory,source_cut_id,4096,true FROM auth_restore_generation`);
    await owner.query(
      `INSERT INTO restore_operations.auth_run(generation,plan_digest,cut_id,seal_digest,seal_partition,
        system_identifier,timeline) VALUES($1,$2,$3,$4,4096,$5,$6)`,
      [generation, plan, cutId, seal, image.cluster, image.timeline],
    );
    process.env.AUTH_RESTORE_ADMISSION = seal;
    await closed();
    expect(await verifyLiveAuthInstallation(reader, expected)).toBe(false);
    await owner.query(
      'UPDATE restore_operations.auth_run SET main_partition=4096,owners_verified=true,freeze_request=gen_random_uuid(),admission_digest=seal_digest',
    );
    await requireRestoredAuthAdmission(service);
    expect(await verifyLiveAuthInstallation(reader, expected)).toBe(true);
    expect(await verifyLiveAuthInstallation(reader, { ...expected, admission: plan })).toBe(false);
    expect(await verifyLiveAuthInstallation(reader, { ...expected, incarnation: original, admission: null })).toBe(
      false,
    );
    process.env.AUTH_RECEIVING_INCARNATION = original;
    await closed();
    delete process.env.AUTH_RECEIVING_INCARNATION;
    // A copied stamp and deployment pin cannot release another server or a
    // promotion on a new timeline of the original server.
    await owner.query('UPDATE restore_operations.auth_run SET system_identifier=$1', [
      String(BigInt(image.cluster) + 1n),
    ]);
    await closed();
    await owner.query('UPDATE restore_operations.auth_run SET system_identifier=$1,timeline=timeline+1', [
      image.cluster,
    ]);
    await closed();
    await owner.query('UPDATE restore_operations.auth_run SET timeline=$1', [image.timeline]);
    await requireRestoredAuthAdmission(service);
    await expect(requireRestoredAuthAdmission(owner)).rejects.toMatchObject({ code: 'restore-lineage-unavailable' });
    delete process.env.AUTH_RESTORE_ADMISSION;
    await closed();
    process.env.AUTH_RESTORE_ADMISSION = plan;
    await closed();
    process.env.AUTH_RESTORE_ADMISSION = seal;
    await owner.query(`GRANT UPDATE(admission_digest) ON restore_operations.auth_run TO ${role}`);
    await closed();
    await owner.query(`REVOKE UPDATE(admission_digest) ON restore_operations.auth_run FROM ${role}`);
    await owner.query('UPDATE restore_operations.auth_run SET cut_id=gen_random_uuid()');
    await closed();
    await owner.query('UPDATE restore_operations.auth_run SET cut_id=$1,plan_digest=$2', [cutId, seal]);
    await closed();
    await owner.query('UPDATE restore_operations.auth_run SET plan_digest=$1', [plan]);
    await owner.query('UPDATE restore_operations.incarnation SET incarnation=gen_random_uuid() WHERE singleton');
    await closed();
    await owner.query('UPDATE restore_operations.incarnation SET incarnation=$1 WHERE singleton', [generation]);
    await requireRestoredAuthAdmission(service);

    const binding: AuthReceivingBinding = {
      databaseIdentity,
      restoreGeneration: generation,
      receivingIncarnation: generation,
      partition: 0,
      sourceGeneration: crypto.randomUUID(),
      sourceEpoch: 1,
      sourceOwner: 'isolated',
      controlRevision: '2',
      ownerInstallation: 'c'.repeat(64),
      writerFence: 'd'.repeat(64),
    };
    await owner.query(`GRANT UPDATE(copies_published_at) ON auth_erasure TO ${role};
      GRANT INSERT,UPDATE ON auth_receiving_work TO ${role}`);
    await checkLaterTombstone(owner, service, binding);
    await owner.query("INSERT INTO auth_restore_generation(generation) VALUES('new-pending-declaration')");
    await closed();
  } finally {
    if (previous === undefined) delete process.env.AUTH_RESTORE_ADMISSION;
    else process.env.AUTH_RESTORE_ADMISSION = previous;
    if (previousInstallation === undefined) delete process.env.AUTH_RECEIVING_INCARNATION;
    else process.env.AUTH_RECEIVING_INCARNATION = previousInstallation;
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

async function checkLaterTombstone(owner: Pool, service: Pool, binding: AuthReceivingBinding) {
  await owner.query('UPDATE auth_copy_coverage SET covered=true WHERE singleton');
  await installNativeRoleCoverage(owner);
  const barrier = { accountId: '01948000-0000-7000-8000-000100000001', version: 1, at: '2026-03-01T09:00:00Z' };
  const earlier = { ...barrier, accountId: '01948000-0000-7000-8000-000100000002' };
  const current = await startNativeErasure(owner, barrier.accountId, 17, barrier);
  const imported = await startNativeErasure(owner, earlier.accountId, 17, earlier);
  // Both carry terminal native fields. Only the later tombstone can publish
  // from those fields, and its current receiving xid still needs a native page.
  await copyTransaction(owner, async (tx) => {
    await lockNativeErasureFrontier(tx);
    await tx.query(
      `UPDATE auth_erasure SET phase=$2,source_continuation_id=gen_random_uuid(),source_receipt_id=gen_random_uuid(),
        source_workflow_id='fixture-'||id,source_accepted_at=clock_timestamp(),source_discharged_at=clock_timestamp(),
        source_published_at=clock_timestamp(),user_deleted_at=statement_timestamp()-interval '311 seconds',
        consent_due_at=statement_timestamp()-interval '1 second',consent_completed_at=clock_timestamp(),
        native_completed_at=clock_timestamp(),copies_completed_at=clock_timestamp() WHERE id=ANY($1::bigint[])`,
      [[current, imported], NATIVE_PHASE_END],
    );
    await tx.query('UPDATE auth_erasure SET original_native_id=id::text,source_route=1 WHERE id=$1', [imported]);
    await tx.query("INSERT INTO auth_restore_replay(generation,obligation_id,original_progress) VALUES($1,$2,'{}')", [
      binding.restoreGeneration,
      imported,
    ]);
  });
  const publications: AuthErasureBarrier[] = [];
  const ports: Pick<TrustedAccessPorts, 'registerAuthReceivingClosure' | 'recordAuthHistoryCompletion'> = {
    registerAuthReceivingClosure: async () => ({ state: 'bound' as const, binding }),
    async recordAuthHistoryCompletion(value: AuthErasureBarrier) {
      publications.push(value);
    },
  };
  delete process.env.AUTH_RESTORE_ADMISSION;
  expect(await beginAuthReceivingClosure(service, ports, current, Date.now() + 5000)).toBe(false);
  expect(await beginAuthReceivingClosure(service, ports, imported, Date.now() + 5000)).toBe(true);
  process.env.AUTH_RESTORE_ADMISSION = seal;
  const stale = { ...binding, receivingIncarnation: crypto.randomUUID() };
  expect(
    await beginAuthReceivingClosure(
      service,
      { registerAuthReceivingClosure: async () => ({ state: 'bound' as const, binding: stale }) },
      current,
      Date.now() + 5000,
    ),
  ).toBe(false);
  for (const id of [current, imported]) {
    expect(await beginAuthReceivingClosure(service, ports, id, Date.now() + 5000)).toBe(true);
    await publishErasureProofs(service, ports as TrustedAccessPorts, id);
  }
  expect(publications).toEqual([barrier]);
  expect(await redriveErasureHistory(service, ports as TrustedAccessPorts)).toBe(0);
  expect((await owner.query('SELECT restore_generation FROM auth_receiving_work ORDER BY obligation_id')).rows).toEqual(
    [{ restore_generation: null }, { restore_generation: binding.restoreGeneration }],
  );
  await nativeErasurePage(owner, current);
  const producer = createAuthReceivingClosureProducer(service, ports, async () => {
    throw new Error('Completed ordinary tombstone requested replay');
  });
  expect(
    await producer.readClosure({ barrier, nativeObligationId: current, binding, deadline: Date.now() + 5000 }),
  ).toMatchObject({ binding, nativeObligationId: current });
}
