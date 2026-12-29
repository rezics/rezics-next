import type { ReactNode } from 'react';
import { FeedCardHeader } from './thread-card-menu';
import { cn } from '@rezics/ui/utils';
import { bookReadLink } from '../../books/reader/book-link';
import { continueProgress } from '../../library/continue/continue-source';
import { shelfProgress } from '../../library/activity/progress/progress-label';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { PostImageGallery } from '../../threads/post-image-gallery';
import { feedConversationActivity, formatConversationReplyCount } from '../../threads/activity';
import {
  feedSubjectAbout,
  homeFeedDestination,
  homeFeedTitle,
  homeSubjectTitleLanguage,
} from './home-feed-destination';
import type { FeedItem } from '../pages/home-feed-read';
import type { FeedItemPresentation } from './feed-results';
import { FeedCardAccount, FeedCardByline, feedPostByline, WorkByline } from './card-attribution';
import {
  FeedCardParentContext,
  FeedCardPreview,
  FeedCardSubjectContext,
  feedCardVisual,
  feedCardText,
  feedPostRevision,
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
  { menu, now }: { menu?: ReactNode; now?: string } = {},
): FeedItemPresentation {
  const options = { locale: locale as Locale };
  const title = homeFeedTitle(item, locale);
  const titleLang = homeSubjectTitleLanguage(item);
  const details = homeFeedDestination(item, locale);
  const summary = item.summary;
  const workId = admittedFeedWorkId(item);
  // Links shared from the overflow still identify the work. Only this personal action opens the reader.
  const read =
    item.source === 'continue' && details && workId && 'type' in summary
      ? bookReadLink(details, summary, options.locale)
      : undefined;
  const href = read?.href ?? details;
  const activity =
    item.key.owner === 'content' && 'conversationActivity' in summary && summary.conversationActivity !== undefined
      ? feedConversationActivity(summary)
      : null;
  const kind = feedCardKind(item);
  const conversation = item.destination.kind === 'thread' || item.destination.kind === 'post';
  const byline = feedPostByline(item, locale);
  const about = feedSubjectAbout(item);
  const revision = feedPostRevision(item);
  const photos = about?.photos ?? ('photos' in summary ? summary.photos : undefined);
  const bodyKey = JSON.stringify([origin?.key, item.id, revision?.postId, revision?.revisionId, about?.language]);
  const visual = kind === 'collection' && !href ? undefined : feedCardVisual(item, title);
  const subject = item.destination.kind === 'subject' && 'label' in summary;
  const named = !subject || !!summary.label?.value.trim();
  const hasIdentity = named || !!visual || (subject && !!summary.authors?.length);
  // Replies inherit the thread's headline. Only the opening can introduce an authored question.
  const opening = feedCardText(item);
  const showHeadline =
    item.destination.kind === 'thread' &&
    'title' in summary &&
    !!summary.title?.trim() &&
    (!opening || ('question' in summary && summary.question && !opening.trimStart().startsWith(title.trim())));
  const linkPreview =
    href && !conversation && !about && named && kind !== 'collection'
      ? {
          title,
          lang: 'label' in summary ? summary.label?.language : undefined,
          subtitle: 'handle' in summary && summary.handle ? `@${summary.handle}` : feedCardKindLabel(kind, locale),
          description: 'address' in summary ? summary.summary : undefined,
          visual: 'avatar' in summary ? visual : undefined,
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
    'data-feed-card-kind': kind,
    ...(href === undefined ? {} : { href }),
    title,
    ...(read
      ? { primaryLinkLabel: `${read.label} · ${title}` }
      : byline
        ? { primaryLinkLabel: `${title} · ${byline}` }
        : {}),
    linkPreview,
    ...(titleLang && { titleLang }),
    railPlacement: 'below',
    density: 'compact',
    className: cn(
      'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] wrap-anywhere [--action-fill:transparent]',
      '[&_[data-content-item-slot=context]]:mb-0 [&_[data-content-item-slot=preview]]:mt-1.5 [&_[data-content-item-slot=metadata]]:mt-1',
      '[&_[data-content-item-slot=title]]:text-[15px] [&_[data-content-item-slot=title]]:text-foreground [&_[data-content-item-slot=title]]:font-medium',
      '[&_:has(>[data-content-item-slot=actions])]:mt-1.5 @max-[22rem]/content-item:[&_[data-slot=feed-action-bar]>[data-slot=action-bar]]:gap-x-1',
      !hasIdentity && '[&_[data-content-item-slot=preview]]:mt-0',
    ),
    context: (heading) => {
      const hidden = <div className="sr-only">{heading}</div>;
      if (!hasIdentity) return hidden;
      return (
        <>
          <FeedCardHeader menu={menu}>
            <div className="flex min-w-0 items-center gap-2">
              {conversation ? (
                <FeedCardByline item={item} locale={locale} now={now} />
              ) : (
                <>
                  {visual && (
                    <div data-content-item-slot="visual" className="shrink-0">
                      {visual}
                    </div>
                  )}
                  {named ? (
                    <div className="min-w-0 [&_[data-content-item-slot=title]]:truncate">{heading}</div>
                  ) : (
                    hidden
                  )}
                  {subject && <WorkByline item={item} locale={locale} />}
                </>
              )}
            </div>
          </FeedCardHeader>
          {conversation && (showHeadline ? <div className="mt-1">{heading}</div> : hidden)}
        </>
      );
    },
    actions:
      !hasIdentity && href ? (
        <>
          <a
            href={href}
            data-slot="feed-open-subject"
            className="ui-touch-target ms-auto rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            {m.inbox_notice_open_subject({}, options)}
          </a>
          <div className="contents" data-slot="feed-card-menu">
            {menu}
          </div>
        </>
      ) : null,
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
        {(!publicOwner || href) && <FeedCardPreview key={bodyKey} item={item} locale={locale} />}
        {kind === 'collection' && <HomeCollectionPreview item={item} locale={locale} />}
        {href && photos?.length ? (
          <div className="[&:not(:first-child)]:mt-2">
            <PostImageGallery key={bodyKey} images={photos} locale={locale} />
          </div>
        ) : null}
        <FeedCardParentContext key={parentKey} item={item} locale={locale} {...(origin ? { origin } : {})} />
      </>
    ),
  };
}
