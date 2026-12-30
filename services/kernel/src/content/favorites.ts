import {
  collectionTargetIdentity,
  isCatalogueTarget,
  isCollectionTarget,
  nativeTargetFamily,
  memberTarget,
  sameResource,
  type CollectionMembership,
  type CollectionTarget,
  type ResourceSummary,
} from '@rezics/operations/resource';
import { limit as pageLimit, orderBy, sql, where } from 'reylo';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import {
  noEffect,
  principalCommandIdentity,
  runCommand,
  type CommandOutcome,
  type CommandTransaction,
} from '../command/command.ts';
import { registerTrash, consumeTrash, type TrashAdapter } from '../command/trash.ts';
import { createNativeResourceReader } from '../resource/native.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import { readPublicViews } from './access-port.ts';
import { RECORD_WINDOW, recordWindow, type RecordAudience, type RecordSelection } from '../tokens/record-window.ts';
import records from './favorite-records.sql';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import { lockErasureFence } from './erasure-fence.ts';
import {
  authorizeFavoriteChange,
  authorizeFavoriteList,
  FAVORITE_CHANGED_EVENT,
  FAVORITE_COMMAND,
  favoriteOwner,
  favoriteReceipt,
  prepareFavoriteList,
  type FavoriteDependencies,
  type FavoriteOwner,
} from './favorite-authority.ts';
import { watchReadOptions } from './watch-authority.ts';
import selected from './favorite-selected.sql';
import firstFavorite from './favorite-first.sql';
import addFavorite from './favorite-add.sql';
import pointFavorite from './favorite-point.sql';
import updateFavorite from './favorite-update.sql';
import favorites from './favorite-page.sql';
import withdrawFavorite from './favorite-withdraw.sql';
import retainedFavorite from './favorite-retained.sql';
import restoreFavorite from './favorite-restore.sql';

export const FAVORITES_PATH = '/v1/contentFavorites';
export const FAVORITE_PAGE_LIMIT = 20;
export const FAVORITE_POST_STATE_LIMIT = 40;
export const FAVORITE_NOTE_LIMIT = 1000;

export type FavoriteSort = 'manual' | 'newest' | 'oldest';
export type FavoriteEntry = CollectionMembership & {
  resource: ResourceSummary | null;
  updatedAt: string;
  audience: RecordAudience;
};
type FavoriteUpdate =
  | { audience: RecordAudience; note?: never; expectedNote?: never; moveToFirst?: never }
  | { note: string | null; expectedNote: string | null; moveToFirst?: true }
  | { moveToFirst: true; note?: never; expectedNote?: never };

function audienceOf(value: string): RecordAudience {
  if (value !== 'public' && value !== 'private') throw new ProblemError('dependency_unavailable');
  return value;
}

async function disclose(
  deps: Pick<FavoriteDependencies, 'readResources'>,
  actor: Actor,
  targets: readonly CollectionTarget[],
  deadline: number,
  mode: 'public' | 'owner' = 'public',
) {
  if (!targets.length) return [];
  const summaries = await deps.readResources(actor, targets, deadline, mode);
  if (summaries.length !== targets.length) throw new ProblemError('dependency_unavailable');
  return targets.map((target, index) => {
    const item = summaries[index];
    if (item === null) return null;
    if (!item || !sameResource(item, target)) throw new ProblemError('dependency_unavailable');
    if (mode === 'owner') return item;
    // Public records expose a readable destination, never the private Post presentation.
    return {
      ...collectionTargetIdentity(target),
      title: item.title,
      ...(item.threadId ? { threadId: item.threadId } : {}),
    };
  });
}

async function ownerPartitionEpoch(client: AccessClient, owner: Pick<FavoriteOwner, 'partition'>): Promise<number> {
  const state = await readPartition(client, owner.partition);
  if (!state || state.writeState === 'moved') throw new ProblemError('partition_unavailable');
  return state.epoch;
}

type FavoriteAnchor = Readonly<{ at: string; id: string }>;

