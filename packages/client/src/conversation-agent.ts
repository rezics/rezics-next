import { Type as t, type Static, type TSchema } from 'typebox';
import { Value } from 'typebox/value';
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
import { createKernelClient } from './index.ts';

const closed = { additionalProperties: false };
const id = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const local = t.String({ pattern: '^[A-Za-z0-9_-]{1,80}$' });
const cursor = t.Optional(t.String({ minLength: 1, maxLength: 32768 }));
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
const findInput = t.Object({ ...exact, text: t.String({ minLength: 1, maxLength: 256 }) }, closed);
function findMatches(conversation: Conversation, text: string) {
  const matches = [];
  for (const message of conversation.messages) {
    const body = documentText(message.body);
    const index = body.toLowerCase().indexOf(text.toLowerCase());
    if (index < 0) continue;
    matches.push({
      messageId: message.id,
      participantId: message.participantId,
      excerpt: body.slice(Math.max(0, index - 64), index + text.length + 64),
    });
    if (matches.length === 50) break;
  }
  return matches;
}
const command = (key: string) => ({ headers: { 'idempotency-key': JSON.stringify(key) } });

export class ConversationAgentError extends Error {}

function result<T>({ status, data }: { status: number; data: T | null }): T {
  if (status !== 200 || !data) {
    if (status === 412) throw new ConversationAgentError('Stale version. Reload and review again.');
    throw new ConversationAgentError('Kernel request failed with HTTP ' + status + '.');
  }
  return data;
}

function tool<T extends TSchema>(
  name: string,
  description: string,
  inputSchema: T,
  invoke: (input: Static<T>) => unknown,
  access: 'read' | 'draft' | 'publish' | 'discard' = 'read',
) {
  const spec = {
    name: 'conversation_' + name,
    description,
    inputSchema,
    annotations: { readOnlyHint: access === 'read', destructiveHint: access === 'discard' || access === 'publish' },
  };
  return {
    spec,
    access,
    async call(input: unknown) {
      if (!Value.Check(inputSchema, input))
        throw new ConversationAgentError('Invalid arguments for ' + spec.name + '.');
      return invoke(input as Static<T>);
    },
  };
}

export interface ConversationAgentOptions {
  origin?: string;
  accountId?: string;
  token?: string;
  /** Grant the caller only the operations it needs. Discard always requires a separate opt-in. */
  access?: 'read' | 'draft' | 'publish';
  allowDiscard?: boolean;
  fetch?: typeof fetch;
}

