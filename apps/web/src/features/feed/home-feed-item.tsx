import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { continueProgress } from '../../library/continue-source';
import { progressView } from '../../library/progress-label';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { PostImageGallery } from '../../threads/post-image-gallery';
import { fullDateTime } from '../../threads/byline';
import { feedConversationActivity } from '../../threads/activity';
import { homeFeedDestination, homeFeedResume, homeFeedTitle } from '../pages/home-feed-destination';
import type { FeedItem } from '../pages/home-feed-read';
import type { FeedItemPresentation } from './feed-results';
import { FeedCardAttribution, FeedCardCredits } from './card-attribution';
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
  sectionSource?: FeedItem['source'],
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
    railPlacement: 'footer',
    className:
      'px-2 py-4 wrap-anywhere sm:gap-x-5 sm:px-4 sm:py-5 [&_[data-content-item-slot=context]]:mb-1.5 [&_[data-content-item-slot=title]]:text-xl [&_[data-content-item-slot=title]]:leading-tight sm:[&_[data-content-item-slot=title]]:text-2xl [&_[data-content-item-slot=metadata]:empty]:hidden [&_[data-content-item-slot=preview]:empty]:hidden',
    visual,
    context: (
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <FeedCardContext item={item} kind={kind} locale={locale} showSource={item.source !== sectionSource} />
        <FeedCardAttribution item={item} kind={kind} locale={locale} />
      </div>
    ),
    metadata: (
      <>
        <FeedCardSubjectContext item={item} locale={locale} />
        <FeedCardCredits item={item} locale={locale} />
        {progress?.text ? <span data-slot="feed-card-progress">{progress.text}</span> : null}
        {activity?.state === 'current' && activity.lastActivityAt ? (
          <p data-slot="conversation-activity" className="text-xs text-muted-foreground">
            <time dateTime={activity.lastActivityAt} title={fullDateTime(activity.lastActivityAt, locale)}>
              {m.board_thread_last_activity({ time: fullDateTime(activity.lastActivityAt, locale) }, options)}
            </time>
          </p>
        ) : activity?.state === 'withheld' ? (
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
        {kind === 'collection' || kind === 'space' ? (
          <HomePublicOwnerContext item={item} locale={locale} />
        ) : (
          <FeedCardPreview item={item} />
        )}
        {href && 'photos' in summary && summary.photos?.length ? (
          <div className="mt-2">
            <PostImageGallery images={summary.photos} href={href} locale={locale} />
          </div>
        ) : null}
        <FeedCardParentContext key={parentKey} item={item} locale={locale} {...(origin ? { origin } : {})} />
      </>
    ),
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
