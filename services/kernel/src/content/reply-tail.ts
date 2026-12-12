import { routeOf } from '../route/route.ts';
import type { ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  encodeThreadPostsCursor,
  readThread,
  snapshot,
  threadPostsCursorBinding,
  type ContentReadDependencies,
  type RetainContentRead,
  type ThreadView,
} from './reads.ts';
import tail from './reply-tail.sql';

/** Locate the last raw reply interval. Only the ordinary page reader discloses replies. */
export async function locateReplyTail(dependencies: ContentReadDependencies, threadId: string, context: ReadContext) {
  const route = routeOf(threadId);
  if (route === null) throw new ContentNotFoundError();
  let confirm!: Parameters<RetainContentRead<ThreadView>>[0];
  const initial = await readThread(dependencies, threadId, context, (finish) => {
    confirm = finish;
  });
  if (initial.value?.availability !== 'available' || initial.value.firstPost.availability !== 'available')
    throw new ContentNotFoundError();
  const openingId = initial.value.firstPost.id;
  const selected = await snapshot(dependencies, threadId, context, async (client) => {
    const parameters = { route, thread_id: threadId };
    const { rows } = await client.query<(typeof tail)['~reylo']['element']>(
      tail.sql,
      tail.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    const boundary = rows.at(-1);
    if (!boundary) throw new ContentNotFoundError();
    // A short window normally starts with the opening. If another key sorts before it,
    // the ordinary start is the only way to include that earliest reply.
    return rows.length < 21 && boundary.id !== openingId ? null : boundary;
  });
  const final = await confirm();
  if (
    final.value?.availability !== 'available' ||
    final.value.firstPost.availability !== 'available' ||
    final.value.firstPost.id !== openingId ||
    initial.anchor.epoch !== selected.anchor.epoch ||
    final.anchor.epoch !== selected.anchor.epoch
  )
    throw new ContentNotFoundError();

  if (!selected.value) return { value: { cursor: null }, anchor: final.anchor };
  const cursor = await encodeThreadPostsCursor(
    dependencies,
    threadPostsCursorBinding(threadId, context.actor),
    final.anchor.epoch,
    { at: selected.value.at!, id: selected.value.id },
  );
  return { value: { cursor }, anchor: final.anchor };
}