export function favoritePageQuery(sort: FavoriteSort, after: FavoriteAnchor | null, limit: number): typeof favorites {
  const column = sort === 'manual' ? favorites.$rankedAt : favorites.$createdAt;
  const order = sort === 'oldest' ? sql`ASC` : sql`DESC`;
  const sortBy = orderBy`${column} ${order}, ${favorites.$id} ${order}`;
  const withSentinel = pageLimit(limit + 1);
  if (!after) return favorites.extend(sortBy, withSentinel);
  const operator = sort === 'oldest' ? sql`>` : sql`<`;
  return favorites.extend(
    where`(${column}, ${favorites.$id}) ${operator} (${after.at}::timestamptz, ${after.id}::uuid)`,
    sortBy,
    withSentinel,
  );
}

async function favoriteRecordWindow(
  deps: FavoriteDependencies,
  actor: Actor,
  query: RecordSelection,
  deadline: number,
  publicAccount?: string,
) {
  const owner = publicAccount === undefined ? favoriteOwner(actor) : null;
  const accountId = owner?.id ?? publicAccount!;
  const route = routeOf(accountId);
  if (route === null) throw new ProblemError('not_found');
  const home = { partition: partitionOf(route) };
  const admit = async () => {
    if (owner) await authorizeFavoriteList(deps, owner, deadline);
    return withBoundedReadConnection(
      deps.pool,
      deadline,
      async (client) => {
        if (!owner && !(await readPublicViews(client, [accountId])).get(accountId)?.collections)
          throw new ProblemError('not_found');
        return ownerPartitionEpoch(client, home);
      },
      watchReadOptions,
    );
  };
  const epoch = await admit();
  const audience = owner ? query.audience : 'public';
  const page = await recordWindow(
    deps.tokens,
    deps.clock(),
    owner ? 'GET /v1/contentFavorites/records' : 'GET /v1/publicFavoriteRecords',
    actor.kind === 'account' ? actor.accountId : null,
    accountId,
    owner ? query : { ...query, audience: 'public' },
    epoch,
    (after) => {
      const order = orderBy`${records.$savedAt} DESC, ${records.$id} DESC`;
      const take = pageLimit(RECORD_WINDOW + 1);
      const statement =
        after && audience
          ? records.extend(
              where`${records.$audience} = ${audience}::text AND (${records.$savedAt}, ${records.$id}) < (${after.savedAt}::timestamptz, ${after.id}::uuid)`,
              order,
              take,
            )
          : after
            ? records.extend(
                where`(${records.$savedAt}, ${records.$id}) < (${after.savedAt}::timestamptz, ${after.id}::uuid)`,
                order,
                take,
              )
            : audience
              ? records.extend(where`${records.$audience} = ${audience}::text`, order, take)
              : records.extend(order, take);
      return withBoundedReadConnection(
        deps.pool,
        deadline,
        (client) => nativeSourceQuery(client, statement, { route, account_id: accountId }),
        watchReadOptions,
      );
    },
  );
  const targets = await disclose(deps, actor, page.page.map(memberTarget), deadline, owner ? 'owner' : 'public');
  const current = owner ? null : new Set((await page.refresh()).map((row) => row.id));
  return {
    page,
    targets,
    current,
    async recheck() {
      if (epoch !== (await admit())) throw new ProblemError('partition_unavailable');
    },
  };
}

export async function listPublicFavoriteRecords(
  deps: FavoriteDependencies,
  actor: Actor,
  query: RecordSelection,
  deadline: number,
  publicAccount: string,
) {
  const { page, targets, current, recheck } = await favoriteRecordWindow(deps, actor, query, deadline, publicAccount);
  await recheck();
  const entries = page.page.flatMap((row, index) => {
    const target = targets[index];
    return current?.has(row.id) && target ? [{ target }] : [];
  });
  return { entries, next: page.next };
}

