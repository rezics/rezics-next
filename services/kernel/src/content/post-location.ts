import { nativeSourceQuery } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import type { ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  encodeThreadPostsCursor,
  readPost,
  snapshot,
  threadPostsCursorBinding,
  type ContentReadDependencies,
} from './reads.ts';
import newest from './post-location-newest.sql';
import predecessor from './post-location.sql';

// Two ordinary exact disclosure reads, each retaining its native ancestry cap of 33,
// surround one snapshot with one target point and at most one indexed predecessor.
export const POST_LOCATION_BOUNDS = { exactReads: 2, ancestry: 33, seekRows: 2 } as const;

/** A location is navigation only. The ordinary post page independently admits every returned post. */
export async function locateThreadPost(
  dependencies: ContentReadDependencies,
  threadId: string,
  postId: string,
  context: ReadContext,
  sort?: 'new',
) {
  const route = routeOf(threadId);
  if (route === null || routeOf(postId) !== route) throw new ContentNotFoundError();
  const initial = await readPost(dependencies, threadId, postId, context);
  if (initial.value?.availability !== 'available') throw new ContentNotFoundError();
  const selected = await snapshot(dependencies, threadId, context, (client) => {
    const parameters = { route, thread_id: threadId, post_id: postId };
    return nativeSourceQuery(client, sort ? newest : predecessor, parameters);
  });
  const final = await readPost(dependencies, threadId, postId, context);
  if (
    final.value?.availability !== 'available' ||
    initial.anchor.epoch !== selected.anchor.epoch ||
    final.anchor.epoch !== selected.anchor.epoch
  )
    throw new ContentNotFoundError();
  const key = selected.value;
  const cursor = key
    ? await encodeThreadPostsCursor(
        dependencies,
        threadPostsCursorBinding(threadId, context.actor, sort),
        final.anchor.epoch,
        {
          at: key.at!,
          id: key.id,
        },
      )
    : null;
  return { value: { cursor }, anchor: final.anchor };
}
