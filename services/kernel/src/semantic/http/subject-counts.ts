import { memoizedValue } from '../../memoized.ts';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { createResourceCreationManifest, type ResourceCreationEntry } from '../../access/creation-manifest.ts';
import { parentCreationAuthorization } from '../../access/parent-creation.ts';
import { resourceAuthorization } from '../../access/resource-authorization.ts';
import { requireAccessDeadline } from '../../access/unavailable.ts';
import { ProblemError, problemSchema } from '../../http/problem.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf, requestDigest, SESSION_HEADER } from '../../http/request.ts';
import { defineRateLimit, type createApp } from '../../http/route-metadata.ts';
import { readPartition } from '../../partition/partition.ts';
import { accessCheck, AuthenticationError, type Access, type Resource } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { revisionResource, StaleRevisionAuthorshipError } from '../authorship.ts';
import { BOOK_COUNTS, EDIT_BOOK_COUNT, editBookCount, StaleBookCountError } from '../book-count-edit.ts';
import { globalContextAnchor } from '../context.ts';
import { StaleEditorialHeadError } from '../contract/definition-values.ts';
import { FencePending } from '../fences.ts';
import { SubjectNotFoundError } from '../contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL } from '../contract/subject-values.ts';
import { effectiveRelease } from '../definition-release-read.ts';
import { subjectReadEligibility } from '../eligibility.ts';
import { withReadTransaction } from '../read.ts';
import readState from '../terms-read-state.sql';
import { bookCountMaintenanceRoute } from './book-count-maintenance.ts';

function countProperty() {
  return memoizedValue(countProperty, () => {
    const [characters, words, chapters] = BOOK_COUNTS;
    return t.Union([t.Literal(characters), t.Literal(words), t.Literal(chapters)]);
  });
}

const candidate = t.Union([t.String({ format: 'uuid' }), t.Null()]);
const path = '/v1/subjects/:id/counts';

type Dependencies = {
  pool: Pool;
  access: () => Access;
  routeKey: Uint8Array;
  clock: () => Date;
  nativeCreationEntry: (
    resource: Resource,
    type: string,
    accountId: string,
    subject: string,
    revision: number,
  ) => ResourceCreationEntry;
  candidateError: (error: unknown) => never;
};

export function subjectCountRoute(
  app: ReturnType<typeof createApp>,
  { pool, access, routeKey, clock, nativeCreationEntry, candidateError }: Dependencies,
) {
  const property = countProperty();
  return bookCountMaintenanceRoute(app, { pool, routeKey, access, clock, candidateError }).patch(
    path,
    {
      params: t.Object({ id: t.String() }),
      headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
      body: t.Object(
        { property, expectedCandidate: candidate, statement: t.Union([t.Record(t.String(), t.Any()), t.Null()]) },
        { additionalProperties: false },
      ),
      response: {
        200: withHeaders(
          t.Object(
            { subject: t.String({ format: 'uuid' }), property, candidate, revision: t.Integer({ minimum: 1 }) },
            { additionalProperties: false },
          ),
          { [SESSION_HEADER]: t.String() },
        ),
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
        operationId: EDIT_BOOK_COUNT,
        'x-exposure': 'public',
        'x-action': 'statement:propose',
        'x-resource-types': ['semantic.revision', 'semantic.context'],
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
      const digest = requestDigest(EDIT_BOOK_COUNT, actor, { subject, body });
      const release = await effectiveRelease(pool, GLOBAL, true, deadline);
      if (!release) throw new ProblemError('semantic_not_ready');
      const parent = { access: installed, actor, action: 'statement:propose' };
      for (;;) {
        requireAccessDeadline(deadline);
        try {
          const current = await withReadTransaction(
            pool,
            async (client) => {
              await readPartition(client, partitionOf(route));
              return readState.run(client, { route, subject_id: subject });
            },
            deadline,
          );
          if (!current?.revision) throw new SubjectNotFoundError();
          if (current.revision >= 2147483647) throw new ProblemError('conflict');
          const nextRevision = current.revision + 1;
          const resource = revisionResource(subject, nextRevision);
          const entry = nativeCreationEntry(resource, 'semantic.revision', actor.accountId, subject, nextRevision);
          // Clearing only advances the selection. It creates no assertion or revision-author grant.
          const authorization =
            body.statement === null
              ? resourceAuthorization({
                  ...parent,
                  anchor: globalContextAnchor,
                  context: { pool, deadline, partition: partitionOf(route) },
                })
              : parentCreationAuthorization({
                  ...parent,
                  parent: globalContextAnchor,
                  context: {
                    pool,
                    deadline,
                    resource,
                    creation: entry.creation,
                    manifest: createResourceCreationManifest([entry]),
                  },
                });
          const result = await admission.run('normal', job, () =>
            editBookCount(pool, {
              subject,
              input: body,
              release,
              nextRevision,
              authorization,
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