export async function listFavoriteRecords(
  deps: FavoriteDependencies,
  actor: Actor,
  query: RecordSelection,
  deadline: number,
) {
  const { page, targets, recheck } = await favoriteRecordWindow(deps, actor, query, deadline);
  await recheck();
  const entries = page.page.map((row, index) => ({
    id: row.id,
    audience: audienceOf(row.audience),
    savedAt: new Date(row.savedAt).toISOString(),
    target: targets[index] ?? null,
  }));
  return { entries, next: page.next };
}

export async function listFavorites(
  deps: FavoriteDependencies,
  actor: Actor,
  input: { favoriteId?: string; sort?: FavoriteSort; limit?: number; cursor?: string },
  deadline: number,
) {
  const owner = favoriteOwner(actor);
  await authorizeFavoriteList(deps, owner, deadline);
  const collectionId = deps.favoriteCollectionId(owner.id);
  const { favoriteId } = input;
  if (favoriteId !== undefined && (input.cursor !== undefined || input.sort !== undefined || input.limit !== undefined))
    throw new ProblemError('invalid_request');
  const limit = input.limit ?? FAVORITE_PAGE_LIMIT;
  const sort = input.sort ?? 'manual';
  if (!Number.isInteger(limit) || limit < 1 || limit > FAVORITE_PAGE_LIMIT) throw new ProblemError('invalid_request');
  const binding = {
    route: `GET ${FAVORITES_PATH}`,
    viewer: owner.id,
    query: {
      collectionId,
      sort,
      limit,
      clientId: owner.actor.clientId,
      authnEpoch: owner.actor.authnEpoch,
    },
  };
  const now = deps.clock();
  const { rows, epoch } = await withBoundedReadConnection(
    deps.pool,
    deadline,
    async (client) => {
      const epoch = await ownerPartitionEpoch(client, owner);
      let after: FavoriteAnchor | null = null;
      if (input.cursor !== undefined) {
        const cursor = await decodeListCursor(deps.tokens, binding, input.cursor, now);
        if (
          !cursor.ok ||
          cursor.epoch !== epoch ||
          cursor.after.length !== 2 ||
          typeof cursor.after[0] !== 'string' ||
          !Number.isFinite(Date.parse(cursor.after[0])) ||
          typeof cursor.after[1] !== 'string' ||
          routeOf(cursor.after[1]) !== owner.route
        )
          throw new ProblemError('invalid_cursor');
        after = { at: cursor.after[0], id: cursor.after[1] };
      }
      // Reviewing a saved link never walks the owner's pages or widens the bookmark state probe.
      const selection =
        favoriteId === undefined
          ? favoritePageQuery(sort, after, limit)
          : favorites.extend(where`${favorites.$id} = ${favoriteId}::uuid`, pageLimit(1));
      const rows = await nativeSourceQuery(client, selection, {
        route: owner.route,
        account_id: owner.id,
      });
      return { rows, epoch };
    },
    watchReadOptions,
  );

  const page = rows.slice(0, limit);
  const resources = await disclose(deps, actor, page.map(memberTarget), deadline, 'owner');
  const last = page.at(-1);
  const nextCursor =
    last && rows.length > limit
      ? await encodeListCursor(
          deps.tokens,
          binding,
          { epoch, after: [sort === 'manual' ? last.rankedAt : last.createdAt, last.id] },
          now,
        )
      : null;
  if (page.length) {
    await authorizeFavoriteList(deps, owner, deadline);
    const currentEpoch = await withBoundedReadConnection(
      deps.pool,
      deadline,
      (client) => ownerPartitionEpoch(client, owner),
      watchReadOptions,
    );
    if (currentEpoch !== epoch) throw new ProblemError('partition_unavailable');
  }
  return {
    collectionId,
    entries: page.map((row, index): FavoriteEntry => {
      const resource = resources[index] ?? null;
      return {
        id: row.id,
        audience: audienceOf(row.audience),
        note: row.note,
        addedAt: new Date(row.createdAt).toISOString(),
        updatedAt: new Date(row.updatedAt).toISOString(),
        target: resource ? collectionTargetIdentity(resource) : null,
        subjectId: isCatalogueTarget(resource) ? resource.id : null,
        resource,
      };
    }),
    nextCursor,
  };
}

