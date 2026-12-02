import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import {
  GEO_DEFAULT_LIMIT,
  type GeoCluster,
  type GeoClusterPage,
  type GeoScopedClusterRequest,
} from '@rezics/geo-contract';
import { ProblemError } from '../http/problem-error.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { decodeSearchCursor, encodeSearchCursor, type SearchCursorBinding } from './cursor.ts';
import type { SearchGeoPin } from './geo-contract.ts';

function restart(): never {
  throw new ProblemError('search_restart_required');
}

/** A cluster cursor authenticates the selection before ranked traversal and the exact private population before output. */
export async function openScopedGeoClusters({
  cursors,
  binding,
  request,
  cut,
  now,
}: {
  cursors: KeyRing;
  binding: SearchCursorBinding;
  request: GeoScopedClusterRequest;
  cut: { generation: number; indexUuid: string; geo: string };
  now: number;
}) {
  const { viewport, zoom, limit = GEO_DEFAULT_LIMIT, cursor } = request;
  const scope = {
    ...binding,
    operation: 'subjects.search.geo_clusters',
    request: { member: binding.request, viewport, zoom, limit, geo: cut.geo },
  };
  let after: { cell: string; population: string } | undefined;
  if (cursor !== undefined) {
    const decoded = await decodeSearchCursor(cursors, scope, cursor, now);
    if (!decoded.ok || decoded.generation !== cut.generation || decoded.indexUuid !== cut.indexUuid) restart();
    const [cell, population] = decoded.after;
    if (decoded.after.length !== 2 || typeof cell !== 'string' || typeof population !== 'string') restart();
    after = { cell, population };
  }
  return async (pins: readonly SearchGeoPin[], cells: GeoCluster[]): Promise<GeoClusterPage> => {
    const population = createHash('sha256').update(canonicalize({ pins, cells })!).digest('base64url');
    let start = 0;
    if (after) {
      if (after.population !== population) restart();
      const cell = after.cell;
      const index = cells.findIndex(({ cellId }) => cellId === cell);
      if (index < 0 || index >= cells.length - 1) restart();
      start = index + 1;
    }
    const items = cells.slice(start, start + limit);
    const next =
      start + items.length >= cells.length
        ? null
        : await encodeSearchCursor(
            cursors,
            scope,
            { generation: cut.generation, indexUuid: cut.indexUuid, after: [items.at(-1)!.cellId, population] },
            now,
          );
    return { items, next };
  };
}
