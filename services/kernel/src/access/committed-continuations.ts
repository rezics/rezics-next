import { accessClock } from './access-clock.ts';
import { deadlineFor } from '../request/deadline.ts';
import { throwAccessUnavailable } from './unavailable.ts';
import type { Pool } from 'pg';
import {
  authoritativeTimeValue,
  currentCommand,
  IdempotencyConflictError,
  type CommandTransaction,
} from '../command/command.ts';
import type { Access, AccessContext, AccountActor, ActionCatalogue } from '../request/access.ts';
import { withConnection } from '../database/pool.ts';
import { derivedId, partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { seal, unseal } from '../tokens/seal.ts';
import { PLATFORM_RESOURCE } from './governance-reach.ts';
import globalRead from './bootstrap-governance-read.sql';
import { GrantDeniedError } from './resource-access-errors.ts';
import { lifecycleExecutor, type LifecycleReceipt } from './lifecycle-20261025094010-command.ts';
import { resourceAuthorization } from './resource-authorization.ts';
import completeContinuation from './committed-continuation-complete.sql';
import loadContinuation from './committed-continuation-load.sql';
import readContinuation from './committed-continuation-read.sql';
import renewContinuation from './committed-continuation-renew.sql';
import readEntry from './committed-continuation-entry-read.sql';
import { createCommittedDeletionRunner } from './committed-deletion-work.ts';
import { createOperatorFenceRunner } from './operator-fence-runner.ts';
import {
  COMMITTED_CONTINUATION_RESUME_BUDGET_MS,
  COMMITTED_CONTINUATION_TTL_MS,
  CONTINUATION_NAMESPACE,
  ContinuationDeniedError,
  canonicalInstant,
  committedContinuationDigest,
  continuationEntryDigest,
  deny,
  oneRow,
  validContinuationDigest,
  type ContinuationEntry,
  type ContinuationSnapshot,
} from './continuation-binding.ts';

/** Distinct from workflow approvals. A sealed reference authorizes one allowlisted
 * cleanup step and never a caller's result or a later permission. */
export const COMMITTED_CONTINUATION_PURPOSE = 'access.committed-continuation.v1';
export const COMMITTED_CONTINUATION_ACTIONS: ActionCatalogue = new Map([
  ['account:renew_cleanup', { anonymous: false }],
]);
const STEP = /^[a-z][a-z0-9-]{0,63}$/;

export type ContinuationView = {
  reference: string;
  operationKey: string;
  operationDigest: string;
  commandKeyPrefix: string;
  barrierReceiptId: string;
  expiresAt: string;
  allowlist: ContinuationEntry[];
};
type StoredContinuation = {
  continuationId: string;
  accountId: string;
  operationKey: string;
  operationDigest: string;
  commandKeyPrefix: string;
  barrierReceiptId: string;
  barrierTransactionId: string;
  minimumAuthnEpoch: string;
  priorHandle: string | null;
  priorOperatorAccountId: string | null;
  priorReservationId: string | null;
  allowlist: unknown;
  derivedAllowlist?: unknown;
  digest: string;
  createdAt: unknown;
  committedExpiresAt: unknown;
  expiresAt: unknown;
};

function refused(value: unknown): asserts value {
  if (!value) throw deny();
}
function jsonValue(value: unknown): unknown {
  return typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
}
function entryShape(value: unknown): ContinuationEntry | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).sort().join(',') !== 'digest,key,step,target') return null;
  const { step, target, key, digest } = record;
  if (typeof step !== 'string' || !STEP.test(step)) return null;
  if (typeof target !== 'string' || target.length < 1 || target.length > 128) return null;
  if (typeof key !== 'string' || key.length < 1 || key.length > 240) return null;
  if (typeof digest !== 'string' || !validContinuationDigest(digest)) return null;
  return { step, target, key, digest };
}
function entries(value: unknown, minimum = 1, maximum = 4): ContinuationEntry[] | null {
  const parsed = jsonValue(value);
  if (!Array.isArray(parsed) || parsed.length < minimum || parsed.length > maximum) return null;
  const allowlist: ContinuationEntry[] = [];
  for (const item of parsed) {
    const entry = entryShape(item);
    if (!entry) return null;
    allowlist.push(entry);
  }
  return allowlist;
}
function sameEntry(left: ContinuationEntry, right: ContinuationEntry): boolean {
  return (
    left.step === right.step && left.target === right.target && left.key === right.key && left.digest === right.digest
  );
}
function snapshotOf(route: number, row: StoredContinuation, allowlist: ContinuationEntry[]): ContinuationSnapshot {
  return {
    route,
    continuationId: row.continuationId,
    accountId: row.accountId,
    operationKey: row.operationKey,
    operationDigest: row.operationDigest,
    commandKeyPrefix: row.commandKeyPrefix,
    barrierReceiptId: row.barrierReceiptId,
    barrierTransactionId: row.barrierTransactionId,
    minimumAuthnEpoch: row.minimumAuthnEpoch,
    priorHandle: row.priorHandle,
    priorOperatorAccountId: row.priorOperatorAccountId,
    priorReservationId: row.priorReservationId,
    allowlist,
    createdAt: canonicalInstant(row.createdAt),
    committedExpiresAt: canonicalInstant(row.committedExpiresAt),
  };
}
function viewOf(keys: KeyRing, route: number, row: StoredContinuation): ContinuationView | null {
  const allowlist = entries(row.allowlist);
  if (!allowlist || row.digest !== committedContinuationDigest(snapshotOf(route, row, allowlist))) return null;
  const derived = entries(row.derivedAllowlist ?? [], 0, Infinity);
  if (!derived) return null;
  return {
    reference: seal(keys, COMMITTED_CONTINUATION_PURPOSE, {
      route,
      continuationId: row.continuationId,
      digest: row.digest,
    }),
    operationKey: row.operationKey,
    operationDigest: row.operationDigest,
    commandKeyPrefix: row.commandKeyPrefix,
    barrierReceiptId: row.barrierReceiptId,
    expiresAt: canonicalInstant(row.expiresAt),
    allowlist: [...allowlist, ...derived],
  };
}