function selectedFavorites(
  client: AccessClient,
  owner: FavoriteOwner,
  target: CollectionTarget,
  postIds: string[] = [],
) {
  return nativeSourceQuery(client, selected, {
    route: owner.route,
    account_id: owner.id,
    families: [nativeTargetFamily(target), ...postIds.map(() => 'post')],
    target_ids: [target.id, ...postIds],
  });
}

export async function readFavoriteStates(
  deps: FavoriteDependencies,
  actor: Actor,
  input: CollectionTarget & { postIds?: string },
  deadline: number,
) {
  const owner = favoriteOwner(actor);
  await authorizeFavoriteList(deps, owner, deadline);
  const missing = { available: false, favorite: null, posts: [] };
  if (!isCollectionTarget(input)) return missing;
  const target = collectionTargetIdentity(input);
  const postIds = input.postIds?.split(',') ?? [];
  if (
    (postIds.length && target.family !== 'thread') ||
    postIds.length > FAVORITE_POST_STATE_LIMIT ||
    new Set(postIds).size !== postIds.length ||
    postIds.some((id) => routeOf(id) === null || routeOf(id) !== routeOf(target.id))
  )
    throw new ProblemError('invalid_request');
  const { rows, epoch } = await withBoundedReadConnection(
    deps.pool,
    deadline,
    async (client) => ({
      epoch: await ownerPartitionEpoch(client, owner),
      rows: await selectedFavorites(client, owner, target, postIds),
    }),
    watchReadOptions,
  );
  const primary = rows.find((row) => row.family === nativeTargetFamily(target) && row.targetId === target.id);
  const savedPosts = postIds.length ? rows.filter((row) => row.family === 'post') : [];
  const [current, ...posts] = await disclose(
    deps,
    actor,
    [target, ...savedPosts.map((row) => ({ family: 'post' as const, id: row.targetId }))],
    deadline,
  );
  await authorizeFavoriteList(deps, owner, deadline);
  const currentEpoch = await withBoundedReadConnection(
    deps.pool,
    deadline,
    (client) => ownerPartitionEpoch(client, owner),
    watchReadOptions,
  );
  if (currentEpoch !== epoch) throw new ProblemError('partition_unavailable');
  if (!current) return missing;
  return {
    available: true,
    favorite: primary ? { id: primary.id, audience: audienceOf(primary.audience) } : null,
    posts: savedPosts.flatMap((row, index) =>
      posts[index]?.threadId === target.id
        ? [{ postId: row.targetId, favoriteId: row.id, audience: audienceOf(row.audience) }]
        : [],
    ),
  };
}

type FavoriteWriteContext = { idempotencyKey: string; deadline: number };
type FavoriteChange =
  | { kind: 'save'; target: CollectionTarget }
  | { kind: 'update'; id: string; changes: FavoriteUpdate }
  | { kind: 'remove'; id: string; expectedNote: string | null };

async function declareFavoriteHistory(tx: CommandTransaction, owner: FavoriteOwner, changed: boolean) {
  const accounts = [{ accountId: owner.id, accountRoute: owner.route, roles: ACCOUNT_ROLE_BITS.owner }];
  await declareCommandHistory(tx, FAVORITE_COMMAND, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: changed ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
  });
}

async function applyFavoriteSave(tx: CommandTransaction, owner: FavoriteOwner, target: CollectionTarget) {
  const [previous] = await selectedFavorites(tx, owner, target);
  await declareFavoriteHistory(tx, owner, !previous);
  if (previous) return noEffect({ id: previous.id });
  const point = { route: owner.route, account_id: owner.id };
  const rank = await firstFavorite.run(tx, point);
  const id = newId(owner.route);
  const inserted = await addFavorite.run(tx, {
    ...point,
    favorite_id: id,
    family: nativeTargetFamily(target),
    target_id: target.id,
    rank: rank?.rank ?? null,
  });
  if (!inserted) throw new ProblemError('transaction_retry_exhausted');
  return favoriteChanged(owner, { id });
}

