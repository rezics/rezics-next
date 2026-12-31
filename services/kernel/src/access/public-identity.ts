import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { routeOf } from '../route/route.ts';
import { tryAccessApplication } from './adapters/bind.ts';
import type { AccessQueryClient, AvatarSummary } from './contract/index.ts';
import {
  contributionAttribution,
  contributionFromPublicIdentity,
  ContributionAttributionSchema,
  contributionDeleted,
  type ContributionAttribution,
  type ContributionIdentity,
  type DeletedContributionAttribution,
  type LiveContributionAttribution,
} from './contribution-attribution.ts';
import type { PublicViews } from './public-views.ts';
import { handleRoute } from './handle-route.ts';
import handleRead from './lifecycle-handle-read.sql';
import publicRead from './account-public-read.sql';
import agentPageRead from './agent-verification-page-read.sql';
import publicPage from './public-identity-page.sql';
import followAccounts from './follow-account-attributions.sql';
import type { AccessWorkAccounting } from './work.ts';

export type { AvatarSummary };
export {
  contributionAttribution,
  contributionDeleted,
  contributionFromPublicIdentity,
  ContributionAttributionSchema,
  type ContributionAttribution,
  type ContributionIdentity,
  type DeletedContributionAttribution,
  type LiveContributionAttribution,
};

type Queryable = Pick<Pool | PoolClient, 'query'>;

export type PublicAccount =
  | {
      accountId: string;
      kind: string;
      handle: string | null;
      displayName: string | null;
      avatarUrl: string | null;
      biography: string | null;
      state: string;
      operatorAccountId: string | null;
    }
  | { accountId: string; kind: string; state: 'deleted' };

export type DeletedPublicIdentity = {
  id: string;
  kind: 'actor' | 'organization';
  state: 'deleted';
};
export type PublicIdentity = PublicIdentityFields | DeletedPublicIdentity;
export type PublicIdentityFields = {
  id: string;
  kind: 'actor' | 'organization';
  handle: string | null;
  displayName: string | null;
  state: 'active';
  automated: boolean;
  operatorId: string | null;
};

export type AccountLink = { label: string; url: string };
export type AccountPublicViews = PublicViews & { realms: boolean };
export type PublicSubject = { id: string; label: string; type: string };
export type PublicHandleIdentity = PublicIdentityFields & {
  movedTo?: string;
  subject: PublicSubject | null;
  verified: boolean;
};
export type PublicAccountProfile = PublicIdentityFields & {
  movedTo?: string;
  reportProfileVersion?: string;
  bio: string | null;
  links: AccountLink[];
  avatar: AvatarSummary | null;
  publicViews: AccountPublicViews;
  speakersListed?: boolean;
  subject: PublicSubject | null;
  verified: boolean;
};

function identitySemantic() {
  return tryAccessApplication()?.ports.identity;
}

function boundAccountAgentId(accountId: string): string | undefined {
  return identitySemantic()?.accountAgentId(accountId);
}

async function boundAgentsForSubjects(client: Queryable, subjects: readonly string[]) {
  return (await identitySemantic()?.accountAgentsForSubjects(client as AccessQueryClient, subjects)) ?? new Map();
}

function readPublicHandleClaim(client: Queryable, handle: string) {
  return handleRead.run(client, { route: handleRoute(handle), handle });
}

type PublicAccountRow = NonNullable<Awaited<ReturnType<typeof publicRead.run>>>;

function hasPublicHandle(row: PublicAccountRow | null | undefined): row is PublicAccountRow & { handle: string } {
  return !!row?.handle && row.state !== 'pending' && row.state !== 'deleted';
}

/** Only Account-owned fields that the ordinary handle page can disclose. */
function reportProfileVersion(row: PublicAccountRow) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        'access.public-account.report.v1',
        row.accountId,
        row.handle,
        row.kind,
        row.displayName,
        row.biography,
        row.links,
        row.publicViews,
        row.speakersListed,
      ]),
    )
    .digest('hex');
}

/** Resolve an immutable Account ID back to its current ordinary public page. */
async function currentPublicAccountPage(client: Queryable, accountId: string) {
  const route = routeOf(accountId);
  if (route === null) return null;
  const row = await publicRead.run(client, { route, account_id: accountId });
  if (!hasPublicHandle(row)) return null;
  const claim = await readPublicHandleClaim(client, row.handle);
  if (claim?.state !== 'active' || claim.accountId !== accountId) return null;
  return row;
}

