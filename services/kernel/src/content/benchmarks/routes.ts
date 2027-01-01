import { benchmarkCommandSchema, benchmarkPageSchema, benchmarkQuerySchema } from '@rezics/document/benchmarks';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { createApp } from '../../http/route-metadata.ts';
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
import { KnowledgeIdSchema as id } from '../knowledge-schemas.ts';
import { strictContentSchema } from '../schema-validation.ts';
import { changeBenchmarkReport } from '../benchmark-reports/commands.ts';
import { readBenchmarkReports } from '../benchmark-reports/reads.ts';
import { invalid } from '../benchmark-shared/model.ts';
import { changeBenchmarkTask } from './commands.ts';
import { readBenchmarkTasks } from './reads.ts';
import { benchmarkUsageRoutes } from './usage-routes.ts';

export function benchmarkRoutes(app: ReturnType<typeof createApp>, deps: KnowledgeDependencies) {
  const { headers, responseHeaders } = knowledgeHeaders();
  return benchmarkUsageRoutes(app, deps)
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
        return operation(() =>
          admission.run('normal', job, async () => {
            const { view, ...filter } = query;
            if (view === 'reports') {
              const page = await readBenchmarkReports(deps, actor, filter, job.deadline);
              return { ...page, items: [], providers: [] };
            }
            if (filter.against || filter.mine) invalid();
            return readBenchmarkTasks(deps, actor, filter, job.deadline);
          }),
        );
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
          admission.run('normal', job, () => {
            const context = commandContext(request, job.deadline);
            return body.kind === 'report' || body.kind === 'withdrawReport'
              ? changeBenchmarkReport(deps, account, params.accountId, body, context)
              : changeBenchmarkTask(deps, account, params.accountId, body, context);
          }),
        );
        session.record(result);
        return result.value;
      },
    );
}
