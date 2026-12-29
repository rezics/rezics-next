import {
  prepareAccountIdentityReversalSettlement,
  recordAccountIdentityReversalSettlement,
} from './agent-verification-identity-reversal.ts';
import {
  recordAccountIdentitySource,
  probeAccountIdentityPublication,
  readOriginalAgentIdentityDecision,
  publishedAccountIdentityUndo,
  accountIdentityUnavailable,
} from './agent-verification-identity.ts';
import {
  AgentVerificationConflictError,
  approveAgentRelationship,
  claimChanged,
  declareAgentHistory,
  type ClaimRelationship,
  type ClaimVisibility,
} from './agent-claim-store.ts';
export { AgentVerificationConflictError } from './agent-claim-store.ts';
import { agentIdentityMaintenance } from './adapters/bind.ts';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { CommandOutcome } from '../command/command.ts';
import { principalCommandIdentity, runCommand, noEffect } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { requestDigest } from '../http/request.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import type { AccessClient } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import {
  prepareReadDecisions,
  type Access,
  type AccessContext,
  type AccountAuthority,
  type Actor,
  type ReadDecisions,
  type Resource,
} from './check.ts';
import { resourceAuthorization } from './resource-authorization.ts';
import { PLATFORM_RESOURCE } from './bootstrap-governance.ts';
import { viewerActionReadTime } from './read-bindings.ts';
import { withManagedAdviceReadSnapshot } from './managed-advice-read-connection.ts';
import { AccessUnavailableError, classifyUnavailability, requireAccessDeadline } from './unavailable.ts';
import { withConnection } from '../database/pool.ts';
import globalRead from './bootstrap-governance-read.sql';
import accountRead from './agent-verification-account-read.sql';
import insertRequest from './agent-verification-request-insert.sql';
import requestRead from './agent-verification-request-read.sql';
import latestRequest from './agent-verification-request-latest.sql';
import pendingAccountRead from './agent-verification-pending-account-read.sql';
import pendingPage from './agent-verification-pending-page.sql';
import withdrawRequest from './agent-verification-withdraw.sql';
import decideRequest from './agent-verification-decision.sql';
import accountPending from './agent-verification-account-pending.sql';
import accountComplete from './agent-verification-account-complete.sql';
import accountClear from './agent-verification-account-clear.sql';
import accountReverse from './agent-verification-account-reverse.sql';
import agentPageDelete from './agent-verification-page-delete.sql';
import agentPageInsert from './agent-verification-page-insert.sql';
import requestApproved from './agent-verification-request-approved.sql';
import requestFailed from './agent-verification-request-failed.sql';

export type AccountVerificationLink = { label: string; url: string };
export type AgentVerificationRequestInput = {
  accountId: string;
  subject: string;
  relationship?: 'self' | ClaimRelationship;
  visibility?: ClaimVisibility;
  statement: string;
  links: readonly AccountVerificationLink[];
  key: string;
};
export type AgentVerificationState = 'pending' | 'approving' | 'approved' | 'rejected' | 'withdrawn' | 'failed';
export type AgentVerificationRequest = {
  id: string;
  accountId: string;
  accountKind: 'actor' | 'organization';
  requestedBy: string | null;
  catalogueSubjectId: string;
  relationship: 'self' | ClaimRelationship;
  visibility: ClaimVisibility;
  statement: string;
  links: AccountVerificationLink[];
  state: AgentVerificationState;
  reason: string | null;
  problem: { type: string; detail: string } | null;
  decisionReceiptId: string | null;
  decidedBy: string | null;
  createdAt: string;
  updatedAt: string;
};
export type PendingVerificationPage = { verificationRequests: AgentVerificationRequest[]; next: string | null };
export type AgentVerificationViewerAction = { action: string; operations: string[] };
export type AgentVerificationStatus = {
  verificationRequest: AgentVerificationRequest | null;
  viewerActions: AgentVerificationViewerAction[];
};

const REQUEST_OPERATION = 'account.request_verification';
const WITHDRAW_OPERATION = 'account.withdraw_verification';
const TERMINAL_REQUEST_STATES = new Set<AgentVerificationState>(['approved', 'withdrawn', 'failed', 'rejected']);
const ACCOUNT_AUTHORITY_ACTIONS = new Set(['account:read', 'account:update', 'account:manage']);

export type VerificationAccount = {
  route: number;
  accountId: string;
  kind: 'actor' | 'organization';
  state: 'pending' | 'active' | 'suspended' | 'deleted';
  fenced: boolean;
  operatorAccountId: string | null;
  minimumAuthnEpoch: string;
  agentVerified: boolean;
  agentSubjectId: string | null;
  agentVerificationReceiptId: string | null;
  pendingAgentSubjectId: string | null;
  pendingAgentReceiptId: string | null;
};

