import { afterAll, beforeAll, describe } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import { advanceNativeErasure, openNativeErasure, NATIVE_ERASURE_GROUPS } from '../../src/access/erasure-native.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { discoverErasurePage } from '../../src/access/erasure-progress.ts';
import { LIVE_COPY_PREFIX } from '../../src/access/live-copy-seal.ts';
import { LiveCopyPendingError } from '../../src/access/live-copy.ts';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { createGrantCommands } from '../../src/access/grant-commands.ts';
import { nativeFixture, scopes } from './native-account-bindings-fixture.ts';
import { configureTestReceiptKeys, testReceiptKeys } from '../support/receipt-keys.ts';
import { deletePersona } from '../support/account-deletion.ts';
import { expect, test } from 'bun:test';
import type { AuthErasureObligation, AuthErasureObligationCursor } from '@rezics/auth-contract';
import { createAuthBindings } from '../../src/access/auth-bindings.ts';
import { createAuthErasureObligationBindings } from '../../src/access/auth-erasure-obligations.ts';
import { createAuthHistoryProofBindings } from '../../src/access/shared-history-auth.ts';
import { createLifecycleCommands, LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import '../support/native-history-composition.ts';
import { composeAccessApplication } from '../../src/composition/access.ts';

type Fixture = Awaited<ReturnType<typeof openGrowthDatabase>>;
const deadline = () => Date.now() + 10000;
async function person(db: Fixture, route: number) {
  const accountId = newId(route);
  await db.admin.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
     VALUES($1,$2,'actor','active',$2)`,
    [route, accountId],
  );
  await db.admin.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
     VALUES($1,$2,$2,'account:delete','(,)'::tstzrange,$2)`,
    [route, accountId],
  );
  return accountId;
}
async function erase(db: Fixture, accountId: string) {
  configureTestReceiptKeys(db.pool);
  const access = admittedAccess({ actions: LIFECYCLE_ACTIONS });
  const actor = await authenticateAccount(
    access,
    { pool: db.pool, deadline: deadline() },
    {
      accountId,
      clientId: 'auth-obligation-test',
      scopes: [...LIFECYCLE_ACTIONS.keys()],
    },
  );
  return createLifecycleCommands({ pool: db.pool, access }).tombstone(
    { actor, deadline: deadline() },
    { accountId, key: Bun.randomUUIDv7() },
  );
}

