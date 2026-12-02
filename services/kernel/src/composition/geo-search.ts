import type { Pool } from 'pg';
import type { GeoSpatialProjection } from '../geo/reader.ts';
import { ProblemError } from '../http/problem-error.ts';
import { createSearchGeoSource } from '../search/geo-source.ts';
import { admitGeoRead, readCurrentGeoDisclosure } from './geo.ts';
import { readNativeGeoSelection } from './geo-gazetteer.ts';

export function composeGeoSearch(deps: { pool: Pool; projection: GeoSpatialProjection; clock: () => Date }) {
  const { pool, projection, clock } = deps;
  return createSearchGeoSource({
    pool,
    projection,
    admit(reader) {
      if (reader.actor?.kind !== 'account') throw new ProblemError('platform_closed');
      return admitGeoRead({ pool, access: () => reader.access, clock }, reader.actor, reader.deadline);
    },
    disclose(reader, versions) {
      if (reader.actor?.kind !== 'account') throw new ProblemError('platform_closed');
      const { actor, routeKey, deadline } = reader;
      const access = () => reader.access;
      return readCurrentGeoDisclosure(
        {
          pool,
          routeKey,
          access,
          clock,
          readSelection: (actor, exactVersions, deadline) =>
            readNativeGeoSelection({ pool, routeKey, access, actor, deadline }, exactVersions),
        },
        actor,
        versions,
        deadline,
      );
    },
  });
}
