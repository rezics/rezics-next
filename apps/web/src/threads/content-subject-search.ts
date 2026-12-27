import { pickText } from '@rezics/composition';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { coverOf, coverSubject } from '../media/summary';
import { getLocale } from '../paraglide/runtime.js';
import { pickerSuggestionRequest } from '../search/picker-suggestions';
import { hitYear } from '../search/results';
import type { SuggestionResult } from '../search/suggestions';

export class ContentSubjectSearchError extends Error {
  constructor(readonly reason: 'unavailable' | 'forbidden' | 'closed') {
    super('Suggestions unavailable');
  }
}

/** Primary type controls the available operations. Cover types only describe presentation. */
export type ContentSubjectChoice = EntityPickerSubject & { type: string };

/** Discussions, reviews and Library share the bounded, authenticated suggestion route. */
export async function searchContentSubjects(
  text: string,
  signal: AbortSignal,
  subjectType?: string,
  isCurrent?: () => boolean,
): Promise<ContentSubjectChoice[]> {
  const check = () => {
    signal.throwIfAborted();
    if (isCurrent && !isCurrent()) throw new DOMException('Subject search retired', 'AbortError');
  };
  check();
  const locale = getLocale();
  const target = subjectType ? { type: { in: [subjectType] } } : undefined;
  const request = pickerSuggestionRequest(text, locale, target);
  if (!request) return [];
  const response = await fetch(request.href, { signal });
  check();
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
    throw new ContentSubjectSearchError(
      response.status === 403 && body?.code === 'platform_closed'
        ? 'closed'
        : response.status === 401 || response.status === 403
          ? 'forbidden'
          : 'unavailable',
    );
  }
  const result = (await response.json()) as SuggestionResult;
  check();
  return result.subjects
    .filter(request.matches)
    .filter((subject) => !subjectType || subject.type === subjectType)
    .map((subject) => {
      const title = pickText(subject.labels, locale).text;
      return {
        id: subject.id,
        type: subject.type,
        title,
        types: coverSubject(subject.id, title, subject.summary, subject.type).types,
        typeLabel: pickText(result.types[subject.type] ?? {}, locale).text,
        year: hitYear(subject.facts) ?? null,
        cover: coverOf(subject.summary),
      };
    });
}

/** A query title is only a display hint; creation validates the reference natively. */
export function contentSubjectPreset(id: string, title: string): EntityPickerSubject {
  return { id, title, types: [], typeLabel: '', cover: null };
}
