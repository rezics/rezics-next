import { nativeSourceQuery } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import type { ReadContext } from './model.ts';
import readContainingThread from './read-containing-post-thread.sql';
import { ContentNotFoundError, readPostMetadata, snapshot, type ContentReadDependencies } from './reads.ts';

/** Catalogue proposals disclose the citation publicly. Check both readers without loading a body. */
export async function canCiteIntroduction(
  dependencies: ContentReadDependencies,
  subject: string,
  { postId, revisionId }: { postId: string; revisionId: string },
  context: ReadContext,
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
        post.subjectIds.includes(subject)
      );
    };
    if (!(await disclosed(context))) return false;
    return await disclosed({ actor: { kind: 'anonymous' }, deadline: context.deadline });
  } catch (error) {
    if (error instanceof ContentNotFoundError) return false;
    throw error;
  }
}