export function isFenceContinuation(root: ContinuationSnapshot): boolean {
  return root.allowlist.some(
    (entry) =>
      ['operator-responsibility-page', 'operator-unfence-page'].includes(entry.step) && entry.target === root.accountId,
  );
}
export function isDeletionContinuation(root: ContinuationSnapshot): boolean {
  return root.allowlist.some((entry) => entry.step === 'erase-auth-owner' && entry.target === root.accountId);
}

/** Every effect checks an exact root entry and the stored expiry at its command's T.
 * The completion and the business receipt commit together; receipt replay writes neither twice. */
export async function recordCompletion(
  tx: CommandTransaction,
  located: { route: number; continuationId: string; digest: string },
  presented: ContinuationEntry,
  receiptId: string,
  receipt: LifecycleReceipt,
): Promise<{ continuationId: string; receiptId: string }> {
  return recordBoundCompletion(tx, located, presented, receiptId, receipt, false);
}

async function recordBoundCompletion(
  tx: CommandTransaction,
  located: { route: number; continuationId: string; digest: string },
  presented: ContinuationEntry,
  receiptId: string,
  receipt: LifecycleReceipt,
  permanentErasure: boolean,
): Promise<{ continuationId: string; receiptId: string }> {
  refused(presented.digest === continuationEntryDigest(presented));
  const row = await oneRow(() =>
    loadContinuation.run(tx, { route: located.route, continuation_id: located.continuationId }),
  );
  refused(row);
  const stored = row as StoredContinuation;
  const allowlist = entries(stored.allowlist);
  refused(allowlist);
  const snapshot = snapshotOf(located.route, stored, allowlist);
  refused(stored.digest === located.digest && stored.digest === committedContinuationDigest(snapshot));
  refused(
    allowlist.some((item) => sameEntry(item, presented)) ||
      (await readEntry.run(tx, {
        route: located.route,
        continuation_id: stored.continuationId,
        ...presented,
      })),
  );
  const at = canonicalInstant(authoritativeTimeValue(currentCommand(tx).time));
  if (permanentErasure) await requireErasureBarrier(tx, snapshot);
  else refused(Date.parse(canonicalInstant(stored.expiresAt)) > Date.parse(at));
  await completeContinuation.run(tx, {
    route: located.route,
    continuation_id: stored.continuationId,
    step: presented.step,
    target: presented.target,
    key: presented.key,
    digest: presented.digest,
    receipt_id: receiptId,
    receipt_key: receipt.key,
    receipt_digest: receipt.digest,
  });
  return { continuationId: stored.continuationId, receiptId };
}

