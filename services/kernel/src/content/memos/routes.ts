import { TextSnapshotSchema, type DocumentSnapshot } from '@rezics/document';
import { t } from 'elysia';
import type { TSchema } from 'typebox';
import { memoizedValue } from '../../memoized.ts';
import { customMethod, type createApp } from '../../http/route-metadata.ts';
import { MAX_DOCUMENT_BYTES } from '../document-limits.ts';
import { KNOWLEDGE_PAGE_LIMIT, type KnowledgeDependencies } from '../knowledge-model.ts';
import {
  commandContext,
  knowledgeHeaders,
  knowledgeResponse as response,
  knowledgePageInput,
  operation,
  requireAccount,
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
import {
  MEMO_QUERY_LENGTH,
  MEMO_SEARCH_WINDOW,
  MEMO_TAG_LENGTH,
  MEMO_TAG_LIMIT,
  MEMO_TAG_PAGE,
} from './organization.ts';
import { listMemos, memoHistory, readMemo, searchMemos } from './reads.ts';
import { MEMO_VIEW_LIMIT, MEMO_VIEW_NAME, readMemoViews, replaceMemoViews } from './views.ts';

const views = '/v1/accounts/:accountId/knowledge/memo-views';
const base = '/v1/accounts/:accountId/knowledge/memos';
const entry = `${base}/:memoId` as const;
const closed = { additionalProperties: false };
const nullableText = t.Union([t.String(), t.Null()]);

function memoSchemas() {
  return memoizedValue(memoSchemas, buildMemoSchemas);
}

function buildMemoSchemas() {
  const owner = t.Object({ accountId: uuid }, closed);
  const address = t.Object({ accountId: uuid, memoId: uuid }, closed);
  const snapshot = t.Unsafe<DocumentSnapshot>(TextSnapshotSchema);
  const receipt = t.Object({ memoId: uuid, revisionId: uuid, versionId: uuid }, closed);
  const basis = t.Object({ expectedVersionId: uuid }, closed);
  const link = t.Union([
    t.Object({ add: uuid }, closed),
    t.Object({ remove: t.Integer({ minimum: 0, maximum: MEMO_SUBJECT_LIMIT - 1 }) }, closed),
  ]);
  const tag = t.String({ minLength: 1, maxLength: MEMO_TAG_LENGTH });
  const organization = { pinned: t.Boolean(), tags: t.Array(tag, { maxItems: MEMO_TAG_LIMIT, uniqueItems: true }) };
  const changes = { pinned: t.Optional(organization.pinned), tags: t.Optional(organization.tags) };
  const edit = t.Object(
    {
      expectedVersionId: uuid,
      body: t.Optional(snapshot),
      link: t.Optional(link),
      relation: t.Optional(
        t.Union([t.Object({ add: uuid, expectedTargetVersionId: uuid }, closed), t.Object({ remove: uuid }, closed)]),
      ),
      ...changes,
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
  const instant = t.String({ format: 'date-time', minLength: 24, maxLength: 24 });
  const proof = t.String({ minLength: 1, maxLength: 512 });
  const filters = {
    q: t.Optional(t.String({ minLength: 1, maxLength: MEMO_QUERY_LENGTH })),
    tag: t.Optional(tag),
    tasks: t.Optional(t.Union([t.Literal('open'), t.Literal('done'), t.Literal('any')])),
    pinned: t.Optional(t.Boolean()),
    from: t.Optional(instant),
    until: t.Optional(instant),
    order: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest')])),
  };
  const viewSet = t.Array(
    t.Object(
      {
        id: uuid,
        name: t.String({ minLength: 1, maxLength: MEMO_VIEW_NAME }),
        filters: t.Object({ ...filters, alsoTag: t.Optional(tag) }, { ...closed, minProperties: 1 }),
      },
      closed,
    ),
    { maxItems: MEMO_VIEW_LIMIT },
  );
  const viewVersion = t.Union([uuid, t.Null()]);
  const searchQuery = t.Object(
    {
      reference: t.Optional(t.Object({ sourceMemoId: uuid, targetMemoId: uuid }, closed)),
      topic: t.Optional(
        t.Object(
          {
            memoId: uuid,
            versionId: uuid,
            slot: t.Integer({ minimum: 0, maximum: MEMO_SUBJECT_LIMIT - 1 }),
            proof,
          },
          closed,
        ),
      ),
      relations: t.Optional(
        t.Object(
          {
            memoId: uuid,
            direction: t.Union([t.Literal('outgoing'), t.Literal('incoming')]),
          },
          closed,
        ),
      ),
      tagLookup: t.Optional(
        t.Object({ prefix: t.String({ maxLength: MEMO_TAG_LENGTH }), after: t.Optional(tag) }, closed),
      ),
      dayBounds: t.Optional(t.Array(instant, { minItems: 2, maxItems: 32 })),
      ...filters,
      limit: t.Optional(t.Integer({ minimum: 1, maximum: KNOWLEDGE_PAGE_LIMIT })),
      cursor: KnowledgePageQuerySchema.properties.cursor,
    },
    closed,
  );
  const saved = t.Object({ revisionId: uuid, savedAt: t.String(), excerpt: t.String() }, closed);
  const summary = t.Object(
    {
      ...saved.properties,
      ...receipt.properties,
      ...organization,
      checklist: t.Optional(t.Object({ total: t.Integer({ minimum: 1 }), open: t.Integer({ minimum: 0 }) }, closed)),
      createdAt: t.String(),
      originalCapturedAt: t.Union([instant, t.Null()]),
      deletedAt: nullableText,
      restoreUntil: nullableText,
    },
    closed,
  );
  const detail = t.Object(
    {
      ...receipt.properties,
      ...organization,
      createdAt: t.String(),
      originalCapturedAt: t.Union([instant, t.Null()]),
      savedAt: t.String(),
      body: snapshot,
      sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
      subjectSearch: t.Optional(
        t.Array(t.Union([t.Object({ terminalId: uuid, proof }, closed), t.Null()]), { maxItems: MEMO_SUBJECT_LIMIT }),
      ),
      subjectIds: t.Array(t.Union([uuid, t.Null()]), { maxItems: MEMO_SUBJECT_LIMIT }),
    },
    closed,
  );
  return {
    owner,
    address,
    snapshot,
    receipt,
    basis,
    tag,
    changes,
    edit,
    listQuery,
    instant,
    viewSet,
    viewVersion,
    searchQuery,
    saved,
    summary,
    detail,
  };
}

function page<S extends TSchema>(schema: S) {
  return t.Object({ items: t.Array(schema, { maxItems: KNOWLEDGE_PAGE_LIMIT }), next: nullableText }, closed);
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
  const { headers } = knowledgeHeaders();
  const {
    owner,
    address,
    snapshot,
    receipt,
    basis,
    tag,
    changes,
    edit,
    listQuery,
    instant,
    viewSet,
    viewVersion,
    searchQuery,
    saved,
    summary,
    detail,
  } = memoSchemas();
  return app
    .get(
      views,
      {
        params: owner,
        query: strictContentSchema(t.Object({}, closed)),
        response: response(t.Object({ versionId: viewVersion, views: viewSet }, closed)),
        detail: metadata('views'),
      },
      async ({ params, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () => readMemoViews(deps, params.accountId, { actor, deadline: job.deadline })),
        );
        session.record(sessionComponent(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .put(
      views,
      {
        params: owner,
        headers,
        body: strictContentSchema(t.Object({ expectedVersionId: viewVersion, views: viewSet }, closed)),
        response: response(t.Object({ versionId: uuid }, closed)),
        detail: { ...metadata('replace_views', true), 'x-body-limit': 65536 },
      },
      async ({ params, body, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            replaceMemoViews(deps, actor, params.accountId, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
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
    .post(
      customMethod(base, 'search'),
      {
        params: owner,
        body: strictContentSchema(searchQuery),
        response: response(
          t.Object(
            {
              ...page(summary).properties,
              examined: t.Integer({ minimum: 0, maximum: MEMO_SEARCH_WINDOW }),
              reference: t.Optional(
                t.Object(
                  {
                    sourceMemoId: uuid,
                    targetMemoId: uuid,
                    sourceVersionId: uuid,
                    targetVersionId: uuid,
                    relationId: t.Union([uuid, t.Null()]),
                  },
                  closed,
                ),
              ),
              relations: t.Optional(
                t.Object(
                  {
                    versionId: uuid,
                    items: t.Array(t.Object({ relationId: uuid, memo: t.Union([summary, t.Null()]) }, closed), {
                      maxItems: KNOWLEDGE_PAGE_LIMIT,
                    }),
                  },
                  closed,
                ),
              ),
              tagPage: t.Optional(
                t.Object({ labels: t.Array(tag, { maxItems: MEMO_TAG_PAGE }), more: t.Boolean() }, closed),
              ),
              dayCounts: t.Optional(t.Array(t.Integer({ minimum: 0, maximum: 21 }), { minItems: 1, maxItems: 31 })),
            },
            closed,
          ),
        ),
        detail: {
          ...metadata('search'),
          'x-read-only': true,
          'x-body-limit': 8192,
        },
      },
      async ({ params, actor, body, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            searchMemos(deps, params.accountId, body, { actor, deadline: job.deadline }),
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
        query: strictContentSchema(t.Object({ receiptOnly: t.Optional(t.Literal('true')) }, closed)),
        body: strictContentSchema(
          t.Object({ body: snapshot, originalCapturedAt: t.Optional(instant), ...changes }, closed),
        ),
        response: response(receipt),
        detail: metadata('create', true),
      },
      async ({ params, body, query, request, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeMemo(
              deps,
              actor,
              params.accountId,
              { ...body, kind: 'create' },
              commandContext(request, job.deadline),
              query.receiptOnly === 'true',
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
