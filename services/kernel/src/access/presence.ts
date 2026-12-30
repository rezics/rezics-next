import type { AccountActor, AccessClient } from '../request/access.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { jsonObjectParameter } from '../database/json.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { tryAccessApplication } from './adapters/bind.ts';
import { readFollowAgentAttributions } from './public-identity.ts';
import accounts from './presence-accounts.sql';
import set from './presence-set.sql';

export async function readPresenceAccounts(client: AccessClient, viewer: AccountActor, accountIds: readonly string[]) {
  const ids = [...new Set([viewer.accountId, ...accountIds])];
  if (ids.length > 65 || ids.some((id) => routeOf(id) === null)) throw new ProblemError('invalid_request');
  const rows = await nativeSourceQuery(client, accounts, { routes: ids.map((id) => routeOf(id)!), ids });
  const found = new Map(rows.map((row) => [row.accountId, row]));
  const own = found.get(viewer.accountId);
  if (!own || BigInt(own.minimumAuthnEpoch) > BigInt(viewer.authnEpoch)) throw new ProblemError('forbidden');
  return found;
}

/** Bind both ends through the same reciprocal graph and Account evidence as Following. */
export async function presenceFollowTargets(
  client: AccessClient,
  candidates: readonly { accountId: string; verifiedSubjectId: string | null }[],
) {
  const result = new Map<string, { id: string; original: string; subject: string; kind: 'actor' }>();
  const semantic = tryAccessApplication()?.ports.identity;
  if (!semantic || !candidates.length) return result;
  const keys = candidates.map(({ accountId: id, verifiedSubjectId }) => {
    const original = semantic.accountAgentId(id);
    return { id, original, subject: verifiedSubjectId ?? original };
  });
  const current = await readFollowAgentAttributions(
    client,
    keys.map(({ subject }) => subject),
  );
  for (const key of keys) {
    const target = current.get(key.subject);
    if (target?.id === key.id && target.kind === 'actor') result.set(key.id, { ...key, kind: target.kind });
  }
  return result;
}

export async function savePresencePreferences(
  client: AccessClient,
  actor: AccountActor,
  expectedVersion: number,
  value: object,
) {
  const route = routeOf(actor.accountId);
  if (route === null) throw new ProblemError('forbidden');
  const row = await nativeSourceQuery(client, set, {
    route,
    partition: partitionOf(route),
    account_id: actor.accountId,
    authn_epoch: BigInt(actor.authnEpoch),
    expected: BigInt(expectedVersion),
    presence: jsonObjectParameter(value),
  });
  if (!row?.admitted) throw new ProblemError('forbidden');
  if (row.version == null) throw new ProblemError('conflict');
  return Number(row.version);
}
