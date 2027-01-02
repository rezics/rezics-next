import type { Pool } from 'pg';
import { ProblemError } from '../../http/problem-error.ts';
import { readNativePartitionCoverage } from '../../partition/partition.ts';
import { routeOf } from '../../route/route.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { query } from './operation.ts';
import target from './follow-target.sql';

type Target = { id: string; versionId: string; visibility: 'public' | 'unlisted'; name: string };

/** Library can only follow the public identity. Team access never makes a private Page eligible. */
export async function readFollowablePage(pool: Pool, id: string, deadline: number): Promise<Target | null> {
  const route = routeOf(id);
  if (route === null) return null;
  return withReadTransaction(
    pool,
    async (tx) => {
      if (!(await readNativePartitionCoverage(tx))) throw new ProblemError('partition_unavailable');
      return (await query<Target>(tx)(target, { route, page: id })).rows[0] ?? null;
    },
    deadline,
  );
}
