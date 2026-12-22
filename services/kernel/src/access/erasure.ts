import { Type } from 'typebox';
import { Value } from 'typebox/value';
import { jsonParameter } from '../database/json.ts';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { WorkModule } from '../work/registry.ts';
import canonicalize from 'canonicalize';
import type { Pool } from 'pg';
import {
  authoritativeTimeValue,
  currentCommand,
  hasLiveCommandTransaction,
  noEffect,
  runCommand,
  registerCommandCallback,
  type CommandTransaction,
} from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { LifecycleDeniedError } from './lifecycle-20261025094010-command.ts';
import lock from './erasure-lock.sql';
import acknowledge from './erasure-acknowledge.sql';
import complete from './erasure-complete.sql';
import status from './erasure-status-record.sql';
import statusFrontier from './erasure-status.sql';
import resolve from './erasure-resolve.sql';
import recordLate from './erasure-late-record.sql';
import resolveLate from './erasure-late-resolve.sql';
import snapshotFrontier from './erasure-frontier-snapshot.sql';
import deliverFrontier from './erasure-frontier-delivered.sql';
import pendingLocator from './erasure-frontier-work.sql';
import { ERASURE_PARTICIPANTS } from './contract/erasure.ts';
export { ERASURE_PARTICIPANTS } from './contract/erasure.ts';
export const ERASURE_PARTICIPANT_VERSION = 1;
/** Owners register every effect that writes cross-partition erasure locators here. */
export const ERASURE_LOCATOR_EFFECTS: ReadonlySet<string> = new Set<string>([
  'achievement_erasure',
  'messaging_erasure',
  'check_in_erasure',
  'content_author_item',
  'content_report_reporter',
  'content_community_poll_ballot_locator',
  'content_party_locator',
  'content_account_upload_index',
  'content_publication_frequency_shadow',
  'community_party_locator',
  'semantic_erasure',
  'semantic_erasure_locator',
  'semantic_context_directory',
  'search_erasure',
]);
export class SharedHistoryIncompleteError extends Error {
  constructor() {
    super('Shared history native coverage is incomplete');
    this.name = 'SharedHistoryIncompleteError';
  }
}
export type ErasureOutcome = 'erased' | 'none';
export type RetentionException = {
  store: string;
  fields: readonly string[];
  purpose: string;
  expiresAt: Date;
};
type StoredException = Omit<RetentionException, 'expiresAt'> & { expiresAt: string };
const ErasureOutcomesSchema = Type.Record(
  Type.String(),
  Type.Object({
    outcome: Type.String(),
    retained: Type.Array(
      Type.Object({
        store: Type.String(),
        fields: Type.Array(Type.String()),
        purpose: Type.String(),
        expiresAt: Type.String(),
      }),
    ),
    resolutions: Type.Record(Type.String(), Type.String()),
  }),
);
export type ErasureStatus = {
  state: 'pending' | 'retention-outstanding' | 'complete';
  version: number;
  at: string;
  participants: Record<
    string,
    {
      outcome: ErasureOutcome | 'pending';
      retained: (StoredException & { resolvedAt: string | null; overdue: boolean })[];
    }
  >;
  outstanding: { lateItems: boolean; effectsFrontier: boolean };
  completedAt: string | null;
};

function participants(version: number): readonly string[] {
  const list = ERASURE_PARTICIPANTS[version as keyof typeof ERASURE_PARTICIPANTS];
  if (!list) throw new LifecycleDeniedError();
  return list;
}
function accountRoute(accountId: string): number {
  const route = routeOf(accountId);
  if (route === null) throw new LifecycleDeniedError();
  return route;
}

const identifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(value);
const storeIdentifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}(?:\.[A-Za-z_][A-Za-z0-9_]{0,63})?$/.test(value);