function favoriteChanged<T>(owner: FavoriteOwner, value: T) {
  return { value, events: [{ type: FAVORITE_CHANGED_EVENT, subject: owner.id, data: {} }] };
}

async function applyFavoriteUpdate(tx: CommandTransaction, owner: FavoriteOwner, id: string, changes: FavoriteUpdate) {
  const point = { route: owner.route, account_id: owner.id, favorite_id: id };
  const current = await pointFavorite.run(tx, point);
  if (!current) throw new ProblemError('not_found');
  // This read is inside the owner fence and runs only for a new command, after replay resolution.
  if (changes.note !== undefined && current.note !== changes.expectedNote) throw new ProblemError('conflict');
  const note = changes.note === undefined ? current.note : changes.note;
  const first = changes.moveToFirst ? await firstFavorite.run(tx, { route: owner.route, account_id: owner.id }) : null;
  const rank = first && first.id !== id ? first.rank : null;
  const audience = 'audience' in changes ? changes.audience : current.audience;
  const changed = current.note !== note || rank !== null || current.audience !== audience;
  await declareFavoriteHistory(tx, owner, changed);
  if (!changed) return noEffect({ id });
  await updateFavorite.run(tx, { ...point, note, audience, rank });
  return favoriteChanged(owner, { id });
}

async function applyFavoriteRemove(
  tx: CommandTransaction,
  owner: FavoriteOwner,
  id: string,
  expectedNote: string | null,
) {
  const current = await pointFavorite.run(tx, { route: owner.route, account_id: owner.id, favorite_id: id });
  if (current && current.note !== expectedNote) throw new ProblemError('conflict');
  const changed = !!current;
  await declareFavoriteHistory(tx, owner, changed);
  if (!changed) return noEffect({});
  const { deletedAt } = await registerTrash(tx, { route: owner.route, ownerId: owner.id, kind: 'favorite', id });
  await withdrawFavorite.run(tx, {
    route: owner.route,
    account_id: owner.id,
    favorite_id: id,
    deleted_at: deletedAt,
  });
  return favoriteChanged(owner, {});
}

export const favoriteTrash: TrashAdapter = {
  kinds: ['favorite'],
  async preparePreview(item, ctx) {
    const owner = favoriteOwner(ctx.actor);
    if (owner.id !== item.ownerId || owner.route !== item.route) throw new ProblemError('not_found');
    return prepareFavoriteList(ctx, owner, ctx.deadline);
  },
  async preview(tx, item) {
    const row = await nativeSourceQuery(tx, retainedFavorite, {
      route: item.route,
      account_id: item.ownerId,
      favorite_id: item.id,
    });
    // The owner's note remains theirs even after the destination becomes unavailable.
    return row ? { title: 'Favorite', ...(row.note ? { text: row.note } : {}), public: false } : null;
  },
  async restoreNative(item, ctx) {
    const owner = favoriteOwner(ctx.actor);
    if (owner.id !== item.ownerId || owner.route !== item.route) throw new ProblemError('not_found');
    const point = { route: owner.route, account_id: owner.id, favorite_id: item.id };
    const validateTarget = async () => {
      const row = await withBoundedReadConnection(
        ctx.pool,
        ctx.deadline,
        (client) => nativeSourceQuery(client, retainedFavorite, point),
        watchReadOptions,
      );
      if (!row) throw new ProblemError('not_found');
      const target = memberTarget(row);
      const deps = { readResources: createNativeResourceReader(ctx) };
      if (!isCollectionTarget(target) || !(await disclose(deps, ctx.actor, [target], ctx.deadline))[0])
        throw new ProblemError('not_found');
    };
    return runCommand(
      ctx.pool,
      {
        ...principalCommandIdentity(ctx.actor),
        partition: owner.partition,
        deadline: ctx.deadline,
        clock: ctx.clock,
        authorization: authorizeFavoriteChange(ctx, owner, ctx.deadline, validateTarget),
        receipt: favoriteReceipt(ctx, owner, ctx.idempotencyKey, {
          kind: 'restore',
          id: item.id,
          deletionId: item.deletionId,
        }),
      },
      async (tx) => {
        if (await lockErasureFence(tx, owner.id)) throw new ProblemError('not_found');
        const row = await retainedFavorite.run(tx, point);
        if (!row || !(await consumeTrash(tx, item))) throw new ProblemError('not_found');
        // The same fence serializes saving a new bookmark. Never overwrite it or republish an old one.
        if ((await selectedFavorites(tx, owner, memberTarget(row))).length) throw new ProblemError('conflict');
        await declareFavoriteHistory(tx, owner, true);
        await restoreFavorite.run(tx, point);
        return favoriteChanged(owner, { id: item.id });
      },
    );
  },
};

