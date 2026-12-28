import { createHash } from 'node:crypto';
import { nativeQueryValues } from '../database/native-source-query.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { accessCheck, readAccount } from './access-port.ts';
import { KnowledgeNotFoundError, type KnowledgeDependencies, type KnowledgeReadContext } from './knowledge-model.ts';
import { snapshot } from './reads.ts';
import closed from './knowledge-account-closed.sql';

// Personal work stays with a direct active account. A notebook role cannot supply this authority.
export function personalOwner(actor: Actor, owner: string) {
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
  { route, owner, actor }: ReturnType<typeof personalOwner>,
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

export async function personalReader(deps: KnowledgeDependencies, owner: string, context: KnowledgeReadContext) {
  const source = personalOwner(context.actor, owner);
  const check = await accessCheck(
    deps.access,
    source.actor,
    'account:read',
    { route: source.route, id: owner },
    { pool: deps.pool, deadline: context.deadline },
  );
  return {
    ...source,
    read<T>(select: (client: AccessClient) => Promise<T>) {
      return snapshot(deps, owner, context, async (client) => {
        if (!(await currentPersonalAccount(client, source)) || !(await check(client)))
          throw new KnowledgeNotFoundError();
        return select(client);
      });
    },
  };
}

export function personalAudience({ owner, actor }: ReturnType<typeof personalOwner>) {
  return {
    owner,
    clientId: actor.clientId,
    requestedBy: actor.requestedBy,
    authnEpoch: actor.authnEpoch,
    scopes: createHash('sha256')
      .update(JSON.stringify([...actor.scopes].sort()))
      .digest('hex'),
  };
}
