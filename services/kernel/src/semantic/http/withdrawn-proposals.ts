import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { Pool } from 'pg';
import type { createApp } from '../../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../../http/problem.ts';
import { SESSION_HEADER } from '../../http/request.ts';
import { accessCheck, AuthenticationError, type Access } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import { subjectReadEligibility } from '../eligibility.ts';
import { readStatementAs } from '../statement-disclosure.ts';
import { readWithdrawnProposals, WITHDRAWN_PROPOSAL_PAGE_LIMIT } from '../withdrawn-proposals.ts';

type Dependencies = { pool: Pool; routeKey: Uint8Array; tokens: KeyRing; clock: () => Date; access: () => Access };

export function withdrawnProposalRoutes(
  app: ReturnType<typeof createApp>,
  { pool, routeKey, tokens, clock, access }: Dependencies,
) {
  return app.get(
    '/v1/accounts/:accountId/catalogue/withdrawn-proposals',
    {
      params: t.Object({ accountId: t.String({ format: 'uuid' }) }),
      query: t.Object(
        {
          limit: t.Optional(t.Numeric({ minimum: 1, maximum: WITHDRAWN_PROPOSAL_PAGE_LIMIT, multipleOf: 1 })),
          cursor: t.Optional(t.String({ minLength: 1, maxLength: 8192 })),
        },
        { additionalProperties: false },
      ),
      response: {
        200: withHeaders(
          t.Object({
            proposals: t.Array(
              t.Object({
                subject: t.String({ format: 'uuid' }),
                subjectLabel: t.Union([t.String(), t.Null()]),
                candidate: t.String({ format: 'uuid' }),
                property: t.String({ minLength: 1 }),
                deletedAt: t.String({ format: 'date-time' }),
                purgeAfter: t.String({ format: 'date-time' }),
              }),
              { maxItems: WITHDRAWN_PROPOSAL_PAGE_LIMIT },
            ),
            next: t.Union([t.String(), t.Null()]),
          }),
          { 'cache-control': t.Literal('private, no-store'), [SESSION_HEADER]: t.String() },
        ),
        400: problemSchema('invalid_request', 'invalid_cursor'),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        404: problemSchema('not_found'),
        409: problemSchema('stale_cursor'),
        503: problemSchema('overloaded', 'partition_unavailable', 'deadline_exceeded'),
      },
      detail: {
        operationId: 'statement.list_owned_withdrawn',
        'x-exposure': 'public',
        'x-action': 'account:read',
        'x-private-response': true,
        security: [{ bearerAuth: [] }],
      },
    },
    async ({ params: { accountId }, query, actor, authorize, admission, job, session, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      const accountRoute = routeOf(accountId);
      if (actor.accountId !== accountId || accountRoute === null) throw new ProblemError('not_found');
      const authorizeAccount = await authorize({ route: accountRoute, id: accountId });
      const { components, ...result } = await admission.run('normal', job, () =>
        readStatementAs(pool, access(), actor, job.deadline, () =>
          readWithdrawnProposals(
            { pool, routeKey, tokens, clock },
            {
              accountId,
              accountRoute,
              limit: query.limit ?? WITHDRAWN_PROPOSAL_PAGE_LIMIT,
              ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
              deadline: job.deadline,
              authorizeAccount,
              prepareSubject: (resource) =>
                accessCheck(
                  access(),
                  actor,
                  'subject:read',
                  { ...resource, eligibility: subjectReadEligibility(resource) },
                  { pool, deadline: job.deadline },
                ),
            },
          ),
        ),
      );
      for (const component of components) session.record(component);
      return result;
    },
  );
}
