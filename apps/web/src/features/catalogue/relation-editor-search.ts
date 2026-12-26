import { useCallback } from 'react';
import { pickText } from '@rezics/composition';
import type { FilterDocument } from '@rezics/filter';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { metaText } from '@rezics/ui/meta-line';
import type { SuggestionResult } from '../../search/suggestions';
import { coverOf, coverSubject } from '../../media/summary';
import { pickerSuggestionRequest } from '../../search/picker-suggestions';
import { hitYear } from '../../search/results';

function bookDetail(subject: SuggestionResult['subjects'][number], title: string) {
  if (subject.type !== 'schema:Book') return;
  const { workContext, summary } = subject;
  if (workContext?.status === 'available' && workContext.subjectId.toLowerCase() === subject.id.toLowerCase()) {
    const { role, label } = workContext.creator;
    return metaText([role.value, label.value]);
  }
  const note = summary?.id === subject.id && summary.type === subject.type ? summary.description?.value.trim() : '';
  return note && note !== title ? note : undefined;
}

/** The existing public suggestion BFF supplies summaries in one response. Native proposal validation owns targets. */
export async function relationTargetSearch(
  text: string,
  signal: AbortSignal,
  locale: string,
  target?: FilterDocument | 'work' | 'publicationBook',
): Promise<EntityPickerSubject[]> {
  signal.throwIfAborted();
  const request = pickerSuggestionRequest(
    text,
    locale,
    target === 'publicationBook' ? { type: { in: ['schema:Book'] } } : target,
  );
  if (!request) return [];
  const response = await fetch(request.href, { signal });
  if (!response.ok) throw new Error('Suggestions unavailable');
  const result = (await response.json()) as SuggestionResult;
  signal.throwIfAborted();
  return result.subjects.filter(request.matches).map((subject) => {
    const title = pickText(subject.labels, locale).text;
    const detail = target === 'publicationBook' && bookDetail(subject, title);
    return {
      id: subject.id,
      title,
      ...(detail && { detail }),
      types: [
        subject.type,
        ...coverSubject(subject.id, title, subject.summary, subject.type).types.filter((type) => type !== subject.type),
      ],
      typeLabel: pickText(result.types[subject.type] ?? {}, locale).text,
      year: hitYear(subject.facts) ?? null,
      cover: coverOf(subject.summary),
    };
  });
}

/** Apply the field's scope before the bounded suggestion page is selected. */
export function useCatalogueTargetSearch(locale: string) {
  return useCallback(
    (text: string, signal: AbortSignal, targets?: readonly string[]) =>
      relationTargetSearch(text, signal, locale, targets?.length ? { type: { in: [...targets] } } : undefined),
    [locale],
  );
}
