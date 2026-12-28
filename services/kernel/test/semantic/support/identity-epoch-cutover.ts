import { expect, spyOn } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { noEffect, runCommand } from '../../../src/command/command.ts';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../../src/access/bootstrap-governance.ts';
import {
  createAgentVerificationCommands,
  readAgentVerificationWorkflowRequest,
  recordPendingAgentVerification,
} from '../../../src/access/agent-verification.ts';
import { registerAgentVerificationWork } from '../../../src/access/agent-verification-work.ts';
import { IdentityEpochStoreError } from '../../../src/semantic/contract/index.ts';
import type { WorkClient } from '../../../src/work/client.ts';
import { WORK_QUEUES } from '../../../src/work/queues.ts';
import { createIdentityRegistrar } from '../../support/identity-registration.ts';
import { configureTestReceiptKeys } from '../../support/receipt-keys.ts';
import { workerTestEnv } from '../../support/worker-env.ts';
import { createRealAccess } from '../real-access.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { createSubject } from '../../../src/semantic/subject.ts';
import type {
  IdentityEpochStore,
  IdentityIntent,
  IdentityJobRef,
  IdentityReceipt,
} from '../../../src/semantic/identity-adapters/identity-epoch-contract.ts';
import { composeLibraryDomain, peekLibraryDomain } from '../../../src/composition/library.ts';
import { stepIdentityEpochAdmission } from '../../../src/semantic/identity-epoch-admission.ts';
import { identityJobPartition } from '../../../src/semantic/identity-adapters/index.ts';
import { digest, epochFixture, home, identityEpochDatabase, release, type EpochFixture } from './identity-epoch.ts';

/** Own the database we perturb. Never fence, drop or stop a neighbour's resource. */
export async function cutoverFixture() {
  const deployment = await identityEpochDatabase();
  try {
    const fixture = await epochFixture(deployment.url, { pool: deployment.pool });
    configureTestReceiptKeys(fixture.pool);
    return {
      ...fixture,
      deployment,
      async close() {
        try {
          await fixture.close();
        } finally {
          await deployment.close();
        }
      },
    };
  } catch (error) {
    await deployment.close();
    throw error;
  }
}

export async function birthAt(f: EpochFixture, id: string) {
  const key = randomUUID();
  return createSubject(f.pool, {
    actor: await f.actor(),
    target: { route: routeOf(id)!, id },
    item: { type: 'schema:Person', labels: { en: 'Native cutover original' } },
    idempotencyKey: key,
    digest: digest(key),
    release,
    authorization: await f.authorization('subject:create'),
  });
}

export async function ordinaryAdmission(f: EpochFixture, store: IdentityEpochStore, intent: IdentityIntent) {
  const actor = await f.actor();
  const key = randomUUID();
  const receipt: IdentityReceipt = {
    kind: 'subject.merge',
    command: { actorAccountId: actor.accountId, kind: 'subject.merge', key, digest: digest(key) },
  };
  async function authority() {
    const current = await f.actor();
    return {
      principal: { kind: 'account' as const, id: current.accountId },
      basis: { clientId: current.clientId, requestedBy: current.requestedBy },
      authorization: await f.authorization('subject:merge'),
    };
  }
  return {
    receipt,
    async execute(next = intent) {
      // The actor receipt and the first ordered group claim can have different homes.
      // prepareAdmission commits their binding before returning the native job locator.
      const job = await store.prepareAdmission(f.pool, await authority(), { intent: next, receipt });
      const saved = await store.readJob(f.pool, job);
      if (saved?.state === 'published' || saved?.state === 'pending') return { value: job };
      expect(saved?.state).toBe('preparing');
      for (let page = 0; page < 100; page++) {
        const progress = await stepIdentityEpochAdmission(f.pool, job);
        expect(progress.job).toEqual(job);
        if (progress.state === 'pending') return { value: job };
        expect(progress.state).toBe('preparing');
      }
      throw new Error('Native cutover preparation failed to acquire every ordered home');
    },
    async find(job: IdentityJobRef) {
      const auth = await authority();
      const binding = await store.bindReceipt(f.pool, auth, { intent, receipt });
      expect(binding.partition).toBe(home(actor.accountId));
      expect(binding.job).toEqual(job);
      expect(binding.jobHome).toBe(identityJobPartition(job));
      const found = await runCommand(f.pool, { ...auth, partition: binding.jobHome }, async (tx) =>
        noEffect(await store.findJob(tx, receipt, binding)),
      );
      expect(found.value?.ref).toEqual(job);
      return found.value;
    },
  };
}

