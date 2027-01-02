import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import {
  knowledgeContent,
  prepareKnowledgeContent,
  revisionContent,
  sha256,
  unpackKnowledge,
} from './knowledge-document.ts';
import { lifecycleTools } from './knowledge-lifecycle.ts';
import { memoTools } from './knowledge-memos.ts';
import { outlineTools } from './knowledge-outline.ts';
import { nullableId, owned, readTools, uncertain, unsharedDestination } from './knowledge-read.ts';
import { knowledgeReviewTool } from './knowledge-review.ts';
import { referenceTools } from './knowledge-references.ts';
import { knowledgeTableTools } from './knowledge-table.ts';
import { created, destination, transferTools } from './knowledge-transfer.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const review = { documentId: id, revisionId: id, expectedHeadRevisionId: id, expectedPublicationId: nullableId };

export function knowledgeTools(context: AgentContext) {
  const document = (documentId: string) => context.kernel().knowledge.documents({ id: documentId });
  return [
    ...memoTools(context),
    ...readTools(context),
    ...outlineTools(context),
    ...referenceTools(context),
    knowledgeReviewTool(context),
    ...knowledgeTableTools(context),
    ...lifecycleTools(context),
    ...transferTools(context),
    tool(
      'knowledge_prepare',
      'Render Markdown and typed citations or validate a complete native body and references locally. Check all anchors and links before sending the reviewed content to knowledge_create or knowledge_revise.',
      t.Object({ content: knowledgeContent }, closed),
      ({ content }) => ({ document: prepareKnowledgeContent(content) }),
      { access: 'local', operations: [] },
    ),
    tool(
      'knowledge_discover',
      'List public Knowledge documents on one Subject. Pass next as cursor with the same reader and Subject even while preparing. Stop when next is null. Retry a lost reply with the same cursor. Restart on 409. Pass documentId, revisionId, publicationId and sha256 from one result to knowledge_get.',
      t.Object({ subjectId: id, cursor: t.Optional(t.String({ minLength: 1, maxLength: 4864 })) }, closed),
      async ({ subjectId, ...query }) => {
        const response = await context
          .kernel()
          .subjects({ id: subjectId })
          .knowledgeDocuments.get({ query: { limit: 20, ...query } });
        return result<NonNullable<typeof response.data>>(response);
      },
      { access: 'read', operations: ['knowledge_document.discover'] },
    ),
    tool(
      'knowledge_create',
      'Save one private document with Markdown citations or a complete native Research draft. Always requires an unshared notebook. Review knowledge_notebook and the current structureRevisionId. Use null for root. Retry with the identical content, placement and key.',
      t.Object({ ...destination, content: knowledgeContent, requireUnshared: t.Optional(t.Literal(true)) }, closed),
      async ({ key, notebookId, content, parentPlacementId, expectedStructureRevisionId }) => {
        const response = await context
          .kernel()
          .knowledge.notebooks({ id: notebookId })
          .documents.post(
            {
              expectedStructureRevisionId,
              parentPlacementId,
              requireUnshared: true,
              ...prepareKnowledgeContent(content),
            },
            command(key),
          );
        return created('Creation', response.status, result(response), notebookId, expectedStructureRevisionId);
      },
      { access: 'draft', operations: ['knowledge_document.create'] },
    ),
    tool(
      'knowledge_copy',
      'Copy one public document into an owned notebook after the reader confirms the disclosed content, licence and destination. Use publicationId and projectionSha256 from knowledge_get as expectedPublicationId and expectedProjectionSha256. Use null for a root placement. ' +
        'Retry an uncertain write with the identical key and input. After a 412 review the source and destination and obtain fresh confirmation.',
      t.Object(
        {
          ...destination,
          documentId: id,
          revisionId: id,
          expectedPublicationId: id,
          expectedProjectionSha256: sha256,
          copyConfirmed: t.Literal(true),
        },
        closed,
      ),
      async (input) => {
        const { key, notebookId, expectedStructureRevisionId, parentPlacementId } = input;
        const source = {
          representation: 'public' as const,
          documentId: input.documentId,
          revisionId: input.revisionId,
          expectedPublicationId: input.expectedPublicationId,
          expectedProjectionSha256: input.expectedProjectionSha256,
        };
        // Replay the original command directly. A withdrawn source can still have a committed copy receipt.
        const response = await context
          .kernel()
          .knowledge.notebooks({ id: notebookId })
          .documents.$copy.post({ source, expectedStructureRevisionId, parentPlacementId }, command(key));
        return created('Copy', response.status, result(response), notebookId, expectedStructureRevisionId, source);
      },
      { access: 'draft', operations: ['knowledge_document.copy'] },
    ),
    tool(
      'knowledge_revise',
      'Save a complete replacement as a new private revision. Review the current draft and supply its head, notebook and placement with the metadataRevisionId from knowledge_notebook. Keep all desired metadata, native blocks and references. Markdown revisions require explicit blockIds in the new order. Review any ambiguous source anchor before saving. The Kernel checks the unshared destination at save. Public selection stays unchanged.',
      t.Object(
        {
          key: id,
          documentId: id,
          expectedHeadRevisionId: id,
          unsharedDestination,
          content: revisionContent,
          replaceConfirmed: t.Literal(true),
        },
        closed,
      ),
      async ({ key, documentId, expectedHeadRevisionId, unsharedDestination, content }) => {
        const receipt = result(
          await document(documentId).revisions.$revise.post(
            { expectedHeadRevisionId, unsharedDestination, ...prepareKnowledgeContent(content) },
            command(key),
          ),
        );
        if (
          receipt.documentId !== documentId ||
          !Value.Check(id, receipt.revisionId) ||
          receipt.revisionId === expectedHeadRevisionId
        )
          uncertain('Revision');
        return receipt;
      },
      { access: 'draft', operations: ['knowledge_document.revise'] },
      'replace',
    ),
    tool(
      'knowledge_preview',
      'Inspect the exact public projection of one saved Knowledge revision. Use the current private head and publicationId, initially null. Check unavailable references and licence before publication.',
      t.Object({ notebookId: id, ...review }, closed),
      async ({ notebookId, documentId, expectedHeadRevisionId, expectedPublicationId, revisionId }) => {
        const preview = result(
          await owned(context, notebookId, documentId)['publication-preview'].get({
            query: { expectedHeadRevisionId, ...(expectedPublicationId ? { expectedPublicationId } : {}), revisionId },
          }),
        );
        if (
          preview.expectedHeadRevisionId !== expectedHeadRevisionId ||
          preview.expectedPublicationId !== expectedPublicationId ||
          !Value.Check(sha256, preview.previewSha256) ||
          !Value.Check(sha256, preview.document.sourceSha256)
        )
          throw new AgentError('Knowledge preview differs from the requested review. Read the private head again.');
        return { ...preview, document: await unpackKnowledge(preview.document, documentId, revisionId) };
      },
      { access: 'private', operations: ['knowledge_document.publication_preview'] },
    ),
    tool(
      'knowledge_publish',
      'Publish one exact reviewed Knowledge revision only after the user authorizes its public preview and licence. Use the same preconditions and previewSha256. A stale selection needs a fresh review.',
      t.Object({ key: id, ...review, previewSha256: sha256, permissionConfirmed: t.Literal(true) }, closed),
      async ({ key, documentId, expectedHeadRevisionId, expectedPublicationId, revisionId, previewSha256 }) => {
        const receipt = result(
          await document(documentId).publication.$select.post(
            {
              expectedHeadRevisionId,
              expectedPublicationId,
              revisionId,
              previewSha256,
            },
            command(key),
          ),
        );
        if (
          receipt.documentId !== documentId ||
          receipt.revisionId !== revisionId ||
          !Value.Check(id, receipt.publicationId)
        )
          throw new AgentError(
            'Publication receipt uncertain. Reconcile the private head before retrying the same command.',
          );
        return receipt;
      },
      { access: 'publish', operations: ['knowledge_document.select_publication'] },
    ),
    tool(
      'knowledge_withdraw',
      'Withdraw this document’s public selection and close access to prior public revisions after explicit authorization. Private drafts remain.',
      t.Object(
        {
          key: id,
          documentId: id,
          expectedHeadRevisionId: id,
          expectedPublicationId: id,
          withdrawConfirmed: t.Literal(true),
        },
        closed,
      ),
      async ({ key, documentId, expectedHeadRevisionId, expectedPublicationId }) => {
        const receipt = result(
          await document(documentId).publication.$select.post(
            {
              expectedHeadRevisionId,
              expectedPublicationId,
              revisionId: null,
            },
            command(key),
          ),
        );
        if (receipt.documentId !== documentId || receipt.publicationId !== null)
          throw new AgentError(
            'Withdrawal receipt uncertain. Reconcile the private head before retrying the same command.',
          );
        return receipt;
      },
      { access: 'publish', operations: ['knowledge_document.select_publication'] },
    ),
  ];
}
