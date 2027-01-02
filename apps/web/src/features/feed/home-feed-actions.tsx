import type { MenuEntry } from '@rezics/ui/menu';
import { savedPostSource } from '../../favorites/post';
import type { ReactNode } from 'react';
import { FileText, Folders } from 'lucide-react';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import {
  parsePublicCollectionDirectoryAddress,
  publicCollectionDirectoryHref,
} from '../../search/contracts/collection-directory';
import { ResourceMoreActions } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/turnstile';
import { feedConversationActivity } from '../../threads/activity';
import { subjectUrlForView } from '../../subject/subject-href';
import { threadCommentsHref } from '../../threads/thread-href';
import type { ReactionCommandRecovery } from '../../threads/contract/reaction-recovery';
import { homeFeedDestination, homeFeedTitle } from './home-feed-destination';
import type { FeedItem, FeedPage } from '../pages/home-feed-read';
import { FeedActionBar, type FeedActionBarProps } from './action-bar';
import { homeFeedReaction, homeFeedReactionStatus, homeNativeReactionAdviceInstalled } from './home-feed-reaction';
import { admittedFeedWorkId } from './home-work-library/contract';
import { HomeWorkLibraryAction } from './home-work-library/view';
import { isBookShelf } from './home-work-library/action';
import { feedPostByline } from './card-attribution';
import { feedPostRevision, feedReviewDetails } from './card-presentation';
import { ThreadCardMenu, ThreadCardSave } from './thread-card-menu';

/** Consume only the generated feed contract. No invented reaction fields and no per-row point reads. */
type CardProps = {
  item: FeedItem;
  locale: string;
  signedIn: boolean;
  children?: ReactNode;
  origin?: FeedActionBarProps['origin'];
};

function threadProps({ item, locale, signedIn, origin }: CardProps) {
  const destination = item.destination;
  const href = homeFeedDestination(item, locale);
  if (!href || (destination.kind !== 'thread' && destination.kind !== 'post')) return;
  return {
    threadId: destination.kind === 'thread' ? destination.id : destination.threadId,
    ...(destination.kind === 'post' ? { postId: destination.postId } : {}),
    title: homeFeedTitle(item, locale),
    href,
    origin: origin ?? { key: item.id, isCurrent: () => true },
    reader: signedIn ? (origin?.reader ?? null) : null,
  };
}

export function HomeFeedMenu({
  tuning = [],
  verification,
  sourceIsCurrent,
  ...props
}: CardProps & {
  verification?: VerificationConfig | undefined;
  sourceIsCurrent?: () => boolean;
  tuning?: MenuEntry[] | undefined;
}) {
  const { item, locale } = props;
  const href = homeFeedDestination(item, locale);
  const dest = item.destination;
  const kind = dest.kind;
  if (!href || (kind === 'account' && (dest.id !== item.key.id || dest.id !== item.summary.id))) return null;
  const currentSource = sourceIsCurrent ? { sourceIsCurrent } : {};
  const thread = threadProps(props);
  const title = thread?.title ?? homeFeedTitle(item, locale);
  const byline = feedPostByline(item, locale);
  const contentTitle = byline ? `${byline} · ${title}` : title;
  const workId = admittedFeedWorkId(item);
  const collections =
    item.source === 'discovery' && workId && item.key.id === workId
      ? parsePublicCollectionDirectoryAddress({ subject: workId })
      : undefined;
  const revision = feedPostRevision(item);
  const entries: MenuEntry[] = revision
    ? [
        {
          type: 'link',
          href: exactRevisionHref(revision, locale),
          label: m.subject_review_summary_post({}, { locale: locale as Locale }),
          icon: <FileText />,
        },
        ...tuning,
      ]
    : tuning;
  return thread ? (
    <ThreadCardMenu
      key={thread.origin.key}
      {...thread}
      extraEntries={entries}
      contentTitle={contentTitle}
      details={feedReviewDetails(item, locale)}
      shareHref={href}
      {...currentSource}
      {...(verification ? { verification } : {})}
    />
  ) : (
    <ResourceMoreActions
      target={{ kind, id: dest.id }}
      canonicalHref={href}
      contentTitle={title}
      // An unnamed work can use its opening prose as a card heading. Keep that text out of a saved link.
      favoriteSource={
        kind === 'subject'
          ? 'label' in item.summary && item.summary.id === dest.id
            ? (item.summary.label?.value.trim() ?? '')
            : ''
          : undefined
      }
      shareTitle={title}
      verification={kind === 'realm' || kind === 'subject' ? verification : undefined}
      extraEntries={[
        ...entries,
        ...(collections?.state === 'ready' && collections.address.subject
          ? [
              {
                type: 'link' as const,
                href: publicCollectionDirectoryHref(locale, collections.address),
                label: m.rw_home_find_collections({}, { locale: locale as Locale }),
                icon: <Folders />,
              },
            ]
          : []),
      ]}
      {...currentSource}
    />
  );
}

