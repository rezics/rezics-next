import type { ReactNode } from 'react';
import { ResourceMoreActions } from '../../report/content-actions';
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
  sourceIsCurrent,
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
  sourceIsCurrent?: () => boolean;
  reactionsAsOf?: FeedPage['reactionsAsOf'];
  hasReactionFreshness?: boolean;
  onRetry?: (() => void) | undefined;
  busy?: boolean;
}) {
  const href = homeFeedDestination(item, locale);
  const destination = item.destination;
  const kind = destination.kind;
  const currentSource = sourceIsCurrent ? { sourceIsCurrent } : {};
  if (kind === 'collection' || kind === 'space')
    return (
      <HomePublicOwnerActions item={item} locale={locale} signedIn={signedIn}>
        {children}
        {href && (
          <ResourceMoreActions
            target={{ kind, id: destination.id }}
            canonicalHref={href}
            verification={kind === 'space' ? verification : undefined}
            {...currentSource}
          />
        )}
      </HomePublicOwnerActions>
    );
  if (kind === 'account' && href && destination.id === item.key.id && destination.id === item.summary.id)
    return (
      <div className="flex justify-end">
        {children}
        <ResourceMoreActions target={{ kind, id: destination.id }} canonicalHref={href} {...currentSource} />
      </div>
    );
  if (kind !== 'thread' && kind !== 'post' && kind !== 'subject') return children;
  const workId = admittedFeedWorkId(item);
  const activity = kind === 'thread' ? feedConversationActivity(item.summary) : null;
  const reaction = homeFeedReaction(item, {
    signedIn,
    ...(origin === undefined ? {} : { origin: { ...origin, reader: origin.reader ?? null } }),
    reactionsAsOf,
    hasReactionFreshness,
  });
  const reactionStatus = homeFeedReactionStatus(item, reaction);
  const target = { kind, id: kind === 'post' ? destination.postId : destination.id };
  const conversation = kind === 'thread' || kind === 'post' ? destination : null;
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
      allowGuestOverflow
      overflow={
        conversation && href && origin ? (
          <ThreadCardMenu
            threadId={conversation.kind === 'thread' ? conversation.id : conversation.threadId}
            {...(conversation.kind === 'post' ? { postId: conversation.postId } : {})}
            title={homeFeedTitle(item, locale)}
            href={href}
            shareHref={href}
            origin={origin}
            {...currentSource}
            reader={signedIn ? (origin.reader ?? null) : null}
            extraEntries={feedFeedbackEntries(locale, signedIn, href)}
            {...(verification ? { verification } : {})}
          />
        ) : href ? (
          <ResourceMoreActions
            target={target}
            verification={verification}
            canonicalHref={href}
            extraEntries={feedFeedbackEntries(locale, signedIn, href)}
            {...currentSource}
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
