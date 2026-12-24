import { createHmac } from 'node:crypto';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { principalCommandIdentity, type CommandAuthorization } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { accessCheck, admitGroup, readAccount, resourceAuthorization } from './access-port.ts';
import type { ContentReadDependencies } from './reads.ts';
import { watchReadOptions } from './watch-authority.ts';

export const FAVORITE_GROUP = 'content_favorites';
export const FAVORITE_LIST = 'content_favorite:list';
export const FAVORITE_MANAGE = 'content_favorite:manage';
export const FAVORITE_COMMAND = 'content.favorite.change';
export const FAVORITE_CHANGED_EVENT = 'com.rezics.content.favorite.changed.v1';

export type FavoritePageKey = FavoriteLibraryKey | { resourceKind: 'conversation'; resourceId: string };
export type FavoriteLibraryKey = { resourceKind: 'subject' | 'realm' | 'zone' | 'collection'; resourceId: string };
export type FavoriteDependencies = ContentReadDependencies & {
  readonly routeKey: Uint8Array;
  readonly favoriteDestination?: (
    actor: Actor,
    collectionId: string,
    deadline: number,
  ) => Promise<{ id: string; title: string } | null>;
  /** Positional, bounded disclosure from the native page owners. No submitted label or URL is stored. */
  readonly favoritePages?: (
    actor: Actor,
    keys: readonly FavoriteLibraryKey[],
    deadline: number,
  ) => Promise<({ title: string | null } | null)[]>;
};

export function favoriteOwner(actor: Actor) {
  if (actor.kind !== 'account') throw new ProblemError('authentication_required');
  if (actor.requestedBy !== null && actor.requestedBy !== actor.accountId) throw new ProblemError('not_found');
  const route = routeOf(actor.accountId);
  if (route === null) throw new ProblemError('not_found');
  return { actor, id: actor.accountId, route, partition: partitionOf(route) };
}

export type FavoriteOwner = ReturnType<typeof favoriteOwner>;

async function ownerStillCurrent(client: AccessClient, owner: FavoriteOwner): Promise<boolean> {
  const current = await readAccount(client, owner.route, owner.id);
  if (
    !current ||
    current.kind !== 'actor' ||
    current.operatorAccountId !== null ||
    current.state !== 'active' ||
    current.fenced ||
    !Number.isSafeInteger(owner.actor.authnEpoch) ||
    owner.actor.authnEpoch < 1 ||
    current.minimumAuthnEpoch > BigInt(owner.actor.authnEpoch)
  )
    return false;
  const result = await client.query(
    `SELECT 1 FROM content.erasure_fence
     WHERE route=$1 AND account_id=$2 AND closed_at IS NOT NULL`,
    [owner.route, owner.id],
  );
  return result.rows.length === 0;
}

function favoriteGate(
  deps: FavoriteDependencies,
  owner: FavoriteOwner,
  action: typeof FAVORITE_LIST | typeof FAVORITE_MANAGE,
  deadline: number,
) {
  return admitGroup({
    pool: deps.pool,
    access: () => deps.access,
    actor: owner.actor,
    group: FAVORITE_GROUP,
    clientAction: action,
    deadline,
    clock: deps.clock,
  });
}

export async function authorizeFavoriteList(deps: FavoriteDependencies, owner: FavoriteOwner, deadline: number) {
  await favoriteGate(deps, owner, FAVORITE_LIST, deadline);
  const allowed = await accessCheck(
    deps.access,
    owner.actor,
    FAVORITE_LIST,
    { route: owner.route, id: owner.id },
    { pool: deps.pool, deadline },
  );
  await withBoundedReadConnection(
    deps.pool,
    deadline,
    async (client) => {
      if (!(await ownerStillCurrent(client, owner))) throw new ProblemError('not_found');
      if (!(await allowed(client))) throw new ProblemError('forbidden');
    },
    watchReadOptions,
  );
}

export function authorizeFavoriteChange(
  deps: FavoriteDependencies,
  owner: FavoriteOwner,
  deadline: number,
  validateTarget?: () => Promise<void>,
): CommandAuthorization {
  const base = resourceAuthorization({
    access: deps.access,
    actor: owner.actor,
    action: FAVORITE_MANAGE,
    anchor: { resource: { route: owner.route, id: owner.id }, validate: (client) => ownerStillCurrent(client, owner) },
    context: { pool: deps.pool, deadline, partition: owner.partition },
  });
  const forbidden = () => new ProblemError('forbidden');
  return {
    ...base,
    denied: forbidden,
    async prepare(attempt) {
      // Access, explicit exposure and ordinary Content authority all precede a fresh or replayed receipt.
      await favoriteGate(deps, owner, FAVORITE_MANAGE, deadline);
      try {
        const proof = await base.prepare!(attempt);
        await validateTarget?.();
        return proof;
      } catch (error) {
        if (error instanceof GrantDeniedError) throw forbidden();
        throw error;
      }
    },
  };
}

export function favoriteReceipt(deps: FavoriteDependencies, owner: FavoriteOwner, key: string, input: unknown) {
  return {
    kind: FAVORITE_COMMAND,
    key,
    // This domain-separated digest keeps low-entropy notes out of the receipt and out of offline guessing.
    digest: createHmac('sha256', deps.routeKey)
      .update('rezics.content.favorite.receipt.v1\0')
      .update(JSON.stringify([principalCommandIdentity(owner.actor), input]))
      .digest(),
  };
}
