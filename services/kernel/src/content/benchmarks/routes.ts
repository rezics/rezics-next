import { benchmarkCommandSchema, benchmarkPageSchema, benchmarkQuerySchema } from '@rezics/document/benchmarks';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { definitionRoutes } from '../../semantic/http/definitions.ts';
import type { KnowledgeDependencies } from '../knowledge-model.ts';
import {
  commandContext,
  failures,
  headers,
  operation,
  requireAccount,
  responseHeaders,
  writeRate,
  writeSecurity,
} from '../knowledge-routes.ts';
import { KnowledgeIdSchema as id } from '../knowledge-schemas.ts';
import { strictContentSchema } from '../schema-validation.ts';
import { changeBenchmark } from './commands.ts';
import { readBenchmarks } from './reads.ts';

export function benchmarkRoutes(app: ReturnType<typeof definitionRoutes>, deps: KnowledgeDependencies) {
  return app
    .get(
      '/v1/benchmarks',
      {
        query: strictContentSchema(benchmarkQuerySchema),
        response: { 200: withHeaders(strictContentSchema(benchmarkPageSchema), responseHeaders), ...failures() },
        detail: {
          operationId: 'benchmark.read',
          'x-private-response': true,
          'x-exposure': 'public',
          'x-action': 'subject:read',
          'x-resource-types': ['semantic.subject'],
          security: [{}, { bearerAuth: [] }],
        },
      },
      async ({ actor, query, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return operation(() => admission.run('normal', job, () => readBenchmarks(deps, actor, query, job.deadline)));
      },
    )
    .post(
      '/v1/accounts/:accountId/benchmarks',
      {
        params: t.Object({ accountId: id }, { additionalProperties: false }),
        headers,
        body: strictContentSchema(benchmarkCommandSchema),
        response: {
          200: withHeaders(strictContentSchema(t.Object({ id }, { additionalProperties: false })), responseHeaders),
          ...failures(),
        },
        detail: {
          operationId: 'benchmark.change',
          'x-private-response': true,
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-authority-resource-types': ['access.account'],
          'x-account-authority': 'self',
          security: writeSecurity,
          'x-rate-limit': writeRate(),
          'x-body-limit': 1048576,
        },
      },
      async ({ actor, params, body, job, request, admission, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const account = requireAccount(actor);
        const result = await operation(() =>
          admission.run('normal', job, () =>
            changeBenchmark(deps, account, params.accountId, body, commandContext(request, job.deadline)),
          ),
        );
        session.record(result);
        return result.value;
      },
    );
}
