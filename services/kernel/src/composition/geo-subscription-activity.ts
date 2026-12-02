import type { Pool } from 'pg';
import { AccessUnavailableError, CommandUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { systemCommunityAmbient } from '../community/ambient.ts';
import { readPublication } from '../community/publication.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { accessCheck } from '../request/access-check.ts';
import type { Access, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { ITEM_FACT_LIMIT } from '../semantic/contract/item-values.ts';
import { SubjectNotFoundError, SubjectRedirectError } from '../semantic/contract/subject-errors.ts';
import { boundedActiveRelease } from '../semantic/definitions.ts';
import { relatedReadEligibility, subjectReadEligibility } from '../semantic/eligibility.ts';
import { isRelationProperty } from '../semantic/item.ts';
import { waitForSubjectLinks } from '../semantic/link-freshness.ts';
import { listSubjectRelations } from '../semantic/links.ts';
import { readStatementAs } from '../semantic/statement-disclosure.ts';
import { summaryAuthorization } from '../semantic/summaries.ts';
import { matchesTarget } from '../semantic/targets.ts';
import type { KeyRing } from '../tokens/seal.ts';

const LOCATION = 'schema:location';
const PLACE = 'schema:Place';
const PLACE_LIMIT = 19;
// A direct Subject selection is the twentieth possible location. Refuse disclosure
// unless the bounded native relation walk establishes the complete Place set.
const RELATION_PAGE_SIZE = 100;
const PAGE_LIMIT = Math.ceil(ITEM_FACT_LIMIT / RELATION_PAGE_SIZE);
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

async function currentPlaces(
  deps: Dependencies,
  ring: KeyRing,
  targetId: string,
  route: number,
  actor: Actor,
  deadline: number,
): Promise<readonly string[] | null> {
  const active = await boundedActiveRelease(deps.pool, deadline, deadlineError);
  if (!active) throw new AccessUnavailableError('contention');
  if (!isRelationProperty(active.release, LOCATION) || !Object.hasOwn(active.release.types, PLACE)) return [];

  const partition = partitionOf(route);
  const home = await withBoundedReadConnection(deps.pool, deadline, (client) => readPartition(client, partition), {
    deadlineError,
  });
  if (!home) throw new CommandUnavailableError('contention', partition);
  if (home.writeState === 'moved') throw new CommandUnavailableError('moved', partition, home.movedTo);
  const anchor = { partition, epoch: home.epoch, position: home.position };
  const caughtUp = await waitForSubjectLinks(
    deps.pool,
    [anchor],
    targetId,
    deadline,
    [],
    undefined,
    undefined,
    true,
    anchor,
  );
  if (!caughtUp) throw new CommandUnavailableError('contention', partition);

  const context = { pool: deps.pool, deadline };
  const holder = { route, id: targetId, eligibility: subjectReadEligibility({ route, id: targetId }) };
  const related = summaryAuthorization(async (id, batch) => {
    const resource = { route: routeOf(id)!, id };
    return accessCheck(
      deps.access,
      actor,
      'subject:read',
      { ...resource, eligibility: relatedReadEligibility(resource, batch) },
      context,
    );
  });

  const places = new Set<string>();
  let cursor: string | undefined;
  try {
    for (let pageIndex = 0; pageIndex < PAGE_LIMIT; pageIndex++) {
      requireAccessDeadline(deadline);
      const authorize = await accessCheck(deps.access, actor, 'subject:read', holder, context);
      const page = await readStatementAs(deps.pool, deps.access, actor, deadline, () =>
        listSubjectRelations(deps.pool, ring, {
          routeKey: deps.routeKey,
          subject: targetId,
          property: LOCATION,
          limit: RELATION_PAGE_SIZE,
          ...(cursor === undefined ? {} : { cursor }),
          release: active.release,
          releasePin: active.digest,
          seen: [anchor],
          caughtUp,
          deadline,
          authorize,
          authorizeSummary: related,
        }),
      );
      if (page.component.epoch !== home.epoch) throw new CommandUnavailableError('contention', partition);
      for (const relation of page.relations) {
        if (
          relation.target &&
          relation.summary?.id === relation.target &&
          matchesTarget(active.release, relation.summary.type, [PLACE]) &&
          relation.statement.rank !== 'deprecated'
        )
          places.add(relation.target);
      }
      if (places.size > PLACE_LIMIT) return null;
      if (page.next === null) return [...places].sort();
      cursor = page.next;
    }
  } catch (error) {
    if (error instanceof SubjectNotFoundError || error instanceof SubjectRedirectError) return null;
    throw error;
  }
  return null;
}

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

      const publicPlaces = await currentPlaces(deps, ring, targetId, targetRoute, anonymous, deadline);
      if (publicPlaces === null) return null;
      let placeIds = publicPlaces;
      if (actor?.kind === 'account') {
        if (publicPlaces.length) {
          const viewerPlaces = await currentPlaces(deps, ring, targetId, targetRoute, actor, deadline);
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
