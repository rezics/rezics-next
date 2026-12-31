import type { KnowledgeTableCreation, KnowledgeTableProposal, rezicsAgent } from '@rezics/client/agent';
import type { KnowledgeReview } from '@rezics/client/knowledge-review';

type Host = Pick<ReturnType<typeof rezicsAgent>, 'call'>;
type Picked = { referenceId: string; title: string; finding: string };
type Destination = { name: string } | { tableId: string; expectedVersionId: string };

/** Turn the author's explicit choices from one citation checklist into an editable proposal.
 * This example preserves exact pins. A live document needs a separate choice of saved evidence. */
export async function prepareCheckedFindings(
  host: Host,
  review: KnowledgeReview,
  picks: readonly Picked[],
  destination: Destination,
): Promise<KnowledgeTableProposal> {
  if (!picks.length || picks.length > 10 || new Set(picks.map((p) => p.referenceId)).size !== picks.length)
    throw new Error('Choose one to ten distinct occurrences from this review.');
  const records: KnowledgeTableCreation['records'] = picks.map(({ referenceId, title, finding }) => {
    const item = review.items.find(({ reference }) => reference.id === referenceId);
    if (!item || (item.state !== 'frozen' && item.state !== 'current') || item.reference.target.kind !== 'revision')
      throw new Error('Choose a verified pin from this review.');
    const { blockId } = item.reference.target;
    return {
      note: review.selection.target,
      ...(item.state === 'frozen' && { earlier: review.selection.previous }),
      ...(blockId && { blockId }),
      title,
      finding,
    };
  });
  const tool = 'name' in destination ? 'knowledge_table_prepare_create' : 'knowledge_table_prepare_revision';
  // Return the full proposal to the trusted host for private review. Saving is a separate decision.
  return (await host.call(tool, { ...destination, records })) as KnowledgeTableProposal;
}
