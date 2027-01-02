import { memoizedValue } from '../memoized.ts';
import { previewRead, type createApp } from '../http/route-metadata.ts';
import { t } from 'elysia';
import {
  conversationAppendSchema,
  conversationByteLimit,
  conversationSchema,
  conversationSelectionSchema,
} from '@rezics/document/conversation';
import { strictContentSchema } from './schema-validation.ts';
import {
  commandContext,
  knowledgeHeaders,
  knowledgeResponse as response,
  operation,
  requireAccount,
  sessionComponent,
  writeRate,
  writeSecurity,
} from './knowledge-routes.ts';
import { KnowledgeIdSchema as uuid } from './knowledge-schemas.ts';
import type { KnowledgeDependencies } from './knowledge-model.ts';
import { changeConversation, previewConversation } from './conversation-publication.ts';
import {
  listConversationDrafts,
  listSubjectConversations,
  readConversationDraft,
  readPublishedConversation,
} from './conversation-reads.ts';

const base = '/v1/accounts/:accountId/conversations';
const entry = '/v1/accounts/:accountId/conversations/:id';
const closed = { additionalProperties: false };
function conversationSchemas() {
  return memoizedValue(conversationSchemas, buildConversationSchemas);
}

function buildConversationSchemas() {
  const owner = t.Object({ accountId: uuid }, closed);
  const draftParams = t.Object({ accountId: uuid, id: uuid }, closed);
  const address = t.Object({ id: uuid }, closed);
  const nullable = t.Union([uuid, t.Null()]);
  const hash = t.String({ pattern: '^[0-9a-f]{64}$' });
  const review = { expectedRevisionId: uuid, selection: conversationSelectionSchema };
  const receipt = t.Object({ id: uuid, revisionId: uuid, publicationId: nullable, publicId: nullable }, closed);
  const draft = t.Object({ ...receipt.properties, conversation: conversationSchema }, closed);
  const published = t.Object(
    {
      id: uuid,
      revisionId: uuid,
      anonymous: t.Boolean(),
      edited: t.Boolean(),
      excerpt: t.Boolean(),
      conversation: conversationSchema,
    },
    closed,
  );
  const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
  const page = t.Object(
    {
      items: t.Array(t.Object({ id: uuid, revisionId: uuid, title: t.String(), messageCount: t.Integer() }, closed), {
        maxItems: 32,
      }),
      nextCursor: t.Union([t.String(), t.Null()]),
    },
    closed,
  );
  return { owner, draftParams, address, nullable, hash, review, receipt, draft, published, cursor, page };
}

