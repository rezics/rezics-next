import { writeConversation } from '@rezics/conversation-export';
import { Type as t } from 'typebox';
import { parseFilter } from '@rezics/filter';
import {
  type Conversation,
  conversationAppendSchema,
  conversationSchema,
  conversationSelectionSchema,
  forkConversation,
  parseConversation,
  projectConversation,
} from '@rezics/document/conversation';
import { importConversation } from '@rezics/document/conversation-import';
import { conversationContext } from '@rezics/document/conversation-context';
import { documentText } from '@rezics/document';
import { inspectSubject, inspectionFields } from './agent/subject-inspection.ts';
import {
  tool,
  result,
  command,
  id,
  closed,
  AgentError as ConversationAgentError,
  dispatcher,
  type AgentContext,
  type AgentOptions,
} from './agent/runtime.ts';
export { ConversationAgentError };
export type ConversationAgentOptions = AgentOptions;

const local = t.String({ pattern: '^[A-Za-z0-9_-]{1,80}$' });
const cursor = t.Optional(t.String({ minLength: 1, maxLength: 32768 }));
const attributionRelations = ['rezics:releaseOfAIModel', 'rezics:modelInFamily', 'wdt:P178'] as const;
const attributionProperties = ['rezics:versionLabel', 'schema:datePublished', ...attributionRelations];
const conversation = conversationSchema;
const preview = { id, expectedRevisionId: id, selection: conversationSelectionSchema };
const role = t.Union([
  t.Literal('generatedBy'),
  t.Literal('about'),
  t.Literal('participant'),
  t.Literal('application'),
]);
const exact = { id, revisionId: id };
const contextInput = t.Object(
  {
    ...exact,
    messageId: local,
    agentId: t.Optional(local),
    include: t.Optional(t.Array(local, { maxItems: 100 })),
    limit: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
    maxCharacters: t.Optional(t.Integer({ minimum: 1, maximum: 64000 })),
  },
  closed,
);
const findInput = t.Object(
  { ...exact, text: t.String({ minLength: 1, maxLength: 256 }), afterMessageId: t.Optional(local) },
  closed,
);
function findMatches(conversation: Conversation, text: string, afterMessageId?: string) {
  const { messages } = conversation;
  const start = afterMessageId ? messages.findIndex(({ id }) => id === afterMessageId) + 1 : 0;
  if (afterMessageId && !start)
    throw new ConversationAgentError('Unknown message in this revision. Restart the search.', {
      code: 'invalid_cursor',
      next: 'restart_selection',
    });
  const literal = new RegExp(RegExp.escape(text), 'iu');
  const matches: { messageId: string; participantId: string; excerpt: string }[] = [];
  for (let i = start; i < messages.length; i++) {
    const message = messages[i]!;
    const body = documentText(message.body);
    const index = body.search(literal);
    if (index < 0) continue;
    if (matches.length === 50) return { matches, nextAfterMessageId: matches.at(-1)!.messageId };
    matches.push({
      messageId: message.id,
      participantId: message.participantId,
      excerpt: body.slice(Math.max(0, index - 64), index + text.length + 64),
    });
  }
  return { matches, nextAfterMessageId: null };
}

export function conversationAgent(options: ConversationAgentOptions = {}) {
  return dispatcher(options, conversationTools);
}

