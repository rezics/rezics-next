import type { ReadBookIsbn } from '../../../books/catalogue/isbn-intake';
import type { Locale } from '../../../paraglide/runtime.js';
import type { searchSubjectChoices } from '../../../subject/choice-search';
import { editionChoices, entryInput, type EntryMatches } from '../entry-lookup';
import { videoSource, videoTypes } from '../../../video/passage';
import type { ReadSource } from './project';

export type Filter = 'all' | 'bf:Instance' | 'schema:MusicRecording' | 'video';
function filterTypes(filter: Filter) {
  return filter === 'all' ? undefined : filter === 'video' ? videoTypes : filter;
}

export type Finder = {
  (text: string, filter: Filter, signal: AbortSignal): Promise<EntryMatches>;
  page?: (
    text: string,
    signal: AbortSignal,
    cursor: string | undefined,
    filter: Filter,
  ) => ReturnType<typeof searchSubjectChoices.page>;
};

export function citationFinder(
  locale: Locale,
  read: ReadSource,
  byName: ((...args: Parameters<typeof searchSubjectChoices>) => ReturnType<typeof searchSubjectChoices>) & {
    page?: typeof searchSubjectChoices.page;
  },
  byIsbn: ReadBookIsbn,
): Finder {
  const find: Finder = async (text, filter, signal) => {
    signal.throwIfAborted();
    const input = entryInput(text);
    switch (input.kind) {
      case 'name': {
        const items = await byName(input.text, signal, filterTypes(filter));
        signal.throwIfAborted();
        return { kind: 'ready', items };
      }
      case 'isbn':
        return filter === 'schema:MusicRecording' || filter === 'video'
          ? { kind: 'ready', items: [] }
          : editionChoices(input.isbn, locale, byIsbn, signal);
      case 'exact': {
        const result = await read(input.id, signal);
        signal.throwIfAborted();
        if (
          !result ||
          result.id !== input.id ||
          (filter === 'video' ? !videoSource(result.subjectType) : filter !== 'all' && result.subjectType !== filter)
        )
          return { kind: 'ready', items: [] };
        return {
          kind: 'ready',
          items: [
            {
              id: result.id,
              title: result.title,
              typeLabel: result.type,
              types: [result.subjectType],
              cover: null,
              detail: result.details || (result.isbn ? `ISBN ${result.isbn}` : ''),
            },
          ],
        };
      }
      default:
        return input;
    }
  };
  const page = byName.page;
  if (page)
    find.page = (text, signal, cursor, filter) => {
      const input = entryInput(text);
      return input.kind === 'name'
        ? page(input.text, signal, cursor, filterTypes(filter))
        : Promise.resolve({ items: [], next: null });
    };
  return find;
}
