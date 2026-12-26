import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { accessCheck } from '../../access/check.ts';
import type { OpenAPIV3 } from 'openapi-types';
import { GrantDeniedError } from '../../access/grant-commands.ts';
import { resourceAuthorization } from '../../access/resource-authorization.ts';
import { importedTupleRouteOf } from '../adapters/imported-route.ts';
import { customMethod } from '../../http/custom-method.ts';
import { ProblemError, problemSchema } from '../../http/problem.ts';
import { defineRateLimit } from '../../http/rate-limit.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf, requestDigest, SESSION_HEADER } from '../../http/request.ts';
import { AuthenticationError, type Access } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { AccountAgentWriteDeniedError } from '../agents.ts';
import { globalContextAnchor } from '../context.ts';
import { SubjectNotFoundError } from '../contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../contract/subject-values.ts';
import { subjectReadEligibility } from '../eligibility.ts';
import {
  SOURCE_RECORD_METADATA,
  SourceRecordMetadataCommandSchema,
  SourceRecordMetadataConflictError,
  SourceRecordMetadataInputError,
  SourceRecordMetadataResultSchema,
  validateSourceRecordMetadata,
  writeSourceRecordMetadata,
  type SourceRecordMetadataCommand,
} from '../source-records.ts';
import {
  readSourceUpdateReports,
  reportSourceUpdate,
  REPORT_SOURCE_UPDATE,
  validSourceUpdateReport,
} from '../source-update-reports.ts';
import type { createApp } from '../../http/route-metadata.ts';

const sourceUpdatesPath = '/v1/subjects/:id/source-updates';
const reportInput = {
  evidenceUrl: t.String({ minLength: 1, maxLength: 2048 }),
  sourceModifiedOn: t.String({ format: 'date' }),
};
const acknowledgement = { id: t.String({ format: 'uuid' }), recordedAt: t.String({ format: 'date-time' }) };
function subjectAddress(id: string) {
  const route = routeOf(id);
  if (route === null) throw new ProblemError('not_found');
  return { route, id };
}

function reportError(error: unknown): never {
  if (error instanceof SubjectNotFoundError) throw new ProblemError('not_found');
  if (error instanceof GrantDeniedError || error instanceof AccountAgentWriteDeniedError)
    throw new ProblemError('forbidden');
  throw error;
}