test('Trusted Auth restore reconciliation discovers exact committed Access erasure obligations absent from an old Auth snapshot using native bounded partition-led sealed feed and exact immutable source floor without scanning living accounts or acknowledging cleanup', async () => {
  const db = await openGrowthDatabase();
  configureTestReceiptKeys(db.pool);
  try {
    let historical: AuthErasureObligation[] = [];
    {
      // Simulate genuine rows committed before feed installation, preserving native
      // tombstone receipts. Only the new producer is disabled in this isolated fixture.
      await db.admin.query('ALTER TABLE access.erasure DISABLE TRIGGER auth_erasure_producer');
      const ids: string[] = [];
      try {
        for (let i = 0; i < 49; i++) {
          const id = await person(db, 0);
          await erase(db, id);
          ids.push(id);
        }
      } finally {
        await db.admin.query('ALTER TABLE access.erasure ENABLE TRIGGER auth_erasure_producer');
      }
      // An old floor can be recovered only from its retained native tombstone
      // receipt, never this unrelated later current floor.
      await db.admin.query('UPDATE access.account SET minimum_authn_epoch=99 WHERE route=0');
      const bootstrapPorts = createAuthErasureObligationBindings(db.pool);
      const bootstrapCut = crypto.randomUUID();
      await bootstrapPorts.startAuthErasureObligationCut({ cutId: bootstrapCut, deadline: deadline() });
      const cursor = { partition: 0, afterOrdinal: '0' };
      const first = await bootstrapPorts.pageAuthErasureObligations({
        cutId: bootstrapCut,
        cursor,
        deadline: deadline(),
      });
      expect(first).toMatchObject({ state: 'initializing', next: cursor, obligations: [] });
      expect((await db.admin.query('SELECT 1 FROM access.auth_erasure_obligation WHERE partition_no=0')).rowCount).toBe(
        48,
      );
      const page = await bootstrapPorts.pageAuthErasureObligations({
        cutId: bootstrapCut,
        cursor,
        deadline: deadline(),
      });
      expect(page.obligations).toHaveLength(48);
      expect(page.obligations.every((o) => o.minimumAuthnEpoch === '2')).toBe(true);
      expect(page.state).toBe('page');
      const tail = await bootstrapPorts.pageAuthErasureObligations({
        cutId: bootstrapCut,
        cursor: page.next!,
        deadline: deadline(),
      });
      expect(tail.obligations).toHaveLength(1);
      expect(new Set([...page.obligations, ...tail.obligations].map((o) => o.accountId))).toEqual(new Set(ids));
      historical = [...page.obligations, ...tail.obligations];
    }
    const accountId = await person(db, 0);
    const living = await person(db, 16);
    const native = await erase(db, accountId);
    const ports = createAuthBindings({ pool: db.pool, ...createAuthHistoryProofBindings(db.pool) });
    const original = await ports.readAuthErasureObligation({ accountId, deadline: deadline() });
    expect(original.state).toBe('ready');
    if (original.state !== 'ready') throw new Error('Missing native obligation');
    expect(original.obligation).toMatchObject({
      route: 0,
      accountId,
      version: 1,
      receiptId: native.value.receiptId,
      minimumAuthnEpoch: native.value.minimumAuthnEpoch,
    });
    expect(original.obligation.at).toBe((await ports.readAuthErasureBarrier!(accountId))!.at);
    expect(await ports.readAuthErasureSource!({ accountId, receiptId: native.value.receiptId })).toBeNull();
    // Later native floors cannot relabel the original tombstone floor.
    await db.admin.query(
      'UPDATE access.account SET minimum_authn_epoch=minimum_authn_epoch+7 WHERE route=0 AND account_id=$1',
      [accountId],
    );
    expect(await ports.readAuthErasureObligation({ accountId, deadline: deadline() })).toEqual(original);
    expect(await ports.readAuthErasureObligation({ accountId: living, deadline: deadline() })).toEqual({
      state: 'absent',
    });
    const cutId = crypto.randomUUID();
    const initial = await ports.startAuthErasureObligationCut({ cutId, deadline: deadline() });
    expect(await ports.startAuthErasureObligationCut({ cutId, deadline: deadline() })).toEqual(initial);
    expect((await ports.verifyAuthErasureObligationCut({ cutId, partition: 0, deadline: deadline() })).state).toBe(
      'pending',
    );
    let cursor: AuthErasureObligationCursor | null = { partition: 0, afterOrdinal: '0' };
    const recovered: AuthErasureObligation[] = [];
    while (cursor) {
      const page = await ports.pageAuthErasureObligations({ cutId, cursor, deadline: deadline() });
      expect(page.obligations.length).toBeLessThanOrEqual(48);
      expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThanOrEqual(65536);
      expect(page.pending).toEqual([]);
      expect(['page', 'partition-end']).toContain(page.state);
      recovered.push(...page.obligations);
      if (page.next) expect(page.next.partition).toBe(cursor.partition + (page.state === 'partition-end' ? 1 : 0));
      cursor = page.next;
    }
    expect(recovered).toEqual([...historical, original.obligation]);
    expect(await ports.verifyAuthErasureObligationCut({ cutId, partition: 0, deadline: deadline() })).toMatchObject({
      state: 'current',
      highWater: original.obligation.ordinal,
      sourceEpoch: 1,
      sourceOwner: 'b',
    });
    // Cut exhaustion is not an ACK or a history/native cleanup proof.
    expect(
      (
        await db.admin.query('SELECT 1 FROM access.erasure_acknowledgement WHERE route=0 AND account_id=$1', [
          accountId,
        ])
      ).rowCount,
    ).toBe(0);
    expect(
      (await db.admin.query('SELECT 1 FROM access.auth_history_proof WHERE route=0 AND account_id=$1', [accountId]))
        .rowCount,
    ).toBe(0);
    const later = await person(db, 0);
    await erase(db, later);
    expect((await ports.verifyAuthErasureObligationCut({ cutId, partition: 0, deadline: deadline() })).state).toBe(
      'pending',
    );
    const replay = await ports.pageAuthErasureObligations({
      cutId,
      cursor: { partition: 0, afterOrdinal: '0' },
      deadline: deadline(),
    });
    expect(replay.obligations).toEqual(historical.slice(0, 48));
    const laterPoint = await ports.readAuthErasureObligation({ accountId: later, deadline: deadline() });
    expect(laterPoint.state).toBe('ready');
    if (laterPoint.state === 'ready')
      expect(BigInt(laterPoint.obligation.ordinal)).toBeGreaterThan(BigInt(original.obligation.ordinal));
    await expect(
      ports.pageAuthErasureObligations({ cutId, cursor: { partition: 0, afterOrdinal: '999' }, deadline: deadline() }),
    ).rejects.toThrow();
    await expect(ports.readAuthErasureObligation({ accountId, deadline: Date.now() - 1 })).rejects.toThrow();
  } finally {
    await db.close();
  }
}, 120000);

