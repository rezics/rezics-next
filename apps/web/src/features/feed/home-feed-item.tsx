import { artworkAspectRatio } from '@rezics/composition/display';
import { usableCoverVariants } from '@rezics/ui/cover';
import { cn } from '@rezics/ui/utils';
import { bookReadLink } from '../../books/reader/book-link';
import { continueProgress } from '../../library/continue-source';
import { shelfProgress } from '../../library/progress-label';
import { coverOf } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { PostImageGallery } from '../../threads/post-image-gallery';
import { feedConversationActivity, formatConversationReplyCount } from '../../threads/activity';
import { homeFeedDestination, homeFeedTitle } from '../pages/home-feed-destination';
import type { FeedItem } from '../pages/home-feed-read';
import type { FeedItemPresentation } from './feed-results';
import { FeedCardAccount, FeedCardByline, feedPostByline, WorkByline } from './card-attribution';
import {
  FeedCardContext,
  FeedCardParentContext,
  FeedCardPreview,
  FeedCardSubjectContext,
  FeedCardVisual,
  feedCardKind,
  feedCardLabel,
} from './card-presentation';
import type { FeedActionBarProps } from './action-bar';
import { admittedFeedWorkId } from './home-work-library/contract';
import { HomeWorkRating } from './home-work-library/view';
import { HomeCollectionPreview, HomePublicOwnerContext } from './home-public-owner/view';

function readingProgress(item: Extract<FeedItem, { source: 'continue' }>, locale: string) {
  const session = continueProgress(item.continue.activeProgressSession);
  if (!session) return null;
  const progress = shelfProgress(session, locale);
  // Present completed chapters as a count only when the saved unit is known.
  if (progress && session.mode === 'completed_units' && session.unit === 'chapter' && session.unitLabel)
    return m.home_card_read({ amount: progress.label }, { locale: locale as Locale });
  return progress?.label;
}

