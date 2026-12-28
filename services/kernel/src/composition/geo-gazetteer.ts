import type { Pool } from 'pg';
import { admitGroup, authorizeExposureGroup } from '../access/gates/admission.ts';
import { GEO_IMPORT_GATE, GEO_MANAGE_GATE, GEO_READ_GATE } from '../access/gates/catalogue.ts';
import { resourceAuthorization } from '../access/resource-authorization.ts';
import { authoritativeTimeValue } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import {
  createNativePlacePinEvidence,
  createNativePlaceReadEvidence,
  createNativePlaceWriteEvidence,
  validateBoundaryWithGeoCore,
  readPlaceGeometryPins,
} from '../geo/gazetteer/index.ts';
import type { PlaceRoutePorts } from '../geo/gazetteer/http.ts';
import type { GeoSpatialProjection, SelectedLocation } from '../geo/reader.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, type Access, type Actor, type AccessCheck, type Resource } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { globalContextAnchor } from '../semantic/context.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { composeGeoReader, type KernelGeoDependencies } from './geo.ts';
import type { KeyRing } from '../tokens/seal.ts';

export function readNativeGeoSelection(
  deps: {
    pool: Pool;
    routeKey: Uint8Array;
    access: () => Access;
    actor: Actor;
    deadline: number;
    administrativeArea?: string;
  },
  exactVersions: readonly SelectedLocation[],
) {
  const { pool, routeKey, access, actor, deadline } = deps;
  const evidence = createNativePlacePinEvidence({
    pool,
    routeKey,
    deadline,
    prepareSubjectRead: (resource) => accessCheck(access(), actor, 'subject:read', resource, { pool, deadline }),
  });
  return readPlaceGeometryPins(pool, exactVersions, evidence, deadline, {
    ...(deps.administrativeArea === undefined ? {} : { administrativeArea: deps.administrativeArea }),
  });
}

export function composeGeoGazetteer(deps: {
  pool: Pool;
  routeKey: Uint8Array;
  cursorKeys: KeyRing;
  access: () => Access;
  clock: () => Date;
  projection: GeoSpatialProjection;
}) {
  const group = { 'geo:read': GEO_READ_GATE, 'geo:import': GEO_IMPORT_GATE, 'geo:manage': GEO_MANAGE_GATE } as const;
  const { pool, routeKey, access, projection, clock } = deps;
  const prepareSubjectRead = (actor: Actor, resource: Resource, deadline: number) =>
    accessCheck(access(), actor, 'subject:read', resource, { pool, deadline });

  const readSelection: KernelGeoDependencies['readSelection'] = (actor, exactVersions, deadline) =>
    readNativeGeoSelection({ pool, routeKey, access, actor, deadline }, exactVersions);
  const geo = { projection, readSelection };
  const reader = composeGeoReader({ ...deps, ...geo });

  function evidence(actor: Actor, deadline: number) {
    return createNativePlaceReadEvidence(
      {
        pool,
        routeKey,
        deadline,
        prepareSubjectRead: (resource) => prepareSubjectRead(actor, resource, deadline),
      },
      async ({ coordinate, radiusMeters, limit }) => {
        const page = await reader.query(
          actor,
          {
            window: { kind: 'radius', center: [coordinate[0], coordinate[1]], radiusMeters },
            limit,
          },
          deadline,
        );
        return {
          items: page.items.flatMap((item) =>
            item.kind === 'feature' && item.distanceMeters !== undefined
              ? [
                  {
                    subjectId: item.location.subjectId,
                    geometryVersionId: item.location.versionId,
                    distanceMeters: item.distanceMeters,
                  },
                ]
              : [],
          ),
          partial: page.next !== null,
        };
      },
    );
  }

  const places: PlaceRoutePorts = {
    pool,
    readEvidence: evidence,
    validateBoundary: (geometry, deadline) =>
      validateBoundaryWithGeoCore({ evaluate: (input) => projection.evaluate(input, deadline) }, geometry),
    async assertAccess(actor, action, deadline) {
      await admitGroup({ pool, access, clock, actor, group: group[action], clientAction: action, deadline });
      if (action === 'geo:read') return;
      const check = await accessCheck(access(), actor, action, globalContextAnchor.resource, { pool, deadline });
      if (!(await withBoundedReadConnection(pool, deadline, check))) throw new ProblemError('forbidden');
    },
    authorization(actor, action, subjectId, deadline) {
      const route = routeOf(subjectId);
      if (route === null) throw new ProblemError('invalid_request');
      const native = resourceAuthorization({
        access: access(),
        actor,
        action,
        anchor: globalContextAnchor,
        context: { pool, deadline, partition: partitionOf(route) },
      });
      return {
        ...native,
        async prepare(attempt) {
          const time = attempt.time;
          if (
            !(await authorizeExposureGroup({
              access: access(),
              actor,
              group: group[action],
              clientAction: action,
              context: { pool, deadline, time },
              at: authoritativeTimeValue(time),
            }))
          )
            throw new ProblemError('platform_closed');
          const resource = { route, id: subjectId };
          const read =
            action === 'geo:import'
              ? await evidence(actor, deadline).canReadSubject(subjectId)
              : await withBoundedReadConnection(
                  pool,
                  deadline,
                  await prepareSubjectRead(
                    actor,
                    { ...resource, eligibility: subjectReadEligibility(resource) },
                    deadline,
                  ),
                );
          if (!read) throw new ProblemError('not_found');
          return native.prepare?.(attempt);
        },
      };
    },
    async writeEvidence(actor, deadline, subjectIds) {
      const checks = new Map<string, AccessCheck>();
      for (const id of new Set(subjectIds)) {
        const route = routeOf(id);
        if (route === null) throw new ProblemError('invalid_request');
        const resource = { route, id };
        checks.set(
          id,
          await prepareSubjectRead(actor, { ...resource, eligibility: subjectReadEligibility(resource) }, deadline),
        );
      }
      return createNativePlaceWriteEvidence({
        routeKey,
        authorizeSubjectWrite: async (tx, { id }) => (await checks.get(id)?.(tx)) ?? false,
      });
    },
  };
  return { geo, places };
}
