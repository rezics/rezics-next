import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { pollSubjectLookup } from '../threads/community-poll-subject';
import { searchContentSubjects } from '../threads/content-subject-search';
import { lookupSubjectPreviews } from './preview-lookup';

export type SubjectChoice = EntityPickerSubject & { type?: string };

/** Only an admitted Subject preview can turn a pasted link or exact ID into an option. */
export async function searchSubjectChoices(
  text: string,
  signal: AbortSignal,
  subjectType?: string,
  isCurrent?: () => boolean,
): Promise<SubjectChoice[]> {
  const exact = pollSubjectLookup(text, globalThis.location?.origin ?? 'https://rezics.com');
  if (exact.kind === 'name') return searchContentSubjects(text, signal, subjectType, isCurrent);
  if (exact.kind === 'invalid') return [];
  const record = (await lookupSubjectPreviews([exact.subjectId], signal)).get(exact.subjectId);
  if (!record || (subjectType && !record.types.includes(subjectType))) return [];
  const primary = record.types[0];
  return [{ ...record, id: exact.subjectId, ...(primary ? { type: primary } : {}), typeLabel: record.typeLabel ?? '' }];
}
