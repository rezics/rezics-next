import type { ReactNode } from 'react';
import { PostActions } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/turnstile';
import { feedConversationActivity } from '../../threads/activity';
import { threadCommentsHref } from '../../threads/thread-href';
import type { ReactionCommandRecovery } from '../../threads/contract/reaction-recovery';
import { homeFeedDestination, homeFeedTitle } from '../pages/home-feed-destination';
import type { FeedItem, FeedPage } from '../pages/home-feed-read';
import { FeedActionBar, feedFeedbackEntries, type FeedActionBarProps } from './action-bar';
import { homeFeedReaction, homeFeedReactionStatus, homeNativeReactionAdviceInstalled } from './home-feed-reaction';
import { HomePublicOwnerActions } from './home-public-owner/view';
import { admittedFeedWorkId } from './home-work-library/contract';
import { HomeWorkLibraryAction } from './home-work-library/view';
import { ThreadCardMenu } from './thread-card-menu';

/** Consume only the generated feed contract. No invented reaction fields and no per-row point reads. */
export function HomeFeedActions({
  item,
  locale,
  signedIn,
  children,
  verification,
  origin,
  reactionsAsOf,
  hasReactionFreshness = false,
  onRetry,
  busy = false,
  commandRecovery,
  reactionPending = false,
}: {
  item: FeedItem;
  commandRecovery?: ReactionCommandRecovery | undefined;
  reactionPending?: boolean;
  locale: string;
  signedIn: boolean;
  children?: ReactNode;
  verification?: VerificationConfig | undefined;
  origin?: FeedActionBarProps['origin'];
  reactionsAsOf?: FeedPage['reactionsAsOf'];
  hasReactionFreshness?: boolean;
  onRetry?: (() => void) | undefined;
  busy?: boolean;
}) {
  const href = homeFeedDestination(item, locale);
  const kind = item.destination.kind;
  if (kind === 'collection' || kind === 'space')
    return (
      <HomePublicOwnerActions item={item} locale={locale} signedIn={signedIn}>
        {children}
      </HomePublicOwnerActions>
    );
  if (kind !== 'thread' && kind !== 'post' && kind !== 'subject') return children;
  const workId = admittedFeedWorkId(item);
  const destination = item.destination;
  const activity = kind === 'thread' ? feedConversationActivity(item.summary) : null;
  const reaction = homeFeedReaction(item, {
    signedIn,
    ...(origin === undefined ? {} : { origin: { ...origin, reader: origin.reader ?? null } }),
    reactionsAsOf,
    hasReactionFreshness,
  });
  const reactionStatus = homeFeedReactionStatus(item, reaction);
  const target =
    destination.kind === 'thread' || destination.kind === 'subject'
      ? { kind: destination.kind, id: destination.id }
      : destination.kind === 'post'
        ? { kind: 'post' as const, id: destination.postId }
        : undefined;
  const conversation = destination.kind === 'thread' || destination.kind === 'post' ? destination : null;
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
      allowGuestOverflow={conversation !== null}
      overflow={
        conversation && href && origin ? (
          <ThreadCardMenu
            threadId={conversation.kind === 'thread' ? conversation.id : conversation.threadId}
            {...(conversation.kind === 'post' ? { postId: conversation.postId } : {})}
            title={homeFeedTitle(item, locale)}
            href={href}
            shareHref={href}
            origin={origin}
            reader={signedIn ? (origin.reader ?? null) : null}
            extraEntries={feedFeedbackEntries(locale, signedIn, href)}
            {...(verification ? { verification } : {})}
          />
        ) : target && verification && href ? (
          <PostActions
            target={target}
            verification={verification}
            canonicalHref={href}
            extraEntries={feedFeedbackEntries(locale, signedIn, href)}
          />
        ) : undefined
      }
      reply={
        (kind === 'thread' || kind === 'post') && href
          ? { href: kind === 'post' ? href : threadCommentsHref(href), public: true }
          : undefined
      }
      library={
        workId && href
          ? {
              control: (
                <HomeWorkLibraryAction
                  rowKey={item.id}
                  subjectId={workId}
                  href={`${href}?slot=collections`}
                  locale={locale}
                  signedIn={signedIn}
                />
              ),
            }
          : undefined
      }
    >
      {children}
    </FeedActionBar>
  );
}
