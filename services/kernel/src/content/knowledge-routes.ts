import { knowledgeBodySchemas, searchKnowledgeBodies } from './knowledge-body-search.ts';
import { readKnowledgeBacklinks } from './knowledge-backlinks.ts';
import { readKnowledgePublicationPreview } from './knowledge-publication-preview.ts';
import { changeKnowledgeLifecycle, readKnowledgeLifecycle } from './knowledge-lifecycle.ts';
import { readKnowledgeNotebookTrash } from './knowledge-trash.ts';
import { copyKnowledgeDocument, exportKnowledgeDocument, serializeKnowledgeExport } from './knowledge-transfer.ts';
import { KnowledgeExportSchema, canonicalKnowledgeJson } from './knowledge-portable.ts';
import {
  KNOWLEDGE_BACKUP_BYTE_LIMIT,
  KNOWLEDGE_RESTORE_DOCUMENT_BYTE_LIMIT,
  notebookBackupContract,
} from './knowledge-restore-portable.ts';
import {
  backupKnowledgeNotebook,
  previewKnowledgeDocumentRestore,
  previewKnowledgeNotebookRestore,
  restoreKnowledgeDocument,
  restoreKnowledgeNotebook,
} from './knowledge-restore.ts';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { TSchema } from 'typebox';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { memoizedValue } from '../memoized.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { contentRequestId } from './adapters/bind.ts';
import { strictContentSchema } from './schema-validation.ts';
import { ContentForbiddenError, RevisionPreconditionError } from './commands.ts';
import { ContentNotFoundError as ReadNotFoundError } from './reads.ts';
import { DocumentTooLargeError, InvalidDocumentError } from './document.ts';
import { InvalidMediaClaimError, MediaUnavailableError } from './media.ts';
import {
  KnowledgeCopySourceChangedError,
  KnowledgeInvalidCursorError,
  KnowledgeInvalidInputError,
  KnowledgeNotebookSharedError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  type KnowledgeDependencies,
} from './knowledge-model.ts';
import type { AnchoredPosition } from './model.ts';
import {
  createKnowledgeDocument,
  createKnowledgeNotebook,
  moveKnowledgePlacement,
  renameKnowledgeNotebook,
  reviseKnowledgeDocument,
  setKnowledgePublication,
} from './knowledge-commands.ts';
import {
  readKnowledgeDocumentCompare,
  readKnowledgeDocumentHistory,
  readKnowledgeHistoricalOutline,
  readKnowledgeOutline,
  readKnowledgeOwnedNotebookMetadata,
  readKnowledgeOwnedNotebooks,
  readKnowledgePrivateDocument,
  readKnowledgePublicDocument,
  readKnowledgeStructureHistory,
} from './knowledge-reads.ts';
import {
  KnowledgeBacklinksQuerySchema,
  KnowledgeBacklinksSchema,
  KnowledgeCommandResponseSchema,
  KnowledgeLifecycleCommandSchema,
  KnowledgeLifecycleResultSchema,
  KnowledgeLifecycleSchema,
  KnowledgeNotebookTrashQuerySchema,
  KnowledgeNotebookTrashSchema,
  KnowledgeCopySchema,
  KnowledgeOwnerExportQuerySchema,
  KnowledgeDocumentCompareQuerySchema,
  KnowledgeDocumentCompareSchema,
  KnowledgeDocumentCreateSchema,
  KnowledgeDocumentHistorySchema,
  KnowledgeOwnerReviseSchema,
  KnowledgeDocumentRestoreInputSchema,
  KnowledgeDocumentRestorePreviewInputSchema,
  KnowledgeDocumentRestorePreviewSchema,
  KnowledgeDocumentRestoreReceiptSchema,
  KnowledgeExactReadQuerySchema,
  KnowledgePublicExportQuerySchema,
  KnowledgeIdSchema,
  KnowledgeNotebookCreateSchema,
  KnowledgeNotebookRenameReceiptSchema,
  KnowledgeNotebookRenameSchema,
  KnowledgeNotebookRestoreInputSchema,
  KnowledgeNotebookRestorePreviewInputSchema,
  KnowledgeNotebookRestorePreviewSchema,
  KnowledgeNotebookRestoreReceiptSchema,
  KnowledgeOutlinePageQuerySchema,
  KnowledgeOutlineSchema,
  KnowledgeHistoricalOutlineSchema,
  KnowledgeOwnedNotebookMetadataSchema,
  KnowledgeOwnedNotebooksSchema,
  KnowledgeOwnedNotebookPageQuerySchema,
  KnowledgePageQuerySchema,
  KnowledgePlacementMoveSchema,
  KnowledgePrivateDocumentSchema,
  KnowledgePublicationSchema,
  KnowledgePublicationPreviewQuerySchema,
  KnowledgePublicationPreviewSchema,
  KnowledgePublicDocumentSchema,
  KnowledgeStructureHistorySchema,
} from './knowledge-schemas.ts';

