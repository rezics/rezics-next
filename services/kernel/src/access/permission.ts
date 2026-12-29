import { publishingPrincipal } from './publishing-principal.ts';
import { bookGlobalRead, checkBookGlobalRead, globalReadPreparation } from './global-read-preparation.ts';
import {
  anonymousSubjectPolicy,
  installAnonymousSubjectRead,
  installPublicSubjectPolicy,
} from './anonymous-subject-read.ts';
import {
  bookDetailObservation,
  subjectDetailBatchPermissionTime,
  subjectDetailHolderPermissionTime,
} from './subject-detail-permission-clock.ts';
import {
  accessNativeWork,
  accessNativeDeclaration,
  addAccessWork,
  accessCheckout,
  accessOwnerWork,
  AccessWorkUnavailableError,
  type AccessWorkAccounting,
  type AccessWorkProducer,
} from './work.ts';
import { foreignPurchasePool, takeContentPurchases } from './content-purchases.ts';
import {
  createContentEditionBuyerFact,
  createContentPostBuyerFact,
  matchesContentEditionBuyerFact,
  matchesContentPostBuyerFact,
  type ContentBuyerFact,
} from './authenticated-benefit.ts';
import {
  authenticatedContentBenefitBinding,
  copyAuthenticatedContentBenefit,
  type AuthenticatedContentBenefit,
  type ContentBuyerRead,
  type ContentBuyerSource,
  type ContentPurchaseObservation,
} from './content-benefit.ts';
import { installDirectViewerReader, ordinaryViewerActions } from './direct-viewer-policy.ts';
import { memoizedValue } from '../memoized.ts';
import { accessEvidence, throwEvidenceFailure, throwMissingEvidenceRelation } from './evidence.ts';
import { ACCESS_EVIDENCE_TTL_MS, accessEvidenceDeadline } from './evidence-deadline.ts';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from './unavailable.ts';
import { readNativeAccountStates, readNativePermissionAccount, type PermissionAccount } from './account-authority.ts';
import { readAccount, type Account } from './account-data.ts';
import { readAccountActionStates, accountProfileAuthorityAnchor } from './account-viewer-actions.ts';
import { installAccountStandingCheck } from './account-standing.ts';
import { accessCommandAttempt, admittedSubjectObservation } from './command-admission.ts';
import {
  authoritativeTimeValue,
  mintReadTime,
  releaseOperationalTime,
  hasLiveCommandTransaction,
  type AuthoritativeTime,
} from '../command/command.ts';
import {
  accessCheck,
  installPreparedAccessCheckWork,
  type PreparedAccessCheckInvocation,
  type PreparedAccessCheckWork,
  validReadDecisionActions,
  resourcePage,
  type ResourcePage,
  type AccessRealmRoleReader,
  type PrepareReadDecisionsInput,
  type ReadDecisions,
  type AccountAuthority,
  type AccountAuthorityDecision,
  AuthenticationError,
  type Access,
  type AccessClient,
  type AccessConfig,
  type AccessDecision,
  type AccessContext,
  type AccessCheck,
  type AccountActor,
  type ActionCatalogue,
  type Actor,
  type Resource,
} from './check.ts';
import { accessRoot } from './derived-access.ts';
import { resolveResourceRoles, installResourceRoleCatalogue, type ResourceRoleCatalogue } from './resource-roles.ts';
import {
  permissionReadClient,
  permissionReadTransport,
  withPermissionReadConnection,
} from './permission-read-connection.ts';
import { MEMBERSHIP_LIMIT, type MembershipPrincipal } from './membership-inverse.ts';
import { routeOf as readRoute } from '../route/route.ts';
import { deadlineClient, within } from './deadline.ts';
import { isDiscussionReadSnapshot } from './discussion-read.ts';
import inverseRead from './permission-inverse.sql';
import candidatesRead from './permission-candidates.sql';
import selfReadDecision from './permission-self-read.sql';
import selfPreparationRead from './permission-self-preparation.sql';
import emptyCandidatesRead from './permission-candidates-empty.sql';
import assignmentRead from './permission-assignment.sql';
import membershipRead from './permission-membership.sql';
import timeRead from './permission-time.sql';
import timeEmptyInverse from './permission-time-empty-inverse.sql';
import permissionRead from './permission-check.sql';
import anonymousPermissionRead from './permission-check-anonymous.sql';
import discussionPermissionRead from './permission-discussion-read.sql';
import governanceReachCandidatesRead from './governance-reach-candidates.sql';
import {
  setGovernanceReach,
  governanceReachUse,
  isGlobalReachAction,
  isPlatformResource,
  PLATFORM_RESOURCE,
  recordGovernanceReachUse,
} from './governance-reach.ts';
import {
  prepareAnonymousEligibility,
  type PreparedEligibilityVerify,
  type ResourceEligibilityVerifyContext,
} from './eligibility.ts';
import { readPermissionPoint } from './permission-point.ts';
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { nativeSourceQuery, preparedStatementClient } from '../database/native-source-query.ts';
import { createKindAudienceOriginal, type KindOriginalProducer } from './kind-audience-original.ts';
import { kindOriginalFormulaPlan } from './kind-audience-formula.ts';
import { readExposure, GLOBAL_CONTEXT } from './gates/catalogue.ts';
import {
  compileNativePolicyCatalogue,
  directViewerPolicy,
  decideNativePermission,
  hasNativePolicyProfile,
  nativePolicyCatalogueForAccess,
  uniqueNativePolicyResourceType,
} from './policy-core.ts';
import type { PolicyCatalogue } from '@rezics/access';
import { ACCOUNT_ROLE_BITS as HISTORY_ROLE } from '../history/contract/index.ts';
import type { ActionGrantOperandFacts } from './action-grant-operands.ts';
// Only the Kind original invocation needs a Source-eight-axis declaration for
// foreign callbacks. Ordinary preparation retains its installed owner protocol.
const kindOriginalInvocation = new AsyncLocalStorage<boolean>();

const compiledPermissionChecks = new AsyncLocalStorage<'compiled' | 'subject-detail'>();
const exactReadInverse = new AsyncLocalStorage<'detail' | 'discussion'>();

export function ordinaryPermissionPoint() {
  return !compiledPermissionChecks.getStore() && !exactReadInverse.getStore();
}

/** Use compiled wire text and codecs. The signed detail reader also prepares its repeated point statement. */
export function withCompiledPermissionChecks<T>(body: () => T, plan?: 'subject-detail'): T {
  return compiledPermissionChecks.run(plan ?? 'compiled', body);
}

/** The caller budgets the exact empty-inverse point and the ordinary nonempty fallback. */
export function withExactReadInverse<T>(body: () => T): T {
  return exactReadInverse.run('detail', body);
}

/** Derived adapters can override checks while sharing the root's catalogue.
 * Grouping still requires the Subject read and its separate closing authorization. */
export function canGroupPublicInverseReads(access: Access): boolean {
  return accessRoot(access) === access && Boolean(nativePolicyCatalogueForAccess(access));
}

/** Select a query shape only. Each check still observes its own actor, clock and inverse. */
export function withDiscussionReadPreparation<T>(body: () => T): T {
  return exactReadInverse.run('discussion', body);
}

/** Only an unmetered direct reader can share the live discussion snapshot for a floor read. */
export function canShareDiscussionReadSnapshot(context: ResourceEligibilityVerifyContext<unknown>): boolean {
  return (
    !context.work &&
    context.actor.kind === 'account' &&
    context.actor.requestedBy === null &&
    isDiscussionReadSnapshot(context.client)
  );
}

function discussionAction(action: string) {
  return action === 'realm:read' || action === 'thread:read' || action === 'post:read';
}

async function readFormula(client: AccessClient, input: Parameters<typeof permissionRead.run>[1]) {
  if (
    !compiledPermissionChecks.getStore() &&
    input.anonymous === true &&
    input.actor_id === '' &&
    input.principal_id === '' &&
    input.assignment_request_id == null &&
    !input.include_explicit &&
    Array.isArray(input.roles) &&
    input.roles.length === 0
  ) {
    const reader = preparedStatementClient(
      client,
      anonymousPermissionRead['~standard'].query.text,
      'access_anonymous_permission_formula_v1',
    );
    return anonymousPermissionRead.run(reader, input);
  }
  const reader = preparedStatementClient(client, permissionCheckFormulaStatement(), 'access_permission_formula_v1');
  return compiledPermissionChecks.getStore()
    ? nativeSourceQuery(reader, permissionRead, input, 'compiled')
    : permissionRead.run(reader, input);
}

function readInverse(client: AccessClient, input: Parameters<typeof inverseRead.run>[1]) {
  return inverseRead.run(
    preparedStatementClient(client, inverseRead['~standard'].query.text, 'access_permission_inverse_v1'),
    input,
  );
}

function permissionCheckTimeStatement(): string {
  return memoizedValue(permissionCheckTimeStatement, () => timeRead['~standard'].query.text);
}

function permissionCheckFormulaStatement(): string {
  return memoizedValue(permissionCheckFormulaStatement, () => permissionRead['~standard'].query.text);
}

/** Exact compiled dispatch literals for callers that include Access checks in an outer SQL work envelope.
 * Lazy properties retain the public object seam without evaluating SQL imports during module loading.
 * This exposes no prepared evidence, evaluator or authorization result.
 */
export const permissionCheckStatements = Object.freeze({
  get time() {
    return permissionCheckTimeStatement();
  },
  get formula() {
    return permissionCheckFormulaStatement();
  },
});

export function usesPermissionFormulaBatch(values: readonly unknown[]): boolean {
  return values[permissionRead.params.indexOf('batch')] === 't';
}

/** These compiled Subject checks cannot visit grants or assignments without a
 * subject key or delegation. All other argument shapes keep their general quote. */
export function anonymousSubjectFormulaBound(values: readonly unknown[]) {
  const params = permissionRead.params;
  if (values.length !== params.length) return null;
  const parameter = (name: (typeof params)[number]) => values[params.indexOf(name)];
  const ids = parameter('resource_ids');
  if (typeof ids !== 'string' || !ids.startsWith('{') || !ids.endsWith('}')) return null;
  const subjects = ids
    .slice(1, -1)
    .split(',')
    .map((id) => id.replace(/^"(.*)"$/, '$1'));
  const disabled = (flag: unknown) => flag === 'f' || flag === null;
  const batch = usesPermissionFormulaBatch(values);
  const publicBranch = parameter('include_public') === 't';
  const bounded =
    subjects.every((id) => uuidPattern.test(id)) &&
    (batch
      ? subjects.length <= 2 && new Set(subjects).size === subjects.length && parameter('route') === '0'
      : !publicBranch &&
        disabled(parameter('batch')) &&
        subjects.length === 1 &&
        parameter('route') === String(routeOf(subjects[0]!))) &&
    parameter('action') === 'subject:read' &&
    parameter('anonymous') === 't' &&
    parameter('actor_id') === '' &&
    parameter('principal_id') === '' &&
    parameter('roles') === '[]' &&
    (parameter('assignment_request_id') === null || parameter('assignment_request_id') === '') &&
    disabled(parameter('include_global')) &&
    disabled(parameter('include_explicit')) &&
    (publicBranch || disabled(parameter('include_public')));
  if (!bounded) return null;
  const bound = accessNativeDeclaration('formula', values, { targets: subjects.length, public: publicBranch }).bound;
  return { ...bound, bytes: bound.bytes + Buffer.byteLength(permissionCheckStatements.formula) };
}

