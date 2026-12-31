import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { migratePlatform } from '../../scripts/migrations.ts';
import { advanceMainAuthClosure, readMainAuthClosure } from '../../src/access/main-auth-closure.ts';
import { installRestoreCustody, installRestoreReceiving } from '../../src/access/restore-receiving.ts';
import {
  AUTH_RECEIVING_CLOSURE_NATIVE_GUARD,
  createAuthHistoryProofBindings,
  readAuthHistoryCompletion,
  readAuthNativeConsumption,
  readHistoricalAuthHistoryCompletion,
} from '../../src/access/shared-history-auth.ts';
import { platformMainAuthority } from '../../src/access/main-authority.ts';
import {
  advanceMainErasure,
  enableMainErasureReceiving,
  readMainErasureEvidence,
  receiveMainErasureEvidence,
} from '../../src/access/main-erasure.ts';
import { advanceNativeErasure, NATIVE_ERASURE_GROUPS, openNativeErasure } from '../../src/access/erasure-native.ts';
import { verifyRestoredAccess } from '../../src/access/restore-erasure.ts';
import { mainErasureDelivered } from '../../src/access/main-erasure-dispatch.ts';
import { suspendAccount, reinstateAccount } from '../support/native-suspension-driver.ts';
import '../support/native-history-composition.ts';
import {
  MAIN_ERASURE_OWNERS,
  parseMainErasureEvidence,
  type MainErasureEvidence,
} from '../../src/access/main-erasure-contract.ts';
import { advanceMainLifecycle, readMainLifecycle } from '../../src/access/main-lifecycle.ts';
import { connectMainAuthority, mainAuthorityHandler } from '../../src/composition/main-transport.ts';
import fence from '../../src/access/lifecycle-fence.sql';
import erase from '../../src/access/lifecycle-erasure.sql';
import { createPool } from '../../src/database/pool.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const deadline = () => Date.now() + 10_000;
const route = 64003;
const at = '2025-02-28 12:34:56.123456+00';
const expiresAt = '2025-03-01T00:00:00.123Z';
const resolvedAt = '2025-03-01T00:00:00.123456+00:00';

// Wire fixture for receiver validation only. Never insert these outcomes into
// either store as acknowledgements or substitute them for participant acceptance.
function message(accountId: string, receiptId: string): MainErasureEvidence {
  const none = { outcome: 'none', retained: [], resolutions: {} } as const;
  return {
    route,
    accountId,
    version: 1,
    at,
    receiptId,
    minimumAuthnEpoch: '4',
    workflowUntil: '1740746096124',
    revision: '1',
    lateItems: false,
    outcomes: {
      library: none,
      commerce: none,
      community: none,
      semantic: none,
      search: none,
      imports: none,
      delivery: none,
      'shared-history': { ...none, outcome: 'erased' },
      content: {
        outcome: 'erased',
        retained: [{ store: 'content.appeal', fields: ['reason'], purpose: 'Appeal record', expiresAt }],
        resolutions: {},
      },
    },
  };
}

test('private erasure decoding requires every Main owner and the original retention contract', () => {
  const input = message(newId(route), newId(route));
  const { content, ...rest } = input.outcomes;
  expect(parseMainErasureEvidence({ ...input, outcomes: rest })).toBeNull();
  expect(parseMainErasureEvidence({ ...input, outcomes: { ...rest, auth: content } })).toBeNull();
  for (const resolutions of [
    { 'content.other': resolvedAt },
    { 'content.appeal': '2025-03-01T00:00:00.122999Z' },
    { 'content.appeal': '2025-04-31T00:00:00.122999Z' },
  ])
    expect(
      parseMainErasureEvidence({ ...input, outcomes: { ...rest, content: { ...content, resolutions } } }),
    ).toBeNull();
  expect(parseMainErasureEvidence({ ...input, revision: '0' })).toBeNull();
});