export function changeFavorite(
  deps: FavoriteDependencies,
  actor: Actor,
  input: Exclude<FavoriteChange, { kind: 'remove' }>,
  context: FavoriteWriteContext,
): Promise<CommandOutcome<{ id: string }>>;
export function changeFavorite(
  deps: FavoriteDependencies,
  actor: Actor,
  input: Extract<FavoriteChange, { kind: 'remove' }>,
  context: FavoriteWriteContext,
): Promise<CommandOutcome<Record<string, never>>>;
export function changeFavorite(
  deps: FavoriteDependencies,
  actor: Actor,
  input: FavoriteChange,
  context: FavoriteWriteContext,
) {
  const owner = favoriteOwner(actor);
  if (input.kind === 'update' && !('audience' in input.changes)) {
    const { note, expectedNote, moveToFirst } = input.changes;
    if ((note === undefined) !== (expectedNote === undefined) || (note === undefined && !moveToFirst))
      throw new ProblemError('invalid_request');
  }
  if (input.kind === 'remove' || input.kind === 'update') {
    const values = input.kind === 'remove' ? [input.expectedNote] : [input.changes.note, input.changes.expectedNote];
    for (const value of values) {
      if (typeof value === 'string' && (value.includes('\0') || !value.isWellFormed()))
        throw new ProblemError('invalid_request');
    }
  }
  const validateTarget =
    input.kind === 'save' ||
    (input.kind === 'update' && 'audience' in input.changes && input.changes.audience === 'public')
      ? async () => {
          // An unavailable entry can still be hidden, annotated or removed. Sharing needs fresh disclosure.
          const target =
            input.kind === 'save'
              ? input.target
              : await withBoundedReadConnection(
                  deps.pool,
                  context.deadline,
                  async (client) => {
                    const row = await nativeSourceQuery(client, pointFavorite, {
                      route: owner.route,
                      account_id: owner.id,
                      favorite_id: input.id,
                    });
                    if (!row) throw new ProblemError('not_found');
                    return memberTarget(row);
                  },
                  watchReadOptions,
                );
          if (target.family === 'subject' && target.id === deps.favoriteCollectionId(owner.id))
            throw new ProblemError('invalid_request');
          if (!isCollectionTarget(target) || !(await disclose(deps, actor, [target], context.deadline))[0])
            throw new ProblemError('not_found');
        }
      : undefined;
  return runCommand<{ id: string } | Record<string, never>>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: owner.partition,
      deadline: context.deadline,
      clock: deps.clock,
      authorization: authorizeFavoriteChange(deps, owner, context.deadline, validateTarget),
      receipt: favoriteReceipt(deps, owner, context.idempotencyKey, input),
    },
    async (tx) => {
      // This owner-local fence also serializes every mutation and the rank computation.
      if (await lockErasureFence(tx, owner.id)) throw new ProblemError('not_found');
      if (input.kind === 'save') return applyFavoriteSave(tx, owner, input.target);
      if (input.kind === 'update') return applyFavoriteUpdate(tx, owner, input.id, input.changes);
      return applyFavoriteRemove(tx, owner, input.id, input.expectedNote);
    },
  );
}
