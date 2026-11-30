import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { getLocale } from '../../paraglide/runtime.js';
import { readTypeSummaries } from '../../features/catalogue/type-directory-client';
import { kernelClient } from '../../kernel/client';
import { requestLanguages } from '../../kernel/languages';
import { readWithin } from '../../kernel/read-deadline';
import { parseLegacySearchPage } from '../../search/discovery';
import { searchReadTimeout } from '../../search/search-read-timeout';
import { bookCatalogueSearchRequest } from '../../search/search-request';
import { bookPreviewLimit, bookPreviewTypes, readBookCatalogue, type BookPreviewShelf } from './model';

export const loadBookCatalogue = createServerFn({ method: 'GET' }).handler(async () => {
  const locale = getLocale();
  const signal = getRequest().signal;
  const client = kernelClient(locale);
  const languages = requestLanguages(locale);
  const [catalogue, shelves] = await Promise.all([
    readBookCatalogue(locale, (types, language) => readTypeSummaries(client, types, language, signal)),
    Promise.all(
      bookPreviewTypes.map(async (type): Promise<BookPreviewShelf> => {
        const body = bookCatalogueSearchRequest(
          { query: '', type, facets: {}, cursor: undefined, sort: undefined },
          languages,
        )!;
        try {
          const response = await readWithin(
            (signal) =>
              client.subjects.$search.post(
                { ...body, descriptions: false, limit: bookPreviewLimit },
                { fetch: { signal } },
              ),
            signal,
            searchReadTimeout,
          );
          const page = response.status === 200 && parseLegacySearchPage(response.data);
          if (page && page.subjects.length <= bookPreviewLimit) {
            const subjects = page.subjects.map(({ id, type, labels, summary }) => ({ id, type, labels, summary }));
            return { type, state: 'ready', subjects };
          }
        } catch {
          signal.throwIfAborted();
        }
        return { type, state: 'unavailable' };
      }),
    ),
  ]);
  return { ...catalogue, shelves };
});
