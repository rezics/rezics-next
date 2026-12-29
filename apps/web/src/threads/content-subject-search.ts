import { pickText } from '@rezics/composition';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { coverOf, coverSubject } from '../media/summary';
import { getLocale } from '../paraglide/runtime.js';
import {
  canSearchAll,
  PickerReadError,
  pickerSearch,
  readPickerResults,
  type PickerWindow,
} from '../search/picker-suggestions';
import { hitCalendarDate } from '../search/release-search-date';

export class ContentSubjectSearchError extends Error {
  constructor(
    readonly reason: 'unavailable' | 'forbidden' | 'closed',
    readonly retryAt?: number,
    readonly resultsPending = false,
  ) {
    super('Suggestions unavailable');
  }
}

/** Primary type controls the available operations. Cover types only describe presentation. */
export type ContentSubjectChoice = EntityPickerSubject & { type: string };

async function readContentSubjects(
  text: string,
  signal: AbortSignal,
  subjectType?: string | readonly string[],
  isCurrent?: () => boolean,
  page?: PickerWindow,
) {
  const locale = getLocale();
  const check = () => {
    signal.throwIfAborted();
    if (locale !== getLocale() || (isCurrent && !isCurrent()))
      throw new DOMException('Subject search retired', 'AbortError');
  };
  check();
  const types = typeof subjectType === 'string' ? [subjectType] : subjectType;
  const target = types ? { type: { in: [...types] } } : undefined;
  const result = await readPickerResults(text, signal, locale, target, page).catch((error) => {
    check();
    if (!(error instanceof PickerReadError)) throw error;
    throw new ContentSubjectSearchError(
      error.status === 403 && error.code === 'platform_closed'
        ? 'closed'
        : error.status === 401 || error.status === 403
          ? 'forbidden'
          : 'unavailable',
      error.retryAt,
      error.resultsPending,
    );
  });
  check();
  const items: ContentSubjectChoice[] = result.subjects
    .filter((subject) => !types || types.includes(subject.type))
    .map((subject) => {
      const title = pickText(subject.labels, locale).text;
      return {
        id: subject.id,
        type: subject.type,
        title,
        types: coverSubject(subject.id, title, subject.summary, subject.type).types,
        typeLabel: pickText(result.types[subject.type] ?? {}, locale).text,
        year: hitCalendarDate(subject.facts)?.year ?? null,
        cover: coverOf(subject.summary),
      };
    });
  return { items, next: result.next };
}

/** Discussions, reviews and Library share the same authenticated picker and scope. */
export const searchContentSubjects = Object.assign(
  async (text: string, signal: AbortSignal, subjectType?: string | readonly string[], isCurrent?: () => boolean) =>
    (await readContentSubjects(text, signal, subjectType, isCurrent)).items,
  {
    canSearchAll,
    page: (
      text: string,
      signal: AbortSignal,
      cursor?: string,
      subjectType?: string | readonly string[],
      isCurrent?: () => boolean,
    ) => readContentSubjects(text, signal, subjectType, isCurrent, { cursor }),
  },
);

export function contentSubjectSearch(subjectType?: string | readonly string[], isCurrent?: () => boolean) {
  return pickerSearch((text, signal, page) => readContentSubjects(text, signal, subjectType, isCurrent, page));
}

/** A query title is only a display hint; creation validates the reference natively. */
export function contentSubjectPreset(id: string, title: string): EntityPickerSubject {
  return { id, title, types: [], typeLabel: '', cover: null };
}