function exceptions(input: readonly RetentionException[], outcome: ErasureOutcome): StoredException[] {
  if (!Array.isArray(input) || input.length > 16 || (outcome === 'none' && input.length > 0))
    throw new LifecycleDeniedError();
  const stores = new Set<string>();
  return Array.from(input)
    .map((entry) => {
      if (
        !entry ||
        !storeIdentifier(entry.store) ||
        stores.has(entry.store) ||
        !Array.isArray(entry.fields) ||
        entry.fields.length < 1 ||
        entry.fields.length > 32 ||
        !Array.from(entry.fields).every(identifier) ||
        typeof entry.purpose !== 'string' ||
        entry.purpose.length < 1 ||
        entry.purpose.length > 200 ||
        !(entry.expiresAt instanceof Date) ||
        !Number.isFinite(entry.expiresAt.getTime())
      )
        throw new LifecycleDeniedError();
      stores.add(entry.store);
      return {
        store: entry.store,
        fields: [...entry.fields].sort(),
        purpose: entry.purpose,
        expiresAt: entry.expiresAt.toISOString(),
      };
    })
    .sort((a, b) => (a.store < b.store ? -1 : a.store > b.store ? 1 : 0));
}

// A due time never proves completion. Owner mutations and coordinator
// retries all hold this exact account lock and pay the same recorded cut.
type Settlement = 'frontier' | 'owners' | 'complete';
async function settle(
  tx: CommandTransaction,
  key: { route: number; account_id: string },
  version: number,
  workflowUntil: string | null,
  at: string,
): Promise<Settlement> {
  if (workflowUntil === null || (await pendingLocator.run(tx, { workflow_until: workflowUntil })) !== null)
    return 'frontier';
  const completed = await complete.run(tx, {
    route: key.route,
    account_id: key.account_id,
    participants: [...participants(version)],
    at,
  });
  return (Array.isArray(completed) ? completed.length > 0 : completed !== null) ? 'complete' : 'owners';
}

/** Internal platform work, called only after the owner's final purge transaction commits.
 * The acknowledgement itself is the permanent idempotency record, independent of receipts and DBOS history.
 */
export async function acknowledgeErasure(
  deps: {
    pool: Pool;
    clock?: () => Date;
    deadline?: number;
    /** The participant may lock its native completion evidence in the receiving transaction. */
    verify?: (tx: CommandTransaction) => Promise<void>;
  },
  input: { accountId: string; participant: string; outcome: ErasureOutcome; retained?: readonly RetentionException[] },
) {
  const { accountId, participant, outcome } = input;
  const route = accountRoute(accountId);
  if (outcome !== 'erased' && outcome !== 'none') throw new LifecycleDeniedError();
  const retained = exceptions(input.retained === undefined ? [] : input.retained, outcome);
  return runCommand(
    deps.pool,
    {
      partition: partitionOf(route),
      clock: deps.clock,
      ...(deps.deadline === undefined ? {} : { deadline: deps.deadline }),
      ...(participant === 'shared-history'
        ? {}
        : {
            basis: {
              actorAccountId: '00000000-0000-8000-8000-000000000001',
              clientId: 'internal-access',
              requestedBy: null,
            },
          }),
    },
    async (tx, { time }) => {
      const key = { route, account_id: accountId };
      const record = await lock.run(tx, key);
      if (!record || !participants(record.version).includes(participant)) throw new LifecycleDeniedError();
      if (retained.some((entry) => new Date(entry.expiresAt).getTime() <= new Date(record.at).getTime()))
        throw new LifecycleDeniedError();
      if (participant === 'shared-history') {
        const proof = await tx.query(
          `SELECT j.applicable FROM core.preference_history_job j
          JOIN core.history_registry r ON r.singleton AND r.digest=j.registry_digest AND r.gaps='[]'::jsonb
          WHERE j.account_route=$1 AND j.account_id=$2 AND j.barrier_id=$2 AND j.phase='complete'
            AND j.barrier_version=$3 AND j.barrier_at=$4 AND j.partition_no=$5 FOR SHARE OF j,r`,
          [route, accountId, record.version, record.at, partitionOf(route)],
        );
        const current = await tx.query<{ closure: unknown | null }>(
          'SELECT access.lock_current_auth_receiving_closure($1,$2,$3,$4) AS closure',
          [route, accountId, record.version, record.at],
        );
        if (
          !current.rows[0]?.closure ||
          !proof.rows.length ||
          retained.length ||
          outcome !== (proof.rows[0].applicable ? 'erased' : 'none')
        )
          throw new SharedHistoryIncompleteError();
      }
      await deps.verify?.(tx);
      const rows = await acknowledge.run(tx, { ...key, participant, outcome, retained: jsonParameter(retained) });
      const row = rows[0];
      if (!row || row.outcome !== outcome || canonicalize(row.retained) !== canonicalize(retained))
        throw new LifecycleDeniedError();
      const value = { accountId, participant, outcome };
      if (!row.inserted) return noEffect(value);
      await settle(tx, key, record.version, record.workflowUntil, authoritativeTimeValue(time));
      return {
        value,
        events:
          participant === 'shared-history'
            ? [{ type: 'com.rezics.history.erasure-acknowledged.v1', data: { version: record.version, outcome } }]
            : [{ type: 'com.rezics.access.account-updated.v1', subject: accountId, data: { accountId } }],
      };
    },
  );
}

