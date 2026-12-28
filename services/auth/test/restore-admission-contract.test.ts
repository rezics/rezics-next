import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import { createAuthHost, createAuthService, type AuthServiceOptions, type AuthHostOptions } from '../src/index.ts';
import {
  importRestoredAuthProgress,
  replayRestoredAuthPage,
  requireRestoredAuthAdmission,
  type AuthRestoredGeneration,
} from '../src/restore-admission.ts';
import {
  installNativeRoleCoverage,
  installNativeRoleProducer,
  reconcileNativeRoleCoveragePage,
} from '../src/erasure-coverage.ts';
import { testDatabase } from '../scripts/database.ts';
import { failNativeQueries, nativeFixture, nativeFixtureResources, ownNativePool } from './support/erasure-native.ts';

function closedOptions(database: Pool): AuthServiceOptions {
  return {
    database,
    issuer: 'https://restore.auth.test',
    audience: 'https://restore.api.test',
    secret: 'restore admission contract secret at least 32 bytes',
    signing: { activeKid: 'must-not-start', privateKeys: [] },
    trustedAccess: {} as AuthServiceOptions['trustedAccess'],
    restoredGeneration: { kind: 'RESTORED', generation: 'declared-restored-copy' },
  };
}

// Only the unverified declaration is stored: refusal precedes signer/SDK work.
// A dependency returning a readiness flag cannot bypass the missing Source API.
test('An explicitly restored Auth generation remains closed before handler issuer workflow and writer admission until exact independent Source obligations and genuine original native progress are reconciled without renewing consent deadlines or claiming backup custody', async () => {
  const resources = nativeFixtureResources();
  try {
    const fixture = testDatabase();
    resources.own('restored database', () => fixture.close());
    const database = new Pool({ connectionString: fixture.url });
    ownNativePool(database, resources, 'restored Auth pool');
    await expect(createAuthService(closedOptions(database))).rejects.toMatchObject({
      name: 'AuthRestoreAdmissionError',
      code: 'database-owner-unavailable',
    });
    expect(
      (await database.query('SELECT inventory,native_coverage_started FROM auth_restore_generation')).rows,
    ).toEqual([{ inventory: null, native_coverage_started: false }]);
    await expect(requireRestoredAuthAdmission(database)).rejects.toMatchObject({ code: 'restore-lineage-unavailable' });
    expect((await database.query('SELECT 1 FROM auth_signing_key LIMIT 1')).rowCount).toBe(0);
    await expect(
      createAuthHost({
        ...closedOptions(database),
        stagingKey: new Uint8Array(32),
        access: {} as AuthHostOptions['access'],
      }),
    ).rejects.toMatchObject({ name: 'AuthRestoreAdmissionError', code: 'database-owner-unavailable' });
    // Host refusal still owns and closes its pools; it has returned no service,
    // handler, issuer, workflow runtime or maintenance task to the deployment.
    expect(database.ended).toBe(true);
  } finally {
    await resources.close();
  }
}, 60_000);

test('missing or ambiguous verified lineage refuses construction without reading or logging native payload', async () => {
  for (const pending of ['restore-lineage-unavailable', 'restore-lineage-mismatch'] as const) {
    const resources = nativeFixtureResources();
    try {
      const fixture = testDatabase();
      resources.own('restored database', () => fixture.close());
      const database = new Pool({ connectionString: fixture.url });
      ownNativePool(database, resources, 'restored Auth pool');
      const options = closedOptions(database);
      options.restoredGeneration!.databaseOwner = {
        async verifyRestoredDatabase() {
          return { pending };
        },
        async recoverCommittedNativeProgress() {
          throw new Error('must not read original progress');
        },
      };
      await expect(createAuthService(options)).rejects.toMatchObject({
        name: 'AuthRestoreAdmissionError',
        code: pending,
      });
      expect((await database.query('SELECT inventory FROM auth_restore_generation')).rows).toEqual([
        { inventory: null },
      ]);
    } finally {
      await resources.close();
    }
  }
}, 60_000);

