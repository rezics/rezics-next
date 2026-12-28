import { t } from 'elysia';
import type { Pool } from 'pg';
import { LIBRARY_CONTINUE_PROGRESS, type OperationCatalogue } from '@rezics/operations';
import { admitGroup } from './access-port.ts';
import type { KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { bindOperation } from '../http/operation-adapter.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import type { Access } from '../request/access.ts';
import type { createApp } from '../http/route-metadata.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { continuePageSchema, createContinuePageAdapter, type DisclosedContinuePage } from './adapters/continue-page.ts';
import type { SearchService } from '../search/service-scope.ts';
import { languageRanges } from '../semantic/language.ts';
import { continuePreparingClass } from './continue-position.ts';

const closed = { additionalProperties: false } as const;

/** Pure Continue transport, using the same native owner/source runtime as common Collections. */
export function continueRoutes(
  app: ReturnType<typeof createApp>,
  deps: {
    pool: Pool;
    access: () => Access;
    clock: KernelClock;
    tokens: KeyRing;
    routeKey?: Uint8Array;
    search?: SearchService;
    operations: OperationCatalogue;
  },
) {
  const { operations, ...runtimeDependencies } = deps;
  const ContinuePreparing = continuePreparingClass();
  let reads: ReturnType<typeof createContinuePageAdapter> | undefined;
  const operation = bindOperation(
    operations,
    'library_continue.list',
    'GET',
    {
      query: {
        reference: 'library.continue.query',
        schema: t.Object(
          {
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1, default: 20 })),
            cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
            view: t.Optional(t.Union([t.Literal('BASIC'), t.Literal('FULL')])),
            realmId: t.Optional(t.String({ format: 'uuid' })),
          },
          closed,
        ),
      },
      response: {
        reference: 'library.continue.page',
        schema: {
          200: t.Unsafe<DisclosedContinuePage>(continuePageSchema()),
          202: t.Object({ preparing: t.Literal(true) }, closed),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          401: problemSchema('authentication_required', 'invalid_credentials'),
          403: problemSchema('forbidden', 'platform_closed'),
          409: problemSchema('stale_cursor'),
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
      detail: {
        ...detail,
        responses: {
          202: {
            description: 'Continue needs another bounded pass before it can return a page.',
            headers: {
              'X-Rezics-Continue-Cursor': {
                description: 'Repeat the same private read with this opaque position as cursor.',
                schema: { type: 'string' as const, minLength: 1, maxLength: 4096 },
              },
              'Retry-After': {
                description: 'Wait at least this many seconds before continuing.',
                schema: { type: 'integer' as const, minimum: 1 },
              },
            },
          },
        },
      },
    }),
  );
  const requiredActions = operation.options.detail['x-required-actions'];
  if (
    !requiredActions?.includes(LIBRARY_CONTINUE_PROGRESS.clientAction) ||
    !operation.options.detail['x-required-exposures']?.includes(`gate:${LIBRARY_CONTINUE_PROGRESS.group}`)
  )
    throw new Error('library_continue.list requires progress admission');
  const routePath = '/v1/libraryContinue';
  return app.get(
    routePath,
    {
      ...operation.options,
      transform: ({ request, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        set.headers['vary'] = 'Authorization, Accept-Language';
        // Check the original URL before query coercion can discard unknown fields.
        for (const name of new URL(request.url).searchParams.keys())
          if (name !== 'limit' && name !== 'cursor' && name !== 'view' && name !== 'realmId')
            throw new ProblemError('invalid_request');
        if (new URL(request.url).searchParams.getAll('realmId').length > 1) throw new ProblemError('invalid_request');
      },
    },
    async ({ actor, query, admission, job, request, set }) => {
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      if (!requiredActions.every((action) => actor.scopes.includes(action)))
        throw new ProblemError('forbidden', {
          headers: { 'www-authenticate': 'Bearer error="insufficient_scope"' },
        });
      return admission.run('normal', job, async () => {
        await admitGroup({
          ...runtimeDependencies,
          actor,
          ...LIBRARY_CONTINUE_PROGRESS,
          deadline: job.deadline,
        });
        reads ??= createContinuePageAdapter({ ...runtimeDependencies, access: runtimeDependencies.access() });
        try {
          return await reads.list(
            actor,
            query,
            job.deadline,
            query.view === 'FULL' ? languageRanges(request.headers.get('accept-language')) : [],
          );
        } catch (error) {
          if (!(error instanceof ContinuePreparing)) throw error;
          set.status = 202;
          set.headers['retry-after'] = '1';
          set.headers['x-rezics-continue-cursor'] = error.position;
          return { preparing: true as const };
        }
      });
    },
  );
}
