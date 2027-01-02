import { PageCommandSchema, PageQuerySchema, PageReceiptSchema, PageResultSchema } from '@rezics/blog';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { createApp } from '../../http/route-metadata.ts';
import { MAX_DOCUMENT_BYTES } from '../document.ts';
import type { KnowledgeDependencies } from '../knowledge-model.ts';
import {
  commandContext,
  failures,
  knowledgeHeaders,
  operation,
  requireAccount,
  writeRate,
  writeSecurity,
} from '../knowledge-routes.ts';
import { KnowledgeIdSchema } from '../knowledge-schemas.ts';
import { strictContentSchema } from '../schema-validation.ts';
import { changePage, readPage } from './index.ts';
import { invalid } from './operation.ts';

// The OpenAPI adapter enumerates object properties for query strings. Project the union's
// parameter names for discovery while the runtime and SDK retain the exact closed branches.
function pageQuery() {
  const wire = strictContentSchema(PageQuerySchema)['~standard'];
  const properties: Record<string, unknown> = {};
  for (const branch of PageQuerySchema.anyOf) Object.assign(properties, branch.properties);
  properties.op = { type: 'string', enum: PageQuerySchema.anyOf.map((branch) => branch.properties.op.const) };
  return {
    '~standard': {
      ...wire,
      jsonSchema: {
        ...wire.jsonSchema,
        input: () => ({ type: 'object', properties, required: ['op'], additionalProperties: false }),
      },
    },
  };
}

export function pageRoutes(app: ReturnType<typeof createApp>, deps: KnowledgeDependencies) {
  const { headers, responseHeaders } = knowledgeHeaders();
  return app
    .get(
      '/v1/pages',
      {
        query: pageQuery(),
        response: { 200: withHeaders(strictContentSchema(PageResultSchema), responseHeaders), ...failures() },
        detail: {
          operationId: 'page.read',
          summary: 'Read a publisher Page, its articles, team workspace or reader activity',
          'x-private-response': true,
          'x-exposure': 'public',
          'x-action': 'page:read',
          security: [{}, { bearerAuth: [] }],
        },
      },
      async ({ actor, query, job, request, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return operation(() => {
          const search = new URL(request.url).searchParams;
          if (new Set(search.keys()).size !== search.size) invalid();
          return admission.run('normal', job, () => readPage(deps, actor, query, job.deadline));
        });
      },
    )
    .post(
      '/v1/accounts/:accountId/pages',
      {
        params: t.Object({ accountId: KnowledgeIdSchema }, { additionalProperties: false }),
        headers,
        body: strictContentSchema(PageCommandSchema),
        response: { 200: withHeaders(strictContentSchema(PageReceiptSchema), responseHeaders), ...failures() },
        detail: {
          operationId: 'page.change',
          summary: 'Manage a Page, publish a revision or participate as the signed-in reader',
          'x-private-response': true,
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-authority-resource-types': ['access.account'],
          'x-account-authority': 'self',
          security: writeSecurity,
          'x-rate-limit': writeRate(),
          'x-body-limit': MAX_DOCUMENT_BYTES + 65_536,
        },
      },
      async ({ actor, params, body, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const account = requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changePage(deps, account, params.accountId, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        return result.value;
      },
    );
}
