import { correctionProposalAvailability, statementInput } from '../features/catalogue/statement-edit-application';
import { stageFact, type FactDraft, type FactsCurrent } from '../features/catalogue/subject-facts';
import { candidateContext, publicSlotStatements, type Candidate } from './candidates';

export function isRejectedEditionDate(candidate: Candidate): boolean {
  return (
    candidate.statement.property.id === 'schema:datePublished' &&
    candidate.decision === 'rejected' &&
    candidate.head !== null &&
    candidate.retracted === null &&
    candidate.source === null
  );
}

export function currentEditionDateDraft(id: string, current: FactsCurrent): FactDraft | null {
  const subject = current.public.subject;
  if (
    subject.id !== id ||
    subject.type !== 'bf:Instance' ||
    subject.context !== candidateContext ||
    correctionProposalAvailability(current.actions) !== 'allowed'
  )
    return null;
  const property = 'schema:datePublished';
  const selected = publicSlotStatements(current.public, property);
  return selected.length <= 1 ? stageFact(current, property, selected[0]?.id ?? null) : null;
}

/** Bind the comparison to the observed Subject revision and exact current date slot. */
export function editionDateComparison(current: FactsCurrent, draft: FactDraft): string {
  const { revision, release } = current.public.subject;
  return JSON.stringify([revision, release, draft.source, draft.baseline, current.release.properties[draft.property]]);
}

/** Keep the current comparison baseline separate from the restored, editable proposal. */
export function restoreEditionDateDraft(
  id: string,
  current: FactsCurrent,
  original: Candidate,
  candidate: Candidate,
): FactDraft | null {
  if (
    !isRejectedEditionDate(original) ||
    !isRejectedEditionDate(candidate) ||
    candidate.id !== original.id ||
    candidate.revision !== original.revision ||
    candidate.head !== original.head
  )
    return null;

  const baseline = currentEditionDateDraft(id, current);
  return baseline ? { ...baseline, statement: statementInput(candidate.statement) } : null;
}