/** Kernel-owned request evidence, populated by the one authoritative actor point read.
 * Identity and this record must come from verified Auth/Access, never request JSON.
 */
export type PermissionContext = AccessContext & { account?: Account | null };

export type PermissionConfig = Pick<AccessConfig, 'contentPostBuyerFactWork' | 'contentEditionBuyerFactWork'> & {
  /** Private installed-authenticator association for Kind originals only. */
  kindOriginal?: KindOriginalProducer;
  actions: ActionCatalogue;
  resourceRoles?: ResourceRoleCatalogue | undefined;
  /** Retrieve the already-read account from the request; do not query again here. */
  accountEvidence: (actor: AccountActor, context: PermissionContext) => PermissionAccount | null | undefined;
  authenticate?: Access['authenticate'];
  /** Private, per-factory standing evidence shared with the main Access adapter. */
  standingAccounts?: WeakMap<AccountActor, PermissionAccount>;
  /** Server-owned Realm integration. Read only this Realm/member anchor on the
   * supplied released connection. Return positive and negative proofs for the existing ACL subject roles
   * using native current/next temporal seeks, never an interval-history scan.
   * Proof validity ends at the next authoritative temporal transition.
   * Following is not membership. Missing verifier or required proof denies.
   */
  realmRoleReader?: RealmRoleReader;
  /** Outside a command, bind this instant. Absent uses PostgreSQL clock_timestamp(). */
  clock?: () => Date;
};
export type MembershipRoleProof = { role: 'owner' | 'member'; member: boolean; valid: string };
export type RealmRoleReader = AccessRealmRoleReader;

type RoleEvidence = {
  account_id: string;
  organization_id: string;
  group_kind: MembershipPrincipal['kind'];
  role: 'owner' | 'member';
  member: boolean;
  valid: string;
};

type BuyerEvidence = Readonly<{
  benefit: AuthenticatedContentBenefit;
  time: AuthoritativeTime;
  deadline: number;
  buyers: ReadonlyMap<string, ContentBuyerFact>;
}>;

/** Hold the observation locally until the owner receipt settles. Neither
 * the work producer nor the caller receives a fact or a success indicator.
 */
async function readBuyerFact<B extends AuthenticatedContentBenefit>(
  work: AccessWorkAccounting | undefined,
  operation: string,
  producer: AccessWorkProducer<ContentBuyerRead<B>, void> | undefined,
  input: ContentBuyerRead<B>,
  read: ContentBuyerSource<B>,
  issue: (purchase: ContentPurchaseObservation<B>) => ContentBuyerFact,
): Promise<ContentBuyerFact | null> {
  let result: ContentBuyerFact | null | undefined;
  let open = true;
  let finished = false;
  try {
    await within(input.deadline, () =>
      accessOwnerWork(work, operation, producer, input, async () => {
        if (!open) throw new AccessUnavailableError('overloaded');
        open = false;
        await read(input, (purchase) => {
          if (result !== undefined) throw new AccessUnavailableError('overloaded');
          result = purchase === null ? null : issue(purchase);
        });
        finished = true;
      }),
    );
    if (!finished || result === undefined) throw new AccessUnavailableError('overloaded');
    return result;
  } catch (error) {
    throwAccessUnavailable(error, input.deadline);
    throw new AccessUnavailableError('overloaded');
  } finally {
    open = false;
  }
}

function validBuyerEvidence(proof: BuyerEvidence, time: AuthoritativeTime | undefined): boolean {
  if (proof.time !== time) return false;
  authoritativeTimeValue(proof.time);
  requireAccessDeadline(proof.deadline);
  return [...proof.buyers].every(([buyerAccountId, fact]) =>
    proof.benefit.kind === 'content-post'
      ? matchesContentPostBuyerFact(fact, {
          benefit: proof.benefit,
          buyerAccountId,
          time: proof.time,
          deadline: proof.deadline,
        })
      : matchesContentEditionBuyerFact(fact, {
          benefit: proof.benefit,
          buyerAccountId,
          time: proof.time,
          deadline: proof.deadline,
        }),
  );
}

type Prepared = {
  emptySelfRead?: true;
  policyCatalogue: PolicyCatalogue;
  work?: AccessWorkAccounting;
  time?: AuthoritativeTime;
  buyerEvidence?: BuyerEvidence;
  historyAccounts: readonly import('../history/contract/locator.ts').AccountReference[];
  ownAccount: boolean;
  binding: string;
  deadline: number;
  databaseDeadline: string;
  principalId: string | null;
  assignmentRoute: number | null;
  assignmentRequestId: string | null;
  roles: RoleEvidence[];
  anonymous: boolean;
  grantRoles: readonly string[];
  scope: boolean;
  admitsAnonymous: boolean;
  capability: Resource['eligibility'];
  verifyFloor: PreparedEligibilityVerify | undefined;
};

// Object identity is the trust boundary: serialized, spread, and caller-created
// objects can never become evidence. The registry retains no request after GC.
const prepared = new WeakMap<object, Prepared>();
/** Opaque native batch evidence also serves admission's gate checks. Callers
 * cannot manufacture this handle or replace the borrowed scope operand. */
const readEvidence = new WeakMap<
  ReadDecisions,
  {
    time: AuthoritativeTime;
    gate(client: AccessClient, action: string, clientAction: string, resource: Resource): Promise<boolean>;
  }
>();
export function readDecisionTime(handle: ReadDecisions): AuthoritativeTime | undefined {
  return readEvidence.get(handle)?.time;
}
export function authorizePreparedReadGate(
  handle: ReadDecisions,
  client: AccessClient,
  action: string,
  clientAction: string,
  resource: Resource,
): Promise<boolean> {
  return readEvidence.get(handle)?.gate(client, action, clientAction, resource) ?? Promise.resolve(false);
}

/** Internal evidence lifetime for separately anchored command proofs. This is
 * read from the opaque registry, never from caller-supplied authorization JSON.
 */
export function hasPublishingPrincipal(evidence: unknown, accountId: string): boolean {
  return typeof evidence === 'object' && evidence !== null && prepared.get(evidence)?.principalId === accountId;
}

export function permissionEvidenceDeadline(evidence: unknown): number | undefined {
  return typeof evidence === 'object' && evidence !== null ? prepared.get(evidence)?.deadline : undefined;
}

/** Exact native identity projection; reconstructed Actors and JSON have no entry. */
export function permissionHistoryAccounts(
  evidence: unknown,
  actor: Actor,
  action: string,
  resource: Resource,
  page?: ResourcePage,
) {
  const proof = typeof evidence === 'object' && evidence !== null ? prepared.get(evidence) : undefined;
  if (!proof || proof.binding !== bind(actor, action, resource, page) || Date.now() >= proof.deadline) return undefined;
  return structuredClone(proof.historyAccounts);
}
// NUL is outside OAuth VSCHAR and cannot be persisted in PostgreSQL text.
const STANDING_CLIENT_ID = '\u0000account-standing';
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const uuidPattern = new RegExp(`^${uuid}$`);
const requestedByPattern = new RegExp(`^urn:rezics:request:(${uuid}):(${uuid})$`);
const routeOf = (id: string): number => Number.parseInt(id.slice(24, 28), 16);
/** `at` is the configured instant, or PostgreSQL time when no clock is bound.
 * `databaseAt` is always PostgreSQL `clock_timestamp()`. A caller that stubs only
 * `at` leaves `databaseAt` unset; preparation then fails closed.
 */
async function readPermissionTime(
  client: AccessClient,
  clock?: () => Date,
  work?: AccessWorkAccounting,
  inverseAccount?: string,
): Promise<{ at: string; databaseAt: string | undefined; observedAt: number; emptyInverse?: boolean } | undefined> {
  const configured = clock?.();
  if (configured && !Number.isFinite(configured.getTime())) throw new TypeError('Invalid command clock');
  const observedAt = Date.now();
  const input = { at: configured?.toISOString() ?? '' };
  if (inverseAccount) {
    const exact = {
      ...input,
      route: routeOf(inverseAccount),
      account_id: inverseAccount,
    };
    const row = await accessNativeWork(work, 'time-empty-inverse', exact, {}, () =>
      nativeSourceQuery(client, timeEmptyInverse, exact),
    );
    return row?.at
      ? { at: row.at, databaseAt: row.databaseAt, observedAt, emptyInverse: row.emptyInverse === true }
      : undefined;
  }
  const row = await accessNativeWork(work, 'time', input, {}, () =>
    compiledPermissionChecks.getStore()
      ? nativeSourceQuery(client, timeRead, input, 'compiled')
      : timeRead.run(
          preparedStatementClient(client, permissionCheckTimeStatement(), 'access_permission_time_v1'),
          input,
        ),
  );
  if (!row?.at) return undefined;
  return { at: row.at, databaseAt: row.databaseAt, observedAt };
}

async function readSelfPreparation(client: AccessClient, resource: Resource, clock?: () => Date) {
  const observedAt = Date.now();
  const row = await selfPreparationRead.run(
    preparedStatementClient(client, selfPreparationRead['~standard'].query.text, 'access_self_preparation_v1'),
    { route: resource.route, account_id: resource.id, at: clock?.().toISOString() ?? '' },
  );
  return row && { ...row, observedAt };
}

/** Mint from the exact native observation without another clock query. */
function mintPermissionReadTime(at: string): Promise<AuthoritativeTime> {
  return mintReadTime({
    query: (async () => ({
      rows: [[at]],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    })) as AccessClient['query'],
  });
}

const bind = (actor: Actor, action: string, resource: Resource, page?: ResourcePage): string =>
  JSON.stringify([
    actor.kind,
    actor.kind === 'account'
      ? [actor.accountId, actor.clientId, actor.scopes, actor.requestedBy, actor.authnEpoch]
      : null,
    action,
    resource.route,
    page ? [page.resourceType, page.ids] : resource.id,
    resource.authenticatedBenefit === undefined
      ? null
      : authenticatedContentBenefitBinding(resource.authenticatedBenefit),
  ]);

function eligible(account: PermissionAccount, actor: AccountActor): boolean {
  return (
    account.accountId === actor.accountId &&
    account.route === routeOf(actor.accountId) &&
    account.kind === 'actor' &&
    account.state === 'active' &&
    account.fenced === false &&
    Number.isSafeInteger(actor.authnEpoch) &&
    actor.authnEpoch > 0 &&
    BigInt(actor.authnEpoch) >= account.minimumAuthnEpoch
  );
}

/** Pages keep their admitted type. Global point checks keep the SQL evaluator:
 * unique-type inference would send first-holder grantor-must-hold through the
 * core, while platform.governance role grants already satisfy that formula.
 */
function pointCheckPolicyResourceType(
  catalogue: PolicyCatalogue,
  action: string,
  resource: Resource,
  page?: ResourcePage,
): string | undefined {
  if (page?.resourceType !== undefined) return page.resourceType;
  if (isPlatformResource(resource)) return undefined;
  return uniqueNativePolicyResourceType(catalogue, action);
}

