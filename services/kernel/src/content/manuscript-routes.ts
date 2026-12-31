import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { ApprovalIdentityDeniedError } from '../access/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit } from '../http/route-metadata.ts';
import type { AccountActor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { verifiedBearerExpiry } from './access-port.ts';
import { DocumentTooLargeError, InvalidDocumentError, MAX_DOCUMENT_BYTES } from './document.ts';
import { commandContext, failures, hostedHeaders, operation, params, readDetail } from './hosted-chapter-http.ts';
import type { hostedChapterLanguageRoutes } from './hosted-chapter-language-routes.ts';
import type { HostedCommandDependencies } from './hosted-chapters-commands.ts';
import { HostedDocumentTargetSchema } from './hosted-chapters-schemas.ts';
import {
  createManuscriptBook,
  createManuscriptDocument,
  reviseManuscriptDocument,
  setManuscriptVisibility,
} from './manuscript-commands.ts';
import { findOpenings, readDiscovery, setDiscovery } from './manuscript-discovery.ts';
import { readPublicManuscriptOpening } from './manuscript-disclosure.ts';
import { listManuscriptPage, readManuscriptDocument, reviewManuscriptDocument } from './manuscript-reads.ts';
import { manuscriptSchemas } from './manuscript-schemas.ts';
import { readManuscriptOrder, readManuscriptTitle, writeManuscriptEdit } from './manuscript-editor.ts';
import { InvalidMediaClaimError, MediaUnavailableError } from './media.ts';
import type { AnchoredPosition } from './model.ts';
import { strictContentSchema } from './schema-validation.ts';

const privateDetail = {
  'x-exposure': 'public',
  'x-action': 'manuscript:revise',
  'x-resource-types': ['content.manuscript'],
  'x-private-response': true,
  security: [{ bearerAuth: [] }],
};

function manuscriptWriteOptions() {
  return memoizedValue(manuscriptWriteOptions, () => {
    const { headers } = hostedHeaders();
    const writeDetail = { ...privateDetail, 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) };
    const documentWrite = { ...writeDetail, 'x-body-limit': MAX_DOCUMENT_BYTES + 65_536 };
    const conditionalHeaders = t.Object(
      { ...headers.properties, 'if-match': t.String() },
      { additionalProperties: true },
    );
    return { writeDetail, documentWrite, conditionalHeaders };
  });
}

function expectedRevision(request: Request) {
  const value = request.headers.get('if-match');
  if (!value || value[0] !== '"' || value.at(-1) !== '"' || routeOf(value.slice(1, -1)) === null)
    throw new ProblemError('invalid_request');
  return value.slice(1, -1);
}

function retainAuthorRequest(deps: HostedCommandDependencies, request: Request, actor: AccountActor, deadline: number) {
  // Scalar query parsing keeps only the last value. An exact selection must be unambiguous.
  const search = new URL(request.url).searchParams;
  for (const key of ['revisionId', 'view', 'compareRevisionId', 'cursor', 'limit', 'focus'])
    if (search.getAll(key).length > 1) throw new ProblemError('invalid_request');

  const authorization = request.headers.get('authorization');
  return () => {
    if (!authorization || request.headers.get('authorization') !== authorization) throw new ProblemError('not_found');
    try {
      verifiedBearerExpiry(deps.access, actor, { pool: deps.pool, deadline });
    } catch (error) {
      if (error instanceof ApprovalIdentityDeniedError) throw new ProblemError('not_found');
      throw error;
    }
  };
}

function pageInput({ limit, cursor }: { limit?: string; cursor?: string }) {
  return {
    ...(limit === undefined ? {} : { limit: Number(limit) }),
    ...(cursor === undefined ? {} : { cursor }),
  };
}

function sessionPosition(anchor: AnchoredPosition) {
  return { partition: anchor.partition.partitionNo, epoch: anchor.epoch, position: anchor.position };
}

async function write<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await operation(run);
  } catch (error) {
    if (error instanceof InvalidDocumentError || error instanceof InvalidMediaClaimError)
      throw new ProblemError('invalid_request');
    if (error instanceof MediaUnavailableError) throw new ProblemError('media_unavailable');
    if (error instanceof DocumentTooLargeError) throw new ProblemError('content_too_large');
    throw error;
  }
}