/** Fixture population ONLY: a legacy original in a home not selected by the requested endpoints. */
export async function crossHomeLegacy(f: EpochFixture, terminal: string, route: number) {
  const original = newId(route);
  const tx = await f.admin.connect();
  try {
    await tx.query('BEGIN');
    const native = randomUUID();
    await tx.query(
      `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,current_facts,current_release)
       VALUES ($1,$2,'schema:Person',$3,0,$4)`,
      [route, original, native, release.digest],
    );
    await tx.query(
      `INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
       VALUES ($1,$2,1,'create',$3,$4),($1,$2,2,'merge',$3,$4)`,
      [route, original, release.digest, native],
    );
    await tx.query(
      'INSERT INTO semantic.redirect(route,subject_id,sequence,target,recorded_transaction_id) VALUES ($1,$2,1,$3,$4)',
      [route, original, terminal, native],
    );
    await tx.query(
      `INSERT INTO semantic.merge_member(route,subject_id,member_id,phase,cursor)
       VALUES ($1,$2,$3,'links','[]'::jsonb)`,
      [routeOf(terminal), terminal, original],
    );
    await tx.query('COMMIT');
  } catch (error) {
    await tx.query('ROLLBACK');
    throw error;
  } finally {
    tx.release();
  }
  return original;
}

export async function allChanges(f: EpochFixture, store: IdentityEpochStore, job: IdentityJobRef) {
  const changes = [];
  let after: string | null = null;
  for (let page = 0; page < 100; page++) {
    const value = await store.pageChanges(f.pool, job, after);
    expect(value.changes.length).toBeLessThanOrEqual(100);
    expect(value.changes.every((change) => after === null || change.original > after)).toBe(true);
    expect(await store.pageChanges(f.pool, job, after), 'immutable page replay').toEqual(value);
    changes.push(...value.changes);
    if (value.next === null) return changes;
    expect(value.next > (after ?? '')).toBe(true);
    after = value.next;
  }
  throw new Error('Finite capped affected input failed to exhaust in 100 bounded pages');
}

/** Live-copy lineage forbids deleting a registered owner. Exercise its real non-serving state instead. */
export async function withoutOwner<T>(f: EpochFixture, partition: number, work: () => Promise<T>) {
  const moved = await f.admin.query(
    "UPDATE core.partition SET write_state='moved',moved_to='cutover-test-node' WHERE partition_no=$1 AND write_state='active' AND moved_to IS NULL",
    [partition],
  );
  expect(moved.rowCount).toBe(1);
  try {
    return await work();
  } finally {
    const restored = await f.admin.query(
      "UPDATE core.partition SET write_state='active',moved_to=NULL WHERE partition_no=$1 AND write_state='moved' AND moved_to='cutover-test-node'",
      [partition],
    );
    expect(restored.rowCount).toBe(1);
  }
}

/** Observe and schedule real pg statements without replacing data, receipts or owner answers.
 * The pause is at a connection release, before the same lookup's next checkout. Admission uses
 * a separate async context and is never intercepted. Existing pool nested-checkout checks still run.
 */