// These fixture inventory identities exercise native binding/refusal only.
// They are NOT a production backup verifier, sealed Source feed or certificate.
test('a local restore cursor rolls back with its first receipt and preserves the original deletion cutoff across generations', async () => {
  const resources = nativeFixtureResources();
  let restoreQueries = () => {};
  try {
    const f = await nativeFixture();
    resources.own('native fixture', () => f.close());
    const copy = testDatabase();
    resources.own('restored database', () => copy.close());
    const restored = new Pool({ connectionString: copy.url, max: 1 });
    ownNativePool(restored, resources, 'restored Auth pool');
    resources.own('native query fault reset', () => restoreQueries());
    const victim = await f.person('admission-victim');
    const living = await f.person('admission-living');
    const oldUsers = (
      await f.pool.query('SELECT * FROM "user" WHERE id=ANY($1)', [[victim.accountId, living.accountId]])
    ).rows;
    for (const row of oldUsers)
      await restored.query(
        'INSERT INTO "user" OVERRIDING USER VALUE SELECT * FROM json_populate_record(NULL::"user",$1::json)',
        [JSON.stringify(row)],
      );
    await restored.query(
      `INSERT INTO auth_effect_receipt(receipt_id,account_id,purpose,minimum_authn_epoch,acting_human_id)
       VALUES ('first',$1,'sessions',7,$2),('second',$1,'sessions',7,$2),('living-witness',$1,'sessions',7,NULL)`,
      [living.accountId, victim.accountId],
    );
    expect((await f.delete(victim)).status).toBe(200);
    const original = (
      await f.pool.query('SELECT e.*, to_jsonb(e)::text AS snapshot FROM auth_erasure e WHERE account_id=$1', [
        victim.accountId,
      ])
    ).rows[0]!;
    expect(original.source_discharged_at).toBeInstanceOf(Date);
    expect(original.consent_due_at).toBeInstanceOf(Date);
    const image = f.restoredGeneration(restored, 'native-fixture-copy-one');
    const owner = image.databaseOwner!;
    const inventory = await owner.verifyRestoredDatabase({ database: restored, generation: image.generation });
    if ('pending' in inventory) throw new Error('Missing original inventory');
    const progress = await owner.recoverCommittedNativeProgress({ inventory, accountId: victim.accountId });
    if ('pending' in progress) throw new Error('Missing original progress');
    const point = await image.obligations!.readAuthErasureObligation({
      accountId: victim.accountId,
      deadline: Date.now() + 5000,
    });
    if (point.state !== 'ready') throw new Error('Missing native Source obligation');
    expect(progress.floor).toBe(original.barrier);
    expect(progress.consumer).toMatchObject({ state: 'accepted', receiptId: original.source_receipt_id });
    // Supply a local old-image cursor for the native engine only. No installed
    // receiver, public import, live handoff or completion record is supplied.
    const client = await restored.connect();
    let id: string;
    try {
      await client.query('BEGIN');
      await lockNativeErasureFrontier(client);
      id = (
        await client.query<{ id: string }>(
          'INSERT INTO auth_erasure OVERRIDING USER VALUE SELECT * FROM json_populate_record(NULL::auth_erasure,$1::json) RETURNING id',
          [original.snapshot],
        )
      ).rows[0]!.id;
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      await client.release();
    }
    const seed = async (current: AuthRestoredGeneration) => {
      expect(await replayRestoredAuthPage(restored, current, id)).toEqual({ pending: 'original-progress-unavailable' });
      await restored.query(
        `INSERT INTO auth_restore_replay(generation,obligation_id,original_progress,source_obligation)
         VALUES ($1,$2,$3::jsonb,$4::jsonb)`,
        [current.generation, id, JSON.stringify(progress), JSON.stringify(point.obligation)],
      );
      expect(await replayRestoredAuthPage(restored, current, id)).toEqual({ pending: 'receiving-closure-pending' });
    };
    await seed(image);
    const receipts = async () =>
      (await restored.query('SELECT receipt_id FROM auth_effect_receipt ORDER BY receipt_id')).rows.map(
        (row) => row.receipt_id,
      );
    const cursor = async (current: AuthRestoredGeneration) =>
      (
        await restored.query(
          'SELECT phase,after_key,user_replayed,copies_completed_at FROM auth_restore_replay WHERE generation=$1 AND obligation_id=$2',
          [current.generation, id],
        )
      ).rows[0]!;
    const immutable = async () =>
      (
        await restored.query(
          `SELECT phase,after_key,client_phase,barrier,applicable,accepted_at,source_route,kernel_version,kernel_at,
       user_deleted_at,consent_due_at,consent_completed_at,source_workflow_id,source_continuation_id,
       source_receipt_id,source_accepted_at,source_discharged_at,source_published_at FROM auth_erasure WHERE id=$1`,
          [id],
        )
      ).rows[0]!;
    const before = await immutable();
    installNativeRoleProducer(restored);
    await installNativeRoleCoverage(restored);
    for (let i = 0; i < 100; i++) if (!(await reconcileNativeRoleCoveragePage(restored))) break;
    let changed = false;
    restoreQueries = failNativeQueries(restored, (sql) => {
      if (sql.startsWith('DELETE FROM "auth_effect_receipt"')) changed = true;
      return changed && sql.startsWith('UPDATE auth_restore_replay SET phase=');
    });
    const page = () => nativeErasurePage(restored, id, undefined, image.generation);
    let previous = await cursor(image);
    await expect(
      (async () => {
        for (let i = 0; i < 160; i++) {
          previous = await cursor(image);
          await page();
        }
        throw new Error('Native restore never selected the receipt page');
      })(),
    ).rejects.toThrow('Injected native consumer interruption');
    restoreQueries();
    expect(await cursor(image)).toEqual(previous);
    expect(await receipts()).toEqual(['first', 'living-witness', 'second']);
    await page();
    expect(await receipts()).toEqual(['living-witness', 'second']);
    for (let i = 0; i < 180; i++) {
      await page();
      if ((await cursor(image)).user_replayed) break;
    }
    expect(await cursor(image)).toMatchObject({ user_replayed: true, copies_completed_at: null });
    expect(await receipts()).toEqual(['living-witness']);
    expect((await restored.query('SELECT id FROM "user"')).rows).toEqual([{ id: living.accountId }]);
    expect(
      (await restored.query('SELECT due_at FROM auth_consent_erasure WHERE account_id=$1', [victim.accountId])).rows,
    ).toEqual([{ due_at: original.consent_due_at }]);
    expect(await immutable()).toEqual(before);
    const replacement = f.restoredGeneration(restored, 'native-fixture-copy-two');
    await seed(replacement);
    expect(await cursor(replacement)).toEqual({
      phase: 0,
      after_key: '',
      user_replayed: false,
      copies_completed_at: null,
    });
    expect((await cursor(image)).user_replayed).toBe(true);
    expect(await immutable()).toEqual(before);
  } finally {
    await resources.close();
  }
}, 120_000);

