import { memoizedValue } from '../memoized.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeReceiptKeyCandidates } from '../command/receipt-key.ts';
import { HANDLE_LOOKUP_PATTERN, isClaimHandle, isReservedHandle } from './handle-policy.ts';
import { PLATFORM_RESOURCE } from './bootstrap-governance.ts';
import { tryAccessApplication } from './adapters/bind.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessClock } from './access-clock.ts';
import { workflowApprovalBinding } from './workflow-approvals.ts';
import tombstoneOperator from './workflow-approvals-tombstone-operator.sql';
import { AccessUnavailableError, throwAccessUnavailable } from './unavailable.ts';
import { LifecycleDeniedError, lifecycleExecutor } from './lifecycle-20261025094010-command.ts';
import { LIFECYCLE_ID_NAMESPACE as ID_NAMESPACE, fenceReceiptId } from './lifecycle-history.ts';
export { LifecycleDeniedError } from './lifecycle-20261025094010-command.ts';
import { handleRoute } from './handle-route.ts';
import type { Pool, PoolClient } from 'pg';
import {
  authoritativeTimeValue,
  currentCommand,
  type CommandAttempt,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import { withBoundedReadConnection, withConnection } from '../database/pool.ts';
import {
  accessCommandAuthorization,
  type Access,
  type AccountActor,
  type AccessClient,
  type ActionCatalogue,
} from '../request/access.ts';
import { anchorRoute, derivedId, partitionOf, routeOf } from '../route/route.ts';
import type { PermissionContext } from './permission.ts';
import { readAccount } from './account-data.ts';
import { accountProfileAuthorityAnchor } from './account-viewer-actions.ts';
import { accessCheckout, accessNativeWork } from './work.ts';
import accountRead from './lifecycle-account.sql';
import handleRead from './lifecycle-handle-read.sql';
import handleReserve from './lifecycle-handle-reserve.sql';
import handleChange from './lifecycle-handle-change.sql';
import handleExpire from './lifecycle-handle-expire.sql';
import expiryOwner from './lifecycle-handle-expiry-owner.sql';
import accountCreate from './lifecycle-create.sql';
import grantsInsert from './lifecycle-default-grants.sql';
import activateStatement from './lifecycle-activate.sql';
import updateStatement from './lifecycle-update.sql';
import coordinationInsert from './lifecycle-coordination.sql';
import membershipEvidence from './membership-inverse-20261025093747-evidence.sql';
import terminalizeMembership from './lifecycle-20261025093747-terminalize.sql';
import { createMembershipInverseCommands } from './membership-inverse.ts';
import holdsRead from './lifecycle-holds.sql';
import membershipChange from './lifecycle-membership.sql';
import memberInsert from './lifecycle-member-insert.sql';
import ownersRead from './lifecycle-owners.sql';
import organizationClose from './organization-close-create.sql';
import membershipTime from './lifecycle-membership-time.sql';
import fenceStatement from './lifecycle-fence.sql';
import erasureInsert from './lifecycle-erasure.sql';
import { ERASURE_PARTICIPANT_VERSION } from './contract/erasure.ts';
import authBarrier from './auth-barriers-advance.sql';
import openingRead from './auth-barriers-opening-read.sql';
import fenceRead from './lifecycle-fence-read.sql';
import fenceClear from './lifecycle-fence-clear.sql';
import barrierReceiptRead from './auth-barriers-receipt-read.sql';
import emailFenceRead from './auth-barriers-email-fence-read.sql';
import emailCurrent from './auth-barriers-email-current.sql';
import handleHold from './lifecycle-handle-hold.sql';
import handlePublish from './lifecycle-handle-publish.sql';
import operationRead from './lifecycle-handle-operation-read.sql';
import operationCancel from './lifecycle-handle-cancel.sql';
import operationComplete from './lifecycle-handle-complete.sql';
import transitionChange from './lifecycle-handle-transition-change.sql';
import transitionRelease from './lifecycle-handle-transition-release.sql';
import registrationClaim from './lifecycle-registration-claim.sql';
import expiryInsert from './lifecycle-registration-expiry.sql';
import expiryRead from './lifecycle-registration-expiry-read.sql';
import registrationRelease from './lifecycle-registration-release.sql';
import effectRead from './lifecycle-handle-effect-read.sql';
import bootstrapOwner from './lifecycle-handle-bootstrap-owner.sql';
import {
  insertDeletionContinuation,
  validateContinuationBinding,
  type ContinuationBinding,
} from './continuation-binding.ts';

/** Authoritative application-clock policy: registration lasts 30 minutes and
 * former handles forward for 30 days but retain their allocation forever.
 * Neither clock nor timestamps come from JSON. Coordination holds have NO
 * expiry: only a durable workflow may resolve them.
 */
export function OrganizationCloseBlockedError() {
  return memoizedValue(
    OrganizationCloseBlockedError,
    () =>
      class OrganizationCloseBlockedError extends LifecycleDeniedError {
        constructor(readonly blocker: { purpose: string; relatedAccountId: string }) {
          super();
          this.message = `Organization close blocked by ${blocker.purpose}: ${blocker.relatedAccountId}`;
        }
      },
  );
}
export type OrganizationCloseBlockedError = InstanceType<ReturnType<typeof OrganizationCloseBlockedError>>;
export const REGISTRATION_TTL_MS = 30 * 60 * 1000;
export const HANDLE_REDIRECT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const HANDLE_CHANGE_LIMIT = 5;
export const HANDLE_CHANGE_WINDOW_MS = HANDLE_REDIRECT_TTL_MS;
export const LIFECYCLE_ACTIONS: ActionCatalogue = new Map([
  ['account:read', { anonymous: false }],
  ['account:update', { anonymous: false }],
  ['account:delete', { anonymous: false, replay: 'self-account-read' }],
  ['account:manage', { anonymous: false }],
  ['account:assign_reserved_handle', { anonymous: false }],
  ['organization:create', { anonymous: false }],
  ['organization:membership', { anonymous: false }],
]);
const ACTOR_ACTIONS = ['account:update', 'account:delete'];
const ORGANIZATION_ACTIONS = [...ACTOR_ACTIONS, 'organization:membership', 'account:manage', 'access:grant'];
const handleReservationId = (transactionId: string, route: number) =>
  derivedId(ID_NAMESPACE, `${transactionId}:handle`, route);

function requireAllowed(value: unknown): asserts value {
  if (!value) throw new LifecycleDeniedError();
}
function accountRoute(accountId: string): number {
  const route = routeOf(accountId);
  requireAllowed(route !== null);
  return route;
}
export function normalizeHandle(handle: string): string {
  requireAllowed(isClaimHandle(handle));
  return handle.toLowerCase();
}
export function normalizeLookupHandle(handle: string): string {
  requireAllowed(typeof handle === 'string' && HANDLE_LOOKUP_PATTERN.test(handle));
  return handle.toLowerCase();
}
function normalized(handle: string): string {
  return normalizeHandle(handle);
}
function iso(clock: () => Date): string {
  const at = clock();
  requireAllowed(Number.isFinite(at.getTime()));
  return at.toISOString();
}
function affected(result: unknown): boolean {
  return Array.isArray(result) ? result.length > 0 : result != null;
}
function epoch(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}
type Boundary = { pool: Pool; clock?: () => Date };
// The principal every internal lifecycle command receipts under, and the purpose-scoped key that
// identifies one Auth barrier in it. Both read and write sides derive the key here.
const SERVICE_PRINCIPAL_ID = '00000000-0000-8000-8000-000000000001';
const barrierKey = (purpose: AuthenticationBarrierCommand['purpose'], key: string) => `${purpose}:${key}`;
export type AuthenticationBarrierReceipt = {
  accountId: string;
  purpose: AuthenticationBarrierCommand['purpose'];
  operationKey: string;
  receiptId: string;
  minimumAuthnEpoch: number;
};
export type LifecycleRequest = Omit<PermissionContext, 'pool'> & { actor: AccountActor };
type LifecycleReadBoundary = Pick<LifecycleRequest, 'deadline' | 'work'>;
export type LifecycleCommand = { accountId: string; key: string };
export type EmailChangeManagement = {
  prepare(attempt: CommandAttempt): Promise<object>;
  authorize(tx: AccessClient, attempt: CommandAttempt, proof: object): Promise<void>;
};
export type AuthenticationBarrierCommand = LifecycleCommand & {
  purpose: 'consent-reduction' | 'recovery' | 'email-change';
  expectedMinimumAuthnEpoch: number;
  proofReference: string;
  proofDigest: string;
  proofExpiresAt: string;
  /** The operator opening of the session that reduces an automated account's consent. */
  openingReceiptId?: string;
};
/** Whether the human of an operator opening still manages the operator: decided with the shared permission
 * evaluator on the opening's recorded principal, before the account lock at the attempt's T, then checked
 * again under the lock. The barrier holds no formula of its own.
 */
export type OpeningManagement = {
  prepare(
    attempt: CommandAttempt,
    opening: { operatorAccountId: string; subjectAccountId: string; action: string; principal: AccountActor },
  ): Promise<object>;
  authorize(tx: AccessClient, attempt: CommandAttempt, proof: object): Promise<void>;
};
export type HandleTransition = LifecycleCommand & {
  handle: string;
  reservationId: string;
  operationId: string;
  expectedHandle: string | null;
};

function transitionInput(input: HandleTransition): HandleTransition {
  accountRoute(input.accountId);
  requireAllowed(
    typeof input.operationId === 'string' && input.operationId.length > 0 && input.operationId.length <= 256,
  );
  requireAllowed(typeof input.reservationId === 'string');
  const handle = normalized(input.handle);
  const expectedHandle = input.expectedHandle === null ? null : normalizeLookupHandle(input.expectedHandle);
  requireAllowed(handle !== expectedHandle);
  return {
    accountId: input.accountId,
    key: input.key,
    handle,
    expectedHandle,
    operationId: input.operationId,
    reservationId: input.reservationId,
  };
}
const transitionParameters = (input: HandleTransition) => ({
  route: accountRoute(input.accountId),
  account_id: input.accountId,
  handle: input.handle,
  reservation_id: input.reservationId,
  operation_id: input.operationId,
  expected_handle: input.expectedHandle ?? '',
});
function uncertainLifecycleQueryError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return true;
  const details = error as { code?: unknown; severity?: unknown };
  return !(typeof details.code === 'string' && /^[0-9A-Z]{5}$/.test(details.code) && details.severity === 'ERROR');
}

