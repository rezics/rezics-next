import type { Pool, PoolClient } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionReadClientObservation } from '../database/read-snapshot.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { SubjectRedirectError } from './contract/subject-errors.ts';
import { authorizeVisibleSubjectInSnapshot } from './eligibility.ts';
import { withReadTransaction } from './read.ts';
import readReference from './read-anchored-subject-reference.sql';
import readRelated from './read-related.sql';
import { chooseLabel } from './language.ts';
import type { SubjectComponent } from './subject.ts';

/** Observe the pinned Subject's display label and home position under one current read decision. */
export async function readLabeledSubjectReference(
  pool: Pool,
  id: string,
  authorize: (client: PoolClient) => Promise<boolean>,
  deadline: number,
) {
  const route = routeOf(id);
  if (route === null) return null;
  return withReadTransaction(
    pool,
    async (client) => {
      const home = partitionOf(route);
      const { partition } = await partitionReadClientObservation(client, home);
      const [row] = await readRelated.run(client, { partitions: [home], routes: [route], subject_ids: [id] });
      if (!row || row.visibility !== 'visible') return null;
      if (!(await authorizeVisibleSubjectInSnapshot(pool, client, id, row.security_revision, authorize))) return null;
      if (row.redirect) throw new SubjectRedirectError(id, row.redirect);
      return {
        id: row.id,
        label: chooseLabel(row.labels as Record<string, string>, []),
        component: { partition: home, epoch: partition.epoch, position: partition.position },
      };
    },
    deadline,
  );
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
      const home = partitionOf(route);
      const source = await nativeSourceQuery(client, readReference, { route, subject_id: id, partition_no: home });
      if (!source || !(await authorizeVisibleSubjectInSnapshot(pool, client, id, source.revision, authorize)))
        return null;
      if (source.redirect) throw new SubjectRedirectError(id, source.redirect);
      return {
        id: source.id,
        component: { partition: home, epoch: source.epoch, position: BigInt(source.position) },
      };
    },
    requestDeadline,
  );
}