test('missing original Auth tail stays pending even when an old restored image has no native obligation', async () => {
  const resources = nativeFixtureResources();
  try {
    const fixture = testDatabase();
    resources.own('restored database', () => fixture.close());
    const database = new Pool({ connectionString: fixture.url });
    ownNativePool(database, resources, 'restored Auth pool');
    const restored: AuthRestoredGeneration = {
      kind: 'RESTORED',
      generation: 'missing-native-tail',
      databaseOwner: {
        async verifyRestoredDatabase() {
          return {
            generation: 'missing-native-tail',
            databaseIdentity: 'native-fixture-auth-database',
            inventoryEntry: 'fixture',
            inventoryVersion: 'one',
            sourceCluster: 'fixture',
            sourceTimeline: 'fixture',
            sourceLineage: 'fixture',
            capturePoint: 'before',
            committedNativeTail: 'unavailable',
          };
        },
        async recoverCommittedNativeProgress() {
          return { pending: 'original-progress-unavailable' };
        },
      },
    };
    await expect(importRestoredAuthProgress(database, restored, 'absent-from-old-copy')).rejects.toMatchObject({
      code: 'original-progress-unavailable',
    });
    expect((await database.query('SELECT 1 FROM auth_erasure LIMIT 1')).rowCount).toBe(0);
    await expect(requireRestoredAuthAdmission(database)).rejects.toMatchObject({ code: 'restore-lineage-unavailable' });
  } finally {
    await resources.close();
  }
});

