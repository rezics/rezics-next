import { authoritativeTimeValue, mintReadTime, releaseOperationalTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import type { AdmissionPage, OwnAdmission } from './admission-contract.ts';
import {
  activeAccount,
  activeAccounts,
  currentEntry,
  entryKind,
  entryState,
  joinPolicy,
  missing,
  realmResource,
  settlement,
  type AdmissionDependencies,
} from './admission-source.ts';
import head from './admission-head.sql';
import page from './admission-page.sql';
import currentBan from './ban-current.sql';
import currentMember from './membership-current.sql';
import { accessCheck } from './domain-ports.ts';
import { withManagementReadSnapshot } from './management-read-connection.ts';
import { publicMemberIdentity, readRealmMemberIdentities, samePublicIdentityObservation } from './member-page.ts';
import { allowRealmRead, realmReadEligibility } from './realm-read.ts';

type Source = {
  client: AccessClient;
  realm: NonNullable<Awaited<ReturnType<typeof head.run>>>;
  route: number;
  at: string;
  epoch: number;
  disclose: () => Promise<boolean>;
};

async function sourceRound<T>(
  deps: AdmissionDependencies,
  actor: AccountActor,
  realmId: string,
  action: 'realm:join' | 'realm:manage',
  deadline: number,
  read: (source: Source) => Promise<T>,
) {
  const target = realmResource(realmId);
  const context = { pool: deps.pool, deadline };
  if (!(await activeAccount(deps.pool, actor.accountId, deadline, actor))) throw missing();
  const check = await accessCheck(deps.access, actor, action, target, context);
  const mayRead = await accessCheck(
    deps.access,
    actor,
    'realm:read',
    { ...target, eligibility: realmReadEligibility(target) },
    context,
  );
  let time: Awaited<ReturnType<typeof mintReadTime>> | undefined;
  try {
    return await withManagementReadSnapshot(deps.pool, deadline, async (client) => {
      time = await mintReadTime(client, deps.clock);
      const at = authoritativeTimeValue(time);
      const home = await readPartition(client, partitionOf(target.route));
      if (!home || home.writeState === 'moved') throw new ProblemError('partition_unavailable');
      const disclose = () => allowRealmRead(mayRead, client, time);
      if (!(await check(client, time)) || (action === 'realm:manage' && !(await disclose()))) throw missing();
      const key = { route: target.route, realm_id: realmId, at };
      const realm = await head.run(client, key);
      if (
        !realm ||
        realm.ownership_state !== 'owned' ||
        (await currentBan.run(client, { ...key, account_id: actor.accountId }))
      )
        throw missing();
      return read({ client, realm, at, route: target.route, epoch: home.epoch, disclose });
    });
  } finally {
    if (time) releaseOperationalTime(time);
  }
}

export async function readOwnRealmAdmission(
  deps: AdmissionDependencies,
  actor: AccountActor,
  realmId: string,
  deadline: number,
): Promise<OwnAdmission> {
  const round = () =>
    sourceRound(deps, actor, realmId, 'realm:join', deadline, async ({ client, realm, at, route, epoch, disclose }) => {
      const key = { route, realm_id: realmId, account_id: actor.accountId, at };
      const row = await currentEntry(client, key, realm.admission_epoch);
      const member = !!(await currentMember.run(client, key));
      const status = await settlement(client, row, member);
      const state = row ? entryState(row) : null;
      const invited = row?.kind === 'invitation' && (state === 'pending' || status === 'processing');
      // An account-bound invitation discloses only this title and the recipient's
      // own decision. An expired or replaced invitation reveals no hidden Realm.
      if (realm.discoverability === 'hidden' && (member ? !(await disclose()) : !invited)) throw missing();
      const value: OwnAdmission = {
        realmId,
        title: realm.title,
        joinPolicy: joinPolicy(realm.join_policy),
        member,
        settlement: status,
        entry:
          row && state
            ? {
                id: row.admission_id,
                accountId: row.account_id,
                kind: entryKind(row.kind),
                state,
                message: state === 'pending' ? row.message : '',
                createdAt: new Date(row.created_at).toISOString(),
                expiresAt: new Date(row.expires_at).toISOString(),
              }
            : null,
      };
      return {
        value,
        epoch,
        head: realm.head_revision_id,
        issuer: invited && realm.discoverability === 'hidden' ? row?.initiator_account_id : null,
      };
    });
  const initial = await round();
  if (initial.issuer && !(await activeAccount(deps.pool, initial.issuer, deadline))) throw missing();
  const final = await round();
  if (JSON.stringify(initial) !== JSON.stringify(final)) throw new ProblemError('dependency_unavailable');
  return final.value;
}

/** Seek at most 20 pending entries and one lookahead. Hydrate the exact account
 * window outside the Realm checkout, then recheck both owners before release. */
export async function listRealmAdmissions(
  deps: AdmissionDependencies,
  actor: AccountActor,
  realmId: string,
  cursor: string | undefined,
  deadline: number,
): Promise<AdmissionPage> {
  const binding = {
    operation: 'realm.admissions',
    parameters: { realmId, viewer: actor.accountId, client: actor.clientId, requestedBy: actor.requestedBy },
  };
  const round = () =>
    sourceRound(deps, actor, realmId, 'realm:manage', deadline, async ({ client, realm, at, route, epoch }) => {
      let afterAt = '-infinity';
      let afterId = '00000000-0000-0000-0000-000000000000';
      if (cursor !== undefined) {
        const decoded = decodeCursor(deps.tokens, binding, cursor);
        if (!decoded.ok) throw new ProblemError(decoded.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
        const [policyEpoch, expiresAt, id] = decoded.after;
        if (
          decoded.after.length !== 3 ||
          typeof expiresAt !== 'string' ||
          typeof id !== 'string' ||
          !Number.isFinite(Date.parse(expiresAt)) ||
          routeOf(id) !== route
        )
          throw new ProblemError('invalid_cursor');
        if (decoded.epoch !== epoch || policyEpoch !== realm.admission_epoch) throw new ProblemError('stale_cursor');
        afterAt = expiresAt;
        afterId = id;
      }
      const rows = await page.run(client, {
        route,
        realm_id: realmId,
        at,
        epoch: realm.admission_epoch,
        after_at: afterAt,
        after_id: afterId,
      });
      return {
        rows,
        epoch,
        policyEpoch: realm.admission_epoch,
        head: realm.head_revision_id,
        title: realm.title,
        policy: joinPolicy(realm.join_policy),
      };
    });
  const initial = await round();
  const selected = initial.rows.slice(0, 20);
  const ids = selected.map((row) => row.account_id);
  const eligible = await activeAccounts(deps.pool, ids, deadline);
  const identities = await readRealmMemberIdentities(deps.pool, ids, deadline);
  const current = await readRealmMemberIdentities(deps.pool, ids, deadline);
  const active = await activeAccounts(deps.pool, ids, deadline);
  const currentParty = (id: string) => eligible.has(id) && active.get(id) === eligible.get(id);
  const final = await round();
  if (JSON.stringify(initial) !== JSON.stringify(final)) throw new ProblemError('dependency_unavailable');
  const items: AdmissionPage['items'] = [];
  for (const row of final.rows.slice(0, 20)) {
    // An independent manager can revoke a live invitation even when the
    // issuer is currently suspended. No issuer identity leaves the service.
    if (!row.started || !currentParty(row.account_id) || (row.kind === 'invitation' && !row.issuer)) continue;
    const account = current.get(row.account_id);
    if (
      !account ||
      account.state !== 'active' ||
      account.kind !== 'actor' ||
      !samePublicIdentityObservation(identities.get(row.account_id), account)
    )
      continue;
    const { identity } = publicMemberIdentity(row.account_id, account);
    items.push({
      id: row.admission_id,
      accountId: row.account_id,
      kind: entryKind(row.kind),
      state: 'pending',
      message: row.message,
      createdAt: new Date(row.created_at).toISOString(),
      expiresAt: new Date(row.expires_at).toISOString(),
      identity: identity?.state === 'active' ? { handle: identity.handle, displayName: identity.displayName } : null,
    });
  }
  const last = final.rows[19];
  const next =
    last && final.rows.length > 20
      ? encodeCursor(deps.tokens, binding, {
          epoch: final.epoch,
          after: [final.policyEpoch, last.expires_at, last.admission_id],
        })
      : null;
  return { realmId, title: final.title, joinPolicy: final.policy, items, next };
}
