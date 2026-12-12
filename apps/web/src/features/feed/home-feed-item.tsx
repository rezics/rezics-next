import { bundledCompletedUnit } from '@rezics/definitions/bundled-display';
import { cn } from '@rezics/ui/utils';
import { continueProgress } from '../../library/continue-source';
import { progressView } from '../../library/progress-label';
import { localizedUnitPresentation } from '../../library/profiles';
import { progressUnitFields } from '../../library/progress-profile';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { PostImageGallery } from '../../threads/post-image-gallery';
import { feedConversationActivity, formatConversationReplyCount } from '../../threads/activity';
import { homeFeedDestination, homeFeedTitle } from '../pages/home-feed-destination';
import type { FeedItem } from '../pages/home-feed-read';
import type { FeedItemPresentation } from './feed-results';
import { FeedCardAttribution } from './card-attribution';
import {
  FeedCardContext,
  FeedCardParentContext,
  FeedCardPreview,
  FeedCardSubjectContext,
  FeedCardVisual,
  feedCardKind,
} from './card-presentation';
import type { FeedActionBarProps } from './action-bar';
import { HomePublicOwnerContext } from './home-public-owner/view';

function readingProgress(item: Extract<FeedItem, { source: 'continue' }>, locale: string) {
  const session = continueProgress(item.continue.activeProgressSession);
  if (!session || session.mode !== 'completed_units' || session.unitLabel) return progressView(session, locale);
  // Supply the localized noun for the stored pair. A count never implies a chapter position or a total.
  const unit = bundledCompletedUnit(item.summary.type, session.unit);
  const profile = progressUnitFields(localizedUnitPresentation(unit, locale));
  return progressView({ ...profile, ...session }, locale);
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
  const visual = FeedCardVisual({ item, title, href, locale });
  const parentContext = 'parentContext' in summary ? summary.parentContext : undefined;
  const parent = parentContext?.kind === 'reply' ? parentContext.parent : undefined;
  const parentKey = [
    origin?.key ?? '',
    item.id,
    parent?.state ?? parentContext?.kind ?? '',
    parent && 'id' in parent ? parent.id : '',
    parent?.state === 'available' ? parent.revisionId : '',
  ].join(':');
  const progress = item.source === 'continue' ? readingProgress(item, locale) : null;
  return {
    'data-feed-id': item.id,
    'data-feed-source': item.source,
    ...(href === undefined ? {} : { href }),
    title,
    ...(leadWork ? { titleDataSlot: 'home-lead-work' } : {}),
    ...('label' in summary && summary.label?.language ? { titleLang: summary.label.language } : {}),
    railPlacement: 'below',
    className: cn(
      'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] py-4 wrap-anywhere sm:py-5 [&_[data-content-item-slot=title]]:text-pretty',
      leadWork
        ? 'sm:gap-6 sm:py-6 [&_[data-content-item-slot=title]]:font-serif [&_[data-content-item-slot=title]]:text-2xl [&_[data-content-item-slot=title]]:leading-tight sm:[&_[data-content-item-slot=title]]:text-[2rem]'
        : !conversation &&
            'sm:gap-5 [&_[data-content-item-slot=title]]:text-xl sm:[&_[data-content-item-slot=title]]:text-2xl',
      visual &&
        'grid grid-cols-[auto_minmax(0,1fr)] gap-y-3 sm:gap-y-3 [&>div:last-child]:contents [&>div:last-child>div+div]:col-span-full [&>div:last-child>div+div]:mt-0',
    ),
    visual,
    context: (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <FeedCardContext item={item} kind={kind} locale={locale} />
        {conversation && <FeedCardAttribution item={item} kind={kind} locale={locale} />}
      </div>
    ),
    metadata: (
      <>
        {!conversation && <FeedCardAttribution item={item} kind={kind} locale={locale} />}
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
        ) : activity && activity.state !== 'current' ? (
          <div
            data-slot="conversation-activity"
            role="status"
            className="flex flex-wrap gap-x-3 text-sm text-muted-foreground"
          >
            <span>{m.board_thread_activity_unavailable({}, options)}</span>
            {href ? (
              <a href={href} className="text-foreground underline underline-offset-4">
                {m.subject_section_retry({}, options)}
              </a>
            ) : null}
          </div>
        ) : null}
      </>
    ),
    preview: (
      <>
        {kind === 'collection' || kind === 'realm' ? (
          <HomePublicOwnerContext item={item} locale={locale} />
        ) : (
          <FeedCardPreview key={origin?.key} item={item} locale={locale} />
        )}
        {href && 'photos' in summary && summary.photos?.length ? (
          <div className="mt-2">
            <PostImageGallery images={summary.photos} href={href} locale={locale} />
          </div>
        ) : null}
        <FeedCardParentContext key={parentKey} item={item} locale={locale} {...(origin ? { origin } : {})} />
      </>
    ),
    state: progress?.text ? (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium tabular-nums">{progress.text}</span>
    ) : undefined,
  };
}