export async function readPublicAccountReportSource(client: Queryable, accountId: string) {
  const row = await currentPublicAccountPage(client, accountId);
  if (!row) return null;
  return { id: accountId, handle: row.handle, displayName: row.displayName, version: reportProfileVersion(row) };
}

/** Resolve an active claim or live former-handle forward, then read the account on its own anchor. */
async function resolvePublicHandle(client: Queryable, handle: string, at: Date) {
  const claim = await readPublicHandleClaim(client, handle);
  if (!claim) return null;
  const forwards = claim.formerUntil !== null && Date.parse(claim.formerUntil) > at.getTime();
  if (claim.state !== 'active' && !forwards) return null;
  const row = await publicRead.run(client, { route: routeOf(claim.accountId)!, account_id: claim.accountId });
  if (!hasPublicHandle(row)) return null;
  // An active claim names the account's current spelling only; a stale claim must not stand in for it.
  if (claim.state === 'active' && row.handle !== handle) return null;
  if (forwards && (row.state !== 'active' || row.handle === handle)) return null;
  return { row, forwards };
}

/** Public profile destination without avatar, links, verification or Subject hydration. */
export async function readPublicAccountDestination(
  client: Queryable,
  selector: { id: string } | { handle: string },
  at: Date,
) {
  const row =
    'id' in selector
      ? await currentPublicAccountPage(client, selector.id)
      : (await resolvePublicHandle(client, selector.handle, at))?.row;
  return row ? { id: row.accountId, handle: row.handle, displayName: row.displayName } : null;
}

export async function readPublicAccountByHandle(
  client: Pool,
  handle: string,
  at = new Date(),
): Promise<(PublicIdentity | PublicHandleIdentity | PublicAccountProfile)[]> {
  const page = await resolvePublicHandle(client, handle, at);
  if (!page) return [];
  const { row, forwards } = page;
  return publicIdentityForAccount(
    client,
    row,
    forwards ? row.handle : undefined,
    forwards ? undefined : reportProfileVersion(row),
  );
}

/** Resolve a stored catalogue pointer or native graph link, then confirm current account authority. */
export async function readPublicAccountByAgent(
  client: Pool,
  subjectId: string,
): Promise<(PublicIdentity | PublicHandleIdentity | PublicAccountProfile)[]> {
  const route = routeOf(subjectId);
  if (route === null) return [];
  const pointer = await agentPageRead.run(client, {
    route,
    subject_id: subjectId,
  });
  const native = pointer ? undefined : (await boundAgentsForSubjects(client, [subjectId])).get(subjectId);
  // Only an exact, unmerged native graph link admits an unverified agent. A
  // missing catalogue verification never permits inferring its account identity.
  if (!pointer && (!native || native.verified || native.subject !== subjectId || native.agent_id !== subjectId))
    return [];
  const accountId = pointer?.accountId ?? native!.account;
  const accountRoute = routeOf(accountId);
  if (accountRoute === null) return [];
  const row = await publicRead.run(client, {
    route: accountRoute,
    account_id: accountId,
  });
  if (!row || row.state !== 'active') return [];
  if (
    pointer
      ? !row.agentVerified || row.agentSubjectId !== subjectId
      : row.agentVerified || boundAccountAgentId(row.accountId) !== subjectId
  )
    return [];
  const identity = await publicIdentityForAccount(client, row);
  // Native resolution also requires the current visible graph subject.
  return pointer || identity.some((value) => 'subject' in value && value.subject?.id === subjectId) ? identity : [];
}

/** Bounded current attribution for a retained-contribution page, including unavailable owners.
 * Deduplicate seeks without changing identity: no label/handle search or graph redirect is involved.
 * Each native batch contains at most 100 Account anchors; errors retain the owner's normal failure semantics.
 */
