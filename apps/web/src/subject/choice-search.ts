import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { pollSubjectLookup } from '../threads/community-poll-subject';
import { searchContentSubjects } from '../threads/content-subject-search';
import { lookupSubjectPreviews } from './preview-lookup';

/** Only an admitted Subject preview can turn a pasted link or exact ID into an option. */
export async function searchSubjectChoices(
  text: string,
  signal: AbortSignal,
  subjectType?: string,
): Promise<EntityPickerSubject[]> {
  const exact = pollSubjectLookup(text, location.origin);
  if (exact.kind === 'name') return searchContentSubjects(text, signal, subjectType);
  if (exact.kind === 'invalid') return [];
  const record = (await lookupSubjectPreviews([exact.subjectId], signal)).get(exact.subjectId);
  if (!record || (subjectType && !record.types.includes(subjectType))) return [];
  return [{ ...record, id: exact.subjectId, typeLabel: record.typeLabel ?? '' }];
}
