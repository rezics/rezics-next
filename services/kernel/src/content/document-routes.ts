import { memoizedValue } from '../memoized.ts';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { SESSION_HEADER } from '@rezics/operations/protocol';
import type { mediaImportRoutes } from './media-import-routes.ts';
import { strictContentSchema } from './schemas.ts';
import { readDocument, type DocumentReadDependencies } from './document-read.ts';
import { publicDocument, PublicDocumentViewSchema } from './document-public.ts';
export { publicDocument, PublicDocumentViewSchema } from './document-public.ts';
export type { PublicDocumentView } from './document-public.ts';

function response() {
  return memoizedValue(response, () =>
    t.Object({ document: PublicDocumentViewSchema() }, { additionalProperties: false }),
  );
}

export function documentRoutes(
  app: ReturnType<typeof mediaImportRoutes>,
  dependencies: DocumentReadDependencies & { clock: () => Date },
) {
  return app
    .onRequest(({ request, set }) => {
      if (/^\/v1\/documents\/[^/]+$/.test(new URL(request.url).pathname))
        set.headers['cache-control'] = 'private, no-store';
    })
    .get(
      '/v1/documents/:id',
      {
        params: t.Object({ id: t.String() }, { additionalProperties: false }),
        query: t.Object({}, { additionalProperties: false }),
        headers: t.Object({ [SESSION_HEADER]: t.Optional(t.String()) }, { additionalProperties: true }),
        response: {
          200: withHeaders(strictContentSchema(response()), {
            [SESSION_HEADER]: t.String(),
            'cache-control': t.String(),
          }),
          400: problemSchema('invalid_request'),
          401: problemSchema('authentication_required', 'invalid_credentials'),
          404: problemSchema('not_found'),
          500: problemSchema('internal_error'),
          503: problemSchema(
            'overloaded',
            'deadline_exceeded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'dependency_unavailable',
          ),
        },
        detail: {
          operationId: 'document.get',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params: { id }, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, async () => {
          const result = await readDocument(dependencies, id, { actor, deadline: job.deadline });
          if (!result) throw new ProblemError('not_found');
          for (const anchor of result.anchors)
            session.record({ partition: anchor.partition.partitionNo, epoch: anchor.epoch, position: anchor.position });
          return { document: publicDocument(result.document) };
        });
      },
    );
}