export async function readContributionAttributions(
  client: Queryable,
  accountIds: readonly string[],
): Promise<Map<string, ContributionAttribution>> {
  const result = new Map<string, ContributionAttribution>();
  const anchors: { id: string; route: number }[] = [];
  for (const id of new Set(accountIds)) {
    result.set(id, null);
    const route = routeOf(id);
    if (route !== null) anchors.push({ id, route });
  }
  for (let offset = 0; offset < anchors.length; offset += 100) {
    const page = anchors.slice(offset, offset + 100);
    const identities = await readPublicIdentityPage(
      client,
      page.map(({ route }) => route),
      page.map(({ id }) => id),
    );
    for (const identity of identities) result.set(identity.id, contributionFromPublicIdentity(identity));
  }
  return result;
}

type FollowAccount = LiveContributionAttribution & { handle: string | null };

/** Current account identities for already admitted terminal Subject keys. An ordinary
 * catalogue Person or Organization alone establishes no account binding. */
export function readFollowAgentAttributions(
  client: Queryable,
  subjectIds: readonly string[],
  work?: AccessWorkAccounting,
): Promise<Map<string, FollowAccount>> {
  const n = subjectIds.length;
  if (n > 100) throw new RangeError('Following accepts at most 100 Subject keys');
  const read = () => currentFollowAgents(client, subjectIds);
  if (!work) return read();
  // Per key, reserve the graph link, optional verification page and exact account,
  // including each input, lateral seek, limit and output. Reserve the public name,
  // verification receipt and the account handle bounded by account_handle_check.
  return work.run(
    'access.follow-agent-attributions',
    {
      keys: 3 * n,
      points: 6 * n,
      rows: 12 * n,
      witnesses: 0,
      emptySeeks: 3 * n,
      bytes: n * (6 * (4096 + 255 + 64) + 2048),
    },
    read,
  );
}

async function currentFollowAgents(client: Queryable, subjectIds: readonly string[]) {
  const result = new Map<string, FollowAccount>();
  const semantic = identitySemantic();
  if (!semantic || !subjectIds.length) return result;
  const links = await semantic.accountAgentsForSubjects(client as AccessQueryClient, subjectIds);
  const subjects = new Map<string, string>();
  const routes = new Map<number, string[]>();
  for (const id of new Set(subjectIds)) {
    const link = links.get(id);
    if (!link || link.subject !== id || link.agent_id !== semantic.accountAgentId(link.account)) continue;
    if (link.verified) {
      const page = await agentPageRead.run(client, { route: routeOf(id)!, subject_id: id });
      if (page?.accountId !== link.account || page.verificationReceiptId !== link.receipt_id) continue;
    } else if (link.agent_id !== id) continue;
    subjects.set(link.account, id);
    const group = routes.get(link.route) ?? [];
    group.push(link.account);
    routes.set(link.route, group);
  }
  for (const [route, ids] of routes) {
    const accounts = await followAccounts.run(client, { route, account_ids: ids });
    for (const account of accounts) {
      const subject = subjects.get(account.id)!;
      const link = links.get(subject)!;
      if (
        (account.kind !== 'actor' && account.kind !== 'organization') ||
        account.verified !== link.verified ||
        (account.verified && (account.subjectId !== subject || account.receiptId !== link.receipt_id))
      )
        continue;
      result.set(subject, {
        id: account.id,
        kind: account.kind,
        displayName: account.displayName,
        handle: account.handle,
      });
    }
  }
  return result;
}

/** Resolve retained attribution through the exact bounded native owner relation.
 * Public profile absence is not deletion; only the anchored account tombstone is.
 * This does not compose avatar, biography, graph labels or account-page disclosure.
 */
export async function agentContributionAttribution(
  client: Queryable,
  subjectId: string,
): Promise<ContributionAttribution> {
  const route = routeOf(subjectId);
  if (route === null) return null;
  const pointer = await agentPageRead.run(client, { route, subject_id: subjectId });
  const native = pointer ? undefined : (await boundAgentsForSubjects(client, [subjectId])).get(subjectId);
  const accountId = pointer?.accountId ?? native?.account;
  if (!accountId) return null;
  const accountRoute = routeOf(accountId);
  if (accountRoute === null) return null;
  const row = await publicRead.run(client, { route: accountRoute, account_id: accountId });
  if (!row) return null;
  // A stale catalogue page cannot assign a live contribution to a different current binding.
  if (
    row.state !== 'deleted' &&
    (row.incompatibleAgent || (pointer && (!row.agentVerified || row.agentSubjectId !== subjectId)))
  )
    return null;
  return contributionAttribution(row);
}