/** The owner calls this in a separate platform command after its expiry purge commits. */
export async function resolveRetention(
  deps: { pool: Pool; clock?: () => Date },
  input: { accountId: string; participant: string; store: string },
) {
  const { accountId, participant, store } = input;
  const route = accountRoute(accountId);
  if (!storeIdentifier(store)) throw new LifecycleDeniedError();
  return runCommand(
    deps.pool,
    {
      partition: partitionOf(route),
      clock: deps.clock,
      basis: { actorAccountId: '00000000-0000-8000-8000-000000000001', clientId: 'internal-access', requestedBy: null },
    },
    async (tx, { time }) => {
      const rows = await resolve.run(tx, {
        route,
        account_id: accountId,
        participant,
        store,
        at: authoritativeTimeValue(time),
      });
      const row = rows[0];
      if (!row) throw new LifecycleDeniedError();
      const value = { accountId, participant, store };
      if (!row.changed) return noEffect(value);
      return {
        value,
        events: [{ type: 'com.rezics.access.account-updated.v1', subject: accountId, data: { accountId } }],
      };
    },
  );
}

/** Internal/test read. One snapshot covers both the record and its bounded acknowledgement range. */
export async function readErasureStatus(client: AccessClient, accountId: string): Promise<ErasureStatus | null> {
  const row = await status.run(client, {
    route: accountRoute(accountId),
    account_id: accountId,
  });
  if (!row) return null;
  const effectsFrontier =
    row.completedAt === null &&
    (row.workflowUntil === null ||
      (await statusFrontier.run(client, {
        workflow_until: row.workflowUntil,
      })) !== null);
  const outcomes = Value.Decode(ErasureOutcomesSchema, row.outcomes);
  let outstanding = false;
  const recorded = Object.fromEntries(
    participants(row.version).map((id) => {
      const ack = outcomes[id];
      let outcome: ErasureOutcome | 'pending' = 'pending';
      if (ack) {
        if (ack.outcome !== 'erased' && ack.outcome !== 'none') throw new LifecycleDeniedError();
        outcome = ack.outcome;
      }
      return [
        id,
        {
          outcome,
          retained: (ack?.retained ?? []).map((entry) => {
            const resolved =
              ack && Object.hasOwn(ack.resolutions, entry.store) ? ack.resolutions[entry.store] : undefined;
            const resolvedAt = resolved ? new Date(resolved).toISOString() : null;
            if (resolvedAt === null) outstanding = true;
            return {
              ...entry,
              resolvedAt,
              overdue: resolvedAt === null && new Date(entry.expiresAt).getTime() < new Date(row.readAt).getTime(),
            };
          }),
        },
      ];
    }),
  );
  return {
    state: row.completedAt === null ? 'pending' : outstanding ? 'retention-outstanding' : 'complete',
    version: row.version,
    at: new Date(row.at).toISOString(),
    participants: recorded,
    outstanding: { lateItems: row.lateItems, effectsFrontier },
    completedAt: row.completedAt === null ? null : new Date(row.completedAt).toISOString(),
  };
}

