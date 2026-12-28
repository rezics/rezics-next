import { admitKnowledgeBacklinks, type KnowledgeBacklinksRequest } from '../../../knowledge/backlinks-read';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';

/** Read only the saved manifests in this synthetic notebook, including repeated live uses. */
export function liveUsesExample(
  page: KnowledgePrivateHead,
  request: KnowledgeBacklinksRequest,
  sources: KnowledgePrivateHead[],
  next: string | null = null,
) {
  const items = sources.flatMap((source) => {
    if (source.notebookId !== request.sourceNotebookId) return [];
    const references = (source.references ?? []).flatMap(({ id, role, sourceBlockId, target }) =>
      target?.kind === 'document' && target.documentId === page.documentId
        ? [{ referenceId: id, role, sourceBlockId }]
        : [],
    );
    if (!references.length) return [];
    const { documentId, revisionId, sha256, title } = source;
    return [{ documentId, revisionId, sha256, title, references, copiedFromTarget: false }];
  });
  return admitKnowledgeBacklinks(
    {
      target: { scope: 'live', documentId: page.documentId, revisionId: page.revisionId, sha256: page.sha256 },
      sourceNotebookId: request.sourceNotebookId,
      items,
      next,
    },
    page,
    request,
  );
}