export function manuscriptRoutes(app: ReturnType<typeof hostedChapterLanguageRoutes>, deps: HostedCommandDependencies) {
  const { headers, responseHeaders } = hostedHeaders();
  const {
    ManuscriptCatalogueParams,
    ManuscriptDiscoveryChoiceSchema,
    ManuscriptDiscoverySchema,
    OpeningLookupQuerySchema,
    OpeningLookupPageSchema,
    ManuscriptDocumentParams,
    ManuscriptBookSchema,
    ManuscriptInputSchema,
    ManuscriptPageQuerySchema,
    ManuscriptPageSchema,
    ManuscriptSelectionSchema,
    ManuscriptViewSchema,
    ManuscriptVisibilitySchema,
    ManuscriptRevisionSchema,
    ManuscriptTitleSchema,
    ManuscriptTitleViewSchema,
    ManuscriptEditorSchema,
    ManuscriptOrderQuerySchema,
    ManuscriptOrderSchema,
    ManuscriptOrderViewSchema,
    ManuscriptOrderEditorViewSchema,
    ManuscriptTitleEditorViewSchema,
    ManuscriptEditReceiptSchema,
    PublicManuscriptOpeningSchema,
  } = manuscriptSchemas();
  const { writeDetail, documentWrite, conditionalHeaders } = manuscriptWriteOptions();
  const noQuery = strictContentSchema(t.Object({}, { additionalProperties: false }));
  const orderQuery = strictContentSchema(ManuscriptOrderQuerySchema);
  const document = strictContentSchema(ManuscriptInputSchema);
  const receipt = withHeaders(strictContentSchema(HostedDocumentTargetSchema), responseHeaders);
  const writeFailures = {
    ...failures(),
    409: problemSchema('media_unavailable'),
    410: problemSchema('command_result_erased'),
  };
  const pageQuery = strictContentSchema(ManuscriptPageQuerySchema);
  const page = withHeaders(strictContentSchema(ManuscriptPageSchema), responseHeaders);
  return app
    .get(
      '/v1/manuscripts/:catalogueId/discovery',
      {
        params: ManuscriptCatalogueParams,
        query: noQuery,
        response: {
          200: withHeaders(strictContentSchema(ManuscriptDiscoverySchema), { ...responseHeaders, etag: t.String() }),
          ...failures(),
        },
        detail: { ...privateDetail, operationId: 'manuscript.get_discovery' },
      },
      async ({ actor, params: { catalogueId }, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const retain = retainAuthorRequest(deps, request, actor, job.deadline);
        const result = await operation(() =>
          admission.run('normal', job, () => readDiscovery(deps, actor, catalogueId, job.deadline)),
        );
        retain();
        session.record(sessionPosition(result.anchor));
        set.headers.etag = result.value.etag;
        return result.value.data;
      },
    )
    .put(
      '/v1/manuscripts/:catalogueId/discovery',
      {
        params: ManuscriptCatalogueParams,
        headers: conditionalHeaders,
        query: noQuery,
        body: strictContentSchema(ManuscriptDiscoveryChoiceSchema),
        response: {
          200: withHeaders(strictContentSchema(ManuscriptCatalogueParams), responseHeaders),
          ...writeFailures,
        },
        detail: { ...writeDetail, operationId: 'manuscript.set_discovery' },
      },
      async ({ actor, params: { catalogueId }, body, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await write(() =>
          admission.run('normal', job, () =>
            setDiscovery(
              deps,
              actor,
              catalogueId,
              request.headers.get('if-match') ?? '',
              body,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return result.value;
      },
    )
    .get(
      '/v1/hostedCatalogues/openings',
      {
        query: strictContentSchema(OpeningLookupQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(OpeningLookupPageSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          'x-exposure': 'public',
          'x-resource-types': ['content.manuscript'],
          'x-action': 'manuscript:read',
          'x-private-response': true,
          'x-rate-limit': defineRateLimit({ family: 'search', units: 1 }),
          security: readDetail.security,
          operationId: 'hosted_catalogue.find_openings',
        },
      },
      async ({ actor, query, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const search = new URL(request.url).searchParams;
        if (search.getAll('title').length !== 1 || search.getAll('cursor').length > 1)
          throw new ProblemError('invalid_request');
        const result = await operation(() =>
          admission.run('normal', job, () => findOpenings(deps, query, { actor, deadline: job.deadline })),
        );
        for (const anchor of result.anchors) session.record(sessionPosition(anchor));
        return result.value;
      },
    )
    .get(
      '/v1/manuscripts/:catalogueId/title-editor',
      {
        params: ManuscriptCatalogueParams,
        query: noQuery,
        response: {
          200: withHeaders(strictContentSchema(ManuscriptTitleEditorViewSchema), {
            ...responseHeaders,
            etag: t.String(),
          }),
          ...failures(),
        },
        detail: {
          ...privateDetail,
          'x-action': 'manuscript:manage_editors',
          operationId: 'manuscript.get_title_editor',
        },
      },
      async ({ actor, params: { catalogueId }, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const retain = retainAuthorRequest(deps, request, actor, job.deadline);
        const result = await operation(() =>
          admission.run('normal', job, () => readManuscriptTitle(deps, actor, catalogueId, job.deadline, true)),
        );
        retain();
        session.record(sessionPosition(result.anchor));
        set.headers.etag = result.etag;
        return { catalogueId, title: result.title, recipient: result.recipient };
      },
    )
    .put(
      '/v1/manuscripts/:catalogueId/title-editor',
      {
        params: ManuscriptCatalogueParams,
        headers: conditionalHeaders,
        query: noQuery,
        body: strictContentSchema(ManuscriptEditorSchema),
        response: {
          200: withHeaders(strictContentSchema(ManuscriptCatalogueParams), responseHeaders),
          ...writeFailures,
        },
        detail: { ...writeDetail, 'x-action': 'manuscript:manage_editors', operationId: 'manuscript.set_title_editor' },
      },
      async ({ actor, params: { catalogueId }, body, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await write(() =>
          admission.run('normal', job, () =>
            writeManuscriptEdit(
              deps,
              actor,
              catalogueId,
              request.headers.get('if-match') ?? '',
              'title',
              body,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { catalogueId };
      },
    )
    .get(
      '/v1/manuscripts/:catalogueId/title',
      {
        params: ManuscriptCatalogueParams,
        query: noQuery,
        response: {
          200: withHeaders(strictContentSchema(ManuscriptTitleViewSchema), { ...responseHeaders, etag: t.String() }),
          ...failures(),
        },
        detail: { ...privateDetail, 'x-action': 'manuscript:edit_title', operationId: 'manuscript.get_title' },
      },
      async ({ actor, params: { catalogueId }, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const retain = retainAuthorRequest(deps, request, actor, job.deadline);
        const result = await operation(() =>
          admission.run('normal', job, () => readManuscriptTitle(deps, actor, catalogueId, job.deadline, false)),
        );
        retain();
        session.record(sessionPosition(result.anchor));
        set.headers.etag = result.etag;
        return { catalogueId, title: result.title };
      },
    )
    .put(
      '/v1/manuscripts/:catalogueId/title',
      {
        params: ManuscriptCatalogueParams,
        headers: conditionalHeaders,
        query: noQuery,
        body: strictContentSchema(ManuscriptTitleSchema),
        response: {
          200: withHeaders(strictContentSchema(ManuscriptEditReceiptSchema), responseHeaders),
          ...writeFailures,
        },
        detail: { ...writeDetail, 'x-action': 'manuscript:edit_title', operationId: 'manuscript.edit_title' },
      },
      async ({ actor, params: { catalogueId }, body, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await write(() =>
          admission.run('normal', job, () =>
            writeManuscriptEdit(
              deps,
              actor,
              catalogueId,
              request.headers.get('if-match') ?? '',
              'title',
              body,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { catalogueId, revisionId: result.value.revisionId! };
      },
    )
    .get(
      '/v1/manuscripts/:catalogueId/order-editor',
      {
        params: ManuscriptCatalogueParams,
        query: orderQuery,
        response: {
          200: withHeaders(strictContentSchema(ManuscriptOrderEditorViewSchema), {
            ...responseHeaders,
            etag: t.String(),
          }),
          ...failures(),
        },
        detail: {
          ...privateDetail,
          'x-action': 'manuscript:manage_editors',
          operationId: 'manuscript.get_order_editor',
        },
      },
      async ({ actor, params: { catalogueId }, query, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const retain = retainAuthorRequest(deps, request, actor, job.deadline);
        const result = await operation(() =>
          admission.run('normal', job, () => readManuscriptOrder(deps, actor, catalogueId, job.deadline, true, query)),
        );
        retain();
        session.record(sessionPosition(result.anchor));
        set.headers.etag = result.etag;
        return { ...result.page, recipient: result.recipient };
      },
    )
    .put(
      '/v1/manuscripts/:catalogueId/order-editor',
      {
        params: ManuscriptCatalogueParams,
        headers: conditionalHeaders,
        query: noQuery,
        body: strictContentSchema(ManuscriptEditorSchema),
        response: {
          200: withHeaders(strictContentSchema(ManuscriptCatalogueParams), responseHeaders),
          ...writeFailures,
        },
        detail: { ...writeDetail, 'x-action': 'manuscript:manage_editors', operationId: 'manuscript.set_order_editor' },
      },
      async ({ actor, params: { catalogueId }, body, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await write(() =>
          admission.run('normal', job, () =>
            writeManuscriptEdit(
              deps,
              actor,
              catalogueId,
              request.headers.get('if-match') ?? '',
              'order',
              body,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { catalogueId };
      },
    )
    .get(
      '/v1/manuscripts/:catalogueId/order',
      {
        params: ManuscriptCatalogueParams,
        query: orderQuery,
        response: {
          200: withHeaders(strictContentSchema(ManuscriptOrderViewSchema), { ...responseHeaders, etag: t.String() }),
          ...failures(),
        },
        detail: { ...privateDetail, 'x-action': 'manuscript:reorder_chapters', operationId: 'manuscript.get_order' },
      },
      async ({ actor, params: { catalogueId }, query, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const retain = retainAuthorRequest(deps, request, actor, job.deadline);
        const result = await operation(() =>
          admission.run('normal', job, () => readManuscriptOrder(deps, actor, catalogueId, job.deadline, false, query)),
        );
        retain();
        session.record(sessionPosition(result.anchor));
        set.headers.etag = result.etag;
        return result.page;
      },
    )
    .put(
      '/v1/manuscripts/:catalogueId/order',
      {
        params: ManuscriptCatalogueParams,
        headers: conditionalHeaders,
        query: noQuery,
        body: strictContentSchema(ManuscriptOrderSchema),
        response: {
          200: withHeaders(strictContentSchema(ManuscriptEditReceiptSchema), responseHeaders),
          ...writeFailures,
        },
        detail: {
          ...writeDetail,
          'x-action': 'manuscript:reorder_chapters',
          operationId: 'manuscript.reorder_chapters',
        },
      },
      async ({ actor, params: { catalogueId }, body, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await write(() =>
          admission.run('normal', job, () =>
            writeManuscriptEdit(
              deps,
              actor,
              catalogueId,
              request.headers.get('if-match') ?? '',
              'order',
              body,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        return { catalogueId, revisionId: result.value.revisionId! };
      },
    )
    .get(
      '/v1/hostedCatalogues/:id/opening',
      {
        params: params(),
        query: noQuery,
        response: {
          200: withHeaders(strictContentSchema(PublicManuscriptOpeningSchema), responseHeaders),
          ...failures(),
        },
        detail: {
          'x-exposure': 'public',
          'x-resource-types': ['content.manuscript'],
          'x-action': 'manuscript:read',
          'x-private-response': true,
          security: readDetail.security,
          operationId: 'hosted_catalogue.opening',
        },
      },
      async ({ params: { id }, request, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (new URL(request.url).searchParams.size) throw new ProblemError('invalid_request');
        const result = await operation(() =>
          admission.run('normal', job, () => readPublicManuscriptOpening(deps, id, { actor, deadline: job.deadline })),
        );
        session.record(sessionPosition(result.anchor));
        return result.value;
      },
    )
    .post(
      '/v1/manuscripts',
      {
        headers,
        query: noQuery,
        body: strictContentSchema(ManuscriptBookSchema),
        response: { 201: receipt, ...writeFailures },
        detail: {
          ...documentWrite,
          operationId: 'manuscript.create_book',
          'x-action': 'manuscript:create',
          'x-authority-anchor': 'own-account',
          'x-authority-resource-types': ['access.account'],
        },
      },
      async ({ actor, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await write(() =>
          admission.run('normal', job, () =>
            createManuscriptBook(deps, actor, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.status = 201;
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      '/v1/manuscripts/:catalogueId/documents',
      {
        params: ManuscriptCatalogueParams,
        headers,
        query: noQuery,
        body: document,
        response: { 201: receipt, ...writeFailures },
        detail: { ...documentWrite, operationId: 'manuscript.create_document' },
      },
      async ({ actor, params: { catalogueId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await write(() =>
          admission.run('normal', job, () =>
            createManuscriptDocument(deps, actor, catalogueId, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        set.status = 201;
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .put(
      '/v1/manuscripts/:catalogueId/documents/:documentId',
      {
        params: ManuscriptDocumentParams,
        headers: conditionalHeaders,
        query: noQuery,
        body: strictContentSchema(ManuscriptRevisionSchema),
        response: { 200: receipt, ...writeFailures },
        detail: { ...documentWrite, operationId: 'manuscript.revise_document' },
      },
      async ({ actor, params: { catalogueId, documentId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await write(() =>
          admission.run('normal', job, () =>
            reviseManuscriptDocument(
              deps,
              actor,
              catalogueId,
              documentId,
              expectedRevision(request),
              body,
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
      '/v1/manuscripts/:catalogueId/visibility',
      {
        params: ManuscriptCatalogueParams,
        headers: conditionalHeaders,
        query: noQuery,
        body: strictContentSchema(ManuscriptVisibilitySchema),
        response: { 200: receipt, ...writeFailures },
        detail: { ...writeDetail, operationId: 'manuscript.set_visibility' },
      },
      async ({ actor, params: { catalogueId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await write(() =>
          admission.run('normal', job, () =>
            setManuscriptVisibility(
              deps,
              actor,
              catalogueId,
              expectedRevision(request),
              body.visibility,
              commandContext(request, job.deadline),
            ),
          ),
        );
        session.record(result);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .get(
      '/v1/manuscripts/:catalogueId/documents/:documentId',
      {
        params: ManuscriptDocumentParams,
        query: strictContentSchema(ManuscriptSelectionSchema),
        response: {
          200: withHeaders(strictContentSchema(ManuscriptViewSchema), {
            ...responseHeaders,
            etag: t.Optional(t.String()),
          }),
          ...failures(),
        },
        detail: { ...privateDetail, operationId: 'manuscript.get_document' },
      },
      async ({ actor, params: { catalogueId, documentId }, query, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const confirm = retainAuthorRequest(deps, request, actor, job.deadline);
        const { view, revisionId, compareRevisionId } = query;
        const context = { actor, deadline: job.deadline };
        if (view === 'review') {
          if (revisionId === undefined) throw new ProblemError('invalid_request');
          const result = await operation(() =>
            admission.run('normal', job, () =>
              reviewManuscriptDocument(deps, catalogueId, documentId, revisionId, compareRevisionId, context),
            ),
          );
          confirm();
          session.record(sessionPosition(result.anchor));
          set.headers['cache-control'] = 'private, no-store';
          return { items: result.value.map((item) => ({ ...item, subjectIds: [...item.subjectIds] })) };
        }
        if (compareRevisionId !== undefined) throw new ProblemError('invalid_request');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readManuscriptDocument(deps, catalogueId, documentId, revisionId, context),
          ),
        );
        confirm();
        session.record(sessionPosition(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        if (revisionId === undefined) set.headers.etag = JSON.stringify(result.value.headRevisionId);
        return { ...result.value, subjectIds: [...result.value.subjectIds] };
      },
    )
    .get(
      '/v1/manuscripts/:catalogueId/documents',
      {
        params: ManuscriptCatalogueParams,
        query: pageQuery,
        response: { 200: page, ...failures() },
        detail: { ...privateDetail, operationId: 'manuscript.list_documents' },
      },
      async ({ actor, params: { catalogueId }, query, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const confirm = retainAuthorRequest(deps, request, actor, job.deadline);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            listManuscriptPage(deps, catalogueId, undefined, pageInput(query), { actor, deadline: job.deadline }),
          ),
        );
        confirm();
        session.record(sessionPosition(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return { ...result.value, items: [...result.value.items] };
      },
    )
    .get(
      '/v1/manuscripts/:catalogueId/documents/:documentId/revisions',
      {
        params: ManuscriptDocumentParams,
        query: pageQuery,
        response: { 200: page, ...failures() },
        detail: { ...privateDetail, operationId: 'manuscript.list_revisions' },
      },
      async ({ actor, params: { catalogueId, documentId }, query, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const confirm = retainAuthorRequest(deps, request, actor, job.deadline);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            listManuscriptPage(deps, catalogueId, documentId, pageInput(query), { actor, deadline: job.deadline }),
          ),
        );
        confirm();
        session.record(sessionPosition(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return { ...result.value, items: [...result.value.items] };
      },
    );
}
