import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import type { FollowAccountKind } from './follow-model.ts';
import { admitPrivateFollowRead } from './follow-read-admission.ts';
import { withFollowDiscoveryReadConnection } from './follow-discovery-read-connection.ts';
import followed from './followed-accounts.sql';

/** Only reciprocal, currently admitted account bindings enter this read. A verification can
 * move an account's agent without rewriting its followers' original keys. */
export async function readFollowedAccounts(
  pool: Pool,
  actor: Actor,
  accounts: readonly { id: string; subject: string; original?: string; kind: FollowAccountKind }[],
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
