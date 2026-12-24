import { collectionItemCount } from './collection-item-count';
import { ChevronRight } from 'lucide-react';
import type { FeedItem } from '@rezics/client';
import { MetaLine } from '@rezics/ui/meta-line';
import { accountHref, collectionMemberSubjectHref, subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

type DiscoveryCard = Extract<FeedItem['summary'], { card: unknown }>['card'];

/** The same public byline applies to discovery cards and Following activity without a count. */
export function CollectionByline({
  curator,
  memberCount,
  locale,
}: {
  curator: DiscoveryCard['curator'];
  memberCount?: number | undefined;
  locale: string;
}) {
  const options = { locale: locale as Locale };
  const count = memberCount === undefined ? null : collectionItemCount(memberCount, locale);
  const supplied = curator.state === 'available' ? curator : null;
  const handle = supplied?.destination?.match(/^\/@([A-Za-z0-9][A-Za-z0-9_-]{0,63})$/)?.[1];
  const name = supplied?.label || (handle ? `@${handle}` : null);
  if (!name && count === null) return null;
  return (
    <MetaLine
      className="text-sm wrap-anywhere text-muted-foreground"
      items={[
        name ? (
          <span>
            {m.discovery_collection_curator({}, options)}{' '}
            {handle ? (
              <a href={accountHref(locale, handle)} className="text-primary underline underline-offset-4">
                <bdi>{name}</bdi>
              </a>
            ) : (
              <bdi>{name}</bdi>
            )}
          </span>
        ) : null,
        count,
      ]}
    />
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
          ? 'min-w-0 text-sm max-sm:divide-y max-sm:divide-border/60 sm:flex sm:flex-wrap sm:gap-x-5'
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
                  ? 'flex min-h-11 w-full items-center justify-between gap-2 py-1 font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9'
                  : 'text-primary underline underline-offset-4'
              }
            >
              <bdi>{target.label || m.subject_value_unlabelled({}, options)}</bdi>
              {directory && (
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              )}
            </a>
            {kind ? <span className="ms-2 text-muted-foreground">{kind}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
