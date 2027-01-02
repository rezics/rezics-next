import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createPool } from '../../src/database/pool.ts';
import { bootstrapGovernance } from '../../src/access/bootstrap-governance.ts';
import { createOperatorFenceStep } from '../../src/access/operator-fence-work.ts';
import { newId, routeOf, partitionOf } from '../../src/route/route.ts';
import { accountsWorkModule } from '../../src/access/membership-work.ts';
import { startWorker } from '../../src/worker.ts';
import { encodeListCursor } from '../../src/tokens/list-cursor.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { continuationFixture, required } from './support/continuation-fixture.ts';

const suite = await continuationFixture(createPool);
const {
  kernel,
  facts,
  kernelUrl,
  kernelHttp,
  issuer,
  audience,
  routeKey,
  referenceKeys,
  workflows,
  readyBindings,
  readyApprovals,
  link,
  bearer,
  person,
} = suite;
let worker: ReturnType<typeof Bun.spawn> | undefined;
let workerLog = '';
let governor: Awaited<ReturnType<typeof person>>;
async function startKernelWorker() {
  const child = Bun.spawn(['bun', fileURLToPath(import.meta.url)], {
    env: {
      ...process.env,
      OPERATOR_FENCE_WORKER: '1',
      KERNEL_ROUTE_KEY: routeKey.toString('base64url'),
      KERNEL_SESSION_KEYS: `1:${Buffer.from(referenceKeys.keys.get(1)!).toString('base64url')}`,
      AUTH_ISSUER: issuer,
      AUTH_AUDIENCE: audience,
      AUTH_JWKS_URL: `${issuer}/.well-known/jwks.json`,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  worker = child;
  void new Response(child.stderr).text().then((value) => {
    workerLog += value;
  });
  const reader = child.stdout.getReader();
  let output = '';
  while (!output.includes('Worker ready')) {
    const value = await reader.read();
    if (value.done) throw new Error(`Worker exited: ${workerLog}`);
    output += new TextDecoder().decode(value.value);
  }
  workerLog += output;
  void (async () => {
    while (true) {
      const value = await reader.read();
      if (value.done) return;
      workerLog += new TextDecoder().decode(value.value);
    }
  })();
}
async function stopKernelWorker() {
  if (!worker) return;
  const child = worker;
  child.kill('SIGTERM');
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const exited = await Promise.race([
    child.exited.then(() => true),
    new Promise<boolean>((resolve) => {
      timeout = setTimeout(() => resolve(false), 5000);
    }),
  ]);
  if (timeout) clearTimeout(timeout);
  if (!exited) {
    child.kill('SIGKILL');
    await child.exited;
  }
  worker = undefined;
}
async function waitFor(work: () => Promise<boolean>) {
  const until = Date.now() + 25_000;
  do {
    if (await work()) return;
    await Bun.sleep(50);
  } while (Date.now() < until);
  throw new Error(`Worker did not finish: ${workerLog}`);
}
async function seedUnrelatedSubjects(operatorAccountId: string, subjects: string[]) {
  if (subjects.length === 0) return;
  const links = subjects.map((accountId) => ({
    accountId,
    route: routeOf(accountId)!,
    reservationId: newId(routeOf(operatorAccountId)!),
    reservationTransactionId: randomUUID(),
    relationTransactionId: randomUUID(),
  }));
  const accounts = await facts.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id,membership_inverse_complete)
     SELECT route,account_id,'actor','active',account_id,true
     FROM unnest($1::integer[],$2::uuid[]) AS rows(route,account_id)`,
    [links.map((link) => link.route), links.map((link) => link.accountId)],
  );
  await facts.query(
    `INSERT INTO access.lifecycle_coordination
       (route,account_id,reservation_id,related_account_id,purpose,transaction_id)
     SELECT $1, $2, reservation_id, subject_account_id, 'operator', transaction_id
     FROM unnest($3::uuid[],$4::uuid[],$5::uuid[]) AS rows(reservation_id,subject_account_id,transaction_id)`,
    [
      routeOf(operatorAccountId),
      operatorAccountId,
      links.map((link) => link.reservationId),
      links.map((link) => link.accountId),
      links.map((link) => link.reservationTransactionId),
    ],
  );
  await facts.query(
    `INSERT INTO access.operator_relation_slot
       (route,subject_account_id,reservation_id,operator_account_id,terminal,transaction_id)
     SELECT route,subject_account_id,reservation_id,$1,false,transaction_id
     FROM unnest($2::integer[],$3::uuid[],$4::uuid[],$5::uuid[])
       AS rows(route,subject_account_id,reservation_id,transaction_id)`,
    [
      operatorAccountId,
      links.map((link) => link.route),
      links.map((link) => link.accountId),
      links.map((link) => link.reservationId),
      links.map((link) => link.relationTransactionId),
    ],
  );
  const linked = await facts.query(
    `WITH input AS MATERIALIZED (
       SELECT * FROM unnest($1::integer[],$2::uuid[],$3::uuid[],$4::uuid[])
         AS rows(route,account_id,reservation_id,transaction_id)
     ), counter_time AS MATERIALIZED (
       SELECT set_config('rezics.operator_at', transaction_timestamp()::text, true)
     )
     UPDATE access.account a
     SET operator_account_id=$5,operator_reservation_id=i.reservation_id,transaction_id=i.transaction_id
     FROM input i CROSS JOIN counter_time
     WHERE a.account_id=i.account_id AND a.route=i.route`,
    [
      links.map((link) => link.route),
      links.map((link) => link.accountId),
      links.map((link) => link.reservationId),
      links.map((link) => link.relationTransactionId),
      operatorAccountId,
    ],
  );
  if (accounts.rowCount !== subjects.length || linked.rowCount !== subjects.length)
    throw new Error(`Bulk fixture mismatch: accounts=${accounts.rowCount}, links=${linked.rowCount}`);
}
async function fixture() {
  const operator = await person();
  const credentials = [await person(), await person()];
  const credentialTokens = await Promise.all(credentials.map((value) => bearer(value.caller)));
  const subjects = credentials.map((value) => value.accountId);
  // The two credential-bearing subjects use native commands; unrelated fixture
  // accounts and their persisted responsibility rows are seeded in bulk.
  for (const subject of subjects) await link(operator.accountId, subject);
  const unrelated = Array.from({ length: 203 }, () => newId(0x7432));
  await seedUnrelatedSubjects(operator.accountId, unrelated);
  subjects.push(...unrelated);
  const pending = await readyBindings().operators.reserveResponsibility({
    operatorAccountId: operator.accountId,
    subjectAccountId: newId(0x7432),
    key: randomUUID(),
  });
  return { operator, credentials, credentialTokens, subjects, pending: pending.value };
}
async function suspended(accountId: string) {
  return (
    await facts.query(
      'SELECT state,authn_fenced AS fenced,minimum_authn_epoch::text AS epoch FROM access.account WHERE route=$1 AND account_id=$2',
      [routeOf(accountId), accountId],
    )
  ).rows[0];
}
async function suspensionRoute(accountId: string, caller = governor.caller) {
  return kernelHttp.fetch(
    new Request(`${audience}/v1/accounts/${accountId}:suspend`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await bearer(caller)}`,
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(randomUUID()),
      },
      body: '{}',
    }),
  );
}
async function rootFor(accountId: string) {
  const row = (
    await facts.query('SELECT operation_key FROM access.committed_continuation WHERE route=$1 AND account_id=$2', [
      routeOf(accountId),
      accountId,
    ])
  ).rows[0];
  return required(await readyBindings().continuations.read(row.operation_key, accountId), 'Missing root');
}
async function jobFor(accountId: string) {
  const result = await facts.query<{
    continuationId: string;
    previous: string | null;
    parked: boolean;
    leased: boolean;
  }>(
    `SELECT j.continuation_id AS "continuationId", j.previous_page_key AS previous,
            j.next_attempt IS NULL AS parked, j.claim_id IS NOT NULL AS leased
       FROM access.operator_fence_job j JOIN access.committed_continuation c USING (route,continuation_id)
       WHERE c.route=$1 AND c.account_id=$2`,
    [routeOf(accountId), accountId],
  );
  expect(result.rows.length).toBeLessThanOrEqual(1);
  return result.rows[0];
}

