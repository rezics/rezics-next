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
  type FavoriteDependencies,
  type FavoriteOwner,
  type FavoritePageKey,
} from './favorite-authority.ts';
import {
  ContentNotFoundError,
  readPostMetadata,
  readThreadOpeningMetadata,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import { watchReadOptions } from './watch-authority.ts';
import { readConversationTitles } from './conversation-reads.ts';
import favorites from './favorite-page.sql';

export const FAVORITES_PATH = '/v1/contentFavorites';
export const FAVORITE_PAGE_LIMIT = 20;
export const FAVORITE_POST_STATE_LIMIT = 40;
export const FAVORITE_NOTE_LIMIT = 1000;

export type FavoriteSort = 'manual' | 'newest' | 'oldest';
type FavoriteTarget = { threadId: string; postId: string | null };
type FavoriteReference = FavoriteTarget & { id: string };
type FavoritePresentation = FavoriteTarget & {
  title: string | null;
  post?: Pick<NativePostMetadata, 'authorId' | 'createdAt' | 'isReply'>;
};
type FavoriteUpdate =
  | { audience: RecordAudience; note?: never; expectedNote?: never; moveToFirst?: never }
  | { note: string | null; expectedNote: string | null; moveToFirst?: true }
  | { moveToFirst: true; note?: never; expectedNote?: never };
type RetainedMetadata = Parameters<RetainContentRead<NativePostMetadata>>[0];

function validTarget({ threadId, postId }: FavoriteTarget): boolean {
  const route = routeOf(threadId);
  return route !== null && (postId === null || routeOf(postId) === route);
}

function canSave(metadata: NativePostMetadata | null, includeReviews: boolean): metadata is NativePostMetadata {
  return (
    (metadata?.kind === 'discussion' || (includeReviews && metadata?.kind === 'review')) &&
    (metadata.visibility === 'published' || metadata.visibility === 'protected')
  );
}

async function observeOpening(
  deps: FavoriteDependencies,
  actor: Actor,
  deadline: number,
  threadId: string,
  includeReviews: boolean,
) {
  let retained: RetainedMetadata | undefined;
  try {
    const current = await readThreadOpeningMetadata(deps, threadId, { actor, deadline }, (finish) => {
      retained = finish;
    });
    if (!canSave(current, includeReviews) || !retained) return null;
    return retained;
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

async function observePost(
  deps: FavoriteDependencies,
  actor: Actor,
  deadline: number,
  target: FavoriteTarget,
  includeReviews: boolean,
) {
  if (target.postId === null) return null;
  let retained: RetainedMetadata | undefined;
  try {
    const current = await readPostMetadata(
      deps,
      target.threadId,
      target.postId,
      { actor, deadline },
      undefined,
      (finish) => {
        retained = finish;
      },
    );
    if (!canSave(current.value, includeReviews) || !retained) return null;
    return retained;
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

/** Keep the native source observations until other targets have been prepared. Titles come from
 * the current opening metadata. Content independently checks a reply's exact ancestry and Access. */
export async function discloseFavoriteTargets(
  deps: FavoriteDependencies,
  actor: Actor,
  deadline: number,
  targets: readonly FavoriteTarget[],
  mode: 'link' | 'owner' | 'like' = 'link',
): Promise<(FavoritePresentation | null)[]> {
  const includeReviews = mode === 'like';
  const openings = new Map<string, Promise<RetainedMetadata | null>>();
  const retainedPosts: (RetainedMetadata | null)[] = [];
  const window = 4;
  for (let start = 0; start < targets.length; start += window) {
    const selections = await Promise.all(
      targets.slice(start, start + window).map(async (target) => {
        if (!validTarget(target)) return null;
        let opener = openings.get(target.threadId);
        if (!opener) {
          opener = observeOpening(deps, actor, deadline, target.threadId, includeReviews);
          openings.set(target.threadId, opener);
        }
        if (!(await opener)) return null;
        return observePost(deps, actor, deadline, target, includeReviews);
      }),
    );
    retainedPosts.push(...selections);
  }

  const currentPosts: (NativePostMetadata | null)[] = [];
  for (let start = 0; start < targets.length; start += window) {
    currentPosts.push(
      ...(await Promise.all(
        retainedPosts.slice(start, start + window).map(async (finish) => {
          const post = finish ? (await finish()).value : null;
          return canSave(post, includeReviews) ? post : null;
        }),
      )),
    );
  }

  // Refresh each common opening after the final reply checks. A lost opening
  // withholds the title and destination for its entire group.
  const currentOpenings = new Map<string, NativePostMetadata>();
  const threadIds = [
    ...new Set(
      targets.flatMap((target, index) => (target.postId === null || currentPosts[index] ? [target.threadId] : [])),
    ),
  ];
  for (let start = 0; start < threadIds.length; start += window) {
    await Promise.all(
      threadIds.slice(start, start + window).map(async (threadId) => {
        const opening = await openings.get(threadId);
        if (!opening) return;
        const current = await opening();
        if (canSave(current.value, includeReviews)) currentOpenings.set(threadId, current.value);
      }),
    );
  }
  return targets.map((target, index) => {
    const metadata = currentOpenings.get(target.threadId);
    if (!metadata) return null;
    const link = { threadId: target.threadId, postId: target.postId, title: metadata.title };
    if (target.postId === null) return link;
    const post = currentPosts[index];
    if (!post || post.id !== target.postId || post.threadId !== target.threadId) return null;
    if (mode !== 'owner') return link;
    const { authorId, createdAt, isReply } = post;
    return { ...link, post: { authorId, createdAt, isReply } };
  });
}

async function discloseSavedPages(deps: FavoriteDependencies, actor: Actor, deadline: number, keys: FavoritePageKey[]) {
  if (!keys.length) return [];
  const library = keys.filter((key) => key.resourceKind !== 'conversation');
  const ids = keys.flatMap((key) => (key.resourceKind === 'conversation' ? [key.resourceId] : []));
  if (library.length && !deps.favoritePages) throw new ProblemError('dependency_unavailable');
  const [labels, titles] = await Promise.all([
    library.length ? deps.favoritePages!(actor, library, deadline) : [],
    readConversationTitles(deps, ids, deadline),
  ]);
  if (labels.length !== library.length) throw new ProblemError('dependency_unavailable');
  let position = 0;
  return keys.map((key) => {
    if (key.resourceKind === 'conversation') {
      const title = titles.get(key.resourceId);
      return title === undefined ? null : { ...key, title };
    }
    const row = labels[position++];
    return row ? { ...key, title: row.title } : null;
  });
}

async function ownerPartitionEpoch(client: AccessClient, owner: Pick<FavoriteOwner, 'partition'>): Promise<number> {
  const state = await readPartition(client, owner.partition);
  if (!state || state.writeState === 'moved') throw new ProblemError('partition_unavailable');
  return state.epoch;
}

async function requireDestination(deps: FavoriteDependencies, actor: Actor, id: string | undefined, deadline: number) {
  if (id === undefined) return;
  if (!deps.favoriteDestination) throw new ProblemError('dependency_unavailable');
  if (routeOf(id) === null || !(await deps.favoriteDestination(actor, id, deadline)))
    throw new ProblemError('not_found');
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

function savedPageKey(resourceKind: string, resourceId: string): FavoritePageKey {
  switch (resourceKind) {
    case 'subject':
    case 'realm':
    case 'zone':
    case 'collection':
    case 'conversation':
      return { resourceKind, resourceId };
    default:
      throw new Error('Unexpected favorite target kind');
  }
}

async function presentFavorites(
  deps: FavoriteDependencies,
  actor: Actor,
  page: readonly { targetKind: string; targetId: string; postId: string | null }[],
  deadline: number,
  mode: 'link' | 'owner',
) {
  const discussions = page.flatMap((row) =>
    row.targetKind === 'thread' ? [{ threadId: row.targetId, postId: row.postId }] : [],
  );
  const resources = page.flatMap((row) =>
    row.targetKind === 'thread' ? [] : [savedPageKey(row.targetKind, row.targetId)],
  );
  const [threads, pages] = await Promise.all([
    discloseFavoriteTargets(deps, actor, deadline, discussions, mode),
    discloseSavedPages(deps, actor, deadline, resources),
  ]);
  let threadIndex = 0;
  let pageIndex = 0;
  return page.map((row) => (row.targetKind === 'thread' ? threads[threadIndex++] : pages[pageIndex++]));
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
  const targets = await presentFavorites(deps, actor, page.page, deadline, owner ? 'owner' : 'link');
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

async function savedDestinations(
  deps: FavoriteDependencies,
  actor: Actor,
  rows: readonly { collectionId: string | null }[],
  deadline: number,
) {
  const ids = [...new Set(rows.flatMap(({ collectionId }) => (collectionId === null ? [] : [collectionId])))];
  const destinations = new Map<string, string>();
  // Bound concurrent Library reads just as for source posts. A missing collection is never Favorites.
  for (let start = 0; start < ids.length; start += 4) {
    await Promise.all(
      ids.slice(start, start + 4).map(async (id) => {
        if (!deps.favoriteDestination) throw new ProblemError('dependency_unavailable');
        try {
          const collection = await deps.favoriteDestination(actor, id, deadline);
          if (collection?.id === id) destinations.set(id, collection.title);
        } catch (error) {
          if (!(error instanceof ProblemError && (error.code === 'forbidden' || error.code === 'not_found')))
            throw error;
        }
      }),
    );
  }
  return destinations;
}

export async function listFavoriteRecords(
  deps: FavoriteDependencies,
  actor: Actor,
  query: RecordSelection,
  deadline: number,
) {
  const { page, targets, recheck } = await favoriteRecordWindow(deps, actor, query, deadline);
  const destinations = await savedDestinations(deps, actor, page.page, deadline);
  await recheck();
  const entries = page.page.map((row, index) => ({
    id: row.id,
    audience: row.audience === 'public' ? ('public' as const) : ('private' as const),
    savedAt: new Date(row.savedAt).toISOString(),
    target: targets[index] ?? null,
    destination: savedDestination(row.collectionId, destinations),
  }));
  return { entries, next: page.next };
}

export async function listFavorites(
  deps: FavoriteDependencies,
  actor: Actor,
  input: { collectionId?: string; sort?: FavoriteSort; limit?: number; cursor?: string },
  deadline: number,
) {
  const owner = favoriteOwner(actor);
  await authorizeFavoriteList(deps, owner, deadline);
  await requireDestination(deps, actor, input.collectionId, deadline);
  const limit = input.limit ?? FAVORITE_PAGE_LIMIT;
  const sort = input.sort ?? 'manual';
  if (!Number.isInteger(limit) || limit < 1 || limit > FAVORITE_PAGE_LIMIT) throw new ProblemError('invalid_request');
  const binding = {
    route: `GET ${FAVORITES_PATH}`,
    viewer: owner.id,
    query: {
      collectionId: input.collectionId ?? null,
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
      const rows = await nativeSourceQuery(client, favoritePageQuery(sort, after, limit), {
        route: owner.route,
        account_id: owner.id,
        collection_id: input.collectionId ?? null,
      });
      return { rows, epoch };
    },
    watchReadOptions,
  );

  const page = rows.slice(0, limit);
  const targets = await presentFavorites(deps, actor, page, deadline, 'owner');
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
  if (page.length) await requireDestination(deps, actor, input.collectionId, deadline);
  return {
    ...(input.collectionId ? { collectionId: input.collectionId } : {}),
    entries: page.map((row, index) => ({
      id: row.id,
      audience: row.audience === 'public' ? ('public' as const) : ('private' as const),
      note: row.note,
      createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(),
      target: targets[index]!,
    })),
    nextCursor,
  };
}

/** One disclosed target across the owner's destinations. Keep batch thread reads independent. */
async function savedCopies(
  deps: FavoriteDependencies,
  actor: Actor,
  owner: FavoriteOwner,
  target: { targetKind: string; targetId: string; postId: string | null },
  cursor: string,
  collectionId: string | null,
  deadline: number,
) {
  const { targetKind, targetId, postId } = target;
  const result = await withBoundedReadConnection(
    deps.pool,
    deadline,
    async (client) => {
      const epoch = await ownerPartitionEpoch(client, owner);
      const post = postId ? sql`${records.$postId} = ${postId}::uuid` : sql`${records.$postId} IS NULL`;
      const scope = sql`${records.$targetKind} = ${targetKind}::text AND ${records.$targetId} = ${targetId}::uuid AND ${post}`;
      const page = await recordWindow(
        deps.tokens,
        deps.clock(),
        'GET /v1/contentFavorites/states',
        owner.id,
        owner.id,
        cursor === 'first' ? {} : { cursor },
        epoch,
        (after) => {
          const filter = after
            ? where`${scope} AND (${records.$savedAt}, ${records.$id}) < (${after.savedAt}::timestamptz, ${after.id}::uuid)`
            : where`${scope}`;
          const statement = records.extend(
            filter,
            orderBy`${records.$savedAt} DESC, ${records.$id} DESC`,
            pageLimit(RECORD_WINDOW + 1),
          );
          return nativeSourceQuery(client, statement, { route: owner.route, account_id: owner.id });
        },
        target,
      );
      let selected = page.page.find((row) => row.collectionId === collectionId);
      if (!selected && (page.next || cursor !== 'first')) {
        const placement = collectionId
          ? sql`${records.$collectionId} = ${collectionId}::uuid`
          : sql`${records.$collectionId} IS NULL`;
        const exact = records.extend(where`${scope} AND ${placement}`, pageLimit(1));
        [selected] = await nativeSourceQuery(client, exact, { route: owner.route, account_id: owner.id });
      }
      return { rows: page.page, next: page.next, epoch, selected };
    },
    watchReadOptions,
  );
  const destinations = await savedDestinations(deps, actor, result.rows, deadline);
  const epoch = await withBoundedReadConnection(
    deps.pool,
    deadline,
    (client) => ownerPartitionEpoch(client, owner),
    watchReadOptions,
  );
  if (epoch !== result.epoch) throw new ProblemError('partition_unavailable');
  return {
    selected: result.selected
      ? {
          id: result.selected.id,
          audience: result.selected.audience === 'public' ? ('public' as const) : ('private' as const),
        }
      : null,
    entries: result.rows.map(({ id, audience, collectionId }) => ({
      id,
      audience: audience === 'public' ? ('public' as const) : ('private' as const),
      destination: savedDestination(collectionId, destinations),
    })),
    next: result.next,
  };
}

function savedDestination(id: string | null, destinations: Map<string, string>) {
  if (id === null) return { kind: 'favorites' as const };
  const title = destinations.get(id);
  return title === undefined ? null : { kind: 'collection' as const, id, title };
}

export async function readFavoriteStates(
  deps: FavoriteDependencies,
  actor: Actor,
  input: {
    collectionId?: string;
    threadId?: string;
    postIds?: string;
    copies?: string;
    resourceKind?: FavoritePageKey['resourceKind'];
    resourceId?: string;
  },
  deadline: number,
) {
  const owner = favoriteOwner(actor);
  await authorizeFavoriteList(deps, owner, deadline);
  await requireDestination(deps, actor, input.collectionId, deadline);
  const location = input.collectionId ? { collectionId: input.collectionId } : {};
  const empty = { ...location, available: true, threadId: null, threadFavoriteId: null, posts: [] };
  if (input.resourceKind !== undefined || input.resourceId !== undefined) {
    const { resourceKind, resourceId } = input;
    if (
      !resourceKind ||
      !resourceId ||
      input.threadId ||
      input.postIds ||
      (resourceKind !== 'conversation' && routeOf(resourceId) === null)
    )
      throw new ProblemError('invalid_request');
    if (input.copies) {
      const copies = await savedCopies(
        deps,
        actor,
        owner,
        { targetKind: resourceKind, targetId: resourceId, postId: null },
        input.copies,
        input.collectionId ?? null,
        deadline,
      );
      const [page] = await discloseSavedPages(deps, actor, deadline, [{ resourceKind, resourceId }]);
      await authorizeFavoriteList(deps, owner, deadline);
      return page
        ? { ...empty, copies, resource: { resourceKind, resourceId, favoriteId: copies.selected?.id ?? null } }
        : empty;
    }
    const id = await withBoundedReadConnection(
      deps.pool,
      deadline,
      async (client) => {
        await ownerPartitionEpoch(client, owner);
        const { rows } = await client.query<{ id: string }>(
          `SELECT favorite_id AS id FROM content.favorite
          WHERE route=$1 AND account_id=$2 AND target_kind=$3 AND target_id=$4 AND collection_id IS NOT DISTINCT FROM $5::uuid AND post_id IS NULL LIMIT 1`,
          [owner.route, owner.id, resourceKind, resourceId, input.collectionId ?? null],
        );
        return rows[0]?.id ?? null;
      },
      watchReadOptions,
    );
    const [page] = await discloseSavedPages(deps, actor, deadline, [{ resourceKind, resourceId }]);
    await authorizeFavoriteList(deps, owner, deadline);
    return page ? { ...empty, resource: { resourceKind, resourceId, favoriteId: id } } : empty;
  }
  const postIds = input.postIds?.split(',') ?? [];
  if (postIds.length > FAVORITE_POST_STATE_LIMIT || new Set(postIds).size !== postIds.length)
    throw new ProblemError('invalid_request');
  if (!input.threadId) {
    if (postIds.length) throw new ProblemError('invalid_request');
    return empty;
  }
  const threadId = input.threadId;
  if (!validTarget({ threadId, postId: null })) return empty;
  if (postIds.some((postId) => !validTarget({ threadId, postId }))) throw new ProblemError('invalid_request');
  if (input.copies) {
    if (postIds.length > 1) throw new ProblemError('invalid_request');
    const postId = postIds[0] ?? null;
    const copies = await savedCopies(
      deps,
      actor,
      owner,
      { targetKind: 'thread', targetId: threadId, postId },
      input.copies,
      input.collectionId ?? null,
      deadline,
    );
    const [target] = await discloseFavoriteTargets(deps, actor, deadline, [{ threadId, postId }]);
    await authorizeFavoriteList(deps, owner, deadline);
    if (!target) return empty;
    const favoriteId = copies.selected?.id ?? null;
    return {
      ...empty,
      copies,
      threadId,
      threadFavoriteId: postId ? null : favoriteId,
      posts: postId && favoriteId ? [{ postId, favoriteId }] : [],
    };
  }
  const rows = await withBoundedReadConnection(
    deps.pool,
    deadline,
    async (client) => {
      await ownerPartitionEpoch(client, owner);
      const { rows } = await client.query<FavoriteReference>(
        `(SELECT favorite_id AS id,target_id AS "threadId",post_id AS "postId"
           FROM content.favorite WHERE route=$1 AND account_id=$2 AND target_kind='thread' AND target_id=$3 AND collection_id IS NOT DISTINCT FROM $5::uuid AND post_id IS NULL LIMIT 1)
         UNION ALL
         SELECT f.id,$3::uuid AS "threadId",requested.post_id AS "postId"
         FROM unnest($4::uuid[]) AS requested(post_id)
         CROSS JOIN LATERAL (
           SELECT favorite_id AS id FROM content.favorite
           WHERE route=$1 AND account_id=$2 AND target_kind='thread' AND target_id=$3 AND collection_id IS NOT DISTINCT FROM $5::uuid AND post_id=requested.post_id LIMIT 1
         ) AS f`,
        [owner.route, owner.id, threadId, postIds, input.collectionId ?? null],
      );
      return rows;
    },
    watchReadOptions,
  );
  const threadEntry = rows.find((row) => row.postId === null);
  const postEntries = rows.filter((row) => row.postId !== null);
  const [thread, ...positions] = await discloseFavoriteTargets(deps, actor, deadline, [
    { threadId, postId: null },
    ...postEntries,
  ]);
  await authorizeFavoriteList(deps, owner, deadline);
  if (!thread) return empty;
  return {
    ...location,
    available: true,
    threadId,
    threadFavoriteId: threadEntry?.id ?? null,
    posts: postEntries.flatMap((row, index) => (positions[index] ? [{ postId: row.postId!, favoriteId: row.id }] : [])),
  };
}

type FavoriteWriteContext = { idempotencyKey: string; deadline: number };
type FavoriteChange =
  | { kind: 'save'; collectionId?: string; audience?: RecordAudience; target: FavoriteTarget | FavoritePageKey }
  | { kind: 'update'; id: string; changes: FavoriteUpdate }
  | { kind: 'remove'; id: string };

async function latestRank(tx: CommandTransaction, owner: FavoriteOwner, destination: string | null) {
  const { rows } = await tx.query<{ id: string; rank: string }>(
    `SELECT favorite_id AS id,ranked_at::text AS rank FROM content.favorite
     WHERE route=$1 AND account_id=$2 AND collection_id IS NOT DISTINCT FROM $3::uuid
     ORDER BY ranked_at DESC,favorite_id DESC LIMIT 1`,
    [owner.route, owner.id, destination],
  );
  return rows[0] ?? null;
}

async function declareFavoriteHistory(tx: CommandTransaction, owner: FavoriteOwner, changed: boolean) {
  const accounts = [{ accountId: owner.id, accountRoute: owner.route, roles: ACCOUNT_ROLE_BITS.owner }];
  await declareCommandHistory(tx, FAVORITE_COMMAND, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: changed ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
  });
}

async function applyFavoriteSave(
  tx: CommandTransaction,
  owner: FavoriteOwner,
  target: FavoriteTarget | FavoritePageKey,
  collectionId?: string,
  audience: RecordAudience = 'private',
) {
  const [kind, idKey, post] =
    'threadId' in target
      ? (['thread', target.threadId, target.postId] as const)
      : ([target.resourceKind, target.resourceId, null] as const);
  const { rows } = await tx.query<{ id: string }>(
    `SELECT favorite_id AS id FROM content.favorite
     WHERE route=$1 AND account_id=$2 AND target_kind=$3 AND target_id=$4 AND collection_id IS NOT DISTINCT FROM $5::uuid AND ${post === null ? 'post_id IS NULL' : 'post_id=$6'}`,
    [owner.route, owner.id, kind, idKey, collectionId ?? null, ...(post === null ? [] : [post])],
  );
  const previous = rows[0];
  await declareFavoriteHistory(tx, owner, !previous);
  if (previous) return noEffect(previous);
  const rank = await latestRank(tx, owner, collectionId ?? null);
  const id = newId(owner.route);
  const inserted = await tx.query(
    `WITH written_at AS MATERIALIZED (SELECT clock_timestamp() AS at)
     INSERT INTO content.favorite(route,account_id,favorite_id,target_kind,target_id,post_id,collection_id,created_at,updated_at,ranked_at,audience)
     SELECT $1::integer,$2::uuid,$3::uuid,$4::text,$5::uuid,$6::uuid,$7::uuid,at,at,
            GREATEST(at,$8::timestamptz + interval '1 microsecond'), $9::text FROM written_at WHERE true
     ON CONFLICT (route,account_id,collection_id,target_kind,target_id,post_id) DO NOTHING RETURNING favorite_id`,
    [owner.route, owner.id, id, kind, idKey, post, collectionId ?? null, rank?.rank ?? null, audience],
  );
  if (inserted.rowCount !== 1) throw new ProblemError('transaction_retry_exhausted');
  return favoriteChanged(owner, { id });
}

function favoriteChanged<T>(owner: FavoriteOwner, value: T) {
  return { value, events: [{ type: FAVORITE_CHANGED_EVENT, subject: owner.id, data: {} }] };
}

async function applyFavoriteUpdate(tx: CommandTransaction, owner: FavoriteOwner, id: string, changes: FavoriteUpdate) {
  const { rows } = await tx.query<{ note: string | null; destination: string | null; audience: string }>(
    `SELECT note,audience,collection_id AS destination FROM content.favorite WHERE route=$1 AND account_id=$2 AND favorite_id=$3`,
    [owner.route, owner.id, id],
  );
  const current = rows[0];
  if (!current) throw new ProblemError('not_found');
  // This read is inside the owner fence and runs only for a new command, after replay resolution.
  if (changes.note !== undefined && current.note !== changes.expectedNote) throw new ProblemError('conflict');
  const note = changes.note === undefined ? current.note : changes.note;
  const first = changes.moveToFirst ? await latestRank(tx, owner, current.destination) : null;
  const rank = first && first.id !== id ? first.rank : null;
  const audience = 'audience' in changes ? changes.audience : current.audience;
  const changed = current.note !== note || rank !== null || current.audience !== audience;
  await declareFavoriteHistory(tx, owner, changed);
  if (!changed) return noEffect({ id });
  await tx.query(
    `WITH written_at AS MATERIALIZED (SELECT clock_timestamp() AS at)
     UPDATE content.favorite f
     SET note=$4, audience=$6, updated_at=GREATEST(f.updated_at,t.at),
         ranked_at=CASE WHEN $5::timestamptz IS NULL THEN f.ranked_at
                       ELSE GREATEST(t.at,$5::timestamptz + interval '1 microsecond') END
     FROM written_at t WHERE f.route=$1 AND f.account_id=$2 AND f.favorite_id=$3`,
    [owner.route, owner.id, id, note, rank, audience],
  );
  return favoriteChanged(owner, { id });
}

async function applyFavoriteRemove(tx: CommandTransaction, owner: FavoriteOwner, id: string) {
  const { rows } = await tx.query(
    `SELECT 1 FROM content.favorite WHERE route=$1 AND account_id=$2 AND favorite_id=$3`,
    [owner.route, owner.id, id],
  );
  const changed = rows.length > 0;
  await declareFavoriteHistory(tx, owner, changed);
  if (!changed) return noEffect({});
  await tx.query(`DELETE FROM content.favorite WHERE route=$1 AND account_id=$2 AND favorite_id=$3`, [
    owner.route,
    owner.id,
    id,
  ]);
  return favoriteChanged(owner, {});
}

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
    for (const value of [note, expectedNote]) {
      if (typeof value === 'string' && (value.includes('\0') || !value.isWellFormed()))
        throw new ProblemError('invalid_request');
    }
  }
  const validateTarget =
    input.kind === 'save'
      ? async () => {
          if (
            'resourceKind' in input.target &&
            input.target.resourceKind === 'collection' &&
            input.target.resourceId.toLowerCase() === input.collectionId?.toLowerCase()
          )
            throw new ProblemError('invalid_request');
          await requireDestination(deps, actor, input.collectionId, context.deadline);
          const [target] =
            'threadId' in input.target
              ? await discloseFavoriteTargets(deps, actor, context.deadline, [input.target])
              : await discloseSavedPages(deps, actor, context.deadline, [input.target]);
          if (!target) throw new ProblemError('not_found');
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
      if (input.kind === 'save') return applyFavoriteSave(tx, owner, input.target, input.collectionId, input.audience);
      if (input.kind === 'update') return applyFavoriteUpdate(tx, owner, input.id, input.changes);
      return applyFavoriteRemove(tx, owner, input.id);
    },
  );
}
