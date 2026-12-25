import { createFileRoute, useRouter } from '@tanstack/react-router';
import { BookCataloguePage, loadBookCatalogue, normalizeBookIsbn, readBookIsbn } from '../books/catalogue/route';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export const Route = createFileRoute('/books')({
  staticData: { publicCache: true },
  validateSearch: (search): { isbn?: string } => {
    const isbn = typeof search.isbn === 'string' && normalizeBookIsbn(search.isbn);
    return isbn ? { isbn } : {};
  },
  loader: () => loadBookCatalogue(),
  head: ({ loaderData }) => ({
    meta: [{ title: m.books_catalogue_title({}, { locale: loaderData?.locale ?? getLocale() }) }],
  }),
  component: () => (
    <BookCataloguePage
      {...Route.useLoaderData()}
      readIsbn={readBookIsbn}
      initialIsbn={Route.useSearch().isbn}
      router={useRouter()}
    />
  ),
});