/** Permanent erasure is a different, non-bearer authority. It applies ONLY to
 * the exact current deletion barrier; historical fences, foreign accounts and
 * ordinary expired approvals retain the public continuation's expiry checks.
 * The obligation, current account fence and immutable root are checked together.
 */
async function requireErasureBarrier(tx: Pick<CommandTransaction, 'query'>, root: ContinuationSnapshot): Promise<void> {
  refused(isDeletionContinuation(root));
  const row = await tx.query(
    `SELECT 1 FROM access.erasure e
     JOIN access.account a ON a.route=e.route AND a.account_id=e.account_id
     JOIN access.lifecycle_fence_receipt f ON f.route=a.route AND f.account_id=a.account_id
       AND f.receipt_id=a.fence_receipt_id
     WHERE e.route=$1 AND e.account_id=$2 AND a.state='deleted' AND a.authn_fenced
       AND f.receipt_id=$3 AND f.transaction_id=$4 AND f.minimum_authn_epoch=$5::bigint
       AND a.minimum_authn_epoch=f.minimum_authn_epoch`,
    [root.route, root.accountId, root.barrierReceiptId, root.barrierTransactionId, root.minimumAuthnEpoch],
  );
  refused(row.rowCount === 1);
}

/** Native local consumer, deliberately not an Auth completion or an erasure ACK.
 * Its input is an exact discovered root id. Nothing here copies the root into
 * DBOS, renews an approval, or infers consumption from authorization records.
 * Existing business commands execute under their ORIGINAL committed keys.
 */
export async function continueErasureDeletion(pool: Pool, continuationId: string, clock?: () => Date): Promise<void> {
  const discoveredRoute = routeOf(continuationId);
  refused(discoveredRoute !== null);
  const route: number = discoveredRoute;
  async function root(): Promise<ContinuationSnapshot> {
    return withConnection(pool, async (tx) => {
      const row = await oneRow(() => loadContinuation.run(tx, { route, continuation_id: continuationId }));
      refused(row);
      const stored = row as StoredContinuation;
      const allowlist = entries(stored.allowlist);
      refused(allowlist);
      const snapshot = snapshotOf(route, stored, allowlist);
      refused(stored.digest === committedContinuationDigest(snapshot));
      await requireErasureBarrier(tx, snapshot);
      return snapshot;
    });
  }
  const execute = lifecycleExecutor(pool, clock);
  const runner = createCommittedDeletionRunner({
    pool,
    ...(clock ? { clock } : {}),
    root,
    async live(snapshot) {
      await withConnection(pool, (tx) => requireErasureBarrier(tx, snapshot));
    },
    async authorizeStep(_reference, entry) {
      const snapshot = await root();
      return execute(
        {
          route,
          id: continuationId,
          kind: 'cleanup-continuation.recorded',
          history: { subject: snapshot.accountId, operator: snapshot.priorOperatorAccountId },
          key: `committed:${entry.key}`,
          input: { continuationId, step: entry.step, target: entry.target, key: entry.key, digest: entry.digest },
        },
        (tx, transactionId, receipt) =>
          recordBoundCompletion(
            tx,
            { route, continuationId, digest: committedContinuationDigest(snapshot) },
            entry,
            transactionId,
            receipt,
            true,
          ),
      );
    },
  });
  await runner.continueCommitted(continuationId);
}

export type CommittedContinuations = {
  /** Trusted kernel recovery port. Each iteration commits one bounded page. */
  continueCommitted(reference: string): Promise<void>;
  continueCommittedPage(
    reference: string,
    cursor?: string,
    previous?: string,
  ): Promise<{ next: string | null; pageKey: string }>;

  read(operationKey: string, accountId: string): Promise<ContinuationView | null>;
  authorizeStep(reference: string, entry: ContinuationEntry): Promise<{ continuationId: string; receiptId: string }>;
  renew(
    token: string,
    continuationId: string,
  ): Promise<{ continuationId: string; expiresAt: string; receiptId: string }>;
};

