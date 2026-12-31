import { Type as t } from 'typebox';
import { knowledgeReviewHead, reviewKnowledgeReferences, sameKnowledgeSave } from '../knowledge-review.ts';
import type { ChangeScope } from './changes.ts';
import { address, changed, invalid, readDraft } from './knowledge-read.ts';
import { closed, id, tool, type AgentContext } from './runtime.ts';

type KnowledgeScope = Extract<ChangeScope, { kind: 'knowledge' }>;

/** Reuse the two heads observed by changes_check. Its outgoing manifest delta is not an incoming edge list. */
export function knowledgeReviewTool(context: AgentContext) {
  return tool(
    'knowledge_review_references',
    'Review uses of one changed owned document in one selected citing note. Pass the Knowledge scope, priorRevisionId and revisionId from changes_check or history, and source with the citing notebookId, documentId, revisionId and sha256 from knowledge_backlinks. Returns private evidence and a selection for Review changed citations in the changed document. Only frozen items are candidates for knowledge_prepare_repair. No edits.',
    t.Object(
      {
        scope: t.Object({ kind: t.Literal('knowledge'), ...address }, closed),
        priorRevisionId: id,
        revisionId: id,
        source: knowledgeReviewHead,
      },
      closed,
    ),
    async ({ scope, priorRevisionId, revisionId, source }) => {
      const { notebookId, documentId }: KnowledgeScope = scope;
      if (priorRevisionId === revisionId || source.documentId === documentId)
        invalid('Choose two different saves of the changed document and one separate citing note.');
      const current = await readDraft(context, notebookId, documentId);
      if (current.revisionId !== revisionId)
        changed('The changed document has a newer save. Review its history again.');
      const head = await readDraft(context, source.notebookId, source.documentId);
      if (!sameKnowledgeSave(source, head)) changed('The citing note changed. Select it again from backlinks.');
      const previous = await readDraft(context, notebookId, documentId, priorRevisionId);
      const evidence = reviewKnowledgeReferences(
        {
          target: { notebookId, documentId, revisionId, sha256: current.sha256 },
          previous: { revisionId: priorRevisionId, sha256: previous.sha256 },
          source,
        },
        head,
        previous,
        current,
      );
      if (!evidence || !evidence.items.length)
        changed('No disclosed reference connects these saves. Check the selected backlink.');
      return evidence;
    },
    { access: 'private', operations: ['knowledge_document.private_read'] },
  );
}
