import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import {
  NATIVE_PHASE_END,
  NATIVE_PHASE_VERSION,
  NATIVE_CLIENT_PHASE_END,
  NATIVE_CLIENT_CONSENT_PHASE,
  nativeClientPhases,
  NATIVE_CREATION_PHASE,
  nativePhases,
  nativePhaseComplete,
  requireNativeCursor,
} from '../src/erasure-phases.ts';
import { installNativeRoleCoverage, installNativeRoleProducer } from '../src/erasure-coverage.ts';
import { nativeErasurePage, redriveNativeErasure, startNativeErasure } from '../src/erasure-native.ts';
import { testDatabase } from '../scripts/database.ts';
import { NATIVE_CREATION_PARTY_PRODUCERS } from '../src/creation-party-context.ts';
import { nativeFixture } from './support/erasure-native.ts';

test('native erasure keeps its persisted phase identities and terminal boundary', () => {
  expect(NATIVE_PHASE_VERSION).toBe(3);
  expect(NATIVE_CREATION_PHASE).toBe(88);
  expect(NATIVE_CLIENT_CONSENT_PHASE).toBe(22);
  expect(NATIVE_CLIENT_PHASE_END).toBe(28);
  expect(nativePhases[76]).toEqual({ kind: 'assertion' });
  expect(nativePhases[77]).toEqual({ kind: 'public-key' });
  expect(nativePhases[78]).toEqual({ kind: 'counter' });
  expect(nativePhases[79]).toEqual({
    kind: 'request',
    table: 'auth_workflow_request',
    role: 'erasure_subject_id',
  });
  expect(nativePhases[NATIVE_CREATION_PHASE]).toEqual({
    kind: 'subject',
    table: 'auth_registration_stage',
    role: 'erasure_actor_id',
  });
  expect(nativePhases[100]).toEqual({ kind: 'request', table: 'auth_workflow_request', role: 'erasure_actor_id' });
  expect(nativePhases[101]).toEqual({ kind: 'request', table: 'auth_workflow_request', role: 'erasure_principal_id' });
  expect(nativePhases[102]).toEqual({ kind: 'done' });
  expect(nativeClientPhases[22]).toBeNull();
  expect(nativeClientPhases[23]).toEqual({ table: 'auth_workflow_request', role: 'erasure_source_client_id' });
  expect(nativeClientPhases.slice(24)).toEqual([
    ...NATIVE_CREATION_PARTY_PRODUCERS[0].clientPhases,
    ...NATIVE_CREATION_PARTY_PRODUCERS[1].clientPhases,
  ]);
  expect(NATIVE_PHASE_END).toBe(102);
  expect(nativePhaseComplete({ native_phase_version: 3, phase: 102 })).toBe(true);
  expect(nativePhaseComplete({ native_phase_version: 3, phase: 101 })).toBe(false);
  expect(nativePhaseComplete({ native_phase_version: 2, phase: 102 })).toBe(false);
});

test('only current cursors with bounded raw keys can dispatch a native page', () => {
  const current = {
    native_phase_version: 3,
    phase: 0,
    client_phase: 21,
    client_id: 'original-client',
    after_key: 'é'.repeat(512),
  };
  requireNativeCursor(current);
  requireNativeCursor({ ...current, client_phase: 28, after_key: '' });
  requireNativeCursor({ ...current, phase: 102, client_phase: 0, client_id: null, after_key: '' });
  for (const invalid of [
    { native_phase_version: 1 },
    { native_phase_version: 2 },
    { native_phase_version: 4 },
    { phase: -1 },
    { phase: 0.5 },
    { phase: 103 },
    { client_phase: -1 },
    { client_phase: 29 },
    { client_phase: 2.5 },
    { after_key: 'é'.repeat(513) },
    { client_id: 'x'.repeat(1025) },
  ])
    expect(() => requireNativeCursor({ ...current, ...invalid })).toThrow('cursor unavailable');
});