// Delivered Source integration: all successful point/page/verifier values below
// come from native Access, never from a header/empty-page readiness callback.
import { newId } from '../../kernel/src/route/route.ts';
import { nativeErasurePage, startNativeErasure } from '../src/erasure-native.ts';
import { lockNativeErasureFrontier } from '../src/erasure-phases.ts';
import { stageRestoredAuthObligations } from '../src/restore-admission.ts';

// nativeFixture installs Reylo against its kernel database before these imports.
async function nativeSourceModules() {
  return {
    ...(await import('../../kernel/src/access/auth-erasure-obligations.ts')),
    ...(await import('../../kernel/src/access/lifecycle.ts')),
    ...(await import('../../kernel/test/support/admitted-access.ts')),
  };
}

async function nativeRestoreRoot(f: Awaited<ReturnType<typeof nativeFixture>>, route: number) {
  const {
    admittedAccess,
    authenticateAccount,
    createLifecycleCommands,
    LIFECYCLE_ACTIONS,
    createAuthErasureObligationBindings,
  } = await nativeSourceModules();
  const accountId = newId(route);
  await f.kernel.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
     VALUES($1,$2,'actor','active',$2)`,
    [route, accountId],
  );
  await f.kernel.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
     VALUES($1,$2,$2,'account:delete','(,)'::tstzrange,$2)`,
    [route, accountId],
  );
  const access = admittedAccess({ actions: LIFECYCLE_ACTIONS });
  const actor = await authenticateAccount(
    access,
    { pool: f.kernel, deadline: Date.now() + 10000 },
    {
      accountId,
      clientId: 'restore-native-source',
      scopes: [...LIFECYCLE_ACTIONS.keys()],
    },
  );
  await createLifecycleCommands({ pool: f.kernel, access }).tombstone(
    { actor, deadline: Date.now() + 10000 },
    { accountId, key: crypto.randomUUID() },
  );
  const point = await createAuthErasureObligationBindings(f.kernel).readAuthErasureObligation({
    accountId,
    deadline: Date.now() + 10000,
  });
  if (point.state !== 'ready') throw new Error('Actual native tombstone did not produce its obligation');
  // This is real ORIGINAL Auth progress in the surviving database, not progress
  // synthesized in the old restored snapshot from Source alone.
  await startNativeErasure(f.pool, accountId, Number(point.obligation.minimumAuthnEpoch), point.obligation);
  return point.obligation;
}

