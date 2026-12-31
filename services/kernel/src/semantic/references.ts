import type { Pool, PoolClient } from 'pg';
import { readPartition } from '../partition/partition.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { SubjectRedirectError } from './contract/subject-errors.ts';
import { withReadTransaction } from './read.ts';
import readClaim from './bulk-read-claim.sql';
import readReference from './read-subject-reference.sql';
import readVisibility from './read-visibility.sql';
import type { SubjectComponent } from './subject.ts';

/** Resolve one routed import identifier. The caller still observes the claimed
 * original for the reader before offering it as a Library target.
 */
export async function readImportedSubjectClaim(
  client: Pick<PoolClient, 'query'>,
  input: Readonly<{ route: number; source: string; externalId: string }>,
) {
  const claim = await readClaim.run(client, {
    route: input.route,
    source: input.source,
    external_id: input.externalId,
  });
  return claim ? { subjectId: claim.subject_id } : null;
}

/** Existence of the exact visible source is one part of an anchor. The owner still checks access
 * to the source and reanchors any redirect before use. */
export function readVisibleSubjectPoint(client: Pick<PoolClient, 'query'>, route: number, id: string) {
  return nativeSourceQuery(client, readReference, { route, subject_id: id });
}

/** Authorize the source identity in its snapshot; callers reanchor redirects independently. */
export async function readSubjectReference(
  pool: Pool,
  id: string,
  authorize: (client: PoolClient) => Promise<boolean>,
  requestDeadline?: number,
): Promise<{ id: string; component: SubjectComponent } | null> {
  const route = routeOf(id);
  if (route === null) return null;
  return withReadTransaction(
    pool,
    async (client) => {
      const partition = await readPartition(client, partitionOf(route));
      if (!partition) return null;
      const source = await readVisibleSubjectPoint(client, route, id);
      if (!source || !(await authorize(client))) return null;
      if (source.redirect) throw new SubjectRedirectError(id, source.redirect);
      return {
        id: source.id,
        component: { partition: partition.partitionNo, epoch: partition.epoch, position: partition.position },
      };
    },
    requestDeadline,
  );
}

/** Read the accepting type and security revision on the already authorized reference snapshot. */
export async function readSubjectReferenceVersion(client: Pick<PoolClient, 'query'>, id: string) {
  const route = routeOf(id);
  if (route === null) return null;
  const state = await readVisibility.run(client, { route, subject_id: id });
  return state?.visibility === 'visible' && typeof state.type === 'string' && typeof state.securityRevision === 'string'
    ? { acceptingType: state.type, securityRevision: state.securityRevision }
    : null;
}