if (process.env.OPERATOR_FENCE_CRASH_PAGE) {
  const key = Buffer.from(process.env.OPERATOR_FENCE_CRASH_PAGE, 'base64url');
  const step = createOperatorFenceStep(
    { pool: kernel, clock: () => new Date() },
    { current: 1, keys: new Map([[1, key]]) },
  );
  try {
    await step();
  } catch (error) {
    if (error instanceof Error && error.message.includes('fence checkpoint lost')) process.exit(71);
    throw error;
  }
  throw new Error('Expected a crash after the first native page');
} else if (process.env.OPERATOR_FENCE_WORKER) {
  await startWorker({ databaseUrl: kernelUrl, executorId: `fencing-${randomUUID()}`, poolSize: 10 }, [
    accountsWorkModule,
  ]);
  console.log('Worker ready');
} else {
  beforeAll(async () => {
    await suite.start();
    governor = await person();
    await bootstrapGovernance(kernel, governor.accountId);
  });
  afterAll(() => closeDatabaseResources(stopKernelWorker, suite.close));
  test('platform staff suspend an operator through its approval and the worker fences 205 subjects with independent credentials', async () => {
    const f = await fixture();
    const operation = { kind: 'fence-operator' as const, accountId: f.operator.accountId, authorization: 'input' };
    // A manager's rights on the operator never authorize Global Context governance.
    for (const action of ['account:manage', 'account:suspend'])
      await facts.query(
        `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
        VALUES ($1,$2,$3,$4,'(,)',$3)`,
        [routeOf(f.operator.accountId), f.operator.accountId, f.credentials[0]!.accountId, action],
      );
    for (const caller of [f.operator.caller, ...f.credentials.map((value) => value.caller)]) {
      await expect(
        readyApprovals().approve(
          await bearer(caller),
          { operationKey: randomUUID(), operation },
          { pool: kernel, deadline: Date.now() + 10_000 },
        ),
      ).rejects.toThrow();
      expect((await suspensionRoute(f.operator.accountId, caller)).status).toBe(403);
    }
    const key = randomUUID();
    const approval = await readyApprovals().approve(
      await bearer(governor.caller),
      { operationKey: key, operation },
      { pool: kernel, deadline: Date.now() + 10_000 },
    );
    const result = await workflows().fenceOperator({
      key,
      accountId: f.operator.accountId,
      authorization: approval.reference,
    });
    expect(result).toMatchObject({ accountId: f.operator.accountId, state: 'suspended' });
    expect(result).toHaveProperty('receiptId');
    expect(
      await workflows().fenceOperator({ key, accountId: f.operator.accountId, authorization: approval.reference }),
    ).toEqual(result);
    expect((await suspended(f.operator.accountId)).state).toBe('suspended');
    expect(
      (await suite.authPool.query('SELECT id FROM session WHERE "userId"=$1', [f.operator.accountId])).rowCount,
    ).toBe(0);
    const root = await rootFor(f.operator.accountId);
    expect(root.barrierReceiptId).toBe(result.receiptId);
    expect(root.allowlist.map((value) => value.step)).toEqual(['revoke-auth-sessions', 'operator-responsibility-page']);
    expect(await jobFor(f.operator.accountId)).toMatchObject({ previous: null, leased: false });
    await startKernelWorker();
    try {
      await waitFor(
        async () =>
          (
            await facts.query(
              'SELECT count(*)::integer AS n FROM access.account WHERE account_id=ANY($1::uuid[]) AND authn_fenced',
              [f.subjects],
            )
          ).rows[0].n === 205,
      );
    } catch (error) {
      const diagnostic = await facts.query(
        `SELECT count(*)::integer AS total,
          count(*) FILTER (WHERE a.authn_fenced)::integer AS fenced,
          count(*) FILTER (WHERE a.operator_account_id=$2)::integer AS operated,
          count(*) FILTER (WHERE a.operator_relation_version=1)::integer AS versioned,
          (SELECT count(*)::integer FROM access.operator_relation_slot s WHERE s.subject_account_id=ANY($1::uuid[])) AS slots,
          (SELECT count(*)::integer FROM access.lifecycle_coordination c WHERE c.related_account_id=ANY($1::uuid[]) AND c.account_id=$2 AND c.purpose='operator') AS holds
        FROM access.account a WHERE a.account_id=ANY($1::uuid[])`,
        [f.subjects, f.operator.accountId],
      );
      await Bun.sleep(50);
      throw new Error(
        `${error instanceof Error ? error.message : String(error)}\n${JSON.stringify(diagnostic.rows[0])}\n${workerLog}`,
      );
    }
    expect(
      (
        await facts.query(
          'SELECT count(*)::integer AS n FROM access.operator_fence_page WHERE continuation_id=(SELECT continuation_id FROM access.committed_continuation WHERE route=$1 AND account_id=$2)',
          [routeOf(f.operator.accountId), f.operator.accountId],
        )
      ).rows[0].n,
    ).toBe(4);
    for (const token of f.credentialTokens) {
      const refused = await kernelHttp.fetch(
        new Request(`${audience}/v1/accounts?ids=${f.operator.accountId}`, {
          headers: { authorization: `Bearer ${token}` },
        }),
      );
      expect(refused.status).toBe(401);
    }
    for (const credential of f.credentials) {
      const response = await suite.post('/token', {}, credential.caller);
      expect(response.status).not.toBe(200);
      expect(
        (await suite.authPool.query('SELECT id FROM session WHERE "userId"=$1', [credential.accountId])).rowCount,
      ).toBeGreaterThan(0);
    }
    expect(
      (
        await facts.query(
          'SELECT reservation_id FROM access.lifecycle_coordination WHERE route=$1 AND account_id=$2 AND reservation_id=$3',
          [routeOf(f.operator.accountId), f.operator.accountId, f.pending.reservationId],
        )
      ).rowCount,
    ).toBe(1);
    await waitFor(async () => !(await jobFor(f.operator.accountId)));
    await stopKernelWorker();
    expect(
      (await facts.query("SELECT 1 FROM dbos.workflow_status WHERE name='accounts.operator-fence-page' LIMIT 1"))
        .rowCount,
    ).toBe(0);
    // Trusted recovery is idempotent with completed worker pages.
    await readyBindings().continuations.continueCommitted(root.reference);
    expect((await suspended(f.subjects[0]!)).epoch).toBe('2');
  }, 60_000);

  test('the suspension route commits recovery before dispatch, skips a transferred subject, and resumes after a crash between pages', async () => {
    const f = await fixture();
    const response = await suspensionRoute(f.operator.accountId);
    expect(response.status).toBe(200);
    const result = (await response.json()).suspension;
    const root = await rootFor(f.operator.accountId);
    expect(root.barrierReceiptId).toBe(result.receiptId);
    const queued = required(await jobFor(f.operator.accountId), 'Missing native fence job');
    const route = routeOf(f.operator.accountId);
    const terminal = async () =>
      (
        await facts.query(
          `SELECT g.consumed FROM access.governance_delivery g JOIN access.committed_continuation c
           ON c.route=g.route AND c.barrier_transaction_id=g.transaction_id AND c.continuation_id=g.continuation_id
           WHERE g.route=$1 AND c.barrier_receipt_id=$2 AND g.continuation_id=$3`,
          [route, root.barrierReceiptId, queued.continuationId],
        )
      ).rows;
    // Commit every subject receipt, then lose the whole worker before an
    // acknowledgement can move its cursor past the first page.
    await facts.query(`CREATE FUNCTION access.reject_fence_checkpoint() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.continuation_id::text = TG_ARGV[0] THEN RAISE EXCEPTION 'fence checkpoint lost'; END IF; RETURN NEW; END $$`);
    await facts.query(`CREATE TRIGGER reject_fence_checkpoint BEFORE UPDATE OF previous_page_key ON access.operator_fence_job
      FOR EACH ROW EXECUTE FUNCTION access.reject_fence_checkpoint('${queued.continuationId}')`);
    try {
      const crashed = Bun.spawn(['bun', fileURLToPath(import.meta.url)], {
        env: {
          ...process.env,
          OPERATOR_FENCE_CRASH_PAGE: Buffer.from(referenceKeys.keys.get(1)!).toString('base64url'),
        },
        stdout: 'ignore',
        stderr: 'pipe',
      });
      const errors = await new Response(crashed.stderr).text();
      expect(errors).toBe('');
      expect(await crashed.exited).toBe(71);
    } finally {
      await facts.query('DROP TRIGGER reject_fence_checkpoint ON access.operator_fence_job');
      await facts.query('DROP FUNCTION access.reject_fence_checkpoint()');
    }
    expect(await jobFor(f.operator.accountId)).toMatchObject({ previous: null, leased: true });
    expect(await terminal()).toEqual([]);
    const first = (
      await facts.query<{ next: string }>(
        `SELECT next_cursor AS next FROM access.operator_fence_page
        WHERE route=$1 AND continuation_id=$2 AND cursor IS NULL`,
        [route, queued.continuationId],
      )
    ).rows[0]!;
    expect(first.next).toBeString();
    const late = await readyBindings().operators.responsibilityWorkPage({
      operatorAccountId: f.operator.accountId,
      limit: 63,
      cursor: first.next,
    });
    const transferred = late.operators.find((item) => f.subjects.includes(item.subjectAccountId))!;
    const nextOperator = await person();
    const held = (
      await readyBindings().operators.reserveResponsibility({
        operatorAccountId: nextOperator.accountId,
        subjectAccountId: transferred.subjectAccountId,
        key: randomUUID(),
      })
    ).value;
    await readyBindings().operators.recordOperatorRelation({
      ...held,
      expectedOperatorAccountId: f.operator.accountId,
      expectedVersion: '1',
      key: randomUUID(),
    });
    await facts.query(
      "UPDATE access.operator_fence_job SET next_attempt='-infinity' WHERE route=$1 AND continuation_id=$2",
      [route, queued.continuationId],
    );
    await startKernelWorker();
    await waitFor(async () => !(await jobFor(f.operator.accountId)));
    await stopKernelWorker();
    expect(await terminal()).toEqual([{ consumed: false }]);
    expect((await suspended(transferred.subjectAccountId)).fenced).toBe(false);
    for (const subject of f.subjects.filter((id) => id !== transferred.subjectAccountId)) {
      expect((await suspended(subject)).epoch).toBe('2');
    }
    await readyBindings().continuations.continueCommitted(root.reference);
    expect((await suspended(transferred.subjectAccountId)).epoch).toBe('1');
    expect((await suspended(f.subjects[0]!)).epoch).toBe('2');
  }, 60_000);

  test('an expired continuation parks until governance renews the same root', async () => {
    const operator = await person();
    const subject = await person();
    await link(operator.accountId, subject.accountId);
    expect((await suspensionRoute(operator.accountId)).status).toBe(200);
    const root = await rootFor(operator.accountId);
    const step = createOperatorFenceStep({ pool: kernel, clock: () => new Date(root.expiresAt) }, referenceKeys);
    expect(await step()).toBe(true);
    const job = required(await jobFor(operator.accountId), 'Missing parked job');
    expect(job).toMatchObject({ parked: true, leased: false, previous: null });
    expect(await step()).toBe(false);
    expect((await suspended(subject.accountId)).fenced).toBe(false);
    await expect(
      readyBindings().continuations.renew(await bearer(subject.caller), job.continuationId),
    ).rejects.toThrow();
    expect(await jobFor(operator.accountId)).toEqual(job);
    await readyBindings().continuations.renew(await bearer(governor.caller), job.continuationId);
    expect(await jobFor(operator.accountId)).toMatchObject({ parked: false, continuationId: job.continuationId });
    const resumed = createOperatorFenceStep({ pool: kernel, clock: () => new Date() }, referenceKeys);
    expect(await resumed()).toBe(true);
    expect((await suspended(subject.accountId)).fenced).toBe(true);
    expect(await jobFor(operator.accountId)).toBeUndefined();
    await readyBindings().continuations.renew(await bearer(governor.caller), job.continuationId);
    expect(await resumed()).toBe(false);
    expect((await suspended(subject.accountId)).epoch).toBe('2');
  }, 60_000);

  test('opaque responsibility pages refuse altered, foreign, stale and invalid-limit cursors before scanning', async () => {
    const operator = await person();
    const operatorId = operator.accountId;
    for (let i = 0; i < 3; i++)
      await readyBindings().operators.reserveResponsibility({
        operatorAccountId: operatorId,
        subjectAccountId: newId(0x7432),
        key: randomUUID(),
      });
    const f = { operator };
    const page = await readyBindings().operators.responsibilityPage({
      operatorAccountId: f.operator.accountId,
      limit: 1,
    });
    for (const limit of [0, 101, 1.5])
      await expect(
        readyBindings().operators.responsibilityPage({ operatorAccountId: f.operator.accountId, limit }),
      ).rejects.toThrow();
    const cursor = page.next!;
    const changed = `${cursor.slice(0, 12)}${cursor[12] === 'A' ? 'B' : 'A'}${cursor.slice(13)}`;
    for (const bad of [
      changed,
      await encodeListCursor(
        referenceKeys,
        { route: 'wrong-purpose', viewer: null, query: {} },
        { epoch: 1, after: [newId(1)] },
        new Date(),
      ),
    ]) {
      await expect(
        readyBindings().operators.responsibilityPage({
          operatorAccountId: f.operator.accountId,
          limit: 1,
          cursor: bad,
        }),
      ).rejects.toThrow();
    }
    await expect(
      readyBindings().operators.responsibilityPage({ operatorAccountId: governor.accountId, limit: 1, cursor }),
    ).rejects.toThrow();
    const partition = partitionOf(routeOf(f.operator.accountId)!);
    await facts.query('UPDATE core.partition SET epoch=epoch+1 WHERE partition_no=$1', [partition]);
    try {
      await expect(
        readyBindings().operators.responsibilityPage({ operatorAccountId: f.operator.accountId, limit: 1, cursor }),
      ).rejects.toThrow();
    } finally {
      await facts.query('UPDATE core.partition SET epoch=epoch-1 WHERE partition_no=$1', [partition]);
    }
  }, 60_000);
}