/** Reuses only Global trusted bulk permission. No source alias can mint a grant. */
export function sourceRecordRoutes(
  app: ReturnType<typeof createApp>,
  { pool, routeKey, access, clock }: { pool: Pool; routeKey: Uint8Array; access: () => Access; clock: () => Date },
) {
  const unavailable = problemSchema(
    'overloaded',
    'deadline_exceeded',
    'partition_unavailable',
    'transaction_retry_exhausted',
  );
  return app
    .post(
      customMethod('/v1/source-records', 'setMetadata'),
      {
        // Keep native metadata validation's 422 boundary, including closed nested objects.
        body: t.Unsafe<SourceRecordMetadataCommand>(t.Any()),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        response: {
          200: withHeaders(SourceRecordMetadataResultSchema, { [SESSION_HEADER]: t.String() }),
          201: withHeaders(SourceRecordMetadataResultSchema, { [SESSION_HEADER]: t.String() }),
          400: problemSchema('invalid_request'),
          401: problemSchema('authentication_required', 'invalid_credentials'),
          403: problemSchema('forbidden'),
          409: problemSchema('source_record_metadata_conflict'),
          422: problemSchema('invalid_source_record_metadata', 'idempotency_conflict'),
          503: problemSchema('overloaded', 'deadline_exceeded', 'partition_unavailable', 'transaction_retry_exhausted'),
        },
        detail: {
          operationId: SOURCE_RECORD_METADATA,
          'x-exposure': 'public',
          'x-action': 'subject:batch_write',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: SourceRecordMetadataCommandSchema as unknown as OpenAPIV3.SchemaObject },
            },
          },
        },
      },
      async ({ body, headers, actor, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        try {
          validateSourceRecordMetadata(body);
          const home = importedTupleRouteOf(pool)(routeKey, body.source, body.external_id);
          const authorization = resourceAuthorization({
            access: access(),
            actor,
            action: 'subject:batch_write',
            anchor: globalContextAnchor,
            context: { pool, deadline: job.deadline, partition: partitionOf(home) },
          });
          const result = await admission.run('normal', job, () =>
            writeSourceRecordMetadata(pool, {
              command: body,
              validated: true,
              routeKey,
              actor,
              authorization,
              deadline: job.deadline,
              clock,
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest(SOURCE_RECORD_METADATA, actor, body),
            }),
          );
          session.record(result.component);
          set.status = result.status;
          return result.value;
        } catch (error) {
          if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
          if (error instanceof SourceRecordMetadataInputError || error instanceof SourceRecordMetadataConflictError) {
            throw new ProblemError(
              error instanceof SourceRecordMetadataConflictError
                ? 'source_record_metadata_conflict'
                : 'invalid_source_record_metadata',
            );
          }
          throw error;
        }
      },
    )
    .post(
      sourceUpdatesPath,
      {
        params: t.Object({ id: t.String() }),
        body: t.Object(reportInput, { additionalProperties: false }),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        response: {
          201: withHeaders(t.Object(acknowledgement, { additionalProperties: false }), {
            [SESSION_HEADER]: t.String(),
          }),
          400: problemSchema('invalid_request'),
          401: problemSchema('authentication_required', 'invalid_credentials'),
          403: problemSchema('forbidden'),
          404: problemSchema('not_found'),
          422: problemSchema('idempotency_conflict'),
          503: unavailable,
        },
        detail: {
          operationId: REPORT_SOURCE_UPDATE,
          'x-exposure': 'public',
          'x-action': 'statement:propose',
          'x-authority-resource-types': ['semantic.context'],
          'x-authority-resource-id': GLOBAL_SUBJECT_CONTEXT,
          security: [{ bearerAuth: [] }],
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        if (!validSourceUpdateReport(body)) throw new ProblemError('invalid_request');
        const subject = subjectAddress(params.id);
        const authority = resourceAuthorization({
          access: access(),
          actor,
          action: 'statement:propose',
          anchor: globalContextAnchor,
          context: { pool, deadline: job.deadline, partition: partitionOf(subject.route) },
        });
        try {
          const result = await admission.run('normal', job, () =>
            reportSourceUpdate(pool, {
              subject,
              input: body,
              actor,
              authority,
              prepareRead: () =>
                accessCheck(
                  access(),
                  actor,
                  'subject:read',
                  { ...subject, eligibility: subjectReadEligibility(subject) },
                  { pool, deadline: job.deadline },
                ),
              idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              digest: requestDigest(REPORT_SOURCE_UPDATE, actor, { subject: subject.id, body }),
              deadline: job.deadline,
              clock,
            }),
          );
          session.record(result.component);
          set.status = 201;
          return result.acknowledgement;
        } catch (error) {
          return reportError(error);
        }
      },
    )
    .get(
      sourceUpdatesPath,
      {
        params: t.Object({ id: t.String() }),
        response: {
          200: withHeaders(
            t.Object(
              { reports: t.Array(t.Object({ ...acknowledgement, ...reportInput }), { maxItems: 20 }) },
              { additionalProperties: false },
            ),
            { [SESSION_HEADER]: t.String(), 'cache-control': t.Literal('private, no-store') },
          ),
          401: problemSchema('authentication_required', 'invalid_credentials'),
          404: problemSchema('not_found'),
          503: unavailable,
        },
        detail: {
          operationId: 'subject.list_source_updates',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          'x-resource-types': ['semantic.subject'],
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ params, authorize, admission, job, session, set }) => {
        const subject = subjectAddress(params.id);
        const check = await authorize({ ...subject, eligibility: subjectReadEligibility(subject) });
        try {
          const { reports, component } = await admission.run('normal', job, () =>
            readSourceUpdateReports(pool, subject, check, job.deadline),
          );
          session.record(component);
          set.headers['cache-control'] = 'private, no-store';
          return { reports };
        } catch (error) {
          return reportError(error);
        }
      },
    );
}
