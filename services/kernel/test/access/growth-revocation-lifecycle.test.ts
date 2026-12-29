import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { createAuthService } from '@rezics/auth';
import { exportJWK, generateKeyPair } from 'jose';
import type { Pool } from 'pg';
import { migrate as migrateAuth } from '../../../auth/scripts/database.ts';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { handleRoute as hashRoute } from '../../src/access/handle-route.ts';
import { createLifecycleInternals, type HandleTransition, REGISTRATION_TTL_MS } from '../../src/access/lifecycle.ts';
import { createSessionRevocationCommands } from '../../src/access/session-revocation.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { trustedAccessPorts } from '../support/trusted-access.ts';
import { capture, checkGrowth, openGrowthDatabase, seed, settle, type GrowthDatabase } from '../support/growth.ts';
import { GrowthBoundError } from '../support/growth-bound.ts';
import { SEED_BATCH_ROW_LIMIT } from '../support/growth-seed-batches.ts';
import { derivedId, newId, partitionOf, routeOf } from '../../src/route/route.ts';

const SCALES = [4, 16, 64] as const;
const ROWS_PER_SCALE = 500;
const HOT_ACCOUNT_ROUTE = 0x31a0;
const OTHER_ACCOUNT_ROUTE = 0x68b0;
const HOT_HANDLE_ROUTE = 0x2345;
const OTHER_HANDLE_ROUTE = 0x6789;
const SERVICE_ID = '00000000-0000-8000-8000-000000000001';
const PLATFORM_GOVERNANCE_ROLE = 'platform.governance';
const AUTH_CLIENT = 'growth-revocation-client';
const GLOBAL_ID = PLATFORM_RESOURCE.id;
const GROWTH_ACCESS_ACTIONS = new Map([['account:suspend', { anonymous: false }]]);

let db: GrowthDatabase;

// Generate only the selected case's inputs, outside the measured operation.
function handlesForRoute(route: number, prefix: string) {
  let candidate = 0;
  return () => {
    const limit = candidate + 32 * 65_536;
    while (candidate < limit) {
      const handle = `${prefix}${(candidate++).toString(36)}`;
      if (hashRoute(handle) === route) return handle;
    }
    throw new Error(`Could not find another ${prefix} handle on route ${route}`);
  };
}

function partition(route: number): number {
  return partitionOf(route)!;
}

type AccountFixture = {
  readonly accountId: string;
  readonly state?: 'active' | 'pending' | 'deleted';
  readonly handle?: string | null;
  readonly registrationId?: string | null;
  readonly registrationExpiresAt?: string | null;
  readonly fenced?: boolean;
  readonly handleOperationId?: string | null;
};

async function insertAccounts(database: GrowthDatabase, rows: readonly AccountFixture[]): Promise<void> {
  if (rows.length === 0) return;
  const routes = rows.map(({ accountId }) => routeOf(accountId)!);
  const accountIds = rows.map(({ accountId }) => accountId);
  const states = rows.map(({ state }) => state ?? 'active');
  const handles = rows.map(({ handle }) => handle ?? '');
  const registrations = rows.map(({ registrationId }) => registrationId ?? '');
  const expirations = rows.map(({ registrationExpiresAt }) => registrationExpiresAt ?? '');
  const fences = rows.map(({ fenced }) => fenced ?? false);
  const operations = rows.map(({ handleOperationId }) => handleOperationId ?? '');
  await database.admin.query(
    `INSERT INTO access.account
       (route, account_id, kind, state, handle, registration_id, registration_expires_at,
        authn_fenced, handle_operation_id, transaction_id)
     SELECT route, account_id, 'actor', state, NULLIF(handle, ''), NULLIF(registration_id, '')::uuid,
            NULLIF(registration_expires_at, '')::timestamptz, authn_fenced,
            NULLIF(handle_operation_id, ''), account_id
     FROM unnest($1::integer[], $2::uuid[], $3::text[], $4::text[], $5::text[], $6::text[],
                 $7::boolean[], $8::text[])
       AS rows(route, account_id, state, handle, registration_id, registration_expires_at,
               authn_fenced, handle_operation_id)`,
    [routes, accountIds, states, handles, registrations, expirations, fences, operations],
  );
}

type ClaimFixture = {
  readonly handle: string;
  readonly accountId: string;
  readonly reservationId: string;
  readonly state: 'pending' | 'active' | 'reserved';
  readonly expiresAt?: string | null;
  readonly reservedUntil?: string | null;
  readonly holdOperationId?: string | null;
  readonly holdExpectedHandle?: string | null;
};