async function transferAuth(
  platform: Pool,
  main: Pool,
  accountId: string,
  receiptId: string,
  secret: string,
  handler: ReturnType<typeof mainAuthorityHandler>,
) {
  const partition = partitionOf(route);
  const generation = crypto.randomUUID();
  const barrier = { accountId, version: 1, at };
  const source = { ...barrier, receiptId, continuationId: newId(route) };
  const root = { ...barrier, route, receiptId, minimumAuthnEpoch: '4' };
  const config = { origin: 'http://platform.test', secret, revision: 'a'.repeat(40) };
  const { authClosure } = connectMainAuthority(config, handler);
  const advance = (read = authClosure) => advanceMainAuthClosure(main, read, deadline());
  const retry = async (read = authClosure) => {
    const due = await main.query(
      'UPDATE access.main_auth_closure_retry SET next_attempt=statement_timestamp() WHERE route=$1 AND account_id=$2',
      [route, accountId],
    );
    expect(due.rowCount).toBe(1);
    return advance(read);
  };
  // One projection schedules the transfer before any owner can acknowledge.
  // A fresh Source is initialized but cannot supply a physical binding.
  expect(await advance()).toBe(true);
  expect(await readAuthNativeConsumption(main, source)).toBe(false);
  const custody = { physicalClosure: 'c'.repeat(64), receivingClosure: 'd'.repeat(64) };
  async function control(pool: Pool) {
    await pool.query(await Bun.file(new URL('../../scripts/restore/stamp.sql', import.meta.url)).text());
    await pool.query(await Bun.file(new URL('../../scripts/restore/receiving.sql', import.meta.url)).text());
    const accessIncarnation = (await pool.query('SELECT access.auth_restore_incarnation() AS id')).rows[0].id;
    if (pool === platform) await pool.query('SELECT access.initialize_auth_erasure_partition($1)', [partition]);
    const ports = createAuthHistoryProofBindings(pool);
    if (pool === main)
      await ports.invalidateAuthReceivingClosure({
        partition,
        restoreGeneration: crypto.randomUUID(),
        deadline: deadline(),
      });
    await ports.invalidateAuthReceivingClosure({ partition, restoreGeneration: generation, deadline: deadline() });
    expect(
      await installRestoreReceiving(pool, {
        partition,
        accessIncarnation,
        generation,
        receivingIncarnation: generation,
        databaseIdentity: 'split-auth',
        ownerInstallation: 'a'.repeat(64),
        writerFence: 'b'.repeat(64),
        deadline: deadline(),
      }),
    ).toBe(true);
    const registration = await ports.registerAuthReceivingClosure({ barrier, deadline: deadline() });
    if (registration.state !== 'bound') throw new Error('Expected control');
    const binding = registration.binding;
    return {
      binding,
      install: () =>
        installRestoreCustody(pool, { ...custody, accessIncarnation, binding, barrier, deadline: deadline() }),
    };
  }
  const origin = await control(platform);
  const target = await control(main);
  expect(origin.binding.sourceGeneration).not.toBe(target.binding.sourceGeneration);
  expect(origin.binding.controlRevision).not.toBe(target.binding.controlRevision);
  expect(await authClosure(root, deadline())).toBeNull();
  // Start at the Auth producer's immutable native-consumed phase. Neither
  // store can install the independent Main custody before this transfer.
  await platform.query(
    `INSERT INTO access.auth_history_proof(route,account_id,phase,version,at,continuation_id,receipt_id)
     VALUES($1,$2,'native-consumed',$3,$4,$5,$6)`,
    [route, accountId, barrier.version, at, source.continuationId, receiptId],
  );
  expect(await target.install()).toBe(false);
  const denied = connectMainAuthority({ ...config, secret: randomBytes(32).toString('base64url') }, handler);
  await expect(denied.authClosure(root, deadline())).rejects.toThrow();
  expect(await authClosure({ ...root, at: at.replace('123456', '123455') }, deadline())).toBeNull();
  expect(await authClosure({ ...root, minimumAuthnEpoch: '3' }, deadline())).toBeNull();
  expect(await authClosure({ ...root, receiptId: newId(route) }, deadline())).toBeNull();
  await retry(async (request, end) => {
    const report = await authClosure(request, end);
    if (!report) throw new Error('Expected initial consumption');
    return { ...report, receiver: { ...report.receiver, writerFence: 'e'.repeat(64) } };
  });
  expect(await readAuthNativeConsumption(main, source)).toBe(false);
  await retry();
  expect(await readAuthNativeConsumption(main, source)).toBe(true);
  expect(await readHistoricalAuthHistoryCompletion(main, barrier)).toBe(false);

  expect(await origin.install()).toBe(true);
  const closureReceiptId = crypto.randomUUID();
  const nativeObligationId = '9007199254740993';
  const producer = createAuthHistoryProofBindings(platform, () => ({
    async readClosure() {
      return {
        format: AUTH_RECEIVING_CLOSURE_NATIVE_GUARD,
        source,
        binding: origin.binding,
        nativeObligationId,
        closureReceiptId,
      };
    },
  }));
  await producer.recordAuthHistoryCompletion(barrier);
  expect((await authClosure(root, deadline()))?.closure).toBeNull();
  expect(await producer.publishAuthReceivingClosure({ barrier, nativeObligationId, deadline: deadline() })).toBe(true);
  await retry();
  expect(await readHistoricalAuthHistoryCompletion(main, barrier)).toBe(false);
  expect(await target.install()).toBe(true);
  const lost = connectMainAuthority(config, async (request) => {
    const response = await handler(request);
    await response.body?.cancel();
    throw new Error('Lost Platform response');
  });
  await expect(retry(lost.authClosure)).rejects.toThrow();
  expect(await readAuthHistoryCompletion(main, barrier)).toBe(false);
  // A new claimant during the released network request prevents the older
  // attempt from committing either its seal or its queue deletion.
  await expect(
    retry(async (request, end) => {
      const result = await authClosure(request, end);
      await main.query(
        'UPDATE access.main_auth_closure_retry SET token=gen_random_uuid() WHERE route=$1 AND account_id=$2',
        [route, accountId],
      );
      return result;
    }),
  ).rejects.toThrow('Main Auth retry replaced');
  expect(await readHistoricalAuthHistoryCompletion(main, barrier)).toBe(false);
  await retry();
  expect(await readAuthHistoryCompletion(main, barrier)).toBe(true);
  expect(await readHistoricalAuthHistoryCompletion(main, barrier)).toBe(true);
  expect(await advance()).toBe(false);
  const sealed = await main.query(
    `SELECT control_revision, native_obligation_id, closure_receipt_id FROM access.auth_receiving_closure
     WHERE route=$1 AND account_id=$2`,
    [route, accountId],
  );
  expect(sealed.rows).toEqual([
    {
      control_revision: target.binding.controlRevision,
      native_obligation_id: nativeObligationId,
      closure_receipt_id: closureReceiptId,
    },
  ]);
  expect(
    (
      await main.query('SELECT 1 FROM access.erasure_acknowledgement WHERE route=$1 AND account_id=$2', [
        route,
        accountId,
      ])
    ).rowCount,
  ).toBe(0);
}

