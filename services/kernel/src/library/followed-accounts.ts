import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { FollowAccountKind } from './follow-model.ts';
import { admitPrivateFollowRead } from './follow-read-admission.ts';
import { withFollowDiscoveryReadConnection } from './follow-discovery-read-connection.ts';
import followed from './followed-accounts.sql';

type Target = { id: string; subject: string; original?: string; kind: FollowAccountKind };

function matches(accounts: readonly Target[], rows: Awaited<ReturnType<typeof followed.run>>) {
  const edges = new Map(rows.map((row) => [row.targetId, row]));
  return new Set(
    accounts.flatMap(({ id, subject, original, kind }) => {
      const current = edges.get(subject);
      // As in Follow activity, a direct explicit unfollow overrides older alias support.
      if (current?.state === 'unfollowed' && current.reason === 'explicit') return [];
      const prior = original ? edges.get(original) : undefined;
      return [current, prior].some((edge) => edge?.state === 'following' && edge.accountKind === kind) ? [id] : [];
    }),
  );
}

/** Private audience decision on the same snapshot as both active Accounts and their
 * reciprocal agent bindings. Neither direction of the Follow edge is returned. */
export async function mutualFollowAudience(client: AccessClient, viewer: Target, candidate: Target) {
  const follows = async (owner: Target, peer: Target) => {
    const route = routeOf(owner.id);
    if (route === null || owner.id === peer.id) return false;
    const rows = await nativeSourceQuery(client, followed, {
      route,
      account_id: owner.id,
      targets: [...new Set([peer.subject, peer.original ?? peer.subject])],
    });
    return matches([peer], rows).has(peer.id);
  };
  return (await follows(viewer, candidate)) && (await follows(candidate, viewer));
}

/** Only reciprocal, currently admitted account bindings enter this read. A verification can
 * move an account's agent without rewriting its followers' original keys. */
export async function readFollowedAccounts(
  pool: Pool,
  actor: Actor,
  accounts: readonly Target[],
  deadline: number,
): Promise<Set<string>> {
  if (actor.kind !== 'account' || !actor.scopes.includes('follow:list')) throw new ProblemError('forbidden');
  if (accounts.length > 100) throw new RangeError('Expected a bounded account selection');
  const owner = await admitPrivateFollowRead(pool, actor, deadline);
  if (!accounts.length) return new Set();
  const targets = [
    ...new Set(accounts.flatMap(({ original, subject }) => (original ? [original, subject] : [subject]))),
  ];
  const rows = await withFollowDiscoveryReadConnection(pool, deadline, (client) =>
    nativeSourceQuery(client, followed, { route: owner.route, account_id: owner.accountId, targets }),
  );
  await admitPrivateFollowRead(pool, actor, deadline, owner);
  return matches(accounts, rows);
}
