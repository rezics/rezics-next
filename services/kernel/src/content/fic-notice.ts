import { ficSourceNotice } from '@rezics/operations/fic-source';
import type { ReadContext } from './model.ts';
import { readPostMetadata, type ContentReadDependencies } from './reads.ts';

/** A protected audience never supplies authority for a public author notice.
 * Check its current head. An edit or withdrawal ends the reviewed permission. */
export async function checkFicNotice(
  dependencies: ContentReadDependencies,
  context: ReadContext,
  input: { source: string; sourceNotice: { postId: string; revisionId: string } },
): Promise<boolean> {
  const notice = ficSourceNotice(input.source);
  if (!notice || notice.postId !== input.sourceNotice.postId || notice.revisionId !== input.sourceNotice.revisionId) {
    return false;
  }
  const head = await readPostMetadata(dependencies, notice.threadId, notice.postId, {
    actor: { kind: 'anonymous' },
    deadline: context.deadline,
  });
  return (
    !!head.value &&
    !head.value.isReply &&
    !head.value.publishedByDelegate &&
    head.value.kind === 'discussion' &&
    head.value.revisionId === notice.revisionId
  );
}
