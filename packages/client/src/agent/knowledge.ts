import { memoTools } from './knowledge-memos.ts';
import { Type as t } from 'typebox';
import { knowledgeContent, prepareKnowledgeContent, sha256, unpackKnowledge } from './knowledge-document.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
const nullableId = t.Union([id, t.Null()]);
const address = { documentId: id, revisionId: t.Optional(id) };
const review = { documentId: id, revisionId: id, expectedHeadRevisionId: id, expectedPublicationId: nullableId };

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
      'List public Knowledge documents on one Subject. Continue with next as cursor, including when state is preparing. Read the chosen revision with knowledge_get.',
      t.Object({ subjectId: id, cursor: t.Optional(t.String({ minLength: 1, maxLength: 4864 })) }, closed),
      async ({ subjectId, ...query }) => {
        const response = await context
          .kernel()
          .subjects({ id: subjectId })
          .knowledgeDocuments.get({ query: { limit: 20, ...query } });
        return result<NonNullable<typeof response.data>>(response);
      },
    ),
    tool(
      'knowledge_get',
      'Read the current or an exact public Knowledge revision. For a pinned reference use document.sourceSha256 as the target sha256.',
      t.Object(address, closed),
      async ({ documentId, revisionId }) => {
        const response = result(await document(documentId).get({ query: revisionId ? { revisionId } : {} }));
        return { document: await unpackKnowledge(response.document, documentId, revisionId) };
      },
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
      t.Object(
        {
          key: id,
          notebookId: id,
          expectedStructureRevisionId: id,
          parentPlacementId: nullableId,
          content: knowledgeContent,
        },
        closed,
      ),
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