function withLifecycleReadConnection<T>(
  pool: Pool,
  boundary: LifecycleReadBoundary | undefined,
  read: (client: PoolClient) => Promise<T>,
): Promise<T> {
  if (!boundary) return withConnection(pool, read);
  return accessCheckout(boundary.work, () =>
    withBoundedReadConnection(pool, boundary.deadline, read, {
      deadlineError: () => new AccessUnavailableError('deadline'),
      isUncertainError: uncertainLifecycleQueryError,
    }),
  );
}

async function readClaim(pool: Pool, handle: string, boundary?: LifecycleReadBoundary) {
  return withLifecycleReadConnection(pool, boundary, (client) =>
    handleRead.run(client, { route: handleRoute(handle), handle }),
  );
}
async function readOperation(pool: Pool, input: HandleTransition) {
  return withConnection(pool, (client) =>
    operationRead.run(client, {
      route: accountRoute(input.accountId),
      account_id: input.accountId,
      operation_id: input.operationId,
    }),
  );
}
function matchesOperation(operation: Awaited<ReturnType<typeof readOperation>>, input: HandleTransition) {
  return (
    operation &&
    operation.handle === input.handle &&
    operation.reservationId === input.reservationId &&
    operation.expectedHandle === input.expectedHandle
  );
}
async function publicationEvidence(pool: Pool, input: HandleTransition, boundary?: LifecycleReadBoundary) {
  // Every separately anchored read ends before checkout of the account anchor.
  const claim = await readClaim(pool, input.handle, boundary);
  const old = input.expectedHandle === null ? null : await readClaim(pool, input.expectedHandle, boundary);
  return { claim, old };
}
async function publishHandle(
  tx: CommandTransaction,
  input: HandleTransition,
  evidence: Awaited<ReturnType<typeof publicationEvidence>>,
  transactionId: string,
) {
  const { claim, old } = evidence;
  requireAllowed(
    claim?.state === 'pending' &&
      claim.accountId === input.accountId &&
      claim.reservationId === input.reservationId &&
      claim.operationId === input.operationId &&
      claim.expectedHandle === input.expectedHandle,
  );
  requireAllowed(
    input.expectedHandle === null ||
      (old?.state === 'active' && old.accountId === input.accountId && old.reservationId),
  );
  requireAllowed(
    affected(
      await handlePublish.run(tx, {
        ...transitionParameters(input),
        old_reservation_id: old?.reservationId ?? '',
        at: authoritativeTimeValue(currentCommand(tx).time),
        handle_change_limit: HANDLE_CHANGE_LIMIT,
        handle_change_window_ms: HANDLE_CHANGE_WINDOW_MS,
        transaction_id: transactionId,
      }),
    ),
  );
  return {
    accountId: input.accountId,
    handle: input.handle,
    operationId: input.operationId,
    ...(isReservedHandle(input.handle) ? { reservedHandleException: true } : {}),
  };
}
/** Exact resulting floor is a decimal string, preserving PostgreSQL bigint.
 * receiptId, accountId and this floor identify the Auth invalidation barrier.
 * kind and priorOperatorAccountId are deliberately retained nonsecret facts.
 */
export type LifecycleFenceReceipt = {
  receiptId: string;
  accountId: string;
  minimumAuthnEpoch: string;
  kind: string;
  priorOperatorAccountId: string | null;
};
type PreparedOpening = { row: NonNullable<Awaited<ReturnType<typeof openingRead.run>>>; proof: object };
type TransactionAccount = NonNullable<Awaited<ReturnType<typeof accountRead.run>>>;
async function locked(tx: AccessClient, accountId: string): Promise<TransactionAccount> {
  const account = await accountRead.run(tx, { route: accountRoute(accountId), account_id: accountId });
  requireAllowed(account);
  return account;
}
/** Lock every account before any coordinated write. Route then id order matches
 * suspension's single-account lock, so the transactions cannot deadlock.
 */
async function lockAccounts(tx: AccessClient, ids: readonly string[]): Promise<Map<string, TransactionAccount>> {
  const ordered = [...new Set(ids)].sort((left, right) => {
    const delta = accountRoute(left) - accountRoute(right);
    return delta === 0 ? (left < right ? -1 : left > right ? 1 : 0) : delta;
  });
  const rows = new Map<string, TransactionAccount>();
  for (const id of ordered) rows.set(id, await locked(tx, id));
  return rows;
}
async function memberReservation(
  pool: Pool,
  accountId: string,
  organizationId: string,
  reservationId: string,
  boundary?: LifecycleReadBoundary,
) {
  requireAllowed(accountRoute(reservationId) === accountRoute(accountId));
  const input = {
    route: accountRoute(accountId),
    account_id: accountId,
    group_id: organizationId,
    reservation_id: reservationId,
  };
  return withLifecycleReadConnection(pool, boundary, async (client) => {
    // This is an independent actor-anchor read before organization checkout.
    // Holds never expire and prevent subsequent deletion/automation on that actor.
    return accessNativeWork(boundary?.work, 'membership', input, { groups: 1 }, () =>
      membershipEvidence.run(client, input),
    );
  });
}
async function grants(
  tx: AccessClient,
  accountId: string,
  subjectId: string,
  role: string,
  transactionId: string,
  actions: string[],
) {
  return grantsInsert.run(tx, {
    route: accountRoute(accountId),
    account_id: accountId,
    subject_id: subjectId,
    role,
    transaction_id: transactionId,
    actions,
  });
}
async function membership(
  tx: CommandTransaction,
  organizationId: string,
  memberId: string,
  reservationId: string,
  role: 'owner' | 'member' | null,
  transactionId: string,
) {
  // Closure and insertion share the command's authoritative time. Native writes
  // admit one ongoing interval; a future scheduling API needs bounded admission
  // or a separately anchored workflow for its actual future interval changes.
  const input = {
    route: accountRoute(organizationId),
    organization_id: organizationId,
    member_id: memberId,
    reservation_id: reservationId,
    removed: role === null,
    at: authoritativeTimeValue(currentCommand(tx).time),
    transaction_id: transactionId,
  };
  requireAllowed(affected(await membershipChange.run(tx, input)));
  if (role !== null) await memberInsert.run(tx, { ...input, role });
}
async function fence(
  tx: AccessClient,
  account: TransactionAccount,
  tombstone: boolean,
  transactionId: string,
): Promise<LifecycleFenceReceipt> {
  const route = accountRoute(account.accountId);
  const receiptId = fenceReceiptId(transactionId, route);
  const kind = tombstone ? 'tombstone' : 'fence';
  const priorOperatorAccountId = tombstone ? account.operatorAccountId : null;
  const rows = await fenceStatement.run(tx, {
    at: authoritativeTimeValue(currentCommand(tx).time),
    route,
    account_id: account.accountId,
    receipt_id: receiptId,
    tombstone,
    kind,
    prior_operator_id: priorOperatorAccountId ?? '',
    transaction_id: transactionId,
  });
  requireAllowed(rows[0]);
  return {
    receiptId,
    accountId: account.accountId,
    minimumAuthnEpoch: rows[0].minimumAuthnEpoch,
    kind,
    priorOperatorAccountId,
  };
}

export type ProvisioningEvidence = {
  accountId: string;
  registrationId: string;
  authIdentityId: string;
  authnEpoch: number;
};
export type RecoveryEvidence = {
  accountId: string;
  receiptId: string;
  minimumAuthnEpoch: string;
  authnEpoch: number;
  establishmentId: string;
  /** Expiring sources must supply their original expiry (native Auth always does). */
  expiresAt?: string;
};

/** INTERNAL SERVICE CAPABILITY for the later registration/fencing coordinator.
 * Mount neither this factory nor its inputs as public HTTP commands. Evidence
 * resolvers validate trusted coordinator records. Recovery may point-read the
 * Auth-owned witness before checkout, never while holding the account anchor.
 * An unrecognized/serialized proof resolves to null. No public trusted flag exists.
 * There is deliberately no multi-anchor workflow or operator transfer in this API.
 *
 * Coordinator brief: every mutation returns the kernel CommandOutcome, including
 * value, partition/epoch/position, transactionId and replayed. Await COMMIT before
 * Auth revocation/erasure. raiseFence and public tombstone return an independently
 * readable LifecycleFenceReceipt; replay keeps its exact ID and floor and emits
 * no additional event. Only tombstone returns the former operator, for release
 * AFTER tombstoning and Auth erasure. Holds remain unresolved in this layer.
 *
 * Registration steps: registrationTarget(key) -> account ID; reserveHandle ->
 * {handle, accountId, reservationId, expiresAt}; createPending ->
 * {accountId, registrationId, expiresAt}; activate -> {accountId}; claimHandle ->
 * {handle, accountId}. Each step is separately anchored and separately replayable.
 * The coordinator must complete the handle barrier before exposing registration
 * as completed: after provisioning, claimHandle accepts that verified evidence
 * while the account is pending, then activate commits the account separately.
 * A provisioning resolver returns only successfully committed Auth provisioning evidence for the same immutable account and reservation.
 *
 * Membership steps: reserveCoordination returns {accountId, relatedAccountId,
 * purpose, reservationId} on the human's anchor; createOrganization consumes its
 * owner hold and returns {accountId, ownerAccountId}. Public setMembership consumes
 * the member's hold and returns {organizationId, memberAccountId, reservationId,
 * role}. Removal permanently closes that reservation on the organization anchor;
 * it does not release the human's responsibility on another anchor.
 *
 * Recovery: clearFence requires resolver-verified new establishment evidence
 * bound to accountId, receiptId and the exact minimumAuthnEpoch/authnEpoch.
 * It returns {accountId, receiptId, minimumAuthnEpoch}; the floor never
 * decreases. Old proofs cannot clear a later fence, including the same account.
 */
