import { readBookIsbn } from '../../../books/catalogue/server';
import { readWithin } from '../../../kernel/read-deadline';
import { coverOf, coverSubject } from '../../../media/summary';
import { m } from '../../../paraglide/messages.js';
import { lookupEntries } from '../../../search/header-search/subject-lookup';
import { readHeaderSuggestions } from '../../../search/header-search/suggestions';
import { localizedLabel } from '../../../search/results';
import { hitCalendarDate } from '../../../search/release-search-date';
import { searchReadTimeout } from '../../../search/search-read-timeout';
import { csrfHeaders } from '../../../session/browser-state';
import { entryInput, editionChoices, type EntryChoice, type EntryMatches } from '../entry-lookup';
import type { ComparisonRecord } from './model';
import { loadComparisonEntry } from './query';

export type Match = EntryChoice & { record?: ComparisonRecord };

export function readEntry(id: string, locale: string, signal: AbortSignal) {
  return readWithin(
    (signal) => loadComparisonEntry({ data: { id, locale }, headers: csrfHeaders(), signal }),
    signal,
    searchReadTimeout,
  );
}

export async function findEntries(text: string, locale: string, signal: AbortSignal): Promise<EntryMatches<Match>> {
  signal.throwIfAborted();
  const input = entryInput(text);
  if (input.kind === 'isbn') return editionChoices(input.isbn, locale, readBookIsbn, signal);
  if (input.kind === 'exact') {
    const record = await readEntry(input.id, locale, signal);
    if (!record || record.id !== input.id) return { kind: 'unavailable' };
    return {
      kind: 'ready',
      items: [
        {
          id: record.id,
          title: record.title.text || m.subject_value_unlabelled({}, { locale: locale as never }),
          types: [],
          typeLabel: record.type.text,
          cover: null,
          record,
        },
      ],
    };
  }
  if (input.kind !== 'name') return input;
  const result = await readWithin(
    (signal) => readHeaderSuggestions(lookupEntries, input.text, locale, signal),
    signal,
    searchReadTimeout,
  );
  const items = result.subjects.map(({ id, labels, type, summary, facts, workContext }) => {
    const name = localizedLabel(labels, locale);
    const detail = workContext?.status === 'available' ? workContext.creator.label.value : summary?.description?.value;
    return {
      id: id.toLowerCase(),
      title: name.text,
      types: coverSubject(id, name.text, summary, type).types,
      typeLabel: localizedLabel(result.types[type] ?? {}, locale).text,
      cover: coverOf(summary),
      year: hitCalendarDate(facts)?.year ?? null,
      ...(detail && { detail }),
    };
  });
  return { kind: 'ready', items };
}
