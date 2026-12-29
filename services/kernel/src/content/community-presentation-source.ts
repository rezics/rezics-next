import type { Pool } from 'pg';
import { AccessUnavailableError, classifyUnavailability, throwAccessUnavailable } from '../access/unavailable.ts';
import { mintReadTime, authoritativeTimeValue } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readPartitions } from '../partition/partition.ts';
import type { Access, AccessClient, ReadDecisions } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { realmPresentation } from '../community/presentation.ts';
import { readRealmMemberCount } from '../community/member-count-read.ts';
import type { CommunityPresentation } from './community-presentation-model.ts';
import type { ReadContext } from './model.ts';
import { readRealmPresentationHeads } from '../community/active-realm-head.ts';
import memberships from './community-presentation-membership.sql';
import bans from './ban-current-many-batch.sql';

export type CommunityPresentationDependencies = Readonly<{
  pool: Pool;
  access: Access;
  clock: () => Date;
  deadlineNow?: () => number;
}>;
export const none = { state: 'none', value: null } as const;
export const unavailable = { state: 'unavailable', value: null } as const;
export const unknownMembers = { state: 'unknown', count: null, version: null } as const;

function isSettledServerError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const details = error as { code?: unknown; severity?: unknown };
  return typeof details.code === 'string' && /^[0-9A-Z]{5}$/.test(details.code) && details.severity === 'ERROR';
}

function boundedReadOptions(deadline: number) {
  const uncertain = (error: unknown) => {
    const reason = classifyUnavailability(error);
    return reason === 'deadline' || reason === 'overloaded';
  };
  return {
    deadlineError: () => new AccessUnavailableError('deadline'),
    mapError(error: unknown) {
      try {
        throwAccessUnavailable(error, deadline);
      } catch (mapped) {
        return mapped;
      }
      return error;
    },
    isUncertainError: uncertain,
    isUncertainSettledQueryError: (error: unknown) => !isSettledServerError(error),
    isUncertainWorkError: uncertain,
  };
}

export function prepareCommunityPresentationRound(
  deps: CommunityPresentationDependencies,
  ids: readonly string[],
  context: ReadContext,
  includeJoin: boolean,
  decisions: ReadDecisions,
) {
  return () =>
    withBoundedReadOnlyTransaction(
      deps.pool,
      context.deadline,
      async (connection) => {
        const client = connection as AccessClient;
        const time = await mintReadTime(client, deps.clock);
        const at = authoritativeTimeValue(time);
        const keys = [...new Set(ids)].map((id) => ({ route: routeOf(id), id }));
        const realms = await readRealmPresentationHeads(client, keys);
        const partitionIds = [...new Set(ids.map((id) => partitionOf(routeOf(id)!)))];
        const partitions = await readPartitions(client, partitionIds);
        if (partitions.length !== partitionIds.length || partitions.some((p) => p.writeState === 'moved'))
          throw new Error('Community presentation partition unavailable');
        const principal = context.actor.kind === 'account' ? context.actor.requestedBy?.split(':')[3] : undefined;
        const accounts =
          context.actor.kind === 'account'
            ? [...new Set([context.actor.accountId, ...(principal ? [principal] : [])])]
            : [];
        const denied = accounts.length
          ? await bans.run(client, {
              keys: ids.map((id) => ({ route: routeOf(id), realm_id: id, account_ids: accounts })),
              at,
            })
          : [];
        const isBanned = (id: string) => denied.some((b) => b.realm_id === id);
        const active = (row: { created_at: string; revision_created_at: string }) =>
          Date.parse(row.created_at) <= Date.parse(at) && Date.parse(row.revision_created_at) <= Date.parse(at);
        const visibleRealms = realms.length
          ? await decisions.decide(
              client,
              {
                action: 'realm:read',
                resourceType: 'community.realm',
                ids: realms.map((row) => row.realm_id),
                eligibility: async () =>
                  Object.fromEntries(realms.map((row) => [row.realm_id, active(row) && row.visibility === 'public'])),
              },
              time,
            )
          : {};
        // Home and My Realms own a separate exact viewer observation. Only
        // callers returning join advice need this extra membership projection.
        const currentMemberships =
          includeJoin && context.actor.kind === 'account'
            ? await memberships.run(client, {
                keys: JSON.stringify(keys),
                account_id: context.actor.accountId,
                at,
              })
            : [];
        // The native join and leave commands both admit self operations with realm:join.
        const admission =
          includeJoin && context.actor.kind === 'account' && realms.length
            ? await decisions.decide(
                client,
                {
                  action: 'realm:join',
                  resourceType: 'community.realm',
                  ids: realms.map((row) => row.realm_id),
                },
                time,
              )
            : {};
        const result = new Map<
          string,
          {
            value: CommunityPresentation;
            signature: string;
            reference: ReturnType<typeof realmPresentation>['rules'];
            presentation: ReturnType<typeof realmPresentation>;
          }
        >();
        for (const realm of realms) {
          if (
            !active(realm) ||
            !visibleRealms[realm.realm_id]?.allowed ||
            (realm.visibility === 'protected' && isBanned(realm.realm_id))
          )
            continue;
          const presentation = realmPresentation(realm.presentation);
          const member = currentMemberships.some((m) => m.realm_id === realm.realm_id);
          const membership =
            includeJoin && context.actor.kind === 'account' ? (member ? 'member' : 'nonmember') : 'unknown';
          const action =
            context.actor.kind === 'anonymous'
              ? includeJoin && realm.visibility === 'public' && realm.join_policy === 'open'
                ? 'sign-in'
                : null
              : admission[realm.realm_id]?.allowed && !isBanned(realm.realm_id)
                ? member
                  ? 'leave'
                  : realm.visibility === 'public' && realm.join_policy === 'open'
                    ? 'join'
                    : null
                : null;
          let members: CommunityPresentation['members'] = unknownMembers;
          try {
            // This snapshot owns the Realm read time. Other source homes have
            // been released before either round; no per-card remote read occurs.
            const count = await readRealmMemberCount(client, { realmId: realm.realm_id, at: time });
            if (count !== null) members = { state: 'current', count: count.count, version: count.version };
          } catch {
            // An unavailable native source cannot supply a total, including zero.
          }
          result.set(realm.realm_id, {
            signature: JSON.stringify([realm, partitions.map((p) => [p.partitionNo, p.epoch]), membership, action]),
            reference: presentation.rules,
            presentation,
            value: {
              realmId: realm.realm_id,
              contextId: realm.context_id,
              name: realm.title,
              description: realm.summary,
              avatar: presentation.avatarMediaId === null ? none : unavailable,
              banner: presentation.bannerMediaId === null ? none : unavailable,
              members,
              rules: presentation.rules === null ? none : unavailable,
              join: { membership, action },
            },
          });
        }
        return result;
      },
      boundedReadOptions(context.deadline),
    );
}