type VerificationRow = {
  id: string;
  accountId: string;
  accountKind: 'actor' | 'organization';
  requestedBy: string | null;
  catalogueSubjectId: string;
  relationship: 'self' | ClaimRelationship;
  visibility: ClaimVisibility;
  statement: string;
  links: unknown;
  state: AgentVerificationState;
  reason: string | null;
  problemType: string | null;
  problemDetail: string | null;
  decisionReceiptId: string | null;
  decidedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type VerificationContext = AccessContext & { actor: Actor };
const FIRST_CREATED_AT = '0001-01-01 00:00:00+00';
const FIRST_REQUEST_ID = '00000000-0000-0000-0000-000000000000';

export class AgentVerificationDeniedError extends Error {
  constructor() {
    super('Account agent verification is not authorized');
    this.name = 'AgentVerificationDeniedError';
  }
}

export class AgentVerificationAccountError extends Error {
  readonly problemType = 'account_verification_unavailable';

  constructor(message: string) {
    super(message);
    this.name = 'AgentVerificationAccountError';
  }
}

export class AgentVerificationPageConflictError extends Error {
  readonly problemType = 'agent_verification_page_conflict';

  constructor() {
    super('The catalogue subject already points to another verification');
    this.name = 'AgentVerificationPageConflictError';
  }
}

function rows<T>(result: T[] | T | null | undefined): T[] {
  return result == null ? [] : Array.isArray(result) ? result : [result];
}

function asRequest(row: VerificationRow): AgentVerificationRequest {
  return {
    id: row.id,
    accountId: row.accountId,
    accountKind: row.accountKind,
    requestedBy: row.requestedBy,
    catalogueSubjectId: row.catalogueSubjectId,
    relationship: row.relationship,
    visibility: row.visibility,
    statement: row.statement,
    links: row.links as AccountVerificationLink[],
    state: row.state,
    reason: row.reason,
    problem: row.problemType && row.problemDetail ? { type: row.problemType, detail: row.problemDetail } : null,
    decisionReceiptId: row.decisionReceiptId,
    decidedBy: row.decidedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function validLinks(value: unknown): value is readonly AccountVerificationLink[] {
  if (!Array.isArray(value) || value.length > 5) return false;
  return value.every((entry) => {
    if (
      entry === null ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      Object.keys(entry).some((key) => key !== 'label' && key !== 'url')
    )
      return false;
    const { label, url } = entry as Record<string, unknown>;
    if (
      typeof label !== 'string' ||
      Array.from(label).length < 1 ||
      Array.from(label).length > 64 ||
      typeof url !== 'string' ||
      Array.from(url).length > 2048
    )
      return false;
    if (!/^https:\/\/[^/@\s]+(?:[/?#]|$)/i.test(url) || /[\u0000-\u0020\u007f]/.test(url)) return false;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && parsed.hostname.length > 0 && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  });
}

function validRequestInput(input: AgentVerificationRequestInput): boolean {
  return (
    routeOf(input.accountId) !== null &&
    routeOf(input.subject) !== null &&
    input.subject !== input.accountId &&
    (input.relationship === undefined || ['self', 'pen_name', 'representative'].includes(input.relationship)) &&
    (input.visibility === undefined ||
      input.visibility === 'public' ||
      (input.visibility === 'private' &&
        (input.relationship === 'pen_name' || input.relationship === 'representative'))) &&
    typeof input.statement === 'string' &&
    Array.from(input.statement).length >= 1 &&
    Array.from(input.statement).length <= 2000 &&
    validLinks(input.links) &&
    typeof input.key === 'string' &&
    input.key.length >= 1 &&
    input.key.length <= 255
  );
}

function currentActorAccount(account: VerificationAccount | null, actor: Extract<Actor, { kind: 'account' }>): boolean {
  return (
    account !== null &&
    account.accountId === actor.accountId &&
    account.kind === 'actor' &&
    account.state === 'active' &&
    !account.fenced &&
    BigInt(account.minimumAuthnEpoch) <= BigInt(actor.authnEpoch)
  );
}

export function humanAccount(account: VerificationAccount | null, actor: Extract<Actor, { kind: 'account' }>): boolean {
  return currentActorAccount(account, actor) && account?.operatorAccountId === null;
}

export function freshAccountAuthorization(
  access: Access,
  actor: Actor,
  accountId: string,
  action: string,
  context: VerificationContext,
  purpose: 'self' | 'release' | 'secondary' = 'self',
  home = 0,
) {
  const route = routeOf(accountId);
  if (actor.kind !== 'account' || route === null || context.pool === undefined)
    throw new AgentVerificationDeniedError();
  const resource: Resource = { route, id: accountId };
  return resourceAuthorization({
    access,
    actor,
    action,
    anchor: {
      resource,
      async validate(client) {
        const target = await accountRead.run(client, { route, account_id: accountId });
        const actingRoute = routeOf(actor.accountId);
        if (actingRoute === null) return false;
        const acting =
          actor.accountId === accountId
            ? (target as VerificationAccount | null)
            : ((await accountRead.run(client, {
                route: actingRoute,
                account_id: actor.accountId,
              })) as VerificationAccount | null);
        if (!(purpose === 'release' ? currentActorAccount(acting, actor) : humanAccount(acting, actor))) return false;
        return (
          target?.state === 'active' &&
          !target.fenced &&
          ((actor.accountId === accountId && target.kind === 'actor') ||
            (actor.accountId !== accountId && target.kind === 'organization')) &&
          (purpose !== 'self' ||
            (!target.agentVerified &&
              target.agentSubjectId === null &&
              target.pendingAgentSubjectId === null &&
              target.pendingAgentReceiptId === null))
        );
      },
    },
    context: { ...context, partition: purpose === 'release' ? partitionOf(route) : home },
  });
}

export function globalCommandAuthorization(access: Access, actor: Actor, context: VerificationContext, partition = 0) {
  if (actor.kind !== 'account' || context.pool === undefined) throw new AgentVerificationDeniedError();
  return resourceAuthorization({
    access,
    actor,
    action: 'account:verify_agent',
    anchor: {
      resource: PLATFORM_RESOURCE,
      async validate(client) {
        const row = await globalRead.run(client, {
          route: PLATFORM_RESOURCE.route,
          resource_id: PLATFORM_RESOURCE.id,
        });
        return row?.global === true;
      },
    },
    context: { ...context, partition },
  });
}

export async function authorizeRead(
  pool: Pool,
  access: Access,
  actor: Actor,
  action: string,
  resource: Resource,
  context: VerificationContext,
  validate: (client: AccessClient) => Promise<boolean>,
  read: (client: AccessClient) => Promise<unknown>,
): Promise<{ allowed: boolean; value?: unknown }> {
  if (actor.kind !== 'account' || !access.prepare || context.pool !== pool) return { allowed: false };
  const evidence = await access.prepare(actor, action, resource, context);
  if (evidence === null || evidence === undefined) return { allowed: false };
  return withManagedAdviceReadSnapshot(pool, context.deadline, async (client) => {
    if (!(await validate(client))) return { allowed: false };
    if (!(await access.authorize(client, actor, action, resource, evidence))) return { allowed: false };
    return { allowed: true, value: await read(client) };
  });
}

/** One status lookup for the actor's own latest request or a managed organization. */
export async function readLatestAgentVerificationRequest(
  pool: Pool,
  access: Access,
  context: VerificationContext,
  accountId: string,
): Promise<AgentVerificationRequest | null> {
  const route = routeOf(accountId);
  const { actor } = context;
  if (route === null || actor.kind !== 'account') throw new AgentVerificationDeniedError();
  const action = actor.accountId === accountId ? 'account:read' : 'account:manage';
  const result = await authorizeRead(
    pool,
    access,
    actor,
    action,
    { route, id: accountId },
    context,
    async (client) => {
      const target = (await accountRead.run(client, { route, account_id: accountId })) as VerificationAccount | null;
      const actorRoute = routeOf(actor.accountId);
      const acting =
        actorRoute === null
          ? null
          : actor.accountId === accountId
            ? target
            : ((await accountRead.run(client, {
                route: actorRoute,
                account_id: actor.accountId,
              })) as VerificationAccount | null);
      return (
        humanAccount(acting, actor) &&
        target?.state === 'active' &&
        ((actor.accountId === accountId && target.kind === 'actor') ||
          (actor.accountId !== accountId && target.kind === 'organization'))
      );
    },
    (client) => latestRequest.run(client, { account_id: accountId }),
  );
  if (!result.allowed) throw new AgentVerificationDeniedError();
  const row = rows<VerificationRow>(result.value as VerificationRow[] | VerificationRow | null)[0];
  return row ? asRequest(row) : null;
}

function serializeVerificationActions(action: string, operations: string[]): AgentVerificationViewerAction[] {
  const unique = [...new Set(operations)].sort();
  return unique.length ? [{ action, operations: unique }] : [];
}

function requestCommandEligible(
  account: VerificationAccount | null,
  request: AgentVerificationRequest | null,
): boolean {
  // A canonical page does not consume the account's ability to claim a different byline.
  if (!account) return false;
  return request === null || TERMINAL_REQUEST_STATES.has(request.state);
}

function withdrawCommandEligible(request: AgentVerificationRequest | null): boolean {
  return request?.state === 'pending';
}

async function unreadVerificationAdvice(
  pool: Pool,
  access: Access,
  context: VerificationContext,
  accountId: string,
): Promise<AgentVerificationStatus> {
  requireAccessDeadline(context.deadline);
  return {
    verificationRequest: await readLatestAgentVerificationRequest(pool, access, context, accountId),
    viewerActions: [],
  };
}

class VerificationAdviceFallbackError extends Error {}

function adviceUnavailable(error: unknown): boolean {
  return error instanceof AccessUnavailableError || classifyUnavailability(error) !== undefined;
}

/** Private latest request plus closed request/withdraw advice. Advice never grants command authority. */
export async function readAgentVerificationStatus(
  pool: Pool,
  access: Access,
  context: VerificationContext,
  accountId: string,
): Promise<AgentVerificationStatus> {
  const route = routeOf(accountId);
  const { actor } = context;
  if (route === null || actor.kind !== 'account') throw new AgentVerificationDeniedError();
  let decisions: ReadDecisions;
  try {
    decisions = await prepareReadDecisions(access, {
      actor,
      actions: ACCOUNT_AUTHORITY_ACTIONS,
      typeActions: new Map([['access.account', ACCOUNT_AUTHORITY_ACTIONS]]),
      context,
    });
  } catch (error) {
    if (!adviceUnavailable(error)) throw error;
    return unreadVerificationAdvice(pool, access, context, accountId);
  }
  if (!decisions.prepareAccountAuthority) return unreadVerificationAdvice(pool, access, context, accountId);
  let authority: AccountAuthority;
  let time: ReturnType<typeof viewerActionReadTime>;
  try {
    authority = await decisions.prepareAccountAuthority([accountId]);
    time = viewerActionReadTime(access, context);
  } catch (error) {
    if (!adviceUnavailable(error)) throw error;
    return unreadVerificationAdvice(pool, access, context, accountId);
  }
  try {
    return await withManagedAdviceReadSnapshot(pool, context.deadline, async (client) => {
      const readable = await authority.decide(
        client,
        { kind: 'verification', action: 'account:read', ids: [accountId] },
        time,
      );
      if (!readable[accountId]?.allowed) throw new AgentVerificationDeniedError();
      const row = rows<VerificationRow>(await latestRequest.run(client, { account_id: accountId }))[0];
      const verificationRequest = row ? asRequest(row) : null;
      const target = (await accountRead.run(client, {
        route,
        account_id: accountId,
      })) as VerificationAccount | null;
      let viewerActions: AgentVerificationViewerAction[] = [];
      let writable: Awaited<ReturnType<AccountAuthority['decide']>>;
      try {
        writable = await authority.decide(
          client,
          { kind: 'verification', action: 'account:update', ids: [accountId] },
          time,
        );
      } catch (error) {
        if (error instanceof AgentVerificationDeniedError) throw error;
        if (!adviceUnavailable(error)) throw error;
        throw new VerificationAdviceFallbackError('Verification update advice is unavailable');
      }
      const write = writable[accountId];
      if (write?.allowed) {
        const operations: string[] = [];
        if (requestCommandEligible(target, verificationRequest)) operations.push(REQUEST_OPERATION);
        if (withdrawCommandEligible(verificationRequest)) operations.push(WITHDRAW_OPERATION);
        viewerActions = serializeVerificationActions(write.action, operations);
      }
      requireAccessDeadline(context.deadline);
      return { verificationRequest, viewerActions };
    });
  } catch (error) {
    if (error instanceof VerificationAdviceFallbackError)
      return unreadVerificationAdvice(pool, access, context, accountId);
    throw error;
  }
}

/** Pending governance page; the partial index excludes every decided request. */
export async function readPendingAgentVerificationRequests(
  pool: Pool,
  access: Access,
  context: VerificationContext,
  tokens: KeyRing,
  input: { limit?: number; cursor?: string },
  at: Date,
): Promise<PendingVerificationPage> {
  const { actor } = context;
  if (actor.kind !== 'account') throw new AgentVerificationDeniedError();
  const limit = input.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new ProblemError('invalid_request');
  if (!Number.isFinite(at.getTime())) throw new ProblemError('invalid_request');
  const binding = {
    route: 'GET /v1/verification-requests',
    viewer: actor.accountId,
    query: { state: 'pending', sort: 'created_at:asc,request_id:asc', limit },
  };
  let afterCreated = FIRST_CREATED_AT;
  let afterRequest = FIRST_REQUEST_ID;
  if (input.cursor !== undefined) {
    const decoded = await decodeListCursor(tokens, binding, input.cursor, at);
    if (
      !decoded.ok ||
      decoded.epoch !== 1 ||
      decoded.after.length !== 2 ||
      typeof decoded.after[0] !== 'string' ||
      typeof decoded.after[1] !== 'string' ||
      routeOf(decoded.after[1]) !== 0
    )
      throw new ProblemError('invalid_cursor');
    afterCreated = decoded.after[0];
    afterRequest = decoded.after[1];
  }
  const result = await authorizeRead(
    pool,
    access,
    actor,
    'account:verify_agent',
    PLATFORM_RESOURCE,
    context,
    async (client) => {
      const row = await globalRead.run(client, { route: PLATFORM_RESOURCE.route, resource_id: PLATFORM_RESOURCE.id });
      return row?.global === true;
    },
    (client) =>
      pendingPage.run(client, {
        after_created: afterCreated,
        after_request_id: afterRequest,
        limit: limit + 1,
      }),
  );
  if (!result.allowed) throw new AgentVerificationDeniedError();

  const page = rows<VerificationRow>(result.value as VerificationRow[] | VerificationRow | null);
  const selected = page.slice(0, limit);
  return {
    verificationRequests: selected.map(asRequest),
    next:
      page.length > limit && selected.length
        ? await encodeListCursor(
            tokens,
            binding,
            { epoch: 1, after: [selected.at(-1)!.createdAt, selected.at(-1)!.id] },
            at,
          )
        : null,
  };
}

export function createAgentVerificationCommands(config: { pool: Pool; access: Access; clock: () => Date }) {
  return {
    async revoke(context: VerificationContext, input: { accountId: string; key: string; reason?: string }) {
      return reverse(config, context, input, 'revoked');
    },
    async release(context: VerificationContext, input: { accountId: string; key: string }) {
      return reverse(config, context, input, 'released');
    },
    async request(
      context: VerificationContext,
      input: AgentVerificationRequestInput,
    ): Promise<CommandOutcome<AgentVerificationRequest>> {
      input = structuredClone(input);
      const { actor } = context;
      if (
        actor.kind !== 'account' ||
        context.pool !== config.pool ||
        !validRequestInput(input) ||
        routeOf(input.subject) === null
      )
        throw new ProblemError('invalid_request');
      const relationship = input.relationship ?? 'self';
      const visibility = input.visibility ?? (relationship === 'self' ? 'public' : 'private');
      if (relationship === 'pen_name' && actor.accountId !== input.accountId) throw new ProblemError('invalid_request');
      const authorization = freshAccountAuthorization(
        config.access,
        actor,
        input.accountId,
        actor.accountId === input.accountId ? 'account:update' : 'account:manage',
        context,
        relationship === 'self' ? 'self' : 'secondary',
      );
      const requestId = newId(0);
      const digest = requestDigest('account.request_agent_verification', actor, {
        accountId: input.accountId,
        subject: input.subject,
        relationship,
        visibility,
        statement: input.statement,
        links: input.links,
      });
      try {
        return await runCommand(
          config.pool,
          {
            partition: 0,
            ...principalCommandIdentity(actor),
            deadline: context.deadline,
            clock: config.clock,
            authorization,
            receipt: {
              kind: 'access.agent-verification.request',
              key: input.key,
              digest,
            },
          },
          async (tx, { transactionId }) => {
            const existing = rows<VerificationRow>(
              await pendingAccountRead.run(tx as PoolClient, { account_id: input.accountId }),
            )[0];
            if (existing) throw new AgentVerificationConflictError();
            await declareAgentHistory(tx, 'access.agent-verification.request', input.accountId);
            const [saved] = rows<VerificationRow>(
              await insertRequest.run(tx as PoolClient, {
                request_id: requestId,
                account_id: input.accountId,
                account_kind: actor.accountId === input.accountId ? 'actor' : 'organization',
                requested_by: actor.accountId,
                catalogue_subject_id: input.subject,
                relationship,
                visibility,
                statement: input.statement,
                links: [...input.links],
                transaction_id: transactionId,
              }),
            );
            if (!saved) throw new Error('Agent verification request insert returned no row');
            const value = asRequest(saved);
            return {
              value,
              events: [
                {
                  type: 'com.rezics.access.agent-verification.requested.v1',
                  subject: value.accountId,
                  data: {
                    requestId: value.id,
                    accountId: value.accountId,
                    catalogueSubjectId: value.catalogueSubjectId,
                  },
                },
              ],
            };
          },
        );
      } catch (error) {
        if (error instanceof AgentVerificationConflictError) throw error;
        const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
        const constraint =
          typeof error === 'object' && error !== null && 'constraint' in error ? String(error.constraint) : '';
        if (code === '23505' && constraint === 'agent_verification_active_account_idx')
          throw new AgentVerificationConflictError();
        throw error;
      }
    },

    async withdraw(
      context: VerificationContext,
      input: { accountId: string; requestId: string; key: string },
    ): Promise<CommandOutcome<AgentVerificationRequest>> {
      input = { ...input };
      const { actor } = context;
      if (
        actor.kind !== 'account' ||
        context.pool !== config.pool ||
        routeOf(input.accountId) === null ||
        routeOf(input.requestId) !== 0 ||
        typeof input.key !== 'string' ||
        input.key.length < 1 ||
        input.key.length > 255
      )
        throw new ProblemError('invalid_request');
      const action = actor.accountId === input.accountId ? 'account:update' : 'account:manage';
      const authorization = freshAccountAuthorization(
        config.access,
        actor,
        input.accountId,
        action,
        context,
        'secondary',
      );
      return runCommand(
        config.pool,
        {
          partition: 0,
          ...principalCommandIdentity(actor),
          deadline: context.deadline,
          clock: config.clock,
          authorization,
          receipt: {
            kind: 'access.agent-verification.withdraw',
            key: input.key,
            digest: requestDigest('account.withdraw_agent_verification', actor, {
              accountId: input.accountId,
              requestId: input.requestId,
            }),
          },
        },
        async (tx, { transactionId }) => {
          await declareAgentHistory(tx, 'access.agent-verification.withdraw', input.accountId);
          const [saved] = rows<VerificationRow>(
            await withdrawRequest.run(tx as PoolClient, {
              account_id: input.accountId,
              request_id: input.requestId,
              transaction_id: transactionId,
            }),
          );
          if (!saved) throw new AgentVerificationConflictError();
          const value = asRequest(saved);
          return {
            value,
            events: [
              {
                type: 'com.rezics.access.agent-verification.withdrawn.v1',
                subject: value.accountId,
                data: { requestId: value.id, accountId: value.accountId },
              },
            ],
          };
        },
      );
    },

    async approve(
      context: VerificationContext,
      input: { requestId: string; key: string; reason?: string },
    ): Promise<CommandOutcome<AgentVerificationRequest>> {
      return decide(config, context, input, 'approving', input.reason ?? null);
    },

    async reject(
      context: VerificationContext,
      input: { requestId: string; key: string; reason?: string },
    ): Promise<CommandOutcome<AgentVerificationRequest>> {
      return decide(config, context, input, 'rejected', input.reason ?? null);
    },
  };
}

async function decide(
  config: { pool: Pool; access: Access; clock: () => Date },
  context: VerificationContext,
  input: { requestId: string; key: string; reason?: string },
  state: 'approving' | 'rejected',
  reason: string | null,
): Promise<CommandOutcome<AgentVerificationRequest>> {
  input = { ...input };
  const { actor } = context;
  if (
    actor.kind !== 'account' ||
    context.pool !== config.pool ||
    routeOf(input.requestId) !== 0 ||
    typeof input.key !== 'string' ||
    input.key.length < 1 ||
    input.key.length > 255 ||
    (input.reason !== undefined && (typeof input.reason !== 'string' || input.reason.length > 500))
  )
    throw new ProblemError('invalid_request');
  const authorization = globalCommandAuthorization(config.access, actor, context);
  const isApproval = state === 'approving';
  const digest = requestDigest(
    isApproval ? 'account.approve_agent_verification' : 'account.reject_agent_verification',
    actor,
    { requestId: input.requestId, reason },
  );
  return runCommand(
    config.pool,
    {
      partition: 0,
      ...principalCommandIdentity(actor),
      deadline: context.deadline,
      clock: config.clock,
      authorization,
      receipt: {
        kind: isApproval ? 'access.agent-verification.approve' : 'access.agent-verification.reject',
        key: input.key,
        digest,
      },
    },
    async (tx, { transactionId }) => {
      const pending = rows<VerificationRow>(await requestRead.run(tx, { request_id: input.requestId }))[0];
      if (pending?.state !== 'pending') throw new AgentVerificationConflictError();
      if (isApproval && (pending.requestedBy === actor.accountId || pending.accountId === actor.accountId))
        throw new AgentVerificationDeniedError();
      await declareAgentHistory(
        tx,
        isApproval ? 'access.agent-verification.approve' : 'access.agent-verification.reject',
        pending.accountId,
        1,
        pending.requestedBy,
      );
      if (isApproval) await approveAgentRelationship(tx, pending, transactionId);
      const [saved] = rows<VerificationRow>(
        await decideRequest.run(tx as PoolClient, {
          request_id: input.requestId,
          state,
          reason,
          receipt_id: transactionId,
          decided_by: actor.accountId,
          transaction_id: transactionId,
        }),
      );
      if (!saved) throw new AgentVerificationConflictError();
      const value = asRequest(saved);
      if (isApproval && value.relationship !== 'self')
        return { value, events: [claimChanged(value.accountId, value.id)] };
      return {
        value,
        events: [
          {
            type: isApproval
              ? 'com.rezics.access.agent-verification.approved.v1'
              : 'com.rezics.access.agent-verification.rejected.v1',
            subject: value.accountId,
            data: {
              requestId: value.id,
              accountId: value.accountId,
              catalogueSubjectId: value.catalogueSubjectId,
              receiptId: value.decisionReceiptId!,
            },
          },
        ],
      };
    },
  );
}

export type AgentVerificationWorkflowRequest = Pick<
  AgentVerificationRequest,
  'id' | 'accountId' | 'accountKind' | 'requestedBy' | 'catalogueSubjectId' | 'state' | 'decisionReceiptId'
>;

function verificationRequester(input: { requestedBy: string | null }): string {
  if (input.requestedBy === null) throw new AgentVerificationConflictError();
  return input.requestedBy;
}

/** Durable workflow read: one primary-key lookup in the Global Context partition. */
export async function readAgentVerificationWorkflowRequest(
  pool: Pool,
  requestId: string,
): Promise<AgentVerificationWorkflowRequest | null> {
  const row = rows<VerificationRow>(await requestRead.run(pool, { request_id: requestId }))[0];
  // Attribution is erased only after the decision consumer is terminal. A
  // delayed workflow read must not recreate its old principal or authority.
  return row && row.relationship === 'self' && row.requestedBy !== null
    ? {
        id: row.id,
        accountId: row.accountId,
        accountKind: row.accountKind,
        requestedBy: row.requestedBy,
        catalogueSubjectId: row.catalogueSubjectId,
        state: row.state,
        decisionReceiptId: row.decisionReceiptId,
      }
    : null;
}

/** Step one records the approval on the account anchor before semantic platform work. */
export async function recordPendingAgentVerification(
  pool: Pool,
  input: AgentVerificationWorkflowRequest & { receiptId: string },
  clock: () => Date,
): Promise<void> {
  const route = routeOf(input.accountId);
  if (route === null) throw new AgentVerificationAccountError('The account route is invalid');
  const accountKind = input.accountKind === 'actor' ? 'actor' : 'organization';
  const decision = await readOriginalAgentIdentityDecision(pool, input.id, input.receiptId);
  if (
    decision.account_id !== input.accountId ||
    decision.account_kind !== input.accountKind ||
    decision.requested_by !== input.requestedBy ||
    decision.catalogue_subject_id !== input.catalogueSubjectId
  )
    throw accountIdentityUnavailable(`mismatched original Global decision ${input.id}:${input.receiptId}`);
  const accepted = await agentIdentityMaintenance().activeRelease(pool);
  if (!accepted) throw accountIdentityUnavailable('accepted Global release is unavailable');
  const digest = createHash('sha256')
    .update(JSON.stringify([input.id, input.accountId, accountKind, input.catalogueSubjectId, input.receiptId]))
    .digest();
  await runCommand(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: verificationRequester(input) },
      partition: partitionOf(route),
      receipt: {
        kind: 'access.agent-verification.pending',
        key: `${input.id}:pending`,
        digest,
      },
      clock,
    },
    async (tx, { transactionId }) => {
      const account = (await accountRead.run(tx as PoolClient, {
        route,
        account_id: input.accountId,
      })) as VerificationAccount | null;
      if (
        !account ||
        account.state !== 'active' ||
        account.fenced ||
        account.kind !== accountKind ||
        account.agentVerified ||
        account.agentSubjectId !== null ||
        account.pendingAgentSubjectId !== null ||
        account.pendingAgentReceiptId !== null
      )
        throw new AgentVerificationAccountError('The account is not active and eligible for verification');
      const [recorded] = rows(
        await accountPending.run(tx as PoolClient, {
          route,
          account_id: input.accountId,
          account_kind: accountKind,
          catalogue_subject_id: input.catalogueSubjectId,
          receipt_id: input.receiptId,
          transaction_id: transactionId,
        }),
      );
      if (!recorded) throw new AgentVerificationAccountError('The account could not record pending verification');
      await recordAccountIdentitySource(tx, {
        account: input.accountId,
        accountKind,
        catalogue: input.catalogueSubjectId,
        receipt: { kind: 'account-agent.verify', account: input.accountId, receipt: input.receiptId },
        intent: {
          kind: 'merge',
          redirected: agentIdentityMaintenance().accountAgentId(input.accountId),
          survivor: input.catalogueSubjectId,
          release: accepted.digest,
        },
        requestedBy: verificationRequester(input),
        decidedBy: decision.decided_by,
        requestId: input.id,
        pendingReceipt: transactionId,
        decision,
      });
      return {
        value: { requestId: input.id, accountId: input.accountId },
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

/** Idempotent semantic step. The semantic service uses the committed decision receipt as its merge receipt. */
export async function mergeVerifiedAgent(
  pool: Pool,
  input: AgentVerificationWorkflowRequest & { receiptId: string },
): Promise<void> {
  await agentIdentityMaintenance().verifyAccountAgent(pool, {
    account: input.accountId,
    catalogue: input.catalogueSubjectId,
    receipt: input.receiptId,
  });
}

/** Persist the public-page pointer on the subject's route after Semantic has accepted the merge. */
export async function writeAgentVerificationPage(
  pool: Pool,
  input: AgentVerificationWorkflowRequest & { receiptId: string },
): Promise<void> {
  await probeAccountIdentityPublication(pool, {
    kind: 'account-agent.verify',
    account: input.accountId,
    receipt: input.receiptId,
  });
  const route = routeOf(input.catalogueSubjectId);
  if (route === null) throw new AgentVerificationAccountError('The catalogue subject route is invalid');
  await withConnection(pool, async (client) => {
    const [page] = rows(
      await agentPageInsert.run(client, {
        route,
        subject_id: input.catalogueSubjectId,
        account_id: input.accountId,
        verification_receipt_id: input.receiptId,
      }),
    );
    if (!page) throw new AgentVerificationPageConflictError();
  });
}

/** Completion is a second, idempotent point command after the semantic merge commits. */
export async function completeAgentVerification(
  pool: Pool,
  input: AgentVerificationWorkflowRequest & { receiptId: string },
  clock: () => Date,
): Promise<void> {
  await probeAccountIdentityPublication(pool, {
    kind: 'account-agent.verify',
    account: input.accountId,
    receipt: input.receiptId,
  });
  const route = routeOf(input.accountId);
  if (route === null) throw new AgentVerificationAccountError('The account route is invalid');
  const digest = createHash('sha256')
    .update(JSON.stringify([input.id, input.accountId, input.catalogueSubjectId, input.receiptId, 'complete']))
    .digest();
  await runCommand(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: verificationRequester(input) },
      partition: partitionOf(route),
      receipt: {
        kind: 'access.agent-verification.complete',
        key: `${input.id}:complete`,
        digest,
      },
      clock,
    },
    async (tx, { transactionId }) => {
      const [completed] = rows(
        await accountComplete.run(tx as PoolClient, {
          route,
          account_id: input.accountId,
          catalogue_subject_id: input.catalogueSubjectId,
          receipt_id: input.receiptId,
          transaction_id: transactionId,
        }),
      );
      if (!completed)
        throw new AgentVerificationAccountError('The account verification marker changed during approval');
      return {
        value: { accountId: input.accountId },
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

/** Failure cleanup and terminal request update use independent receipts so restart resumes either half. */
export async function clearPendingAgentVerification(
  pool: Pool,
  input: AgentVerificationWorkflowRequest & { receiptId: string },
  clock: () => Date,
): Promise<void> {
  const route = routeOf(input.accountId);
  if (route === null) return;
  const digest = createHash('sha256')
    .update(JSON.stringify([input.id, input.accountId, input.catalogueSubjectId, input.receiptId, 'clear']))
    .digest();
  await runCommand(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: verificationRequester(input) },
      partition: partitionOf(route),
      receipt: {
        kind: 'access.agent-verification.clear',
        key: `${input.id}:clear`,
        digest,
      },
      clock,
    },
    async (tx, { transactionId }) => {
      await accountClear.run(tx as PoolClient, {
        route,
        account_id: input.accountId,
        catalogue_subject_id: input.catalogueSubjectId,
        receipt_id: input.receiptId,
        transaction_id: transactionId,
      });
      return {
        value: { accountId: input.accountId },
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

export async function finishAgentVerification(
  pool: Pool,
  input: AgentVerificationWorkflowRequest & { receiptId: string },
  clock: () => Date,
): Promise<void> {
  await probeAccountIdentityPublication(pool, {
    kind: 'account-agent.verify',
    account: input.accountId,
    receipt: input.receiptId,
  });
  const digest = createHash('sha256')
    .update(JSON.stringify([input.id, input.accountId, input.catalogueSubjectId, input.receiptId, 'approved']))
    .digest();
  await runCommand(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: verificationRequester(input) },
      partition: 0,
      receipt: {
        kind: 'access.agent-verification.finish',
        key: `${input.id}:finish`,
        digest,
      },
      clock,
    },
    async (tx, { transactionId }) => {
      const [finished] = rows(
        await requestApproved.run(tx as PoolClient, {
          request_id: input.id,
          receipt_id: input.receiptId,
          transaction_id: transactionId,
        }),
      );
      if (!finished) throw new AgentVerificationConflictError();
      return {
        value: { requestId: input.id, accountId: input.accountId },
        events: [
          {
            type: 'com.rezics.access.agent-verification.verified.v1',
            subject: input.accountId,
            data: {
              requestId: input.id,
              accountId: input.accountId,
              catalogueSubjectId: input.catalogueSubjectId,
              receiptId: input.receiptId,
            },
          },
        ],
      };
    },
  );
}

export async function failAgentVerification(
  pool: Pool,
  input: AgentVerificationWorkflowRequest & { receiptId: string; problem: { type: string; detail: string } },
  clock: () => Date,
): Promise<void> {
  const digest = createHash('sha256')
    .update(JSON.stringify([input.id, input.accountId, input.catalogueSubjectId, input.receiptId, input.problem]))
    .digest();
  await runCommand(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: verificationRequester(input) },
      partition: 0,
      receipt: {
        kind: 'access.agent-verification.fail',
        key: `${input.id}:fail`,
        digest,
      },
      clock,
    },
    async (tx, { transactionId }) => {
      const [failed] = rows(
        await requestFailed.run(tx as PoolClient, {
          request_id: input.id,
          receipt_id: input.receiptId,
          problem_type: input.problem.type.slice(0, 128),
          problem_detail: input.problem.detail.slice(0, 512),
          transaction_id: transactionId,
        }),
      );
      if (!failed) throw new AgentVerificationConflictError();
      return {
        value: { requestId: input.id, accountId: input.accountId, problem: input.problem },
        events: [
          {
            type: 'com.rezics.access.agent-verification.failed.v1',
            subject: input.accountId,
            data: {
              requestId: input.id,
              accountId: input.accountId,
              catalogueSubjectId: input.catalogueSubjectId,
              receiptId: input.receiptId,
              problemType: input.problem.type.slice(0, 128),
            },
          },
        ],
      };
    },
  );
}

export async function loadVerificationRequestRow(pool: Pool, requestId: string): Promise<VerificationRow | null> {
  return rows<VerificationRow>(await requestRead.run(pool, { request_id: requestId }))[0] ?? null;
}

export type AgentVerificationReversal = {
  accountId: string;
  catalogueSubjectId: string;
  verificationReceiptId: string;
  receiptId: string;
  requestedBy: string;
  kind: 'released' | 'revoked';
  reason: string | null;
};

async function reverse(
  config: { pool: Pool; access: Access; clock: () => Date },
  context: VerificationContext,
  input: { accountId: string; key: string; reason?: string },
  kind: AgentVerificationReversal['kind'],
): Promise<CommandOutcome<AgentVerificationReversal>> {
  input = { ...input };
  const { actor } = context;
  const route = routeOf(input.accountId);
  if (
    actor.kind !== 'account' ||
    context.pool !== config.pool ||
    route === null ||
    typeof input.key !== 'string' ||
    input.key.length < 1 ||
    input.key.length > 255 ||
    (input.reason !== undefined && (typeof input.reason !== 'string' || Array.from(input.reason).length > 500))
  )
    throw new ProblemError('invalid_request');
  const authorization =
    kind === 'revoked'
      ? globalCommandAuthorization(config.access, actor, context, partitionOf(route))
      : freshAccountAuthorization(
          config.access,
          actor,
          input.accountId,
          actor.accountId === input.accountId ? 'account:update' : 'account:manage',
          context,
          'release',
        );
  const before = (
    await runCommand(
      config.pool,
      {
        partition: partitionOf(route),
        authorization,
        deadline: context.deadline,
        clock: config.clock,
        ...principalCommandIdentity(actor),
      },
      async (tx) => noEffect(await accountRead.run(tx as PoolClient, { route, account_id: input.accountId })),
    )
  ).value;
  const undo =
    before?.agentVerified && before.agentVerificationReceiptId && before.agentSubjectId
      ? await publishedAccountIdentityUndo(config.pool, input.accountId, before.agentVerificationReceiptId)
      : null;
  return runCommand(
    config.pool,
    {
      partition: partitionOf(route),
      clock: config.clock,
      deadline: context.deadline,
      authorization,
      ...principalCommandIdentity(actor),
      receipt: {
        kind: `access.agent-verification.${kind}`,
        key: input.key,
        digest: requestDigest('account.reverse_agent_verification', actor, {
          accountId: input.accountId,
          kind,
          reason: input.reason ?? null,
        }),
      },
    },
    (tx, { transactionId }) => {
      if (!undo) throw new AgentVerificationConflictError();
      return commitReversal(tx, input.accountId, transactionId, actor.accountId, kind, input.reason ?? null, undo, {
        kind: `access.agent-verification.${kind}`,
        key: input.key,
      });
    },
  );
}

/** The committed decision is also step one: hide both lookups before any graph cleanup. */
async function commitReversal(
  tx: import('../command/command.ts').CommandTransaction,
  accountId: string,
  receiptId: string,
  requestedBy: string,
  kind: AgentVerificationReversal['kind'],
  reason: string | null,
  undo: Awaited<ReturnType<typeof publishedAccountIdentityUndo>>,
  commandReceipt: { kind: string; key: string },
) {
  const [previous] = rows(
    await accountReverse.run(tx as PoolClient, {
      route: routeOf(accountId)!,
      account_id: accountId,
      receipt_id: receiptId,
      transaction_id: receiptId,
    }),
  );
  if (!previous?.catalogueSubjectId || !previous.verificationReceiptId) throw new AgentVerificationConflictError();
  const verification = undo.source.input;
  if (
    verification.receipt.kind !== 'account-agent.verify' ||
    verification.intent.kind !== 'merge' ||
    verification.receipt.receipt !== previous.verificationReceiptId ||
    verification.intent.survivor !== previous.catalogueSubjectId
  )
    throw new AgentVerificationConflictError();
  const account = await accountRead.run(tx as PoolClient, { route: routeOf(accountId)!, account_id: accountId });
  if (!account) throw new AgentVerificationConflictError();
  await recordAccountIdentitySource(tx, {
    account: accountId,
    accountKind: account.kind as 'actor' | 'organization',
    catalogue: previous.catalogueSubjectId,
    receipt: { kind: 'account-agent.unverify', account: accountId, receipt: receiptId },
    intent: {
      kind: 'unmerge',
      original: agentIdentityMaintenance().accountAgentId(accountId),
      undoJob: undo.job,
      verificationReceipt: previous.verificationReceiptId,
      release: verification.intent.release,
    },
    requestedBy,
    decidedBy: kind === 'revoked' ? requestedBy : null,
    requestId: null,
    pendingReceipt: receiptId,
    commandReceipt,
    undo,
    verificationReceipt: previous.verificationReceiptId,
    disposition: kind,
    reason,
  });
  const value: AgentVerificationReversal = {
    accountId,
    receiptId,
    requestedBy,
    kind,
    reason,
    catalogueSubjectId: previous.catalogueSubjectId,
    verificationReceiptId: previous.verificationReceiptId,
  };
  return {
    value,
    events: [
      { type: 'com.rezics.access.agent-verification.reversing.v1', subject: accountId, data: value },
      { type: 'com.rezics.access.account-updated.v1', subject: accountId, data: { accountId } },
    ],
  };
}

/** A tombstone is committed authority for mechanical reversal; it grants no new user permission. */
export async function reverseDeletedAccountAgent(pool: Pool, accountId: string): Promise<void> {
  const route = routeOf(accountId)!;
  const account = await accountRead.run(pool, { route, account_id: accountId });
  if (account?.state !== 'deleted') return;
  if (account.pendingAgentReceiptId !== null) throw new Error('Account agent work is still pending');
  if (!account.agentVerified) return;
  if (!account.agentVerificationReceiptId)
    throw accountIdentityUnavailable('deleted account lacks original verification receipt');
  const undo = await publishedAccountIdentityUndo(pool, accountId, account.agentVerificationReceiptId);
  await runCommand(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: accountId },
      partition: partitionOf(route),
      receipt: {
        kind: 'access.agent-verification.deleted',
        key: `delete:${account.agentVerificationReceiptId}`,
        digest: createHash('sha256').update(accountId).digest(),
      },
    },
    (tx, { transactionId }) =>
      commitReversal(tx, accountId, transactionId, accountId, 'revoked', 'Account deleted', undo, {
        kind: 'access.agent-verification.deleted',
        key: `delete:${account.agentVerificationReceiptId}`,
      }),
  );
}

/** Platform work only: Semantic checks its own durable reversal receipt. */
export async function unmergeVerifiedAgent(pool: Pool, input: AgentVerificationReversal): Promise<void> {
  const account = await accountRead.run(pool, { route: routeOf(input.accountId)!, account_id: input.accountId });
  // Old outbox delivery after workflow retention must not undo a newer reviewed verification.
  if (account?.pendingAgentReceiptId !== input.receiptId || account.pendingAgentSubjectId !== input.catalogueSubjectId)
    return;
  await agentIdentityMaintenance().unverifyAccountAgent(pool, { account: input.accountId, receipt: input.receiptId });
}

export async function removeAgentVerificationPage(pool: Pool, input: AgentVerificationReversal): Promise<void> {
  await probeAccountIdentityPublication(pool, {
    kind: 'account-agent.unverify',
    account: input.accountId,
    receipt: input.receiptId,
  });
  await agentPageDelete.run(pool, {
    route: routeOf(input.catalogueSubjectId)!,
    subject_id: input.catalogueSubjectId,
    account_id: input.accountId,
    verification_receipt_id: input.verificationReceiptId,
  });
}

/** A distinct receipt makes final cleanup and the terminal event atomic and replay-safe. */
export async function finishAgentVerificationReversal(
  pool: Pool,
  input: AgentVerificationReversal,
  clock: () => Date,
): Promise<void> {
  const settlement = await prepareAccountIdentityReversalSettlement(pool, input);
  input = settlement.input;
  await runCommand(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: verificationRequester(input) },
      partition: partitionOf(routeOf(input.accountId)!),
      clock,
      deadline: settlement.deadline,
      receipt: {
        kind: 'access.agent-verification.reversed',
        key: input.receiptId,
        digest: createHash('sha256').update(JSON.stringify(input)).digest(),
      },
    },
    async (tx, { transactionId }) => {
      const [cleared] = rows(
        await accountClear.run(tx as PoolClient, {
          route: routeOf(input.accountId)!,
          account_id: input.accountId,
          catalogue_subject_id: input.catalogueSubjectId,
          receipt_id: input.receiptId,
          transaction_id: transactionId,
        }),
      );
      if (!cleared) throw new AgentVerificationConflictError();
      await recordAccountIdentityReversalSettlement(tx, settlement);
      return {
        value: { accountId: input.accountId },
        events: [{ type: 'com.rezics.access.agent-verification.reversed.v1', subject: input.accountId, data: input }],
      };
    },
  );
}
