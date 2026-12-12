import type { FeedItem } from '@rezics/client';
import { MetaLine } from '@rezics/ui/meta-line';
import { accountHref, collectionMemberSubjectHref, subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';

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
  const count = memberCount === undefined ? null : m.library_collection_item_count({ count: memberCount }, options);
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
  subjectHrefFor,
  memberKindLabel,
}: {
  preview: DiscoveryCard['preview'];
  locale: string;
  collectionHref?: string | undefined;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
  memberKindLabel?: ((type: string) => string) | undefined;
}) {
  if (preview.state !== 'available' || !preview.members.length) return null;
  const options = { locale: locale as Locale };
  return (
    <ul
      aria-label={m.discovery_collection_preview({}, options)}
      className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-sm"
    >
      {preview.members.map(({ id, subject }) => {
        const target = { id: subject.id, label: subject.label?.value ?? '' };
        const href = collectionHref
          ? collectionMemberSubjectHref(target, locale, collectionHref, id)
          : (subjectHrefFor?.(target) ?? subjectHref(target, locale).href);
        const kind = memberKindLabel?.(subject.type);
        return (
          <li key={id} data-collection-member-id={id} data-subject-type={subject.type} className="min-w-0 wrap-anywhere">
            <a href={href} lang={subject.label?.language} className="text-primary underline underline-offset-4">
              <bdi>{target.label || m.subject_value_unlabelled({}, options)}</bdi>
            </a>
            {kind ? <span className="ms-2 text-muted-foreground">{kind}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Layout describes this view. Kind remains an exact native Type, or the explicit mixed default. */
export function CollectionPresentationSummary({
  kind,
  types,
  layout,
  dynamic = false,
  locale = getLocale(),
}: {
  kind?: string | null | undefined;
  types?: readonly { id: string; label: string }[] | null | undefined;
  layout?: 'grid' | 'list';
  dynamic?: boolean;
  locale?: string;
}) {
  const options = { locale: locale as Locale };
  const kindLabel = kind
    ? (types?.find((type) => type.id === kind)?.label ?? kind)
    : m.library_collection_mixed_label({}, options);
  return (
    <div
      className="min-w-0 space-y-2"
      data-collection-presentation={dynamic ? 'dynamic' : 'ordered'}
      {...(layout ? { 'data-collection-layout': layout } : {})}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
        <span className="rounded-md bg-muted px-3 py-1.5">
          {dynamic ? m.collection_presentation_dynamic({}, options) : m.collection_presentation_ordered({}, options)}
        </span>
        {layout ? (
          <span className="rounded-md bg-muted px-3 py-1.5">
            {m.library_layout({}, options)}:{' '}
            {layout === 'grid' ? m.library_layout_grid({}, options) : m.library_layout_list({}, options)}
          </span>
        ) : null}
        <span
          className="min-w-0 rounded-md bg-muted px-3 py-1.5 [overflow-wrap:anywhere]"
          data-collection-kind={kind ?? 'mixed'}
        >
          {m.library_collection_kind({}, options)}: {kindLabel}
        </span>
      </div>
      <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {dynamic
          ? m.collection_presentation_dynamic_help({}, options)
          : m.collection_presentation_ordered_help({}, options)}
      </p>
      {layout === 'grid' && !dynamic ? (
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
          {m.collection_presentation_grid_help({}, options)}
        </p>
      ) : null}
      {!kind ? (
        <p className="max-w-3xl text-sm text-muted-foreground">{m.library_collection_mixed_help({}, options)}</p>
      ) : null}
    </div>
  );
}
