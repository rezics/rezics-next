import type { GeoBatchPage, GeoLocation, GeoQuery, GeoWindow } from '@rezics/geo-contract';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import { ProblemError } from '../http/problem-error.ts';
import { registerGeoSubscriptionWork } from '../library/geo-subscription-work.ts';
import type { WorkModule } from '../work/registry.ts';
import { createGeoSubscriptionActivity } from './geo-subscription-activity.ts';
import { composeGeoSubscriptions, type GeoSubscriptionDependencies } from './geo-subscription.ts';

interface Spatial {
  readMany(input: { subjectIds: string[] }, deadline: number): Promise<GeoBatchPage>;
  candidates(
    input: GeoQuery,
    marker: undefined,
    deadline: number,
  ): Promise<{
    items: readonly { location: GeoLocation }[];
    next: string | null;
  }>;
  evaluate(
    input: { window: GeoWindow; location: Pick<GeoLocation, 'geometry'> },
    deadline: number,
  ): Promise<{ matches: boolean }>;
}

export type GeoSubscriptionNativeSources = Pick<GeoSubscriptionDependencies, 'readSelection' | 'readPlaceVersion'> & {
  spatial: Spatial;
};

export function composeNativeGeoSubscriptions(
  dependencies: Pick<GeoSubscriptionDependencies, 'pool' | 'access' | 'routeKey' | 'clock'> &
    GeoSubscriptionNativeSources,
) {
  const { spatial, pool, access, routeKey, clock } = dependencies;
  const activity = () => createGeoSubscriptionActivity({ pool, access: access(), routeKey, clock });
  return composeGeoSubscriptions({
    ...dependencies,
    async readLocations(ids, deadline) {
      return (await spatial.readMany({ subjectIds: [...ids] }, deadline)).locations;
    },
    async containingAreas(point, cursor, deadline) {
      const page = await spatial.candidates(
        { window: { kind: 'contains', point }, limit: 1, ...(cursor === null ? {} : { cursor }) },
        undefined,
        deadline,
      );
      if (page.items.length === 0) {
        if (page.next !== null) throw new ProblemError('dependency_unavailable');
        return null;
      }
      if (page.items.length !== 1) throw new ProblemError('dependency_unavailable');
      return { id: page.items[0]!.location.subjectId, next: page.next };
    },
    async matches(window, { geometry }, deadline) {
      return (await spatial.evaluate({ window, location: { geometry } }, deadline)).matches;
    },
    async readActivityPlaces(targetId, publicationId, actor, deadline) {
      const publication = await activity().read({ targetId, publicationId, deadline, ...(actor ? { actor } : {}) });
      return publication?.placeIds ?? null;
    },
  });
}

export function geoSubscriptionsWorkModule(sources: GeoSubscriptionNativeSources): WorkModule {
  return {
    name: 'geo-subscriptions',
    async register(context) {
      const { routeKey } = readMembershipWorkConfig(context.env);
      const { sourcePage } = composeNativeGeoSubscriptions({
        ...sources,
        pool: context.pool,
        access: () => context.getAuthorization().access,
        routeKey,
        clock: context.clock,
      });
      await registerGeoSubscriptionWork(context, { sourcePage });
    },
  };
}