/** A current-page projection: no hydration, retained identity, source inference or reordering. */
export function homeFeedItemPresentation(
  item: FeedItem,
  locale: string,
  origin?: FeedActionBarProps['origin'],
  { leadWork, mixed, now }: { leadWork: boolean; mixed: boolean; now?: string } = { leadWork: false, mixed: true },
): FeedItemPresentation {
  const options = { locale: locale as Locale };
  const title = homeFeedTitle(item, locale);
  const details = homeFeedDestination(item, locale);
  const summary = item.summary;
  const workId = admittedFeedWorkId(item);
  // Links shared from the overflow still identify the work. Only this personal action opens the reader.
  const read =
    item.source === 'continue' && details && workId && 'type' in summary ? bookReadLink(details, summary) : undefined;
  const href = read ?? details;
  const activity =
    item.key.owner === 'content' && 'conversationActivity' in summary && summary.conversationActivity !== undefined
      ? feedConversationActivity(summary)
      : null;
  const kind = feedCardKind(item);
  const conversation = item.destination.kind === 'thread' || item.destination.kind === 'post';
  const byline = feedPostByline(item, locale);
  const recommendation = item.source !== 'continue' && workId !== undefined;
  const cover = recommendation && 'label' in summary ? coverOf(summary) : null;
  const ratio = cover && !cover.withheld ? artworkAspectRatio(cover) : undefined;
  const wide = ratio !== undefined && ratio >= 1.25;
  // Extreme artwork still fits inside an ordinary row. A withheld image keeps its compact reveal control.
  const frame = ratio === undefined ? undefined : ratio < 0.5 ? '1:2' : ratio > 3 ? '3:1' : 'artwork';
  const illustration =
    (kind === 'collection' && !href) || (recommendation && !usableCoverVariants(cover?.variants).length)
      ? undefined
      : FeedCardVisual({ item, title, wide, frame });
  const visual = wide ? undefined : illustration;
  const linkPreview =
    href && !conversation && !recommendation && kind !== 'collection'
      ? {
          title,
          lang: 'label' in summary ? summary.label?.language : undefined,
          subtitle: 'handle' in summary && summary.handle ? `@${summary.handle}` : feedCardLabel(item, locale, kind),
          description: 'address' in summary ? summary.summary : undefined,
          visual:
            'label' in summary
              ? summary.cover && !coverOf(summary)?.withheld && visual
              : 'avatar' in summary && summary.avatar && visual,
        }
      : undefined;
  const parentContext = 'parentContext' in summary ? summary.parentContext : undefined;
  const parent = parentContext?.kind === 'reply' ? parentContext.parent : undefined;
  const parentKey = [
    origin?.key ?? '',
    item.id,
    parent?.state ?? parentContext?.kind ?? '',
    parent && 'id' in parent ? parent.id : '',
    parent?.state === 'available' ? parent.revisionId : '',
  ].join(':');
  const publicOwner = kind === 'collection' || kind === 'realm';
  const progress = item.source === 'continue' ? readingProgress(item, locale) : null;
  return {
    'data-feed-id': item.id,
    'data-feed-source': item.source,
    ...(href === undefined ? {} : { href }),
    title,
    ...(read
      ? { primaryLinkLabel: `${m.book_subject_read({}, options)} · ${title}` }
      : byline
        ? { primaryLinkLabel: `${title} · ${byline}` }
        : {}),
    linkPreview,
    ...(leadWork ? { titleDataSlot: 'home-lead-work' } : {}),
    ...('label' in summary && summary.label?.language ? { titleLang: summary.label.language } : {}),
    railPlacement: 'below',
    ...(recommendation && visual ? { previewPlacement: 'below' as const } : {}),
    className: cn(
      'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] py-3 wrap-anywhere sm:py-4 [&_[data-content-item-slot=title]]:text-pretty [&_[data-content-item-slot=title]]:font-bold',
      '@max-[22rem]/content-item:[&_[data-slot=feed-action-bar]]:gap-x-1',
      visual &&
        !recommendation &&
        '@min-[32rem]/content-item:[&_[data-content-item-slot=visual]]:row-span-2 @min-[32rem]/content-item:[&_:has(>[data-content-item-slot=actions])]:col-auto',
      visual &&
        kind === 'collection' &&
        'grid grid-cols-[auto_minmax(0,1fr)] gap-y-2 [&>div:has([data-content-item-slot=title])]:contents ' +
          '@max-[32rem]/content-item:[&_div:has(>[data-content-item-slot=title])]:contents ' +
          '@max-[32rem]/content-item:[&_[data-content-item-slot=visual]]:row-span-3 ' +
          '@max-[32rem]/content-item:[&_[data-content-item-slot=context]]:mb-0 ' +
          '@max-[32rem]/content-item:[&_[data-content-item-slot=metadata]]:mt-0 ' +
          '@max-[32rem]/content-item:[&_[data-content-item-slot=preview]]:col-span-full ' +
          '@max-[32rem]/content-item:[&_[data-content-item-slot=preview]]:mt-0',
      recommendation && '[&_[data-content-item-slot=context]]:mb-0 [&_[data-content-item-slot=title]]:line-clamp-4',
      recommendation && visual && '@max-[22rem]/content-item:[&_[data-content-item-slot=title]]:text-lg',
      leadWork && !recommendation
        ? 'sm:gap-x-5 [&_[data-content-item-slot=title]]:font-serif [&_[data-content-item-slot=title]]:text-2xl [&_[data-content-item-slot=title]]:leading-tight @min-[32rem]/content-item:[&_[data-content-item-slot=title]]:text-[1.75rem]'
        : !conversation &&
            'sm:gap-x-5 [&_[data-content-item-slot=title]]:text-xl sm:[&_[data-content-item-slot=title]]:text-2xl',
    ),
    visual,
    context: (
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5">
        <FeedCardContext item={item} kind={kind} locale={locale} mixed={mixed} />
        {recommendation && <WorkByline item={item} locale={locale} />}
        {conversation && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <FeedCardByline item={item} locale={locale} now={now} />
          </div>
        )}
      </div>
    ),
    metadata: (
      <>
        {kind === 'account' && <FeedCardAccount item={item} locale={locale} />}
        {publicOwner && <HomePublicOwnerContext item={item} locale={locale} />}
        {progress && (
          <span className="font-medium text-foreground tabular-nums" data-feed-progress>
            {progress}
          </span>
        )}
        {workId && <HomeWorkRating rowKey={item.id} subjectId={workId} locale={locale} />}
        <FeedCardSubjectContext item={item} locale={locale} />
        {activity?.state === 'current' && item.destination.kind !== 'thread' ? (
          <p data-slot="conversation-activity" className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
            <span
              aria-label={
                activity.count.kind === 'lower-bound'
                  ? m.board_thread_replies_lower_bound(
                      { count: formatConversationReplyCount(activity.count, locale).replace(/\+$/, '') },
                      options,
                    )
                  : undefined
              }
            >
              {m.board_thread_replies({ count: formatConversationReplyCount(activity.count, locale) }, options)}
            </span>
          </p>
        ) : null}
      </>
    ),
    preview: (
      <>
        {(!publicOwner || href) && <FeedCardPreview key={origin?.key} item={item} locale={locale} />}
        {wide && illustration}
        {kind === 'collection' && <HomeCollectionPreview item={item} locale={locale} />}
        {href && 'photos' in summary && summary.photos?.length ? (
          <div className="mt-2">
            <PostImageGallery images={summary.photos} href={href} locale={locale} />
          </div>
        ) : null}
        <FeedCardParentContext key={parentKey} item={item} locale={locale} {...(origin ? { origin } : {})} />
      </>
    ),
  };
}
