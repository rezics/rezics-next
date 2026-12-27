import type { ReadBookIsbn } from '../../../books/catalogue/isbn-intake';
import type { Locale } from '../../../paraglide/runtime.js';
import type { searchSubjectChoices } from '../../../subject/choice-search';
import { editionChoices, entryInput, type EntryMatches } from '../entry-lookup';
import type { ReadSource } from './project';

export type Filter = 'all' | 'bf:Instance' | 'schema:MusicRecording';
export type Finder = (text: string, filter: Filter, signal: AbortSignal) => Promise<EntryMatches>;

export function citationFinder(
  locale: Locale,
  read: ReadSource,
  byName: typeof searchSubjectChoices,
  byIsbn: ReadBookIsbn,
): Finder {
  return async (text, filter, signal) => {
    signal.throwIfAborted();
    const input = entryInput(text);
    switch (input.kind) {
      case 'name': {
        const items = await byName(input.text, signal, filter === 'all' ? undefined : filter);
        signal.throwIfAborted();
        return { kind: 'ready', items };
      }
      case 'isbn':
        return filter === 'schema:MusicRecording'
          ? { kind: 'ready', items: [] }
          : editionChoices(input.isbn, locale, byIsbn, signal);
      case 'exact': {
        const result = await read(input.id, signal);
        signal.throwIfAborted();
        if (!result || result.id !== input.id || (filter !== 'all' && result.subjectType !== filter))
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
}
