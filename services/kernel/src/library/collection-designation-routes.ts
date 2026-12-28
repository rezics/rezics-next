import { t } from 'elysia';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import {
  CollectionDesignationChangeSchema,
  CollectionDesignationSchema,
  type CollectionDesignationChange,
} from '@rezics/operations/collection-designation';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import type { Access, Actor } from '../request/access.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { strict } from './collection-schema-validation.ts';
import {
  changeCollectionDesignation,
  designationTarget,
  readCollectionDesignation,
  type DesignationDependencies,
} from './collection-designation.ts';

async function change(
  deps: DesignationDependencies,
  actor: Actor,
  target: ReturnType<typeof designationTarget>,
  input: CollectionDesignationChange,
  header: string,
  session: { record(component: SessionComponent): void },
) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  try {
    const command = await changeCollectionDesignation(deps, actor, target, input, idempotencyKeyOf(header));
    const { partition, epoch, position } = command;
    session.record({ partition, epoch, position });
    // Receipts are replayable. Never reproduce a superseded declaration or issuer from a receipt.
    const current = await readCollectionDesignation(deps, actor, target);
    if (
      current.revision !== command.value.revision ||
      current.targetRevision !== input.targetRevision ||
      (current.designation?.purpose ?? null) !== input.purpose
    )
      throw new ProblemError('precondition_failed');
    return current;
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    throw error;
  }
}

export function collectionDesignationRoutes(
  app: ReturnType<typeof createApp>,
  deps: Omit<DesignationDependencies, 'access' | 'deadline'> & { access(): Access },
) {
  const dependencies = (deadline: number) => ({ ...deps, access: deps.access(), deadline });
  const closed = { additionalProperties: false };
  const collectionParams = t.Object({ collectionId: t.String() }, closed);
  const subjectParams = t.Object({ id: t.String() }, closed);
  const response = {
    200: strict(CollectionDesignationSchema),
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    503: problemSchema(
      'semantic_not_ready',
      'overloaded',
      'partition_unavailable',
      'deadline_exceeded',
      'dependency_unavailable',
      'transaction_retry_exhausted',
    ),
  };
  const write = {
    headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
    body: strict(CollectionDesignationChangeSchema),
    response: {
      ...response,
      409: problemSchema('conflict'),
      410: problemSchema('command_result_erased'),
      412: problemSchema('precondition_failed'),
      422: problemSchema('idempotency_conflict'),
    },
  };
  const writeMetadata = {
    'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
    security: [{ bearerAuth: [] }],
  };
  return app
    .get(
      '/v1/collections/:collectionId/designation',
      {
        params: collectionParams,
        response,
        detail: {
          operationId: 'collection_designation.get',
          'x-exposure': 'gate:collections',
          'x-action': 'collection:read',
          'x-authority-resource-types': ['library.collection'],
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ actor, params, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          readCollectionDesignation(dependencies(job.deadline), actor, designationTarget(params.collectionId, false)),
        );
      },
    )
    .put(
      '/v1/collections/:collectionId/designation',
      {
        params: collectionParams,
        ...write,
        detail: {
          ...writeMetadata,
          operationId: 'collection_designation.put',
          'x-exposure': 'gate:collections',
          'x-action': 'collection:update',
          'x-authority-resource-types': ['library.collection'],
          'x-required-actions': ['collection:update', 'collection:read'],
        },
      },
      async ({ actor, params, body, headers, session, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          change(
            dependencies(job.deadline),
            actor,
            designationTarget(params.collectionId, false),
            body,
            headers[IDEMPOTENCY_HEADER],
            session,
          ),
        );
      },
    )
    .get(
      '/v1/subjects/:id/designation',
      {
        params: subjectParams,
        response,
        detail: {
          operationId: 'subject_designation.get',
          'x-exposure': 'public',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ actor, params, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          readCollectionDesignation(dependencies(job.deadline), actor, designationTarget(params.id, true)),
        );
      },
    )
    .put(
      '/v1/subjects/:id/designation',
      {
        params: subjectParams,
        ...write,
        detail: {
          ...writeMetadata,
          operationId: 'subject_designation.put',
          'x-exposure': 'public',
          'x-action': 'context:adopt',
          'x-authority-resource-types': ['semantic.context'],
          'x-required-actions': ['context:adopt', 'subject:read'],
        },
      },
      async ({ actor, params, body, headers, session, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          change(
            dependencies(job.deadline),
            actor,
            designationTarget(params.id, true),
            body,
            headers[IDEMPOTENCY_HEADER],
            session,
          ),
        );
      },
    );
}
