import { memoTools } from './knowledge-memos.ts';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { knowledgeContent, prepareKnowledgeContent, sha256, unpackKnowledge } from './knowledge-document.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
const nullableId = t.Union([id, t.Null()]);
const address = { documentId: id, revisionId: t.Optional(id) };
const review = { documentId: id, revisionId: id, expectedHeadRevisionId: id, expectedPublicationId: nullableId };
const destination = { key: id, notebookId: id, expectedStructureRevisionId: id, parentPlacementId: nullableId };
const copyReceipt = t.Object(
  { notebookId: id, documentId: id, revisionId: id, placementId: id, structureRevisionId: id },
  closed,
);

export function knowledgeTools(context: AgentContext) {
  const notebooks = () => context.kernel().accounts({ accountId: context.account() }).knowledge.notebooks;
  const owned = (notebookId: string, documentId: string) => notebooks()({ notebookId }).documents({ documentId });
  const document = (documentId: string) => context.kernel().knowledge.documents({ id: documentId });
  return [
    ...memoTools(context),
    tool(
      'knowledge_prepare',
      'Render Markdown and typed citations as a native document locally. Check the labels and links before sending the same content to knowledge_create or knowledge_revise.',
      t.Object({ content: knowledgeContent }, closed),
      ({ content }) => ({ document: prepareKnowledgeContent(content) }),
      'local',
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
      'knowledge_get',
      'Read the live public document or supply revisionId for a specific revision. For an exact discovery result also supply its publicationId and sha256 together. Use document.sourceSha256 for revision citations and document.projectionSha256 for a reviewed copy.',
      t.Object({ ...address, publicationId: t.Optional(id), sha256: t.Optional(sha256) }, closed),
      async ({ documentId, revisionId, publicationId, sha256: sourceSha256 }) => {
        if ((publicationId || sourceSha256) && !(revisionId && publicationId && sourceSha256))
          throw new AgentError('Include revisionId, publicationId and sha256 together for a discovery result.', {
            code: 'invalid_arguments',
            next: 'inspect_schema',
          });
        const query = revisionId ? { revisionId } : {};
        const { document: selected } = result(await document(documentId).get({ query }));
        if (publicationId && (selected.publicationId !== publicationId || selected.sourceSha256 !== sourceSha256))
          throw new AgentError('The selected Knowledge publication or source digest changed. Review discovery again.', {
            code: 'selection_changed',
            next: 'restart_selection',
          });
        if (
          !Value.Check(id, selected.revisionId) ||
          !Value.Check(id, selected.publicationId) ||
          !Value.Check(sha256, selected.sourceSha256) ||
          !Value.Check(sha256, selected.projectionSha256)
        )
          throw new AgentError('Invalid public Knowledge selection.');
        return { document: await unpackKnowledge(selected, documentId, revisionId) };
      },
      { access: 'read', operations: ['knowledge_document.public_read'] },
    ),
    tool(
      'knowledge_notebooks',
      'List the configured account’s private notebooks, optionally filtered by Subject. Use the chosen notebookId and structureRevisionId for document creation.',
      t.Object({ subjectId: t.Optional(id), cursor }, closed),
      async (query) => result(await notebooks().get({ query: { limit: 20, ...query } })),
      'private',
    ),
    tool(
      'knowledge_outline',
      'List a private notebook’s immediate children and current structureRevisionId. Omit parentPlacementId for the root. Follow next as cursor with the same filters.',
      t.Object({ notebookId: id, parentPlacementId: t.Optional(id), appliedSubjectId: t.Optional(id), cursor }, closed),
      async ({ notebookId, ...query }) =>
        result(await notebooks()({ notebookId }).outline.get({ query: { limit: 20, ...query } })),
      'private',
    ),
    tool(
      'knowledge_draft',
      'Read an owned private Knowledge document. Omit revisionId to observe the current head and publicationId before editing or reviewing a selection.',
      t.Object({ notebookId: id, ...address }, closed),
      async ({ notebookId, documentId, revisionId }) => {
        const response = result(await owned(notebookId, documentId).get({ query: revisionId ? { revisionId } : {} }));
        if (response.document.notebookId !== notebookId) throw new AgentError('Unexpected Knowledge notebook.');
        return { document: await unpackKnowledge(response.document, documentId, revisionId) };
      },
      'private',
    ),
    tool(
      'knowledge_create_notebook',
      'Create a private notebook on an existing public Subject. Check knowledge_notebooks first. Retry an uncertain write only with the same key and payload.',
      t.Object({ key: id, subjectId: id, title: t.String({ pattern: '\\S', minLength: 1, maxLength: 256 }) }, closed),
      async ({ key, ...input }) => result(await context.kernel().knowledge.notebooks.post(input, command(key))),
      'draft',
    ),
    tool(
      'knowledge_create',
      'Save a private Markdown document with its citations. Use the latest notebook structureRevisionId as expectedStructureRevisionId. Use null for a root placement.',
      t.Object({ ...destination, content: knowledgeContent }, closed),
      async ({ key, notebookId, content, ...placement }) =>
        result(
          await context
            .kernel()
            .knowledge.notebooks({ id: notebookId })
            .documents.post(
              {
                ...placement,
                ...prepareKnowledgeContent(content),
              },
              command(key),
            ),
        ),
      'draft',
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
        const receipt = result(response);
        if (
          response.status !== 201 ||
          !Value.Check(copyReceipt, receipt) ||
          receipt.notebookId !== notebookId ||
          receipt.documentId === source.documentId ||
          receipt.revisionId === source.revisionId ||
          receipt.structureRevisionId === expectedStructureRevisionId
        )
          throw new AgentError('Copy receipt uncertain. Retry only with the original key and input.', {
            code: 'invalid_receipt',
            next: 'reconcile',
          });
        return receipt;
      },
      { access: 'draft', operations: ['knowledge_document.copy'] },
    ),
    tool(
      'knowledge_revise',
      'Save a complete replacement as a new private revision. Review the head first. Supply all text, Subjects and citations, including those retained. The public selection is unchanged.',
      t.Object(
        {
          key: id,
          documentId: id,
          expectedHeadRevisionId: id,
          content: knowledgeContent,
          replaceConfirmed: t.Literal(true),
        },
        closed,
      ),
      async ({ key, documentId, expectedHeadRevisionId, content }) =>
        result(
          await document(documentId).revisions.$revise.post(
            {
              expectedHeadRevisionId,
              ...prepareKnowledgeContent(content),
            },
            command(key),
          ),
        ),
      'draft',
      'replace',
    ),
    tool(
      'knowledge_preview',
      'Inspect the exact public projection of one saved Knowledge revision. Use the current private head and publicationId, initially null. Check unavailable references and licence before publication.',
      t.Object({ notebookId: id, ...review }, closed),
      async ({ notebookId, documentId, expectedHeadRevisionId, expectedPublicationId, revisionId }) => {
        const preview = result(
          await owned(notebookId, documentId)['publication-preview'].get({
            query: { expectedHeadRevisionId, ...(expectedPublicationId ? { expectedPublicationId } : {}), revisionId },
          }),
        );
        if (
          preview.expectedHeadRevisionId !== expectedHeadRevisionId ||
          preview.expectedPublicationId !== expectedPublicationId
        )
          throw new AgentError('Knowledge preview differs from the requested review. Read the private head again.');
        return { ...preview, document: await unpackKnowledge(preview.document, documentId, revisionId) };
      },
      'private',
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
        if (receipt.documentId !== documentId || receipt.revisionId !== revisionId || !receipt.publicationId)
          throw new AgentError(
            'Publication receipt uncertain. Reconcile the private head before retrying the same command.',
          );
        return receipt;
      },
      'publish',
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
      'publish',
    ),
  ];
}