async function insertHandleClaims(database: GrowthDatabase, rows: readonly ClaimFixture[]): Promise<void> {
  if (rows.length === 0) return;
  const routes = rows.map(({ handle }) => hashRoute(handle));
  const handles = rows.map(({ handle }) => handle);
  const accountIds = rows.map(({ accountId }) => accountId);
  const states = rows.map(({ state }) => state);
  const expirations = rows.map(({ expiresAt }) => expiresAt ?? '');
  const reservations = rows.map(({ reservationId }) => reservationId);
  const reservedUntil = rows.map(({ reservedUntil: value }) => value ?? '');
  const operations = rows.map(({ holdOperationId }) => holdOperationId ?? '');
  const expected = rows.map(({ holdExpectedHandle }) => holdExpectedHandle ?? '');
  await database.admin.query(
    `INSERT INTO access.handle_claim
       (route, normalized_handle, account_id, state, expires_at, reserved_until, transaction_id,
        reservation_id, hold_operation_id, hold_expected_handle)
     SELECT route, handle, account_id, state, NULLIF(expires_at, '')::timestamptz,
            NULLIF(reserved_until, '')::timestamptz, account_id, reservation_id,
            NULLIF(hold_operation_id, ''), NULLIF(hold_expected_handle, '')
     FROM unnest($1::integer[], $2::text[], $3::uuid[], $4::text[], $5::text[], $6::uuid[],
                 $7::text[], $8::text[], $9::text[])
       AS rows(route, handle, account_id, state, expires_at, reservation_id, reserved_until,
               hold_operation_id, hold_expected_handle)`,
    [routes, handles, accountIds, states, expirations, reservations, reservedUntil, operations, expected],
  );
}

async function insertReceiptHistory(
  database: GrowthDatabase,
  rows: readonly {
    readonly route: number;
    readonly principalId: string;
    readonly kind: string;
    readonly key: string;
  }[],
): Promise<void> {
  if (rows.length === 0) return;
  const partitions = rows.map(({ route }) => partition(route));
  const principals = rows.map(({ principalId }) => principalId);
  const kinds = rows.map(({ kind }) => kind);
  const keys = rows.map(({ key }) => key);
  const transactions = rows.map(({ route }) => newId(route));
  await database.admin.query(
    `INSERT INTO core.receipt
       (partition_no, principal_kind, principal_id, command_kind, idempotency_key,
        request_digest, epoch, position, transaction_id, response)
     SELECT partition_no, 'account', principal_id, command_kind, idempotency_key,
            decode(repeat('00', 32), 'hex'), 1, 1, transaction_id, '{}'::jsonb
     FROM unnest($1::integer[], $2::uuid[], $3::text[], $4::text[], $5::uuid[])
       AS rows(partition_no, principal_id, command_kind, idempotency_key, transaction_id)`,
    [partitions, principals, kinds, keys, transactions],
  );
}

