import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit } from '../http/route-metadata.ts';
import { routeOf } from '../route/route.ts';
import { DocumentTooLargeError, InvalidDocumentError, MAX_DOCUMENT_BYTES } from './document.ts';
import { commandContext, failures, headers, operation, responseHeaders } from './hosted-chapter-http.ts';
import type { hostedChapterLanguageRoutes } from './hosted-chapter-language-routes.ts';
import type { HostedCommandDependencies } from './hosted-chapters-commands.ts';
import { HostedDocumentTargetSchema } from './hosted-chapters-schemas.ts';
import {
  createManuscriptBook,
  createManuscriptDocument,
  reviseManuscriptDocument,
  setManuscriptVisibility,
} from './manuscript-commands.ts';
import { listManuscriptPage, readManuscriptDocument } from './manuscript-reads.ts';
import {
  ManuscriptCatalogueParams,
  ManuscriptDocumentParams,
  ManuscriptInputSchema,
  ManuscriptPageQuerySchema,
  ManuscriptPageSchema,
  ManuscriptSelectionSchema,
  ManuscriptViewSchema,
  ManuscriptVisibilitySchema,
} from './manuscript-schemas.ts';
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
const writeDetail = { ...privateDetail, 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) };
const documentWrite = { ...writeDetail, 'x-body-limit': MAX_DOCUMENT_BYTES + 65_536 };
const conditionalHeaders = t.Object({ ...headers.properties, 'if-match': t.String() }, { additionalProperties: true });

function expectedRevision(request: Request) {
  const value = request.headers.get('if-match');
  if (!value || value[0] !== '"' || value.at(-1) !== '"' || routeOf(value.slice(1, -1)) === null)
    throw new ProblemError('invalid_request');
  return value.slice(1, -1);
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
  const noQuery = strictContentSchema(t.Object({}, { additionalProperties: false }));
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
    .post(
      '/v1/manuscripts',
      {
        headers,
        query: noQuery,
        body: document,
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
        body: document,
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
      async ({ actor, params: { catalogueId, documentId }, query, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readManuscriptDocument(deps, catalogueId, documentId, query.revisionId, { actor, deadline: job.deadline }),
          ),
        );
        session.record(sessionPosition(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        if (query.revisionId === undefined) set.headers.etag = JSON.stringify(result.value.headRevisionId);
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
      async ({ actor, params: { catalogueId }, query, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            listManuscriptPage(deps, catalogueId, undefined, pageInput(query), { actor, deadline: job.deadline }),
          ),
        );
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
      async ({ actor, params: { catalogueId, documentId }, query, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            listManuscriptPage(deps, catalogueId, documentId, pageInput(query), { actor, deadline: job.deadline }),
          ),
        );
        session.record(sessionPosition(result.anchor));
        set.headers['cache-control'] = 'private, no-store';
        return { ...result.value, items: [...result.value.items] };
      },
    );
}
