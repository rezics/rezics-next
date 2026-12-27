import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import contributor from './facet-contributors.sql';
import seal from './facet-contributors-seal.sql';
import current from './facet-contributors-current.sql';

type Contributor = Readonly<{ route: number; subject: string }>;

function seek(property: string, after: Contributor | null) {
  return {
    property,
    after_route: after?.route ?? -1,
    after_id: after?.subject ?? '00000000-0000-0000-0000-000000000000',
  };
}

/** Raw originals only. The native projection and disclosure readers decide eligibility. */
export async function readFacetContributors(
  client: Pick<Pool, 'query'>,
  property: string,
  after: Contributor | null,
  limit: number,
  settle = false,
): Promise<{ subjects: Contributor[]; complete: boolean; generation: string } | undefined> {
  if (!property || limit !== 1 || (after && routeOf(after.subject) !== after.route)) return;
  const row = await nativeSourceQuery(client, settle ? seal : contributor, seek(property, after));
  if (!row || !row.generation) return;
  const { route, subject, generation } = row;
  if (subject === null && route === null) return { subjects: [], complete: true, generation };
  if (subject === null || route === null || routeOf(subject) !== route) return;
  return { subjects: [{ route, subject }], complete: false, generation };
}

/** Only for a complete, retained contributor walk. This does not authorize its values. */
export async function readCurrentFacetContributors(
  client: Pick<Pool, 'query'>,
  property: string,
  after: Contributor | null,
  generation: string,
): Promise<'current' | 'changed' | 'unready'> {
  if (!property || !generation || (after && routeOf(after.subject) !== after.route)) return 'unready';
  const row = await nativeSourceQuery(client, current, { ...seek(property, after), generation });
  return row?.status === 'current' || row?.status === 'changed' ? row.status : 'unready';
}
