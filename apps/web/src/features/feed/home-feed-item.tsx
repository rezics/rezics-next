import { bundledCompletedUnit } from '@rezics/definitions/bundled-display';
import { cn } from '@rezics/ui/utils';
import { continueProgress } from '../../library/continue-source';
import { progressView } from '../../library/progress-label';
import { localizedUnitPresentation } from '../../library/profiles';
import { progressUnitFields } from '../../library/progress-profile';
import { coverOf } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { PostImageGallery } from '../../threads/post-image-gallery';
import { feedConversationActivity, formatConversationReplyCount } from '../../threads/activity';
import { homeFeedDestination, homeFeedTitle } from '../pages/home-feed-destination';
import type { FeedItem } from '../pages/home-feed-read';
import type { FeedItemPresentation } from './feed-results';
import { FeedCardAccount, FeedCardByline } from './card-attribution';
import {
  FeedCardContext,
  FeedCardParentContext,
  FeedCardPreview,
  FeedCardSubjectContext,
  FeedCardVisual,
  feedCardKind,
  feedCardKindLabel,
} from './card-presentation';
import type { FeedActionBarProps } from './action-bar';
import { admittedFeedWorkId } from './home-work-library/contract';
import { HomeWorkRating } from './home-work-library/view';
import { HomeCollectionPreview, HomePublicOwnerContext } from './home-public-owner/view';

function readingProgress(item: Extract<FeedItem, { source: 'continue' }>, locale: string) {
  const session = continueProgress(item.continue.activeProgressSession);
  if (!session) return null;
  const profile =
    session.mode === 'completed_units' && !session.unitLabel
      ? progressUnitFields(localizedUnitPresentation(bundledCompletedUnit(item.summary.type, session.unit), locale))
      : undefined;
  const progress = progressView({ ...profile, ...session }, locale);
  // Present completed chapters as a count. Never infer the current chapter or total.
  if (progress && session.mode === 'completed_units' && session.unit === 'chapter')
    return m.home_card_read({ amount: progress.text }, { locale: locale as Locale });
  return progress?.text;
}

/** A current-page projection: no hydration, retained identity, source inference or reordering. */
export function homeFeedItemPresentation(
  item: FeedItem,
  locale: string,
  origin?: FeedActionBarProps['origin'],
  leadWork = false,
): FeedItemPresentation {
  const options = { locale: locale as Locale };
  const title = homeFeedTitle(item, locale);
  const href = homeFeedDestination(item, locale);
  const summary = item.summary;
  const activity =
    item.key.owner === 'content' && 'conversationActivity' in summary && summary.conversationActivity !== undefined
      ? feedConversationActivity(summary)
      : null;
  const kind = feedCardKind(item);
  const conversation = kind === 'discussion' || kind === 'review' || kind === 'reply';
  const visual = FeedCardVisual({ item, title });
  const linkPreview =
    href && !conversation && kind !== 'collection'
      ? {
          title,
          lang: 'label' in summary ? summary.label?.language : undefined,
          subtitle: 'handle' in summary && summary.handle ? `@${summary.handle}` : feedCardKindLabel(kind, locale),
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
  const workId = admittedFeedWorkId(item);
  const publicOwner = kind === 'collection' || kind === 'realm';
  const progress = item.source === 'continue' ? readingProgress(item, locale) : null;
  return {
    'data-feed-id': item.id,
    'data-feed-source': item.source,
    ...(href === undefined ? {} : { href }),
    title,
    linkPreview,
    ...(leadWork ? { titleDataSlot: 'home-lead-work' } : {}),
    ...('label' in summary && summary.label?.language ? { titleLang: summary.label.language } : {}),
    railPlacement: 'below',
    className: cn(
      'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] py-3 wrap-anywhere sm:py-4 [&_[data-content-item-slot=title]]:text-pretty [&_[data-content-item-slot=title]]:font-bold',
      '@max-[22rem]/content-item:[&_[data-slot=feed-action-bar]]:gap-x-1 [&_[data-slot=vote-control]]:bg-transparent',
      visual &&
        '@min-[32rem]/content-item:[&_[data-content-item-slot=visual]]:row-span-2 @min-[32rem]/content-item:[&_:has(>[data-content-item-slot=actions])]:col-auto',
      leadWork
        ? 'sm:gap-x-5 [&_[data-content-item-slot=title]]:font-serif [&_[data-content-item-slot=title]]:text-2xl [&_[data-content-item-slot=title]]:leading-tight @min-[32rem]/content-item:[&_[data-content-item-slot=title]]:text-[1.75rem]'
        : !conversation &&
            'sm:gap-x-5 [&_[data-content-item-slot=title]]:text-xl sm:[&_[data-content-item-slot=title]]:text-2xl',
    ),
    visual,
    context: (
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5">
        <FeedCardContext item={item} kind={kind} locale={locale} />
        {conversation && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <FeedCardByline item={item} locale={locale} />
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