export async function afterSourceRelease<T>(
  f: EpochFixture,
  lookup: () => Promise<T>,
  between: () => Promise<void>,
): Promise<T> {
  const { AsyncLocalStorage } = await import('node:async_hooks');
  const context = new AsyncLocalStorage<boolean>();
  let released = false;
  let sourceObserved = false;
  let held = 0;
  const reached = Promise.withResolvers<void>();
  const proceed = Promise.withResolvers<void>();
  const wrapped = new Map<pg.PoolClient, pg.PoolClient['query']>();
  const acquire = (client: pg.PoolClient) => {
    if (!context.getStore()) return;
    held++;
    if (wrapped.has(client)) return;
    const query = client.query;
    wrapped.set(client, query);
    client.query = new Proxy(query, {
      apply(target, self, args: unknown[]) {
        if (context.getStore()) {
          const input = args[0];
          const sql = typeof input === 'string' ? input : ((input as { text?: string })?.text ?? '');
          if (/identity_epoch_mapping/i.test(sql)) sourceObserved = true;
        }
        return Reflect.apply(target, self, args);
      },
    });
  };
  const release = () => {
    if (!context.getStore()) return;
    held--;
    if (sourceObserved && !released) {
      released = true;
      reached.resolve();
    }
  };
  // connect is the actual existing pool function, including its nested checkout guard.
  const connect = f.pool.connect;
  f.pool.connect = new Proxy(connect, {
    apply(target, self, args: unknown[]) {
      if (context.getStore() && released) {
        return proceed.promise.then(() => Reflect.apply(target, self, args));
      }
      return Reflect.apply(target, self, args);
    },
  });
  f.pool.on('acquire', acquire);
  f.pool.on('release', release);
  const result = context.run(true, lookup);
  // Surface early lookup failure instead of hanging a schedule on an unimplemented query path.
  const ended = result.then(
    () => 'ended' as const,
    () => 'ended' as const,
  );
  try {
    expect(
      await Promise.race([reached.promise.then(() => 'released' as const), ended]),
      'lookup must reach actual source mapping read and release',
    ).toBe('released');
    expect(held, 'source connection must be released before control checkout').toBe(0);
    await between();
    proceed.resolve();
    const value = await result;
    return value;
  } finally {
    proceed.resolve();
    await result.catch(() => {});
    f.pool.connect = connect;
    f.pool.off('acquire', acquire);
    f.pool.off('release', release);
    for (const [client, query] of wrapped) client.query = query;
  }
}

/** Stop after the real decision so a live worker can associate its own pending command. */
export async function decidedVerification(
  f: EpochFixture,
  catalogue: string,
  options?: { registerActors: boolean; ownBook?: boolean },
) {
  const accounts = { person: newId(0x9c10), staff: newId(0x9c20) };
  const actions = ['account:update', 'account:verify_agent'];
  if (options?.ownBook) actions.push('subject:create');
  if (options?.registerActors) {
    const registrar = createIdentityRegistrar(f.pool, Buffer.from(workerTestEnv().KERNEL_ROUTE_KEY!, 'base64url'));
    await registrar.registerActor('reviewedperson', accounts.person);
    await registrar.registerActor('reviewstaff', accounts.staff);
  }
  const real = await createRealAccess(f.admin, accounts, actions, {
    registered: options?.registerActors ? ['person', 'staff'] : [],
  });
  const access = real.access({ actions: new Map(actions.map((action) => [action, { anonymous: false }])) });
  await bootstrapGovernance(f.pool, accounts.staff);
  if (!options?.registerActors)
    await real.grant({ route: routeOf(accounts.person)!, id: accounts.person }, 'person', 'account:update');
  await real.grant(PLATFORM_RESOURCE, 'staff', 'account:verify_agent');
  const clock = () => new Date();
  const commands = createAgentVerificationCommands({ pool: f.pool, access, clock });
  const context = async (persona: 'person' | 'staff') => ({
    pool: f.pool,
    deadline: Date.now() + 5000,
    actor: await access.authenticate(real.bearer(persona), { pool: f.pool, deadline: Date.now() + 5000 }),
  });
  const requested = await commands.request(await context('person'), {
    accountId: accounts.person,
    subject: catalogue,
    statement: 'This is my catalogue identity',
    links: [],
    key: randomUUID(),
  });
  const decided = await commands.approve(await context('staff'), { requestId: requested.value.id, key: randomUUID() });
  expect(decided.value.state).toBe('approving');
  const saved = await readAgentVerificationWorkflowRequest(f.pool, requested.value.id);
  expect(saved?.decisionReceiptId).toBe(decided.value.decisionReceiptId);
  if (!saved?.decisionReceiptId) throw new Error('Actual Access decision did not retain its native receipt');
  const workflow = { ...saved, receiptId: saved.decisionReceiptId };
  return { account: accounts.person, workflow, commands, context, clock, access, real };
}

/** Cutover cases stop at the actual pending write before running the next phase. */
export async function approvedVerification(...args: Parameters<typeof decidedVerification>) {
  const approval = await decidedVerification(...args);
  await recordPendingAgentVerification(args[0].pool, approval.workflow, approval.clock);
  return approval;
}