type LateErasureItem = { accountId: string; participant: string; locator: string };
function lateKey(input: LateErasureItem) {
  if (typeof input.locator !== 'string' || !/^[\x20-\x7e]{1,255}$/.test(input.locator))
    throw new LifecycleDeniedError();
  return {
    route: accountRoute(input.accountId),
    account_id: input.accountId,
    participant: input.participant,
    locator: input.locator,
  };
}

/** Call with the live home command holding the participant's locator fence. Ids only, never personal payload. */
export async function recordLateErasureItem(tx: CommandTransaction, input: LateErasureItem): Promise<void> {
  const key = lateKey(input);
  if (!hasLiveCommandTransaction(tx) || currentCommand(tx).partition !== partitionOf(key.route))
    throw new LifecycleDeniedError();
  const record = await lock.run(tx, key);
  if (!record || !participants(record.version).includes(input.participant)) throw new LifecycleDeniedError();
  await recordLate.run(tx, key);
}

/** Internal platform command, only after the copy's minimization or purge commits. */
export async function resolveLateErasureItem(deps: { pool: Pool; clock?: () => Date }, input: LateErasureItem) {
  const key = lateKey(input);
  return runCommand(
    deps.pool,
    {
      partition: partitionOf(key.route),
      clock: deps.clock,
      basis: { actorAccountId: '00000000-0000-8000-8000-000000000001', clientId: 'internal-access', requestedBy: null },
    },
    async (tx, { time }) => {
      // Exact account/item predicates remain indexed before fresh participant tables have planner statistics.
      await tx.query('SET LOCAL enable_seqscan=off');
      await tx.query('SET LOCAL enable_bitmapscan=off');
      const record = await lock.run(tx, key);
      if (!record || !participants(record.version).includes(input.participant)) throw new LifecycleDeniedError();
      const rows = await resolveLate.run(tx, { ...key, at: authoritativeTimeValue(time) });
      const row = rows[0];
      if (!row) throw new LifecycleDeniedError();
      if (!row.changed) return noEffect(input);
      if (record.completedAt === null)
        await settle(tx, key, record.version, record.workflowUntil, authoritativeTimeValue(time));
      return {
        value: input,
        events: [
          {
            type: 'com.rezics.access.account-updated.v1',
            subject: input.accountId,
            data: { accountId: input.accountId },
          },
        ],
      };
    },
  );
}

/** One durable terminal-work step; requests never drive completion. */
export async function advanceErasureCompletion(deps: { pool: Pool; clock?: () => Date }, accountId: string) {
  const outcome = await advanceSettlement(deps, accountId);
  return { ...outcome, value: outcome.value === 'complete' };
}
async function advanceSettlement(deps: { pool: Pool; clock?: () => Date }, accountId: string) {
  const key = { route: accountRoute(accountId), account_id: accountId };
  return runCommand<Settlement>(
    deps.pool,
    {
      partition: partitionOf(key.route),
      clock: deps.clock,
      basis: { actorAccountId: '00000000-0000-8000-8000-000000000001', clientId: 'internal-access', requestedBy: null },
    },
    async (tx, { time }) => {
      const record = await lock.run(tx, key);
      if (!record) throw new LifecycleDeniedError();
      if (record.completedAt !== null) return noEffect('complete' as const);
      let changed = false;
      if (record.frontier === null) {
        await snapshotFrontier.run(tx, key);
        changed = true;
      }
      const delivered = await deliverFrontier.run(tx, key);
      const newlyDelivered = delivered !== null;
      changed ||= newlyDelivered;
      const workflowUntil = record.workflowUntil ?? delivered?.workflowUntil ?? null;
      const state = await settle(tx, key, record.version, workflowUntil, authoritativeTimeValue(time));
      if (!changed && state !== 'complete') return noEffect(state);
      return {
        value: state,
        events: [{ type: 'com.rezics.access.account-updated.v1', subject: accountId, data: { accountId } }],
      };
    },
  );
}