export function knowledgeHeaders() {
  return memoizedValue(knowledgeHeaders, buildKnowledgeHeaders);
}

function buildKnowledgeHeaders() {
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true });
  const responseHeaders = { [SESSION_HEADER]: t.String(), 'cache-control': t.String() };
  return { headers, responseHeaders };
}

export function knowledgeResponse<S extends TSchema>(schema: S) {
  const { responseHeaders } = knowledgeHeaders();
  return { 200: withHeaders(strictContentSchema(schema), responseHeaders), ...failures() };
}

function idParams() {
  return memoizedValue(idParams, () => t.Object({ id: KnowledgeIdSchema }, { additionalProperties: false }));
}
function privateParams() {
  return memoizedValue(privateParams, () =>
    t.Object(
      { accountId: KnowledgeIdSchema, notebookId: KnowledgeIdSchema, documentId: KnowledgeIdSchema },
      { additionalProperties: false },
    ),
  );
}
function accountParams() {
  return memoizedValue(accountParams, () =>
    t.Object({ accountId: KnowledgeIdSchema }, { additionalProperties: false }),
  );
}
function notebookParams() {
  return memoizedValue(notebookParams, () =>
    t.Object({ accountId: KnowledgeIdSchema, notebookId: KnowledgeIdSchema }, { additionalProperties: false }),
  );
}
const readSecurity: Record<string, string[]>[] = [{}, { bearerAuth: [] }];
export const writeSecurity = [{ bearerAuth: [] }];
export const writeRate = () => defineRateLimit({ family: 'write', units: 1 });
const PORTABILITY_BODY_HEADROOM = 65_536;
function portabilityDetail(operationId: string, write: boolean, byteLimit?: number) {
  return {
    operationId,
    'x-exposure': 'gate:knowledge_portability',
    'x-action': write ? 'account:update' : 'account:read',
    'x-authority-resource-types': ['access.account'],
    'x-account-authority': 'self',
    'x-private-response': true,
    ...(byteLimit === undefined ? {} : { 'x-body-limit': byteLimit + PORTABILITY_BODY_HEADROOM }),
    ...(write ? { 'x-rate-limit': writeRate() } : {}),
    security: writeSecurity,
  };
}
export const sessionComponent = (anchor: AnchoredPosition) => ({
  partition: anchor.partition.partitionNo,
  epoch: anchor.epoch,
  position: anchor.position,
});
export function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    412: problemSchema('precondition_failed'),
    409: problemSchema('stale_cursor', 'media_unavailable'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
    500: problemSchema('internal_error'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
    ),
  }));
}

export async function operation<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof KnowledgeNotFoundError || error instanceof ReadNotFoundError)
      throw new ProblemError('not_found');
    if (error instanceof KnowledgeInvalidInputError || error instanceof InvalidDocumentError)
      throw new ProblemError('invalid_request');
    if (error instanceof InvalidMediaClaimError) throw new ProblemError('invalid_request');
    if (error instanceof MediaUnavailableError) throw new ProblemError('media_unavailable');
    if (error instanceof KnowledgeInvalidCursorError) throw new ProblemError('invalid_cursor');
    if (error instanceof KnowledgeStaleCursorError) throw new ProblemError('stale_cursor');
    if (error instanceof DocumentTooLargeError) throw new ProblemError('content_too_large');
    if (error instanceof ContentForbiddenError || error instanceof GrantDeniedError)
      throw new ProblemError('forbidden');
    if (error instanceof KnowledgeNotebookSharedError)
      throw new ProblemError('precondition_failed', { extensions: { reason: 'notebook_shared' } });
    if (error instanceof KnowledgeCopySourceChangedError)
      throw new ProblemError('precondition_failed', { extensions: { reason: 'source_changed' } });
    if (error instanceof RevisionPreconditionError) throw new ProblemError('precondition_failed');
    throw error;
  }
}