/** Move the persisted control owner halfway through the receipt read, before either direction can publish. */
export async function expectAgentIdentityHandoffPending<Args extends unknown[]>(
  f: EpochFixture,
  client: WorkClient,
  controlledSubject: string,
  workflowStep: 'accounts.agent-verification.merge' | 'accounts.agent-verification-reversal.unmerge',
  operation: (...args: Args) => Promise<void>,
  ...args: Args
) {
  const owner = await f.admin.query<{ control_partition: number }>(
    'SELECT control_partition FROM semantic.identity_epoch_mapping WHERE route=$1 AND original=$2',
    [routeOf(controlledSubject), controlledSubject],
  );
  if (owner.rows.length !== 1) throw new Error('Missing native control owner for account-agent handoff');
  const partition = owner.rows[0]!.control_partition;

  // Capture the registered Access step body. The executor below runs the real workflows for publication.
  let attempt: ((...args: Args) => Promise<unknown>) | undefined;
  const step = spyOn(DBOS, 'registerStep').mockImplementation(((
    body: (...args: Args) => Promise<unknown>,
    options?: { name?: string },
  ) => {
    if (options?.name === workflowStep) attempt = body;
    return body;
  }) as typeof DBOS.registerStep);
  const workflow = spyOn(DBOS, 'registerWorkflow').mockImplementation(((body: unknown) => body) as never);
  try {
    registerAgentVerificationWork({
      pool: f.pool,
      client,
      queues: WORK_QUEUES,
      env: workerTestEnv(),
      clock: () => new Date(),
      addEffects() {},
      addService() {
        throw new Error('Unexpected service registration');
      },
      getAuthorization() {
        throw new Error('Unexpected worker authorization');
      },
    });
  } finally {
    workflow.mockRestore();
    step.mockRestore();
  }
  if (!attempt) throw new Error(`Access did not register ${workflowStep}`);

  let moved = false;
  try {
    const error = await duringNativeSQL(
      f,
      /FROM access\.agent_identity_intent i\b/i,
      () =>
        operation(...args).then(
          () => undefined,
          (error: unknown) => error,
        ),
      async () => {
        const changed = await f.admin.query(
          `UPDATE core.partition SET write_state='moved',moved_to='cutover-test-node'
           WHERE partition_no=$1 AND write_state='active' AND moved_to IS NULL`,
          [partition],
        );
        moved = changed.rowCount === 1;
        expect(moved, 'the native control owner moved while the receipt read was in flight').toBe(true);
      },
    );
    if (error === undefined) throw new Error('Account identity callback succeeded while its control owner was moved');
    const ownerFailure = {
      class: error instanceof Error ? error.constructor.name : typeof error,
      code: typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined,
      detail: (error instanceof Error ? error.message : String(error)).slice(0, 512),
    };
    console.info('Native account identity handoff', JSON.stringify({ workflowStep, partition, ...ownerFailure }));
    expect(error).toBeInstanceOf(IdentityEpochStoreError);
    expect(ownerFailure.code).toBe('identity_epoch_unavailable');
    expect(ownerFailure.detail).not.toBe('');
    expect(await attempt(...args)).toEqual({
      ok: false,
      pending: true,
      problem: { type: ownerFailure.code, detail: ownerFailure.detail },
    });
  } finally {
    if (moved) {
      await f.admin.query(
        "UPDATE core.partition SET write_state='active',moved_to=NULL WHERE partition_no=$1 AND moved_to='cutover-test-node'",
        [partition],
      );
    }
  }
}

