import { LIBRARY_CONTINUE_PROGRESS, type OperationCatalogue } from '@rezics/operations';
import { t } from 'elysia';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { bindOperation, type createApp } from '../http/route-metadata.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { admitGroup } from './access-port.ts';
import { listCompletions, type CompletionDependencies } from './completions.ts';

const closed = { additionalProperties: false } as const;
const checkpoint = t.String({ minLength: 1, maxLength: 1024, pattern: '^[A-Za-z0-9_-]+$' });

export function completionRoutes(
  app: ReturnType<typeof createApp>,
  deps: CompletionDependencies & { operations: OperationCatalogue },
) {
  const operation = bindOperation(
    deps.operations,
    'library_completion.list',
    'GET',
    {
      query: {
        reference: 'library.completion.query',
        schema: t.Object(
          {
            checkpoint: t.Optional(checkpoint),
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: 20, multipleOf: 1, default: 20 })),
          },
          closed,
        ),
      },
      response: {
        reference: 'library.completion.page',
        schema: {
          200: t.Object(
            {
              completions: t.Array(
                t.Object(
                  {
                    kind: t.Union([t.Literal('entry'), t.Literal('session')]),
                    subjectId: t.String({ format: 'uuid' }),
                    subjectType: t.String({ minLength: 1 }),
                    position: t.String({ pattern: '^[1-9][0-9]{0,18}$' }),
                  },
                  closed,
                ),
                { maxItems: 20 },
              ),
              unavailable: t.Integer({ minimum: 0, maximum: 20 }),
              checkpoint,
              replay: checkpoint,
              end: t.Boolean(),
            },
            closed,
          ),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          401: problemSchema('authentication_required', 'invalid_credentials'),
          403: problemSchema('forbidden', 'platform_closed'),
          409: problemSchema('stale_cursor', 'conflict'),
          503: problemSchema(
            'semantic_not_ready',
            'dependency_unavailable',
            'overloaded',
            'partition_unavailable',
            'transaction_retry_exhausted',
            'deadline_exceeded',
          ),
        },
      },
    },
    (schemas, detail) => ({
      query: schemas.query.schema,
      response: schemas.response.schema,
      detail,
    }),
  );
  const requiredActions = operation.options.detail['x-required-actions'];
  if (
    !requiredActions?.includes(LIBRARY_CONTINUE_PROGRESS.clientAction) ||
    !operation.options.detail['x-required-exposures']?.includes(`gate:${LIBRARY_CONTINUE_PROGRESS.group}`)
  )
    throw new Error('library_completion.list requires progress admission');
  return app.get(
    '/v1/libraryCompletions',
    {
      ...operation.options,
      transform: ({ request, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        set.headers['vary'] = 'Authorization';
        const params = new URL(request.url).searchParams;
        for (const name of params.keys())
          if ((name !== 'limit' && name !== 'checkpoint') || params.getAll(name).length > 1)
            throw new ProblemError('invalid_request');
      },
    },
    async ({ actor, query, admission, job }) => {
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      if (!requiredActions.every((action) => actor.scopes.includes(action)))
        throw new ProblemError('forbidden', {
          headers: { 'www-authenticate': 'Bearer error="insufficient_scope"' },
        });
      return admission.run('normal', job, async () => {
        await admitGroup({ ...deps, actor, ...LIBRARY_CONTINUE_PROGRESS, deadline: job.deadline });
        return listCompletions(deps, actor, query, job.deadline);
      });
    },
  );
}
