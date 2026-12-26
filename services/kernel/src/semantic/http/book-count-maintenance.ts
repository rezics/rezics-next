import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { resourceAuthorization } from '../../access/resource-authorization.ts';
import { requireAccessDeadline } from '../../access/unavailable.ts';
import type { CommandAuthorization } from '../../command/command.ts';
import { ProblemError, problemSchema } from '../../http/problem.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf, requestDigest, SESSION_HEADER } from '../../http/request.ts';
import { customMethod, defineRateLimit, type createApp } from '../../http/route-metadata.ts';
import { accessCheck, AuthenticationError, type Access, type AccountActor } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { StaleRevisionAuthorshipError } from '../authorship.ts';
import { maintainWordCount, StaleBookCountError } from '../book-count-edit.ts';
import { MAINTAIN_WORD_COUNT } from '../book-count-maintenance.ts';
import { globalContextAnchor } from '../context.ts';
import { StaleEditorialHeadError } from '../contract/definition-values.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL } from '../contract/subject-values.ts';
import { effectiveRelease } from '../definition-release-read.ts';
import { subjectReadEligibility } from '../eligibility.ts';
import { FencePending } from '../fences.ts';

const id = t.String({ format: 'uuid' });
const head = t.Integer({ minimum: 1, maximum: 2147483647 });
const sourceRevision = t.String({ pattern: '^[1-9][0-9]{0,15}$' });
const closed = { additionalProperties: false } as const;
const request = t.Object(
  {
    action: t.Union([t.Literal('start'), t.Literal('update'), t.Literal('stop')]),
    source: t.Object(
      {
        source: t.String({ pattern: '^[a-z][a-z0-9_-]{0,31}$' }),
        external_id: t.String({ pattern: '^Q[1-9][0-9]{0,15}$' }),
        record_revision: sourceRevision,
        converter_revision: t.String({ pattern: '^wikidata-[1-9][0-9]{0,8}$' }),
        digest: t.String({ pattern: '^[0-9a-f]{64}$' }),
        field_group: t.Literal('facts'),
      },
      closed,
    ),
    expected: t.Union([t.Object({ candidate: id, head, sourceRevision }, closed), t.Null()]),
    statement: t.Union([t.Record(t.String(), t.Any()), t.Null()]),
  },
  closed,
);
const receipt = t.Object(
  {
    subject: id,
    property: t.Literal('schema:wordCount'),
    candidate: id,
    head,
    revision: head,
    sourceRevision,
    active: t.Boolean(),
  },
  closed,
);

// Both independent Global checks use current actor evidence on every attempt, including receipt reads.
function maintenanceAuthorization(
  access: Access,
  actor: AccountActor,
  context: { pool: Pool; deadline: number; partition: number },
): CommandAuthorization {
  const global = { access, actor, context, anchor: globalContextAnchor };
  const bulk = resourceAuthorization({ ...global, action: 'subject:batch_write' });
  const propose = resourceAuthorization({ ...global, action: 'statement:propose' });
  return {
    ...bulk,
    async prepare(attempt) {
      return { bulk: await bulk.prepare?.(attempt), propose: await propose.prepare?.(attempt) };
    },
    async authorize(tx, attempt, proof) {
      const prepared = proof as { bulk: unknown; propose: unknown };
      const first = await bulk.authorize(tx, attempt, prepared.bulk);
      const second = await propose.authorize(tx, attempt, prepared.propose);
      return first === 'execute' && second === 'execute' ? 'execute' : 'receipt-only';
    },
  };
}

export function bookCountMaintenanceRoute(
  app: ReturnType<typeof createApp>,
  { pool, routeKey, access, clock, candidateError }: {
    pool: Pool;
    routeKey: Uint8Array;
    access: () => Access;
    clock: () => Date;
    candidateError: (error: unknown) => never;
  },
) {
  return app.post(
    customMethod('/v1/subjects/:id/counts', 'maintain'),
    {
      params: t.Object({ id: t.String() }),
      headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
      body: request,
      response: {
        200: withHeaders(receipt, { [SESSION_HEADER]: t.String() }),
        400: problemSchema('invalid_request'),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        403: problemSchema('forbidden'),
        404: problemSchema('not_found'),
        409: problemSchema('conflict'),
        412: problemSchema('precondition_failed'),
        422: problemSchema('idempotency_conflict'),
        503: problemSchema(
          'semantic_not_ready',
          'overloaded',
          'partition_unavailable',
          'transaction_retry_exhausted',
          'deadline_exceeded',
        ),
      },
      detail: {
        operationId: MAINTAIN_WORD_COUNT,
        'x-exposure': 'public',
        'x-action': 'subject:batch_write',
        'x-authority-resource-types': ['semantic.context'],
        'x-authority-resource-id': GLOBAL,
        security: [{ bearerAuth: [] }],
        'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
      },
    },
    async ({ params, body, headers, actor, admission, job, session }) => {
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      const subject = params.id;
      const route = routeOf(subject);
      if (route === null) throw new ProblemError('not_found');
      const { deadline } = job;
      const installed = access();
      const idempotencyKey = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
      const digest = requestDigest(MAINTAIN_WORD_COUNT, actor, { subject, body });
      const release = await effectiveRelease(pool, GLOBAL, true, deadline);
      if (!release) throw new ProblemError('semantic_not_ready');
      for (;;) {
        requireAccessDeadline(deadline);
        try {
          const result = await admission.run('normal', job, () =>
            maintainWordCount(pool, {
              subject,
              maintenance: body,
              release,
              authorization: maintenanceAuthorization(installed, actor, { pool, deadline, partition: partitionOf(route) }),
              prepareSubject: () =>
                accessCheck(
                  installed,
                  actor,
                  'subject:read',
                  { route, id: subject, eligibility: subjectReadEligibility({ route, id: subject }) },
                  { pool, deadline },
                ),
              actor,
              routeKey,
              idempotencyKey,
              digest,
              deadline,
              clock,
            }),
          );
          session.record(result.component);
          return result.value;
        } catch (error) {
          if (error instanceof StaleRevisionAuthorshipError) continue;
          if (error instanceof FencePending) throw new ProblemError('semantic_not_ready');
          if (error instanceof StaleBookCountError || error instanceof StaleEditorialHeadError)
            throw new ProblemError('precondition_failed');
          return candidateError(error);
        }
      }
    },
  );
}