/** Real Library source commands. No canonical rows, directory readiness or ACKs are fixture-written. */
export async function libraryCutoverInput(f: EpochFixture, originals: readonly string[]) {
  if (!peekLibraryDomain()) composeLibraryDomain();
  const { createCollectionCommands } = await import('../../../src/library/collections.ts');
  const { createFollowCommands } = await import('../../../src/library/follows.ts');
  const { linkProjection } = await import('../../../src/semantic/links.ts');
  const { partitionOf } = await import('../../../src/route/route.ts');
  const accounts = { owner: newId(0xac10) };
  const actions = [
    'collection:create',
    'collection:read',
    'collection:update',
    'collection:delete',
    'subject:read',
    'follow:create',
    'follow:delete',
  ];
  const real = await createRealAccess(f.admin, accounts, actions);
  const access = real.access({
    actions: new Map(
      actions.map((action) => [
        action,
        {
          anonymous: action === 'subject:read',
          ...(action.startsWith('collection:') ? { 'x-resource-types': ['library.collection'] } : {}),
          ...(action === 'follow:create' || action === 'follow:delete' ? { authority: 'own-account' as const } : {}),
        },
      ]),
    ),
  });
  const actor = () => access.authenticate(real.bearer('owner'), { pool: f.pool, deadline: Date.now() + 5000 });
  configureTestReceiptKeys(f.pool);
  const commands = createCollectionCommands({ pool: f.pool, access });
  const follows = createFollowCommands({ pool: f.pool, access });
  const collection = (
    await commands.createCollection(
      await actor(),
      { title: 'Identity directory source', visibility: 'private' },
      randomUUID(),
    )
  ).value;
  const members = [];
  for (const original of originals) {
    const projection = linkProjection(f.pool);
    for (;;) {
      const progress = await projection.run(partitionOf(routeOf(original)!));
      expect(progress.status).toBe('read');
      if (progress.status !== 'read') throw new Error('Native Library source link projection unavailable');
      if (progress.envelopes === 0) break;
    }
    members.push(
      (
        await commands.addMember(
          await actor(),
          collection.id,
          { target: { family: 'subject', id: original }, note: 'Preserved original occurrence' },
          randomUUID(),
        )
      ).value,
    );
    await follows.follow(await actor(), { targetType: 'subject', targetId: original }, randomUUID());
  }
  return { collection, members, account: accounts.owner };
}

/** Pause the actual owner's SQL before dispatch. Only scheduling changes: no rows/receipts/results replaced.
 * If work ends before the requested native statement, fail at that actual boundary and never await a fake gate.
 */
export async function duringNativeSQL<T>(
  f: Pick<EpochFixture, 'pool'>,
  pattern: RegExp,
  operation: () => Promise<T>,
  between: () => Promise<void>,
  scope?: { worker?: boolean; values?: (values: unknown[]) => boolean },
): Promise<T> {
  const { AsyncLocalStorage } = await import('node:async_hooks');
  const context = new AsyncLocalStorage<boolean>();
  // DBOS executes registered steps in its own async context on the dedicated worker pool.
  const matches = () => scope?.worker || context.getStore();
  const reached = Promise.withResolvers<void>();
  const proceed = Promise.withResolvers<void>();
  const wrapped = new Map<pg.PoolClient, pg.PoolClient['query']>();
  let paused = false;
  const acquire = (client: pg.PoolClient) => {
    if (!matches() || wrapped.has(client)) return;
    const query = client.query;
    wrapped.set(client, query);
    client.query = new Proxy(query, {
      apply(target, self, args: unknown[]) {
        const input = args[0];
        const sql = typeof input === 'string' ? input : ((input as { text?: string })?.text ?? '');
        const values = args[1] ?? (input as { values?: unknown[] })?.values;
        if (
          matches() &&
          !paused &&
          pattern.test(sql) &&
          (!scope?.values || scope.values(Array.isArray(values) ? values : []))
        ) {
          paused = true;
          reached.resolve();
          return proceed.promise.then(() => Reflect.apply(target, self, args));
        }
        return Reflect.apply(target, self, args);
      },
    });
  };
  f.pool.on('acquire', acquire);
  const result = context.run(true, operation);
  const ended = result.then(
    () => 'ended' as const,
    () => 'ended' as const,
  );
  try {
    const boundary = await Promise.race([reached.promise.then(() => 'native-sql' as const), ended]);
    if (boundary === 'ended') await result; // Preserve the actual native failure in the raw output.
    expect(boundary, `native operation must reach ${pattern}`).toBe('native-sql');
    await between();
    proceed.resolve();
    return await result;
  } finally {
    proceed.resolve();
    await result.catch(() => {});
    f.pool.off('acquire', acquire);
    for (const [client, query] of wrapped) client.query = query;
  }
}

