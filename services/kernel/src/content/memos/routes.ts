import { withHeaders } from '@elysia/openapi';
import { TextSnapshotSchema, type DocumentSnapshot } from '@rezics/document';
import { t } from 'elysia';
import type { TSchema } from 'typebox';
import { customMethod, type createApp } from '../../http/route-metadata.ts';
import { MAX_DOCUMENT_BYTES } from '../document-limits.ts';
import { KNOWLEDGE_PAGE_LIMIT, type KnowledgeDependencies } from '../knowledge-model.ts';
import {
  commandContext,
  failures,
  headers,
  knowledgePageInput,
  operation,
  requireAccount,
  responseHeaders,
  sessionComponent,
  writeRate,
  writeSecurity,
} from '../knowledge-routes.ts';
import {
  KnowledgeExactReadQuerySchema,
  KnowledgeIdSchema as uuid,
  KnowledgePageQuerySchema,
} from '../knowledge-schemas.ts';
import { strictContentSchema } from '../schema-validation.ts';
import { MEMO_SUBJECT_LIMIT } from './authority.ts';
import { changeMemo } from './commands.ts';
import { listMemos, memoHistory, readMemo } from './reads.ts';

const base = '/v1/accounts/:accountId/knowledge/memos';
const entry = `${base}/:memoId` as const;
const closed = { additionalProperties: false };
const owner = t.Object({ accountId: uuid }, closed);
const address = t.Object({ accountId: uuid, memoId: uuid }, closed);
const snapshot = t.Unsafe<DocumentSnapshot>(TextSnapshotSchema);
const nullableText = t.Union([t.String(), t.Null()]);
const receipt = t.Object({ memoId: uuid, revisionId: uuid, versionId: uuid }, closed);
const basis = t.Object({ expectedVersionId: uuid }, closed);
const link = t.Union([
  t.Object({ add: uuid }, closed),
  t.Object({ remove: t.Integer({ minimum: 0, maximum: MEMO_SUBJECT_LIMIT - 1 }) }, closed),
]);
const edit = t.Object(
  {
    expectedVersionId: uuid,
    body: t.Optional(snapshot),
    link: t.Optional(link),
  },
  { ...closed, minProperties: 2 },
);
const listQuery = t.Object(
  {
    ...KnowledgePageQuerySchema.properties,
    state: t.Optional(t.Union([t.Literal('active'), t.Literal('trashed')])),
  },
  closed,
);
const saved = t.Object({ revisionId: uuid, savedAt: t.String(), excerpt: t.String() }, closed);
const summary = t.Object(
  {
    ...saved.properties,
    ...receipt.properties,
    createdAt: t.String(),
    deletedAt: nullableText,
    restoreUntil: nullableText,
  },
  closed,
);
const detail = t.Object(
  {
    ...receipt.properties,
    createdAt: t.String(),
    savedAt: t.String(),
    body: snapshot,
    sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
    subjectIds: t.Array(t.Union([uuid, t.Null()]), { maxItems: MEMO_SUBJECT_LIMIT }),
  },
  closed,
);

function page<S extends TSchema>(schema: S) {
  return t.Object({ items: t.Array(schema, { maxItems: KNOWLEDGE_PAGE_LIMIT }), next: nullableText }, closed);
}

function response<S extends TSchema>(schema: S) {
  return { 200: withHeaders(strictContentSchema(schema), responseHeaders), ...failures() };
}

function metadata(name: string, write = false) {
  return {
    operationId: 'knowledge_memo.' + name,
    'x-private-response': true,
    'x-exposure': 'public',
    'x-action': write ? 'account:update' : 'account:read',
    'x-account-authority': 'self',
    'x-authority-resource-types': ['access.account'],
    security: writeSecurity,
    ...(write ? { 'x-rate-limit': writeRate() } : {}),
    ...(name === 'create' || name === 'revise' ? { 'x-body-limit': MAX_DOCUMENT_BYTES + 65536 } : {}),
  };
}

export function memoRoutes(app: ReturnType<typeof createApp>, deps: KnowledgeDependencies) {
  return app
    .get(
      base,
      {
        params: owner,
        query: strictContentSchema(listQuery),
        response: response(page(summary)),
        detail: metadata('list'),
      },
      async ({ params, query, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            listMemos(
              deps,
              params.accountId,
              {
                ...knowledgePageInput(query),
                state: query.state ?? 'active',
              },
              { actor, deadline: job.deadline },
            ),
          ),
        );
        session.record(sessionComponent(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      entry,
      {
        params: address,
        query: strictContentSchema(KnowledgeExactReadQuerySchema),
        response: response(detail),
        detail: metadata('read'),
      },
      async ({ params, query, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readMemo(deps, params.accountId, params.memoId, query.revisionId, { actor, deadline: job.deadline }),
          ),
        );
        session.record(sessionComponent(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      `${entry}/history`,
      {
        params: address,
        query: strictContentSchema(KnowledgePageQuerySchema),
        response: response(page(saved)),
        detail: metadata('history'),
      },
      async ({ params, query, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            memoHistory(deps, params.accountId, params.memoId, knowledgePageInput(query), {
              actor,
              deadline: job.deadline,
            }),
          ),
        );
        session.record(sessionComponent(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      base,
      {
        params: owner,
        headers,
        body: strictContentSchema(t.Object({ body: snapshot }, closed)),
        response: response(receipt),
        detail: metadata('create', true),
      },
      async ({ params, body, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeMemo(
              deps,
              actor,
              params.accountId,
              { kind: 'create', body: body.body },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .put(
      entry,
      {
        params: address,
        headers,
        body: strictContentSchema(edit),
        response: response(receipt),
        detail: metadata('revise', true),
      },
      async ({ params, body, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeMemo(
              deps,
              actor,
              params.accountId,
              { ...body, kind: 'revise', memoId: params.memoId },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod(entry, 'trash'),
      {
        params: address,
        headers,
        body: strictContentSchema(basis),
        response: response(receipt),
        detail: metadata('trash', true),
      },
      async ({ params, body, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeMemo(
              deps,
              actor,
              params.accountId,
              { ...body, kind: 'trash', memoId: params.memoId },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod(entry, 'restore'),
      {
        params: address,
        headers,
        body: strictContentSchema(basis),
        response: response(receipt),
        detail: metadata('restore', true),
      },
      async ({ params, body, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeMemo(
              deps,
              actor,
              params.accountId,
              { ...body, kind: 'restore', memoId: params.memoId },
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    );
}
