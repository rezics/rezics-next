import type { Pool } from 'pg';
import { AccessUnavailableError, CommandUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { accessCheck } from '../request/access-check.ts';
import type { Access, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { ITEM_FACT_LIMIT } from './contract/item-values.ts';
import { SubjectNotFoundError, SubjectRedirectError } from './contract/subject-errors.ts';
import { boundedActiveRelease } from './definitions.ts';
import { relatedReadEligibility, subjectReadEligibility } from './eligibility.ts';
import { isRelationProperty } from './item.ts';
import { waitForSubjectLinks } from './link-freshness.ts';
import { listSubjectRelations } from './links.ts';
import { readStatementAs } from './statement-disclosure.ts';
import { summaryAuthorization } from './summaries.ts';
import { matchesTarget } from './targets.ts';
import type { KeyRing } from '../tokens/seal.ts';

const LOCATION = 'schema:location';
const PLACE = 'schema:Place';
const PLACE_LIMIT = 19;
// A direct Subject selection is the twentieth possible location. Refuse disclosure
// unless the bounded native relation walk establishes the complete Place set.
const RELATION_PAGE_SIZE = 100;
const PAGE_LIMIT = Math.ceil(ITEM_FACT_LIMIT / RELATION_PAGE_SIZE);
const deadlineError = () => new AccessUnavailableError('deadline');

type Dependencies = Readonly<{ pool: Pool; access: Access; routeKey: Uint8Array }>;

/** Read the complete bounded set of currently visible Place relations for one activity viewer. */
export async function readGeoActivityPlaces(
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
