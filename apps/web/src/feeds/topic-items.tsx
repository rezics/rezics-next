import { CoverCard, CoverGrid, CoverRow } from '@rezics/ui/cover-card';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { MouseEvent } from 'react';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject } from '../media/summary';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { discoverySearchHref } from '../search/search-params';
import { subjectHref } from '../subject/subject-href';
import { zoneRouteHref, zoneSubjectHref } from '../zones/visit';
import { topicSelection, zoneListSelection } from './topic-selection';
import { bookSearch, type ListSelection, type TopicBook } from './topics';

export function topicHref(topic: ListSelection, locale: string) {
  const { zone } = topic;
  if (!('terms' in topic))
    return zoneRouteHref(
      locale,
      topic.zone.id,
      topic.zone.route,
      undefined,
      zoneListSelection(topic.zone),
      topic.zone.node,
    );
  return zone
    ? zoneRouteHref(
        locale,
        zone.id,
        zone.route,
        undefined,
        topicSelection(zone, topic.terms, topic.characterBands),
        zone.node,
      )
    : discoverySearchHref(locale, bookSearch(topic.terms, locale));
}

function bookHref(book: TopicBook, topic: ListSelection | undefined, locale: string) {
  if (book.withheldTarget) return;
  return topic?.zone
    ? zoneSubjectHref(locale, topic.zone.id, book.id) + '?' + new URLSearchParams({ via: topicHref(topic, locale) })
    : subjectHref({ id: book.id, label: book.title || m.subject_value_unlabelled() }, locale).href;
}

/** The cover already appears on another shelf. Open from this selection and return to this exact link. */
export function SharedBooks({
  books,
  withCovers,
  topic,
  shelf,
  remember,
}: {
  books: TopicBook[];
  withCovers: boolean;
  topic: ListSelection | undefined;
  shelf: string;
  remember: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const locale = getLocale();
  const peers = identityPeers(
    books.filter((book) => !book.withheldTarget),
    (book) => book.id,
    (book) => [book.title || m.subject_value_unlabelled(), book.author],
  );
  return (
    <div className="text-sm">
      {withCovers && <p className="text-muted-foreground">{m.books_discovery_above()}</p>}
      <ul className="flex flex-wrap items-center gap-x-4">
        {books.map((book) => {
          const href = bookHref(book, topic, locale);
          const matches = peers.get(book.id);
          const label = (
            <>
              <bdi lang={book.language}>{book.title || m.subject_value_unlabelled()}</bdi>
              {book.author && (
                <>
                  {' '}
                  · <bdi>{book.author}</bdi>
                </>
              )}
              {matches && (
                <>
                  {' '}
                  · <bdi>{shortenIdentifier(book.id, matches)}</bdi>
                </>
              )}
            </>
          );
          return (
            <li key={book.id} className="min-w-0 wrap-anywhere">
              {href ? (
                <a
                  href={href}
                  data-history-return-key={JSON.stringify([shelf, book.id])}
                  className="ui-touch-target inline-block content-center underline underline-offset-4"
                  onClick={remember}
                >
                  {label}
                </a>
              ) : (
                label
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Books({
  books,
  topic,
  remember,
  preview,
  synopses,
}: {
  books: TopicBook[];
  topic?: ListSelection | undefined;
  remember: (event: MouseEvent<HTMLAnchorElement>) => void;
  preview?: string;
  synopses?: boolean;
}) {
  const locale = getLocale();
  const cards = books.map((book) => {
    const { id, title, summary, language, author, type, medium } = book;
    const label = title || m.subject_value_unlabelled();
    const href = bookHref(book, topic, locale);
    const synopsis = synopses ? summary?.description : undefined;
    const card = (
      <CoverCard
        key={id}
        title={label}
        {...(language ? { titleLang: language } : {})}
        {...(href ? { href, onClick: remember } : {})}
        secondary={
          author ??
          medium ??
          (synopsis && synopsis.value.trim() !== label ? (
            <span lang={synopsis.language} className="line-clamp-2">
              {synopsis.value}
            </span>
          ) : undefined)
        }
        compactTitle
        cover={{
          subject: coverSubject(id, label, summary, type ?? 'schema:Book'),
          cover: coverOf(summary),
          src: coverSrc,
          labels: {
            withheld: m.subject_cover_withheld(),
            reveal: m.subject_cover_reveal(),
            credit: m.subject_cover_credit(),
            via: m.subject_cover_via(),
          },
        }}
      />
    );
    return preview ? (
      card
    ) : (
      <div key={id} data-feed-id={id} tabIndex={-1} className="min-w-0">
        {card}
      </div>
    );
  });
  return preview ? (
    <CoverRow
      label={preview}
      role="group"
      ratio="5:7"
      layout="discovery"
      navigation={{ previous: m.book_contents_previous_works(), next: m.book_contents_next_works() }}
    >
      {cards}
    </CoverRow>
  ) : (
    <CoverGrid ratio="5:7">{cards}</CoverGrid>
  );
}