test('missing original native floor evidence remains pending and ownership changes refuse the source', async () => {
  const db = await openGrowthDatabase();
  configureTestReceiptKeys(db.pool);
  try {
    const ports = createAuthErasureObligationBindings(db.pool);
    const missing = await person(db, 16);
    // A permanent root without original native floor evidence cannot be certified
    // from its current floor, even when the account is terminal and fenced.
    await db.admin.query(
      "UPDATE access.account SET state='deleted',authn_fenced=true,minimum_authn_epoch=123 WHERE route=16 AND account_id=$1",
      [missing],
    );
    await db.admin.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES(16,$1,1,clock_timestamp())', [
      missing,
    ]);
    const cutId = crypto.randomUUID();
    await ports.startAuthErasureObligationCut({ cutId, deadline: deadline() });
    let cursor: AuthErasureObligationCursor = { partition: 0, afterOrdinal: '0' };
    while (cursor.partition === 0) {
      const page = await ports.pageAuthErasureObligations({ cutId, cursor, deadline: deadline() });
      cursor = page.next!;
    }
    const pending = await ports.pageAuthErasureObligations({ cutId, cursor, deadline: deadline() });
    expect(pending).toMatchObject({
      state: 'pending',
      obligations: [],
      cut: { sealedPartitions: 1 },
      pending: [{ accountId: missing, reason: 'original-floor-unavailable' }],
    });
    expect(await ports.readAuthErasureObligation({ accountId: missing, deadline: deadline() })).toMatchObject({
      state: 'pending',
      reason: 'original-floor-unavailable',
    });
    expect((await ports.verifyAuthErasureObligationCut({ cutId, partition: 1, deadline: deadline() })).state).toBe(
      'pending',
    );
    await expect(
      db.admin.query(
        'UPDATE access.auth_erasure_obligation SET minimum_authn_epoch=123 WHERE route=16 AND account_id=$1',
        [missing],
      ),
    ).rejects.toThrow();
    const before = (await db.admin.query('SELECT node,epoch,write_state FROM core.partition WHERE partition_no=1'))
      .rows;
    await expect(db.admin.query('UPDATE core.partition SET epoch=epoch+1 WHERE partition_no=1')).rejects.toThrow(
      'Live copy domain requires native lineage reconciliation before activation',
    );
    expect(
      (await db.admin.query('SELECT node,epoch,write_state FROM core.partition WHERE partition_no=1')).rows,
    ).toEqual(before);
    expect(await ports.readAuthErasureObligation({ accountId: missing, deadline: deadline() })).toMatchObject({
      state: 'pending',
      reason: 'original-floor-unavailable',
    });
    expect(await ports.pageAuthErasureObligations({ cutId, cursor, deadline: deadline() })).toMatchObject({
      state: 'pending',
      pending: [{ accountId: missing, reason: 'original-floor-unavailable' }],
    });
    await db.admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=1");
    try {
      expect(await ports.readAuthErasureObligation({ accountId: missing, deadline: deadline() })).toMatchObject({
        state: 'pending',
        reason: 'source-unavailable',
      });
      expect(await ports.pageAuthErasureObligations({ cutId, cursor, deadline: deadline() })).toMatchObject({
        state: 'pending',
        reason: 'source-unavailable',
      });
    } finally {
      await db.admin.query("UPDATE core.partition SET write_state='active' WHERE partition_no=1");
    }
  } finally {
    await db.close();
  }
}, 120000);

