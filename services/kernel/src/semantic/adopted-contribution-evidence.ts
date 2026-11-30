import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import readAdoption from './adopted-contribution-evidence.sql';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';

export type AdoptedContributionEvidence = Readonly<{ sourceId: string; accountId: string }>;

/** Read newly adopted contributions that remain selected and disclosed in the worker's source snapshot. */
export async function readAdoptedContributionEvidence(
  client: AccessClient,
  { subjectId, revision }: Readonly<{ subjectId: string; revision: number }>,
): Promise<readonly AdoptedContributionEvidence[]> {
  const route = routeOf(subjectId);
  if (route === null || !Number.isInteger(revision) || revision < 1 || revision > 2_147_483_647) return [];
  return readAdoption.run(client, {
    route,
    partition_no: partitionOf(route),
    subject_id: subjectId,
    revision,
    context_id: GLOBAL_SUBJECT_CONTEXT,
  });
}
