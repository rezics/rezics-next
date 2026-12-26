import { useCallback } from 'react';
import { pickText } from '@rezics/composition';
import type { FilterDocument } from '@rezics/filter';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import type { SuggestionResult } from '../../search/suggestions';
import { coverOf, coverSubject } from '../../media/summary';
import { pickerSuggestionRequest } from '../../search/picker-suggestions';
import { hitYear } from '../../search/results';

/** The existing public suggestion BFF supplies summaries in one response. Native proposal validation owns targets. */
export async function relationTargetSearch(
  text: string,
  signal: AbortSignal,
  locale: string,
  target?: FilterDocument | 'work',
): Promise<EntityPickerSubject[]> {
  signal.throwIfAborted();
  const request = pickerSuggestionRequest(text, locale, target);
  if (!request) return [];
  const response = await fetch(request.href, { signal });
  if (!response.ok) throw new Error('Suggestions unavailable');
  const result = (await response.json()) as SuggestionResult;
  signal.throwIfAborted();
  return result.subjects.filter(request.matches).map((subject) => {
    const title = pickText(subject.labels, locale).text;
    return {
      id: subject.id,
      title,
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
