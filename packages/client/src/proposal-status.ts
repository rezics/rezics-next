import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import type { KernelClient } from './index.ts';
import { exactSubjectRevision } from './subject-revisions.ts';

type ProposalAddress = { subjectId: string; candidate: string; revision: number };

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
    const data = exactSubjectRevision(result.data, subjectId, revision);
    if (!data) return unavailable;
    const change = data.change;
    if (
      data.revision.kind !== 'propose' ||
      change.kind !== 'candidate' ||
      change.context !== PAGE_GLOBAL_CONTEXT ||
      change.candidate !== candidate ||
      change.property.length > 256
    )
      return unavailable;
    const { decision, selected, rank } = change.reading;
    if (selected !== (rank !== null) || (decision && decision.head > 2147483647)) return unavailable;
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
