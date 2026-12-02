import { readPlaceAdministrativeCandidates } from '../geo/gazetteer/reads.ts';
import type { Pool } from 'pg';
import { readGeoSearchReaderCut } from '../access/geo-search-reader-cut.ts';
import type { GeoSpatialProjection } from '../geo/reader.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { LeafOptions } from '../semantic/scope-leaf-evidence.ts';
import type { SelectedLocation } from '../geo/reader.ts';
import { createSearchGeoSource } from '../search/geo-source.ts';
import { admitGeoRead, readCurrentGeoDisclosure } from './geo.ts';
import { readNativeGeoSelection } from './geo-gazetteer.ts';

export function composeGeoSearch(deps: { pool: Pool; projection: GeoSpatialProjection; clock: () => Date }) {
  const { pool, projection, clock } = deps;
  function disclose(reader: LeafOptions, versions: readonly SelectedLocation[], administrativeArea?: string) {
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
          readNativeGeoSelection(
            {
              pool,
              routeKey,
              access,
              actor,
              deadline,
              ...(administrativeArea === undefined ? {} : { administrativeArea }),
            },
            exactVersions,
          ),
      },
      actor,
      versions,
      deadline,
    );
  }

  return createSearchGeoSource({
    pool,
    projection,
    admit(reader) {
      if (reader.actor?.kind !== 'account') throw new ProblemError('platform_closed');
      return admitGeoRead({ pool, access: () => reader.access, clock }, reader.actor, reader.deadline);
    },
    readerAuthority(reader) {
      if (reader.actor?.kind !== 'account' || !reader.actor.scopes.includes('subject:read'))
        throw new ProblemError('forbidden');
      return readGeoSearchReaderCut(reader.access, reader.actor, { pool, deadline: reader.deadline }, clock);
    },
    disclose: (reader, versions) => disclose(reader, versions),
    discloseAdministrative: (reader, versions, area) => disclose(reader, versions, area),
    administrativeCandidates: (reader, area, limit) =>
      readPlaceAdministrativeCandidates(pool, area, limit, reader.deadline),
  });
}