export function createLifecycleInternals(
  config: Boundary & {
    routeKey: Uint8Array;
    access?: Access;
    provisioningEvidence: (evidence: unknown) => Promise<ProvisioningEvidence | null>;
    recoveryEvidence: (evidence: unknown) => Promise<RecoveryEvidence | null>;
  },
) {
  const { pool } = config;
  const clock = config.clock ?? (() => new Date());
  const execute = lifecycleExecutor(pool, config.clock);
  const routeKey = new Uint8Array(config.routeKey);
  const inverse = createMembershipInverseCommands({
    ...config,
    releaseCommandKind: 'membership-coordination-released',
  });
  /** One anchored read: this exact fence receipt exists for the account and floor, committed by the
   * barrier command of this purpose and operation key. A replaced or foreign receipt id is not found.
   */
  async function confirmBarrier(value: AuthenticationBarrierReceipt): Promise<boolean> {
    const input = { ...value };
    const route = accountRoute(input.accountId);
    requireAllowed(
      ['consent-reduction', 'recovery', 'email-change'].includes(input.purpose) &&
        typeof input.operationKey === 'string' &&
        input.operationKey.length > 0 &&
        input.operationKey.length <= 128 &&
        epoch(input.minimumAuthnEpoch) &&
        input.minimumAuthnEpoch <= 2147483647 &&
        routeOf(input.receiptId) === route,
    );
    const row = await withConnection(pool, (client) =>
      barrierReceiptRead.run(client, {
        route,
        partition_no: partitionOf(route),
        service_id: SERVICE_PRINCIPAL_ID,
        receipt_keys: nativeReceiptKeyCandidates(
          pool,
          'access.authentication-floor-advanced',
          SERVICE_PRINCIPAL_ID,
          `${route}:${barrierKey(input.purpose, input.operationKey)}`,
        ),
        account_id: input.accountId,
        receipt_id: input.receiptId,
        minimum_authn_epoch: String(input.minimumAuthnEpoch),
      }),
    );
    return !!row;
  }
  return {
    /** Stable route AND identity: the coordinator's durable registration key is
     * namespaced independently from handle spelling. Keep routeKey stable. */
    registrationTarget(key: string) {
      requireAllowed(typeof key === 'string' && key.length > 0 && key.length <= 256);
      const route = anchorRoute(routeKey, `access.registration:${key}`);
      return derivedId(ID_NAMESPACE, `registration:${key}`, route);
    },
    /** Indefinite purpose/account/reservation/operation-bound publication hold.
     * Only the trusted coordinator owns this capability. Cancellation first
     * commits a permanent account-local terminal slot before releasing it. */
    async holdHandle(value: HandleTransition) {
      const input = transitionInput(value);
      const route = handleRoute(input.handle);
      return execute(
        { route, id: input.handle, kind: 'handle-held', history: { subject: input.accountId }, key: input.key, input },
        async (tx, transactionId) => {
          requireAllowed(
            affected(
              await handleHold.run(tx, {
                ...transitionParameters(input),
                route,
                at: authoritativeTimeValue(currentCommand(tx).time),
                transaction_id: transactionId,
              }),
            ),
          );
          return {
            accountId: input.accountId,
            handle: input.handle,
            reservationId: input.reservationId,
            operationId: input.operationId,
          };
        },
      );
    },
    /** Narrow bootstrap capability: the durable initial owner's existing
     * reservation is required, and only the first organization handle is set. */
    async bootstrapOrganizationHandle(
      value: HandleTransition & { ownerAccountId: string; ownerReservationId: string },
    ) {
      const input = transitionInput(value);
      requireAllowed(input.expectedHandle === null);
      const ownerAccountId = value.ownerAccountId;
      const ownerReservationId = value.ownerReservationId;
      const owner = await memberReservation(pool, ownerAccountId, input.accountId, ownerReservationId);
      const evidence = await publicationEvidence(pool, input);
      return execute(
        {
          route: accountRoute(input.accountId),
          id: input.accountId,
          kind: 'organization-handle-published',
          history: { subject: input.accountId, owner: ownerAccountId },
          key: input.key,
          input: { ...input, ownerAccountId, ownerReservationId },
        },
        async (tx, transactionId) => {
          const account = await locked(tx, input.accountId);
          requireAllowed(owner && account.kind === 'organization');
          requireAllowed(
            await bootstrapOwner.run(tx, {
              route: accountRoute(input.accountId),
              organization_id: input.accountId,
              owner_id: ownerAccountId,
              reservation_id: ownerReservationId,
              at: authoritativeTimeValue(currentCommand(tx).time),
            }),
          );
          return publishHandle(tx, input, evidence, transactionId);
        },
      );
    },
    async finalizeHandleTransition(value: HandleTransition) {
      const input = transitionInput(value);
      const operation = await readOperation(pool, input);
      const route = handleRoute(input.handle);
      return execute(
        {
          route,
          id: input.handle,
          kind: 'transition-handle-claimed',
          history: { subject: input.accountId },
          key: input.key,
          input,
        },
        async (tx, transactionId) => {
          requireAllowed(matchesOperation(operation, input) && operation!.state !== 'cancelled');
          requireAllowed(
            affected(
              await transitionChange.run(tx, {
                route,
                handle: input.handle,
                account_id: input.accountId,
                reservation_id: input.reservationId,
                operation_id: input.operationId,
                state: 'active',
                reserved_until: '',
                transaction_id: transactionId,
              }),
            ),
          );
          return { accountId: input.accountId, handle: input.handle };
        },
      );
    },
    async redirectTransitionHandle(value: HandleTransition) {
      const input = transitionInput(value);
      requireAllowed(input.expectedHandle !== null);
      const operation = await readOperation(pool, input);
      const route = handleRoute(input.expectedHandle);
      return execute(
        {
          route,
          id: input.expectedHandle,
          kind: 'transition-handle-redirected',
          history: { subject: input.accountId },
          key: input.key,
          input,
        },
        async (tx, transactionId) => {
          requireAllowed(
            matchesOperation(operation, input) && operation!.state !== 'cancelled' && operation!.oldReservationId,
          );
          const reservedUntil = new Date(
            Date.parse(authoritativeTimeValue(currentCommand(tx).time)) + HANDLE_REDIRECT_TTL_MS,
          ).toISOString();
          requireAllowed(
            affected(
              await transitionChange.run(tx, {
                route,
                handle: input.expectedHandle!,
                account_id: input.accountId,
                reservation_id: operation!.oldReservationId!,
                operation_id: input.operationId,
                state: 'reserved',
                reserved_until: reservedUntil,
                transaction_id: transactionId,
              }),
            ),
          );
          return { accountId: input.accountId, handle: input.expectedHandle, reservedUntil };
        },
      );
    },
    async completeHandleTransition(value: HandleTransition) {
      const input = transitionInput(value);
      const operation = await readOperation(pool, input);
      const claimed = await withConnection(pool, (client) =>
        effectRead.run(client, {
          route: handleRoute(input.handle),
          handle: input.handle,
          account_id: input.accountId,
          reservation_id: input.reservationId,
          operation_id: input.operationId,
          effect: 'active',
        }),
      );
      const redirected =
        input.expectedHandle === null || !operation?.oldReservationId
          ? null
          : await withConnection(pool, (client) =>
              effectRead.run(client, {
                route: handleRoute(input.expectedHandle!),
                handle: input.expectedHandle!,
                account_id: input.accountId,
                reservation_id: operation.oldReservationId!,
                operation_id: input.operationId,
                effect: 'reserved',
              }),
            );
      return execute(
        {
          route: accountRoute(input.accountId),
          id: input.accountId,
          kind: 'handle-transition-completed',
          history: { subject: input.accountId },
          key: input.key,
          input,
        },
        async (tx, transactionId) => {
          await locked(tx, input.accountId);
          requireAllowed(matchesOperation(operation, input));
          requireAllowed(claimed && (input.expectedHandle === null || redirected));
          requireAllowed(
            affected(
              await operationComplete.run(tx, { ...transitionParameters(input), transaction_id: transactionId }),
            ),
          );
          return { accountId: input.accountId, handle: input.handle };
        },
      );
    },
    async cancelHandleTransition(value: HandleTransition) {
      const input = transitionInput(value);
      return execute(
        {
          route: accountRoute(input.accountId),
          id: input.accountId,
          kind: 'handle-transition-cancelled',
          history: { subject: input.accountId },
          key: input.key,
          input,
        },
        async (tx, transactionId) => {
          await locked(tx, input.accountId);
          requireAllowed(
            affected(await operationCancel.run(tx, { ...transitionParameters(input), transaction_id: transactionId })),
          );
          return { accountId: input.accountId, operationId: input.operationId };
        },
      );
    },
    async releaseHandleTransition(value: HandleTransition) {
      const input = transitionInput(value);
      const operation = await readOperation(pool, input);
      const route = handleRoute(input.handle);
      return execute(
        {
          route,
          id: input.handle,
          kind: 'handle-transition-released',
          history: { subject: input.accountId },
          key: input.key,
          input,
        },
        async (tx, transactionId) => {
          requireAllowed(matchesOperation(operation, input) && operation!.state === 'cancelled');
          requireAllowed(
            affected(
              await transitionRelease.run(tx, {
                ...transitionParameters(input),
                route,
                transaction_id: transactionId,
              }),
            ),
          );
          return { accountId: input.accountId, handle: input.handle };
        },
      );
    },
    async expireRegistration(input: LifecycleCommand & { handle: string; reservationId: string }) {
      input = { ...input, handle: normalizeLookupHandle(input.handle) };
      const route = accountRoute(input.accountId);
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'registration-expired',
          history: async (tx) => ({
            subject: input.accountId,
            operator: (await locked(tx, input.accountId)).operatorAccountId,
          }),
          key: input.key,
          input,
        },
        async (tx, transactionId) => {
          const account = await locked(tx, input.accountId);
          requireAllowed(
            account.state === 'pending' &&
              account.registrationId === input.reservationId &&
              account.handle === input.handle &&
              account.expiresAt &&
              Date.parse(account.expiresAt) <= Date.parse(authoritativeTimeValue(currentCommand(tx).time)),
          );
          const receipt = await fence(tx, account, true, transactionId);
          const expiry = await expiryInsert.run(tx, {
            route,
            account_id: input.accountId,
            reservation_id: input.reservationId,
            handle: input.handle,
            transaction_id: transactionId,
          });
          requireAllowed(affected(expiry));
          return receipt;
        },
      );
    },
    async releaseExpiredRegistrationHandle(input: LifecycleCommand & { handle: string; reservationId: string }) {
      input = { ...input, handle: normalizeLookupHandle(input.handle) };
      const route = handleRoute(input.handle);
      const ownerRoute = accountRoute(input.accountId);
      const proof =
        routeOf(input.reservationId) === route && input.reservationId[14] === '8'
          ? await withConnection(pool, (client) =>
              expiryRead.run(client, {
                route: ownerRoute,
                account_id: input.accountId,
                reservation_id: input.reservationId,
              }),
            )
          : null;
      return execute(
        {
          route,
          id: input.handle,
          kind: 'registration-handle-released',
          history: { subject: input.accountId },
          key: input.key,
          input,
        },
        async (tx) => {
          // Only the committed expiry of this signup can authorize retirement.
          // Receipt replay precedes this body. Every new key must spend the same
          // handle-home slot, even if another claim already owns the spelling.
          requireAllowed(
            proof?.handle === input.handle && proof.receiptId === fenceReceiptId(proof.transactionId, ownerRoute),
          );
          requireAllowed(
            affected(
              await registrationRelease.run(tx, {
                route,
                handle: input.handle,
                account_id: input.accountId,
                reservation_id: input.reservationId,
              }),
            ),
          );
          return { accountId: input.accountId, handle: input.handle };
        },
      );
    },
    async reserveHandle(input: { handle: string; accountId: string; key: string }, request?: LifecycleRequest) {
      input = { ...input };
      const handle = normalized(input.handle);
      accountRoute(input.accountId);
      const route = handleRoute(handle);
      const existing = await readClaim(pool, handle);
      if (existing?.accountId === input.accountId && (existing.state === 'reserved' || existing.formerUntil !== null)) {
        const owner = await withConnection(pool, (client) =>
          accountRead.run(client, { route: accountRoute(input.accountId), account_id: input.accountId }),
        );
        requireAllowed(owner?.state === 'active' && !owner.fenced);
      }
      const exception = isReservedHandle(handle);
      const context = request && snapshotRequest(request);
      let authorization: CommandAuthorization | undefined;
      if (exception) {
        requireAllowed(config.access && context);
        const access = config.access;
        const authorities = await Promise.all([
          accessCommandAuthorization(
            access,
            context.actor,
            'account:assign_reserved_handle',
            PLATFORM_RESOURCE,
            { ...context, pool },
            () => new LifecycleDeniedError(),
          ),
          ...(context.actor.accountId === input.accountId
            ? []
            : [
                accessCommandAuthorization(
                  access,
                  context.actor,
                  'account:manage',
                  { route: accountRoute(input.accountId), id: input.accountId },
                  { ...context, pool },
                  () => new LifecycleDeniedError(),
                ),
              ]),
        ]);
        authorization = {
          action: 'account:assign_reserved_handle',
          resource: PLATFORM_RESOURCE,
          denied: () => new LifecycleDeniedError(),
          prepare: (attempt) => Promise.all(authorities.map((authority) => authority.prepare!(attempt))),
          async authorize(tx, attempt, evidence) {
            for (const [index, authority] of authorities.entries()) {
              requireAllowed((await authority.authorize(tx, attempt, (evidence as unknown[])[index])) === 'execute');
            }
            return 'execute';
          },
          async finalize(tx) {
            for (const authority of authorities) requireAllowed(await authority.check(tx));
          },
        };
      }
      return execute(
        {
          route,
          id: handle,
          kind: 'handle-reserved',
          history: { subject: input.accountId },
          key: input.key,
          input: { handle, accountId: input.accountId },
          ...(authorization ? { actor: context!.actor, deadline: context!.deadline, authorization } : {}),
        },
        async (tx, transactionId) => {
          const at = authoritativeTimeValue(currentCommand(tx).time);
          const expiresAt = new Date(Date.parse(at) + REGISTRATION_TTL_MS).toISOString();
          const reservationId = handleReservationId(transactionId, route);
          requireAllowed(
            affected(
              await handleReserve.run(tx, {
                route,
                handle,
                account_id: input.accountId,
                expires_at: expiresAt,
                reservation_id: reservationId,
                transaction_id: transactionId,
                at,
              }),
            ),
          );
          return {
            handle,
            accountId: input.accountId,
            reservationId,
            expiresAt,
            ...(exception ? { reservedHandleException: true } : {}),
          };
        },
      );
    },
    async createPending(input: LifecycleCommand & { handle: string; reservationId: string }) {
      input = { ...input };
      const handle = normalized(input.handle);
      const route = accountRoute(input.accountId);
      const claimRoute = handleRoute(handle);
      const claim = await withConnection(pool, (client) =>
        registrationClaim.run(client, { route: claimRoute, handle }),
      );
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'actor-pending',
          history: { subject: input.accountId },
          key: input.key,
          input: { handle, reservationId: input.reservationId },
        },
        async (tx, transactionId) => {
          // Verify issuance while the pending claim still carries the reserve
          // transaction. Its exact reservation and deadline follow the account.
          requireAllowed(
            claim?.accountId === input.accountId &&
              claim.reservationId === input.reservationId &&
              claim.transactionId &&
              handleReservationId(claim.transactionId, claimRoute) === input.reservationId &&
              claim.expiresAt &&
              Date.parse(claim.expiresAt) > Date.parse(authoritativeTimeValue(currentCommand(tx).time)),
          );
          const pending = await accountCreate.run(tx, {
            route,
            account_id: input.accountId,
            kind: 'actor',
            state: 'pending',
            handle,
            registration_id: input.reservationId,
            expires_at: claim.expiresAt,
            transaction_id: transactionId,
          });
          requireAllowed(affected(pending));
          await grants(tx, input.accountId, input.accountId, '', transactionId, ACTOR_ACTIONS);
          return {
            accountId: input.accountId,
            registrationId: input.reservationId,
            expiresAt: new Date(claim.expiresAt).toISOString(),
          };
        },
      );
    },
    async activate(input: LifecycleCommand & { evidence: unknown }) {
      input = { ...input };
      const route = accountRoute(input.accountId);
      const proof = await resolveEvidence(config.provisioningEvidence, input.evidence);
      requireAllowed(
        proof &&
          proof.accountId === input.accountId &&
          proof.authIdentityId === input.accountId &&
          epoch(proof.authnEpoch),
      );
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'actor-activated',
          history: { subject: input.accountId },
          key: input.key,
          input: proof,
        },
        async (tx, transactionId) => {
          const changed = await activateStatement.run(tx, {
            route,
            account_id: input.accountId,
            registration_id: proof.registrationId,
            authn_epoch: proof.authnEpoch,
            at: authoritativeTimeValue(currentCommand(tx).time),
            transaction_id: transactionId,
          });
          requireAllowed(affected(changed));
          await grants(tx, input.accountId, input.accountId, '', transactionId, [
            'account:read',
            'account:manage',
            'media:create',
          ]);
          return { accountId: input.accountId };
        },
      );
    },
    /** Deployment-only upgrade, one supplied account per batch on its own anchor.
     * Resume with the same account/key after interruption; receipts retain the
     * result. Supply only accounts needing the upgrade, never enumerate in a
     * request path. Existing read history, including expired ranges, is final:
     * the initializer skips that identity/action rather than widening validity.
     * This installs no principal grant and never changes authentication state.
     */
    async installSelfReadGrant(input: LifecycleCommand) {
      input = { ...input };
      const route = accountRoute(input.accountId);
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'self-read-installed',
          history: { subject: input.accountId },
          key: input.key,
          input: {},
        },
        async (tx, transactionId) => {
          const account = await locked(tx, input.accountId);
          requireAllowed(account.kind === 'actor' && account.state === 'active' && !account.fenced);
          const changed = await grants(tx, input.accountId, input.accountId, '', transactionId, ['account:read']);
          return { accountId: input.accountId, installed: changed.length };
        },
      );
    },
    async claimHandle(input: LifecycleCommand & { handle: string; reservationId: string; evidence?: unknown }) {
      input = { ...input };
      const handle = normalized(input.handle);
      const route = handleRoute(handle);
      const account = await withConnection(pool, (client) =>
        accountRead.run(client, { route: accountRoute(input.accountId), account_id: input.accountId }),
      );
      const proof =
        input.evidence === undefined ? null : await resolveEvidence(config.provisioningEvidence, input.evidence);
      return execute(
        {
          route,
          id: handle,
          kind: 'handle-claimed',
          history: { subject: input.accountId },
          key: input.key,
          input: { handle, accountId: input.accountId, reservationId: input.reservationId, proof },
        },
        async (tx, transactionId) => {
          // The coordinator can finish the handle barrier after successful Auth
          // provisioning but BEFORE account activation, without an expiry gap.
          const provisionedPending =
            account?.state === 'pending' &&
            proof &&
            proof.accountId === input.accountId &&
            proof.authIdentityId === input.accountId &&
            proof.registrationId === input.reservationId &&
            account.registrationId === input.reservationId &&
            epoch(proof.authnEpoch) &&
            BigInt(proof.authnEpoch) >= BigInt(account.minimumAuthnEpoch);
          requireAllowed(
            account &&
              !account.fenced &&
              account.handle === handle &&
              (account.state === 'active' || provisionedPending),
          );
          requireAllowed(
            affected(
              await handleChange.run(tx, {
                route,
                handle,
                account_id: input.accountId,
                state: 'active',
                reservation_id: input.reservationId,
                reserved_until: '',
                at: authoritativeTimeValue(currentCommand(tx).time),
                transaction_id: transactionId,
              }),
            ),
          );
          return {
            handle,
            accountId: input.accountId,
            ...(isReservedHandle(handle) ? { reservedHandleException: true } : {}),
          };
        },
      );
    },
    async redirectHandle(input: LifecycleCommand & { handle: string }) {
      input = { ...input };
      const handle = normalizeLookupHandle(input.handle);
      const route = handleRoute(handle);
      return execute(
        {
          route,
          id: handle,
          kind: 'handle-redirected',
          history: { subject: input.accountId },
          key: input.key,
          input: { handle, accountId: input.accountId },
        },
        async (tx, transactionId) => {
          const at = authoritativeTimeValue(currentCommand(tx).time);
          const reservedUntil = new Date(Date.parse(at) + HANDLE_REDIRECT_TTL_MS).toISOString();
          requireAllowed(
            affected(
              await handleChange.run(tx, {
                route,
                handle,
                account_id: input.accountId,
                state: 'reserved',
                reservation_id: '',
                reserved_until: reservedUntil,
                at,
                transaction_id: transactionId,
              }),
            ),
          );
          return { handle, accountId: input.accountId, reservedUntil };
        },
      );
    },
    async expireHandle(input: { handle: string; key: string }) {
      input = { ...input };
      const handle = normalizeLookupHandle(input.handle);
      const route = handleRoute(handle);
      return execute(
        {
          route,
          id: handle,
          kind: 'handle-expired',
          history: async (tx) => {
            const claim = await expiryOwner.run(tx, { route, handle });
            requireAllowed(claim?.accountId);
            return { subject: claim.accountId };
          },
          key: input.key,
          input: { handle },
        },
        async (tx, transactionId) => {
          requireAllowed(
            affected(
              await handleExpire.run(tx, {
                route,
                handle,
                at: authoritativeTimeValue(currentCommand(tx).time),
                transaction_id: transactionId,
              }),
            ),
          );
          return { handle, released: true };
        },
      );
    },
    async resolveHandle(value: string) {
      const handle = normalizeLookupHandle(value);
      const claim = await withConnection(pool, (client) =>
        handleRead.run(client, { route: handleRoute(handle), handle }),
      );
      if (!claim || claim.accountId === null || claim.state === 'retired') return null;
      const at = Date.parse(iso(clock));
      const forwards = claim.formerUntil !== null && Date.parse(claim.formerUntil) > at;
      if (claim.state === 'pending' && Date.parse(claim.expiresAt!) <= at) return null;
      if (claim.state === 'pending' && claim.formerUntil === null)
        return { accountId: claim.accountId, redirect: false };
      const account = await withConnection(pool, (client) =>
        accountRead.run(client, { route: accountRoute(claim.accountId), account_id: claim.accountId }),
      );
      if (!account || account.state === 'deleted') return null;
      if (claim.state === 'active') return { accountId: claim.accountId, redirect: false };
      if (claim.state === 'pending' && account.state === 'active' && account.handle === handle)
        return { accountId: claim.accountId, redirect: false };
      if (forwards && account.state === 'active' && account.handle)
        return { accountId: claim.accountId, redirect: true };
      return null;
    },
    /** Release the exact member hold and inverse together, after independently
     * reading immutable organization-local terminal evidence. */
    async releaseMembershipCoordination(input: {
      organizationId: string;
      memberAccountId: string;
      reservationId: string;
      key: string;
    }) {
      input = { ...input };
      const outcome = await inverse.release({
        accountId: input.memberAccountId,
        principal: { kind: 'organization', id: input.organizationId },
        reservationId: input.reservationId,
        key: input.key,
      });
      return {
        ...outcome,
        value: {
          organizationId: input.organizationId,
          memberAccountId: input.memberAccountId,
          reservationId: input.reservationId,
        },
      };
    },
    /** Actor/operator-anchor hold, separate from organization mutation. Holds
     * remain until the durable workflow releases them using terminal proof.
     */
    async reserveCoordination(
      input: LifecycleCommand & { relatedAccountId: string; purpose: 'membership' | 'operator' },
    ) {
      input = { ...input };
      const route = accountRoute(input.accountId);
      accountRoute(input.relatedAccountId);
      requireAllowed(input.purpose === 'membership' || input.purpose === 'operator');
      requireAllowed(input.accountId !== input.relatedAccountId);
      if (input.purpose === 'membership') {
        const outcome = await inverse.reserve({
          accountId: input.accountId,
          principal: { kind: 'organization', id: input.relatedAccountId },
          key: input.key,
        });
        return {
          ...outcome,
          value: {
            accountId: input.accountId,
            relatedAccountId: input.relatedAccountId,
            purpose: input.purpose,
            reservationId: outcome.value.reservationId,
          },
        };
      }
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'coordination-reserved',
          history: { subject: input.relatedAccountId, operator: input.accountId },
          key: input.key,
          input: { relatedAccountId: input.relatedAccountId, purpose: input.purpose },
        },
        async (tx, transactionId) => {
          const account = await locked(tx, input.accountId);
          requireAllowed(
            account.state === 'active' &&
              !account.fenced &&
              account.operatorAccountId === null &&
              input.purpose === 'operator',
          );
          const reservationId = derivedId(ID_NAMESPACE, `${transactionId}:coordination`, route);
          await coordinationInsert.run(tx, {
            route,
            account_id: input.accountId,
            reservation_id: reservationId,
            related_account_id: input.relatedAccountId,
            purpose: input.purpose,
            transaction_id: transactionId,
          });
          return {
            accountId: input.accountId,
            relatedAccountId: input.relatedAccountId,
            purpose: input.purpose,
            reservationId,
          };
        },
      );
    },
    /** Abort an unpublished organization reservation on its authoritative anchor.
     * A committed terminal slot permanently prevents delayed publication. Active
     * memberships must first use public setMembership(role: null). No actor
     * connection is held here; the later inverse release reads this proof anew.
     */
    async terminalizeMembership(input: {
      organizationId: string;
      memberAccountId: string;
      reservationId: string;
      key: string;
    }) {
      input = { ...input };
      const route = accountRoute(input.organizationId);
      requireAllowed(accountRoute(input.reservationId) === accountRoute(input.memberAccountId));
      return execute(
        {
          route,
          id: input.organizationId,
          kind: 'membership-terminalized',
          history: { subject: input.organizationId, member: input.memberAccountId },
          key: input.key,
          input,
        },
        async (tx, transactionId) => {
          // An existing organization serializes with its own membership commands.
          // A failed organization creation may have no account row yet.
          await accountRead.run(tx, { route, account_id: input.organizationId });
          requireAllowed(
            affected(
              await terminalizeMembership.run(tx, {
                route,
                organization_id: input.organizationId,
                member_id: input.memberAccountId,
                reservation_id: input.reservationId,
                transaction_id: transactionId,
              }),
            ),
          );
          return { ...input, transactionId };
        },
      );
    },
    /** INTERNAL coordinator step: the owner's separately committed hold proves
     * eligibility; this one organization command creates identity, first owner
     * and authoritative owner-role grants atomically. Handle work is separate.
     */
    async createOrganization(input: {
      organizationId: string;
      ownerAccountId: string;
      ownerReservationId: string;
      key: string;
    }) {
      input = { ...input };
      const route = accountRoute(input.organizationId);
      const reservation = await memberReservation(
        pool,
        input.ownerAccountId,
        input.organizationId,
        input.ownerReservationId,
      );
      return execute(
        {
          route,
          id: input.organizationId,
          kind: 'organization-created',
          history: { subject: input.organizationId, owner: input.ownerAccountId },
          key: input.key,
          input,
        },
        async (tx, transactionId) => {
          // The owner's coordination row is on the owner anchor. Observe it again
          // under that row lock so a committed suspension fails closed.
          const owner = await locked(tx, input.ownerAccountId);
          requireAllowed(
            owner.kind === 'actor' &&
              owner.operatorAccountId === null &&
              owner.state === 'active' &&
              !owner.fenced &&
              reservation,
          );
          requireAllowed(
            await membershipEvidence.run(tx, {
              route: accountRoute(input.ownerAccountId),
              account_id: input.ownerAccountId,
              group_id: input.organizationId,
              reservation_id: input.ownerReservationId,
            }),
          );
          await accountCreate.run(tx, {
            route,
            account_id: input.organizationId,
            kind: 'organization',
            state: 'active',
            handle: '',
            registration_id: '',
            expires_at: '',
            transaction_id: transactionId,
          });
          await membership(
            tx,
            input.organizationId,
            input.ownerAccountId,
            input.ownerReservationId,
            'owner',
            transactionId,
          );
          await grants(tx, input.organizationId, input.organizationId, 'owner', transactionId, ORGANIZATION_ACTIONS);
          return { accountId: input.organizationId, ownerAccountId: input.ownerAccountId };
        },
      );
    },
    /** Trusted Auth composition only. Proof resolution happens at each native
     * attempt, including receipt replay; floor comparison holds the account lock.
     * A later floor can never authorize an earlier operation's receipt.
     */
    async advanceAuthenticationFloor(
      value: AuthenticationBarrierCommand,
      verifyAtAttempt: () => Promise<boolean>,
      management?: OpeningManagement,
      emailManagement?: EmailChangeManagement,
    ) {
      const input = { ...value };
      const route = accountRoute(input.accountId);
      requireAllowed(
        ['consent-reduction', 'recovery', 'email-change'].includes(input.purpose) &&
          epoch(input.expectedMinimumAuthnEpoch) &&
          input.expectedMinimumAuthnEpoch < 2147483647 &&
          /^[a-f0-9]{64}$/.test(input.proofReference) &&
          /^[a-f0-9]{64}$/.test(input.proofDigest) &&
          Number.isFinite(Date.parse(input.proofExpiresAt)) &&
          (input.openingReceiptId === undefined ||
            (input.purpose === 'consent-reduction' && routeOf(input.openingReceiptId) !== null)) &&
          typeof verifyAtAttempt === 'function',
      );
      const openingRow = (client: AccessClient) =>
        openingRead.run(client, {
          route,
          subject_id: input.accountId,
          receipt_id: input.openingReceiptId!,
          previous_floor: String(input.expectedMinimumAuthnEpoch),
        });
      let openingParties: { operator: string; human: string } | undefined;
      async function readOpening(attempt: CommandAttempt): Promise<PreparedOpening> {
        requireAllowed(management);
        const row = await openingRow(pool);
        requireAllowed(row && row.scopes.every((scope): scope is string => scope !== null));
        const proof = await management.prepare(attempt, {
          operatorAccountId: row.operatorId,
          subjectAccountId: input.accountId,
          action: row.action,
          principal: Object.freeze({
            kind: 'account',
            accountId: row.humanId,
            clientId: row.clientId,
            scopes: Object.freeze([...row.scopes]),
            requestedBy: row.requestedBy,
            authnEpoch: Number(row.humanEpoch),
          }),
        });
        return { row, proof };
      }
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'authentication-floor-advanced',
          history: async () => ({ subject: input.accountId, ...openingParties }),
          key: barrierKey(input.purpose, input.key),
          input,
          authorization: {
            action: 'authentication-floor-advance',
            resource: { route, id: input.accountId },
            async prepare(attempt) {
              const verified = await verifyAtAttempt();
              // The management decision precedes the account lock. An exact replay of a committed
              // advance never needs it, so a refusal here is only held until the lock shows the floor.
              const opening =
                input.openingReceiptId === undefined ? undefined : await readOpening(attempt).catch(() => undefined);
              let email: { proof: object } | { error: unknown } | undefined;
              if (input.purpose === 'email-change' && emailManagement) {
                try {
                  email = { proof: await emailManagement.prepare(attempt) };
                } catch (error) {
                  email = { error };
                }
              }
              return { verified, opening, email };
            },
            async authorize(
              tx,
              attempt,
              prepared: {
                verified: boolean;
                opening?: PreparedOpening;
                email?: { proof: object } | { error: unknown };
              },
            ) {
              openingParties = undefined;
              requireAllowed(prepared.verified === true);
              const { opening } = prepared;
              // Route then id order, the operator's account included, as every lock of the pair.
              const accounts = await lockAccounts(tx, [input.accountId, ...(opening ? [opening.row.operatorId] : [])]);
              const account = accounts.get(input.accountId)!;
              // Only a consent reduction reaches an automated account, and only through its opening.
              const automated = account.operatorAccountId !== null;
              requireAllowed(
                account.state === 'active' &&
                  account.kind === 'actor' &&
                  automated === (input.openingReceiptId !== undefined) &&
                  (input.purpose !== 'recovery' || !automated),
              );
              const floor = BigInt(account.minimumAuthnEpoch);
              requireAllowed(
                floor === BigInt(input.expectedMinimumAuthnEpoch) ||
                  floor === BigInt(input.expectedMinimumAuthnEpoch + 1),
              );
              // A committed email cutover owns its exact fence until Auth's CAS
              // completes. Neither a newly consumed recovery nor consent can
              // take its receipt or advance past it. Point read under account lock.
              const emailFence =
                account.receiptId &&
                (await emailFenceRead.run(tx, {
                  route,
                  account_id: input.accountId,
                  receipt_id: account.receiptId,
                }));
              requireAllowed(!account.fenced || !emailFence || input.purpose === 'email-change');
              if (floor !== BigInt(input.expectedMinimumAuthnEpoch)) {
                // Only email's already committed exact receipt can outlive its
                // admission expiry; runCommand still requires its original digest.
                requireAllowed(
                  input.purpose === 'email-change' ||
                    Date.parse(input.proofExpiresAt) > Date.parse(authoritativeTimeValue(attempt.time)),
                );
                if (input.purpose === 'email-change') requireAllowed(emailFence);
                return 'receipt-only';
              }
              requireAllowed(Date.parse(input.proofExpiresAt) > Date.parse(authoritativeTimeValue(attempt.time)));
              if (input.purpose === 'email-change') {
                requireAllowed(!automated && !account.fenced && emailManagement && prepared.email);
                if ('error' in prepared.email) throw prepared.email.error;
                await emailManagement.authorize(tx, attempt, prepared.email.proof);
              }
              if (automated) {
                requireAllowed(management && opening);
                const current = await openingRow(tx);
                requireAllowed(
                  current &&
                    account.operatorAccountId === current.operatorId &&
                    JSON.stringify(current) === JSON.stringify(opening.row),
                );
                await management.authorize(tx, attempt, opening.proof);
                openingParties = { operator: current.operatorId, human: current.humanId };
              }
              return 'execute';
            },
            denied: () => new LifecycleDeniedError(),
          },
        },
        async (tx, transactionId) => {
          const receipt = await authBarrier.run(tx, {
            route,
            account_id: input.accountId,
            receipt_id: fenceReceiptId(transactionId, route),
            transaction_id: transactionId,
            expected_floor: String(input.expectedMinimumAuthnEpoch),
            purpose: input.purpose,
          });
          requireAllowed(receipt);
          return receipt;
        },
      );
    },
    async confirmEmailChangeBarrier(value: AuthenticationBarrierReceipt): Promise<boolean> {
      const input = { ...value };
      requireAllowed(input.purpose === 'email-change');
      if (!(await confirmBarrier(input))) return false;
      return !!(await emailCurrent.run(pool, {
        route: accountRoute(input.accountId),
        account_id: input.accountId,
        receipt_id: input.receiptId,
        minimum_authn_epoch: String(input.minimumAuthnEpoch),
      }));
    },
    /** Auth's exact applied address CAS is resolved outside the account lock on
     * every attempt. This never establishes a session: the new address must sign in.
     */
    async completeEmailChangeBarrier(
      value: AuthenticationBarrierReceipt & { proofReference: string; proofDigest: string },
      verifyAtAttempt: () => Promise<boolean>,
    ) {
      const input = { ...value };
      const route = accountRoute(input.accountId);
      requireAllowed(
        input.purpose === 'email-change' &&
          /^[a-f0-9]{64}$/.test(input.proofReference) &&
          /^[a-f0-9]{64}$/.test(input.proofDigest) &&
          typeof verifyAtAttempt === 'function',
      );
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'authentication-established',
          history: { subject: input.accountId },
          key: `email-completion:${input.receiptId}`,
          input,
          authorization: {
            action: 'authentication-establish',
            resource: { route, id: input.accountId },
            async prepare() {
              return (await verifyAtAttempt()) && (await confirmBarrier(input));
            },
            async authorize(tx, _attempt, verified) {
              requireAllowed(verified === true);
              const account = await locked(tx, input.accountId);
              requireAllowed(
                account.state === 'active' &&
                  account.kind === 'actor' &&
                  account.operatorAccountId === null &&
                  account.receiptId === input.receiptId &&
                  account.minimumAuthnEpoch === String(input.minimumAuthnEpoch),
              );
              requireAllowed(
                await emailFenceRead.run(tx, {
                  route,
                  account_id: input.accountId,
                  receipt_id: input.receiptId,
                }),
              );
              return account.fenced ? 'execute' : 'receipt-only';
            },
            denied: () => new LifecycleDeniedError(),
          },
        },
        async (tx, transactionId) => {
          requireAllowed(
            affected(
              await fenceClear.run(tx, {
                route,
                account_id: input.accountId,
                receipt_id: input.receiptId,
                minimum_authn_epoch: String(input.minimumAuthnEpoch),
                authn_epoch: String(input.minimumAuthnEpoch),
                transaction_id: transactionId,
              }),
            ),
          );
          return {
            accountId: input.accountId,
            receiptId: input.receiptId,
            minimumAuthnEpoch: String(input.minimumAuthnEpoch),
          };
        },
      );
    },
    async raiseFence(input: LifecycleCommand) {
      input = { ...input };
      const route = accountRoute(input.accountId);
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'authentication-fenced',
          history: { subject: input.accountId },
          key: input.key,
          input: {},
        },
        async (tx, transactionId) => fence(tx, await locked(tx, input.accountId), false, transactionId),
      );
    },
    confirmBarrier,
    async readFenceReceipt(accountId: string, receiptId: string): Promise<LifecycleFenceReceipt | null> {
      return withConnection(pool, (client) =>
        fenceRead.run(client, { route: accountRoute(accountId), account_id: accountId, receipt_id: receiptId }),
      );
    },
    async readFenceState(accountId: string) {
      const account = await withConnection(pool, (client) =>
        accountRead.run(client, { route: accountRoute(accountId), account_id: accountId }),
      );
      return account
        ? { fenced: account.fenced, receiptId: account.receiptId, minimumAuthnEpoch: account.minimumAuthnEpoch }
        : null;
    },
    /** Trusted Auth composition only, after the consent reduction and its session revocation committed.
     * Clears the fence that exact consent barrier raised. A fence the barrier did not raise, or one a later floor
     * moved past, stays and the completion still commits; a recovery fence needs its establishment evidence.
     */
    async completeConsentBarrier(value: AuthenticationBarrierReceipt) {
      const input = { ...value };
      const route = accountRoute(input.accountId);
      requireAllowed(input.purpose === 'consent-reduction');
      const minimum = String(input.minimumAuthnEpoch);
      const confirm = () => confirmBarrier(input);
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'authentication-established',
          history: { subject: input.accountId },
          key: `consent-completion:${input.receiptId}`,
          input: { accountId: input.accountId, receiptId: input.receiptId, minimumAuthnEpoch: minimum },
          authorization: {
            action: 'authentication-establish',
            resource: { route, id: input.accountId },
            prepare: confirm,
            async authorize(tx, _attempt, verified) {
              requireAllowed(verified === true);
              const account = await locked(tx, input.accountId);
              requireAllowed(account.state === 'active' && account.kind === 'actor');
              return 'execute';
            },
            denied: () => new LifecycleDeniedError(),
          },
        },
        async (tx, transactionId) => {
          await fenceClear.run(tx, {
            route,
            account_id: input.accountId,
            receipt_id: input.receiptId,
            minimum_authn_epoch: minimum,
            authn_epoch: minimum,
            transaction_id: transactionId,
          });
          return { accountId: input.accountId, receiptId: input.receiptId, minimumAuthnEpoch: minimum };
        },
      );
    },
    async clearFence(input: LifecycleCommand & { evidence: unknown }) {
      input = { ...input };
      const route = accountRoute(input.accountId);
      const proof = await resolveEvidence(config.recoveryEvidence, input.evidence);
      requireAllowed(
        proof &&
          proof.accountId === input.accountId &&
          proof.establishmentId &&
          proof.receiptId &&
          epoch(proof.authnEpoch) &&
          /^[1-9][0-9]*$/.test(proof.minimumAuthnEpoch) &&
          BigInt(proof.authnEpoch) === BigInt(proof.minimumAuthnEpoch),
      );
      // Snapshot every field in the digest. Each native attempt must resolve
      // this same immutable witness again, with no account connection held.
      const binding = JSON.stringify(proof);
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'authentication-established',
          history: { subject: input.accountId },
          key: input.key,
          input: proof,
          authorization: {
            action: 'authentication-establish',
            resource: { route, id: input.accountId },
            async prepare() {
              const current = await resolveEvidence(config.recoveryEvidence, input.evidence);
              return current !== null && JSON.stringify(current) === binding;
            },
            async authorize(tx, attempt, verified) {
              requireAllowed(
                verified === true &&
                  (proof.expiresAt === undefined ||
                    Date.parse(proof.expiresAt) > Date.parse(authoritativeTimeValue(attempt.time))),
              );
              const account = await locked(tx, input.accountId);
              requireAllowed(
                account.state === 'active' &&
                  account.kind === 'actor' &&
                  account.operatorAccountId === null &&
                  account.receiptId === proof.receiptId &&
                  account.minimumAuthnEpoch === proof.minimumAuthnEpoch,
              );
              const receipt = await fenceRead.run(tx, {
                route,
                account_id: input.accountId,
                receipt_id: proof.receiptId,
              });
              requireAllowed(
                receipt &&
                  receipt.accountId === proof.accountId &&
                  receipt.receiptId === proof.receiptId &&
                  receipt.minimumAuthnEpoch === proof.minimumAuthnEpoch &&
                  receipt.kind === 'fence' &&
                  receipt.priorOperatorAccountId === null,
              );
              // An unfenced account can only retrieve this exact command's
              // receipt. A missing/mismatched receipt cannot execute an effect.
              return account.fenced ? 'execute' : 'receipt-only';
            },
            denied: () => new LifecycleDeniedError(),
          },
        },
        async (tx, transactionId) => {
          requireAllowed(
            affected(
              await fenceClear.run(tx, {
                route,
                account_id: input.accountId,
                receipt_id: proof.receiptId,
                minimum_authn_epoch: proof.minimumAuthnEpoch,
                authn_epoch: proof.authnEpoch,
                transaction_id: transactionId,
              }),
            ),
          );
          return { accountId: input.accountId, receiptId: proof.receiptId, minimumAuthnEpoch: proof.minimumAuthnEpoch };
        },
      );
    },
  };
}

