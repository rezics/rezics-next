import { expect, test } from 'bun:test';
import type { AuthErasureObligation } from '@rezics/auth-contract';
import { Pool } from 'pg';
import { testDatabase } from '../scripts/database.ts';
import { installNativeRoleCoverage } from '../src/erasure-coverage.ts';
import { startNativeErasure } from '../src/erasure-native.ts';
import { createKindConsentParticipant } from '../src/kind-consent.ts';
import { readAuthRestoreCheckpoint, readyToSeal, validateRestoreExercise } from '../src/restore-operator.ts';

const plan = 'a'.repeat(64);
const script = (name: string) => Bun.file(new URL('../../kernel/scripts/restore/' + name, import.meta.url)).text();

test('operator status follows the stamped timeline, current Kind fence and unfinished replay', async () => {
  const fixture = testDatabase();
  const owner = new Pool({ connectionString: fixture.url });
  const url = new URL(fixture.url);
  const role = 'restore_probe_' + crypto.randomUUID().replaceAll('-', '');
  url.username = role;
  url.password = crypto.randomUUID();
  const reader = new Pool({
    connectionString: url.href,
    options: '-c default_transaction_read_only=on -c statement_timeout=5000',
    max: 1,
  });
  let created = false;
  try {
    await owner.query(await script('stamp.sql'));
    await owner.query(await script('auth.sql'));
    await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${url.password}'`);
    created = true;
    await owner.query(`GRANT USAGE ON SCHEMA public,restore_operations TO ${role};
      GRANT SELECT ON restore_operations.incarnation,restore_operations.auth_run,
        auth_restore_generation,auth_restore_live_generation,auth_restore_live_work,auth_restore_replay,
        auth_restore_source_partition,auth_erasure,auth_copy_coverage,auth_kind_consent_transition,
        auth_kind_consent_dependency TO ${role};
      GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system(),pg_catalog.pg_control_checkpoint() TO ${role}`);
    // Retain the default open Source cursor. This one-partition fixture can
    // exercise readback and ordering, but can never qualify a release.
    const { generation, cut_id } = (
      await owner.query<{ generation: string; cut_id: string }>(
        `WITH declared AS (
           INSERT INTO auth_restore_generation(generation,inventory,native_coverage_started)
           SELECT incarnation::text,jsonb_build_object('generation',incarnation::text,'planDigest',$1::text,
             'sourceCluster',(pg_control_system()).system_identifier::text),true
           FROM restore_operations.incarnation WHERE singleton RETURNING generation,inventory,source_cut_id
         ), live AS (
           INSERT INTO auth_restore_live_generation(generation,inventory,source_cut_id,replay_inventory_complete)
           SELECT generation,inventory,source_cut_id,true FROM declared
         )
         INSERT INTO restore_operations.auth_run(generation,system_identifier,timeline,plan_digest,cut_id)
         SELECT generation::uuid,inventory->>'sourceCluster',(pg_control_checkpoint()).timeline_id,$1,source_cut_id
         FROM declared RETURNING generation,cut_id`,
        [plan],
      )
    ).rows[0]!;
    const checkpoint = () => readAuthRestoreCheckpoint(reader, generation, plan);
    const initial = await checkpoint();
    expect(initial).toMatchObject({
      generation,
      cutId: cut_id,
      cursor: { partition: 0, afterOrdinal: '0' },
      mainPartition: 0,
      covered: false,
      admission: null,
    });
    expect(await readAuthRestoreCheckpoint(reader, generation, 'b'.repeat(64))).toBeNull();
    await owner.query('UPDATE restore_operations.auth_run SET timeline=timeline+1');
    expect(await checkpoint()).toBeNull();
    await owner.query('UPDATE restore_operations.auth_run SET timeline=(pg_control_checkpoint()).timeline_id');
    expect(await checkpoint()).toEqual(initial);

    await owner.query('UPDATE auth_copy_coverage SET covered=true,native_covered=false WHERE singleton');
    await installNativeRoleCoverage(owner);
    const { writer } = createKindConsentParticipant({ database: owner });
    const fence = (identity: string) =>
      writer.fenceAll({ transitionKey: 'kind-consent:restore:' + identity, operation: 'restore-admission', identity });
    expect((await fence(crypto.randomUUID())).status).toBe('applied');
    expect((await checkpoint())?.covered).toBe(false);
    expect((await fence(generation)).status).toBe('applied');
    expect((await checkpoint())?.covered).toBe(true);
    await owner.query('UPDATE auth_copy_coverage SET native_covered=false WHERE singleton');
    expect((await checkpoint())?.covered).toBe(false);
    await installNativeRoleCoverage(owner);

    await checkExerciseOrder(owner, reader, generation, cut_id);
    const partial = await checkpoint();
    if (!partial) throw new Error('Missing operator checkpoint');
    expect(partial).toMatchObject({ covered: true, nativePending: false, closurePending: false });
    expect(readyToSeal(partial)).toBe(false);

    // A late enrollment invalidates coverage even after the original restore
    // transition applied. Leave that live dependency untouched.
    await owner.query(`INSERT INTO auth_kind_consent_dependency(consumer_key_hash,account_id,client_id,
      requested_scopes,effective_scopes,consent_revision,client_scopes,client_first_party,
      consumer_route,owner_account_id,collection_id,preparation_id,origin_id)
      VALUES(decode(repeat('ab',32),'hex'),'living','client','{}','{}',0,'{}',false,
        'collection-kind','living','collection','late','origin')`);
    expect((await checkpoint())?.covered).toBe(false);
  } finally {
    try {
      await reader.end();
      if (created) await owner.query(`DROP OWNED BY ${role}; DROP ROLE ${role}`);
    } finally {
      await owner.end();
      fixture.close();
    }
  }
}, 60_000);

