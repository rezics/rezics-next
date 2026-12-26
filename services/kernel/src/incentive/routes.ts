import { t } from 'elysia';
import type { Pool } from 'pg';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { createApp } from '../http/route-metadata.ts';
import { problemSchema } from '../http/problem.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { routeOf } from '../route/route.ts';
import { readFirstPostProgression, type FirstPostViewPorts } from './receipt-view.ts';

export const contributionProgressGate = 'contribution_progress';
const closed = { additionalProperties: false } as const;
const pendingOrRefused = t.Union([t.Literal('pending'), t.Literal('refused')]);
const units = t.String({ minLength: 1, maxLength: 64, pattern: '^[0-9]+(?:\\.[0-9]+)?$' });
const progressSummary = t.Union([
  t.Object({ admission: t.Literal('closed') }, closed),
  t.Object(
    {
      admission: t.Literal('admitted'),
      progress: t.Object(
        {
          track: t.Literal('contribution'),
          version: t.Literal(1),
          level: t.Union([t.Literal(1), t.Literal(2)]),
          totalXp: t.Integer({ minimum: 0, maximum: 100 }),
          levelStartXp: t.Integer({ minimum: 0, maximum: 100 }),
          nextLevelXp: t.Union([t.Integer({ minimum: 100, maximum: 100 }), t.Null()]),
        },
        closed,
      ),
      explanation: t.Union([
        t.Object(
          {
            kind: t.Union([t.Literal('approved_opening_post'), t.Literal('source_correction')]),
            deltaXp: t.Integer({ minimum: -100, maximum: 100, multipleOf: 100 }),
          },
          closed,
        ),
        t.Null(),
      ]),
      achievement: t.Optional(
        t.Object(
          {
            name: t.String({ minLength: 1, maxLength: 160 }),
            status: t.Union([pendingOrRefused, t.Literal('complete')]),
          },
          closed,
        ),
      ),
      testCredit: t.Optional(
        t.Union([
          t.Object({ status: pendingOrRefused }, closed),
          t.Object({ status: t.Literal('complete'), issued: units, available: t.Optional(units) }, closed),
        ]),
      ),
    },
    closed,
  ),
]);

/** The composition supplies a private admission and owner reads only for an explicitly installed trial. */
export function contributionProgressRoutes(
  app: ReturnType<typeof createApp>,
  deps: {
    pool: Pool;
    trialView(deadline: number): FirstPostViewPorts | null;
  },
) {
  return app.get(
    '/v1/contributionProgress',
    {
      response: {
        200: progressSummary,
        401: problemSchema('authentication_required', 'invalid_credentials'),
        403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
      },
      detail: {
        operationId: 'contribution_progress.read',
        'x-exposure': `gate:${contributionProgressGate}`,
        'x-authority-resource-types': ['access.account'],
        'x-account-authority': 'self',
        'x-private-response': true,
        'x-action': 'account:read',
        security: [{ bearerAuth: [] }],
      },
    },
    async ({ actor, admission, authorize, job, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      const route = routeOf(actor.accountId);
      const trial = deps.trialView(job.deadline);
      if (actor.requestedBy !== null || route === null || trial === null) return { admission: 'closed' as const };
      try {
        const check = await authorize({ route, id: actor.accountId });
        return await admission.run('normal', job, () =>
          readFirstPostProgression(
            deps.pool,
            {
              ...trial,
              async authorize(current) {
                return (await trial.authorize(current)) && withBoundedReadConnection(deps.pool, job.deadline, check);
              },
            },
            actor,
          ),
        );
      } catch (error) {
        throwAccessUnavailable(error, job.deadline);
        throw error;
      }
    },
  );
}