/** Public command inputs carry NO actor/client/scope overrides. The first
 * parameter is verified kernel request context. Access prepares on every attempt before
 * checkout and the resource check executes on each real runCommand attempt.
 */
export function createLifecycleCommands(config: Boundary & { access: Access }) {
  const { pool, access } = config;
  const execute = lifecycleExecutor(pool, config.clock ?? accessClock(access));
  async function authorize(context: LifecycleRequest, action: string, accountId: string) {
    return accessCommandAuthorization(
      access,
      context.actor,
      action,
      { route: accountRoute(accountId), id: accountId },
      { ...context, pool },
      () => new LifecycleDeniedError(),
    );
  }
  return {
    async transitionAccountHandle(context: LifecycleRequest, value: HandleTransition) {
      const input = transitionInput(value);
      context = snapshotRequest(context);
      const evidence = await publicationEvidence(pool, input, context);
      const authorization = await authorize(context, 'account:update', input.accountId);
      return execute(
        {
          route: accountRoute(input.accountId),
          id: input.accountId,
          kind: 'account-handle-published',
          history: { subject: input.accountId },
          key: input.key,
          input,
          actor: context.actor,
          deadline: context.deadline,
          authorization,
        },
        async (tx, transactionId) => {
          await locked(tx, input.accountId);
          requireAllowed(await authorization.check(tx));
          const result = await publishHandle(tx, input, evidence, transactionId);
          requireAllowed(await authorization.check(tx));
          return result;
        },
      );
    },
    async updateAccount(context: LifecycleRequest, input: LifecycleCommand & { patch: unknown }) {
      input = { ...input };
      context = snapshotRequest(context);
      const route = accountRoute(input.accountId);
      const patch = validatePatch(input.patch);
      const subject = await withLifecycleReadConnection(pool, context, (client) =>
        readAccount(client, route, input.accountId, context.work),
      );
      const anchor = accountProfileAuthorityAnchor(subject, input.accountId);
      const authorization = await authorize(context, anchor.action, anchor.id);
      const allowed = authorization.check;
      let displayNameChanged = false;
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'account-updated',
          history: { subject: input.accountId, operator: subject?.operatorAccountId ?? null },
          key: input.key,
          input: { patch },
          additionalEvents: () =>
            displayNameChanged
              ? [
                  {
                    type: 'com.rezics.access.account-display-name-changed.v1',
                    subject: input.accountId,
                    data: { accountId: input.accountId },
                  },
                ]
              : [],
          actor: context.actor,
          deadline: context.deadline,
          authorization,
        },
        async (tx, transactionId) => {
          // A command retry must base its event on this transaction's locked row.
          displayNameChanged = false;
          const account = await locked(tx, input.accountId);
          displayNameChanged =
            Object.hasOwn(patch, 'displayName') && account.displayName !== (patch.displayName as string | null);
          requireAllowed(account.kind === subject?.kind && account.operatorAccountId === subject.operatorAccountId);
          requireAllowed(await allowed(tx));
          if (Object.hasOwn(patch, 'speakersListed') && account.kind !== 'organization')
            throw new ProblemError('invalid_request');
          if (
            typeof patch.avatar === 'string' &&
            !(await tryAccessApplication()?.claimAvatar({
              client: tx,
              mediaId: patch.avatar,
              accountId: input.accountId,
            }))
          )
            throw new ProblemError('invalid_request');
          requireAllowed(
            affected(
              await updateStatement.run(tx, {
                route,
                account_id: input.accountId,
                patch: jsonParameter(patch),
                transaction_id: transactionId,
              }),
            ),
          );
          requireAllowed(await allowed(tx));
          return { accountId: input.accountId };
        },
      );
    },
    async setMembership(
      context: LifecycleRequest,
      input: {
        organizationId: string;
        memberAccountId: string;
        reservationId: string;
        role: 'owner' | 'member' | null;
        key: string;
      },
    ) {
      input = { ...input };
      context = snapshotRequest(context);
      const route = accountRoute(input.organizationId);
      requireAllowed(input.role === 'owner' || input.role === 'member' || input.role === null);
      const reservation = await memberReservation(
        pool,
        input.memberAccountId,
        input.organizationId,
        input.reservationId,
        context,
      );
      const authorization = await authorize(context, 'organization:membership', input.organizationId);
      const allowed = authorization.check;
      return execute(
        {
          route,
          id: input.organizationId,
          kind: 'membership-changed',
          history: {
            subject: input.organizationId,
            member: input.memberAccountId,
            ...(input.role === 'owner' ? { owner: input.memberAccountId } : {}),
          },
          key: input.key,
          input,
          actor: context.actor,
          deadline: context.deadline,
          authorization,
        },
        async (tx, transactionId) => {
          const rows = await lockAccounts(tx, [input.organizationId, input.memberAccountId]);
          const org = rows.get(input.organizationId);
          const member = rows.get(input.memberAccountId);
          requireAllowed(await allowed(tx));
          requireAllowed(org?.kind === 'organization' && org.state === 'active' && !org.fenced && reservation);
          requireAllowed(member?.state === 'active');
          requireAllowed(
            await membershipEvidence.run(tx, {
              route: accountRoute(input.memberAccountId),
              account_id: input.memberAccountId,
              group_id: input.organizationId,
              reservation_id: input.reservationId,
            }),
          );
          // Keep the single command time for history, but never check owners
          // before a membership change already committed under this org lock.
          const guard = await membershipTime.run(tx, {
            route,
            organization_id: input.organizationId,
            at: authoritativeTimeValue(currentCommand(tx).time),
          });
          requireAllowed(guard?.at);
          const owners = await ownersRead.run(tx, {
            route,
            organization_id: input.organizationId,
            member_id: input.memberAccountId,
            at: guard.at,
          });
          requireAllowed(
            owners && owners.owners > 0 && (input.role === 'owner' || owners.target === 0 || owners.owners > 1),
          );
          await membership(
            tx,
            input.organizationId,
            input.memberAccountId,
            input.reservationId,
            input.role,
            transactionId,
          );
          requireAllowed(await allowed(tx));
          return {
            organizationId: input.organizationId,
            memberAccountId: input.memberAccountId,
            reservationId: input.reservationId,
            role: input.role,
          };
        },
      );
    },
    async tombstone(context: LifecycleRequest, input: LifecycleCommand & { continuation?: ContinuationBinding }) {
      const approval = workflowApprovalBinding(context);
      input = { ...input };
      context = snapshotRequest(context);
      const continuation = input.continuation;
      if (continuation) validateContinuationBinding(continuation);
      const route = accountRoute(input.accountId);
      // An automated account is deleted by the managers of its current operator, read here and
      // fixed again under the account lock. Only the account itself holds its own delete action.
      const subject =
        context.actor.kind === 'account' && context.actor.accountId !== input.accountId
          ? await withLifecycleReadConnection(pool, context, (client) =>
              readAccount(client, route, input.accountId, context.work),
            )
          : null;
      const replayOperator =
        subject?.kind === 'actor' && subject.state === 'deleted'
          ? await withLifecycleReadConnection(pool, context, (client) =>
              tombstoneOperator.run(client, {
                route,
                account_id: input.accountId,
                approval_route: route,
                approval_id: null,
                partition_no: partitionOf(route),
                actor_id: context.actor.accountId,
                idempotency_keys: nativeReceiptKeyCandidates(
                  pool,
                  'access.account-tombstoned',
                  context.actor.accountId,
                  `${route}:${input.key}`,
                ),
              }),
            )
          : null;
      const operatorId =
        subject?.kind === 'actor' && subject.state === 'active'
          ? subject.operatorAccountId
          : (replayOperator?.priorOperatorAccountId ?? null);
      const organization =
        subject?.kind === 'organization' &&
        (
          await withLifecycleReadConnection(pool, context, (client) => {
            const ownersInput = {
              route,
              organization_id: input.accountId,
              member_id: context.actor.accountId,
              at: iso(config.clock ?? accessClock(access)),
            };
            return accessNativeWork(context.work, 'membership', ownersInput, { groups: 1 }, () =>
              ownersRead.run(client, ownersInput),
            );
          })
        )?.owners !== 0;
      const authorization =
        operatorId || organization
          ? await authorize(context, 'account:manage', operatorId ?? input.accountId)
          : await authorize(context, 'account:delete', input.accountId);
      const allowed = authorization.check;
      return execute(
        {
          route,
          id: input.accountId,
          kind: 'account-tombstoned',
          history: {
            subject: input.accountId,
            operator: operatorId,
            ...(organization ? { owner: context.actor.accountId } : {}),
          },
          additionalEvents: () =>
            subject?.kind === 'organization'
              ? [
                  {
                    type: 'com.rezics.access.account-updated.v1',
                    subject: input.accountId,
                    data: { accountId: input.accountId },
                  },
                ]
              : [],
          key: input.key,
          input: continuation
            ? {
                operationKey: continuation.operationKey,
                operationDigest: continuation.operationDigest,
                commandKeyPrefix: continuation.commandKeyPrefix,
              }
            : {},
          actor: context.actor,
          deadline: context.deadline,
          authorization,
        },
        async (tx, transactionId) => {
          const account = await locked(tx, input.accountId);
          requireAllowed(operatorId === null || account.operatorAccountId === operatorId);
          requireAllowed(await allowed(tx));
          requireAllowed(account.state === 'active');
          const holds = await holdsRead.run(tx, { route, account_id: input.accountId });
          if (account.kind === 'organization' && holds?.held && holds.purpose && holds.relatedAccountId)
            throw new (OrganizationCloseBlockedError())({
              purpose: holds.purpose,
              relatedAccountId: holds.relatedAccountId,
            });
          requireAllowed(holds && !holds.held);
          if (account.kind === 'organization') {
            const owners = await ownersRead.run(tx, {
              route,
              organization_id: input.accountId,
              member_id: context.actor.accountId,
              at: authoritativeTimeValue(currentCommand(tx).time),
            });
            // Existing zero-owner deletion remains available through account:delete.
            requireAllowed(owners && (organization ? owners.target === 1 : owners.owners === 0));
          }
          const priorHandle = account.handle;
          const priorOperatorAccountId = account.operatorAccountId;
          const priorReservationId = account.operatorReservationId;
          const receipt = await fence(tx, account, true, transactionId);
          await erasureInsert.run(tx, {
            route,
            account_id: account.accountId,
            version: ERASURE_PARTICIPANT_VERSION,
            at: authoritativeTimeValue(currentCommand(tx).time),
          });
          if (account.kind === 'organization') {
            await organizationClose.run(tx, {
              route,
              organization_id: input.accountId,
              receipt_id: receipt.receiptId,
              handle: priorHandle,
              handle_key: continuation
                ? `${continuation.commandKeyPrefix}:redirect-deleted-handle`
                : `organization-close:${input.accountId}:handle`,
            });
          }
          if (continuation) {
            await insertDeletionContinuation(tx, {
              accountId: account.accountId,
              handle: priorHandle,
              operatorAccountId: priorOperatorAccountId,
              reservationId: priorReservationId,
              binding: {
                ...continuation,
                ...(approval ? { approvalExpiresAt: approval.expiresAt } : {}),
              },
              barrierReceiptId: receipt.receiptId,
              minimumAuthnEpoch: receipt.minimumAuthnEpoch,
              transactionId,
            });
          }
          requireAllowed(await allowed(tx));
          return receipt;
        },
      );
    },
  };
}