function preparedFormula(
  facts: Prepared,
  actor: Actor,
  action: string,
  resource: Resource,
  at: string,
  floor: boolean,
  policyCore: boolean,
  page?: ResourcePage,
  includeExplicit = false,
) {
  const ids = page?.ids ?? [resource.id];
  const input = {
    route: resource.route,
    resource_ids: [...ids],
    include_explicit: includeExplicit && !facts.anonymous && facts.scope,
    policy_core: policyCore,
    include_global: isGlobalReachAction(action),
    action,
    own_account: facts.ownAccount,
    authenticated_benefit_kind: facts.buyerEvidence?.benefit.kind ?? null,
    authenticated_resource_id: facts.buyerEvidence?.benefit.resource.id ?? null,
    authenticated_buyer_ids: facts.buyerEvidence ? [...facts.buyerEvidence.buyers.keys()] : [],
    actor_id: actor.kind === 'account' ? actor.accountId : '',
    principal_id: facts.principalId ?? '',
    assignment_route: facts.assignmentRoute,
    assignment_request_id: facts.assignmentRequestId,
    anonymous: facts.anonymous,
    floor,
    at,
    roles: facts.roles,
    grant_roles: [...facts.grantRoles],
    deadline: facts.databaseDeadline,
  };
  const shape = {
    targets: ids.length,
    roles: facts.roles.length,
    members: actor.kind === 'account' ? (facts.principalId ? 2 : 1) : 0,
    grantRoles: facts.grantRoles.length,
    explicit: input.include_explicit,
    global: input.include_global,
    assignment: facts.assignmentRequestId !== null,
  };
  return { input, shape };
}

/** Runs only the final resource-anchored statement on the command's own client.
 * Reuse through accessCheck so every actual command attempt checks current rows/time.
 */
export async function checkPermission(
  client: AccessClient,
  actor: Actor,
  action: string,
  resource: Resource,
  evidence?: unknown,
  time?: AuthoritativeTime,
  clock?: () => Date,
): Promise<boolean> {
  return (await checkPreparedPermission(client, actor, action, resource, evidence, time, clock)).allowed;
}

async function checkPreparedPermission(
  client: AccessClient,
  actor: Actor,
  action: string,
  resource: Resource,
  evidence?: unknown,
  time?: AuthoritativeTime,
  clock?: () => Date,
  page?: ResourcePage,
  includeExplicit = false,
): Promise<AccessDecision & { decisions?: Readonly<Record<string, boolean>> }> {
  setGovernanceReach(evidence, []);
  const facts = typeof evidence === 'object' && evidence !== null ? prepared.get(evidence) : undefined;
  try {
    if (facts) requireAccessDeadline(facts.deadline);
    if (
      !facts ||
      (facts.work !== undefined && facts.time !== time) ||
      facts.binding !== bind(actor, action, resource, page) ||
      facts.capability !== resource.eligibility
    )
      return { allowed: false, explicit: false };
    // Sample one instant for the domain verifier and final ACL. PostgreSQL still
    // checks the evidence deadline against its own clock.
    const emptySelfRead = facts.emptySelfRead && !compiledPermissionChecks.getStore();
    // Recheck the live snapshot after awaiting domain eligibility.
    const discussionRoot = () =>
      discussionAction(action) &&
      facts.time === time &&
      !facts.buyerEvidence &&
      facts.verifyFloor !== undefined &&
      isDiscussionReadSnapshot(client);
    const point =
      facts.verifyFloor?.point &&
      clock &&
      !time &&
      !facts.time &&
      !facts.work &&
      !page &&
      !includeExplicit &&
      !facts.ownAccount &&
      !facts.buyerEvidence &&
      !facts.roles.length &&
      facts.principalId === null &&
      facts.assignmentRequestId === null &&
      !compiledPermissionChecks.getStore() &&
      !hasLiveCommandTransaction(client) &&
      !isDiscussionReadSnapshot(client)
        ? facts.verifyFloor.point
        : undefined;
    const useKernelClock =
      !!point ||
      emptySelfRead ||
      (discussionRoot() &&
        !facts.work &&
        !compiledPermissionChecks.getStore() &&
        facts.scope &&
        actor.kind === 'account' &&
        actor.requestedBy === null &&
        !page &&
        !includeExplicit &&
        !hasLiveCommandTransaction(client)) ||
      (facts.anonymous && action.endsWith(':read') && !facts.work && !compiledPermissionChecks.getStore());
    const kernelTime = !time && useKernelClock ? clock?.().toISOString() : undefined;
    const at = time
      ? authoritativeTimeValue(time)
      : (kernelTime ?? (await readPermissionTime(client, clock, facts.work))?.at);
    requireAccessDeadline(facts.deadline);
    if (!at || (facts.buyerEvidence && !validBuyerEvidence(facts.buyerEvidence, time)))
      return { allowed: false, explicit: false };
    const stillValid = () => {
      requireAccessDeadline(facts.deadline);
      return (
        (!facts.buyerEvidence || validBuyerEvidence(facts.buyerEvidence, time)) &&
        facts.binding === bind(actor, action, resource, page) &&
        facts.capability === resource.eligibility
      );
    };
    const bookRead =
      facts.anonymous &&
      facts.verifyFloor &&
      facts.principalId === null &&
      facts.assignmentRequestId === null &&
      facts.roles.length === 0 &&
      !facts.ownAccount &&
      !facts.buyerEvidence &&
      !facts.work &&
      !page &&
      !includeExplicit &&
      !compiledPermissionChecks.getStore() &&
      action === 'subject:read' &&
      isPlatformResource(resource)
        ? bookGlobalRead(facts.capability)
        : undefined;
    if (bookRead) {
      // The anonymous platform formula has no principal, assignment, policy profile or grant operands.
      // Its ordinary decision is the current public floor and this evidence's database deadline.
      const { active, live } = await checkBookGlobalRead(bookRead, client, facts.databaseDeadline, time);
      if (!stillValid() || !active || !facts.admitsAnonymous) return { allowed: false, explicit: false };
      return { allowed: live, explicit: false, decisions: Object.freeze({ [resource.id]: live }) };
    }
    const policyResourceType = pointCheckPolicyResourceType(facts.policyCatalogue, action, resource, page);
    const policyCore =
      policyResourceType !== undefined && hasNativePolicyProfile(facts.policyCatalogue, action, policyResourceType);
    // Without a candidate lookup this is the first ACL read. Preserve source
    // unavailability on this same checkout when the ACL query cannot run.
    const source = !facts.anonymous && !facts.roles.length ? permissionReadTransport(client) : client;
    // For these two singleton reads the statement intersects the catalogue
    // operand with the current owner's floor. A veto never dispatches a fallback.
    const pointFormula = point
      ? preparedFormula(facts, actor, action, resource, at, facts.admitsAnonymous, policyCore)
      : undefined;
    const current =
      point && pointFormula ? await readPermissionPoint(source, point, pointFormula.input, at, facts.scope) : undefined;
    if (current === null) return { allowed: false, explicit: false };
    const domainEligible = current?.floor ?? (await facts.verifyFloor?.(client, at, time, facts.work)) ?? false;
    requireAccessDeadline(facts.deadline);
    const floor = facts.admitsAnonymous && domainEligible;
    // Scope caps only the independent authenticated grant branch. Other token
    // scopes neither supply the requested scope nor poison a verified public floor.
    if (!floor && (facts.anonymous || !facts.scope) && action !== 'collection:read') {
      // A domain may deny from its own evidence without reading the resource client.
      // A normal allowed read observes that client in the final formula.
      if (!current && facts.anonymous && kernelTime !== undefined)
        await readPermissionTime(client, () => new Date(kernelTime));
      return { allowed: false, explicit: false };
    }
    if (!stillValid()) return { allowed: false, explicit: false };
    const ids = page?.ids ?? [resource.id];
    // The materialized holder has already supplied its visibility and
    // security revision to verifyFloor. The anonymous formula needs no ACL
    // rows. Match the native policy and database deadline on this same cut.
    if (
      facts.anonymous &&
      action === 'subject:read' &&
      facts.verifyFloor &&
      kernelTime &&
      !time &&
      !facts.work &&
      !page &&
      !includeExplicit &&
      !facts.ownAccount &&
      !facts.buyerEvidence &&
      facts.principalId === null &&
      facts.assignmentRequestId === null &&
      !facts.roles.length &&
      !isPlatformResource(resource) &&
      !hasLiveCommandTransaction(client) &&
      !compiledPermissionChecks.getStore() &&
      (!policyCore || policyResourceType === 'semantic.subject')
    ) {
      const observed = bookDetailObservation(client, facts.capability);
      const policy = observed !== undefined && anonymousSubjectPolicy(facts.policyCatalogue);
      if (observed !== undefined && policy) {
        const allowed = observed < Date.parse(facts.databaseDeadline) && policy(floor);
        return { allowed, explicit: false, decisions: Object.freeze({ [resource.id]: allowed }) };
      }
    }
    if (emptySelfRead && !policyCore && !includeExplicit && !facts.ownAccount) {
      const self = await selfReadDecision.run(
        preparedStatementClient(client, selfReadDecision['~standard'].query.text, 'access_self_read_v1'),
        {
          route: resource.route,
          account_id: resource.id,
          at,
          grant_roles: [...facts.grantRoles],
          deadline: facts.databaseDeadline,
        },
      );
      if (!stillValid() || typeof self?.allowed !== 'boolean') return { allowed: false, explicit: false };
      return { allowed: self.allowed, explicit: false, decisions: Object.freeze({ [resource.id]: self.allowed }) };
    }
    const formula =
      pointFormula ?? preparedFormula(facts, actor, action, resource, at, floor, policyCore, page, includeExplicit);
    // The inverse has already been read. Only this direct actor and active accounts can
    // supply grant keys. The current snapshot still decides all three grant operands.
    // An ordinary root or Realm sampled its own permission time and verified its
    // floor above. Keep the same instant and check each exact resource separately.
    const subjectPoint =
      action === 'subject:create' &&
      actor.kind === 'account' &&
      time !== undefined &&
      facts.time === time &&
      !facts.buyerEvidence &&
      !floor &&
      isPlatformResource(resource) &&
      admittedSubjectObservation(time, actor)?.retained === true;
    const directPoint =
      (subjectPoint ||
        discussionRoot() ||
        (time !== undefined && (action === 'post:read' || action === 'thread:read'))) &&
      actor.kind === 'account' &&
      actor.requestedBy === null &&
      !facts.anonymous &&
      facts.principalId === null &&
      facts.assignmentRequestId === null &&
      facts.roles.length === 0 &&
      !facts.ownAccount &&
      !formula.input.include_global &&
      (subjectPoint || !isPlatformResource(resource)) &&
      !facts.grantRoles.includes('semantic.subject.classification_ballot_standing') &&
      !page &&
      !includeExplicit &&
      !facts.work &&
      !compiledPermissionChecks.getStore() &&
      !hasLiveCommandTransaction(client);
    // Repeated singleton Subject reads share PostgreSQL's parsed statement on the physical
    // connection. Parameters and result evidence still belong to this authorization attempt.
    const subjectPlan =
      compiledPermissionChecks.getStore() === 'subject-detail' &&
      action === 'subject:read' &&
      !time &&
      !page &&
      !facts.work &&
      !includeExplicit;
    const rows = current
      ? current.rows
      : await accessNativeWork(facts.work, 'formula', formula.input, formula.shape, async () => {
          if (directPoint) {
            const row = await discussionPermissionRead.run(
              preparedStatementClient(
                source,
                discussionPermissionRead['~standard'].query.text,
                subjectPoint ? 'access_subject_creation_point_v1' : 'access_discussion_point_v1',
              ),
              formula.input,
            );
            return row ? [row] : [];
          }
          return compiledPermissionChecks.getStore()
            ? nativeSourceQuery(
                source,
                permissionRead,
                formula.input,
                'compiled',
                subjectPlan ? 'subject-read-permission' : undefined,
              )
            : readFormula(source, formula.input);
        });
    if (
      !stillValid() ||
      rows.length !== ids.length ||
      new Set(rows.map((row) => row.resourceId)).size !== ids.length ||
      rows.some(
        (row) =>
          typeof row.resourceId !== 'string' ||
          !ids.includes(row.resourceId) ||
          (policyCore ? typeof row.deadlineLive !== 'boolean' : typeof row.allowed !== 'boolean'),
      )
    )
      return { allowed: false, explicit: false };
    if (policyCore) {
      const resourceType = policyResourceType!;
      const hasPrincipal = facts.principalId !== null;
      const canEvaluateExplicit = includeExplicit && !facts.anonymous && facts.scope;
      const ordinary = rows.map((row) =>
        decideNativePermission(
          facts.policyCatalogue,
          {
            action,
            resourceType,
            anonymous: facts.anonymous,
            hasPrincipal,
            authenticatedBenefit: facts.buyerEvidence !== undefined,
            scope: facts.scope,
            floor,
            mode: 'ordinary',
          },
          row,
        ),
      );
      const explicit = canEvaluateExplicit
        ? rows.map((row) =>
            decideNativePermission(
              facts.policyCatalogue,
              {
                action,
                resourceType,
                anonymous: facts.anonymous,
                hasPrincipal,
                authenticatedBenefit: facts.buyerEvidence !== undefined,
                scope: facts.scope,
                floor: false,
                mode: 'explicit',
              },
              row,
            ),
          )
        : [];
      setGovernanceReach(
        evidence,
        rows.flatMap((row, index) =>
          ordinary[index]?.reason === 'global-reach' && typeof row.resourceId === 'string'
            ? [{ route: resource.route, id: row.resourceId }]
            : [],
        ),
      );
      const decisions = Object.freeze(
        Object.fromEntries(rows.map((row, index) => [row.resourceId!, ordinary[index]?.decision === 'allow'])),
      );
      return {
        allowed: ordinary.every((decision) => decision.decision === 'allow'),
        explicit: canEvaluateExplicit && explicit.every((decision) => decision.decision === 'allow'),
        decisions,
      };
    }
    const allowed = rows.every((row) => row.allowed === true);
    if (allowed)
      setGovernanceReach(
        evidence,
        rows.flatMap((row) =>
          row.governanceReach && typeof row.resourceId === 'string'
            ? [{ route: resource.route, id: row.resourceId }]
            : [],
        ),
      );
    return {
      allowed,
      explicit: includeExplicit && rows.every((row) => row.explicit === true),
      decisions: Object.freeze(Object.fromEntries(rows.map((row) => [row.resourceId!, row.allowed === true]))),
    };
  } catch (error) {
    facts?.work?.fail(error);
    throwAccessUnavailable(error, facts?.deadline);
    throwMissingEvidenceRelation(error);
    throwEvidenceFailure(error);
    return { allowed: false, explicit: false };
  }
}

