import { nativeSourceQuery } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import type { ReadContext } from './model.ts';
import readContainingThread from './read-containing-post-thread.sql';
import { ContentNotFoundError, readPostMetadata, snapshot, type ContentReadDependencies } from './reads.ts';

type ExactPost = { postId: string; revisionId: string };

export function canCiteIntroduction(
  dependencies: ContentReadDependencies,
  subject: string,
  target: ExactPost,
  context: ReadContext,
) {
  return publicPost(dependencies, target, context, subject);
}

/** Library owns the placement. Selecting a Post does not claim it names a catalogue Subject. */
export function canCiteCollectionPost(dependencies: ContentReadDependencies, target: ExactPost, context: ReadContext) {
  return publicPost(dependencies, target, context, null);
}

/** Check both readers without loading a body. Only catalogue selections require a stated Subject. */
async function publicPost(
  dependencies: ContentReadDependencies,
  { postId, revisionId }: ExactPost,
  context: ReadContext,
  subject: string | null,
): Promise<boolean> {
  const route = routeOf(postId);
  if (route === null || routeOf(revisionId) !== route) return false;
  try {
    const { value: thread } = await snapshot(dependencies, postId, context, (client) =>
      nativeSourceQuery(client, readContainingThread, { route, id: postId }),
    );
    if (!thread) return false;
    const disclosed = async (reader: ReadContext) => {
      const { value: post } = await readPostMetadata(dependencies, thread.thread_id, postId, reader, revisionId);
      return (
        post?.visibility === 'published' &&
        post.id === postId &&
        post.revisionId === revisionId &&
        (subject === null || post.subjectIds.includes(subject))
      );
    };
    if (!(await disclosed(context))) return false;
    if (context.actor.kind === 'anonymous') return true;
    return await disclosed({ actor: { kind: 'anonymous' }, deadline: context.deadline });
  } catch (error) {
    if (error instanceof ContentNotFoundError) return false;
    throw error;
  }
}
