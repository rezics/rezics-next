import type { Pool } from 'pg';
import { AccessUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { systemCommunityAmbient } from '../community/ambient.ts';
import { readPublication } from '../community/publication-reads.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { Access, Actor } from '../request/access.ts';
import { readGeoActivityPlaces } from '../semantic/geo-activity-places.ts';
import { routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';

const anonymous: Actor = { kind: 'anonymous' };
const deadlineError = () => new AccessUnavailableError('deadline');

type Dependencies = Readonly<{ pool: Pool; access: Access; routeKey: Uint8Array; clock: () => Date }>;
type ActivityInput = Readonly<{
  targetId: string;
  publicationId: string;
  realmId?: string;
  actor?: Actor;
  deadline: number;
}>;
type Activity = Readonly<{ targetId: string; placeIds: readonly string[] }>;

/** Bind current Community publication and ordinary Semantic location relations for Geo notifications. */
export function createGeoSubscriptionActivity(deps: Dependencies) {
  const ring = { current: 1, keys: new Map([[1, deps.routeKey]]) } satisfies KeyRing;
  const publication = { ...deps, ...systemCommunityAmbient };

  return {
    async read(input: ActivityInput): Promise<Activity | null> {
      const { targetId, publicationId, actor, deadline } = input;
      const targetRoute = routeOf(targetId);
      const publicationRoute = routeOf(publicationId);
      if (targetRoute === null || publicationRoute === null) return null;
      if (input.realmId !== undefined && routeOf(input.realmId) !== publicationRoute) return null;
      const realmId = await withBoundedReadConnection(
        deps.pool,
        deadline,
        async (client) => {
          const { rows } = await client.query<{ realm_id: string }>(
            `SELECT realm_id::text AS realm_id FROM community.publication
             WHERE route=$1 AND publication_id=$2 AND subject_id=$3 AND verdict='adopt'`,
            [publicationRoute, publicationId, targetId],
          );
          return rows[0]?.realm_id;
        },
        { deadlineError },
      );
      if (!realmId || (input.realmId !== undefined && input.realmId !== realmId)) return null;

      const isCurrent = async (viewer: Actor) => {
        requireAccessDeadline(deadline);
        const current = await readPublication(publication, realmId, targetId, { actor: viewer, deadline });
        requireAccessDeadline(deadline);
        return current?.publicationId === publicationId;
      };
      if (!(await isCurrent(anonymous))) return null;

      const publicPlaces = await readGeoActivityPlaces(deps, ring, targetId, targetRoute, anonymous, deadline);
      if (publicPlaces === null) return null;
      let placeIds = publicPlaces;
      if (actor?.kind === 'account') {
        if (publicPlaces.length) {
          const viewerPlaces = await readGeoActivityPlaces(deps, ring, targetId, targetRoute, actor, deadline);
          if (viewerPlaces === null) return null;
          const visible = new Set(viewerPlaces);
          placeIds = publicPlaces.filter((id) => visible.has(id));
        }
      }

      if (!(await isCurrent(anonymous)) || (actor?.kind === 'account' && !(await isCurrent(actor)))) return null;
      // The Work Subject ID can also have a direct Geo selection. Geo checks that
      // selection independently, and placeIds contains only admitted Place relations.
      return { targetId, placeIds };
    },
  };
}
