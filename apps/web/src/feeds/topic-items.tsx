import { CoverCard, CoverGrid, CoverRow } from '@rezics/ui/cover-card';
import type { MouseEvent } from 'react';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject } from '../media/summary';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { discoverySearchHref } from '../search/search-params';
import { subjectHref } from '../subject/subject-href';
import { zoneRouteHref, zoneSubjectHref } from '../zones/visit';
import { bookSearch, topicSelection, zoneListSelection, type ListSelection, type TopicBook } from './topics';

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
    ? zoneRouteHref(locale, zone.id, zone.route, undefined, topicSelection(zone, topic.terms), zone.node)
    : discoverySearchHref(locale, bookSearch(topic.terms, locale));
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
  const cards = books.map(({ id, title, summary, language, author, type, withheldTarget, medium }) => {
    const label = title || m.subject_value_unlabelled();
    const href = topic?.zone
      ? zoneSubjectHref(locale, topic.zone.id, id) + '?' + new URLSearchParams({ via: topicHref(topic, locale) })
      : subjectHref({ id, label }, locale).href;
    const synopsis = synopses ? summary?.description : undefined;
    const card = (
      <CoverCard
        key={id}
        title={label}
        {...(language ? { titleLang: language } : {})}
        {...(withheldTarget ? {} : { href, onClick: remember })}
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