/** The terminal workflow survives retries and completion is independent of retained DBOS history. */
export const erasureWorkModule: WorkModule = {
  name: 'account_erasure',
  async register(context) {
    const { registerNativeErasureWork } = await import('./erasure-native.ts');
    const { registerLiveCopyRecovery } = await import('./live-copy-work.ts');
    const { registerErasureTurns } = await import('./erasure-dispatch.ts');
    await registerLiveCopyRecovery(context);
    registerNativeErasureWork(context);
    const turns = registerErasureTurns(context, 'coordinator');
    const advance = DBOS.registerStep(
      // Earlier recorded step results are booleans. A replayed false owes
      // the fast frontier retry until an actual new observation says otherwise.
      async (accountId: string): Promise<boolean | 'owners'> => {
        const { value } = await advanceSettlement({ pool: context.pool }, accountId);
        return value === 'owners' ? value : value === 'complete';
      },
      { name: 'access.erasure.advance', retriesAllowed: true, maxAttempts: 10 },
    );
    DBOS.registerWorkflow(
      async (accountId: string) => {
        const bounded = await DBOS.patch('access-erasure-dispatch');
        if (bounded && !(await turns.claim(accountId))) return;
        let intervalMs = 1;
        for (;;) {
          const state = await advance(accountId);
          if (state === true) return;
          // Replay an already recorded sleep at the old operation ordinal.
          if (bounded || (await DBOS.patch('access-erasure-continue'))) {
            // New ACKs and changed late resolutions try the same completion
            // directly. Keep a safety check for a later visible pre-cut charge.
            await turns.post(accountId, state === 'owners' ? 60 : 1);
            return;
          }
          await DBOS.sleep(intervalMs);
          intervalMs = Math.min(intervalMs * 2, 1000);
        }
      },
      { name: 'access.erasure' },
    );
    context.addEffects([
      {
        name: 'account_erasure',
        types: ['com.rezics.access.account-tombstoned.v1'],
        async run(event) {
          const { accountId } = event.data as { accountId: string };
          await turns.open(accountId);
        },
      },
    ]);
  },
};

/** Commit the locator batch before the relay enqueues any workflow. */
export async function openLocatorWork(
  pool: Pick<Pool, 'query'>,
  rows: readonly { workflow_id: string; effect: string }[],
): Promise<void> {
  await pool.query(
    `INSERT INTO access.erasure_locator_work(workflow_id,effect,opened_at)
     SELECT workflow_id,effect,ceil(extract(epoch FROM clock_timestamp()) * 1000)::bigint
     FROM jsonb_to_recordset($1::jsonb) AS x(workflow_id text,effect text)
     ON CONFLICT (workflow_id) DO NOTHING`,
    [JSON.stringify(rows)],
  );
}

export async function completeLocatorWork(pool: Pool, workflowId: string): Promise<void> {
  await pool.query("UPDATE access.erasure_locator_work SET state='done' WHERE workflow_id=$1 AND state='open'", [
    workflowId,
  ]);
}

/** Explicit platform resolution, after the owner has handled the copy. The caller emits its command event. */
export async function resolveLocatorWork(tx: CommandTransaction, workflowId: string): Promise<void> {
  if (!hasLiveCommandTransaction(tx)) throw new LifecycleDeniedError();
  const row = await tx.query('SELECT state FROM access.erasure_locator_work WHERE workflow_id=$1 FOR UPDATE', [
    workflowId,
  ]);
  if (row.rowCount !== 1) throw new LifecycleDeniedError();
  if (row.rows[0].state !== 'open') return;
  registerCommandCallback(tx, async (transactionId) => {
    await tx.query(
      "UPDATE access.erasure_locator_work SET state='resolved',resolution_transaction_id=$2 WHERE workflow_id=$1 AND state='open'",
      [workflowId, transactionId],
    );
  });
}