/**
 * Observe the current handle and public contributions preference from one exact
 * Account row, without resolving a display name, former-handle forward or biography.
 */
export async function readPublicAccountActivity(
  client: Queryable,
  route: number,
  accountId: string,
): Promise<{ handle: string; posts: boolean } | null> {
  const row = await publicRead.run(client, { route, account_id: accountId });
  if (!row || row.state !== 'active' || row.fenced || row.handle === null) return null;
  const claim = await readPublicHandleClaim(client, row.handle);
  if (claim?.state !== 'active' || claim.accountId !== accountId) return null;
  const views = row.publicViews as Partial<PublicViews> | null;
  return { handle: row.handle, posts: views?.posts === true };
}

/** Public allowlist; pending rows are hidden and deleted rows disclose only an identity tombstone. */
export async function readPublicAccount(
  client: Queryable,
  route: number,
  accountId: string,
): Promise<PublicAccount | null> {
  const row = await publicRead.run(client, { route, account_id: accountId });
  if (!row || row.state === 'pending') return null;
  if (row.state === 'deleted') return { accountId: row.accountId, kind: row.kind, state: 'deleted' };
  return {
    accountId: row.accountId,
    kind: row.kind,
    handle: row.handle,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    biography: row.biography,
    state: row.state,
    operatorAccountId: row.operatorAccountId,
  };
}

async function readPublicIdentityPage(
  client: Queryable,
  routes: readonly number[],
  accountIds: readonly string[],
): Promise<PublicIdentity[]> {
  const anchors = new Map<number, string[]>();
  for (const [index, route] of routes.entries()) {
    const ids = anchors.get(route) ?? [];
    ids.push(accountIds[index]!);
    anchors.set(route, ids);
  }
  const found = new Map<string, PublicIdentity>();
  for (const [route, ids] of anchors) {
    const rows = await publicPage.run(client, { route, account_ids: ids });
    for (const row of rows)
      found.set(
        `${route}:${row.id}`,
        row.state === 'deleted'
          ? { id: row.id, kind: row.kind, state: 'deleted' }
          : {
              ...row,
              kind: row.kind === 'organization' ? 'organization' : 'actor',
              state: 'active',
            },
      );
  }
  return routes.flatMap((route, index) => {
    const row = found.get(`${route}:${accountIds[index]}`);
    return row ? [row] : [];
  });
}

async function publicIdentityForAccount(
  client: Pool,
  row: PublicAccountRow,
  movedTo?: string,
  reportVersion?: string,
): Promise<(PublicIdentity | PublicHandleIdentity | PublicAccountProfile)[]> {
  if (row.state === 'deleted') return [{ id: row.accountId, kind: row.kind, state: 'deleted' }];
  const identity: PublicIdentityFields & { movedTo?: string } = {
    id: row.accountId,
    kind: row.kind === 'organization' ? 'organization' : 'actor',
    handle: row.handle,
    displayName: row.displayName,
    state: 'active',
    automated: row.automated,
    operatorId: row.operatorAccountId,
    ...(movedTo ? { movedTo } : {}),
  };
  const nativeOwner =
    !row.agentVerified && !row.incompatibleAgent && row.state === 'active' && !row.fenced ? row.accountId : undefined;
  const subjectId = row.agentVerified ? row.agentSubjectId : nativeOwner && boundAccountAgentId(nativeOwner);
  const subject =
    subjectId !== undefined && subjectId !== null
      ? ((await identitySemantic()?.readPublicSubject?.(client as AccessQueryClient, subjectId, nativeOwner)) ?? null)
      : null;
  const avatar = row.avatar
    ? ((await tryAccessApplication()?.readAvatarSummaries(client, [row.avatar]))?.get(row.avatar) ?? null)
    : null;
  return [
    {
      ...identity,
      ...(reportVersion !== undefined ? { reportProfileVersion: reportVersion } : {}),
      bio: row.biography,
      links: row.links as AccountLink[],
      avatar,
      publicViews: row.publicViews as AccountPublicViews,
      ...(row.kind === 'organization' ? { speakersListed: row.speakersListed } : {}),
      subject,
      verified: row.agentVerified,
    },
  ];
}