/** Trusted server port. Callers pass a sealed reference, never request JSON. */
export function createCommittedContinuations(config: {
  pool: Pool;
  access: Access;
  referenceKeys: KeyRing;
  clock?: () => Date;
  pageSize?: number;
}): CommittedContinuations {
  const clock = config.clock ?? accessClock(config.access);
  const execute = (frozenClock?: () => Date) => lifecycleExecutor(config.pool, frozenClock ?? clock);
  function unsealed(reference: string): { route: number; continuationId: string; digest: string } {
    const payload = unseal(config.referenceKeys, COMMITTED_CONTINUATION_PURPOSE, reference);
    refused(payload && typeof payload === 'object' && !Array.isArray(payload));
    const record = payload as Record<string, unknown>;
    refused(Object.keys(record).sort().join(',') === 'continuationId,digest,route');
    const { route, continuationId, digest } = record;
    refused(
      typeof route === 'number' &&
        Number.isInteger(route) &&
        typeof continuationId === 'string' &&
        routeOf(continuationId) === route &&
        typeof digest === 'string' &&
        validContinuationDigest(digest),
    );
    return { route, continuationId, digest };
  }
  async function loadRoot(reference: string): Promise<ContinuationSnapshot> {
    const located = unsealed(reference);
    const row = await withConnection(config.pool, (client) =>
      oneRow(() =>
        loadContinuation.run(client, {
          route: located.route,
          continuation_id: located.continuationId,
        }),
      ),
    );
    refused(row);
    const stored = row as StoredContinuation;
    const allowlist = entries(stored.allowlist);
    refused(allowlist);
    const snapshot = snapshotOf(located.route, stored, allowlist);
    refused(stored.digest === located.digest && stored.digest === committedContinuationDigest(snapshot));
    refused(Date.parse(canonicalInstant(stored.expiresAt)) > clock().getTime());
    return snapshot;
  }
  async function authorizeStep(reference: string, entry: ContinuationEntry) {
    let sealedReference: { route: number; continuationId: string; digest: string };
    try {
      sealedReference = unsealed(reference);
    } catch (error) {
      if (error instanceof ContinuationDeniedError) throw error;
      throw deny();
    }
    const presented = entryShape(entry);
    refused(presented && presented.digest === continuationEntryDigest(presented));
    const commandKey = `committed:${presented.key}`;
    refused(commandKey.length <= 240);
    // Core receipt replay skips the body, so expiry also guards admission to replay.
    const snapshot = await loadRoot(reference);
    try {
      const outcome = await execute()(
        {
          route: sealedReference.route,
          id: sealedReference.continuationId,
          kind: 'cleanup-continuation.recorded',
          history: { subject: snapshot.accountId, operator: snapshot.priorOperatorAccountId },
          key: commandKey,
          input: {
            continuationId: sealedReference.continuationId,
            step: presented.step,
            target: presented.target,
            key: presented.key,
            digest: presented.digest,
          },
        },
        (tx, transactionId, receipt) => recordCompletion(tx, sealedReference, presented, transactionId, receipt),
      );
      return outcome.value;
    } catch (error) {
      if (error instanceof ContinuationDeniedError) throw error;
      if (error instanceof IdempotencyConflictError) throw deny();
      throw error;
    }
  }
  const fenceWork = createOperatorFenceRunner({
    pool: config.pool,
    referenceKeys: config.referenceKeys,
    clock,
    ...(config.pageSize === undefined ? {} : { pageSize: config.pageSize }),
    async root(reference) {
      const snapshot = await loadRoot(reference);
      refused(isFenceContinuation(snapshot));
      return snapshot;
    },
    async record(tx, root, entry, receiptId, receipt) {
      await recordCompletion(
        tx,
        { route: root.route, continuationId: root.continuationId, digest: committedContinuationDigest(root) },
        entry,
        receiptId,
        receipt,
      );
    },
  });
  const deletionWork = createCommittedDeletionRunner({
    pool: config.pool,
    clock,
    async root(reference) {
      const snapshot = await loadRoot(reference);
      refused(isDeletionContinuation(snapshot));
      return snapshot;
    },
    authorizeStep,
    async live(root) {
      const row = await withConnection(config.pool, (client) =>
        oneRow(() => loadContinuation.run(client, { route: root.route, continuation_id: root.continuationId })),
      );
      refused(row && Date.parse(canonicalInstant((row as StoredContinuation).expiresAt)) > clock().getTime());
    },
  });
  return {
    async continueCommitted(reference) {
      const root = await loadRoot(reference);
      if (isFenceContinuation(root)) return fenceWork.continueCommitted(reference);
      refused(isDeletionContinuation(root));
      return deletionWork.continueCommitted(reference);
    },
    continueCommittedPage: fenceWork.page,
    async read(operationKey, accountId) {
      const route = routeOf(accountId);
      if (route === null || typeof operationKey !== 'string' || operationKey.length < 1 || operationKey.length > 128)
        return null;
      const row = await withConnection(config.pool, async (client) => {
        await client.query('BEGIN READ ONLY');
        try {
          const result = await oneRow(() => readContinuation.run(client, { route, operation_key: operationKey }));
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      });
      return row ? viewOf(config.referenceKeys, route, row as StoredContinuation) : null;
    },
    authorizeStep,
    async renew(token, continuationId) {
      const route = routeOf(continuationId);
      if (route === null) throw new GrantDeniedError();
      const at = clock();
      if (!Number.isFinite(at.getTime())) throw new GrantDeniedError();
      const frozen = () => new Date(at.getTime());
      const deadline = deadlineFor(COMMITTED_CONTINUATION_RESUME_BUDGET_MS);
      const context: AccessContext = { pool: config.pool, deadline };
      let actor: AccountActor;
      try {
        actor = await config.access.authenticate(token, context);
      } catch (error) {
        throwAccessUnavailable(error, context.deadline);
        throw new GrantDeniedError();
      }
      const authorization = resourceAuthorization({
        access: config.access,
        actor,
        action: 'account:renew_cleanup',
        anchor: {
          resource: PLATFORM_RESOURCE,
          async validate(client) {
            const global = await globalRead.run(client, {
              route: PLATFORM_RESOURCE.route,
              resource_id: PLATFORM_RESOURCE.id,
            });
            return global?.global === true;
          },
        },
        context: { pool: config.pool, deadline, partition: partitionOf(route) },
      });
      const iso = at.toISOString();
      try {
        const outcome = await execute(frozen)(
          {
            route,
            id: continuationId,
            kind: 'cleanup-continuation.renewed',
            history: async (tx) => {
              const root = await oneRow(() => loadContinuation.run(tx, { route, continuation_id: continuationId }));
              if (!root) throw new GrantDeniedError();
              return { subject: root.accountId, operator: root.priorOperatorAccountId };
            },
            key: `renew:${continuationId}:${iso}`,
            input: { continuationId, at: iso },
            actor,
            deadline,
            authorization,
          },
          async (tx) => {
            const authoritative = canonicalInstant(authoritativeTimeValue(currentCommand(tx).time));
            const expiresAt = new Date(Date.parse(authoritative) + COMMITTED_CONTINUATION_TTL_MS).toISOString();
            const renewed = await oneRow(() =>
              renewContinuation.run(tx, { route, continuation_id: continuationId, expires_at: expiresAt }),
            );
            if (!renewed) throw new GrantDeniedError();
            const storedExpiry = canonicalInstant((renewed as { expiresAt: unknown }).expiresAt);
            const receiptId = derivedId(CONTINUATION_NAMESPACE, `${continuationId}:renew:${storedExpiry}`, route);
            return { continuationId, expiresAt: storedExpiry, receiptId };
          },
        );
        return outcome.value;
      } catch (error) {
        if (error instanceof GrantDeniedError || error instanceof IdempotencyConflictError)
          throw new GrantDeniedError();
        throw error;
      }
    },
  };
}