test('native current dispatcher retains the original consent cutoff and stays pending for absent producer coverage after restart', async () => {
  const fixture = testDatabase();
  let pool = new Pool({ connectionString: fixture.url });
  try {
    installNativeRoleProducer(pool);
    // The original generic no-stage provisioning ABI is deliberately unclassified.
    // Its real guard records missing source custody; no readiness is seeded.
    await pool.query(`INSERT INTO auth_provisioning_receipt(idempotency_key,account_id,digest)
      VALUES ('generic-native-receipt','unrelated-native-subject',decode('00','hex'))`);
    expect(
      (
        await pool.query(
          "SELECT creation_context_version FROM auth_provisioning_receipt WHERE idempotency_key='generic-native-receipt'",
        )
      ).rows[0]!.creation_context_version,
    ).toBe(0);
    await installNativeRoleCoverage(pool);
    const id = await startNativeErasure(pool, 'no-native-user', 7);
    let pending = '';
    for (let page = 0; page < 100; page++) {
      pending = (await nativeErasurePage(pool, id)).code;
      if (pending === 'native-creation-roles-unavailable') break;
    }
    expect(pending).toBe('native-creation-roles-unavailable');
    const saved = (await pool.query('SELECT * FROM auth_erasure WHERE id=$1', [id])).rows[0]!;
    expect(saved.applicable).toBe(false);
    expect(saved.barrier).toBe(7);
    expect(saved.native_phase_version).toBe(NATIVE_PHASE_VERSION);
    expect(saved.phase).toBe(NATIVE_CREATION_PHASE);
    expect(saved.native_completed_at).toBeNull();
    expect(saved.consent_completed_at).toBeNull();
    expect(saved.consent_due_at.getTime() - saved.user_deleted_at.getTime()).toBeGreaterThanOrEqual(309_000);
    expect(saved.consent_due_at.getTime() - saved.user_deleted_at.getTime()).toBeLessThanOrEqual(310_000);
    await pool.end();
    pool = new Pool({ connectionString: fixture.url });
    expect(await redriveNativeErasure(pool)).toBe(1);
    const resumed = (await pool.query('SELECT * FROM auth_erasure WHERE id=$1', [id])).rows[0]!;
    expect(resumed.consent_due_at).toEqual(saved.consent_due_at);
    expect(resumed.user_deleted_at).toEqual(saved.user_deleted_at);
    expect(resumed.phase).toBe(saved.phase);
    expect(resumed.native_completed_at).toBeNull();
    expect(resumed.revision > saved.revision).toBe(true);
  } finally {
    await pool.end();
    fixture.close();
  }
}, 30000);

test('native phase guards refuse unsupported producers, workers and saved versions', async () => {
  const fixture = testDatabase();
  const pool = new Pool({ connectionString: fixture.url });
  const lease = await pool.connect();
  try {
    const id = await startNativeErasure(pool, 'guarded-page', 1);
    await lease.query("SELECT set_config('auth.native_role_producer','1',false)");
    await expect(
      lease.query(
        "INSERT INTO auth_workflow_request(workflow_id,digest,request) VALUES('unversioned-request',decode('00','hex'),'{}')",
      ),
    ).rejects.toThrow('Auth native phase producer version refused');
    await lease.query('BEGIN');
    await lease.query("SELECT set_config('auth.native_phase_worker','1',true)");
    await expect(lease.query('UPDATE auth_erasure SET phase=1 WHERE id=$1', [id])).rejects.toThrow(
      'Auth native phase worker version refused',
    );
    await lease.query('ROLLBACK');
    await lease.query('BEGIN');
    await lease.query("SELECT set_config('auth.erasure_obligation',$1,true)", [id]);
    await expect(lease.query('UPDATE auth_erasure SET phase=phase WHERE id=$1', [id])).rejects.toThrow(
      'Auth native phase worker version refused',
    );
    await lease.query('ROLLBACK');
    await lease.query('BEGIN');
    await lease.query("SELECT set_config('auth.native_phase_worker','3',true)");
    await expect(lease.query('UPDATE auth_erasure SET native_phase_version=2 WHERE id=$1', [id])).rejects.toThrow(
      'auth_erasure_native_phase_version_check',
    );
    await lease.query('ROLLBACK');
    expect((await pool.query('SELECT phase,native_phase_version FROM auth_erasure WHERE id=$1', [id])).rows[0]).toEqual(
      {
        phase: 0,
        native_phase_version: 3,
      },
    );
    expect(
      (await pool.query("SELECT 1 FROM auth_workflow_request WHERE workflow_id='unversioned-request'")).rowCount,
    ).toBe(0);
  } finally {
    lease.release();
    await pool.end();
    fixture.close();
  }
}, 30000);

test('current native creation producers advance through the terminal phase', async () => {
  const f = await nativeFixture();
  try {
    const person = await f.person('native-phase-current');
    for (const producer of NATIVE_CREATION_PARTY_PRODUCERS) {
      const rows = await f.pool.query(
        `SELECT creation_context_version,erasure_actor_version FROM "${producer.table}" WHERE account_id=$1`,
        [person.accountId],
      );
      expect(rows.rowCount).toBe(1);
      expect(rows.rows[0]).toEqual({ creation_context_version: 1, erasure_actor_version: 1 });
    }
    expect((await f.delete(person)).status).toBe(200);
    const obligation = (await f.pool.query('SELECT id FROM auth_erasure WHERE account_id=$1', [person.accountId]))
      .rows[0]!;
    for (let page = 0; page < 140; page++) {
      await nativeErasurePage(f.pool, obligation.id);
      const row = (
        await f.pool.query('SELECT phase,native_completed_at FROM auth_erasure WHERE id=$1', [obligation.id])
      ).rows[0]!;
      if (row.native_completed_at) break;
      await Bun.sleep(100);
    }
    const completed = (
      await f.pool.query('SELECT phase,native_phase_version,native_completed_at FROM auth_erasure WHERE id=$1', [
        obligation.id,
      ])
    ).rows[0]!;
    expect(completed.phase).toBe(102);
    expect(completed.native_phase_version).toBe(3);
    expect(completed.native_completed_at).toBeInstanceOf(Date);
  } finally {
    await f.close();
  }
}, 120_000);
