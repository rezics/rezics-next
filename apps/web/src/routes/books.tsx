import { createFileRoute } from '@tanstack/react-router';
import { BookCataloguePage, loadBookCatalogue } from '../books/catalogue/route';
import { SubjectLink } from '../features/pages/route-support';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export const Route = createFileRoute('/books')({
  staticData: { publicCache: true },
  loader: () => loadBookCatalogue(),
  head: ({ loaderData }) => ({
    meta: [{ title: m.nav_books({}, { locale: loaderData?.locale ?? getLocale() }) }],
  }),
  component: () => <BookCataloguePage {...Route.useLoaderData()} subjectLink={SubjectLink} />,
});
