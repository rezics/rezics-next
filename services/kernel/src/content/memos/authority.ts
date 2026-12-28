import type { AccessCheck, AccessClient, AccountActor, Actor } from '../../request/access.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import closed from './closed.sql';
import { routeOf } from '../../route/route.ts';
import { readReleasedIdentityMappingsInSnapshot } from '../../semantic/identity-adapters/identity-epoch-read.ts';
import { relatedReadVisibility, subjectReadEligibility } from '../../semantic/eligibility.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { accessCheck, readAccount } from '../access-port.ts';
import { KnowledgeNotFoundError, type KnowledgeDependencies } from '../knowledge-model.ts';

export const MEMO_SUBJECT_LIMIT = 16;
export const MEMO_EXCERPT_LIMIT = 160;

export function memoOwner(actor: Actor, owner: string) {
  const route = routeOf(owner);
  if (
    route === null ||
    actor.kind !== 'account' ||
    actor.accountId !== owner ||
    (actor.requestedBy !== null && actor.requestedBy !== owner)
  )
    throw new KnowledgeNotFoundError();
  return { route, owner, actor };
}

export async function currentPersonalAccount(
  client: AccessClient,
  { route, owner, actor }: ReturnType<typeof memoOwner>,
) {
  const account = await readAccount(client, route, owner);
  return (
    account?.kind === 'actor' &&
    account.operatorAccountId === null &&
    account.state === 'active' &&
    !account.fenced &&
    Number.isSafeInteger(actor.authnEpoch) &&
    actor.authnEpoch > 0 &&
    account.minimumAuthnEpoch <= BigInt(actor.authnEpoch) &&
    (await client.query(closed.sql, nativeQueryValues(closed, { route, owner }))).rows.length === 0
  );
}

/** Prepare outside the owner checkout. Recheck each original and terminal in the snapshot
 * disclosing the memo. An invisible target removes only its own link, keeping slot identity. */
export async function prepareMemoLinks(
  deps: KnowledgeDependencies,
  actor: AccountActor,
  ids: readonly string[],
  deadline: number,
) {
  if (ids.length > MEMO_SUBJECT_LIMIT || ids.some((id) => routeOf(id) === null)) throw new KnowledgeNotFoundError();
  const { mappings } = await withReadTransaction(
    deps.pool,
    (client) => readReleasedIdentityMappingsInSnapshot(client, ids),
    deadline,
  );
  const endpoints = new Set<string>();
  for (const mapping of mappings) {
    if (mapping.state === 'mapped') {
      endpoints.add(mapping.original);
      endpoints.add(mapping.terminal);
    }
  }
  const checks: { id: string; check: AccessCheck }[] = [];
  for (const id of endpoints) {
    const target = { id, route: routeOf(id)! };
    const check = await accessCheck(
      deps.access,
      actor,
      'subject:read',
      { ...target, eligibility: subjectReadEligibility(target) },
      { pool: deps.pool, deadline },
    );
    checks.push({ id, check });
  }
  return async (client: AccessClient) => {
    const current = await readReleasedIdentityMappingsInSnapshot(client, ids);
    const visible = await relatedReadVisibility(client, [...endpoints]);
    const allowed = new Set<string>();
    for (const { id, check } of checks) {
      if (visible[id] && (await check(client))) allowed.add(id);
    }
    return ids.map((id, index) => {
      const before = mappings[index];
      const after = current.mappings[index];
      return before?.state === 'mapped' &&
        after?.state === 'mapped' &&
        before.original === id &&
        after.original === id &&
        before.epoch === after.epoch &&
        before.terminal === after.terminal &&
        allowed.has(id) &&
        allowed.has(after.terminal)
        ? after
        : null;
    });
  };
}
