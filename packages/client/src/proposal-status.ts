import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import type { KernelClient } from './index.ts';

type ProposalAddress = { subjectId: string; candidate: string; revision: number };

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
}

/** The host owns the viewer. A saved receipt identifies one proposal, never its current disposition. */
export async function readSubjectProposalStatus(
  client: KernelClient,
  { subjectId, candidate, revision }: ProposalAddress,
) {
  const unavailable = { kind: 'unavailable' } as const;
  try {
    const result = await client
      .subjects({ id: subjectId })
      .revisions({ revision })
      .get({
        fetch: { cache: 'no-store', redirect: 'manual' },
      });
    if (result.status !== 200 || !result.data) return { ...unavailable, status: result.status };
    const data = result.data;
    const change = data.change;
    if (
      data.subject !== subjectId ||
      data.revision.revision !== revision ||
      data.revision.kind !== 'propose' ||
      change.kind !== 'candidate' ||
      change.context !== PAGE_GLOBAL_CONTEXT ||
      change.candidate !== candidate ||
      typeof change.property !== 'string' ||
      !change.property ||
      change.property.length > 256 ||
      typeof data.revision.release !== 'string' ||
      !data.revision.release
    )
      return unavailable;
    const { decision, selected, rank } = change.reading;
    if (
      typeof selected !== 'boolean' ||
      (selected ? !rank || !['normal', 'preferred', 'deprecated'].includes(rank) : rank !== null) ||
      (decision !== null &&
        (!positive(decision.head) ||
          !positive(decision.revision) ||
          !['accept', 'reject', 'abstain'].includes(decision.verdict)))
    )
      return unavailable;
    return {
      kind: 'proposal-status' as const,
      subjectId,
      candidate,
      revision,
      property: change.property,
      release: data.revision.release,
      decision: decision && { head: decision.head, revision: decision.revision, verdict: decision.verdict },
      selected,
      rank,
    };
  } catch {
    return unavailable;
  }
}
