import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import readAdoption from './adopted-contribution-evidence.sql';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';

export type AdoptedContributionEvidence = Readonly<{ sourceId: string; accountId: string }>;

type AdoptionRevision = Readonly<{ subjectId: string; revision: number }>;
type IndependentSubject = Readonly<{ accountId: string; contextId: string; subjectId: string }>;
type IndependentAdoption = Readonly<{ sourceId: string; revision: number; adoptedAt: string }>;

async function readEvidence(
  client: AccessClient,
  {
    subjectId,
    revision = 0,
    contextId,
    independentFor = '',
  }: Readonly<{
    subjectId: string;
    revision?: number;
    contextId: string;
    independentFor?: string;
  }>,
) {
  const route = routeOf(subjectId);
  if (route === null) return [];
  return readAdoption.run(client, {
    route,
    partition_no: partitionOf(route),
    subject_id: subjectId,
    revision,
    context_id: contextId,
    independent_for: independentFor,
  });
}

function exactRevision(revision: number): boolean {
  return Number.isInteger(revision) && revision >= 1 && revision <= 2_147_483_647;
}

/** Read newly adopted contributions that remain selected and disclosed in the worker's source snapshot. */
export async function readAdoptedContributionEvidence(
  client: AccessClient,
  revision: AdoptionRevision,
): Promise<readonly AdoptedContributionEvidence[]> {
  if (!exactRevision(revision.revision)) return [];
  const rows = await readEvidence(client, { ...revision, contextId: GLOBAL_SUBJECT_CONTEXT });
  return rows.map(({ sourceId, accountId }) => ({ sourceId, accountId }));
}

/** Up to 32 current sourced proposals adopted by different direct accounts from the latest 64 subject revisions.
 * The consumer must authorize the exact Context and its source audience. */
export async function listIndependentAdoptedContributionEvidence(
  client: AccessClient,
  { accountId, contextId, subjectId }: IndependentSubject,
): Promise<readonly IndependentAdoption[]> {
  if (routeOf(accountId) === null || routeOf(contextId) === null) return [];
  const rows = await readEvidence(client, { subjectId, contextId, independentFor: accountId });
  return rows.flatMap(({ sourceId, revision, adoptedAt }) =>
    adoptedAt === null ? [] : [{ sourceId, revision, adoptedAt }],
  );
}