function validatePatch(value: unknown): Record<string, unknown> {
  requireAllowed(value && typeof value === 'object' && !Array.isArray(value));
  const patch = value as Record<string, unknown>;
  requireAllowed(Object.keys(patch).length > 0);
  for (const [key, field] of Object.entries(patch)) {
    if (['displayName', 'avatarUrl', 'biography'].includes(key))
      requireAllowed(field === null || (typeof field === 'string' && field.length <= 4096));
    else if (key === 'avatar') {
      if (field !== null && (typeof field !== 'string' || routeOf(field) === null))
        throw new ProblemError('invalid_request');
    } else if (key === 'publicViews') {
      requireAllowed(field && typeof field === 'object' && !Array.isArray(field));
      for (const [view, enabled] of Object.entries(field))
        requireAllowed(['posts', 'reviews', 'collections', 'realms'].includes(view) && typeof enabled === 'boolean');
    } else if (key === 'speakersListed') requireAllowed(typeof field === 'boolean');
    else if (key === 'links') {
      requireAllowed(Array.isArray(field) && field.length <= 5);
      for (const link of field) {
        requireAllowed(link && typeof link === 'object' && !Array.isArray(link));
        requireAllowed(Object.keys(link).length === 2 && Object.hasOwn(link, 'label') && Object.hasOwn(link, 'url'));
        requireAllowed(typeof link.label === 'string' && link.label.length >= 1 && Array.from(link.label).length <= 64);
        requireAllowed(typeof link.url === 'string' && Array.from(link.url).length <= 2048);
        requireAllowed(/^https:\/\/[^/@\s]+(?:[/?#]|$)/i.test(link.url) && !/[\u0000-\u0020\u007f]/.test(link.url));
        let url: URL;
        try {
          url = new URL(link.url);
        } catch {
          throw new LifecycleDeniedError();
        }
        requireAllowed(url.protocol === 'https:' && url.hostname && !url.username && !url.password);
      }
    } else if (key === 'birthDate')
      requireAllowed(
        field === null ||
          (typeof field === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(field) &&
            Number.isFinite(Date.parse(field)) &&
            new Date(field).toISOString().slice(0, 10) === field),
      );
    else if (key === 'contentPreferences')
      requireAllowed(
        field && typeof field === 'object' && !Array.isArray(field) && JSON.stringify(field).length <= 16384,
      );
    else throw new LifecycleDeniedError();
  }
  // Snapshot the request so callers cannot mutate its digest or SQL parameters
  // while separately anchored permission preparation is in flight.
  return JSON.parse(JSON.stringify(patch)) as Record<string, unknown>;
}

function snapshotRequest(context: LifecycleRequest): LifecycleRequest {
  requireAllowed(context.actor.kind === 'account');
  return {
    ...context,
    actor: Object.isFrozen(context.actor) ? context.actor : { ...context.actor, scopes: [...context.actor.scopes] },
    ...(context.account ? { account: structuredClone(context.account) } : {}),
  };
}
async function resolveEvidence<T>(resolve: (value: unknown) => Promise<T | null>, value: unknown): Promise<T | null> {
  try {
    return structuredClone(await resolve(value));
  } catch (error) {
    throwAccessUnavailable(error);
    return null;
  }
}