async function projectDeletion(
  platform: Pool,
  project: () => Promise<unknown>,
  accountId: string,
  receiptId: string,
  rounds: number,
) {
  const transactionId = Bun.randomUUIDv7();
  await platform.query(
    "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
    [route, accountId],
  );
  for (let index = 0; index < rounds; index++) {
    await suspendAccount(platform, accountId);
    await reinstateAccount(platform, accountId);
  }
  await project();
  const connection = await platform.connect();
  try {
    await connection.query('BEGIN');
    await fence.run(connection, {
      route,
      account_id: accountId,
      receipt_id: receiptId,
      tombstone: true,
      kind: 'tombstone',
      prior_operator_id: '',
      transaction_id: transactionId,
      at,
    });
    await erase.run(connection, { route, account_id: accountId, version: 1, at });
    await connection.query('COMMIT');
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
  await project();
  return transactionId;
}

// Isolate the retained fence page. Earlier inventory phases are outside this
// regression. The real commands, dispatcher cut and receipt guards stay active.
async function retrySuspensions(platform: Pool, accountId: string) {
  const key = [route, accountId];
  const receipts = async () =>
    (
      await platform.query(
        'SELECT kind FROM access.lifecycle_fence_receipt WHERE route=$1 AND account_id=$2 ORDER BY kind',
        key,
      )
    ).rows.map((row) => row.kind);
  const pairs = async () =>
    (await platform.query('SELECT 1 FROM access.reinstated_fence WHERE route=$1 AND account_id=$2', key)).rowCount;
  expect(await pairs()).toBe(2);
  const groups = NATIVE_ERASURE_GROUPS();
  const phase = groups.findIndex(([store, role]) => store === 'lifecycle_fence_receipt' && role === 'account_id');
  const id = await openNativeErasure(platform, accountId);
  const setPhase = (index: number) =>
    platform.query('UPDATE access.erasure_native_progress SET phase=$2 WHERE progress_id=$1', [id, index]);
  await setPhase(phase);
  await advanceNativeErasure(platform, id);
  await setPhase(groups.length);
  await advanceNativeErasure(platform, id);
  expect(await receipts()).toEqual(['fence', 'fence', 'tombstone']);
  await expect(
    platform.query("DELETE FROM access.lifecycle_fence_receipt WHERE route=$1 AND account_id=$2 AND kind='fence'", key),
  ).rejects.toThrow('Auth current receiving closure unavailable');
  // Release one original delivery at a time. The second pair must hold the
  // whole page even when the first pair and deletion custody are complete.
  for (const index of [0, 1]) {
    await platform.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
       SELECT partition_no,'effects',epoch,position FROM core.receipt
       WHERE partition_no=$1 AND command_kind='access.account.reinstate'
         AND response->>'accountId'=$2 ORDER BY position LIMIT 1 OFFSET $3
       ON CONFLICT (partition_no,consumer) DO UPDATE SET epoch=excluded.epoch,position=excluded.position`,
      [partitionOf(route), accountId, index],
    );
    expect(await openNativeErasure(platform, accountId)).toBe(id);
    await advanceNativeErasure(platform, id);
    if (index === 0) expect(await receipts()).toEqual(['fence', 'fence', 'tombstone']);
  }
  expect(await receipts()).toEqual([]);
  expect(await pairs()).toBe(0);
  const blocked = await platform.query('SELECT 1 FROM access.erasure_native_blocked WHERE progress_id=$1', [id]);
  expect(blocked.rowCount).toBe(0);
}

// Exercise the sender against a fresh projection, distinct from the receiver's
// wire fixtures. Stage the nine owner rows and the last native page as inputs
// to this scheduling test. It makes no claim about any producer's coverage.
async function retryDelivery(
  platform: Pool,
  main: Pool,
  project: () => Promise<unknown>,
  send: (data: MainErasureEvidence) => Promise<true>,
) {
  const accountId = newId(route);
  const receiptId = newId(route);
  const key = [route, accountId];
  await projectDeletion(platform, project, accountId, receiptId, 0);
  const id = await openNativeErasure(main, accountId);
  const source = await platform.query<{ ordinal: string }>(
    'SELECT ordinal FROM access.auth_erasure_obligation WHERE route=$1 AND account_id=$2',
    key,
  );
  const barrier = {
    route,
    accountId,
    version: 1,
    at,
    receiptId,
    minimumAuthnEpoch: '2',
    ordinal: source.rows[0]!.ordinal,
  };
  const read = () => readMainErasureEvidence(main, barrier, deadline());
  const restore = () => verifyRestoredAccess(main, barrier, deadline());
  const ready = () => mainErasureDelivered(main, accountId);
  const deliver = () => advanceMainErasure(main, send, deadline());
  const late = (name: string) =>
    main.query(
      "INSERT INTO access.erasure_late_item(route,account_id,participant,locator) VALUES($1,$2,'content',$3)",
      [...key, name],
    );
  const clear = () =>
    main.query(
      'UPDATE access.erasure_late_item SET resolved_at=now() WHERE route=$1 AND account_id=$2 AND resolved_at IS NULL',
      key,
    );
  const observed = async () =>
    (await platform.query('SELECT late_items FROM access.main_erasure_evidence WHERE route=$1 AND account_id=$2', key))
      .rows[0]?.late_items;
  await main.query(
    "UPDATE access.erasure SET frontier='[]'::jsonb,workflow_until=1740746096124 WHERE route=$1 AND account_id=$2",
    key,
  );
  await main.query(
    `INSERT INTO access.erasure_acknowledgement(route,account_id,participant,outcome)
     SELECT $1,$2,name,'erased' FROM unnest($3::text[]) name`,
    [...key, [...MAIN_ERASURE_OWNERS]],
  );
  await main.query('UPDATE access.erasure_native_progress SET phase=$2 WHERE progress_id=$1', [
    id,
    NATIVE_ERASURE_GROUPS().length,
  ]);
  const hold = () =>
    main.query(
      "INSERT INTO access.erasure_native_blocked(progress_id,phase,page,reason) VALUES($1,0,0,'native-terminal-consumer')",
      [id],
    );
  const release = () => main.query('DELETE FROM access.erasure_native_blocked WHERE progress_id=$1', [id]);
  await hold();
  expect(await read()).toBeNull();
  expect(await restore()).toBe(false);
  expect(await deliver()).toBe('pending');
  await late('first');
  expect(await deliver()).toBe('delivered');
  expect(await observed()).toBe(true);
  expect(await ready()).toBe(false);
  await clear();
  expect(await deliver()).toBe('pending');
  // Removing the blocker alone is insufficient. Native completion and its
  // local ACK wake delivery without waiting for the failed claim's lease.
  await release();
  expect(await read()).toBeNull();
  expect(await advanceNativeErasure(main, id)).toBe('pending-shared-custody');
  // A recorded ACK for an incompatible inventory cannot certify this installation.
  const inventory = (count: number) =>
    main.query('UPDATE access.erasure_native_progress SET phase_count=$2 WHERE progress_id=$1', [id, count]);
  await inventory(NATIVE_ERASURE_GROUPS().length + 1);
  expect(await read()).toBeNull();
  expect(await restore()).toBe(false);
  await inventory(NATIVE_ERASURE_GROUPS().length);
  // A replayed Access acknowledgement cannot conceal a retained page.
  await hold();
  expect(await read()).toBeNull();
  expect(await restore()).toBe(false);
  await release();
  expect(await advanceNativeErasure(main, id)).toBe('pending-shared-custody');
  expect(await restore()).toBe(true);
  expect(await verifyRestoredAccess(main, { ...barrier, receiptId: newId(route) }, deadline())).toBe(false);
  expect((await read())?.receiptId).toBe(receiptId);
  await expect(
    advanceMainErasure(
      main,
      async (evidence) => {
        await send(evidence);
        throw new Error('lost acceptance');
      },
      deadline(),
    ),
  ).rejects.toThrow('lost acceptance');
  expect(await ready()).toBe(false);
  await main.query('UPDATE access.main_erasure_dispatch SET next_attempt=now() WHERE route=$1 AND account_id=$2', key);
  expect(await deliver()).toBe('delivered');
  expect(await ready()).toBe(true);
  expect(await deliver()).toBe('idle');
  expect(await observed()).toBe(false);
  await late('second');
  expect(await ready()).toBe(false);
  expect(await deliver()).toBe('delivered');
  expect(await observed()).toBe(true);
  await clear();
  const result = await advanceMainErasure(
    main,
    async (evidence) => {
      await send(evidence);
      await late('third');
      return true as const;
    },
    deadline(),
  );
  expect(result).toBe('pending');
  expect(await ready()).toBe(false);
  expect(await deliver()).toBe('delivered');
  expect(await observed()).toBe(true);
  await clear();
  expect(await deliver()).toBe('delivered');
  expect(await observed()).toBe(false);
  expect(await ready()).toBe(true);
  const global = await main.query(
    `SELECT completed_at, EXISTS(SELECT FROM access.erasure_acknowledgement
       WHERE route=$1 AND account_id=$2 AND participant='auth') AS auth
     FROM access.erasure WHERE route=$1 AND account_id=$2`,
    key,
  );
  expect(global.rows).toEqual([{ completed_at: null, auth: false }]);
}

async function exercise(platform: Pool, main: Pool) {
  const accountId = newId(route);
  const receiptId = newId(route);
  const secret = randomBytes(32).toString('base64url');
  const handler = mainAuthorityHandler(secret, {
    ...platformMainAuthority(platform),
    authClosure: (request, end) => readMainAuthClosure(platform, request, end),
    lifecycle: (request, end) => readMainLifecycle(platform, request, end),
    erasure: (evidence, end) => receiveMainErasureEvidence(platform, evidence, end),
  });
  const client = connectMainAuthority({ origin: 'http://platform.test', secret, revision: 'a'.repeat(40) }, handler);
  const project = () => advanceMainLifecycle(main, partitionOf(route), client.lifecycle, deadline());
  const initial = message(accountId, receiptId);
  const send = (data: MainErasureEvidence) => client.erasure(data, deadline());
  const current = async () =>
    (
      await platform.query(
        `SELECT revision, late_items, outcomes->'content'->'resolutions' AS resolutions
         FROM access.main_erasure_evidence WHERE route=$1 AND account_id=$2`,
        [route, accountId],
      )
    ).rows;
  const transactionId = await projectDeletion(platform, project, accountId, receiptId, 2);
  await expect(send(initial)).rejects.toThrow();
  await expect(enableMainErasureReceiving(main, deadline())).rejects.toThrow('Platform erasure receiver');
  await enableMainErasureReceiving(platform, deadline());
  await enableMainErasureReceiving(platform, deadline());
  await expect(platform.query('UPDATE access.main_erasure_receiving SET singleton=false')).rejects.toThrow('permanent');

  // An older worker may try to retire the original receipt before transfer.
  // The specific issuer guard must refuse it independently of Auth's witness.
  const key = [route, accountId, receiptId];
  const retire = () =>
    platform.query(
      'DELETE FROM access.lifecycle_fence_receipt WHERE route=$1 AND account_id=$2 AND receipt_id=$3',
      key,
    );
  const receipt = async () =>
    (
      await platform.query(
        'SELECT * FROM access.lifecycle_fence_receipt WHERE route=$1 AND account_id=$2 AND receipt_id=$3',
        key,
      )
    ).rows;
  const original = await receipt();
  expect(original).toEqual([
    {
      route,
      account_id: accountId,
      receipt_id: receiptId,
      minimum_authn_epoch: '4',
      kind: 'tombstone',
      prior_operator_account_id: null,
      transaction_id: transactionId,
      operator_account_id: null,
      operator_reservation_id: null,
      operator_continuation_id: null,
      barrier_purpose: null,
    },
  ]);
  await expect(retire()).rejects.toThrow('Main tombstone transfer pending');
  expect(await receipt()).toEqual(original);

  // No local owner has run, including shared History. No sender can infer none.
  expect(await readMainErasureEvidence(main, initial, deadline())).toBeNull();
  expect(await advanceMainErasure(main, client.erasure, deadline())).toBe('idle');
  await transferAuth(platform, main, accountId, receiptId, secret, handler);
  const attemptCompletion = () =>
    platform.query('UPDATE access.erasure SET completed_at=now() WHERE route=$1 AND account_id=$2', [route, accountId]);
  await expect(attemptCompletion()).rejects.toThrow('Main erasure evidence pending');
  await expect(send({ ...initial, at: at.replace('123456', '123455') })).rejects.toThrow();
  await expect(send({ ...initial, receiptId: newId(route) })).rejects.toThrow();
  await expect(send({ ...initial, minimumAuthnEpoch: '3' })).rejects.toThrow();
  expect(await current()).toEqual([]);

  expect(await send(initial)).toBe(true);
  expect(await send(initial)).toBe(true);
  expect(await current()).toEqual([{ revision: '1', late_items: false, resolutions: {} }]);
  const late = { ...initial, revision: '2', lateItems: true };
  expect(await send(late)).toBe(true);
  await expect(send(initial)).rejects.toThrow();
  await expect(send({ ...late, lateItems: false })).rejects.toThrow();
  await expect(attemptCompletion()).rejects.toThrow('Main erasure evidence pending');
  await expect(retire()).rejects.toThrow('Main tombstone transfer pending');
  expect(await receipt()).toEqual(original);
  expect(await current()).toEqual([{ revision: '2', late_items: true, resolutions: {} }]);

  const resolutions = { 'content.appeal': resolvedAt };
  const content = { ...initial.outcomes.content, resolutions };
  const final = { ...initial, revision: '3', outcomes: { ...initial.outcomes, content } };
  expect(await send(final)).toBe(true);
  await expect(send({ ...initial, revision: '4' })).rejects.toThrow();
  const changed = { ...content, retained: [{ ...content.retained[0]!, purpose: 'Altered' }] };
  await expect(send({ ...final, revision: '4', outcomes: { ...final.outcomes, content: changed } })).rejects.toThrow();
  expect(await current()).toEqual([{ revision: '3', late_items: false, resolutions }]);
  const local = await platform.query(
    `SELECT e.completed_at, a.participant FROM access.erasure e
     LEFT JOIN access.erasure_acknowledgement a USING(route, account_id) WHERE e.route=$1 AND e.account_id=$2`,
    [route, accountId],
  );
  expect(local.rows).toEqual([{ completed_at: null, participant: null }]);
  await retrySuspensions(platform, accountId);
  await retryDelivery(platform, main, project, send);
}

test('Split erasure waits for historical reversals and Main Access, then reopens only the changed revision', async () => {
  const empty = new URL(process.env.DATABASE_URL!);
  empty.pathname = '/template0';
  const issuer = await openIsolatedDatabase(empty);
  const platform = createPool(issuer.url, { max: 1 });
  try {
    await migratePlatform(issuer.url);
    const product = await openIsolatedDatabase();
    const main = createPool(product.url, { max: 1 });
    try {
      await exercise(platform, main);
    } finally {
      await closeDatabaseResources(() => main.end(), product.close);
    }
  } finally {
    await closeDatabaseResources(() => platform.end(), issuer.close);
  }
}, 180_000);
