import type { Pool, PoolClient } from 'pg';
import type { AuthoritativeTime } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { readPartition } from '../partition/partition.ts';
import { accessCheck, type Access, type AccessClient, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { SubjectRedirectError } from './contract/subject-errors.ts';
import { subjectReadEligibility } from './eligibility.ts';
import { withReadTransaction } from './read.ts';
import { redirectOf } from './subject-redirect.ts';
import { importedSubjectId } from './reviewed-game-claim.ts';
import readReference from './read-subject-reference.sql';
import readVisibility from './read-visibility.sql';
import type { SubjectComponent } from './subject.ts';

/** Resolve one routed import identifier. The caller still observes the claimed
 * original for the reader before offering it as a Library target.
 */
export async function readImportedSubjectClaim(
  client: Pick<PoolClient, 'query'>,
  input: Readonly<{ route: number; source: string; externalId: string; routeKey?: Uint8Array; lock?: boolean }>,
) {
  const subjectId = await importedSubjectId(
    client,
    { route: input.route, source: input.source, external_id: input.externalId },
    input.routeKey,
    input.lock,
  );
  return subjectId ? { subjectId } : null;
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

/** Resolve the original holder on the same snapshot as its usage, including before the first upload.
 * Following a redirect would both disclose the survivor and lend it the old holder's allowance.
 */
export async function prepareSubjectStorageType(
  deps: { pool: Pool; access: Access },
  actor: Actor,
  id: string,
  deadline: number,
): Promise<(client: AccessClient, time?: AuthoritativeTime) => Promise<string | null>> {
  const route = routeOf(id);
  if (route === null) return async () => null;
  const subject = { route, id };
  const check = await accessCheck(
    deps.access,
    actor,
    'subject:read',
    { ...subject, eligibility: subjectReadEligibility(subject) },
    { pool: deps.pool, deadline },
  );
  return async (client, time) => {
    await partitionReadClient(client, partitionOf(route));
    if (!(await check(client, time)) || (await redirectOf(client, id))) return null;
    return (await readSubjectReferenceVersion(client, id))?.acceptingType ?? null;
  };
}
