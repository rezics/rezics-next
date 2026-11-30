import { ArrowRight, BookCopy, BookOpen, LibraryBig, Search } from 'lucide-react';
import { Cover } from '@rezics/ui/cover';
import {
  ContentItemFrame,
  ContentItemHeading,
  ContentItemTitleLink,
  type ContentItemLinkComponent,
} from '@rezics/ui/content-item';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { headerSearchEntry } from '../../search/header-search/edit-link';
import { localizedLabel } from '../../search/result-meta';
import { subjectHref } from '../../subject/subject-href';
import { bookDiscoveryHref, type BookCatalogueChoice, type BookPreviewShelf } from './model';
import { BookShelfLink, bookLinkClass } from './shelf-link';

const bookKinds = {
  'schema:Book': { label: m.nav_books, Icon: BookOpen },
  'schema:BookSeries': { label: m.books_catalogue_series, Icon: LibraryBig },
  'bf:Instance': { label: m.books_catalogue_editions, Icon: BookCopy },
};

function PreviewShelf({
  shelf,
  locale,
  subjectLink,
}: {
  shelf: BookPreviewShelf;
  locale: string;
  subjectLink: ContentItemLinkComponent;
}) {
  const options = { locale: locale as never };
  const href = bookDiscoveryHref(locale, shelf.type);
  return (
    <section className="min-w-0 space-y-4 sm:space-y-5" aria-labelledby={`book-shelf-${shelf.type}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={`book-shelf-${shelf.type}`} className="text-xl font-semibold tracking-tight sm:text-2xl">
          {shelf.type === 'schema:Book'
            ? m.books_catalogue_explore({}, options)
            : m.books_catalogue_series({}, options)}
        </h2>
        <a href={href} aria-describedby={`book-shelf-${shelf.type}`} className={bookLinkClass}>
          {m.books_catalogue_view_all({}, options)} <ArrowRight aria-hidden="true" />
        </a>
      </div>
      {shelf.state === 'ready' && shelf.subjects.length > 0 ? (
        <ul
          data-book-preview-shelf={shelf.type}
          className="grid auto-cols-[minmax(7.25rem,32%)] grid-flow-col gap-3 overflow-x-auto overscroll-x-contain pb-3 sm:auto-cols-[minmax(7.25rem,23%)] sm:gap-4 xl:auto-cols-[minmax(0,1fr)]"
        >
          {shelf.subjects.map((hit) => {
            const label = localizedLabel(hit.labels, locale);
            const title = label.text || m.subject_value_unlabelled({}, options);
            const destination = subjectHref({ id: hit.id, label: title }, locale).href;
            return (
              <li className="min-w-0" key={hit.id}>
                <ContentItemFrame as="div" className="space-y-2.5">
                  <Cover
                    subject={coverSubject(hit.id, title, hit.summary, hit.type)}
                    cover={coverOf(hit.summary)}
                    ratio="2:3"
                    size="fill"
                    src={coverSrc}
                    decorative
                  />
                  <ContentItemHeading level={3} lang={label.lang} className="text-sm leading-snug font-semibold">
                    <ContentItemTitleLink
                      as={subjectLink}
                      href={destination}
                      className="block min-h-9 wrap-anywhere focus-visible:after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-ring"
                    >
                      <span className="line-clamp-2" dir="auto">
                        {title}
                      </span>
                    </ContentItemTitleLink>
                  </ContentItemHeading>
                </ContentItemFrame>
              </li>
            );
          })}
        </ul>
      ) : (
        <p role="status" className="border-y py-6 text-sm text-muted-foreground">
          {shelf.state === 'ready' ? m.search_no_results({}, options) : m.books_catalogue_unavailable({}, options)}
        </p>
      )}
    </section>
  );
}

export function BookCataloguePage({
  locale,
  choices,
  shelves = [],
  subjectLink = 'a',
}: {
  locale: string;
  choices: readonly BookCatalogueChoice[];
  shelves?: readonly BookPreviewShelf[];
  subjectLink?: ContentItemLinkComponent;
}) {
  const options = { locale: locale as never };
  const ready = choices.filter((choice) => choice.state === 'ready');
  return (
    <section className="mx-auto min-w-0 max-w-5xl space-y-8 pb-6 sm:space-y-10" data-slot="book-catalogue">
      <header className="space-y-4 border-b border-border/70 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
          <PageHeading>{m.nav_books({}, options)}</PageHeading>
          <div className="flex flex-wrap items-center gap-2">
            {ready.some((entry) => entry.type === 'schema:Book') && (
              <a
                className={buttonVariants({ variant: 'outline' })}
                href={`${bookDiscoveryHref(locale, 'schema:Book')}#${headerSearchEntry}`}
              >
                <Search aria-hidden="true" /> {m.nav_search({}, options)}
              </a>
            )}
            <a className={buttonVariants({ variant: 'outline' })} href={`/${locale}/library/continue`}>
              <BookOpen aria-hidden="true" />
              {m.library_continue({}, options)}
            </a>
            <a className={buttonVariants({ variant: 'outline' })} href={`/${locale}/library`}>
              <LibraryBig aria-hidden="true" />
              {m.nav_library({}, options)}
            </a>
          </div>
        </div>
        <nav aria-label={m.books_catalogue_browse({}, options)}>
          <ul className="flex min-w-0 flex-wrap gap-x-2 gap-y-1" data-slot="book-catalogue-types">
            {choices.map(({ type, state }) => {
              const { label, Icon } = bookKinds[type];
              return (
                <li key={type} data-book-type={type} className="min-w-0">
                  {state === 'ready' ? (
                    <a href={bookDiscoveryHref(locale, type)} className={buttonVariants({ variant: 'ghost' })}>
                      <Icon aria-hidden="true" />
                      {label({}, options)}
                    </a>
                  ) : (
                    <span className="inline-flex min-h-9 items-center gap-2 px-3 text-sm text-muted-foreground">
                      <Icon aria-hidden="true" className="size-4" />
                      {label({}, options)}
                      <span className="sr-only"> — {m.books_catalogue_unavailable({}, options)}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </header>

      {shelves.map((shelf) => (
        <PreviewShelf key={shelf.type} shelf={shelf} locale={locale} subjectLink={subjectLink} />
      ))}
      {choices.some((choice) => choice.state === 'unavailable') ||
      shelves.some((shelf) => shelf.state === 'unavailable') ? (
        <a className={bookLinkClass} href={`/${locale}/books`}>
          {m.books_catalogue_retry({}, options)}
        </a>
      ) : null}
      {ready.length > 0 && (
        <details className="border-t pt-4 text-sm" data-slot="book-catalogue-personal">
          <summary className="w-fit cursor-pointer select-none font-medium">
            {m.books_catalogue_shelves({}, options)}
          </summary>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {ready.map(({ type }) => (
              <li key={type}>
                <BookShelfLink locale={locale} type={type} label={bookKinds[type].label({}, options)} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