/** Native statement/returned-or-affected row observations, not a physical EXPLAIN budget certificate. */
export async function observeCutoverSQL<T>(f: EpochFixture, operation: () => Promise<T>) {
  const { AsyncLocalStorage } = await import('node:async_hooks');
  const context = new AsyncLocalStorage<boolean>();
  const queries: { sql: string; rows: number }[] = [];
  const wrapped = new Map<pg.PoolClient, pg.PoolClient['query']>();
  const acquire = (client: pg.PoolClient) => {
    if (!context.getStore() || wrapped.has(client)) return;
    const query = client.query;
    wrapped.set(client, query);
    client.query = new Proxy(query, {
      apply(target, self, args: unknown[]) {
        const measured = context.getStore();
        const input = args[0];
        const sql = typeof input === 'string' ? input : ((input as { text?: string })?.text ?? '');
        const result = Reflect.apply(target, self, args);
        if (!measured) return result;
        return Promise.resolve(result).then((value: pg.QueryResult) => {
          queries.push({ sql, rows: Math.max(value.rows?.length ?? 0, value.rowCount ?? 0) });
          return value;
        });
      },
    });
  };
  f.pool.on('acquire', acquire);
  try {
    return { value: await context.run(true, operation), queries };
  } finally {
    f.pool.off('acquire', acquire);
    for (const [client, query] of wrapped) client.query = query;
  }
}

/** One injected transport failure before a real native statement. Source commits already made by
 * the operation survive; the executor must roll back the failing transaction. No result is supplied.
 */
export async function interruptNativeStatement<T>(f: EpochFixture, pattern: RegExp, operation: () => Promise<T>) {
  const { AsyncLocalStorage } = await import('node:async_hooks');
  const context = new AsyncLocalStorage<boolean>();
  const fault = new Error('cutover test: native delivery interrupted before statement dispatch');
  const wrapped = new Map<pg.PoolClient, pg.PoolClient['query']>();
  let reached = false;
  const acquire = (client: pg.PoolClient) => {
    if (!context.getStore() || wrapped.has(client)) return;
    const query = client.query;
    wrapped.set(client, query);
    client.query = new Proxy(query, {
      apply(target, self, args: unknown[]) {
        const input = args[0];
        const sql = typeof input === 'string' ? input : ((input as { text?: string })?.text ?? '');
        if (context.getStore() && !reached && pattern.test(sql)) {
          reached = true;
          return Promise.reject(fault);
        }
        return Reflect.apply(target, self, args);
      },
    });
  };
  f.pool.on('acquire', acquire);
  try {
    await expect(context.run(true, operation)).rejects.toBe(fault);
    expect(reached, `actual native operation must reach ${pattern}`).toBe(true);
  } finally {
    f.pool.off('acquire', acquire);
    for (const [client, query] of wrapped) client.query = query;
  }
}

/** Install Search and Library participants on this fixture pool, then launch the coordinator. */
export async function installIdentityEpochPublication(f: Pick<EpochFixture, 'pool'>) {
  const { startWorker } = await import('../../../src/worker.ts');
  const { workerTestEnv } = await import('../../support/worker-env.ts');
  const { readSearchConfig } = await import('../../../src/search/config.ts');
  const { createOpenSearch } = await import('../../../src/search/opensearch.ts');
  const { createSubjectIndex } = await import('../../../src/search/indices.ts');
  const databaseUrl = f.pool.options.connectionString;
  if (!databaseUrl) throw new Error('Identity publication fixture requires the owned pool connection string');
  const env = workerTestEnv({
    ...process.env,
    DATABASE_URL: databaseUrl,
    KERNEL_SEARCH_PREFIX: `identity-${randomUUID().replaceAll('-', '')}`,
  });
  const config = readSearchConfig(env);
  if (!config) throw new Error('Actual default fixed Search participant needs OPENSEARCH_URL');
  await createSubjectIndex(createOpenSearch(config.url), config.prefix, 1);
  const pool = f.pool;
  // Commands, coordinator produce, SDK and relays share this owned pool. A second connection
  // lets discovery relays observe NativeCollectionWork checkouts and refuse publication SQL.
  pool.options.max = 1;
  pool.options.idleTimeoutMillis = 0;
  pool.options.connectionTimeoutMillis = 5_000;
  const end = pool.end.bind(pool);
  let closing: Promise<void> | undefined;
  pool.end = () => (closing ??= end());
  return startWorker(
    {
      databaseUrl,
      poolSize: 1,
      kernelPool() {
        return pool;
      },
    },
    undefined,
    env,
  );
}