/** All network calls are pinned to the host's Kernel origin and viewer. Tool input cannot choose either. */
export function conversationAgent(options: ConversationAgentOptions = {}) {
  const { origin, accountId, token, access = 'read', allowDiscard = false } = options;
  if (accountId && !Value.Check(id, accountId)) throw new ConversationAgentError('Invalid account ID.');
  function connect(address: string) {
    const url = new URL(address);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/' ||
      (url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))
    )
      throw new ConversationAgentError('Expected an HTTPS Kernel origin or a loopback development origin.');
    return createKernelClient(url.origin, {
      ...(token ? { headers: { authorization: 'Bearer ' + token } } : {}),
      fetch: ((input, init) => {
        const target = new URL(input instanceof Request ? input.url : String(input));
        if (target.origin !== url.origin) throw new ConversationAgentError('Unexpected origin.');
        return (options.fetch ?? globalThis.fetch)(input, {
          ...init,
          cache: 'no-store',
          redirect: 'error',
          credentials: 'omit',
          signal: AbortSignal.timeout(30000),
        });
      }) as typeof fetch,
    });
  }
  const client = origin ? connect(origin) : undefined;
  function kernel() {
    if (!client) throw new ConversationAgentError('Configure the Kernel origin first.');
    return client;
  }
  function author() {
    if (!accountId || !token) throw new ConversationAgentError('Configure the author account and token first.');
    return kernel().accounts({ accountId }).conversations;
  }
  async function published(id: string, revisionId?: string) {
    return result(
      await kernel()
        .conversations({ id })
        .get({ query: revisionId ? { revisionId } : {} }),
    );
  }
  async function privateRevision(id: string, revisionId: string) {
    const draft = result(await author()({ id }).get());
    if (draft.id !== id || draft.revisionId !== revisionId)
      throw new ConversationAgentError('Stale private draft. Reload its revision before selecting context.');
    return draft.conversation;
  }
  const tools = [
    tool(
      'import',
      'Normalize one selected export or speaker Markdown locally. Check warnings and private text before saving.',
      t.Object(
        {
          source: t.String({ minLength: 1, maxLength: 8 * 1024 * 1024 }),
        },
        closed,
      ),
      ({ source }) => importConversation(source),
    ),
    tool(
      'project',
      'Prepare selected turns and redact text locally before uploading any draft. A server preview is still required to publish.',
      t.Object({ conversation, selection: conversationSelectionSchema }, closed),
      ({ conversation, selection }) => ({
        conversation: projectConversation(parseConversation(conversation), selection),
      }),
    ),
    tool(
      'resolve',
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
        const page = response.data;
        if (response.status !== 200 || !page || !('subjects' in page))
          throw new ConversationAgentError('Subject search unavailable (' + response.status + ').');
        return {
          items: page.subjects.map(({ id, type, labels, descriptions }) => ({ id, type, labels, descriptions })),
          nextCursor: page.next,
        };
      },
    ),
    tool(
      'inspect',
      'Review one exact Catalogue Subject and its model, family, version and developer statements before attribution.',
      t.Object({ subjectId: id }, closed),
      async ({ subjectId }) => {
        const response = await kernel()
          .subjects({ id: subjectId })
          .get({ query: { includeViewerActions: false } });
        if (response.status !== 200 || response.error || response.data?.subject?.id !== subjectId)
          throw new ConversationAgentError('Exact Subject unavailable. Resolve the label again.');
        const { id, type, labels, descriptions, revision, statements } = response.data.subject;
        const evidence = [
          'rezics:releaseOfAIModel',
          'rezics:modelInFamily',
          'rezics:versionLabel',
          'wdt:P178',
          'schema:datePublished',
        ].flatMap((property) =>
          (statements[property] ?? []).slice(0, 10).map(({ id, rank, value }) => ({ property, id, rank, value })),
        );
        return { id, type, labels, descriptions, revision, evidence };
      },
    ),
    tool(
      'search',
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
    ),
    tool(
      'get',
      'Read or export a publication. Pin revisionId when citing or continuing a turn.',
      t.Object({ id, revisionId: t.Optional(id) }, closed),
      ({ id, revisionId }) => published(id, revisionId),
    ),
    tool(
      'find',
      'Locate matching message IDs inside an exact publication, with short text excerpts.',
      findInput,
      async ({ id, revisionId, text }) => {
        const { conversation } = await published(id, revisionId);
        return { id, revisionId, matches: findMatches(conversation, text) };
      },
    ),
    tool(
      'context',
      'Read one published branch with a bounded text budget. Include other agent turns explicitly by ID.',
      contextInput,
      async ({ id, revisionId, ...budget }) =>
        conversationContext((await published(id, revisionId)).conversation, budget),
    ),
    tool(
      'fork',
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
    ),
    tool(
      'list',
      'List private drafts owned by the configured account.',
      t.Object({ cursor }, closed),
      async ({ cursor }) => result(await author().get({ query: cursor ? { cursor } : {} })),
    ),
    tool(
      'draft_find',
      'Find a message in an exact private draft. Use the private id and revisionId from conversation_list.',
      findInput,
      async ({ id, revisionId, text }) => ({
        id,
        revisionId,
        matches: findMatches(await privateRevision(id, revisionId), text),
      }),
    ),
    tool(
      'draft_context',
      'Select bounded context for a private continuation without returning the full draft to the agent.',
      contextInput,
      async ({ id, revisionId, ...budget }) => conversationContext(await privateRevision(id, revisionId), budget),
    ),
    tool(
      'draft',
      'Read or export a private draft and its version identifiers.',
      t.Object({ id }, closed),
      async ({ id }) => result(await author()({ id }).get()),
    ),
    tool(
      'create',
      'Save a reviewed native Conversation privately. Retry an uncertain write with the same key and input.',
      t.Object({ key: id, conversation }, closed),
      async ({ key, conversation }) =>
        result(await author().post({ conversation: parseConversation(conversation) }, command(key))),
      'draft',
    ),
    tool(
      'update',
      'Replace a private snapshot after editing or appending. Use the saved revision as the precondition.',
      t.Object({ id, key: id, expectedRevisionId: id, conversation }, closed),
      async ({ id, key, conversation, expectedRevisionId }) =>
        result(
          await author()({ id }).put(
            { expectedRevisionId, conversation: parseConversation(conversation) },
            command(key),
          ),
        ),
      'draft',
    ),
    tool(
      'append',
      'Append new turns and optional new speakers to an exact private draft. Link parentId to the chosen branch. No publication changes.',
      t.Object({ id, key: id, ...conversationAppendSchema.properties }, closed),
      async ({ id, key, ...payload }) => result(await author()({ id }).append.post(payload, command(key))),
      'draft',
    ),
    tool(
      'preview',
      'Inspect the exact public projection. Check aliases, text, links, subjects and permission before publishing.',
      t.Object(preview, closed),
      async ({ id, expectedRevisionId, selection }) =>
        result(
          await author()({ id }).preview.post({
            expectedRevisionId,
            selection,
          }),
        ),
    ),
    tool(
      'publish',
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
      'publish',
    ),
    tool(
      'withdraw',
      'Withdraw the exact public revision and keep the private draft.',
      t.Object({ id, key: id, expectedPublicationId: id }, closed),
      async ({ id, key, expectedPublicationId }) =>
        result(await author()({ id }).withdraw.post({ expectedPublicationId }, command(key))),
      'publish',
    ),
    tool(
      'discard',
      'Permanently discard an unpublished private draft after explicit authorization.',
      t.Object({ id, key: id, expectedRevisionId: id, discardConfirmed: t.Literal(true) }, closed),
      async ({ id, key, expectedRevisionId }) =>
        result(await author()({ id }).discard.post({ expectedRevisionId }, command(key))),
      'discard',
    ),
  ].filter((entry) => {
    if (!client) return ['conversation_import', 'conversation_project'].includes(entry.spec.name);
    if (!accountId || !token)
      return (
        !['list', 'draft', 'draft_find', 'draft_context', 'preview'].includes(
          entry.spec.name.slice('conversation_'.length),
        ) && entry.access === 'read'
      );
    if (entry.access === 'discard') return allowDiscard && access !== 'read';
    return entry.access === 'read' || access === 'publish' || (access === 'draft' && entry.access === 'draft');
  });
  return {
    tools: tools.map(({ spec }) => spec),
    async call(name: string, input: unknown) {
      const entry = tools.find((item) => item.spec.name === name);
      if (!entry) throw new ConversationAgentError('Unknown or disabled tool.');
      try {
        return await entry.call(input);
      } catch (error) {
        if (error instanceof ConversationAgentError) throw error;
        throw new ConversationAgentError(
          'Check the selected source, inputs, access and Kernel connection. Retry an uncertain mutation with its original key and payload.',
        );
      }
    },
  };
}
