import { subjectExtension, type DocumentNode, type SubjectMap } from '@rezics/document';
import { isAtlasSource, type AtlasSource } from '@rezics/document/atlas';
import type { DocumentImagePresentation } from '../threads/document-media';

export type AtlasPost = Pick<AtlasSource, 'postId' | 'revisionId'>;
export type AtlasDrawing = { source: AtlasSource; map: SubjectMap; image: DocumentImagePresentation | null };

/** Only the selected native block owns the geometry. Never recurse through a referenced atlas. */
export function mapBlocks(doc: DocumentNode, post: AtlasPost, occurrenceId?: string) {
  const found: Omit<AtlasDrawing, 'image'>[] = [];
  const stack = [doc];
  while (stack.length) {
    const node = stack.pop()!;
    if (node.attrs?.conceal === true || node.marks?.some((m) => m.type === 'spoiler')) continue;
    if (node.type === 'extensionBlock') {
      const source = { postId: post.postId, revisionId: post.revisionId, occurrenceId: node.attrs?.id };
      if (occurrenceId !== undefined && source.occurrenceId !== occurrenceId) continue;
      const map = subjectExtension(node);
      if (map && 'markers' in map && isAtlasSource(source)) found.push({ source, map });
      continue;
    }
    if (node.content) for (let i = node.content.length - 1; i >= 0; i--) stack.push(node.content[i]!);
  }
  return found;
}
