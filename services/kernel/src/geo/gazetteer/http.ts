import { t } from 'elysia';
import type { Pool } from 'pg';
import { PLATFORM_RESOURCE } from '../../access/bootstrap-governance.ts';
import type { CommandAuthorization, CommandOutcome } from '../../command/command.ts';
import { requireLiveJob } from '../../http/admission.ts';
import { customMethod, defineRateLimit, type createApp } from '../../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../../http/problem.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf, requestDigest } from '../../http/request.ts';
import { AuthenticationError, type AccountActor, type Actor } from '../../request/access.ts';
import {
  PlaceAddressSchema,
  PlaceAdoptionSchema,
  PlaceBoundaryCandidateSchema,
  PlaceBoundaryProposalSchema,
  PlaceBoundaryReviewSchema,
  PlaceConflictError,
  PlaceDetailsInputSchema,
  PlaceDetailsSchema,
  PlaceInputError,
  PlaceKindSchema,
  PlaceNotFoundError,
  PlaceProposalSchema,
  PlaceRetirementSchema,
  PlaceSnapshotSchema,
  type PlaceBoundaryGeometry,
} from './contract.ts';
import { PLACE_LOOKUP_MAX_LIMIT, PLACE_LOOKUP_MAX_RADIUS_METERS, reversePlaces, searchPlaces } from './lookup.ts';
import {
  createPlaceLookupPorts,
  readPlaceBoundaryCandidate,
  readPlaceCandidate,
  readPlaceDetails,
  type PlaceReadEvidence,
} from './reads.ts';
import {
  adoptPlaceImport,
  proposePlaceBoundary,
  proposePlaceImport,
  retirePlace,
  type PlaceWriteEvidence,
} from './writes.ts';

type WriteAction = 'geo:import' | 'geo:manage';
type PlaceAction = 'geo:read' | WriteAction;

export type PlaceRoutePorts = {
  pool: Pool;
  authorization(
    actor: AccountActor,
    action: WriteAction,
    subjectId: string,
    deadline: number,
  ): CommandAuthorization | Promise<CommandAuthorization>;
  readEvidence(actor: AccountActor, deadline: number): PlaceReadEvidence;
  writeEvidence(
    actor: AccountActor,
    deadline: number,
    subjectIds: readonly string[],
  ): PlaceWriteEvidence | Promise<PlaceWriteEvidence>;
  assertAccess(actor: AccountActor, action: PlaceAction, deadline: number): Promise<void>;
  validateBoundary?(geometry: PlaceBoundaryGeometry, deadline: number): Promise<void>;
};

const places = '/v1/geo/places';

function createRouteSchemas() {
  const closed = { additionalProperties: false };
  const uuid = t.String({ format: 'uuid' });
  const nullableId = t.Union([uuid, t.Null()]);
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
  const lookupOptions = {
    limit: t.Optional(t.Integer({ minimum: 1, maximum: PLACE_LOOKUP_MAX_LIMIT })),
    language: t.Optional(t.String({ minLength: 1, maxLength: 63 })),
  };
  const searchBody = t.Object(
    {
      query: t.String({ maxLength: 512 }),
      postalCode: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
      parentSubjectId: t.Optional(uuid),
      ...lookupOptions,
    },
    closed,
  );
  const reverseBody = t.Object(
    {
      coordinate: t.Tuple([t.Number({ minimum: -180, maximum: 180 }), t.Number({ minimum: -90, maximum: 90 })]),
      radiusMeters: t.Number({ minimum: 1, maximum: PLACE_LOOKUP_MAX_RADIUS_METERS }),
      ...lookupOptions,
    },
    closed,
  );
  const lookupResult = t.Object(
    {
      status: t.Union([t.Literal('none'), t.Literal('matches'), t.Literal('ambiguous')]),
      partial: t.Boolean(),
      items: t.Array(
        t.Object(
          {
            subjectId: uuid,
            versionId: uuid,
            kind: PlaceKindSchema,
            name: t.String(),
            parents: t.Array(uuid, { maxItems: 12 }),
            address: t.Optional(PlaceAddressSchema),
            distanceMeters: t.Optional(t.Number({ minimum: 0 })),
          },
          closed,
        ),
        { maxItems: PLACE_LOOKUP_MAX_LIMIT },
      ),
    },
    closed,
  );
  const candidateRef = t.Object({ subjectId: uuid, candidateId: uuid }, closed);
  const candidateResult = t.Object(
    { ...candidateRef.properties, snapshot: PlaceSnapshotSchema, currentVersionId: nullableId },
    closed,
  );
  const adoptionResult = t.Object({ subjectId: uuid, versionId: uuid }, closed);
  const retirementResult = t.Object({ subjectId: uuid, retiredVersionId: uuid }, closed);

  const failures = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    404: problemSchema('not_found'),
    413: problemSchema('content_too_large'),
    503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
  };
  const writeFailures = {
    ...failures,
    409: problemSchema('conflict'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema(
      'dependency_unavailable',
      'deadline_exceeded',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ),
  };

  return {
    headers,
    searchBody,
    reverseBody,
    lookupResult,
    candidateRef,
    candidateResult,
    adoptionResult,
    retirementResult,
    failures,
    writeFailures,
  };
}
let schemas: ReturnType<typeof createRouteSchemas> | undefined;