test('an interrupted empty Source page retries its cut and a real obligation waits for the physical receiver', async () => {
  const resources = nativeFixtureResources();
  let unfault = () => {};
  try {
    const f = await nativeFixture();
    resources.own('native fixture', () => f.close());
    const copy = testDatabase();
    resources.own('restored database', () => copy.close());
    const database = new Pool({ connectionString: copy.url, max: 1 });
    ownNativePool(database, resources, 'restored Auth pool');
    resources.own('native query fault reset', () => unfault());
    // Partition zero is empty. The first real obligation is in partition one.
    const root = await nativeRestoreRoot(f, 16);
    const restored = f.restoredGeneration(database, 'native-obligation-page-copy');
    const native = restored.obligations!;
    let pageDeadline = 0;
    const cuts = new Set<string>();
    const points: string[] = [];
    restored.obligations = {
      ...native,
      async startAuthErasureObligationCut(input) {
        expect(database.idleCount).toBe(database.totalCount);
        cuts.add(input.cutId);
        pageDeadline = input.deadline;
        return native.startAuthErasureObligationCut(input);
      },
      async pageAuthErasureObligations(input) {
        expect(database.idleCount).toBe(database.totalCount);
        expect(input.deadline).toBe(pageDeadline);
        return native.pageAuthErasureObligations(input);
      },
      async readAuthErasureObligation(input) {
        expect(database.idleCount).toBe(database.totalCount);
        expect(input.deadline).toBe(pageDeadline);
        points.push(input.accountId);
        return native.readAuthErasureObligation(input);
      },
    };
    const state = async () =>
      (
        await database.query(
          'SELECT source_cut_id,source_cursor,source_revision FROM auth_restore_generation WHERE generation=$1',
          [restored.generation],
        )
      ).rows[0]!;
    unfault = failNativeQueries(database, (sql) => sql.startsWith('UPDATE auth_restore_generation SET source_cut='));
    await expect(stageRestoredAuthObligations(database, restored)).rejects.toThrow(
      'Injected native consumer interruption',
    );
    unfault();
    const before = await state();
    expect(before.source_cursor).toEqual({ partition: 0, afterOrdinal: '0' });
    expect(await stageRestoredAuthObligations(database, restored)).toEqual({ pending: 'source-consumer-pending' });
    const checkpoint = await state();
    expect(checkpoint.source_cursor).toEqual({ partition: 1, afterOrdinal: '0' });
    expect(checkpoint.source_revision).not.toBe(before.source_revision);
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(stageRestoredAuthObligations(database, restored)).rejects.toMatchObject({
        code: 'receiving-closure-pending',
      });
      expect(await state()).toEqual(checkpoint);
    }
    expect([...cuts]).toEqual([before.source_cut_id]);
    expect(points).toEqual([root.accountId, root.accountId]);
    expect((await database.query('SELECT 1 FROM auth_erasure')).rowCount).toBe(0);
    expect((await database.query('SELECT 1 FROM auth_restore_replay')).rowCount).toBe(0);
    expect(
      (
        await f.kernel.query('SELECT 1 FROM access.auth_receiving_obligation WHERE route=$1 AND account_id=$2', [
          root.route,
          root.accountId,
        ])
      ).rowCount,
    ).toBe(1);
    await expect(requireRestoredAuthAdmission(database, restored)).rejects.toMatchObject({
      code: 'receiving-closure-pending',
    });
  } finally {
    await resources.close();
  }
}, 120_000);

// Fault wrappers below only deny/change actual native reads; none supplies
// successful Source authority, native original progress or external proof.
test('native Source point disagreement, exact floor domain and missing original Auth tail never import replacement progress', async () => {
  const resources = nativeFixtureResources();
  try {
    const f = await nativeFixture();
    resources.own('native fixture', () => f.close());
    const copy = testDatabase();
    resources.own('restored database', () => copy.close());
    const database = new Pool({ connectionString: copy.url, max: 1 });
    ownNativePool(database, resources, 'restored Auth pool');
    const root = await nativeRestoreRoot(f, 65535);
    const restored = f.restoredGeneration(database, 'point-mismatch-copy');
    const native = restored.obligations!;
    for (const minimumAuthnEpoch of ['2147483648', '9007199254740993', '1.5', '02', '-1', '2e0']) {
      restored.obligations = {
        ...native,
        async readAuthErasureObligation(input) {
          const point = await native.readAuthErasureObligation(input);
          if (point.state !== 'ready') return point;
          return { state: 'ready', obligation: { ...point.obligation, minimumAuthnEpoch } };
        },
      };
      await expect(importRestoredAuthProgress(database, restored, root.accountId)).rejects.toMatchObject({
        code: 'original-progress-mismatch',
      });
    }
    restored.obligations = native;
    const recover = restored.databaseOwner!.recoverCommittedNativeProgress;
    const inventory = await restored.databaseOwner!.verifyRestoredDatabase({
      database,
      generation: restored.generation,
    });
    if ('pending' in inventory) throw new Error('Missing native fixture inventory');
    const genuine = await recover({ inventory, accountId: root.accountId });
    if ('pending' in genuine) throw new Error('Missing original native progress');
    for (const changed of [
      { ...genuine, floor: genuine.floor + 1 },
      { ...genuine, source: { ...genuine.source, route: 4095 } },
      { ...genuine, source: { ...genuine.source, version: genuine.source.version + 1 } },
      { ...genuine, source: { ...genuine.source, at: new Date(0).toISOString() } },
    ]) {
      restored.databaseOwner!.recoverCommittedNativeProgress = async () => changed;
      await expect(importRestoredAuthProgress(database, restored, root.accountId)).rejects.toMatchObject({
        code: 'original-progress-mismatch',
      });
    }
    restored.databaseOwner!.recoverCommittedNativeProgress = async () => ({ pending: 'original-progress-unavailable' });
    await expect(importRestoredAuthProgress(database, restored, root.accountId)).rejects.toMatchObject({
      code: 'original-progress-unavailable',
    });
    expect((await database.query('SELECT 1 FROM auth_erasure')).rowCount).toBe(0);
    restored.databaseOwner!.recoverCommittedNativeProgress = recover;
    expect(genuine.source.route).toBe(65535);
    expect(
      (await f.kernel.query('SELECT access.initialize_auth_erasure_partition(4095) AS ready')).rows[0]!.ready,
    ).toBe(true);
    await expect(importRestoredAuthProgress(database, restored, root.accountId)).rejects.toMatchObject({
      code: 'receiving-closure-pending',
    });
    expect((await database.query('SELECT 1 FROM auth_erasure')).rowCount).toBe(0);
    expect((await database.query('SELECT 1 FROM auth_restore_replay')).rowCount).toBe(0);
    await f.kernel.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=4095");
    try {
      await expect(importRestoredAuthProgress(database, restored, root.accountId)).rejects.toMatchObject({
        code: 'source-consumer-pending',
      });
      await expect(requireRestoredAuthAdmission(database)).rejects.toMatchObject({
        code: 'restore-lineage-unavailable',
      });
    } finally {
      await f.kernel.query("UPDATE core.partition SET write_state='active' WHERE partition_no=4095");
    }
  } finally {
    await resources.close();
  }
}, 120_000);