export function HomeFeedActions({
  item,
  locale,
  signedIn,
  children,
  origin,
  reactionsAsOf,
  hasReactionFreshness = false,
  onRetry,
  busy = false,
  commandRecovery,
  reactionPending = false,
}: CardProps & {
  commandRecovery?: ReactionCommandRecovery | undefined;
  reactionPending?: boolean;
  reactionsAsOf?: FeedPage['reactionsAsOf'];
  hasReactionFreshness?: boolean;
  onRetry?: (() => void) | undefined;
  busy?: boolean;
}) {
  const href = homeFeedDestination(item, locale);
  const destination = item.destination;
  const kind = destination.kind;
  if (kind !== 'thread' && kind !== 'post' && kind !== 'subject') return children;
  const thread = threadProps({ item, locale, signedIn, origin });
  const { summary } = item;
  if (
    thread &&
    destination.kind === 'post' &&
    'threadId' in summary &&
    summary.id === destination.postId &&
    summary.threadId === destination.threadId &&
    summary.createdAt
  ) {
    const author = summary.author;
    thread.title = savedPostSource(
      thread.title,
      { createdAt: summary.createdAt, isReply: summary.parentContext?.kind === 'reply' },
      author?.displayName || (author?.handle ? '@' + author.handle : null),
    );
  }
  const workId = admittedFeedWorkId(item);
  const activity = kind === 'thread' ? feedConversationActivity(item.summary) : null;
  const reaction = homeFeedReaction(item, {
    signedIn,
    ...(origin === undefined ? {} : { origin: { ...origin, reader: origin.reader ?? null } }),
    reactionsAsOf,
    hasReactionFreshness,
  });
  // The response owner handles a pending or retired binding once, outside the individual rows.
  const reactionStatus = busy || (origin && !origin.isCurrent()) ? undefined : homeFeedReactionStatus(item, reaction);
  return (
    <FeedActionBar
      locale={locale}
      href={href}
      title={homeFeedTitle(item, locale)}
      signedIn={signedIn}
      replyCount={activity?.state === 'current' ? activity.count : undefined}
      reaction={
        reaction && {
          ...reaction,
          ...(homeNativeReactionAdviceInstalled && commandRecovery
            ? {
                commandRecovery,
                personalReady: reaction.personalReady && !reactionPending,
              }
            : {}),
          onMutation: async () => {
            if (homeNativeReactionAdviceInstalled && commandRecovery) return;
            if (origin?.isCurrent() ?? true) onRetry?.();
          },
        }
      }
      reactionStatus={reactionStatus}
      subjectTarget={kind === 'subject'}
      onRetry={onRetry}
      pageBusy={busy}
      origin={origin}
      layout="engagement"
      reply={
        href
          ? {
              href:
                kind === 'subject'
                  ? subjectUrlForView({ href }, 'discussion')
                  : kind === 'post'
                    ? href
                    : threadCommentsHref(href),
              public: true,
            }
          : undefined
      }
      library={
        workId && href && !isBookShelf(item.key.kind)
          ? {
              control: (
                <HomeWorkLibraryAction
                  rowKey={item.id}
                  subjectId={workId}
                  subjectType={item.key.kind}
                  href={href}
                  title={homeFeedTitle(item, locale)}
                  locale={locale}
                  signedIn={signedIn}
                />
              ),
            }
          : undefined
      }
    >
      {thread ? <ThreadCardSave {...thread} /> : null}
      {children}
    </FeedActionBar>
  );
}
