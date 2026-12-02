import type { Pool, PoolClient } from 'pg';
import type { CommandTransaction } from '../../command/command.ts';
import { partitionReadClient } from '../../database/read-snapshot.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccessCheck, Resource } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/contract.ts';
import { readAuthorizedSubjectIdentity, subjectReadEligibility } from '../../semantic/eligibility.ts';
import { FencePending, fencedIds } from '../../semantic/fences.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import type { PlaceGeometrySource } from './contract.ts';
import type { PlaceReadEvidence } from './reads.ts';
import type { PlaceSubject, PlaceWriteEvidence } from './writes.ts';

export type NativePlaceEvidence = {
  pool: Pool;
  routeKey: Uint8Array;
  deadline: number;
  /** Prepare the request actor's ordinary native subject:read check before the read snapshot. */
  prepareSubjectRead(resource: Resource): Promise<AccessCheck>;
  /** Verify the prepared subject:read check on the live command's transaction. */
  authorizeSubjectWrite(tx: CommandTransaction, resource: Resource): Promise<boolean>;
};

function readResource(route: number, id: string): Resource {
  const resource = { route, id };
  return { ...resource, eligibility: subjectReadEligibility(resource) };
}

/** One routed Subject point plus its newest redirect, on the caller's native snapshot. */
export async function readPlaceSubjectInSnapshot(
  client: Pick<PoolClient, 'query'>,
  subjectId: string,
): Promise<PlaceSubject | null> {
  const route = routeOf(subjectId);
  if (route === null) return null;
  await partitionReadClient(client, partitionOf(route));
  const { rows } = await client.query<PlaceSubject>(
    `SELECT s.type, latest.target::text AS redirect
       FROM semantic.subject AS s
       LEFT JOIN LATERAL (
         SELECT r.target FROM semantic.redirect AS r
         WHERE r.route = s.route AND r.subject_id = s.subject_id
         ORDER BY r.sequence DESC LIMIT 1
       ) AS latest ON true
       WHERE s.route = $1::integer AND s.subject_id = $2::uuid AND s.visibility = 'visible'`,
    [route, subjectId],
  );
  return rows[0] ?? null;
}

async function isCurrentSource(
  client: Pick<PoolClient, 'query'>,
  routeKey: Uint8Array,
  source: PlaceGeometrySource,
): Promise<boolean> {
  try {
    // Content owns the tuple and its home. A pending or moved home does not prove the source clear.
    return (await fencedIds(client, routeKey, [{ id: source.external_id, source }], true)).size === 0;
  } catch (error) {
    if (error instanceof FencePending) throw new ProblemError('dependency_unavailable');
    throw error;
  }
}

type NativePlacePinInputs = Pick<NativePlaceEvidence, 'pool' | 'routeKey' | 'deadline' | 'prepareSubjectRead'>;

export function createNativePlacePinEvidence({
  pool,
  routeKey,
  deadline,
  prepareSubjectRead,
}: NativePlacePinInputs): Pick<PlaceReadEvidence, 'canReadSubject' | 'isSourceCurrent'> {
  return {
    async canReadSubject(subjectId) {
      const route = routeOf(subjectId);
      if (route === null) return false;
      const check = await prepareSubjectRead(readResource(route, subjectId));
      return withReadTransaction(
        pool,
        async (client) => {
          await partitionReadClient(client, partitionOf(route));
          const identity = await readAuthorizedSubjectIdentity(pool, client, route, subjectId, check);
          return identity !== null && identity.redirect === null;
        },
        deadline,
      );
    },
    isSourceCurrent: (source) =>
      withReadTransaction(pool, (client) => isCurrentSource(client, routeKey, source), deadline),
  };
}

export function createNativePlaceReadEvidence(
  config: NativePlacePinInputs,
  findNearby: PlaceReadEvidence['findNearby'],
): PlaceReadEvidence {
  return { ...createNativePlacePinEvidence(config), findNearby };
}

export function createNativePlaceWriteEvidence({
  routeKey,
  authorizeSubjectWrite,
}: Pick<NativePlaceEvidence, 'routeKey' | 'authorizeSubjectWrite'>): PlaceWriteEvidence {
  return {
    async inspectSubject(tx, subjectId) {
      const route = routeOf(subjectId);
      if (route === null) return null;
      const subject = await readPlaceSubjectInSnapshot(tx, subjectId);
      if (!subject || !(await authorizeSubjectWrite(tx, readResource(route, subjectId)))) return null;
      return subject;
    },
    // The command has one serializable database snapshot. Exact logical-home checks reuse it.
    isSourceCurrent: (tx, source) => isCurrentSource(tx, routeKey, source),
  };
}