function privateDetail(name: string, write = false) {
  return {
    operationId: 'conversation.' + name,
    'x-private-response': true,
    'x-exposure': 'public',
    'x-action': write ? 'account:update' : 'account:read',
    'x-account-authority': 'self',
    'x-authority-resource-types': ['access.account'],
    security: writeSecurity,
    ...(write ? { 'x-rate-limit': writeRate(), 'x-body-limit': conversationByteLimit + 65536 } : {}),
  };
}
function publicDetail(name: string) {
  return {
    operationId: 'conversation.' + name,
    'x-private-response': true,
    'x-exposure': 'public',
    'x-action': 'subject:read',
    'x-resource-types': ['semantic.subject'],
    security: [{}, { bearerAuth: [] }],
  };
}
export function conversationRoutes(app: ReturnType<typeof createApp>, deps: KnowledgeDependencies) {
  const { headers } = knowledgeHeaders();
  const { owner, draftParams, address, nullable, hash, review, receipt, draft, published, cursor, page } =
    conversationSchemas();
  return app
    .get(
      base,
      {
        params: owner,
        query: strictContentSchema(t.Object({ cursor }, closed)),
        response: response(page),
        detail: privateDetail('list'),
      },
      async ({ params, actor, query, admission, job, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            listConversationDrafts(deps, params.accountId, query.cursor, { actor, deadline: job.deadline }),
          ),
        );
        session.record(sessionComponent(result.anchor));
        return result.value;
      },
    )
    .get(
      entry,
      {
        params: draftParams,
        response: response(draft),
        detail: privateDetail('draft'),
      },
      async ({ params, actor, admission, job, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readConversationDraft(deps, params.accountId, params.id, { actor, deadline: job.deadline }),
          ),
        );
        session.record(sessionComponent(result.anchor));
        return result.value;
      },
    )
    .post(
      `${entry}/preview`,
      {
        params: draftParams,
        body: strictContentSchema(t.Object(review, closed)),
        response: response(t.Object({ conversation: conversationSchema, previewSha256: hash }, closed)),
        // Disclosure requires the same account action and body limit as publication.
        detail: { ...privateDetail('preview', true), ...previewRead() },
      },
      async ({ params, actor, body, admission, job, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            previewConversation(deps, params.accountId, params.id, body, { actor, deadline: job.deadline }),
          ),
        );
        session.record(sessionComponent(result.anchor));
        return result.value;
      },
    )

    .post(
      base,
      {
        params: owner,
        headers,
        body: strictContentSchema(t.Object({ conversation: conversationSchema }, closed)),
        response: response(draft),
        detail: privateDetail('create', true),
      },
      async ({ params, actor, admission, job, request, body, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeConversation(
              deps,
              actor,
              params.accountId,
              { kind: 'create', conversation: body.conversation },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { ...result.value, conversation: body.conversation };
      },
    )

    .put(
      entry,
      {
        params: draftParams,
        headers,
        body: strictContentSchema(t.Object({ expectedRevisionId: uuid, conversation: conversationSchema }, closed)),
        response: response(draft),
        detail: privateDetail('replace', true),
      },
      async ({ params, actor, admission, job, request, body, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeConversation(
              deps,
              actor,
              params.accountId,
              { kind: 'replace', id: params.id, ...body },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { ...result.value, conversation: body.conversation };
      },
    )

    .post(
      `${entry}/append`,
      {
        params: draftParams,
        headers,
        body: strictContentSchema(conversationAppendSchema),
        response: response(receipt),
        detail: privateDetail('append', true),
      },
      async ({ params, actor, admission, job, request, body, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeConversation(
              deps,
              actor,
              params.accountId,
              { kind: 'append', id: params.id, ...body },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return result.value;
      },
    )

    .post(
      `${entry}/publish`,
      {
        params: draftParams,
        headers,
        body: strictContentSchema(
          t.Object(
            { ...review, expectedPublicationId: nullable, previewSha256: hash, permissionConfirmed: t.Literal(true) },
            closed,
          ),
        ),
        response: response(receipt),
        detail: privateDetail('publish', true),
      },
      async ({ params, actor, admission, job, request, body, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeConversation(
              deps,
              actor,
              params.accountId,
              { kind: 'publish', id: params.id, input: body },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return result.value;
      },
    )

    .post(
      `${entry}/withdraw`,
      {
        params: draftParams,
        headers,
        body: strictContentSchema(t.Object({ expectedPublicationId: uuid }, closed)),
        response: response(receipt),
        detail: privateDetail('withdraw', true),
      },
      async ({ params, actor, admission, job, request, body, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeConversation(
              deps,
              actor,
              params.accountId,
              { kind: 'withdraw', id: params.id, ...body },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return result.value;
      },
    )

    .post(
      `${entry}/discard`,
      {
        params: draftParams,
        headers,
        body: strictContentSchema(t.Object({ expectedRevisionId: uuid }, closed)),
        response: response(receipt),
        detail: privateDetail('discard', true),
      },
      async ({ params, actor, admission, job, request, body, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeConversation(
              deps,
              actor,
              params.accountId,
              { kind: 'delete', id: params.id, ...body },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return result.value;
      },
    )
    .get(
      '/v1/conversations/:id',
      {
        params: address,
        query: strictContentSchema(t.Object({ revisionId: t.Optional(uuid) }, closed)),
        response: response(published),
        detail: publicDetail('read'),
      },
      async ({ params, query, admission, job }) =>
        operation(() =>
          admission.run('normal', job, () =>
            readPublishedConversation(deps, params.id, query.revisionId, job.deadline),
          ),
        ),
    )
    .get(
      '/v1/subjects/:id/conversations',
      {
        params: address,
        query: strictContentSchema(
          t.Object(
            {
              cursor,
              role: t.Optional(
                t.Union([
                  t.Literal('generatedBy'),
                  t.Literal('about'),
                  t.Literal('participant'),
                  t.Literal('application'),
                ]),
              ),
            },
            closed,
          ),
        ),
        response: response(page),
        detail: publicDetail('subject'),
      },
      async ({ params, query, admission, job, session }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            listSubjectConversations(deps, params.id, query.role, query.cursor, job.deadline),
          ),
        );
        session.record(sessionComponent(result.anchor));
        return result.value;
      },
    );
}
