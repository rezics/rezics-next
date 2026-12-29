import type { Pool } from 'pg';
import { readSnapshotPartitions } from '../database/read-snapshot.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { readAccountActionStates } from './account-viewer-actions.ts';
import { agentIdentityMaintenance } from './adapters/bind.ts';
import { claimHomes, currentClaimLabel, findClaim, penNameRoute, type StoredClaim } from './agent-claim-store.ts';
import {
  AgentVerificationDeniedError,
  authorizeRead,
  type AgentVerificationViewerAction,
  type VerificationContext,
} from './agent-verification.ts';
import { PLATFORM_RESOURCE } from './bootstrap-governance.ts';
import { prepareReadDecisions } from './check.ts';
import { withManagedAdviceReadSnapshot } from './managed-advice-read-connection.ts';
import { viewerActionReadTime } from './read-bindings.ts';
import { requireAccessDeadline } from './unavailable.ts';
import byAccount from './agent-claim-account-page.sql';
import bylinePage from './agent-claim-bylines-page.sql';
import publicAccount from './agent-claim-account-public-page.sql';
import publicSubject from './agent-claim-subject-public-page.sql';
import globalRead from './bootstrap-governance-read.sql';

export type AgentClaim = StoredClaim & {
  label: string | null;
  usable: boolean;
  viewerActions: AgentVerificationViewerAction[];
};
export type PublicAgentClaim = Pick<StoredClaim, 'accountId' | 'subjectId' | 'relationship' | 'origin'> & {
  label: string;
};
export type ClaimPage<T> = { claims: T[]; next: string | null };
export type ClaimReadConfig = { pool: Pool; routeKey: Uint8Array; access: Access; tokens: KeyRing; clock(): Date };
type Options = { limit?: number | undefined; cursor?: string | undefined };
type Source = 'management' | 'byline' | 'review' | 'account' | 'subject';
const accountActions = new Set(['account:read', 'account:update', 'account:manage']);
const first = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

export function ownerClaimActions(action: string | null): AgentVerificationViewerAction[] {
  return action ? [{ action, operations: ['account.release_agent_claim', 'account.set_agent_claim_visibility'] }] : [];
}

async function privateInventory<T>(
  config: ClaimReadConfig,
  context: VerificationContext,
  accountId: string,
  review: boolean,
  read: (client: AccessClient, actions: AgentVerificationViewerAction[]) => Promise<T>,
): Promise<T> {
  const { actor } = context;
  if (actor.kind !== 'account' || context.pool !== config.pool || routeOf(accountId) === null)
    throw new AgentVerificationDeniedError();
  if (review) {
    const result = await authorizeRead(
      config.pool,
      config.access,
      actor,
      'account:verify_agent',
      PLATFORM_RESOURCE,
      context,
      async (client) =>
        (await globalRead.run(client, { route: 0, resource_id: PLATFORM_RESOURCE.id }))?.global === true,
      (client) => read(client, [{ action: 'account:verify_agent', operations: ['account.revoke_agent_claim'] }]),
    );
    if (!result.allowed) throw new AgentVerificationDeniedError();
    return result.value as T;
  }
  const decisions = await prepareReadDecisions(config.access, {
    actor,
    actions: accountActions,
    typeActions: new Map([['access.account', accountActions]]),
    context,
  });
  const authority = await decisions.prepareAccountAuthority?.([accountId]);
  if (!authority) throw new AgentVerificationDeniedError();
  const time = viewerActionReadTime(config.access, context);
  return withManagedAdviceReadSnapshot(config.pool, context.deadline, async (client) => {
    const decide = (action: string) =>
      authority.decide(client, { kind: 'verification', action, ids: [accountId] }, time);
    if (!(await decide('account:read'))[accountId]?.allowed) throw new AgentVerificationDeniedError();
    const write = (await decide('account:update'))[accountId];
    return read(client, ownerClaimActions(write?.allowed ? write.action : null));
  });
}

async function describe(
  client: AccessClient,
  rows: StoredClaim[],
  viewerActions: AgentVerificationViewerAction[],
): Promise<AgentClaim[]> {
  const subjects = await agentIdentityMaintenance().readClaimSubjects(
    client,
    rows.map((row) => row.subjectId),
  );
  return rows.map((row) => {
    const label = currentClaimLabel(row.relationship, subjects.get(row.subjectId));
    return { ...row, label, usable: row.relationship === 'pen_name' && label !== null, viewerActions };
  });
}

/** Both native streams seek past the same full UUID. Advance by raw rows,
 * even when a retracted subject leaves an entire page with no visible entries. */
