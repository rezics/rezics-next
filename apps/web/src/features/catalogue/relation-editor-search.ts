import { useMemo } from 'react';
import { pickText } from '@rezics/composition';
import type { FilterDocument } from '@rezics/filter';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { metaText } from '@rezics/ui/meta-line';
import type { PickerPage } from '../../search/header-search/suggestion-page';
import { coverOf, coverSubject } from '../../media/summary';
import { canSearchAll, pickerSearch, readPickerResults, type PickerWindow } from '../../search/picker-suggestions';
import { hitCalendarDate } from '../../search/release-search-date';

function bookDetail(subject: PickerPage['subjects'][number], title: string) {
  if (subject.type !== 'schema:Book') return;
  const { workContext, summary } = subject;
  if (workContext?.status === 'available' && workContext.subjectId.toLowerCase() === subject.id.toLowerCase()) {
    const { role, label } = workContext.creator;
    return metaText([role.value, label.value]);
  }
  const note = summary?.id === subject.id && summary.type === subject.type ? summary.description?.value.trim() : '';
  return note && note !== title ? note : undefined;
}

type Target = FilterDocument | { relationTargets: readonly string[] } | 'work' | 'publicationBook';

/** Native proposal validation still owns targets. A chooser reads only the requested page. */
async function relationChoices(
  text: string,
  signal: AbortSignal,
  locale: string,
  target?: Target,
  page?: PickerWindow,
) {
  const result = await readPickerResults(
    text,
    signal,
    locale,
    target === 'publicationBook' ? { type: { in: ['schema:Book'] } } : target,
    page,
  );
  const items: EntityPickerSubject[] = result.subjects.map((subject) => {
    const title = pickText(subject.labels, locale).text;
    const detail = target === 'publicationBook' && bookDetail(subject, title);
    return {
      id: subject.id,
      title,
      ...(detail && { detail }),
      types: [
        ...new Set([
          subject.type,
          ...(result.pickerTargets?.[subject.type] ?? []),
          ...coverSubject(subject.id, title, subject.summary, subject.type).types,
        ]),
      ],
      typeLabel: pickText(result.types[subject.type] ?? {}, locale).text,
      year: hitCalendarDate(subject.facts)?.year ?? null,
      cover: coverOf(subject.summary),
    };
  });
  return { items, next: result.next };
}

export function relationPicker(locale: string, target?: Target) {
  return pickerSearch((text, signal, page) => relationChoices(text, signal, locale, target, page));
}

/** Bind a released field before selection of both the quick and the full search window. */
export function useCatalogueTargetSearch(locale: string) {
  return useMemo(() => {
    const field = (targets?: readonly string[]) =>
      relationPicker(locale, targets?.length ? { relationTargets: targets } : undefined);
    return Object.assign(
      (text: string, signal: AbortSignal, targets?: readonly string[]) => field(targets)(text, signal),
      {
        canSearchAll,
        page: (text: string, signal: AbortSignal, cursor?: string, targets?: readonly string[]) =>
          field(targets).page(text, signal, cursor),
      },
    );
  }, [locale]);
}
