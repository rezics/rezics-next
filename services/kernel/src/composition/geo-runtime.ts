import type { Pool } from 'pg';
import {
  createNativePlacePinEvidence,
  projectPlaceSelection,
  readAdoptedPlaceVersion,
} from '../geo/gazetteer/index.ts';
import { GEO_SUBSCRIPTION_SOURCE_CHANGED } from '../library/geo-subscription-events.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, type Access, type Actor } from '../request/access.ts';
import { deadlineFor } from '../request/deadline.ts';
import { routeOf } from '../route/route.ts';
import { readMembershipRouteKey } from '../access/membership-work-config.ts';
import type { WorkModule } from '../work/registry.ts';
import { geoSubscriptionsWorkModule, type GeoSubscriptionNativeSources } from './geo-subscription-native.ts';
import { readNativeGeoSelection } from './geo-gazetteer.ts';
import { createGeoProjection, geoServiceClient, readGeoServiceConfig } from './geo-transport.ts';

export function geoSubscriptionSources(deps: {
  pool: Pool;
  routeKey: Uint8Array;
  access: () => Access;
  spatial: GeoSubscriptionNativeSources['spatial'];
}): GeoSubscriptionNativeSources {
  const { pool, access, routeKey, spatial } = deps;
  return {
    spatial,
    readSelection: (actor, exactVersions, deadline) =>
      readNativeGeoSelection({ ...deps, deadline, actor }, exactVersions),
    async readPlaceVersion(subjectId, versionId, deadline) {
      const version = await readAdoptedPlaceVersion(pool, { subjectId, versionId }, deadline);
      if (!version) return null;
      const actor: Actor = { kind: 'anonymous' };
      const source = createNativePlacePinEvidence({
        pool,
        routeKey,
        deadline,
        prepareSubjectRead: (resource) => accessCheck(access(), actor, 'subject:read', resource, { pool, deadline }),
      });
      if (!(await source.isSourceCurrent(version.source))) return null;
      return version.location?.geometry.type === 'Point' ? version : { ...version, location: null };
    },
  };
}

export const geoWorkModule: WorkModule = {
  name: 'geo',
  async register(context) {
    const config = readGeoServiceConfig(context.env);
    context.addEffects([
      {
        name: 'geo_place_projection',
        types: [GEO_SUBSCRIPTION_SOURCE_CHANGED],
        async run(event) {
          const data = event.data as { kind?: unknown; targetId?: unknown } | null;
          if (data?.kind !== 'place') return;
          const id = data.targetId;
          if (typeof id !== 'string' || routeOf(id) === null) throw new ProblemError('invalid_request');
          if (!config) throw new ProblemError('dependency_unavailable');
          const deadline = deadlineFor(4000);
          const open = () => geoServiceClient(config, deadline);
          await projectPlaceSelection(
            context.pool,
            {
              select: (input) => open().select(input),
              invalidate: (input) => open().invalidate(input),
            },
            id,
            deadline,
          );
        },
      },
    ]);
    if (!config) return;

    const routeKey = readMembershipRouteKey(context.env);
    await geoSubscriptionsWorkModule(
      geoSubscriptionSources({
        pool: context.pool,
        routeKey,
        access: () => context.getAuthorization().access,
        spatial: createGeoProjection(config),
      }),
    ).register(context);
  },
};