function detail(
  operationId: `geo.place_${'search' | 'reverse' | 'get' | 'candidate' | 'propose' | 'boundary_candidate' | 'propose_boundary' | 'adopt' | 'retire'}`,
  action: PlaceAction,
  write = false,
  bodyLimit = action === 'geo:import' ? 128 * 1024 : 8 * 1024,
) {
  const exposure =
    action === 'geo:read' ? 'gate:geo_read' : action === 'geo:import' ? 'gate:geo_import' : 'gate:geo_manage';
  return {
    operationId,
    'x-action': action,
    'x-exposure': exposure,
    'x-body-limit': bodyLimit,
    'x-private-response': true,
    ...(write
      ? {
          'x-authority-resource-types': ['semantic.context'],
          'x-authority-resource-id': PLATFORM_RESOURCE.id,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        }
      : {}),
    security: [{ bearerAuth: [] }],
  };
}

export function placeRoutes(app: ReturnType<typeof createApp>, ports?: PlaceRoutePorts) {
  const {
    headers,
    searchBody,
    reverseBody,
    lookupResult,
    candidateRef,
    candidateResult,
    adoptionResult,
    retirementResult,
    failures,
    writeFailures,
  } = (schemas ??= createRouteSchemas());

  function ready(): PlaceRoutePorts {
    if (!ports) throw new ProblemError('dependency_unavailable');
    return ports;
  }

  async function read<T>(
    actor: Actor,
    action: 'geo:read' | 'geo:manage',
    deadline: number,
    operation: (pool: Pool, evidence: PlaceReadEvidence) => Promise<T>,
  ) {
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    const config = ready();
    await config.assertAccess(actor, action, deadline);
    const result = await operation(config.pool, config.readEvidence(actor, deadline));
    await config.assertAccess(actor, action, deadline);
    if (result === null) throw new ProblemError('not_found');
    return result;
  }

  async function write<Input extends { subjectId: string }, Result>(
    actor: Actor,
    action: WriteAction,
    operation: string,
    input: Input,
    subjectIds: readonly string[],
    header: string,
    deadline: number,
    record: (outcome: CommandOutcome<unknown>) => void,
    apply: (
      pool: Pool,
      input: Input,
      command: Parameters<typeof proposePlaceImport>[2],
      evidence: PlaceWriteEvidence,
    ) => Promise<Result>,
  ) {
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    const config = ready();
    const idempotencyKey = idempotencyKeyOf(header);
    await config.assertAccess(actor, action, deadline);
    const evidence = await config.writeEvidence(actor, deadline, [...new Set([input.subjectId, ...subjectIds])]);
    const authorization = await config.authorization(actor, action, input.subjectId, deadline);
    const digest = requestDigest(operation, actor, input);
    try {
      return await apply(
        config.pool,
        input,
        { actor, deadline, authorization, idempotencyKey, digest, record },
        evidence,
      );
    } catch (error) {
      if (error instanceof PlaceInputError) throw new ProblemError('invalid_request');
      if (error instanceof PlaceNotFoundError) throw new ProblemError('not_found');
      if (error instanceof PlaceConflictError) throw new ProblemError('conflict');
      throw error;
    }
  }

  return app
    .post(
      customMethod(places, 'search'),
      {
        body: searchBody,
        response: { 200: lookupResult, ...failures },
        detail: { ...detail('geo.place_search', 'geo:read'), 'x-read-only': true },
      },
      async ({ actor, body, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          read(actor, 'geo:read', job.deadline, (pool, evidence) =>
            searchPlaces(createPlaceLookupPorts(pool, evidence, job.deadline), body),
          ),
        );
        requireLiveJob(job);
        return result;
      },
    )
    .post(
      customMethod(places, 'reverse'),
      {
        body: reverseBody,
        response: { 200: lookupResult, ...failures },
        detail: { ...detail('geo.place_reverse', 'geo:read'), 'x-read-only': true },
      },
      async ({ actor, body, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          read(actor, 'geo:read', job.deadline, (pool, evidence) =>
            reversePlaces(createPlaceLookupPorts(pool, evidence, job.deadline), body),
          ),
        );
        requireLiveJob(job);
        return result;
      },
    )
    .post(
      customMethod(places, 'get'),
      {
        body: PlaceDetailsInputSchema,
        response: { 200: PlaceDetailsSchema, ...failures },
        detail: { ...detail('geo.place_get', 'geo:read'), 'x-read-only': true },
      },
      async ({ actor, body, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          read(actor, 'geo:read', job.deadline, (pool, evidence) =>
            readPlaceDetails(pool, body, evidence, job.deadline),
          ),
        );
        requireLiveJob(job);
        return result;
      },
    )
    .post(
      customMethod(places, 'candidate'),
      {
        body: candidateRef,
        response: { 200: candidateResult, ...failures },
        detail: detail('geo.place_candidate', 'geo:manage'),
      },
      async ({ actor, body, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          read(actor, 'geo:manage', job.deadline, (pool, evidence) =>
            readPlaceCandidate(pool, body, evidence, job.deadline),
          ),
        );
        requireLiveJob(job);
        return result;
      },
    )
    .post(
      customMethod(places, 'propose'),
      {
        headers,
        body: PlaceProposalSchema,
        response: { 201: candidateRef, ...writeFailures },
        detail: detail('geo.place_propose', 'geo:import', true),
      },
      async ({ actor, body, headers, job, admission, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          write(
            actor,
            'geo:import',
            'geo.place.propose',
            body,
            [],
            headers[IDEMPOTENCY_HEADER],
            job.deadline,
            (outcome) => session.record(outcome),
            proposePlaceImport,
          ),
        );
        set.status = 201;
        return result;
      },
    )
    .post(
      customMethod(places, 'boundaryCandidate'),
      {
        body: PlaceBoundaryCandidateSchema,
        response: { 200: PlaceBoundaryReviewSchema, ...failures },
        detail: detail('geo.place_boundary_candidate', 'geo:manage'),
      },
      async ({ actor, body, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          read(actor, 'geo:manage', job.deadline, (pool, evidence) =>
            readPlaceBoundaryCandidate(pool, body, evidence, job.deadline),
          ),
        );
        requireLiveJob(job);
        return result;
      },
    )
    .post(
      customMethod(places, 'proposeBoundary'),
      {
        headers,
        body: PlaceBoundaryProposalSchema,
        response: { 201: PlaceBoundaryCandidateSchema, ...writeFailures },
        detail: detail('geo.place_propose_boundary', 'geo:import', true, 192 * 1024),
      },
      async ({ actor, body, headers, job, admission, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          write(
            actor,
            'geo:import',
            'geo.place.propose_boundary',
            body,
            [],
            headers[IDEMPOTENCY_HEADER],
            job.deadline,
            (outcome) => session.record(outcome),
            (pool, input, command, evidence) => {
              const config = ready();
              if (!config.validateBoundary) throw new ProblemError('dependency_unavailable');
              const validateBoundary = config.validateBoundary.bind(config);
              return proposePlaceBoundary(pool, input, command, evidence, (geometry) =>
                validateBoundary(geometry, job.deadline),
              );
            },
          ),
        );
        set.status = 201;
        return result;
      },
    )
    .post(
      customMethod(places, 'adopt'),
      {
        headers,
        body: PlaceAdoptionSchema,
        response: { 200: adoptionResult, ...writeFailures },
        detail: detail('geo.place_adopt', 'geo:manage', true),
      },
      async ({ actor, body, headers, job, admission, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const related = body.parents.map(({ subjectId }) => subjectId);
        return admission.run('normal', job, () =>
          write(
            actor,
            'geo:manage',
            'geo.place.adopt',
            body,
            related,
            headers[IDEMPOTENCY_HEADER],
            job.deadline,
            (outcome) => session.record(outcome),
            adoptPlaceImport,
          ),
        );
      },
    )
    .post(
      customMethod(places, 'retire'),
      {
        headers,
        body: PlaceRetirementSchema,
        response: { 200: retirementResult, ...writeFailures },
        detail: detail('geo.place_retire', 'geo:manage', true),
      },
      async ({ actor, body, headers, job, admission, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const transition = body.transition;
        const related =
          transition.kind === 'split'
            ? transition.successorIds
            : transition.kind === 'merge'
              ? [transition.successorId]
              : [];
        return admission.run('normal', job, () =>
          write(
            actor,
            'geo:manage',
            'geo.place.retire',
            body,
            related,
            headers[IDEMPOTENCY_HEADER],
            job.deadline,
            (outcome) => session.record(outcome),
            retirePlace,
          ),
        );
      },
    );
}
