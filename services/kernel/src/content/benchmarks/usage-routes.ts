import { t } from 'elysia';
import { problemSchema } from '../../http/problem-schema.ts';
import { customMethod, type createApp } from '../../http/route-metadata.ts';
import { GLOBAL_CONTEXT_RESOURCE as PLATFORM_RESOURCE } from '../../semantic/contract/global-context.ts';
import type { KnowledgeDependencies } from '../knowledge-model.ts';
import {
  commandContext,
  knowledgeHeaders,
  knowledgeResponse,
  operation,
  requireAccount,
  sessionComponent,
  writeRate,
  writeSecurity,
} from '../knowledge-routes.ts';
import { KnowledgeIdSchema as id } from '../knowledge-schemas.ts';
import { strictContentSchema } from '../schema-validation.ts';
import { accountUsage, reconcileUsage, reviewAction, reviewUsage } from './usage-review.ts';
import { benchmarkUsageSchemas } from './usage-schemas.ts';

const closed = { additionalProperties: false } as const;
export function benchmarkUsageRoutes(app: ReturnType<typeof createApp>, deps: KnowledgeDependencies) {
  const { resolution, reviewDecision, reviewPage, reviewQuery, usagePage, usageQuery } = benchmarkUsageSchemas();
  const privateResponse = { 'x-private-response': true, 'x-exposure': 'public', security: writeSecurity };
  const operator = {
    ...privateResponse,
    'x-action': reviewAction,
    'x-authority-resource-types': ['semantic.context'],
    'x-authority-resource-id': PLATFORM_RESOURCE.id,
  };
  return app
    .get(
      '/v1/accounts/:accountId/benchmarks/usage',
      {
        params: t.Object({ accountId: id }, closed),
        query: strictContentSchema(usageQuery),
        response: knowledgeResponse(usagePage),
        detail: {
          ...privateResponse,
          operationId: 'benchmark.usage',
          'x-action': 'account:read',
          'x-authority-resource-types': ['access.account'],
          'x-account-authority': 'self',
        },
      },
      async ({ actor, params, query, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const account = requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () => accountUsage(deps, account, params.accountId, job.deadline, query.before)),
        );
        session.record(sessionComponent(result.anchor));
        return result.value;
      },
    )
    .get(
      '/v1/benchmarks/usage',
      {
        query: strictContentSchema(reviewQuery),
        response: knowledgeResponse(reviewPage),
        detail: { ...operator, operationId: 'benchmark.review_usage' },
      },
      async ({ actor, query, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const account = requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () => reviewUsage(deps, account, job.deadline, query)),
        );
        session.record(sessionComponent(result.anchor));
        return result.value;
      },
    )
    .post(
      customMethod('/v1/benchmarks/usage/:id', 'reconcile'),
      {
        headers: knowledgeHeaders().headers,
        params: t.Object({ id }, closed),
        body: strictContentSchema(reviewDecision),
        response: { ...knowledgeResponse(resolution), 409: problemSchema('conflict') },
        detail: {
          ...operator,
          operationId: 'benchmark.reconcile',
          'x-rate-limit': writeRate(),
          'x-body-limit': 1024,
        },
      },
      async ({ actor, params, body, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const account = requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            reconcileUsage(deps, account, { ...body, id: params.id }, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        return result.value;
      },
    );
}
