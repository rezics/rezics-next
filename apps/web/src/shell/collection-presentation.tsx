import { resourceHref, resourceKindLabel, resourceTitle } from './resource-href';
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
  memberCount?: number | null | undefined;
  presentation?: readonly (string | null | undefined)[];
  locale: string;
}) {
  const options = { locale: locale as Locale };
  const count = memberCount == null ? null : collectionItemCount(memberCount, locale);
  const supplied = curator.state === 'available' ? curator : null;
  const handle = supplied?.destination?.match(/^\/@([A-Za-z0-9][A-Za-z0-9_-]{0,63})$/)?.[1];
  const name = supplied?.label || (handle ? `@${handle}` : null);
  if (!name && count === null && !presentation) return null;
  const identity = name && (
    <span>
      <span className={presentation ? 'sr-only' : undefined}>{m.discovery_collection_curator({}, options)} </span>
      {handle && supplied ? (
        <a
          href={accountHref(locale, handle)}
          data-collection-return-key={presentation ? undefined : JSON.stringify(['curator', supplied.id])}
          className={
            presentation
              ? 'inline-flex min-w-0 max-w-full flex-wrap gap-x-1 text-destination hover:underline'
              : 'text-primary underline underline-offset-4'
          }
        >
          <bdi>{name}</bdi>
          {name !== `@${handle}` && (
            <bdi dir="ltr" className={presentation ? undefined : 'ms-1'}>
              @{handle}
            </bdi>
          )}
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
    <MetaLine
      className="text-sm wrap-anywhere text-muted-foreground [&>span+span]:whitespace-nowrap"
      items={[identity, count]}
    />
  );
}

/** Preview only disclosed occurrences. The caller owns whether the visit returns via Search or the Collection. */
export function CollectionPreview({
  preview,
  locale,
  collectionHref,
  layout = 'inline',
  subjectHrefFor,
  memberKindLabel,
}: {
  preview: DiscoveryCard['preview'];
  locale: string;
  layout?: 'inline' | 'directory' | 'feed';
  collectionHref?: string | undefined;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
  memberKindLabel?: ((type: string) => string) | undefined;
}) {
  if (preview.state !== 'available' || !preview.members.length) return null;
  function subjectLink(
    subject: { id: string; type: string; label: { value: string; language: string } | null },
    memberId: string,
  ) {
    const target = { id: subject.id, label: subject.label?.value ?? '' };
    const href = collectionHref
      ? collectionMemberSubjectHref(target, locale, collectionHref, memberId)
      : (subjectHrefFor?.(target) ?? subjectHref(target, locale).href);
    return {
      href,
      kind: memberKindLabel?.(subject.type),
      label: target.label || m.subject_value_unlabelled({}, options),
      type: subject.type,
      language: subject.label?.language,
      targetId: target.id,
    };
  }
  const rows = layout !== 'inline';
  const options = { locale: locale as Locale };
  return (
    <ul
      aria-label={m.discovery_collection_preview({}, options)}
      className={
        rows
          ? 'min-w-0 w-full text-sm divide-y divide-border/60 ' +
            (layout === 'directory' ? '@min-[40rem]/content-item:w-[22rem]' : '[&:not(:first-child)]:mt-2')
          : 'flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-sm'
      }
    >
      {preview.members.map((member) => {
        const { id } = member;
        const { href, kind, label, type, language, targetId } =
          'resource' in member
            ? {
                href: resourceHref(locale, member.resource),
                kind: resourceKindLabel(member.resource, options.locale),
                label: resourceTitle(member.resource, options.locale),
                targetId: member.resource.id,
                type: undefined,
                language: undefined,
              }
            : subjectLink(member.subject, id);
        if (!href) return null;
        return (
          <li key={id} data-collection-member-id={id} data-subject-type={type} className="min-w-0 wrap-anywhere">
            <a
              href={href}
              data-collection-return-key={layout === 'feed' ? JSON.stringify(['member', id, targetId]) : undefined}
              lang={language}
              className={
                rows
                  ? 'flex min-h-11 w-full items-center gap-2 py-1 font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9'
                  : 'text-primary underline underline-offset-4'
              }
            >
              <bdi className={rows ? 'min-w-0 flex-1' : undefined}>{label}</bdi>
              {rows && kind && (
                <span lang={locale} className="max-w-1/3 text-end text-xs font-normal text-muted-foreground">
                  {kind}
                </span>
              )}
              {rows && (
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              )}
            </a>
            {!rows && kind ? <span className="ms-2 text-muted-foreground">{kind}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