async function insertAuthUsers(authPool: Pool, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await authPool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified")
     SELECT id, '', NULL, false FROM unnest($1::text[]) AS rows(id)`,
    [ids],
  );
}

async function insertAuthSessions(
  authPool: Pool,
  rows: readonly { readonly ownerId: string; readonly sessionId: string; readonly token: string }[],
): Promise<void> {
  if (rows.length === 0) return;
  const inserted = await authPool.query(
    `INSERT INTO session
       (id, "expiresAt", token, "updatedAt", "userId", "clientId", "grantedScope",
        "authnEpoch", "authTime", "authMethods")
     SELECT id, statement_timestamp() + interval '1 year', token, statement_timestamp(), owner_id,
            $4, 'account:suspend', 1, 1, 'pwd'
     FROM unnest($1::text[], $2::text[], $3::text[]) AS rows(id, token, owner_id)`,
    [
      rows.map(({ sessionId }) => sessionId),
      rows.map(({ token }) => token),
      rows.map(({ ownerId }) => ownerId),
      AUTH_CLIENT,
    ],
  );
  expect(inserted.rowCount).toBe(rows.length);
}

function sessionRows(accountId: string, count: number, prefix: string) {
  return Array.from({ length: count }, (_, index) => ({
    ownerId: accountId,
    sessionId: `${prefix}-session-${index}`,
    token: `${prefix}-token-${index}`,
  }));
}

async function seedSessionHistory(
  database: GrowthDatabase,
  authPool: Pool,
  governorId: string,
  scale: number,
  previous: number,
): Promise<void> {
  const historyRows = ROWS_PER_SCALE * (scale - previous);
  const hotIds = Array.from({ length: Math.ceil(historyRows / 2) }, () => newId(HOT_ACCOUNT_ROUTE));
  const otherIds = Array.from({ length: Math.floor(historyRows / 2) }, () => newId(OTHER_ACCOUNT_ROUTE));
  const historyIds = [...hotIds, ...otherIds];
  await insertAccounts(
    database,
    historyIds.map((accountId) => ({ accountId })),
  );
  // Auth's erasure guard holds one transaction lock per owner until each INSERT commits.
  for (let offset = 0; offset < historyIds.length; offset += SEED_BATCH_ROW_LIMIT) {
    const batch = historyIds.slice(offset, offset + SEED_BATCH_ROW_LIMIT);
    await insertAuthUsers(authPool, batch);
    await insertAuthSessions(
      authPool,
      batch.map((ownerId) => ({
        ownerId,
        sessionId: `history-session-${ownerId}`,
        token: `history-token-${ownerId}`,
      })),
    );
  }

  const grantTransactions = historyIds.map((id) => newId(routeOf(id)!));
  await database.admin.query(
    `INSERT INTO access.resource_role_grant
       (route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid, transaction_id)
     SELECT 0, $1::uuid, 'identity', subject_id, '', $2, '(,)'::tstzrange, transaction_id
     FROM unnest($3::uuid[], $4::uuid[]) AS rows(subject_id, transaction_id)`,
    [GLOBAL_ID, PLATFORM_GOVERNANCE_ROLE, historyIds, grantTransactions],
  );
  await database.admin.query(
    `INSERT INTO access.resource_grant
       (route, resource_id, subject_id, subject_role, action, valid, transaction_id)
     SELECT 0, $1::uuid, subject_id, '', 'account:suspend', '(,)'::tstzrange, transaction_id
     FROM unnest($2::uuid[], $3::uuid[]) AS rows(subject_id, transaction_id)`,
    [GLOBAL_ID, historyIds, grantTransactions],
  );
  await database.admin.query(
    `INSERT INTO access.resource_denial
       (route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
     SELECT 0, $1::uuid, subject_id, '', 'account:suspend', 'resource', '(,)'::tstzrange, transaction_id
     FROM unnest($2::uuid[], $3::uuid[]) AS rows(subject_id, transaction_id)`,
    [GLOBAL_ID, historyIds, grantTransactions],
  );

  const receipts = historyIds.map((principalId, index) => ({
    route: index < hotIds.length ? HOT_ACCOUNT_ROUTE : OTHER_ACCOUNT_ROUTE,
    principalId: governorId,
    kind: 'access.account.revoke-sessions',
    key: `history-revocation-${principalId}`,
  }));
  await insertReceiptHistory(database, receipts);
}

async function seedSessionTarget(database: GrowthDatabase, authPool: Pool, prefix: string): Promise<string> {
  const accountId = newId(HOT_ACCOUNT_ROUTE);
  await insertAccounts(database, [{ accountId }]);
  await insertAuthUsers(authPool, [accountId]);
  await insertAuthSessions(authPool, sessionRows(accountId, 3, `${prefix}-${accountId}`));
  return accountId;
}

async function reportExpectedGrowthFailure(
  name: string,
  run: () => Promise<unknown>,
  diagnose: () => Promise<() => Promise<unknown>>,
): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (!(error instanceof GrowthBoundError)) {
      console.error(`${name} failed outside its growth bound`, error);
      throw error;
    }
    const operation = await diagnose();
    const captured = await capture(db, operation);
    console.error(
      JSON.stringify(
        {
          check: name,
          series: error.samples,
          sql: captured.capture.statements,
          plans: captured.capture.plans,
        },
        null,
        2,
      ),
    );
    throw error;
  }
}

beforeAll(async () => {
  db = await openGrowthDatabase();
}, 120_000);

afterAll(async () => {
  await db?.close();
});

test('Session revocation stays within its bound as receipts, accounts and session history grow', async () => {
  migrateAuth(db.url);
  // createAuthService installs the native role producer on this pool's leases only.
  const authPool = db.openPool();
  const signingPair = await generateKeyPair('ES256', { extractable: true });
  const signing = { ...(await exportJWK(signingPair.privateKey)), kid: 'growth-revocation', alg: 'ES256' };
  const stub = trustedAccessPorts({
    async readAccount() {
      return null;
    },
    async authorizeProvisioning() {
      throw new Error('Provisioning is outside this growth path');
    },
  });
  const authService = await createAuthService({
    database: authPool,
    issuer: 'https://growth-revocation.auth.test',
    audience: 'https://growth-revocation.api.test',
    secret: 'growth-revocation-secret-is-long-enough',
    signing: { activeKid: signing.kid, privateKeys: [signing] },
    trustedAccess: stub,
  });
  await authService.internal.registerClient({ clientId: AUTH_CLIENT, firstParty: true, scopes: ['account:suspend'] });
  const access = admittedAccess({ actions: GROWTH_ACCESS_ACTIONS });
  const revocation = createSessionRevocationCommands({ pool: db.pool, access, clock: () => new Date() });
  const governorId = newId(HOT_ACCOUNT_ROUTE);
  await insertAccounts(db, [{ accountId: governorId }]);
  await bootstrapGovernance(db.pool, governorId);
  await insertAuthUsers(authPool, [governorId]);
  await insertAuthSessions(authPool, sessionRows(governorId, 2, 'fixed-governor'));

  async function revokeOne(accountId: string) {
    const actor = await authenticateAccount(
      access,
      { pool: db.pool, deadline: Date.now() + 30_000 },
      {
        accountId: governorId,
        clientId: AUTH_CLIENT,
        scopes: ['account:suspend'],
        authnEpoch: 1,
      },
    );
    const outcome = await revocation.revoke(
      { actor, pool: db.pool, deadline: Date.now() + 30_000 },
      { accountId, key: `growth-revoke-${accountId}` },
    );
    await authService.internal.revokeSessions(accountId);
    return outcome;
  }

  let target: string;
  const run = async () => {
    const report = await checkGrowth(db, {
      name: 'session revocation command and native Auth deletion',
      scales: SCALES,
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      repetitions: 3,
      warmups: 1,
      async grow(database, scale, previous) {
        await seedSessionHistory(database, authPool, governorId, scale, previous);
        target = await seedSessionTarget(database, authPool, `target-${scale}-warmup`);
      },
      async prepare(database, scale, repetition) {
        target = await seedSessionTarget(database, authPool, `target-${scale}-${repetition}`);
      },
      operation: () => revokeOne(target),
      async verify(database, _scale, _repetition, outcome) {
        expect(outcome).toMatchObject({ replayed: false, value: { accountId: target, kind: 'fence' } });
        const remaining = await database.admin.query('SELECT 1 FROM session WHERE "userId"=$1 LIMIT 1', [target]);
        expect(remaining.rows).toHaveLength(0);
      },
    });
    expect(report.samples.map(({ scale }) => scale)).toEqual([...SCALES]);
  };
  await reportExpectedGrowthFailure('session revocation command and native Auth deletion', run, async () => {
    const accountId = await seedSessionTarget(db, authPool, 'diagnostic-session-revocation');
    await settle(db);
    return () => revokeOne(accountId);
  });
}, 300_000);

function lifecycleKinds() {
  return [
    'access.handle-held',
    'access.transition-handle-claimed',
    'access.transition-handle-redirected',
    'access.handle-transition-completed',
    'access.handle-transition-cancelled',
    'access.handle-transition-released',
  ];
}

type TransitionRows = {
  readonly operations: {
    readonly route: number;
    readonly accountId: string;
    readonly operationId: string;
    readonly handle: string;
    readonly reservationId: string;
    readonly expectedHandle: string | null;
    readonly oldReservationId: string | null;
    readonly state: 'published' | 'cancelled';
  }[];
  readonly effects: {
    readonly route: number;
    readonly handle: string;
    readonly accountId: string;
    readonly reservationId: string;
    readonly operationId: string;
    readonly effect: 'active' | 'reserved';
  }[];
  readonly expiries: {
    readonly route: number;
    readonly accountId: string;
    readonly reservationId: string;
    readonly handle: string;
  }[];
};

async function insertTransitionHistory(database: GrowthDatabase, scale: number, previous: number): Promise<void> {
  const count = ROWS_PER_SCALE * (scale - previous);
  const hotCount = Math.ceil(count / 2);
  const batches = Array.from({ length: Math.ceil(count / SEED_BATCH_ROW_LIMIT) }, (_, batch) => {
    const offset = batch * SEED_BATCH_ROW_LIMIT;
    const accounts = Array.from({ length: Math.min(SEED_BATCH_ROW_LIMIT, count - offset) }, (_, index) =>
      newId(offset + index < hotCount ? HOT_ACCOUNT_ROUTE : OTHER_ACCOUNT_ROUTE),
    );
    return { offset, accounts };
  });

  // The discovery triggers repeatedly update the same two homes. Commit bounded batches
  // and keep the original account order across the whole scale.
  for (const { offset, accounts } of batches) await insertTransitionBatch(database, accounts, offset);

  // Keep receipts in command order without materializing all six histories together.
  for (const kind of lifecycleKinds()) {
    const byAccount = kind === 'access.handle-transition-completed' || kind === 'access.handle-transition-cancelled';
    for (const { offset, accounts } of batches) {
      await insertReceiptHistory(
        database,
        accounts.map((accountId, index) => {
          const hot = offset + index < hotCount;
          const accountRoute = hot ? HOT_ACCOUNT_ROUTE : OTHER_ACCOUNT_ROUTE;
          const handleRoute = hot ? HOT_HANDLE_ROUTE : OTHER_HANDLE_ROUTE;
          return {
            route: byAccount ? accountRoute : handleRoute,
            principalId: SERVICE_ID,
            kind,
            key: `history:${kind}:${accountId}`,
          };
        }),
      );
    }
  }

  for (const { offset, accounts } of batches) {
    await insertHandleClaims(
      database,
      accounts.map((accountId, index) => ({
        handle: `history_claim_${scale}_${previous}_${offset + index}`,
        accountId,
        reservationId: newId(routeOf(accountId)!),
        state: 'active' as const,
      })),
    );
  }
}

async function insertTransitionBatch(database: GrowthDatabase, accounts: readonly string[], offset: number) {
  await insertAccounts(
    database,
    accounts.map((accountId) => ({ accountId })),
  );

  const operations = accounts.map((accountId) => ({
    route: routeOf(accountId)!,
    accountId,
    operationId: `history-operation-${accountId}`,
    handle: `history_${accountId.replaceAll('-', '')}`,
    reservationId: newId(routeOf(accountId)!),
    expectedHandle: null,
    oldReservationId: null,
    state: 'published' as const,
  }));
  await database.admin.query(
    `INSERT INTO access.lifecycle_handle_operation
       (route, account_id, operation_id, handle, reservation_id, expected_handle,
        old_reservation_id, state, transaction_id)
     SELECT route, account_id, operation_id, handle, reservation_id, NULLIF(expected_handle, ''),
            NULLIF(old_reservation_id, '')::uuid, state, transaction_id
     FROM unnest($1::integer[], $2::uuid[], $3::text[], $4::text[], $5::uuid[], $6::text[],
                 $7::text[], $8::text[], $9::uuid[])
       AS rows(route, account_id, operation_id, handle, reservation_id, expected_handle,
               old_reservation_id, state, transaction_id)`,
    [
      operations.map(({ route }) => route),
      operations.map(({ accountId }) => accountId),
      operations.map(({ operationId }) => operationId),
      operations.map(({ handle }) => handle),
      operations.map(({ reservationId }) => reservationId),
      operations.map(({ expectedHandle }) => expectedHandle ?? ''),
      operations.map(({ oldReservationId }) => oldReservationId ?? ''),
      operations.map(({ state }) => state),
      operations.map(({ route }) => newId(route)),
    ],
  );

  const effectRows = accounts.map((accountId, index) => {
    const handle = `history_effect_${accountId.replaceAll('-', '')}`;
    return {
      route: hashRoute(handle),
      handle,
      accountId,
      reservationId: newId(routeOf(accountId)!),
      operationId: `history-effect-${accountId}`,
      effect: (offset + index) % 2 === 0 ? ('active' as const) : ('reserved' as const),
    };
  });
  await database.admin.query(
    `INSERT INTO access.lifecycle_handle_effect
       (route, normalized_handle, account_id, reservation_id, operation_id, effect, transaction_id)
     SELECT route, handle, account_id, reservation_id, operation_id, effect, transaction_id
     FROM unnest($1::integer[], $2::text[], $3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::uuid[])
       AS rows(route, handle, account_id, reservation_id, operation_id, effect, transaction_id)`,
    [
      effectRows.map(({ route }) => route),
      effectRows.map(({ handle }) => handle),
      effectRows.map(({ accountId }) => accountId),
      effectRows.map(({ reservationId }) => reservationId),
      effectRows.map(({ operationId }) => operationId),
      effectRows.map(({ effect }) => effect),
      effectRows.map(({ accountId }) => newId(routeOf(accountId)!)),
    ],
  );

  const expiryRows = accounts.map((accountId) => ({
    route: routeOf(accountId)!,
    accountId,
    reservationId: newId(routeOf(accountId)!),
    handle: `history_expiry_${accountId.replaceAll('-', '')}`,
  }));
  await database.admin.query(
    `INSERT INTO access.lifecycle_registration_expiry
       (route, account_id, reservation_id, handle, transaction_id)
     SELECT route, account_id, reservation_id, handle, transaction_id
     FROM unnest($1::integer[], $2::uuid[], $3::uuid[], $4::text[], $5::uuid[])
       AS rows(route, account_id, reservation_id, handle, transaction_id)`,
    [
      expiryRows.map(({ route }) => route),
      expiryRows.map(({ accountId }) => accountId),
      expiryRows.map(({ reservationId }) => reservationId),
      expiryRows.map(({ handle }) => handle),
      expiryRows.map(({ route }) => newId(route)),
    ],
  );
}

type TransitionInput = HandleTransition & { readonly currentHandle: string | null };
type TransitionRun = {
  readonly hold: TransitionInput;
  readonly finalize: TransitionInput;
  readonly redirect: TransitionInput;
  readonly complete: TransitionInput;
  readonly cancel: TransitionInput;
  readonly release: TransitionInput;
};

function transitionInput(accountId: string, handle: string, currentHandle: string | null): TransitionInput {
  return {
    accountId,
    key: `growth-${Bun.randomUUIDv7()}`,
    handle,
    reservationId: newId(HOT_ACCOUNT_ROUTE),
    operationId: `growth-op-${Bun.randomUUIDv7()}`,
    expectedHandle: currentHandle,
    currentHandle,
  };
}

function opRow(input: TransitionInput, state: 'published' | 'cancelled', oldReservationId: string | null = null) {
  return {
    route: routeOf(input.accountId)!,
    accountId: input.accountId,
    operationId: input.operationId,
    handle: input.handle,
    reservationId: input.reservationId,
    expectedHandle: input.expectedHandle,
    oldReservationId,
    state,
  };
}

async function seedTransitionRun(database: GrowthDatabase, freshHandle: () => string): Promise<TransitionRun> {
  const holdAccount = newId(HOT_ACCOUNT_ROUTE);
  const finalizeAccount = newId(HOT_ACCOUNT_ROUTE);
  const redirectAccount = newId(HOT_ACCOUNT_ROUTE);
  const completeAccount = newId(HOT_ACCOUNT_ROUTE);
  const cancelAccount = newId(HOT_ACCOUNT_ROUTE);
  const releaseAccount = newId(HOT_ACCOUNT_ROUTE);
  const hold = transitionInput(holdAccount, freshHandle(), null);
  const finalize = transitionInput(finalizeAccount, freshHandle(), null);
  const redirectOld = freshHandle();
  const redirect = transitionInput(redirectAccount, freshHandle(), redirectOld);
  const completeOld = freshHandle();
  const complete = transitionInput(completeAccount, freshHandle(), completeOld);
  const cancel = transitionInput(cancelAccount, freshHandle(), 'current_handle');
  const release = transitionInput(releaseAccount, freshHandle(), 'current_handle');
  const rows: TransitionRows['operations'] = [
    opRow(finalize, 'published'),
    opRow(redirect, 'published', newId(HOT_ACCOUNT_ROUTE)),
    opRow(complete, 'published', newId(HOT_ACCOUNT_ROUTE)),
    opRow(release, 'cancelled'),
  ];
  const accounts: AccountFixture[] = [
    { accountId: hold.accountId },
    { accountId: finalize.accountId, handle: finalize.handle, handleOperationId: finalize.operationId },
    { accountId: redirect.accountId, handle: redirect.handle, handleOperationId: redirect.operationId },
    { accountId: complete.accountId, handle: complete.handle, handleOperationId: complete.operationId },
    { accountId: cancel.accountId, handle: cancel.currentHandle },
    { accountId: release.accountId, handle: release.currentHandle },
  ];
  await insertAccounts(database, accounts);

  const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const heldClaims: ClaimFixture[] = [
    {
      handle: hold.handle,
      accountId: hold.accountId,
      reservationId: hold.reservationId,
      state: 'pending',
      expiresAt: future,
    },
    {
      handle: finalize.handle,
      accountId: finalize.accountId,
      reservationId: finalize.reservationId,
      state: 'pending',
      expiresAt: future,
      holdOperationId: finalize.operationId,
    },
    {
      handle: redirect.handle,
      accountId: redirect.accountId,
      reservationId: redirect.reservationId,
      state: 'active',
    },
    {
      handle: redirectOld,
      accountId: redirect.accountId,
      reservationId: rows[1]!.oldReservationId!,
      state: 'active',
    },
    {
      handle: complete.handle,
      accountId: complete.accountId,
      reservationId: complete.reservationId,
      state: 'active',
    },
    {
      handle: completeOld,
      accountId: complete.accountId,
      reservationId: rows[2]!.oldReservationId!,
      state: 'reserved',
      reservedUntil: future,
    },
    {
      handle: cancel.handle,
      accountId: cancel.accountId,
      reservationId: cancel.reservationId,
      state: 'pending',
      expiresAt: future,
      holdOperationId: cancel.operationId,
    },
    {
      handle: release.handle,
      accountId: release.accountId,
      reservationId: release.reservationId,
      state: 'pending',
      expiresAt: future,
      holdOperationId: release.operationId,
    },
  ];
  await insertHandleClaims(database, heldClaims);

  await database.admin.query(
    `INSERT INTO access.lifecycle_handle_operation
       (route, account_id, operation_id, handle, reservation_id, expected_handle,
        old_reservation_id, state, transaction_id)
     SELECT route, account_id, operation_id, handle, reservation_id, NULLIF(expected_handle, ''),
            NULLIF(old_reservation_id, '')::uuid, state, transaction_id
     FROM unnest($1::integer[], $2::uuid[], $3::text[], $4::text[], $5::uuid[], $6::text[],
                 $7::text[], $8::text[], $9::uuid[])
       AS rows(route, account_id, operation_id, handle, reservation_id, expected_handle,
               old_reservation_id, state, transaction_id)`,
    [
      rows.map(({ route }) => route),
      rows.map(({ accountId }) => accountId),
      rows.map(({ operationId }) => operationId),
      rows.map(({ handle }) => handle),
      rows.map(({ reservationId }) => reservationId),
      rows.map(({ expectedHandle }) => expectedHandle ?? ''),
      rows.map(({ oldReservationId }) => oldReservationId ?? ''),
      rows.map(({ state }) => state),
      rows.map(({ route }) => newId(route)),
    ],
  );

  const effectRows: TransitionRows['effects'] = [
    {
      route: HOT_HANDLE_ROUTE,
      handle: complete.handle,
      accountId: complete.accountId,
      reservationId: complete.reservationId,
      operationId: complete.operationId,
      effect: 'active',
    },
    {
      route: HOT_HANDLE_ROUTE,
      handle: completeOld,
      accountId: complete.accountId,
      reservationId: rows[2]!.oldReservationId!,
      operationId: complete.operationId,
      effect: 'reserved',
    },
  ];
  await database.admin.query(
    `INSERT INTO access.lifecycle_handle_effect
       (route, normalized_handle, account_id, reservation_id, operation_id, effect, transaction_id)
     SELECT route, handle, account_id, reservation_id, operation_id, effect, transaction_id
     FROM unnest($1::integer[], $2::text[], $3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::uuid[])
       AS rows(route, handle, account_id, reservation_id, operation_id, effect, transaction_id)`,
    [
      effectRows.map(({ route }) => route),
      effectRows.map(({ handle }) => handle),
      effectRows.map(({ accountId }) => accountId),
      effectRows.map(({ reservationId }) => reservationId),
      effectRows.map(({ operationId }) => operationId),
      effectRows.map(({ effect }) => effect),
      effectRows.map(({ accountId }) => newId(routeOf(accountId)!)),
    ],
  );
  return { hold, finalize, redirect, complete, cancel, release };
}

async function insertExpiryHistory(
  database: GrowthDatabase,
  scale: number,
  previous: number,
  history: { hot: string[]; other: string[] },
): Promise<void> {
  // Only unrelated history is synthetic. Retirements are permanent, so append the scale delta.
  await seed(
    database,
    {
      name: 'expired registration history',
      hotPartition: partition(HOT_HANDLE_ROUTE),
      hotShare: 0.5,
      rows({ ordinal, hot }) {
        const route = hot ? HOT_ACCOUNT_ROUTE : OTHER_ACCOUNT_ROUTE;
        const handleRoute = hot ? HOT_HANDLE_ROUTE : OTHER_HANDLE_ROUTE;
        const handles = hot ? history.hot : history.other;
        const index = Math.floor(ordinal / 2);
        const handle = handles[index % handles.length]!;
        const accountId = newId(route);
        const transactionId = newId(route);
        const actor = { route, account_id: accountId, transaction_id: transactionId };
        const receiptId = derivedId(SERVICE_ID, `${transactionId}:fence`, route);
        const reservationId = derivedId(SERVICE_ID, `${accountId}:handle`, handleRoute);
        const claim = handles[index] ?? `expiry_claim_${scale}_${previous}_${ordinal}`;
        const claimRoute = hashRoute(claim);
        const claimTransaction = newId(claimRoute);
        return {
          'access.account': [
            {
              ...actor,
              kind: 'actor',
              state: 'deleted',
              authn_fenced: true,
              minimum_authn_epoch: 2,
              fence_receipt_id: receiptId,
            },
          ],
          'access.lifecycle_fence_receipt': [
            {
              ...actor,
              receipt_id: receiptId,
              minimum_authn_epoch: 2,
              kind: 'tombstone',
            },
          ],
          'access.lifecycle_registration_expiry': [{ ...actor, reservation_id: reservationId, handle }],
          'access.lifecycle_registration_retirement': [{ route: handleRoute, reservation_id: reservationId }],
          'access.handle_claim': [
            {
              route: claimRoute,
              normalized_handle: claim,
              account_id: newId(route),
              state: 'active',
              reservation_id: derivedId(SERVICE_ID, `${claimTransaction}:handle`, claimRoute),
              transaction_id: claimTransaction,
            },
          ],
          'core.receipt': [
            {
              partition_no: partition(handleRoute),
              principal_kind: 'account',
              principal_id: SERVICE_ID,
              command_kind: 'access.registration-handle-released',
              idempotency_key: `history:expired-registration:${accountId}`,
              request_digest: new Uint8Array(32),
              epoch: 1,
              position: 1,
              transaction_id: newId(handleRoute),
              response: { accountId, handle },
            },
          ],
        };
      },
    },
    { from: previous * ROWS_PER_SCALE, to: scale * ROWS_PER_SCALE },
  );
}

const routeKey = randomBytes(32);
function growthLifecycle(database: GrowthDatabase, clock?: () => Date) {
  return createLifecycleInternals({
    pool: database.pool,
    routeKey,
    ...(clock && { clock }),
    provisioningEvidence: async () => null,
    recoveryEvidence: async () => null,
  });
}

async function seedExpiredTarget(database: GrowthDatabase, handle: string, prefix: string) {
  // Advance only this setup to the stored deadline. The measured release keeps its normal clock.
  let now = Date.now() - REGISTRATION_TTL_MS;
  const setup = growthLifecycle(database, () => new Date(now));
  const accountId = newId(HOT_ACCOUNT_ROUTE);
  const key = `${prefix}-${accountId}`;
  const reserved = await setup.reserveHandle({ accountId, handle, key: `${key}-reserve` });
  const target = { accountId, handle, reservationId: reserved.value.reservationId };
  const pending = await setup.createPending({ ...target, key: `${key}-pending` });
  now = Date.parse(pending.value.expiresAt);
  await setup.expireRegistration({ ...target, key: `${key}-expire` });
  return { ...target, key: `${key}-release` };
}

test('Handle transitions stay within their bound as transition, effect and expiry history grows', async () => {
  const lifecycle = growthLifecycle(db);
  const freshHandle = handlesForRoute(HOT_HANDLE_ROUTE, 'growth_handle_');
  let state: TransitionRun;
  const run = async () =>
    await checkGrowth(db, {
      name: 'handle transition internal steps',
      scales: SCALES,
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      repetitions: 3,
      warmups: 1,
      async grow(database, scale, previous) {
        await insertTransitionHistory(database, scale, previous);
        state = await seedTransitionRun(database, freshHandle);
      },
      async prepare(database) {
        state = await seedTransitionRun(database, freshHandle);
      },
      async operation() {
        await lifecycle.holdHandle(state.hold);
        await lifecycle.finalizeHandleTransition(state.finalize);
        await lifecycle.redirectTransitionHandle(state.redirect);
        await lifecycle.completeHandleTransition(state.complete);
        await lifecycle.cancelHandleTransition(state.cancel);
        await lifecycle.releaseHandleTransition(state.release);
      },
    });
  await reportExpectedGrowthFailure('handle transition internal steps', run, async () => {
    const input = await seedTransitionRun(db, freshHandle);
    await settle(db);
    return async () => {
      await lifecycle.holdHandle(input.hold);
      await lifecycle.finalizeHandleTransition(input.finalize);
      await lifecycle.redirectTransitionHandle(input.redirect);
      await lifecycle.completeHandleTransition(input.complete);
      await lifecycle.cancelHandleTransition(input.cancel);
      await lifecycle.releaseHandleTransition(input.release);
    };
  });
}, 300_000);

test('Expired registration release stays within its bound as expiry history grows', async () => {
  const lifecycle = growthLifecycle(db);
  const freshHandle = handlesForRoute(HOT_HANDLE_ROUTE, 'growth_expired_');
  const history = {
    hot: Array.from({ length: 8 }, handlesForRoute(HOT_HANDLE_ROUTE, 'history_claim_hot_')),
    other: Array.from({ length: 8 }, handlesForRoute(OTHER_HANDLE_ROUTE, 'history_claim_other_')),
  };
  let target: Awaited<ReturnType<typeof seedExpiredTarget>>;
  const run = async () =>
    await checkGrowth(db, {
      name: 'expired registration release',
      scales: SCALES,
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      repetitions: 3,
      warmups: 1,
      async grow(database, scale, previous) {
        await insertExpiryHistory(database, scale, previous, history);
        target = await seedExpiredTarget(database, freshHandle(), `expired-${scale}-warmup`);
      },
      async prepare(database, scale, repetition) {
        target = await seedExpiredTarget(database, freshHandle(), `expired-${scale}-${repetition}`);
      },
      operation: () => lifecycle.releaseExpiredRegistrationHandle(target),
      async verify(_database, _scale, _repetition, outcome) {
        expect(outcome).toMatchObject({
          replayed: false,
          value: { accountId: target.accountId, handle: target.handle },
        });
      },
    });
  await reportExpectedGrowthFailure('expired registration release', run, async () => {
    const input = await seedExpiredTarget(db, freshHandle(), 'diagnostic-expired-registration');
    await settle(db);
    return () => lifecycle.releaseExpiredRegistrationHandle(input);
  });
}, 300_000);