test('a missing original floor and a fenced Source keep the same bounded page', async () => {
  const resources = nativeFixtureResources();
  try {
    const f = await nativeFixture();
    resources.own('native fixture', () => f.close());
    const copy = testDatabase();
    resources.own('restored database', () => copy.close());
    const database = new Pool({ connectionString: copy.url, max: 1 });
    ownNativePool(database, resources, 'restored Auth pool');
    const accountId = newId(16);
    await f.kernel.query(
      `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
      VALUES(16,$1,'actor','active',$1)`,
      [accountId],
    );
    await f.kernel.query(
      "UPDATE access.account SET state='deleted',authn_fenced=true,minimum_authn_epoch=123 WHERE route=16 AND account_id=$1",
      [accountId],
    );
    await f.kernel.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES(16,$1,1,clock_timestamp())', [
      accountId,
    ]);
    const restored = f.restoredGeneration(database, 'unknown-original-floor-copy');
    await stageRestoredAuthObligations(database, restored);
    await stageRestoredAuthObligations(database, restored);
    const checkpoint = async () =>
      (await database.query('SELECT source_cut_id,source_cursor FROM auth_restore_generation')).rows[0]!;
    const before = await checkpoint();
    expect(before.source_cursor).toEqual({ partition: 1, afterOrdinal: '0' });
    const page = (await database.query('SELECT page FROM auth_restore_source_partition WHERE partition=1')).rows[0]!
      .page;
    expect(page).toMatchObject({ state: 'pending', pending: [{ accountId, reason: 'original-floor-unavailable' }] });
    expect((await database.query('SELECT 1 FROM auth_erasure')).rowCount).toBe(0);
    await f.kernel.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=1");
    try {
      await stageRestoredAuthObligations(database, restored);
      expect(await checkpoint()).toEqual(before);
      expect(
        (await database.query('SELECT page FROM auth_restore_source_partition WHERE partition=1')).rows[0]!.page,
      ).toMatchObject({ state: 'pending', reason: 'source-unavailable' });
      await expect(requireRestoredAuthAdmission(database, restored)).rejects.toMatchObject({
        code: 'source-consumer-pending',
      });
    } finally {
      await f.kernel.query("UPDATE core.partition SET write_state='active' WHERE partition_no=1");
    }
  } finally {
    await resources.close();
  }
}, 120_000);
