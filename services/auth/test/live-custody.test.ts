import { expect, test } from 'bun:test';
import type { AuthReceivingBinding } from '@rezics/auth-contract';
import { Pool } from 'pg';
import { nativeErasurePage } from '../src/erasure-native.ts';
import { readLiveAuthSource } from '../src/live-custody.ts';
import { nativeFixture, nativeFixtureResources, ownNativePool } from './support/erasure-native.ts';

test('live custody reads the original deletion only after native completion on the latest Platform binding', async () => {
  const resources = nativeFixtureResources();
  try {
    const f = await nativeFixture();
    resources.own('native fixture', () => f.close());
    const role = 'live_source_' + crypto.randomUUID().replaceAll('-', '');
    const url = new URL(f.fixture.url);
    url.username = role;
    url.password = crypto.randomUUID();
    await f.pool.query(`CREATE ROLE ${role} LOGIN PASSWORD '${url.password}'`);
    resources.own('source inspector role', async () => {
      await f.pool.query(`DROP OWNED BY ${role}; DROP ROLE ${role}`);
    });
    await f.pool.query(`GRANT USAGE ON SCHEMA public TO ${role};
      GRANT SELECT (id,account_id,version,kernel_version,kernel_at,barrier,source_receipt_id,source_continuation_id,
        source_workflow_id,source_accepted_at,source_discharged_at,source_published_at,source_route,original_native_id,
        native_role_version,native_phase_version,phase,user_deleted_at,native_completed_at) ON auth_erasure TO ${role};
      GRANT SELECT (obligation_id,control_revision,binding,restore_generation,native_xid) ON auth_receiving_work TO ${role};
      GRANT SELECT (generation,obligation_id) ON auth_restore_replay TO ${role};
      GRANT SELECT (singleton,version,native_covered) ON auth_copy_coverage TO ${role}`);
    const inspector = new Pool({ connectionString: url.href, options: '-c default_transaction_read_only=on', max: 1 });
    ownNativePool(inspector, resources, 'source inspector');
    const deadline = () => Date.now() + 5000;
    const person = await f.person('live-custody');
    const accountId = person.accountId;
    const partition = Math.floor(f.routeOf(accountId)! / 16);
    await f.kernel.query('SELECT access.initialize_auth_erasure_partition($1)', [partition]);
    expect((await f.delete(person)).status).toBe(200);
    const point = await f.bindings.trustedAccess.readAuthErasureObligation!({ accountId, deadline: deadline() });
    if (point.state !== 'ready') throw new Error('Missing native Platform deletion');
    const { obligation } = point;
    const native = (
      await f.pool.query<{ nativeObligationId: string; continuationId: string }>(
        `SELECT id::text AS "nativeObligationId",source_continuation_id::text AS "continuationId"
         FROM auth_erasure WHERE account_id=$1 AND source_published_at IS NOT NULL`,
        [accountId],
      )
    ).rows[0];
    if (!native) throw new Error('Missing published Auth source');
    // Only the external control is a fixture. The original source transfer
    // and each completing transaction come from the ordinary native engine.
    const incarnation = crypto.randomUUID();
    const binding: AuthReceivingBinding = {
      partition,
      sourceGeneration: crypto.randomUUID(),
      sourceEpoch: 1,
      sourceOwner: 'fixture',
      controlRevision: '9007199254740992',
      databaseIdentity: 'isolated-auth',
      receivingIncarnation: incarnation,
      restoreGeneration: incarnation,
      ownerInstallation: 'a'.repeat(64),
      writerFence: 'b'.repeat(64),
    };
    const register = (current: AuthReceivingBinding) =>
      f.pool.query('INSERT INTO auth_receiving_work(obligation_id,control_revision,binding) VALUES($1,$2,$3::jsonb)', [
        native.nativeObligationId,
        current.controlRevision,
        JSON.stringify(current),
      ]);
    const read = (change: Partial<Parameters<typeof readLiveAuthSource>[1]> = {}) =>
      readLiveAuthSource(inspector, { obligation, binding, deadline: deadline(), ...change });
    expect(await read()).toBeNull();
    await register(binding);
    for (let page = 0; page < 140; page++) {
      await nativeErasurePage(f.pool, native.nativeObligationId);
      const completion = await f.pool.query(
        'SELECT 1 FROM auth_receiving_work WHERE obligation_id=$1 AND control_revision=$2 AND native_xid IS NOT NULL',
        [native.nativeObligationId, binding.controlRevision],
      );
      if (completion.rowCount) break;
      await Bun.sleep(100);
    }
    expect(await read()).toEqual(native);
    expect(await read({ deadline: Date.now() - 1 })).toBeNull();
    expect(await read({ binding: { ...binding, writerFence: 'c'.repeat(64) } })).toBeNull();
    for (const changed of [
      { route: obligation.route ^ 1 },
      { version: obligation.version + 1 },
      { at: '2025-03-01 00:00:00.000001+00' },
      { minimumAuthnEpoch: String(BigInt(obligation.minimumAuthnEpoch) + 1n) },
      { receiptId: crypto.randomUUID() },
    ])
      expect(await read({ obligation: { ...obligation, ...changed } })).toBeNull();
    await f.pool.query(`GRANT UPDATE(native_xid) ON auth_receiving_work TO ${role}`);
    expect(await read()).toBeNull();
    await f.pool.query(`REVOKE UPDATE(native_xid) ON auth_receiving_work FROM ${role}`);

    // The old xid must not cover a new registration. Native completion can
    // precede consent, shared-copy publication and independent custody.
    const next = { ...binding, controlRevision: '9007199254740993' };
    await register(next);
    expect(await read()).toBeNull();
    expect(await read({ binding: next })).toBeNull();
    await nativeErasurePage(f.pool, native.nativeObligationId);
    expect(await read({ binding: next })).toEqual(native);
    await f.pool.query('UPDATE auth_erasure SET original_native_id=id::text,source_route=$2 WHERE id=$1', [
      native.nativeObligationId,
      obligation.route,
    ]);
    expect(await read({ binding: next })).toBeNull();
  } finally {
    await resources.close();
  }
}, 120_000);
