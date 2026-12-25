import type { CollectionTarget, ResourceSummary } from '@rezics/operations/resource';
import type { Actor } from '../request/access.ts';
import { RESOURCE_PAGE_LIMIT } from '../resource/reader.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { CONVERSATION_TITLE_LIMIT, readConversationTitles } from './conversation-reads.ts';
import { readContentAnchors } from './partition-anchors.ts';
import {
  ContentNotFoundError,
  readPostMetadata,
  readThreadOpeningMetadata,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import postThreads from './resource-post-threads.sql';

type RetainedMetadata = Parameters<RetainContentRead<NativePostMetadata>>[0];

function visible(post: NativePostMetadata | null): post is NativePostMetadata {
  return (
    (post?.kind === 'discussion' || post?.kind === 'review') &&
    (post.visibility === 'published' || post.visibility === 'protected')
  );
}

/** A locator identifies the candidate parent only. Content still verifies the exact Post in that Thread. */
async function readParents(deps: ContentReadDependencies, ids: string[], deadline: number) {
  if (!ids.length) return new Map<string, string>();
  const routes = ids.map((id) => routeOf(id)!);
  return withReadTransaction(
    deps.pool,
    async (client) => {
      await readContentAnchors(client, [...new Set(routes.map(partitionOf))]);
      const rows = await postThreads.run(client, { ids, routes });
      return new Map(rows.map(({ id, threadId }) => [id, threadId]));
    },
    deadline,
  );
}

async function observe(
  deps: ContentReadDependencies,
  actor: Actor,
  deadline: number,
  threadId: string,
  postId?: string,
): Promise<RetainedMetadata | null> {
  let retained: RetainedMetadata | undefined;
  const retain: RetainContentRead<NativePostMetadata> = (finish) => {
    retained = finish;
  };
  try {
    const context = { actor, deadline };
    const current = postId
      ? (await readPostMetadata(deps, threadId, postId, context, undefined, retain)).value
      : await readThreadOpeningMetadata(deps, threadId, context, retain);
    if (!visible(current) || !retained) return null;
    return retained;
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

async function mapBounded<T, R>(values: readonly T[], read: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < values.length; start += 4) {
    const window = values.slice(start, start + 4);
    const outcomes = await Promise.allSettled(window.map((item, offset) => read(item, start + offset)));
    for (const outcome of outcomes) {
      if (outcome.status === 'rejected') throw outcome.reason;
      results.push(outcome.value);
    }
  }
  return results;
}

/** Read metadata only. Retain one opening per Thread and recheck it after every exact Post and its ancestry. */
export async function readDiscussionSummaries(
  deps: ContentReadDependencies,
  actor: Actor,
  targets: readonly CollectionTarget[],
  deadline: number,
  mode: 'owner' | 'public' = 'public',
): Promise<readonly (ResourceSummary | null)[]> {
  if (targets.length > RESOURCE_PAGE_LIMIT) throw new RangeError('Too many discussion resources');
  const ids = targets.flatMap(({ family, id }) => (family === 'post' ? [id] : []));
  const parents = await readParents(deps, ids, deadline);
  const threadIds = targets.map(({ family, id }) => (family === 'thread' ? id : parents.get(id)));
  const openings = new Map<string, Promise<RetainedMetadata | null>>();
  const posts = await mapBounded(targets, async (target, index) => {
    const threadId = threadIds[index];
    if (!threadId || routeOf(threadId) !== routeOf(target.id)) return null;
    let opener = openings.get(threadId);
    if (!opener) {
      opener = observe(deps, actor, deadline, threadId);
      openings.set(threadId, opener);
    }
    if (!(await opener) || target.family !== 'post') return null;
    return observe(deps, actor, deadline, threadId, target.id);
  });

  const currentPosts = await mapBounded(posts, async (finish) => (finish ? (await finish()).value : null));
  const currentOpenings = new Map<string, NativePostMetadata>();
  await mapBounded([...openings], async ([threadId, retained]) => {
    const finish = await retained;
    const opening = finish ? (await finish()).value : null;
    if (visible(opening) && opening.threadId === threadId && opening.documentKind === 'opening')
      currentOpenings.set(threadId, opening);
  });
  return targets.map(({ family, id }, index) => {
    const threadId = threadIds[index];
    if (!threadId) return null;
    const opening = currentOpenings.get(threadId);
    if (!opening) return null;
    const title = opening.title;
    if (family === 'thread') return { family, id, title };
    const post = currentPosts[index];
    if (family !== 'post' || !visible(post) || post.id !== id || post.threadId !== threadId) return null;
    const { authorId, createdAt, isReply } = post;
    return {
      family,
      id,
      title,
      threadId,
      ...(mode === 'owner' && actor.kind === 'account' ? { post: { authorId, createdAt, isReply } } : {}),
    };
  });
}

export async function readConversationSummaries(
  deps: ContentReadDependencies,
  targets: readonly CollectionTarget[],
  deadline: number,
): Promise<readonly (ResourceSummary | null)[]> {
  if (targets.length > RESOURCE_PAGE_LIMIT) throw new RangeError('Too many Conversation resources');
  const results: (ResourceSummary | null)[] = [];
  for (let start = 0; start < targets.length; start += CONVERSATION_TITLE_LIMIT) {
    const batch = targets.slice(start, start + CONVERSATION_TITLE_LIMIT);
    const titles = await readConversationTitles(
      deps,
      batch.map(({ id }) => id),
      deadline,
    );
    for (const { family, id } of batch) {
      const title = titles.get(id);
      results.push(title === undefined ? null : { family, id, title });
    }
  }
  return results;
}