async function page(
  config: ClaimReadConfig,
  context: VerificationContext,
  client: AccessClient,
  source: Source,
  id: string,
  options: Options,
) {
  const limit = options.limit ?? 20;
  const route = routeOf(id);
  if (route === null || !Number.isInteger(limit) || limit < 1 || limit > 50) throw new ProblemError('invalid_request');
  const homes = claimHomes(source === 'subject' ? route : penNameRoute(config.routeKey, id));
  const binding: ListCursorBinding = {
    route: 'agent-claims',
    viewer: context.actor.kind === 'account' ? context.actor.accountId : null,
    query: { source, id, limit, order: 'claim_id:desc' },
  };
  const now = config.clock();
  let after = first;
  if (options.cursor !== undefined) {
    const decoded = await decodeListCursor(config.tokens, binding, options.cursor, now);
    if (
      !decoded.ok ||
      decoded.epoch !== 1 ||
      decoded.after.length !== 1 ||
      typeof decoded.after[0] !== 'string' ||
      !homes.includes(routeOf(decoded.after[0]) ?? -1)
    )
      throw new ProblemError('invalid_cursor');
    after = decoded.after[0];
  }
  await readSnapshotPartitions(client, homes.map(partitionOf));
  const merged: StoredClaim[] = [];
  for (const route of homes) {
    const bounds = { route, after_id: after, limit: limit + 1 };
    const statement = source === 'byline' ? bylinePage : source === 'account' ? publicAccount : byAccount;
    const rows =
      source === 'subject'
        ? await publicSubject.run(client, { ...bounds, subject_id: id })
        : await statement.run(client, { ...bounds, account_id: id });
    merged.push(...(rows as StoredClaim[]));
  }
  merged.sort((left, right) => (left.id === right.id ? 0 : left.id > right.id ? -1 : 1));
  const rows = merged.slice(0, limit);
  const next =
    merged.length > limit
      ? await encodeListCursor(config.tokens, binding, { after: [rows.at(-1)!.id], epoch: 1 }, now)
      : null;
  return { rows, next };
}

export function listAgentClaims(
  config: ClaimReadConfig,
  context: VerificationContext,
  accountId: string,
  options: Options & { use?: 'byline' | 'management' | 'review' | undefined },
): Promise<ClaimPage<AgentClaim>> {
  const source = options.use ?? 'management';
  if (source === 'byline' && (context.actor.kind !== 'account' || context.actor.accountId !== accountId))
    throw new AgentVerificationDeniedError();
  return privateInventory(config, context, accountId, source === 'review', async (client, actions) => {
    const { rows, next } = await page(config, context, client, source, accountId, options);
    const claims = await describe(client, rows, actions);
    requireAccessDeadline(context.deadline);
    return { claims: source === 'byline' ? claims.filter((claim) => claim.usable) : claims, next };
  });
}

export function readAgentClaim(
  config: ClaimReadConfig,
  context: VerificationContext,
  accountId: string,
  claimId: string,
): Promise<{ claim: AgentClaim }> {
  return privateInventory(config, context, accountId, false, async (client, actions) => {
    const row = await findClaim(client, accountId, claimId);
    if (!row) throw new ProblemError('not_found');
    const [claim] = await describe(client, [row], actions);
    requireAccessDeadline(context.deadline);
    return { claim: claim! };
  });
}

export async function listPublicAgentClaims(
  config: ClaimReadConfig,
  context: VerificationContext,
  input: Options & { accountId?: string | undefined; subjectId?: string | undefined },
): Promise<ClaimPage<PublicAgentClaim>> {
  if ((input.accountId === undefined) === (input.subjectId === undefined)) throw new ProblemError('invalid_request');
  return withManagedAdviceReadSnapshot(config.pool, context.deadline, async (client) => {
    const { rows, next } = await page(
      config,
      context,
      client,
      input.accountId ? 'account' : 'subject',
      input.accountId ?? input.subjectId!,
      input,
    );
    if (!rows.length) return { claims: [], next };
    const accounts = [...new Set(rows.map((row) => row.accountId))];
    await readSnapshotPartitions(
      client,
      accounts.map((id) => partitionOf(routeOf(id)!)),
    );
    const active = new Set(
      (await readAccountActionStates(client, accounts))
        .filter((row) => row.state === 'active' && !row.fenced && row.operatorAccountId === null)
        .map((row) => row.id),
    );
    const claims: PublicAgentClaim[] = [];
    for (const row of await describe(client, rows, [])) {
      if (row.visibility === 'public' && active.has(row.accountId) && row.label)
        claims.push({
          accountId: row.accountId,
          subjectId: row.subjectId,
          label: row.label,
          relationship: row.relationship,
          origin: row.origin,
        });
    }
    requireAccessDeadline(context.deadline);
    return { claims, next };
  });
}
