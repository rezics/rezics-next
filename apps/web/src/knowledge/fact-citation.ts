import type { SelectedFact } from '@rezics/composition';
import { parseReferenceTarget } from './reference-model';

/** A private note handoff contains the selection only. It is never a destination or an access grant. */
export function factCitation(target: SelectedFact) {
  return ['fact', target.subjectId, target.property, target.statementId, target.revision, target.release].join('/');
}

export function parseFactCitation(value: unknown) {
  if (typeof value !== 'string' || value.length > 512 || !value.startsWith('fact/')) return;
  const [kind, subjectId, property, statementId, revision, release] = value.split('/');
  const target = parseReferenceTarget({ kind, subjectId, property, statementId, revision: Number(revision), release });
  return target?.kind === 'fact' && factCitation(target) === value ? target : undefined;
}
