import { collectionItemCount } from './collection-item-count';
import { ChevronRight } from 'lucide-react';
import type { FeedItem } from '@rezics/client';
import { MetaLine } from '@rezics/ui/meta-line';
import { accountHref, collectionMemberSubjectHref, subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

type DiscoveryCard = Extract<FeedItem['summary'], { card: unknown }>['card'];

// These are shortcuts for exact Type IDs. An unlisted Type can still be requested by ID.
export function collectionPresentationChoices(locale: string) {
  const options = { locale: locale as Locale };
  return [
    { value: 'mixed', label: m.library_collection_mixed_label({}, options) },
    { value: 'schema:Book', label: m.work_franchise_kind_book({}, options) },
    { value: 'schema:BookSeries', label: m.work_franchise_kind_book_series({}, options) },
    { value: 'bf:Instance', label: m.content_edition_heading({}, options) },
    { value: 'schema:VideoGame', label: m.work_franchise_kind_game({}, options) },
    { value: 'rezics:AnimeRelease', label: m.library_anilist_media_anime({}, options) },
  ];
}

/** The same public byline applies to discovery cards and Following activity without a count. */
export function CollectionByline({
  curator,
  memberCount,
  presentation,
  locale,
}: {
  curator: DiscoveryCard['curator'];
  memberCount?: number | undefined;
  presentation?: readonly (string | null | undefined)[];
  locale: string;
}) {
  const options = { locale: locale as Locale };
  const count = memberCount === undefined ? null : collectionItemCount(memberCount, locale);
  const supplied = curator.state === 'available' ? curator : null;
  const handle = supplied?.destination?.match(/^\/@([A-Za-z0-9][A-Za-z0-9_-]{0,63})$/)?.[1];
  const name = supplied?.label || (handle ? `@${handle}` : null);
  if (!name && count === null && !presentation) return null;
  const identity = name && (
    <span>
      <span className={presentation ? 'sr-only' : undefined}>{m.discovery_collection_curator({}, options)} </span>
      {handle ? (
        <a
          href={accountHref(locale, handle)}
          className={
            presentation
              ? 'inline-flex min-w-0 max-w-full flex-wrap gap-x-1 text-destination hover:underline'
              : 'text-primary underline underline-offset-4'
          }
        >
          <bdi>{name}</bdi>
          {presentation && name !== `@${handle}` && <bdi dir="ltr">@{handle}</bdi>}
        </a>
      ) : (
        <bdi>{name}</bdi>
      )}
    </span>
  );
  return presentation ? (
    <div className="grid min-w-0 gap-1 text-sm">
      {identity}
      <MetaLine items={[...presentation, count]} />
    </div>
  ) : (
    <MetaLine className="text-sm wrap-anywhere text-muted-foreground" items={[identity, count]} />
  );
}

/** Preview only disclosed occurrences. The caller owns whether the visit returns via Search or the Collection. */
export function CollectionPreview({
  preview,
  locale,
  collectionHref,
  directory = false,
  subjectHrefFor,
  memberKindLabel,
}: {
  preview: DiscoveryCard['preview'];
  locale: string;
  directory?: boolean;
  collectionHref?: string | undefined;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
  memberKindLabel?: ((type: string) => string) | undefined;
}) {
  if (preview.state !== 'available' || !preview.members.length) return null;
  const options = { locale: locale as Locale };
  return (
    <ul
      aria-label={m.discovery_collection_preview({}, options)}
      className={
        directory
          ? 'min-w-0 w-full text-sm divide-y divide-border/60 @min-[40rem]/content-item:w-[22rem]'
          : 'flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-sm'
      }
    >
      {preview.members.map(({ id, subject }) => {
        const target = { id: subject.id, label: subject.label?.value ?? '' };
        const href = collectionHref
          ? collectionMemberSubjectHref(target, locale, collectionHref, id)
          : (subjectHrefFor?.(target) ?? subjectHref(target, locale).href);
        const kind = memberKindLabel?.(subject.type);
        return (
          <li
            key={id}
            data-collection-member-id={id}
            data-subject-type={subject.type}
            className="min-w-0 wrap-anywhere"
          >
            <a
              href={href}
              lang={subject.label?.language}
              className={
                directory
                  ? 'flex min-h-11 w-full items-center gap-2 py-1 font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9'
                  : 'text-primary underline underline-offset-4'
              }
            >
              <bdi className={directory ? 'min-w-0 flex-1' : undefined}>
                {target.label || m.subject_value_unlabelled({}, options)}
              </bdi>
              {directory && kind && (
                <span className="max-w-1/3 text-end text-xs font-normal text-muted-foreground">{kind}</span>
              )}
              {directory && (
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              )}
            </a>
            {!directory && kind ? <span className="ms-2 text-muted-foreground">{kind}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
