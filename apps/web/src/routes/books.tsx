import { createFileRoute, redirect, useRouter } from '@tanstack/react-router';
import { BookCataloguePage, readBookIsbn } from '../books/catalogue/route';
import { normalizeBookIsbn } from '../books/catalogue/isbn-intake';
import { searchReadingFields } from '../search/search-params';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export const Route = createFileRoute('/books')({
  // Keep the blocking loader inline and load the Books server function only on a visit.
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  staticData: { publicCache: false, readingWindowSearch: searchReadingFields },
  preload: false,
  shouldReload: true,
  validateSearch: ({ isbn: value, ...search }): { isbn?: string; view?: 'catalogue' } => {
    const isbn = typeof value === 'string' && normalizeBookIsbn(value);
    if (isbn) return { isbn };
    return search.view === 'catalogue' && value === undefined ? { ...search, view: 'catalogue' } : {};
  },
  loaderDeps: ({ search }) => ({ lookup: !!search.isbn }),
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ deps, location, abortController }) => {
      const { signal } = abortController;
      const { loadBookCatalogue } = await import('../books/catalogue/server');
      signal.throwIfAborted();
      const { host, catalogue } = await loadBookCatalogue({ signal });
      signal.throwIfAborted();
      if (host.kind === 'zone' && !deps.lookup)
        throw redirect({
          to: '/zones/$id',
          params: { id: host.id },
          hash: location.hash,
          replace: true,
          headers: { 'cache-control': 'private, no-store' },
        });
      // A direct ISBN address is an explicit identifier lookup. Never display global shelves under a Zone.
      if (host.kind !== 'builtin' || !catalogue) return { locale: getLocale(), choices: [], host };
      return { ...catalogue, host };
    },
  },
  head: ({ loaderData }) => ({
    meta: [{ title: m.rw_home_books({}, { locale: loaderData?.locale ?? getLocale() }) }],
  }),
  component: () => (
    <BookCataloguePage
      {...Route.useLoaderData()}
      search={Route.useSearch()}
      readIsbn={readBookIsbn}
      initialIsbn={Route.useSearch().isbn}
      router={useRouter()}
    />
  ),
});