export function conversationTools({ kernel, account }: AgentContext) {
  function author() {
    return kernel().accounts({ accountId: account() }).conversations;
  }
  async function published(id: string, revisionId?: string) {
    const publication = result(
      await kernel()
        .conversations({ id })
        .get({ query: revisionId ? { revisionId } : {} }),
    );
    if (publication.id !== id || (revisionId && publication.revisionId !== revisionId))
      throw new ConversationAgentError('Unexpected Conversation or publication revision.', {
        code: 'unexpected_revision',
        next: 'check_target',
      });
    return publication;
  }
  async function privateRevision(id: string, revisionId: string) {
    const draft = result(await author()({ id }).get());
    if (draft.id !== id || draft.revisionId !== revisionId)
      throw new ConversationAgentError('Stale private draft. Reload its revision before selecting context.', {
        code: 'stale_revision',
        next: 'review_state',
      });
    return draft.conversation;
  }
  return [
    tool(
      'conversation_import',
      'Normalize one selected export or speaker Markdown locally. Check warnings and private text before saving.',
      t.Object(
        {
          source: t.String({ minLength: 1, maxLength: 8 * 1024 * 1024 }),
        },
        closed,
      ),
      ({ source }) => importConversation(source),
      'local',
    ),
    tool(
      'conversation_project',
      'Prepare selected turns and redact text locally before uploading any draft. A server preview is still required to publish.',
      t.Object({ conversation, selection: conversationSelectionSchema }, closed),
      ({ conversation, selection }) => ({
        conversation: projectConversation(parseConversation(conversation), selection),
      }),
      'local',
    ),
    tool(
      'conversation_export',
      'Render one reviewed conversation as a local text artifact. No file access or network request.',
      t.Object(
        {
          conversation,
          format: t.Union([
            t.Literal('json'),
            t.Literal('md'),
            t.Literal('html'),
            t.Literal('txt'),
            t.Literal('jsonl'),
          ]),
        },
        closed,
      ),
      ({ conversation, format }) => ({
        format,
        text: new TextDecoder().decode(writeConversation(parseConversation(conversation), format)),
      }),
      'local',
    ),
    tool(
      'conversation_resolve',
      'Look up candidate model, release and application Subjects. Confirm the identity against source evidence.',
      t.Object(
        {
          text: t.String({ minLength: 1, maxLength: 512 }),
          language: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
          cursor,
        },
        closed,
      ),
      async ({ text, language, cursor }) => {
        const filter = parseFilter({
          type: {
            in: ['rezics:AIModel', 'rezics:AIModelFamily', 'rezics:AIModelRelease', 'schema:SoftwareApplication'],
          },
        });
        const response = await kernel().subjects.$search.post({
          text,
          filter,
          descriptions: true,
          emptyRecovery: false,
          limit: 10,
          languages: [language ?? 'en'],
          ...(cursor ? { cursor } : {}),
        });
        const page = result(response);
        if (response.status !== 200 || !page || !('subjects' in page))
          throw new ConversationAgentError('Subject search unavailable (' + response.status + ').');
        return {
          items: page.subjects.map(({ id, type, labels, descriptions }) => ({ id, type, labels, descriptions })),
          nextCursor: page.next,
        };
      },
      { access: 'read', operations: ['subject.search'] },
    ),
    tool(
      'conversation_inspect',
      'Preview the model, family, version and developers before attribution. Use nextOffset as offset for more preview rows. ' +
        'Pass a relation such as wdt:P178 for all developer credits. Follow nextCursor as cursor even on empty pages. ' +
        'Keep the revision and language when continuing either read.',
      t.Object(
        { ...inspectionFields, relation: t.Optional(t.Union(attributionRelations.map((key) => t.Literal(key)))) },
        closed,
      ),
      async (input) => {
        const { subject, statements, page } = await inspectSubject(kernel(), input, attributionProperties);
        const { id, type, labels, descriptions, revision } = subject;
        const evidence = statements.map(({ property, id, rank, value }) => ({
          property: property.id,
          id,
          rank,
          value,
        }));
        return { id, type, labels, descriptions, revision, evidence, ...page };
      },
      { access: 'read', operations: ['subject.get', 'subject.relations'] },
    ),
    tool(
      'conversation_search',
      'Find publications by exact Subject ID and role. Use generatedBy for answers produced by a model.',
      t.Object(
        {
          subjectId: id,
          role,
          cursor,
        },
        closed,
      ),
      async ({ subjectId, role, cursor }) =>
        result(
          await kernel()
            .subjects({ id: subjectId })
            .conversations.get({ query: { role, ...(cursor ? { cursor } : {}) } }),
        ),
      { access: 'read', operations: ['conversation.subject'] },
    ),
    tool(
      'conversation_get',
      'Read or export a publication. Pin revisionId when citing or continuing a turn.',
      t.Object({ id, revisionId: t.Optional(id) }, closed),
      ({ id, revisionId }) => published(id, revisionId),
      { access: 'read', operations: ['conversation.read'] },
    ),
    tool(
      'conversation_find',
      'Find matching turns in an exact publication. Pass nextAfterMessageId as afterMessageId with the same text and revision.',
      findInput,
      async ({ id, revisionId, text, afterMessageId }) => {
        const { conversation } = await published(id, revisionId);
        return { id, revisionId, ...findMatches(conversation, text, afterMessageId) };
      },
      { access: 'read', operations: ['conversation.read'] },
    ),
    tool(
      'conversation_context',
      'Read one published branch with a bounded text budget. Include other agent turns explicitly by ID.',
      contextInput,
      async ({ id, revisionId, ...budget }) =>
        conversationContext((await published(id, revisionId)).conversation, budget),
      { access: 'read', operations: ['conversation.read'] },
    ),
    tool(
      'conversation_fork',
      'Prepare a local private branch from an exact public message. Review before saving with conversation_create.',
      t.Object(
        {
          ...exact,
          messageId: local,
        },
        closed,
      ),
      async ({ id, revisionId, messageId }) => ({
        conversation: forkConversation(await published(id, revisionId), messageId),
      }),
      { access: 'read', operations: ['conversation.read'] },
    ),
    tool(
      'conversation_list',
      'List private drafts owned by the configured account.',
      t.Object({ cursor }, closed),
      async ({ cursor }) => result(await author().get({ query: cursor ? { cursor } : {} })),
      { access: 'private', operations: ['conversation.list'] },
    ),
    tool(
      'conversation_draft_find',
      'Find matching turns in an exact private draft from conversation_list. Pass nextAfterMessageId as afterMessageId with the same text and revision.',
      findInput,
      async ({ id, revisionId, text, afterMessageId }) => ({
        id,
        revisionId,
        ...findMatches(await privateRevision(id, revisionId), text, afterMessageId),
      }),
      { access: 'private', operations: ['conversation.draft'] },
    ),
    tool(
      'conversation_draft_context',
      'Select bounded context for a private continuation without returning the full draft to the agent.',
      contextInput,
      async ({ id, revisionId, ...budget }) => conversationContext(await privateRevision(id, revisionId), budget),
      { access: 'private', operations: ['conversation.draft'] },
    ),
    tool(
      'conversation_draft',
      'Read or export a private draft and its version identifiers.',
      t.Object({ id }, closed),
      async ({ id }) => result(await author()({ id }).get()),
      { access: 'private', operations: ['conversation.draft'] },
    ),
    tool(
      'conversation_create',
      'Save a reviewed native Conversation privately. Retry an uncertain write with the same key and input.',
      t.Object({ key: id, conversation }, closed),
      async ({ key, conversation }) =>
        result(await author().post({ conversation: parseConversation(conversation) }, command(key))),
      { access: 'draft', operations: ['conversation.create'] },
    ),
    tool(
      'conversation_update',
      'Replace a private snapshot after editing or appending. Use the saved revision as the precondition.',
      t.Object({ id, key: id, expectedRevisionId: id, conversation, replaceConfirmed: t.Literal(true) }, closed),
      async ({ id, key, conversation, expectedRevisionId }) =>
        result(
          await author()({ id }).put(
            { expectedRevisionId, conversation: parseConversation(conversation) },
            command(key),
          ),
        ),
      { access: 'draft', operations: ['conversation.replace'] },
      'replace',
    ),
    tool(
      'conversation_append',
      'Append new turns and optional new speakers to an exact private draft. Link parentId to the chosen branch. No publication changes.',
      t.Object({ id, key: id, ...conversationAppendSchema.properties }, closed),
      async ({ id, key, ...payload }) => result(await author()({ id }).append.post(payload, command(key))),
      { access: 'draft', operations: ['conversation.append'] },
    ),
    tool(
      'conversation_preview',
      'Inspect the exact public projection. Check aliases, text, links, subjects and permission before publishing.',
      t.Object(preview, closed),
      async ({ id, expectedRevisionId, selection }) =>
        result(
          await author()({ id }).preview.post({
            expectedRevisionId,
            selection,
          }),
        ),
      { access: 'private', operations: ['conversation.preview'] },
    ),
    tool(
      'conversation_publish',
      'Publish only the authorized preview. Confirm permission from every contributor. Use null for the first publication.',
      t.Object(
        {
          ...preview,
          key: id,
          expectedPublicationId: t.Union([id, t.Null()]),
          previewSha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
          permissionConfirmed: t.Literal(true),
        },
        closed,
      ),
      async ({ id, key, ...payload }) => result(await author()({ id }).publish.post(payload, command(key))),
      { access: 'publish', operations: ['conversation.publish'] },
    ),
    tool(
      'conversation_withdraw',
      'Withdraw the exact public revision and keep the private draft.',
      t.Object({ id, key: id, expectedPublicationId: id, withdrawConfirmed: t.Literal(true) }, closed),
      async ({ id, key, expectedPublicationId }) =>
        result(await author()({ id }).withdraw.post({ expectedPublicationId }, command(key))),
      { access: 'publish', operations: ['conversation.withdraw'] },
    ),
    tool(
      'conversation_discard',
      'Move an unpublished private draft to Trash after explicit authorization.',
      t.Object({ id, key: id, expectedRevisionId: id, discardConfirmed: t.Literal(true) }, closed),
      async ({ id, key, expectedRevisionId }) =>
        result(await author()({ id }).discard.post({ expectedRevisionId }, command(key))),
      { access: 'discard', operations: ['conversation.discard'] },
    ),
  ];
}