/** Only current native preparation on this accounting/time can declare final work. */
function preparedCheckWork(
  actor: Actor,
  action: string,
  resource: Resource,
  evidence: unknown,
  dispatch: (input: PreparedAccessCheckInvocation) => Promise<boolean>,
): PreparedAccessCheckWork | undefined {
  const facts = typeof evidence === 'object' && evidence !== null ? prepared.get(evidence) : undefined;
  if (!facts?.work || !facts.time) return undefined;
  const receipts = new WeakMap<
    PreparedAccessCheckInvocation,
    {
      value: boolean;
      usage: import('./work.ts').AccessWork;
      client: AccessClient;
      time: AuthoritativeTime;
      work: AccessWorkAccounting;
    }
  >();
  const invoked = new WeakSet<PreparedAccessCheckInvocation>();
  const bound = (input: PreparedAccessCheckInvocation) => {
    if (
      input.work !== facts.work ||
      input.time !== facts.time ||
      Date.now() >= facts.deadline ||
      facts.binding !== bind(actor, action, resource) ||
      facts.capability !== resource.eligibility
    )
      return undefined;
    let at: string;
    try {
      at = authoritativeTimeValue(input.time);
    } catch {
      return undefined;
    }
    const owner = facts.verifyFloor ? facts.verifyFloor.bound?.(input) : undefined;
    if (facts.verifyFloor && !owner) return undefined;
    // false is the larger serialized boolean; the mounted native plan is identical
    // for either eligibility outcome. Undispatched branches settle at zero.
    const resourceType = pointCheckPolicyResourceType(facts.policyCatalogue, action, resource);
    const policyCore =
      resourceType !== undefined && hasNativePolicyProfile(facts.policyCatalogue, action, resourceType);
    const formula = preparedFormula(facts, actor, action, resource, at, false, policyCore);
    return addAccessWork(
      accessNativeDeclaration('formula', formula.input, formula.shape).bound,
      ...(owner ? [owner] : []),
    );
  };
  return {
    bound,
    async run(input) {
      if (invoked.has(input)) return input.work.unavailable('Access prepared invocation already dispatched');
      invoked.add(input);
      const { client, time, work } = input;
      const result = await work.invocation(
        'Access prepared check',
        bound(input),
        async () => {
          const value = await dispatch(input);
          if (input.client !== client || input.time !== time || input.work !== work)
            return work.unavailable('Access prepared invocation changed during dispatch');
          authoritativeTimeValue(time);
          return value;
        },
        facts.deadline,
      );
      receipts.set(input, { ...result, client, time, work });
      return result.value;
    },
    actual(input, value) {
      const receipt = receipts.get(input);
      receipts.delete(input);
      if (
        !receipt ||
        receipt.value !== value ||
        receipt.client !== input.client ||
        receipt.time !== input.time ||
        receipt.work !== input.work ||
        Date.now() >= facts.deadline
      )
        return undefined;
      try {
        authoritativeTimeValue(input.time);
      } catch {
        return undefined;
      }
      return receipt.usage;
    },
  };
}

/** Thin Access adapter. Auth and the kernel request hook are separate bindings. */
type CandidateCapture = { action: string; capture(facts: ActionGrantOperandFacts): void };
type NativePermissionAccess = Access & {
  preparePoint: NonNullable<Access['prepare']>;
  readActionGrantFacts(input: PrepareReadDecisionsInput, action: string): Promise<ActionGrantOperandFacts>;
};

