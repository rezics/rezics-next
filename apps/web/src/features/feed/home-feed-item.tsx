import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { continueProgress } from '../../library/continue-source';
import { progressView } from '../../library/progress-label';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { fullDateTime } from '../../threads/byline';
import { PostImageGallery } from '../../threads/post-image-gallery';
import { feedConversationActivity, formatConversationReplyCount } from '../../threads/activity';
import { homeFeedDestination, homeFeedResume, homeFeedTitle } from '../pages/home-feed-destination';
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

/** A current-page projection: no hydration, retained identity, source inference or reordering. */
export function homeFeedItemPresentation(
  item: FeedItem,
  locale: string,
  origin?: FeedActionBarProps['origin'],
): FeedItemPresentation {
  const options = { locale: locale as Locale };
  const title = homeFeedTitle(item, locale);
  const href = homeFeedDestination(item, locale);
  const resume = homeFeedResume(item, locale);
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
  const progress =
    item.source === 'continue' ? progressView(continueProgress(item.continue.activeProgressSession), locale) : null;
  return {
    'data-feed-id': item.id,
    'data-feed-source': item.source,
    ...(href === undefined ? {} : { href }),
    title,
    ...('label' in summary && summary.label?.language ? { titleLang: summary.label.language } : {}),
    railPlacement: 'below',
    className: cn(
      '[overflow-wrap:anywhere]',
      !conversation &&
        'py-4 sm:gap-5 sm:py-5 [&_[data-content-item-slot=title]]:text-xl [&_[data-content-item-slot=title]]:leading-tight sm:[&_[data-content-item-slot=title]]:text-2xl',
      visual &&
        'max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:gap-y-2 max-sm:[&>div:last-child]:contents max-sm:[&>div:last-child>div+div]:col-span-full max-sm:[&>div:last-child>div+div]:mt-0',
    ),
    visual,
    context: <FeedCardContext item={item} kind={kind} locale={locale} />,
    metadata: (
      <>
        <FeedCardAttribution item={item} kind={kind} locale={locale} />
        <FeedCardSubjectContext item={item} locale={locale} />
        {activity?.state === 'current' && (item.destination.kind !== 'thread' || activity.lastActivityAt) ? (
          <p data-slot="conversation-activity" className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
            {item.destination.kind !== 'thread' ? (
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
            ) : null}
            {activity.lastActivityAt ? (
              <time dateTime={activity.lastActivityAt} title={fullDateTime(activity.lastActivityAt, locale)}>
                {m.board_thread_last_activity({ time: fullDateTime(activity.lastActivityAt, locale) }, options)}
              </time>
            ) : null}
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
    state: progress?.text,
    actions:
      resume === undefined ? undefined : (
        <a
          href={resume}
          className={cn(
            buttonVariants({ variant: 'link', size: 'sm' }),
            'h-auto min-h-6 max-w-full whitespace-normal break-words text-foreground',
          )}
        >
          {m.home_continue_label({ title }, options)}
        </a>
      ),
  };
}
