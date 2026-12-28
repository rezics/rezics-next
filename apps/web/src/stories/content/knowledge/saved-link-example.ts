import { admitKnowledgeBacklinks, type KnowledgeBacklinksRequest } from '../../../knowledge/backlinks-read';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';

/** Read only the saved manifests in this synthetic notebook, including repeated live uses. */
export function savedLinkExample(
  page: KnowledgePrivateHead,
  request: KnowledgeBacklinksRequest,
  sources: KnowledgePrivateHead[],
  next: string | null = null,
) {
  const items = sources.flatMap((source) => {
    if (source.notebookId !== request.sourceNotebookId) return [];
    const references = (source.references ?? []).flatMap(({ id, role, sourceBlockId, target }) =>
      target &&
      'documentId' in target &&
      target.documentId === page.documentId &&
      (request.scope === 'live'
        ? target.kind === 'document'
        : target.kind === 'revision' && target.revisionId === request.revisionId && target.sha256 === request.sha256)
        ? [{ referenceId: id, role, sourceBlockId }]
        : [],
    );
    if (!references.length) return [];
    const { documentId, revisionId, sha256, title } = source;
    return [{ documentId, revisionId, sha256, title, references, copiedFromTarget: false }];
  });
  return admitKnowledgeBacklinks(
    {
      target:
        request.scope === 'live'
          ? { scope: 'live', documentId: page.documentId, revisionId: page.revisionId, sha256: page.sha256 }
          : { documentId: page.documentId, revisionId: request.revisionId, sha256: request.sha256 },
      sourceNotebookId: request.sourceNotebookId,
      items,
      next,
    },
    page,
    request,
  );
}
