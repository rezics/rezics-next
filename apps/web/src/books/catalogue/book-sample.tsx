import { pickText } from '@rezics/composition';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { admittedCatalogueWorkId } from '../../features/feed/home-work-library/catalogue';
import { coverOf } from '../../media/summary';
import { searchPreviewOptions } from '../../search/search-query-options';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { subjectHref } from '../../subject/subject-href';
import { BookCard } from '../book-card';

const request = { query: '', type: 'schema:Book', facets: {}, cursor: undefined, sort: undefined };
const grid =
  'grid min-w-0 grid-cols-3 gap-3 sm:gap-4 [&_[data-slot=cover-card-title]]:text-sm [&_[data-slot=cover-card-title]>span]:line-clamp-3 [&_[data-slot=cover-card-title]>span]:min-h-0 [&_[data-slot=cover-card-secondary]]:mt-auto [&_[data-slot=cover-card-secondary]]:text-xs';

/** Restore only the same destination, even if the ranking changes on Back. */
export function useCatalogueLinks(scope: 'catalogue-directory' | 'browse-by-type', ready = true) {
  const router = useRouter({ warn: false });
  const ref = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!router || !ready || !list) return;
    restoreHistoryReturnFocus(router, scope, list, undefined, (key) =>
      Array.from(list.querySelectorAll<HTMLAnchorElement>('a[href]')).find((link) => link.getAttribute('href') === key),
    );
  }, [router, scope, ready]);
  return {
    ref,
    onClick(event: MouseEvent<HTMLUListElement>) {
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
      const href = link && link.getAttribute('href');
      if (
        !router ||
        !link ||
        !href ||
        !rememberHistoryReturnFocus(router, scope, event, undefined, { link, key: href })
      )
        return;
      event.preventDefault();
      void router.navigate({ href });
    },
  };
}

/** Keep the catalogue usable even when no public work can be shown on this visit. */
export function BookSample({ locale, label, visible }: { locale: string; label: string; visible: boolean }) {
  // Keep this visit's preview subscribed while typing so clearing the field needs no new read.
  const preview = useQuery(searchPreviewOptions(locale, request));
  const navigation = useCatalogueLinks('catalogue-directory', visible && !preview.isPending);
  if (!visible) return null;
  if (preview.isPending)
    return (
      <div data-slot="book-catalogue-sample" aria-hidden="true" className={grid}>
        {[0, 1, 2].map((key) => (
          <div className="space-y-2" key={key}>
            <Skeleton className="aspect-[5/7] w-full rounded-lg" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
        ))}
      </div>
    );
  const page = preview.data;
  if (page?.recovery?.status !== 'ready' || !page.result) return null;
  const byline = new Intl.ListFormat(locale, { type: 'conjunction', style: 'short' });
  const books = page.result.subjects.flatMap((hit) => {
    const id = admittedCatalogueWorkId(hit);
    if (!id || hit.type !== request.type || !hit.summary) return [];
    const label = pickText(hit.labels, locale);
    const title = label.text.trim();
    if (!title) return [];
    const authors = (hit.facts?.['schema:author'] ?? [])
      .flatMap((fact) => (fact.kind === 'item' ? [pickText(fact.labels, locale).text.trim()] : []))
      .filter(Boolean);
    return [{ id, title, lang: label.lang, author: byline.format(authors), cover: coverOf(hit.summary) }];
  });
  if (!books.length) return null;
  return (
    <ul
      {...navigation}
      className={books.length === 1 ? 'min-w-0' : grid}
      data-slot="book-catalogue-sample"
      aria-label={label}
    >
      {books.map((book) => (
        <li key={book.id} lang={book.lang ?? undefined} className="min-w-0">
          <BookCard
            book={book}
            href={subjectHref({ id: book.id, label: book.title }, locale).href}
            headingLevel={2}
            layout={books.length === 1 ? 'compact' : 'cover'}
            density="large"
          />
        </li>
      ))}
    </ul>
  );
}
