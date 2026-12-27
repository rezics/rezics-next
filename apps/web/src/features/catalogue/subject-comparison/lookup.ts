import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { catalogueIsbn } from '../../../books/catalogue/isbn-intake';
import { readBookIsbn } from '../../../books/catalogue/server';
import { readWithin } from '../../../kernel/read-deadline';
import { coverOf, coverSubject } from '../../../media/summary';
import { m } from '../../../paraglide/messages.js';
import { lookupEntries } from '../../../search/header-search/subject-lookup';
import { readHeaderSuggestions } from '../../../search/header-search/suggestions';
import { hitYear, localizedLabel } from '../../../search/results';
import { searchReadTimeout } from '../../../search/search-read-timeout';
import { validSuggestionText } from '../../../search/typeahead';
import { csrfHeaders } from '../../../session/browser-state';
import { pollSubjectLookup } from '../../../threads/community-poll-subject';
import { siteLink } from '../../../threads/post-link';
import { subjectId, type ComparisonRecord } from './model';
import { loadComparisonEntry } from './query';

export type Match = EntityPickerSubject & { record?: ComparisonRecord };

export type Matches =
  | { kind: 'invalid' | 'failed' | 'unavailable' | 'limit' }
  | { kind: 'ready'; items: Match[]; incomplete?: boolean };

export function readEntry(id: string, locale: string, signal: AbortSignal) {
  return readWithin(
    (signal) => loadComparisonEntry({ data: { id, locale }, headers: csrfHeaders(), signal }),
    signal,
    searchReadTimeout,
  );
}

/** Keep the public prefix lookup separate from exact identities. A pasted address never becomes a public title query. */
export async function findEntries(text: string, locale: string, signal: AbortSignal): Promise<Matches> {
  const query = text.trim();
  if (!query || query.length > 2048 || !query.isWellFormed()) return { kind: 'invalid' };
  const exact = pollSubjectLookup(query, location.origin);
  if (exact.kind === 'exact') {
    const link = siteLink(query, location.origin);
    if (link && (link.search.size || link.hash || link.parts.length > 3)) return { kind: 'invalid' };
    const record = await readEntry(exact.subjectId, locale, signal);
    if (!record || record.id !== exact.subjectId) return { kind: 'unavailable' };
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
  const isbn = catalogueIsbn(query);
  if (isbn) {
    const page = await readWithin((signal) => readBookIsbn(isbn, locale, signal), signal, searchReadTimeout);
    if (page.state !== 'ready') return { kind: 'failed' };
    const items = page.editions.map(({ id, label }) => ({
      id,
      title: label || m.subject_value_unlabelled({}, { locale: locale as never }),
      types: ['bf:Instance'],
      typeLabel: '',
      cover: null,
    }));
    if (items.some(({ id }) => !subjectId.test(id)) || new Set(items.map(({ id }) => id)).size !== items.length)
      return { kind: 'failed' };
    return { kind: 'ready', items, incomplete: !page.complete };
  }
  if (
    exact.kind === 'invalid' ||
    isbn === null ||
    /^\d{9}[\dX]$/i.test(query.replace(/[\s-]/g, '')) ||
    /^[a-f\d]{8}-[a-f\d]{4}-/i.test(query)
  )
    return { kind: 'invalid' };
  if (!validSuggestionText(query)) return { kind: 'limit' };
  const result = await readWithin(
    (signal) => readHeaderSuggestions(lookupEntries, query, locale, signal),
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
      year: hitYear(facts) ?? null,
      ...(detail && { detail }),
    };
  });
  return { kind: 'ready', items };
}