describe('Access native terminal cleanup', () => {
  const pool = createPool(process.env.DATABASE_URL!);
  let auth: Awaited<ReturnType<typeof nativeFixture>>;
  let kernel: ReturnType<typeof createKernel>;
  const key = () => crypto.randomUUID();
  let prefix = 0;
  const person = () => auth.person(`native_erase_${key().replaceAll('-', '_')}_${prefix++}`);
  const context = async (bearer: string) => ({
    pool,
    deadline: Date.now() + 10000,
    actor: await auth.access.authenticate(bearer, { pool, deadline: Date.now() + 10000 }),
  });
  async function preferences(accountId: string, bearer: string, idempotencyKey: string) {
    return kernel.handle(
      new Request(`http://kernel.test/v1/accounts/${accountId}/preferences`, {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${bearer}`,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(idempotencyKey),
        },
        body: JSON.stringify({
          expectedVersion: 0,
          spoilerLevel: 2,
          suitability: 'show',
          shelf: { gridSize: 'large', layouts: { all: 'table' }, tableColumns: ['title'] },
        }),
      }),
    );
  }
  async function snapshot(store: string, accountId: string) {
    // Independent exact locators, not discovery's output or participant completion.
    return (
      await pool.query(`SELECT * FROM access.${store} WHERE route=$1 AND account_id=$2`, [
        routeOf(accountId),
        accountId,
      ])
    ).rows;
  }
  async function ownerGroups(progressId: string) {
    // Stop at the first foreign role: this is a native page test, not a coverage waiver.
    while (
      (await pool.query('SELECT phase FROM access.erasure_native_progress WHERE progress_id=$1', [progressId])).rows[0]
        .phase < 2
    )
      await advanceNativeErasure(pool, progressId);
  }

  beforeAll(async () => {
    scopes.push('account:read', 'account:update', 'account:delete');
    auth = await nativeFixture(pool);
    kernel = createKernel({
      pool,
      routeKey: new Uint8Array(32).fill(28),
      tokens: auth.referenceKeys,
      receiptKeys: testReceiptKeys(),
      access: () => auth.access,
      writeRate: createWriteRateLimiter({
        secret: 'erasure-native-write-limiter-secret',
        overrides: JSON.stringify({ 'new-account': { write: { maximum: 100000, seconds: 86400 } } }),
      }),
    });
  }, 120000);
  afterAll(async () => {
    try {
      await auth?.close();
    } finally {
      await pool.end();
    }
  });

  test('live-copy coverage waits for its original home and a racing retry cannot rewind a consumed page', async () => {
    const erased = await person();
    await deletePersona({ pool, auth }, erased);
    const progressId = await openNativeErasure(pool, erased.accountId);
    const groups = NATIVE_ERASURE_GROUPS();
    const phase = groups.findIndex(([store]) => store === 'live_copy_inventory');
    expect(phase).toBeGreaterThan(0);
    const blocked = async () =>
      (
        await pool.query(
          `SELECT b.page,b.reason,p.native_complete_at FROM access.erasure_native_blocked b
           JOIN access.erasure_native_progress p USING(progress_id) WHERE b.progress_id=$1 AND b.phase=$2`,
          [progressId, phase],
        )
      ).rows;
    const pending = { page: 0, reason: 'live-copy-original-role-coverage', native_complete_at: null };
    await pool.query('UPDATE access.erasure_native_progress SET phase=$2 WHERE progress_id=$1', [progressId, phase]);
    // The isolated fixture has no bootstrap worker. Both unvisited homes start uncovered.
    expect(
      (
        await pool.query(`SELECT FROM access.live_copy_bootstrap WHERE partition_no IN (0,1)
         AND NOT (covered OR sales_covered OR work_covered OR receipts_covered)`)
      ).rowCount,
    ).toBe(2);
    expect(await advanceNativeErasure(pool, progressId)).toBe('advanced');
    expect(await blocked()).toEqual([pending]);
    await pool.query('UPDATE access.erasure_native_progress SET phase=$2 WHERE progress_id=$1', [
      progressId,
      groups.length,
    ]);
    expect(await advanceNativeErasure(pool, progressId)).toBe('pending-native-consumer');
    expect(await blocked()).toEqual([pending]);

    // Let the first retry discover home zero. Hold its destructive checkpoint while
    // a second retry reaches the uncovered next home with the old blocked page.
    const held = await pool.connect();
    const running: Promise<unknown>[] = [];
    const waitForWriters = async (count: number, attempt: Promise<unknown>) => {
      let failure: unknown;
      void attempt.then(
        () => {
          failure = new Error('Native discovery skipped its checkpoint');
        },
        (error: unknown) => {
          failure = error;
        },
      );
      const until = deadline();
      for (;;) {
        if (failure) throw failure;
        const waiting = await pool.query(
          `SELECT FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'
           AND query LIKE '%FROM access.erasure_native_progress%FOR UPDATE%'`,
        );
        if (waiting.rowCount === count) return;
        if (Date.now() >= until) throw new Error('Native discovery did not reach its checkpoint');
        await Bun.sleep(10);
      }
    };
    try {
      await pool.query(
        `UPDATE access.live_copy_bootstrap SET covered=true,sales_covered=true,work_covered=true,receipts_covered=true
         WHERE partition_no=0`,
      );
      await held.query('BEGIN');
      await held.query('SELECT FROM access.erasure_native_progress WHERE progress_id=$1 FOR UPDATE', [progressId]);
      for (const count of [1, 2]) {
        const attempt = advanceNativeErasure(pool, progressId);
        running.push(attempt);
        await waitForWriters(count, attempt);
      }
      await held.query('COMMIT');
      expect(await Promise.all(running)).toEqual(['pending-native-consumer', 'advanced']);
      expect(await blocked()).toEqual([{ ...pending, page: 1 }]);
      expect(await advanceNativeErasure(pool, progressId)).toBe('pending-native-consumer');
      expect(await blocked()).toEqual([{ ...pending, page: 1 }]);
    } finally {
      await held.query('ROLLBACK');
      held.release();
      await Promise.allSettled(running);
      await pool.query(
        `UPDATE access.live_copy_bootstrap SET covered=false,sales_covered=false,work_covered=false,receipts_covered=false
         WHERE partition_no=0`,
      );
    }
  }, 120000);

  test('one bounded seal walk protects both copy stores without skipping another inventory or a missing proof', async () => {
    const erased = await person();
    const accountId = erased.accountId;
    const claim = (store: string, page: number) =>
      discoverErasurePage(pool, { accountId, store, role: 'account_id', page });
    const inventory = 'live_copy_inventory';
    const business = 'live_copy_business_inventory';
    const next = async (store: string) => {
      const { rows } = await pool.query(
        'SELECT partition_no FROM access.erasure_progress WHERE route=$1 AND account_id=$2 AND store=$3 AND role=$4',
        [routeOf(accountId), accountId, store, 'account_id'],
      );
      return rows[0]?.partition_no;
    };
    const closed = async () =>
      (
        await pool.query(
          'SELECT partition_no FROM access.live_copy_seal WHERE account_id=$1 AND sealed ORDER BY partition_no',
          [accountId],
        )
      ).rows.map((row) => row.partition_no);
    const initial = await pool.query(
      `SELECT partition_no,covered,sales_covered,work_covered,receipts_covered FROM access.live_copy_bootstrap
         WHERE partition_no BETWEEN 0 AND $1 ORDER BY partition_no`,
      [LIVE_COPY_PREFIX + 7],
    );
    expect(initial.rowCount).toBe(LIVE_COPY_PREFIX + 8);
    try {
      // A genuine inventory admission is serialized by the same account/home
      // key as the source store, even when that store has no personal rows.
      const orderId = newId(80);
      const enroll = () =>
        pool.query(
          `INSERT INTO access.live_copy_business_inventory(route,account_id,kind,locator)
          VALUES(80,$1,'commerce-work',jsonb_build_object('orderId',$2::uuid)) ON CONFLICT DO NOTHING`,
          [accountId, orderId],
        );
      await enroll();
      await deletePersona({ pool, auth }, erased);
      await openNativeErasure(pool, accountId);
      await pool.query(
        `UPDATE access.live_copy_bootstrap SET covered=true,sales_covered=true,work_covered=true,
        receipts_covered=partition_no<>7 WHERE partition_no BETWEEN 0 AND $1`,
        [LIVE_COPY_PREFIX + 7],
      );
      const first = await claim(inventory, 0);
      expect(first).toEqual({ page: 0, partition: 0, keys: [], done: false });
      expect(await next(inventory)).toBe(7);
      expect(await closed()).toEqual([0, 1, 2, 3, 4, 5, 6]);
      // Replay must not visit the next, currently uncovered home.
      expect(await claim(inventory, 0)).toEqual(first);
      await expect(claim(inventory, 1)).rejects.toBeInstanceOf(LiveCopyPendingError);
      await expect(enroll()).rejects.toMatchObject({ code: '23514' });
      await expect(
        pool.query(
          `INSERT INTO access.live_copy_inventory(route,account_id,item,source_domain,transition_id)
           SELECT 80,$1,'source',domain_id,$2 FROM access.live_copy_domain WHERE partition_no=5`,
          [accountId, newId(80)],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      // A retained seal is insufficient after any coverage proof is lost.
      await pool.query('UPDATE access.live_copy_bootstrap SET sales_covered=false WHERE partition_no=2');
      expect((await claim(business, 0)).keys).toEqual([]);
      expect(await next(business)).toBe(2);
      await expect(claim(business, 1)).rejects.toBeInstanceOf(LiveCopyPendingError);
      await pool.query('UPDATE access.live_copy_bootstrap SET sales_covered=true WHERE partition_no=2');
      expect((await claim(business, 1)).partition).toBe(2);
      expect(await next(business)).toBe(5);
      const occupied = await claim(business, 2);
      expect(occupied).toMatchObject({ partition: 5, page: 2, done: false });
      expect(occupied.keys).toHaveLength(1);
      expect(occupied.keys[0]!.slice(0, 3)).toEqual(['80', accountId, 'commerce-work']);
      expect(JSON.parse(occupied.keys[0]![3]!)).toEqual({ orderId });
      expect(await claim(business, 2)).toEqual(occupied);
      expect(await next(business)).toBe(7);
      expect(await next(inventory)).toBe(7);
      await pool.query('UPDATE access.live_copy_bootstrap SET receipts_covered=true WHERE partition_no=7');
      expect((await claim(inventory, 1)).partition).toBe(7);
      expect(await next(inventory)).toBe(7 + LIVE_COPY_PREFIX);
      expect(await next(business)).toBe(7);
      expect(await closed()).toEqual(Array.from({ length: 7 + LIVE_COPY_PREFIX }, (_, i) => i));
      expect((await readErasureStatus(pool, accountId))?.participants.access?.outcome).toBe('pending');
    } finally {
      await pool.query(
        `UPDATE access.live_copy_bootstrap b SET covered=r.covered,sales_covered=r.sales_covered,
            work_covered=r.work_covered,receipts_covered=r.receipts_covered
          FROM jsonb_to_recordset($1::jsonb) r(partition_no int,covered boolean,sales_covered boolean,work_covered boolean,receipts_covered boolean)
          WHERE b.partition_no=r.partition_no`,
        [JSON.stringify(initial.rows)],
      );
    }
  }, 120000);

  test('isolated native completion uses the composed coordinator port and replay preserves shared custody', async () => {
    const accessApplication = composeAccessApplication();
    expect(composeAccessApplication()).toBe(accessApplication);
    const erased = await person();
    await deletePersona({ pool, auth }, erased);
    const progressId = await openNativeErasure(pool, erased.accountId);
    const groups = NATIVE_ERASURE_GROUPS();
    const terminal = groups.findIndex(([store, role]) => store === 'account' && role === 'account_id');
    // Isolate the last retry after an operated subject's original relation
    // slot has been consumed. The tombstone still carries the reservation ID.
    const key = [routeOf(erased.accountId), erased.accountId];
    await pool.query('UPDATE access.account SET operator_reservation_id=$3 WHERE route=$1 AND account_id=$2', [
      ...key,
      crypto.randomUUID(),
    ]);
    const setPhase = (phase: number) =>
      pool.query('UPDATE access.erasure_native_progress SET phase=$2 WHERE progress_id=$1', [progressId, phase]);
    const account = async () =>
      (
        await pool.query(
          `SELECT created_at,operator_relation_version,operator_reservation_id
           FROM access.account WHERE route=$1 AND account_id=$2`,
          key,
        )
      ).rows[0];
    await setPhase(terminal);
    expect(await advanceNativeErasure(pool, progressId)).toBe('advanced');
    expect((await account()).created_at).not.toBeNull();
    await setPhase(groups.length);
    expect(await advanceNativeErasure(pool, progressId)).toBe('pending-native-consumer');
    expect(await account()).toEqual({ created_at: null, operator_relation_version: '0', operator_reservation_id: null });

    const first = await advanceNativeErasure(pool, progressId);
    expect(first).toBe('pending-shared-custody');
    const native = (
      await pool.query('SELECT native_complete_at,pending FROM access.erasure_native_progress WHERE progress_id=$1', [
        progressId,
      ])
    ).rows[0]!;
    expect(native.native_complete_at).not.toBeNull();
    expect(native.pending).toBe('shared-history-producer');
    expect(
      (
        await pool.query(
          `SELECT outcome FROM access.erasure_acknowledgement
           WHERE route=$1 AND account_id=$2 AND participant='access'`,
          [routeOf(erased.accountId), erased.accountId],
        )
      ).rows,
    ).toEqual([{ outcome: 'erased' }]);

    const replay = await advanceNativeErasure(pool, progressId);
    expect(replay).toBe('pending-shared-custody');
    const status = await readErasureStatus(pool, erased.accountId);
    expect(status?.participants.access?.outcome).toBe('erased');
    expect(status?.participants['shared-history']?.outcome).toBe('pending');
    expect(status?.completedAt).toBeNull();
  });

  test('confirmed native deletion purges exact account resources, preserves survivors, and old bearer/replay cannot restore preferences', async () => {
    const erased = await person();
    const survivor = await person();
    const preferenceKey = key();
    expect((await preferences(erased.accountId, erased.bearer, preferenceKey)).status).toBe(200);
    expect((await preferences(survivor.accountId, survivor.bearer, key())).status).toBe(200);
    const survivorBefore = await snapshot('account_preferences', survivor.accountId);
    // A grant to a surviving account/resource survives even though its granter is erased.
    const ctx = await context(erased.bearer);
    await createGrantCommands({ pool, access: auth.access, managementAction: 'account:manage' }).create(ctx, {
      resource: { route: routeOf(erased.accountId)!, id: erased.accountId },
      subject: { kind: 'account', id: survivor.accountId },
      actions: ['account:read'],
      valid: '(,)',
      key: key(),
    });
    const target = await person();
    await createGrantCommands({ pool, access: auth.access, managementAction: 'account:manage' }).create(
      await context(target.bearer),
      {
        resource: { route: routeOf(target.accountId)!, id: target.accountId },
        subject: { kind: 'account', id: erased.accountId },
        actions: ['account:read'],
        valid: '(,)',
        key: key(),
      },
    );
    // Give the erasing human grant authority on a surviving resource via the ordinary command.
    await createGrantCommands({ pool, access: auth.access, managementAction: 'account:manage' }).create(
      await context(target.bearer),
      {
        resource: { route: routeOf(target.accountId)!, id: target.accountId },
        subject: { kind: 'account', id: erased.accountId },
        actions: ['account:manage'],
        valid: '(,)',
        key: key(),
      },
    );
    await createGrantCommands({ pool, access: auth.access, managementAction: 'account:manage' }).create(ctx, {
      resource: { route: routeOf(target.accountId)!, id: target.accountId },
      subject: { kind: 'account', id: survivor.accountId },
      actions: ['account:read'],
      valid: '(,)',
      key: key(),
    });
    const survivingGrant = (
      await pool.query('SELECT * FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3', [
        routeOf(target.accountId),
        target.accountId,
        survivor.accountId,
      ])
    ).rows;
    expect(survivingGrant).toHaveLength(1);
    await deletePersona({ pool, auth }, erased);
    const progressId = await openNativeErasure(pool, erased.accountId);
    await ownerGroups(progressId);
    expect(await snapshot('account_preferences', erased.accountId)).toEqual([]);
    expect(
      (
        await pool.query('SELECT 1 FROM access.resource_grant WHERE route=$1 AND resource_id=$2', [
          routeOf(erased.accountId),
          erased.accountId,
        ])
      ).rows,
    ).toEqual([]);
    expect(await snapshot('account_preferences', survivor.accountId)).toEqual(survivorBefore);
    expect(
      (
        await pool.query('SELECT * FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3', [
          routeOf(target.accountId),
          target.accountId,
          survivor.accountId,
        ])
      ).rows,
    ).toEqual(survivingGrant);
    expect((await preferences(erased.accountId, erased.bearer, preferenceKey)).status).toBe(401);
    expect((await preferences(erased.accountId, erased.bearer, key())).status).toBe(401);
    expect(await snapshot('account_preferences', erased.accountId)).toEqual([]);
    expect((await readErasureStatus(pool, erased.accountId))?.participants.access?.outcome).toBe('pending');
  }, 120000);

  test('purge and checkpoint roll back together; a lost committed response resumes from native state in a fresh pool', async () => {
    const erased = await person();
    await deletePersona({ pool, auth }, erased);
    const progressId = await openNativeErasure(pool, erased.accountId);
    await advanceNativeErasure(pool, progressId); // preferences: next phase owns default grants
    const before = (
      await pool.query('SELECT phase,page FROM access.erasure_native_progress WHERE progress_id=$1', [progressId])
    ).rows;
    await pool.query(`CREATE FUNCTION public.reject_native_checkpoint() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.phase <> OLD.phase OR NEW.page <> OLD.page THEN RAISE EXCEPTION 'native checkpoint failed'; END IF;
      RETURN NEW; END $$`);
    await pool.query(`CREATE TRIGGER reject_native_checkpoint BEFORE UPDATE ON access.erasure_native_progress
      FOR EACH ROW EXECUTE FUNCTION public.reject_native_checkpoint()`);
    try {
      await expect(advanceNativeErasure(pool, progressId)).rejects.toThrow('native checkpoint failed');
    } finally {
      await pool.query('DROP TRIGGER reject_native_checkpoint ON access.erasure_native_progress');
      await pool.query('DROP FUNCTION public.reject_native_checkpoint()');
    }
    expect(
      (await pool.query('SELECT phase,page FROM access.erasure_native_progress WHERE progress_id=$1', [progressId]))
        .rows,
    ).toEqual(before);
    expect(
      (
        await pool.query('SELECT 1 FROM access.resource_grant WHERE route=$1 AND resource_id=$2', [
          routeOf(erased.accountId),
          erased.accountId,
        ])
      ).rowCount,
    ).toBeGreaterThan(0);
    await advanceNativeErasure(pool, progressId); // committed page, simulate losing its response
    const restarted = createPool(process.env.DATABASE_URL!);
    try {
      expect(await openNativeErasure(restarted, erased.accountId)).toBe(progressId);
      await advanceNativeErasure(restarted, progressId);
    } finally {
      await restarted.end();
    }
    expect(
      (
        await pool.query('SELECT 1 FROM access.resource_grant WHERE route=$1 AND resource_id=$2', [
          routeOf(erased.accountId),
          erased.accountId,
        ])
      ).rowCount,
    ).toBe(0);
    const copiedKeys = await pool.query(
      `SELECT result FROM access.erasure_progress
      WHERE route=$1 AND account_id=$2 AND store='resource_grant' AND role='resource_id'`,
      [routeOf(erased.accountId), erased.accountId],
    );
    expect(copiedKeys.rows[0].result).toBeNull();
  }, 120000);

  test('missing permanent obligation cannot open native work or mutate a surviving account', async () => {
    const survivor = await person();
    const before = await snapshot('account', survivor.accountId);
    await expect(openNativeErasure(pool, survivor.accountId)).rejects.toThrow();
    expect(await snapshot('account', survivor.accountId)).toEqual(before);
    expect(NATIVE_ERASURE_GROUPS()).toContainEqual(['resource_grant', 'subject_id']);
    expect(NATIVE_ERASURE_GROUPS()).toContainEqual(['resource_role_grant', 'subject_id']);
    expect(NATIVE_ERASURE_GROUPS()).toContainEqual(['resource_denial', 'subject_id']);
  });

  test('native cleanup severs bootstrap attribution and rate associations without reopening either owner', async () => {
    const erased = await person();
    const survivor = await person();
    const { bootstrapGovernance, BootstrapGovernanceUnavailableError, PLATFORM_RESOURCE } =
      await import('../../src/access/bootstrap-governance.ts');
    await bootstrapGovernance(pool, erased.accountId);
    const retained = await context(erased.bearer);
    const surviving = await context(survivor.bearer);
    const limiter = createWriteRateLimiter({ secret: 'native-erasure-account-binding-secret' });
    expect(await limiter.spend(retained, 'write')).toEqual({ allowed: true });
    expect(await limiter.spend(surviving, 'write')).toEqual({ allowed: true });
    const nativeRates = (accountId: string) =>
      pool.query(
        `SELECT identity_digest,family,count,expires_at,account_id FROM access.write_rate_counter
       WHERE route=$1 AND account_id=$2 ORDER BY identity_digest,family`,
        [routeOf(accountId), accountId],
      );
    expect((await nativeRates(erased.accountId)).rows.length).toBeGreaterThan(0);
    const survivorBefore = (await nativeRates(survivor.accountId)).rows;
    await deletePersona({ pool, auth }, erased);
    // This object was authenticated before T. No bearer reauthentication is used
    // to obtain the denial: the counter's own transaction must enforce the fence.
    await expect(limiter.spend(retained, 'write')).rejects.toThrow();
    const progressId = await openNativeErasure(pool, erased.accountId);
    const lastRate = NATIVE_ERASURE_GROUPS().findIndex(([store]) => store === 'write_rate_counter');
    for (;;) {
      const progress = await pool.query('SELECT phase FROM access.erasure_native_progress WHERE progress_id=$1', [
        progressId,
      ]);
      if (progress.rows[0].phase > lastRate) break;
      await advanceNativeErasure(pool, progressId);
    }
    expect((await nativeRates(erased.accountId)).rows).toEqual([]);
    const bootstrap = await pool.query(
      'SELECT route,resource_id,account_id,transaction_id FROM access.governance_bootstrap WHERE route=$1 AND resource_id=$2',
      [PLATFORM_RESOURCE.route, PLATFORM_RESOURCE.id],
    );
    expect(bootstrap.rows).toEqual([
      { route: 0, resource_id: PLATFORM_RESOURCE.id, account_id: null, transaction_id: null },
    ]);
    await expect(bootstrapGovernance(pool, survivor.accountId)).rejects.toBeInstanceOf(
      BootstrapGovernanceUnavailableError,
    );
    expect((await nativeRates(survivor.accountId)).rows).toEqual(survivorBefore);
    await expect(limiter.spend(retained, 'write')).rejects.toThrow();
    expect((await nativeRates(erased.accountId)).rows).toEqual([]);
    expect((await readErasureStatus(pool, erased.accountId))?.participants.access?.outcome).toBe('pending');
  }, 600000);
});
