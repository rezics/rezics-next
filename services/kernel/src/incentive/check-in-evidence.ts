import type { AccessClient } from '../request/access.ts';
import { listIndependentAdoptedContributionEvidence } from '../semantic/adopted-contribution-evidence.ts';

type CheckInEvidence = Readonly<{
  subjectId: string;
  candidateId: string;
  adoptionRevision: number;
  adoptedAt: string;
}>;

/** Resolve private proof from a user-selected Subject in the already authorized Context. */
export async function readCheckInSubjectEvidence(
  client: AccessClient,
  input: Readonly<{ accountId: string; contextId: string; subjectId: string }>,
): Promise<readonly CheckInEvidence[]> {
  const rows = await listIndependentAdoptedContributionEvidence(client, input);
  return rows.map(({ sourceId, revision, adoptedAt }) => ({
    subjectId: input.subjectId,
    candidateId: sourceId,
    adoptionRevision: revision,
    adoptedAt,
  }));
}