export function commandContext(request: Request, deadline: number) {
  return {
    deadline,
    idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)),
    requestId: contentRequestId(),
  };
}

export function requireAccount(actor: import('../request/access.ts').Actor) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  return actor;
}

export function knowledgePageInput(query: Readonly<{ limit?: string | number; cursor?: string }>) {
  return {
    ...(query.limit === undefined ? {} : { limit: Number(query.limit) }),
    ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
  };
}

function knowledgeOutlinePageInput(
  query: Readonly<{
    limit?: string | number;
    cursor?: string;
    parentPlacementId?: string;
    revisionId?: string;
    appliedSubjectId?: string;
    titlePrefix?: string;
  }>,
) {
  return {
    ...knowledgePageInput(query),
    ...(query.titlePrefix === undefined ? {} : { titlePrefix: query.titlePrefix }),
    ...(query.parentPlacementId === undefined ? {} : { parentPlacementId: query.parentPlacementId }),
    ...(query.revisionId === undefined ? {} : { revisionId: query.revisionId }),
    ...(query.appliedSubjectId === undefined ? {} : { appliedSubjectId: query.appliedSubjectId }),
  };
}

/** Native private authoring and exact public document reads. Search candidates never grant current disclosure. */
export function knowledgeRoutes(app: ReturnType<typeof createApp>, deps: KnowledgeDependencies) {
  const { headers, responseHeaders } = knowledgeHeaders();
  const { KnowledgeBodyQuery, KnowledgeBodyPage } = knowledgeBodySchemas();
  const { KnowledgeNotebookBackupSchema } = notebookBackupContract();
  app.wrap((handle) => async (request) => {
    const response = await handle(request);
    const path = new URL(request.url).pathname;
    if (path.startsWith('/v1/knowledge/') || /^\/v1\/accounts\/[^/]+\/knowledge(?:\/|$)/.test(path))
      response.headers.set('cache-control', 'private, no-store');
    return response;
  });

  return app
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/documents/:documentId/lifecycle',
      {
        params: privateParams(),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeLifecycleSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.lifecycle',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId, documentId }, actor, admission, job, session, set }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgeLifecycle(deps, accountId, notebookId, documentId, { actor, deadline: job.deadline }),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/trash',
      {
        params: notebookParams(),
        query: strictContentSchema(KnowledgeNotebookTrashQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeNotebookTrashSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_notebook.trash_list',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId }, query, actor, admission, job, session, set }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgeNotebookTrash(
              deps,
              accountId,
              notebookId,
              { ...knowledgePageInput(query), ...(query.q === undefined ? {} : { q: query.q }) },
              { actor, deadline: job.deadline },
            ),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/knowledge/documents/:id', 'trash'),
      {
        params: idParams(),
        headers,
        body: strictContentSchema(KnowledgeLifecycleCommandSchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeLifecycleResultSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.trash',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { id }, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeKnowledgeLifecycle(deps, actor, id, 'trash', body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/knowledge/documents/:id', 'restore'),
      {
        params: idParams(),
        headers,
        body: strictContentSchema(KnowledgeLifecycleCommandSchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeLifecycleResultSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.restore',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { id }, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeKnowledgeLifecycle(deps, actor, id, 'restore', body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks',
      {
        params: accountParams(),
        query: strictContentSchema(KnowledgeOwnedNotebookPageQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeOwnedNotebooksSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_notebook.owned_list',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId }, query, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgeOwnedNotebooks(
              deps,
              accountId,
              {
                ...knowledgePageInput(query),
                ...(query.subjectId ? { subjectId: query.subjectId } : {}),
                ...(query.view ? { view: query.view } : {}),
              },
              { actor, deadline: job.deadline },
            ),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId',
      {
        params: notebookParams(),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeOwnedNotebookMetadataSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_notebook.metadata',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId }, actor, admission, job, session, set }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgeOwnedNotebookMetadata(deps, accountId, notebookId, { actor, deadline: job.deadline }),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/history',
      {
        params: notebookParams(),
        query: strictContentSchema(KnowledgePageQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeStructureHistorySchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_notebook.structure_history',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId }, query, actor, admission, job, session, set }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgeStructureHistory(deps, accountId, notebookId, knowledgePageInput(query), {
              actor,
              deadline: job.deadline,
            }),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/accounts/:accountId/knowledge/notebooks/:notebookId/documents', 'search'),
      {
        params: notebookParams(),
        body: strictContentSchema(KnowledgeBodyQuery),
        response: { 200: withHeaders(strictContentSchema(KnowledgeBodyPage), responseHeaders), ...failures() },
        detail: {
          operationId: 'knowledge_notebook.search',
          'x-exposure': 'public',
          'x-action': 'account:read',
          'x-account-authority': 'self',
          'x-authority-resource-types': ['access.account'],
          'x-private-response': true,
          'x-read-only': true,
          'x-body-limit': 8192,
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId }, body, actor, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            searchKnowledgeBodies(deps, accountId, notebookId, body, { actor, deadline: job.deadline }),
          ),
        );
        session.record(sessionComponent(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/outline',
      {
        params: notebookParams(),
        query: strictContentSchema(KnowledgeOutlinePageQuerySchema),
        response: {
          200: withHeaders(
            strictContentSchema(t.Union([KnowledgeOutlineSchema, KnowledgeHistoricalOutlineSchema])),
            responseHeaders,
          ),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_notebook.outline',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId }, query, actor, admission, job, session, set }) => {
        if (query.revisionId && (query.appliedSubjectId || query.titlePrefix !== undefined))
          throw new ProblemError('invalid_request');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            query.revisionId
              ? readKnowledgeHistoricalOutline(
                  deps,
                  accountId,
                  notebookId,
                  query.revisionId,
                  knowledgeOutlinePageInput(query),
                  { actor, deadline: job.deadline },
                )
              : readKnowledgeOutline(deps, accountId, notebookId, knowledgeOutlinePageInput(query), {
                  actor,
                  deadline: job.deadline,
                }),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/knowledge/documents/:id',
      {
        params: idParams(),
        query: strictContentSchema(KnowledgeExactReadQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgePublicDocumentSchema()), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.public_read',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          'x-resource-types': ['semantic.subject'],
          security: readSecurity,
        },
      },
      async ({ params: { id }, query, actor, admission, job, session, set }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgePublicDocument(deps, id, query, { actor, deadline: job.deadline }),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/documents/:documentId',
      {
        params: privateParams(),
        query: strictContentSchema(KnowledgeExactReadQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgePrivateDocumentSchema()), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.private_read',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId, documentId }, query, actor, admission, job, session, set }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgePrivateDocument(
              deps,
              accountId,
              notebookId,
              documentId,
              { actor, deadline: job.deadline },
              query.revisionId,
            ),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/documents/:documentId/publication-preview',
      {
        params: privateParams(),
        query: strictContentSchema(KnowledgePublicationPreviewQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgePublicationPreviewSchema()), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.publication_preview',
          'x-exposure': 'public',
          'x-action': 'account:update',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId, documentId }, query, actor, admission, job, session, set }) => {
        requireAccount(actor);
        set.headers['cache-control'] = 'private, no-store';
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgePublicationPreview(
              deps,
              accountId,
              notebookId,
              documentId,
              { ...query, expectedPublicationId: query.expectedPublicationId ?? null },
              { actor, deadline: job.deadline },
            ),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/documents/:documentId/backlinks',
      {
        params: privateParams(),
        query: strictContentSchema(KnowledgeBacklinksQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeBacklinksSchema()), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.backlinks',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId, documentId }, query, actor, admission, job, session, set }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgeBacklinks(
              deps,
              accountId,
              notebookId,
              documentId,
              {
                ...knowledgePageInput(query),
                ...(query.revisionId === undefined ? {} : { revisionId: query.revisionId }),
                ...(query.scope === undefined ? {} : { scope: query.scope }),
                ...(query.sourceNotebookId === undefined ? {} : { sourceNotebookId: query.sourceNotebookId }),
              },
              { actor, deadline: job.deadline },
            ),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/documents/:documentId/history',
      {
        params: privateParams(),
        query: strictContentSchema(KnowledgePageQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeDocumentHistorySchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.history',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId, documentId }, query, actor, admission, job, session, set }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgeDocumentHistory(deps, accountId, notebookId, documentId, knowledgePageInput(query), {
              actor,
              deadline: job.deadline,
            }),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/documents/:documentId/compare',
      {
        params: privateParams(),
        query: strictContentSchema(KnowledgeDocumentCompareQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeDocumentCompareSchema()), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.compare',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params: { accountId, notebookId, documentId }, query, actor, admission, job, session, set }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readKnowledgeDocumentCompare(
              deps,
              accountId,
              notebookId,
              documentId,
              [query.leftRevisionId, query.rightRevisionId],
              { actor, deadline: job.deadline },
            ),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/knowledge/documents/:id/export',
      {
        params: idParams(),
        query: strictContentSchema(KnowledgePublicExportQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeExportSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.public_export',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          'x-resource-types': ['semantic.subject'],
          security: readSecurity,
        },
      },
      async ({ params: { id }, query, actor, admission, job, session }) => {
        const { revisionId, expectedPublicationId, expectedProjectionSha256 } = query;
        const pin =
          expectedPublicationId && expectedProjectionSha256 && revisionId
            ? { revisionId, expectedPublicationId, expectedProjectionSha256 }
            : undefined;
        if ((expectedPublicationId || expectedProjectionSha256) && !pin) throw new ProblemError('invalid_request');
        const address = { representation: 'public' as const, documentId: id };
        const source = pin ? { ...address, ...pin } : revisionId ? { ...address, revisionId } : address;
        const result = await operation(() =>
          admission.run('normal', job, () => exportKnowledgeDocument(deps, source, { actor, deadline: job.deadline })),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return new Response(serializeKnowledgeExport(result.value), {
          headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' },
        });
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/documents/:documentId/export',
      {
        params: privateParams(),
        query: strictContentSchema(KnowledgeOwnerExportQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeExportSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.own_export',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: writeSecurity,
        },
      },
      async ({ params, query, actor, admission, job, session }) => {
        const result = await operation(() =>
          admission.run('normal', job, () =>
            exportKnowledgeDocument(
              deps,
              { representation: 'authoring', ...params, revisionId: query.revisionId },
              { actor, deadline: job.deadline },
            ),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return new Response(serializeKnowledgeExport(result.value), {
          headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' },
        });
      },
    )
    .post(
      customMethod('/v1/knowledge/notebooks/:id/documents', 'restorePreview'),
      {
        params: idParams(),
        body: strictContentSchema(KnowledgeDocumentRestorePreviewInputSchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeDocumentRestorePreviewSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          ...portabilityDetail('knowledge_document.restore_preview', false, KNOWLEDGE_RESTORE_DOCUMENT_BYTE_LIMIT),
          'x-read-only': true,
        },
      },
      async ({ actor, params: { id }, body, admission, job, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            previewKnowledgeDocumentRestore(deps, id, body.document, { actor, deadline: job.deadline }),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return result.value;
      },
    )
    .post(
      customMethod('/v1/knowledge/notebooks/:id/documents', 'restoreFromExport'),
      {
        params: idParams(),
        headers,
        body: strictContentSchema(KnowledgeDocumentRestoreInputSchema),
        response: {
          201: withHeaders(strictContentSchema(KnowledgeDocumentRestoreReceiptSchema), responseHeaders),
          ...failures(),
        },
        detail: portabilityDetail(
          'knowledge_document.restore_from_export',
          true,
          KNOWLEDGE_RESTORE_DOCUMENT_BYTE_LIMIT,
        ),
      },
      async ({ actor, params: { id }, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            restoreKnowledgeDocument(deps, actor, id, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.status = 201;
        return result.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/knowledge/notebooks/:notebookId/backup',
      {
        params: notebookParams(),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeNotebookBackupSchema), responseHeaders),
          ...failures(),
        },
        detail: portabilityDetail('knowledge_notebook.backup', false),
      },
      async ({ params: { accountId, notebookId }, actor, admission, job, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            backupKnowledgeNotebook(deps, accountId, notebookId, { actor, deadline: job.deadline }),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return new Response(canonicalKnowledgeJson(result.value), {
          headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' },
        });
      },
    )
    .post(
      customMethod('/v1/knowledge/notebooks', 'restorePreview'),
      {
        body: strictContentSchema(KnowledgeNotebookRestorePreviewInputSchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeNotebookRestorePreviewSchema()), responseHeaders),
          ...failures(),
        },
        detail: {
          ...portabilityDetail('knowledge_notebook.restore_preview', false, KNOWLEDGE_BACKUP_BYTE_LIMIT),
          'x-read-only': true,
        },
      },
      async ({ actor, body, admission, job, session }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            previewKnowledgeNotebookRestore(deps, body.backup, { actor, deadline: job.deadline }),
          ),
        );
        for (const anchor of result.anchors) session.record(sessionComponent(anchor));
        return result.value;
      },
    )
    .post(
      customMethod('/v1/knowledge/notebooks', 'restoreFromBackup'),
      {
        headers,
        body: strictContentSchema(KnowledgeNotebookRestoreInputSchema),
        response: {
          201: withHeaders(strictContentSchema(KnowledgeNotebookRestoreReceiptSchema()), responseHeaders),
          ...failures(),
        },
        detail: portabilityDetail('knowledge_notebook.restore_from_backup', true, KNOWLEDGE_BACKUP_BYTE_LIMIT),
      },
      async ({ actor, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            restoreKnowledgeNotebook(deps, actor, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.status = 201;
        return result.value;
      },
    )
    .post(
      customMethod('/v1/knowledge/notebooks/:id/documents', 'copy'),
      {
        params: idParams(),
        headers,
        body: strictContentSchema(KnowledgeCopySchema),
        response: {
          201: withHeaders(strictContentSchema(KnowledgeCommandResponseSchema), responseHeaders),
          ...failures(),
          412: problemSchema('precondition_failed', { reason: t.Optional(t.Literal('source_changed')) }),
        },
        detail: {
          operationId: 'knowledge_document.copy',
          description:
            'Copy one revision. To pin the public disclosure reviewed by the reader, send both expectedPublicationId and expectedProjectionSha256 from the public read. A changed selection requires fresh review. Committed retries return the original receipt.',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { id }, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            copyKnowledgeDocument(deps, actor, id, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.status = 201;
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      '/v1/knowledge/notebooks',
      {
        headers,
        body: strictContentSchema(KnowledgeNotebookCreateSchema),
        response: {
          201: withHeaders(strictContentSchema(KnowledgeCommandResponseSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_notebook.create',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            createKnowledgeNotebook(deps, actor, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.status = 201;
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/knowledge/notebooks/:id', 'rename'),
      {
        params: idParams(),
        headers,
        body: strictContentSchema(KnowledgeNotebookRenameSchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeNotebookRenameReceiptSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_notebook.rename',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { id }, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            renameKnowledgeNotebook(deps, actor, id, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      '/v1/knowledge/notebooks/:id/documents',
      {
        params: idParams(),
        headers,
        body: strictContentSchema(KnowledgeDocumentCreateSchema()),
        response: {
          201: withHeaders(strictContentSchema(KnowledgeCommandResponseSchema), responseHeaders),
          ...failures(),
          412: problemSchema('precondition_failed', { reason: t.Optional(t.Literal('notebook_shared')) }),
        },
        detail: {
          operationId: 'knowledge_document.create',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { id }, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            createKnowledgeDocument(deps, actor, id, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.status = 201;
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/knowledge/notebooks/:id/placements/:placementId', 'move'),
      {
        params: t.Object({ id: KnowledgeIdSchema, placementId: KnowledgeIdSchema }, { additionalProperties: false }),
        headers,
        body: strictContentSchema(KnowledgePlacementMoveSchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeCommandResponseSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_notebook.move_placement',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { id, placementId }, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            moveKnowledgePlacement(deps, actor, id, placementId, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/knowledge/documents/:id/revisions', 'revise'),
      {
        params: idParams(),
        headers,
        body: strictContentSchema(KnowledgeOwnerReviseSchema()),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeCommandResponseSchema), responseHeaders),
          ...failures(),
          412: problemSchema('precondition_failed', { reason: t.Optional(t.Literal('notebook_shared')) }),
        },
        detail: {
          operationId: 'knowledge_document.revise',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { id }, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            reviseKnowledgeDocument(deps, actor, id, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/knowledge/documents/:id/publication', 'select'),
      {
        params: idParams(),
        headers,
        body: strictContentSchema(KnowledgePublicationSchema),
        response: {
          200: withHeaders(strictContentSchema(KnowledgeCommandResponseSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'knowledge_document.select_publication',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: writeSecurity,
        },
      },
      async ({ actor, params: { id }, body, request, admission, job, session, set }) => {
        requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            setKnowledgePublication(deps, actor, id, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    );
}
