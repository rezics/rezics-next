import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { canSearchAll } from '../search/picker-suggestions';
import { classifySubjectInput } from './pasted-reference';
import { searchContentSubjects } from '../threads/content-subject-search';
import { lookupSubjectPreviews } from './preview-lookup';

export type SubjectChoice = EntityPickerSubject & { type?: string };

/** Only an admitted Subject preview can turn a pasted link or exact ID into an option. */
async function searchChoices(
  text: string,
  signal: AbortSignal,
  subjectType?: string | readonly string[],
  isCurrent?: () => boolean,
): Promise<SubjectChoice[]> {
  const exact = classifySubjectInput(text, globalThis.location?.origin ?? 'https://rezics.com');
  if (exact.kind === 'name') return searchContentSubjects(text, signal, subjectType, isCurrent);
  if (exact.kind === 'invalid') return [];
  if (isCurrent && !isCurrent()) throw new DOMException('Subject choice retired', 'AbortError');
  const record = (await lookupSubjectPreviews([exact.subjectId], signal)).get(exact.subjectId);
  signal.throwIfAborted();
  if (isCurrent && !isCurrent()) throw new DOMException('Subject choice retired', 'AbortError');
  const types = typeof subjectType === 'string' ? [subjectType] : subjectType;
  if (!record || (types && !types.some((type) => record.types.includes(type)))) return [];
  const primary = record.types[0];
  return [{ ...record, id: exact.subjectId, ...(primary ? { type: primary } : {}), typeLabel: record.typeLabel ?? '' }];
}

export const searchSubjectChoices = Object.assign(searchChoices, {
  page: searchContentSubjects.page,
  canSearchAll,
});
