import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import contributor from './facet-contributors.sql';

type Contributor = Readonly<{ route: number; subject: string }>;

/** Raw originals only. The native projection and disclosure readers decide eligibility. */
export async function readFacetContributors(
  client: Pick<Pool, 'query'>,
  property: string,
  after: Contributor | null,
  limit: number,
): Promise<{ subjects: Contributor[]; complete: boolean; generation: string } | undefined> {
  if (!property || limit !== 1 || (after && routeOf(after.subject) !== after.route)) return;
  const row = await nativeSourceQuery(client, contributor, {
    property,
    after_route: after?.route ?? -1,
    after_id: after?.subject ?? '00000000-0000-0000-0000-000000000000',
  });
  if (!row || !row.generation) return;
  const { route, subject, generation } = row;
  if (subject === null && route === null) return { subjects: [], complete: true, generation };
  if (subject === null || route === null || routeOf(subject) !== route) return;
  return { subjects: [{ route, subject }], complete: false, generation };
}