export function createAccess(config: PermissionConfig): NativePermissionAccess {
  const purchases = takeContentPurchases(config);
  // Copy metadata so later mutation of the caller's map cannot expand a mounted catalogue.
  const actions = new Map([...config.actions].map(([action, metadata]) => [action, { ...metadata }]));
  const catalogue = resolveResourceRoles(actions, config.resourceRoles);
  const policyCatalogue = compileNativePolicyCatalogue(actions, catalogue);
  const standingAccounts = config.standingAccounts ?? new WeakMap<AccountActor, PermissionAccount>();
  const standingScopes = Object.freeze([...actions.keys()]);
  async function preparePermission(
    actor: Actor,
    action: string,
    resource: Resource,
    context: AccessContext,
    page?: ResourcePage,
    perId = false,
    point = false,
  ) {
    const evidence = Object.freeze({});
    const pool = context.pool;
    const shared = globalReadPreparation(pool);
    let deadline = shared?.deadline ?? accessEvidenceDeadline(context.deadline, ACCESS_EVIDENCE_TTL_MS);
    try {
      requireAccessDeadline(deadline);
      const metadata = actions.get(action);
      if (
        !metadata ||
        !Number.isInteger(resource.route) ||
        resource.route < 0 ||
        resource.route > 65535 ||
        !uuidPattern.test(resource.id) ||
        routeOf(resource.id) !== resource.route ||
        !Number.isFinite(context.deadline)
      )
        return evidence;
      if (metadata.authority === 'own-account' && (actor.kind !== 'account' || resource.id !== actor.accountId || page))
        return evidence;
      const attempt = accessCommandAttempt(context);
      if (attempt && context.time !== undefined && context.time !== attempt.time) return evidence;
      const time = attempt?.time ?? context.time;
      if (time) authoritativeTimeValue(time);
      if (context.work && !time)
        context.work.unavailable('Access metered preparation requires a live native AuthoritativeTime');
      const benefit =
        resource.authenticatedBenefit === undefined
          ? undefined
          : copyAuthenticatedContentBenefit(resource.authenticatedBenefit);
      if (
        benefit &&
        (page ||
          actor.kind !== 'account' ||
          action !== benefit.action ||
          resource.route !== benefit.resource.route ||
          resource.id !== benefit.resource.id)
      )
        return evidence;
      // The native read caller owns mintReadTime/releaseOperationalTime. Access
      // does not introduce another clock or a hidden time lifetime for benefits.
      if (benefit && !time) return evidence;
      const admission =
        action === 'subject:create' &&
        !page &&
        !shared &&
        !benefit &&
        !context.work &&
        attempt &&
        actor.kind === 'account'
          ? admittedSubjectObservation(attempt.time, actor)
          : undefined;
      // An earlier owner observation must never gain a fresh TTL by
      // reaching the generic permission evaluator later in the request.
      if (admission) {
        deadline = Math.min(deadline, admission.recorded.observedAt + ACCESS_EVIDENCE_TTL_MS);
        requireAccessDeadline(deadline);
      }
      const source = permissionReadClient(pool, deadline);
      const ownAccount = metadata.authority === 'own-account';
      const binding = bind(actor, action, resource, page);
      let account: PermissionAccount | null | undefined;
      if (actor.kind === 'anonymous') {
        if (!metadata.anonymous) return evidence;
      } else {
        if (
          !uuidPattern.test(actor.accountId) ||
          !actor.clientId ||
          actor.scopes.some((scope) => !/^[\x21\x23-\x5b\x5d-\x7e]{1,128}$/.test(scope))
        )
          return evidence;
        account = standingAccounts.get(actor) ?? config.accountEvidence(actor, context);
        if (!account || !eligible(account, actor)) return evidence;
      }
      const target = Object.freeze({ ...resource });
      const singlePoint =
        point &&
        !!config.clock &&
        !shared &&
        !benefit &&
        ordinaryPermissionPoint() &&
        !isGlobalReachAction(action) &&
        (actor.kind === 'anonymous' || (actor.requestedBy === null && account?.operatorAccountId === null));
      const verifyFloor = await prepareAnonymousEligibility(
        { actor, action, resource: target, deadline, point: singlePoint },
        { ...context, pool, ...(time ? { time } : {}) },
      );
      // Every source query has its own bounded checkout before resource checkout.
      // None holds a connection while another partition is consulted.
      const compactSubjectDetail =
        compiledPermissionChecks.getStore() === 'subject-detail' && action === 'subject:read' && !context.work && !time;
      const inversePlan = exactReadInverse.getStore();
      const boundedRead =
        !!verifyFloor?.point ||
        (inversePlan === 'detail' && (action === 'collection:read' || action === 'subject:read')) ||
        (inversePlan === 'discussion' &&
          discussionAction(action) &&
          !time &&
          !context.work &&
          !compiledPermissionChecks.getStore() &&
          verifyFloor !== undefined);
      const inverseAccount =
        (compactSubjectDetail || boundedRead || admission) &&
        !page &&
        !shared &&
        !benefit &&
        (!attempt || admission) &&
        actor.kind === 'account' &&
        actor.requestedBy === null &&
        account?.operatorAccountId === null
          ? actor.accountId
          : undefined;
      const selfRead =
        actor.kind === 'account' &&
        action === 'account:read' &&
        actor.accountId === resource.id &&
        actor.requestedBy === null &&
        account?.operatorAccountId === null &&
        !time &&
        !context.work &&
        !shared &&
        !page &&
        !benefit &&
        !verifyFloor &&
        !compiledPermissionChecks.getStore();
      const holderTime =
        actor.kind === 'anonymous' &&
        action === 'subject:read' &&
        !page &&
        !shared &&
        !time &&
        !attempt &&
        !context.work &&
        !compiledPermissionChecks.getStore()
          ? subjectDetailHolderPermissionTime(context, actor, resource, deadline, config.clock)
          : undefined;
      const recorded =
        shared?.clock ??
        admission?.recorded ??
        holderTime ??
        (actor.kind === 'anonymous' && verifyFloor?.clock && config.clock
          ? { ...verifyFloor.clock, at: config.clock().toISOString() }
          : undefined) ??
        (selfRead
          ? await readSelfPreparation(source, resource, config.clock)
          : await readPermissionTime(source, config.clock, context.work, inverseAccount));
      if (!recorded?.databaseAt) return evidence;
      const emptySelfRead = 'emptyRoles' in recorded && recorded.emptyRoles === true;
      if (shared) shared.clock = recorded;
      // Commands prepare after their executor mints T. Negative membership
      // proofs must start at that same T, not at a later preparation clock.
      const at = time ? authoritativeTimeValue(time) : recorded.at;
      let principalId: string | null = null;
      let assignmentRoute: number | null = null;
      let assignmentRequestId: string | null = null;
      const members: { accountId: string; automated: boolean }[] = [];
      if (actor.kind === 'account' && account) {
        members.push({ accountId: actor.accountId, automated: account.operatorAccountId !== null });
        const publishing = attempt && publishingPrincipal(attempt, actor, action, resource);
        if (publishing) {
          deadline = Math.min(deadline, publishing.deadline);
          requireAccessDeadline(deadline);
          principalId = publishing.publication.accountId;
          members.push({ accountId: principalId, automated: publishing.automated });
        } else if (actor.requestedBy !== null) {
          const request = requestedByPattern.exec(actor.requestedBy);
          if (!request) return evidence;
          const principal = request[1]!;
          assignmentRoute = routeOf(principal);
          assignmentRequestId = request[2]!;
          const assignmentInput = {
            route: assignmentRoute,
            principal_id: principal,
            request_id: assignmentRequestId,
            actor_id: actor.accountId,
            at,
          };
          const assignment = await accessNativeWork(context.work, 'assignment', assignmentInput, {}, () =>
            assignmentRead.run(source, assignmentInput),
          );
          if (
            !assignment ||
            assignment.kind !== 'actor' ||
            assignment.state !== 'active' ||
            assignment.fenced !== false
          )
            return evidence;
          principalId = principal;
          if (principal === actor.accountId) members[0]!.automated ||= assignment.operatorAccountId !== null;
          else members.push({ accountId: principal, automated: assignment.operatorAccountId !== null });
        }
      }
      let buyerEvidence: BuyerEvidence | undefined;
      if (benefit && time) {
        const buyers = new Map<string, ContentBuyerFact>();
        if (!purchases || (purchases.wrapped ? foreignPurchasePool in context : purchases.pool !== pool))
          throw new AccessUnavailableError('overloaded');
        for (const { accountId: buyerAccountId } of members) {
          if (benefit.kind === 'content-post') {
            const input = Object.freeze({ benefit, buyerAccountId, time, deadline: context.deadline });
            const fact = await readBuyerFact(
              context.work,
              'Commerce ContentPostBuyerFactReader',
              config.contentPostBuyerFactWork,
              input,
              purchases.post,
              createContentPostBuyerFact,
            );
            requireAccessDeadline(deadline);
            if (fact !== null) {
              if (!matchesContentPostBuyerFact(fact, input)) return evidence;
              buyers.set(buyerAccountId, fact);
            }
          } else {
            const input = Object.freeze({ benefit, buyerAccountId, time, deadline: context.deadline });
            const fact = await readBuyerFact(
              context.work,
              'Commerce ContentEditionBuyerFactReader',
              config.contentEditionBuyerFactWork,
              input,
              purchases.edition,
              createContentEditionBuyerFact,
            );
            requireAccessDeadline(deadline);
            if (fact !== null) {
              if (!matchesContentEditionBuyerFact(fact, input)) return evidence;
              buyers.set(buyerAccountId, fact);
            }
          }
        }
        buyerEvidence = Object.freeze({ benefit, time, deadline: context.deadline, buyers });
      }
      const grantRoles = [...catalogue.roles].filter(([, values]) => values.includes(action)).map(([role]) => role);
      const roles: RoleEvidence[] = [];
      if (actor.kind === 'account' && !emptySelfRead) {
        // The inverse is admission evidence only. Never derive identities from
        // resource ACLs or treat a stale inverse row as a membership role.
        for (const member of members) {
          if (
            member.automated ||
            (member.accountId === inverseAccount && 'emptyInverse' in recorded && recorded.emptyInverse)
          )
            continue;
          const inverseInput = { route: routeOf(member.accountId), account_id: member.accountId };
          const rows = await accessCheckout(context.work, () =>
            withPermissionReadConnection(pool, deadline, (client) =>
              accessNativeWork(context.work, 'inverse', inverseInput, { members: 1, groups: MEMBERSHIP_LIMIT }, () =>
                readInverse(client, inverseInput),
              ),
            ),
          );
          if (!rows.length || rows.some((r) => r.complete !== true)) return evidence;
          const inverse: MembershipPrincipal[] = [];
          for (const row of rows) {
            if (row.kind === null && row.id === null) continue;
            if (
              (row.kind !== 'organization' && row.kind !== 'realm') ||
              !row.id ||
              row.id === member.accountId ||
              !uuidPattern.test(row.id)
            )
              return evidence;
            inverse.push({ kind: row.kind, id: row.id });
          }
          if (inverse.length > MEMBERSHIP_LIMIT || new Set(inverse.map((g) => g.id)).size !== inverse.length)
            return evidence;
          for (const group of inverse)
            for (const role of ['owner', 'member'] as const)
              roles.push({
                account_id: member.accountId,
                organization_id: group.id,
                group_kind: group.kind,
                role,
                member: false,
                valid: 'empty',
              });
        }
      }
      // Candidate hits select group homes to visit. Direct and active-account ACLs
      // are decided on the resource snapshot even when neither operand has a group.
      if (actor.kind === 'account' && roles.length) {
        const candidateInput = {
          route: resource.route,
          resource_ids: [...(page?.ids ?? [resource.id])],
          action,
          grant_roles: grantRoles,
          actor_id: actor.accountId,
          principal_id: principalId ?? '',
          roles,
          at,
        };
        const globalReach = isGlobalReachAction(action) && !isPlatformResource(resource);
        const readCandidates = (input: typeof candidateInput) =>
          accessNativeWork(
            context.work,
            'candidates',
            input,
            {
              targets: input.resource_ids.length,
              roles: roles.length,
              members: principalId ? 2 : 1,
              grantRoles: grantRoles.length,
            },
            () => {
              if (roles.length === 0)
                return emptyCandidatesRead.run(
                  preparedStatementClient(
                    source,
                    emptyCandidatesRead['~standard'].query.text,
                    'access_empty_acl_candidates_v1',
                  ),
                );
              return globalReach ? governanceReachCandidatesRead.run(source, input) : candidatesRead.run(source, input);
            },
          );
        // Preparation keeps the page and Global Context reads separately anchored.
        // The final formula still evaluates both at T in its sole statement.
        const candidates = globalReach
          ? (
              await Promise.all([
                readCandidates(candidateInput),
                readCandidates({
                  ...candidateInput,
                  route: PLATFORM_RESOURCE.route,
                  resource_ids: [PLATFORM_RESOURCE.id],
                }),
              ])
            ).flat()
          : await readCandidates(candidateInput);
        // Only hits from these bounded probes cause an anchored role read.
        const hits = new Set(candidates.map((row) => `${row.accountId}/${row.organizationId}`));
        const groups = new Map<string, RoleEvidence[]>();
        for (const row of roles) {
          const key = `${row.account_id}/${row.organization_id}`;
          const entries = groups.get(key) ?? [];
          entries.push(row);
          groups.set(key, entries);
        }
        const matched = [...groups].filter(([key]) => hits.has(key)).map(([, entries]) => entries);
        // Independent anchor reads borrow/release their own client. Bounded
        // batches never acquire a second client inside an anchored callback;
        // all settle before any resource checkout, including failure paths.
        for (let start = 0; start < matched.length; start += 4) {
          const results = await Promise.allSettled(
            matched.slice(start, start + 4).map(async (entries) => {
              const group = entries[0]!;
              const proofs = await accessCheckout(context.work, () =>
                withPermissionReadConnection(pool, deadline, async (client) => {
                  if (group.group_kind === 'realm')
                    return accessEvidence(
                      () => {
                        const input = { realmId: group.organization_id, accountId: group.account_id, at };
                        return accessOwnerWork(
                          context.work,
                          'Content AccessRealmRoleReader',
                          config.realmRoleReader?.work,
                          input,
                          () => config.realmRoleReader?.(client, input) ?? Promise.resolve(null),
                        );
                      },
                      false,
                      deadline,
                    );
                  const membershipInput = {
                    route: routeOf(group.organization_id),
                    organization_id: group.organization_id,
                    member_id: group.account_id,
                    at,
                  };
                  const rows = await accessNativeWork(context.work, 'membership', membershipInput, { groups: 1 }, () =>
                    membershipRead.run(client, membershipInput),
                  );
                  if (rows.length !== 2 || rows.some((r) => r.kind !== 'organization')) return null;
                  return rows;
                }),
              );
              if (
                !proofs ||
                proofs.length !== 2 ||
                new Set(proofs.map((r) => r.role)).size !== 2 ||
                proofs.some((r) => !['owner', 'member'].includes(r.role) || typeof r.member !== 'boolean' || !r.valid)
              )
                return false;
              for (const proof of proofs) {
                if (!proof.valid || typeof proof.member !== 'boolean') return false;
                const row = entries.find((r) => r.role === proof.role)!;
                row.member = proof.member;
                row.valid = proof.valid;
              }
              return true;
            }),
          );
          for (const result of results)
            if (result.status === 'rejected') {
              throwAccessUnavailable(result.reason, deadline);
              throwEvidenceFailure(result.reason);
            }
          // Per-id pages retain empty proof ranges so SQL denies only ids
          // that need an unresolved role. Ordinary page admission stays fail-closed.
          if (!perId && results.some((result) => result.status === 'rejected' || !result.value)) return evidence;
        }
      }
      // Short-lived account/assignment/membership observations never survive the
      // request deadline. The final SQL also checks their actual validity ranges
      // at T. The evidence deadline guards elapsed database time: databaseAt plus
      // the budget left when databaseAt was read, compared only with observed_at.
      // The wall-clock check above stays local.
      const origin = Date.parse(recorded.databaseAt);
      if (!Number.isFinite(origin)) return evidence;
      const databaseDeadline = new Date(origin + Math.max(0, deadline - recorded.observedAt)).toISOString();
      requireAccessDeadline(deadline);
      if (binding !== bind(actor, action, resource, page) || target.eligibility !== resource.eligibility)
        return evidence;
      prepared.set(evidence, {
        ...(emptySelfRead ? { emptySelfRead: true } : {}),
        policyCatalogue,
        ...(context.work ? { work: context.work } : {}),
        ...(time ? { time } : {}),
        ...(buyerEvidence ? { buyerEvidence } : {}),
        historyAccounts:
          actor.kind === 'anonymous'
            ? []
            : [
                {
                  accountRoute: routeOf(actor.accountId)!,
                  accountId: actor.accountId,
                  roles:
                    HISTORY_ROLE.actor |
                    (principalId === null || principalId === actor.accountId
                      ? HISTORY_ROLE.principal
                      : HISTORY_ROLE.delegate) |
                    (account?.operatorAccountId === null ? HISTORY_ROLE['acting-human'] : 0),
                },
                ...(principalId !== null && principalId !== actor.accountId
                  ? [{ accountRoute: routeOf(principalId)!, accountId: principalId, roles: HISTORY_ROLE.principal }]
                  : []),
              ],
        ownAccount,
        binding,
        deadline,
        databaseDeadline,
        principalId,
        assignmentRoute,
        assignmentRequestId,
        roles,
        anonymous: actor.kind === 'anonymous',
        grantRoles,
        scope: actor.kind === 'account' && actor.scopes.includes(action),
        admitsAnonymous: metadata.anonymous,
        capability: target.eligibility,
        verifyFloor,
      });
    } catch (error) {
      context.work?.fail(error);
      throwAccessUnavailable(error, deadline);
      throwEvidenceFailure(error);
      // Other unclassified evidence failures deny.
    }
    return evidence;
  }
  async function prepareReadDecisions(
    input: PrepareReadDecisionsInput,
    candidate?: CandidateCapture,
  ): Promise<ReadDecisions> {
    if (input.context.work && (!input.time || (input.context.time && input.context.time !== input.time)))
      input.context.work.unavailable('Access metered ReadDecisions requires the same live native AuthoritativeTime');
    const requested = [...input.actions];
    if (!validReadDecisionActions(input, actions)) throw new RangeError('Invalid read decision actions');
    const admitted = new Set(requested);
    const typeActions =
      input.typeActions && new Map([...input.typeActions].map(([type, values]) => [type, new Set(values)]));
    const grantRolesByAction = new Map(
      requested.map((action) => [
        action,
        [...catalogue.roles].filter(([, values]) => values.includes(action)).map(([role]) => role),
      ]),
    );
    const { actor, context } = input;
    const deadline = accessEvidenceDeadline(context.deadline);
    const source = permissionReadClient(context.pool, deadline);
    try {
      return await within(deadline, async () => {
        const account = actor.kind === 'account' ? config.accountEvidence(actor, context) : undefined;
        if (actor.kind === 'account' && (!account || !eligible(account, actor)))
          throw new AccessUnavailableError('overloaded');
        const identity =
          actor.kind === 'account' ? Object.freeze({ ...actor, scopes: Object.freeze([...actor.scopes]) }) : actor;
        const anonymousSubjectBatch =
          identity.kind === 'anonymous' &&
          !context.work &&
          !input.time &&
          !context.time &&
          !candidate &&
          !compiledPermissionChecks.getStore() &&
          !kindOriginalInvocation.getStore() &&
          admitted.size === 1 &&
          admitted.has('subject:read') &&
          (typeActions === undefined || typeActions.get('semantic.subject')?.has('subject:read') === true);
        const borrowedTime = anonymousSubjectBatch
          ? subjectDetailBatchPermissionTime(context, identity, deadline, config.clock)
          : undefined;
        const recorded =
          borrowedTime ??
          (await readPermissionTime(
            source,
            input.time ? () => new Date(authoritativeTimeValue(input.time!)) : config.clock,
            context.work,
          ));
        if (!recorded?.databaseAt) throw new AccessUnavailableError('overloaded');
        const at = candidate && input.time ? authoritativeTimeValue(input.time) : recorded.at;
        let principalId: string | null = null;
        let assignmentRoute: number | null = null;
        let assignmentRequestId: string | null = null;
        let assignmentValid: string | null = null;
        const members: { route: number; account_id: string }[] = [];
        if (identity.kind === 'account' && account) {
          if (account.operatorAccountId === null)
            members.push({ route: routeOf(identity.accountId), account_id: identity.accountId });
          if (identity.requestedBy !== null) {
            const request = requestedByPattern.exec(identity.requestedBy);
            if (!request) throw new AccessUnavailableError('overloaded');
            principalId = request[1]!;
            assignmentRoute = routeOf(principalId);
            assignmentRequestId = request[2]!;
            const assignmentInput = {
              route: assignmentRoute,
              principal_id: principalId,
              request_id: assignmentRequestId,
              actor_id: identity.accountId,
              at,
            };
            const assignment = await accessNativeWork(context.work, 'assignment', assignmentInput, {}, () =>
              assignmentRead.run(source, assignmentInput),
            );
            if (!assignment || assignment.kind !== 'actor' || assignment.state !== 'active' || assignment.fenced)
              throw new AccessUnavailableError('overloaded');
            if (candidate) {
              if (!assignment.valid) throw new AccessUnavailableError('overloaded');
              assignmentValid = assignment.valid;
            }
            if (principalId !== identity.accountId && assignment.operatorAccountId === null)
              members.push({ route: assignmentRoute, account_id: principalId });
            if (principalId === identity.accountId && assignment.operatorAccountId !== null) members.length = 0;
          }
        }
        const roles: RoleEvidence[] = [];
        if (members.length) {
          const inverseInput = { route: members[0]!.route, account_id: members[0]!.account_id, members };
          const inverse = await accessNativeWork(
            context.work,
            'inverse',
            inverseInput,
            { members: members.length, groups: MEMBERSHIP_LIMIT },
            () => readInverse(source, inverseInput),
          );
          for (const member of members) {
            const entries = inverse.filter((row) => row.accountId === member.account_id);
            if (!entries.length || entries.some((row) => !row.complete)) throw new AccessUnavailableError('overloaded');
            const groups = entries.filter((row) => row.id !== null || row.kind !== null);
            if (groups.length > MEMBERSHIP_LIMIT || new Set(groups.map((row) => row.id)).size !== groups.length)
              throw new AccessUnavailableError('overloaded');
            for (const group of groups) {
              if (
                !group.id ||
                !uuidPattern.test(group.id) ||
                group.id === member.account_id ||
                (group.kind !== 'organization' && group.kind !== 'realm')
              )
                throw new AccessUnavailableError('overloaded');
              for (const role of ['owner', 'member'] as const)
                roles.push({
                  account_id: member.account_id,
                  organization_id: group.id,
                  group_kind: group.kind,
                  role,
                  member: false,
                  valid: 'empty',
                });
            }
          }
        }
        const anchors = roles.filter((row) => row.role === 'owner');
        const organizations = anchors.filter((row) => row.group_kind === 'organization');
        if (organizations.length) {
          const first = organizations[0]!;
          const membershipInput = {
            route: routeOf(first.organization_id),
            organization_id: first.organization_id,
            member_id: first.account_id,
            at,
            pairs: organizations.map((row) => ({
              route: routeOf(row.organization_id),
              organization_id: row.organization_id,
              member_id: row.account_id,
            })),
          };
          const proofs = await accessNativeWork(
            context.work,
            'membership',
            membershipInput,
            { groups: organizations.length },
            () => membershipRead.run(source, membershipInput),
          );
          const indexed = new Map(
            proofs.map((proof) => [`${proof.accountId}/${proof.organizationId}/${proof.role}`, proof]),
          );
          if (proofs.length !== organizations.length * 2 || indexed.size !== proofs.length)
            throw new AccessUnavailableError('overloaded');
          for (const row of roles.filter((row) => row.group_kind === 'organization')) {
            const proof = indexed.get(`${row.account_id}/${row.organization_id}/${row.role}`);
            if (!proof || proof.kind !== 'organization' || typeof proof.member !== 'boolean' || !proof.valid)
              throw new AccessUnavailableError('overloaded');
            row.member = proof.member;
            row.valid = proof.valid;
          }
        }
        const realms = anchors.filter((row) => row.group_kind === 'realm');
        if (realms.length) {
          const realmInput = {
            pairs: realms.map((row) => ({ realmId: row.organization_id, accountId: row.account_id })),
            at,
          };
          const proofs = await accessOwnerWork(
            context.work,
            'Content AccessRealmRoleReader.batch',
            config.realmRoleReader?.batchWork,
            realmInput,
            () => {
              if (kindOriginalInvocation.getStore())
                throw new (AccessWorkUnavailableError())(
                  'Content AccessRealmRoleReader.batch: original Kind Source-eight-axis callback declaration',
                );
              return config.realmRoleReader?.batch?.(source, realmInput) ?? Promise.resolve(null);
            },
          );
          if (!proofs || proofs.length !== realms.length * 2) throw new AccessUnavailableError('overloaded');
          const indexed = new Map(proofs.map((proof) => [`${proof.accountId}/${proof.realmId}/${proof.role}`, proof]));
          if (indexed.size !== proofs.length) throw new AccessUnavailableError('overloaded');
          for (const row of roles.filter((row) => row.group_kind === 'realm')) {
            const proof = indexed.get(`${row.account_id}/${row.organization_id}/${row.role}`);
            if (!proof || typeof proof.member !== 'boolean' || !proof.valid)
              throw new AccessUnavailableError('overloaded');
            row.member = proof.member;
            row.valid = proof.valid;
          }
        }
        const origin = Date.parse(recorded.databaseAt);
        if (!Number.isFinite(origin)) throw new AccessUnavailableError('overloaded');
        const databaseDeadline = new Date(origin + Math.max(0, deadline - recorded.observedAt)).toISOString();
        requireAccessDeadline(deadline);
        // The permission clock query above already observed authoritative T. Mint
        // its opaque read token from that observation without a second SQL read.
        const time = input.time ?? (await mintPermissionReadTime(at));
        if (candidate) {
          const grantRoles = grantRolesByAction.get(candidate.action);
          if (identity.kind !== 'account' || !grantRoles) throw new AccessUnavailableError('overloaded');
          candidate.capture({
            time,
            principalId,
            assignmentValid,
            memberships: roles.map((role) => ({
              accountId: role.account_id,
              subject: { kind: role.group_kind, id: role.organization_id, role: role.role },
              member: role.member,
              valid: role.valid,
            })),
            grantRoles,
            globalReach: isGlobalReachAction(candidate.action),
          });
        }
        async function decide(
          client: AccessClient,
          batch: import('../request/access.ts').ReadDecisionInput,
          decisionTime?: AuthoritativeTime,
          borrowedScope?: string,
        ): Promise<Readonly<Record<string, AccessDecision>>> {
          const gate = borrowedScope !== undefined;
          if (context.work && decisionTime !== input.time)
            context.work.unavailable('Access metered ReadDecisions final T differs from its preparation window');
          if (
            !batch ||
            (!gate && !admitted.has(batch.action)) ||
            (!gate && typeActions !== undefined && !typeActions.get(batch.resourceType)?.has(batch.action)) ||
            typeof batch.resourceType !== 'string' ||
            !batch.resourceType.length ||
            !Array.isArray(batch.ids) ||
            batch.ids.length < 1 ||
            batch.ids.length > 200 ||
            batch.ids.some((id) => typeof id !== 'string' || readRoute(id) === null) ||
            new Set(batch.ids).size !== batch.ids.length
          )
            throw new RangeError('Invalid read decision batch');
          const ids = Object.freeze([...batch.ids]);
          const ownAccount = !gate && actions.get(batch.action)?.authority === 'own-account';
          if (
            ownAccount &&
            (identity.kind !== 'account' ||
              batch.resourceType !== 'access.account' ||
              batch.ids.length !== 1 ||
              batch.ids[0] !== identity.accountId)
          )
            throw new RangeError('Invalid own-account authority');
          const action = batch.action;
          const eligibility = batch.eligibility;
          try {
            requireAccessDeadline(deadline);
            return await within(deadline, async () => {
              const bounded = deadlineClient(client, deadline);
              const scope = identity.kind === 'account' && identity.scopes.includes(borrowedScope ?? batch.action);
              const policyCore = hasNativePolicyProfile(policyCatalogue, action, batch.resourceType);
              const formulaInput = {
                route: 0,
                resource_ids: [...ids],
                batch: true,
                include_explicit: scope,
                include_public: !gate && !policyCore && actions.get(action)!.anonymous,
                include_global: isGlobalReachAction(action),
                policy_core: policyCore,
                action,
                own_account: ownAccount,
                actor_id: identity.kind === 'account' ? identity.accountId : '',
                principal_id: principalId ?? '',
                assignment_route: assignmentRoute,
                assignment_request_id: assignmentRequestId,
                anonymous: policyCore ? identity.kind === 'anonymous' : !scope,
                floor: false,
                at: decisionTime ? authoritativeTimeValue(decisionTime) : '',
                roles,
                grant_roles: gate
                  ? [
                      ...resolveResourceRoles(
                        new Map([...actions, [action, { anonymous: false }]]),
                        config.resourceRoles,
                      ).roles,
                    ]
                      .filter(([, values]) => values.includes(action))
                      .map(([role]) => role)
                  : grantRolesByAction.get(action)!,
                deadline: databaseDeadline,
              };
              const rows = await accessNativeWork(
                context.work,
                'formula',
                formulaInput,
                {
                  targets: ids.length,
                  roles: roles.length,
                  members: identity.kind === 'account' ? (principalId ? 2 : 1) : 0,
                  grantRoles: formulaInput.grant_roles.length,
                  explicit: formulaInput.include_explicit,
                  public: formulaInput.include_public,
                  global: formulaInput.include_global,
                  assignment: assignmentRequestId !== null,
                },
                () => readFormula(bounded, formulaInput),
              );
              requireAccessDeadline(deadline);
              if (
                rows.length !== ids.length ||
                new Set(rows.map((row) => row.resourceId)).size !== ids.length ||
                rows.some(
                  (row) =>
                    typeof row.resourceId !== 'string' ||
                    !ids.includes(row.resourceId) ||
                    (policyCore ? typeof row.deadlineLive !== 'boolean' : typeof row.allowed !== 'boolean') ||
                    (!policyCore && typeof row.explicit !== 'boolean') ||
                    !row.at ||
                    !row.live,
                )
              )
                throw new AccessUnavailableError('overloaded');
              const eligibilityInput = { client: bounded, ids, at: rows[0]!.at! };
              const floor = eligibility
                ? await accessOwnerWork(
                    context.work,
                    'Resource ReadDecisionEligibility',
                    eligibility.work,
                    eligibilityInput,
                    () => eligibility(bounded, ids, eligibilityInput.at),
                  )
                : undefined;
              requireAccessDeadline(deadline);
              if (eligibility && (!floor || typeof floor !== 'object')) throw new AccessUnavailableError('overloaded');
              const result: Record<string, AccessDecision> = Object.create(null);
              for (const row of rows) {
                const id = row.resourceId;
                if (!id || (floor && typeof floor[id] !== 'boolean')) throw new AccessUnavailableError('overloaded');
                if (policyCore) {
                  const input = {
                    action,
                    resourceType: batch.resourceType,
                    anonymous: identity.kind === 'anonymous',
                    hasPrincipal: principalId !== null,
                    authenticatedBenefit: false,
                    scope,
                    floor: floor?.[id] === true,
                  };
                  const ordinary = decideNativePermission(policyCatalogue, { ...input, mode: 'ordinary' }, row);
                  const explicit =
                    scope && identity.kind === 'account'
                      ? decideNativePermission(policyCatalogue, { ...input, floor: false, mode: 'explicit' }, row)
                      : undefined;
                  result[id] = Object.freeze({
                    allowed: ordinary.decision === 'allow',
                    explicit: explicit !== undefined && explicit.decision === 'allow',
                  });
                } else {
                  result[id] = Object.freeze({
                    allowed: row.allowed || (floor?.[id] === true && row.publicAllowed === true),
                    explicit: row.explicit === true,
                  });
                }
              }
              return Object.freeze(result);
            });
          } catch (error) {
            context.work?.fail(error);
            throwAccessUnavailable(error, deadline);
            throw new AccessUnavailableError('overloaded');
          }
        }
        const handle: ReadDecisions = Object.freeze({
          decide: (client, batch, time) => decide(client, batch, time),
          async prepareAccountAuthority(requestedIds): Promise<AccountAuthority> {
            if (
              context.work &&
              ['account:read', 'account:update', 'account:manage'].some((action) => !admitted.has(action))
            )
              context.work.unavailable(
                'Access AccountAuthority current account/operator projection native work producer',
              );
            if (
              !requestedIds.length ||
              requestedIds.length > 100 ||
              new Set(requestedIds).size !== requestedIds.length ||
              requestedIds.some((id) => readRoute(id) === null) ||
              ['account:read', 'account:update', 'account:manage'].some(
                (action) => !admitted.has(action) || (typeActions && !typeActions.get('access.account')?.has(action)),
              )
            )
              throw new RangeError('Invalid Account authority batch');
            requireAccessDeadline(deadline);
            authoritativeTimeValue(time);
            const ids = Object.freeze([...requestedIds]);
            const subjects = new Map(
              (await readNativeAccountStates(source, ids, context.work)).map((row) => [row.id, row]),
            );
            const foreignIds = [
              ...new Set([
                ...(identity.kind === 'account' ? [identity.accountId] : []),
                ...[...subjects.values()].flatMap((row) =>
                  row.kind === 'actor' && row.operatorAccountId ? [row.operatorAccountId] : [],
                ),
              ]),
            ];
            type AccountState = Awaited<ReturnType<typeof readAccountActionStates>>[number];
            const foreign = new Map<string, AccountState>();
            for (let offset = 0; offset < foreignIds.length; offset += 100)
              for (const row of await readNativeAccountStates(
                source,
                foreignIds.slice(offset, offset + 100),
                context.work,
              ))
                foreign.set(row.id, row);
            const live = (row: AccountState | undefined) => row?.state === 'active' && !row.fenced;
            const acting = identity.kind === 'account' ? foreign.get(identity.accountId) : undefined;
            const currentActor =
              identity.kind === 'account' &&
              live(acting) &&
              acting?.kind === 'actor' &&
              Number.isSafeInteger(identity.authnEpoch) &&
              identity.authnEpoch >= 1 &&
              BigInt(acting.minimumAuthnEpoch) <= BigInt(identity.authnEpoch);
            const anchors = new Map<string, Set<string>>();
            const add = (action: string, id: string) => {
              const values = anchors.get(action) ?? new Set<string>();
              values.add(id);
              anchors.set(action, values);
            };
            for (const subject of subjects.values()) {
              if (!live(subject)) continue;
              const anchor = accountProfileAuthorityAnchor(subject, subject.id);
              add(anchor.action, anchor.id);
              if (identity.kind === 'account' && subject.id === identity.accountId) {
                add('account:read', subject.id);
                add('account:update', subject.id);
              }
              if (subject.kind === 'organization') add('account:manage', subject.id);
            }
            const answers = new Map<string, Readonly<Record<string, AccessDecision>>>();
            if (currentActor && !context.work)
              for (const [action, keys] of anchors)
                answers.set(
                  action,
                  await decide(source, { action, resourceType: 'access.account', ids: [...keys] }, time),
                );
            requireAccessDeadline(deadline);
            authoritativeTimeValue(time);
            // The handle binds identity, T, actions, full target keys and CURRENT
            // operator relationship. Metered grants are evaluated only at final T.
            return Object.freeze({
              async decide(client, batch, decisionTime = time) {
                if (
                  (context.work && decisionTime !== time) ||
                  authoritativeTimeValue(decisionTime) !== authoritativeTimeValue(time) ||
                  !['profile', 'self', 'verification'].includes(batch.kind) ||
                  !['account:read', 'account:update'].includes(batch.action) ||
                  (batch.kind === 'profile' && batch.action !== 'account:update') ||
                  !batch.ids.length ||
                  batch.ids.length > 100 ||
                  new Set(batch.ids).size !== batch.ids.length ||
                  batch.ids.some((id) => !ids.includes(id))
                )
                  throw new RangeError('Invalid Account authority binding');
                return within(deadline, async () => {
                  // No pool checkout or foreign callback is hidden in final work.
                  // All full-key statements use the caller's supplied read client.
                  const finalForeign = context.work ? new Map<string, AccountState>() : foreign;
                  if (context.work) {
                    for (let offset = 0; offset < foreignIds.length; offset += 100)
                      for (const row of await readNativeAccountStates(
                        deadlineClient(client, deadline),
                        foreignIds.slice(offset, offset + 100),
                        context.work,
                      ))
                        finalForeign.set(row.id, row);
                  }
                  const finalActing = identity.kind === 'account' ? finalForeign.get(identity.accountId) : undefined;
                  const finalActor =
                    currentActor &&
                    (!context.work ||
                      (live(finalActing) &&
                        finalActing?.kind === 'actor' &&
                        finalActing.operatorAccountId === acting?.operatorAccountId &&
                        BigInt(finalActing.minimumAuthnEpoch) <=
                          BigInt(identity.kind === 'account' ? identity.authnEpoch : 0)));
                  const finalAnswers = context.work
                    ? new Map<string, Readonly<Record<string, AccessDecision>>>()
                    : answers;
                  if (context.work && finalActor)
                    for (const [action, keys] of anchors)
                      finalAnswers.set(
                        action,
                        await decide(client, { action, resourceType: 'access.account', ids: [...keys] }, decisionTime),
                      );
                  const current = new Map(
                    (await readNativeAccountStates(deadlineClient(client, deadline), batch.ids, context.work)).map(
                      (row) => [row.id, row],
                    ),
                  );
                  const result: Record<string, AccountAuthorityDecision> = Object.create(null);
                  for (const id of batch.ids) {
                    const before = subjects.get(id);
                    const row = current.get(id);
                    const profile = accountProfileAuthorityAnchor(before, id);
                    let action = batch.action;
                    let anchor = id;
                    let eligible =
                      finalActor &&
                      live(row) &&
                      row?.kind === before?.kind &&
                      row?.operatorAccountId === before?.operatorAccountId;
                    if (batch.kind === 'profile') {
                      action = profile.action;
                      anchor = profile.id;
                      eligible = eligible && (!profile.operatorId || live(finalForeign.get(profile.operatorId)));
                    } else if (batch.kind === 'self') {
                      eligible = eligible && identity.kind === 'account' && identity.accountId === id;
                    } else {
                      const self = identity.kind === 'account' && identity.accountId === id;
                      action = self ? batch.action : 'account:manage';
                      eligible =
                        eligible &&
                        finalActing?.operatorAccountId === null &&
                        ((self && row?.kind === 'actor') || (!self && row?.kind === 'organization'));
                    }
                    const answer = finalAnswers.get(action)?.[anchor];
                    result[id] = Object.freeze({
                      action,
                      allowed: eligible && answer?.allowed === true,
                      explicit: eligible && answer?.explicit === true,
                    });
                  }
                  requireAccessDeadline(deadline);
                  authoritativeTimeValue(decisionTime);
                  return Object.freeze(result);
                }).catch((error: unknown) => {
                  context.work?.fail(error);
                  throw error;
                });
              },
            });
          },
        });
        if (
          typeActions &&
          !context.work &&
          !candidate &&
          !context.time &&
          !input.time &&
          identity.kind === 'account' &&
          identity.requestedBy === null &&
          account?.operatorAccountId === null &&
          principalId === null &&
          assignmentRequestId === null &&
          members.length === 1 &&
          roles.length === 0 &&
          !compiledPermissionChecks.getStore() &&
          !kindOriginalInvocation.getStore()
        ) {
          installDirectViewerReader(handle, (client, request) => {
            const { type, ids, readAction } = request;
            if (
              request.time !== time ||
              hasLiveCommandTransaction(client) ||
              (type !== 'content.thread' && type !== 'content.post') ||
              readAction !== (type === 'content.post' ? 'post:read' : 'thread:read') ||
              !ids.length ||
              ids.length > 21 ||
              new Set(ids).size !== ids.length ||
              ids.some((id) => readRoute(id) === null || id === GLOBAL_CONTEXT.id) ||
              request.actions.length > 16 ||
              new Set(request.actions).size !== request.actions.length
            )
              return;
            // The original loop handles every ineligible profile. A dispatched packet is never retried.
            const selected = request.actions.flatMap((action) => {
              const grants = grantRolesByAction.get(action);
              if (
                !grants ||
                !admitted.has(action) ||
                !typeActions.get(type)?.has(action) ||
                actions.get(action)?.authority === 'own-account' ||
                grants.includes('semantic.subject.classification_ballot_standing') ||
                !hasNativePolicyProfile(policyCatalogue, action, type)
              )
                return [];
              return [{ action, grant_roles: grants, reach: isGlobalReachAction(action) }];
            });
            if (selected.length < 2) return;
            return ordinaryViewerActions(
              client,
              request,
              selected,
              directViewerPolicy(policyCatalogue),
              identity.accountId,
              identity.scopes,
              deadline,
              databaseDeadline,
            );
          });
        }
        if (anonymousSubjectBatch) installAnonymousSubjectRead(handle, policyCatalogue, deadline, databaseDeadline);
        readEvidence.set(handle, {
          time,
          async gate(client, action, clientAction, resource) {
            if (!/^gate:(?:any|[a-z][a-z_-]{0,62})$/.test(action)) return false;
            const result = await decide(
              client,
              { action, resourceType: 'semantic.context', ids: [resource.id] },
              time,
              clientAction,
            );
            return result[resource.id]?.allowed === true;
          },
        });
        return handle;
      });
    } catch (error) {
      context.work?.fail(error);
      throwAccessUnavailable(error, deadline);
      throw new AccessUnavailableError('overloaded');
    }
  }
  const access: NativePermissionAccess = {
    kindAudience: createKindAudienceOriginal({
      ...(config.kindOriginal ? { identity: config.kindOriginal } : {}),
      formulaDigest:
        'sha256:' +
        createHash('sha256')
          .update(
            JSON.stringify([
              permissionRead.sql,
              inverseRead.sql,
              assignmentRead.sql,
              membershipRead.sql,
              [...actions],
              [...catalogue.roles],
              MEMBERSHIP_LIMIT,
            ]),
          )
          .digest('hex'),
      formulaBound: (request) =>
        kindOriginalFormulaPlan(request.actor, request.context, actions, config.resourceRoles).access,
      formulaOverhead: (request) =>
        kindOriginalFormulaPlan(request.actor, request.context, actions, config.resourceRoles).overhead,
      prepareFormula: (input) => kindOriginalInvocation.run(true, () => prepareReadDecisions(input)),
      async gates(request, root) {
        const state = await readExposure(
          request.context.pool,
          'collections',
          request.context.time,
          request.context.deadline,
          request.context.work,
          request.context.time,
        );
        if (state.open) return true;
        if (request.actor.kind !== 'account') return false;
        return accessCheckout(request.context.work, () =>
          withPermissionReadConnection(request.context.pool, request.context.deadline, async (client) => {
            for (const action of ['gate:collections', 'gate:any'])
              if (await authorizePreparedReadGate(root, client, action, 'collection:read', GLOBAL_CONTEXT)) return true;
            return false;
          }),
        );
      },
    }),
    prepareReadDecisions,
    async readActionGrantFacts(input, action) {
      let captured: ActionGrantOperandFacts | undefined;
      await prepareReadDecisions(input, { action, capture: (facts) => (captured = facts) });
      if (!captured) throw new AccessUnavailableError('overloaded');
      return captured;
    },
    replayAuthorization: (action) => actions.get(action)?.replay,
    authenticate:
      config.authenticate ??
      (async () => {
        throw new AuthenticationError(401, 'Bearer error="invalid_token"');
      }),
    prepare: (actor, action, resource, context) => preparePermission(actor, action, resource, context),
    preparePoint: (actor, action, resource, context) =>
      preparePermission(actor, action, resource, context, undefined, false, true),
    preparePage(actor, action, input, context) {
      const page = resourcePage(input);
      return preparePermission(actor, action, { route: page.route, id: page.ids[0]! }, context, page);
    },
    async authorizePage(client, actor, action, input, evidence, time) {
      const page = resourcePage(input);
      const resource = { route: page.route, id: page.ids[0]! };
      const { allowed } = await checkPreparedPermission(
        client,
        actor,
        action,
        resource,
        evidence,
        time,
        config.clock,
        page,
      );
      const use = allowed ? governanceReachUse(evidence, actor, action, resource) : undefined;
      if (use && hasLiveCommandTransaction(client) && !recordGovernanceReachUse(client, use)) return false;
      return allowed;
    },
    async authorizeExplicit(client, actor, action, target, evidence, time) {
      const page = 'ids' in target ? resourcePage(target) : undefined;
      const resource = page ? { route: page.route, id: page.ids[0]! } : (target as Resource);
      const decision = await checkPreparedPermission(
        client,
        actor,
        action,
        resource,
        evidence,
        time,
        config.clock,
        page,
        true,
      );
      const use = decision.allowed ? governanceReachUse(evidence, actor, action, resource) : undefined;
      if (use && hasLiveCommandTransaction(client) && !recordGovernanceReachUse(client, use))
        return { allowed: false, explicit: false };
      return { allowed: decision.allowed, explicit: decision.explicit };
    },
    async authorize(client, actor, action, resource, evidence, time) {
      const allowed = await checkPermission(client, actor, action, resource, evidence, time, config.clock);
      const use = allowed ? governanceReachUse(evidence, actor, action, resource) : undefined;
      // Standalone checks have no write effect. Command authorizers that prove
      // on another connection must retain this same use and record it later.
      if (use && hasLiveCommandTransaction(client) && !recordGovernanceReachUse(client, use)) return false;
      return allowed;
    },
  };
  if (actions.get('subject:read')?.anonymous && config.clock)
    installPublicSubjectPolicy(access, {
      catalogue: policyCatalogue,
      clock: config.clock,
      ordinary: () => !compiledPermissionChecks.getStore() && !kindOriginalInvocation.getStore(),
    });
  installPreparedAccessCheckWork(access, preparedCheckWork);
  installAccountStandingCheck(access, async ({ accountId, action, target, context }) => {
    const page = 'ids' in target ? resourcePage(target) : undefined;
    const resource = page ? { route: page.route, id: page.ids[0]! } : (Object.freeze({ ...target }) as Resource);
    const ids = page?.ids ?? [resource.id];
    const denied = () => Object.freeze(Object.fromEntries(ids.map((id) => [id, false])));
    const deadline = accessEvidenceDeadline(context.deadline, ACCESS_EVIDENCE_TTL_MS);
    try {
      requireAccessDeadline(deadline);
      if (!uuidPattern.test(accountId)) return denied();
      // Copy only the admitted fields. In particular, an effect's command T and
      // any caller-provided session/delegation fields cannot enter this check.
      const currentContext: AccessContext = {
        pool: context.pool,
        deadline,
        ...(context.work ? { work: context.work } : {}),
      };
      const source = permissionReadClient(context.pool, deadline);
      return await within(deadline, async () => {
        const account = context.work
          ? await readNativePermissionAccount(source, accountId, context.work)
          : await readAccount(source, routeOf(accountId), accountId);
        if (!account || account.kind !== 'actor' || account.state !== 'active' || account.fenced) return denied();
        const authnEpoch = Number(account.minimumAuthnEpoch > 1n ? account.minimumAuthnEpoch : 1n);
        if (!Number.isSafeInteger(authnEpoch)) return denied();
        const actor: AccountActor = Object.freeze({
          kind: 'account',
          accountId,
          clientId: STANDING_CLIENT_ID,
          scopes: standingScopes,
          requestedBy: null,
          authnEpoch,
        });
        standingAccounts.set(actor, account);
        let ownedTime: AuthoritativeTime | undefined;
        try {
          if (context.work) {
            // Retain the native time checkout and statement charges, then mint
            // this call's time only from that released observation.
            const recorded = await accessCheckout(context.work, () =>
              readPermissionTime(source, config.clock, context.work),
            );
            if (!recorded) throw new AccessUnavailableError('overloaded');
            ownedTime = await mintPermissionReadTime(recorded.at);
            currentContext.time = ownedTime;
          }
          const evidence = await preparePermission(actor, action, resource, currentContext, page, true);
          return await accessCheckout(context.work, () =>
            withPermissionReadConnection(currentContext.pool, deadline, async (client) => {
              const decision = await checkPreparedPermission(
                client,
                actor,
                action,
                resource,
                evidence,
                ownedTime,
                config.clock,
                page,
              );
              return decision.decisions ?? denied();
            }),
          );
        } finally {
          if (ownedTime) releaseOperationalTime(ownedTime);
          standingAccounts.delete(actor);
        }
      });
    } catch (error) {
      context.work?.fail(error);
      throwAccessUnavailable(error, deadline);
      throwEvidenceFailure(error);
      return denied();
    }
  });
  installResourceRoleCatalogue(access, catalogue);
  return access;
}

/** Prepare each proposed permission before checkout, then check all of them on
 * every attempt. This deliberately provides no grant mutation or HTTP helper.
 * The command separately checks its registered grant-management action.
 */
export async function checkDelegationBounds(
  access: Access,
  actor: Actor,
  actions: readonly string[],
  resource: Resource,
  context: AccessContext,
): Promise<AccessCheck> {
  try {
    if (actions.length === 0) return async () => false;
    const checks: AccessCheck[] = [];
    for (const action of new Set(actions)) checks.push(await accessCheck(access, actor, action, resource, context));
    return async (client, time) => {
      try {
        for (const check of checks) if (!(await check(client, time))) return false;
        return true;
      } catch (error) {
        throwAccessUnavailable(error, context.deadline);
        throwEvidenceFailure(error);
        return false;
      }
    };
  } catch (error) {
    throwAccessUnavailable(error, context.deadline);
    throwEvidenceFailure(error);
    return async () => false;
  }
}