async function checkExerciseOrder(owner: Pool, reader: Pool, generation: string, cutId: string) {
  // The first live ordinal rounds to the cut if it ever passes through a JS number.
  const cut = 9007199254740992n;
  const home = { partition: 1, sourceGeneration: crypto.randomUUID(), sourceEpoch: 7, sourceOwner: 'local' };
  const verification = { ...home, cutId, state: 'current', highWater: String(cut), liveHighWater: String(cut) };
  await owner.query(
    `INSERT INTO auth_restore_source_partition(generation,partition,page,verification)
     VALUES($1,$2,$3,$4)`,
    [generation, home.partition, JSON.stringify({ state: 'partition-end' }), JSON.stringify(verification)],
  );
  async function stage(suffix: number, ordinal: bigint) {
    const accountId = '01948000-0000-7000-8000-00110000000' + suffix;
    const source: AuthErasureObligation = {
      accountId,
      route: 17,
      version: 1,
      at: '2026-01-01T00:00:00Z',
      minimumAuthnEpoch: '4',
      receiptId: crypto.randomUUID(),
      ordinal: String(ordinal),
    };
    const id = await startNativeErasure(owner, accountId, 4, source);
    await owner.query('UPDATE auth_erasure SET source_route=$2,original_native_id=id::text WHERE id=$1', [
      id,
      source.route,
    ]);
    await owner.query(
      `INSERT INTO auth_restore_replay(generation,obligation_id,original_progress,source_obligation)
       VALUES($1,$2,'{}',$3)`,
      [generation, id, JSON.stringify(source)],
    );
    await owner.query('INSERT INTO auth_restore_live_work(generation,obligation_id) VALUES($1,$2)', [generation, id]);
    return accountId;
  }
  const afterBackup = await stage(1, cut - 1n);
  const atCut = await stage(2, cut);
  const duringReplay = await stage(3, cut + 1n);
  const pair = { afterBackup, duringReplay };
  const baseline = { ...home, accountId: afterBackup, highWater: String(cut - 2n) };
  const validate = (accounts = pair, before = baseline) =>
    validateRestoreExercise(reader, generation, accounts, before);
  const pending = { code: 'source-live-handoff-pending' };
  expect(await readAuthRestoreCheckpoint(reader, generation, plan)).toMatchObject({ nativePending: true });
  await owner.query("UPDATE auth_restore_live_work SET state='external' WHERE generation=$1", [generation]);
  expect(await readAuthRestoreCheckpoint(reader, generation, plan)).toMatchObject({
    nativePending: false,
    closurePending: true,
  });
  await expect(validate()).rejects.toMatchObject(pending);
  // Synthetic custody markers isolate the ordering predicate. The operator
  // independently verifies actual owner receipts before it calls this guard.
  await owner.query(
    `UPDATE auth_restore_live_work SET closure_digest=encode(sha256(convert_to(obligation_id::text,'UTF8')),'hex')
     WHERE generation=$1`,
    [generation],
  );
  await validate();
  await validate({ afterBackup: atCut, duringReplay }, { ...baseline, accountId: atCut });
  await expect(validate({ afterBackup: atCut, duringReplay })).rejects.toMatchObject({
    code: 'original-progress-mismatch',
  });
  await expect(validate(pair, { ...baseline, highWater: String(cut - 1n) })).rejects.toMatchObject(pending);
  await expect(validate(pair, { ...baseline, highWater: String(cut) })).rejects.toMatchObject(pending);
  await expect(validate(pair, { ...baseline, sourceGeneration: crypto.randomUUID() })).rejects.toMatchObject(pending);
  await expect(validate({ afterBackup, duringReplay: atCut })).rejects.toMatchObject(pending);
  await expect(validate({ afterBackup, duringReplay: afterBackup })).rejects.toMatchObject({
    code: 'original-progress-mismatch',
  });
}
