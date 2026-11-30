import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useMemo, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import { normalizeSessionObservation } from '../../session/browser-state';
import { browserObservation, type BrowserObservationSnapshot } from '../../session';
import { SignInPrompt } from '../../threads/write-prompts';
import { type ThreadReactionsProps } from '../../threads/thread-reactions';
import { ThreadWatch, type ThreadWatchProps } from '../../threads/thread-watch';
import type { CommunityReactionFreshness, CommunityThread } from './subject-community';
import { useSubjectCommunityLifetime } from './subject-community-lifetime';
import { PostActions } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/turnstile';

import { FeedActionBar, type FeedCardLayout } from '../feed/action-bar';
import { conversationActivity, threadActivity } from '../../threads/activity';

// Standalone lists have no QueryClient. React requires the same snapshot until the store changes.
const UNKNOWN_OBSERVATION: BrowserObservationSnapshot = { state: 'unknown' };
const unknownObservation = () => UNKNOWN_OBSERVATION;
const noSubscribe = () => () => {};

/** Only exact controls admitted by the selected native card are mounted here. */
export function SubjectCommunityInteractions({
  thread,
  subject,
  locale,
  href,
  contextId,
  reader,
  source,
  reactionsAsOf,
  preparedTransport,
  preparedWatch,
  refreshAdvice,
  verification,
  renderCard = (menu, footer) => (
    <>
      {menu}
      {footer}
    </>
  ),
  boardHref,
}: {
  thread: CommunityThread;
  subject: { id: string; label: string };
  locale: string;
  href: string;
  contextId: string | null;
  reader: string | null;
  source: string;
  reactionsAsOf: CommunityReactionFreshness;
  preparedTransport?: ThreadReactionsProps['preparedTransport'];
  preparedWatch?: ThreadWatchProps['native'];
  refreshAdvice?: ThreadWatchProps['refreshAdvice'];
  verification?: VerificationConfig;
  renderCard?: FeedCardLayout;
  boardHref?: string;
}) {
  const client = useContext(QueryClientContext);
  const observationStore = client ? browserObservation(client) : undefined;
  const observation = useSyncExternalStore(
    observationStore?.subscribe ?? noSubscribe,
    observationStore?.getSnapshot ?? unknownObservation,
    observationStore?.getServerSnapshot ?? unknownObservation,
  );
  const sessionState = client?.getQueryState(['session']);
  const session = normalizeSessionObservation(client?.getQueryData(['session']));
  const sessionKnown = !client || sessionState?.status === 'success';
  const sessionMatches = Boolean(
    client &&
    sessionKnown &&
    reader !== null &&
    session.state === 'signed-in' &&
    session.subject === reader &&
    observation.state === 'signed-in' &&
    observation.observation.subject === reader,
  );
  const advice = thread.actions;
  const watchAdvice = advice?.watch;
  const currentWatch = watchAdvice?.state === 'current' ? watchAdvice : null;
  const watchAdviceState =
    watchAdvice?.state === 'empty' || watchAdvice?.state === 'denied' || watchAdvice?.state === 'unavailable'
      ? watchAdvice.state
      : undefined;
  const canReact =
    advice?.reaction === 'available' &&
    reader !== null &&
    sessionMatches &&
    thread.reactions !== undefined &&
    thread.viewerReaction !== undefined &&
    reactionsAsOf !== null;
  const canWatch = currentWatch !== null && reader !== null && sessionMatches;
  const canShowWatchAdvice = watchAdviceState !== undefined && reader !== null && sessionMatches;
  const lifetime = useSubjectCommunityLifetime({
    subjectId: subject.id,
    contextId,
    reader,
    route: href,
    source,
    targetId: thread.id,
    ready: canReact || canWatch || canShowWatchAdvice,
    locale,
    credentialEpoch:
      observation.state === 'signed-in' && observation.observation.subject === reader
        ? String(observation.observation.id)
        : null,
  });
  const readAuthority = useMemo(() => Object.freeze({}), [lifetime.key]);
  const options = { locale: locale as never };
  const replyHref = `${href}${href.includes('#') ? '' : '#reply'}`;
  const reactionSignIn = advice?.reaction === 'sign_in_required' && reader === null;
  const watchSignIn = advice?.watch?.state === 'sign_in_required' && reader === null;
  const showReply =
    (advice?.reply === 'available' && reader !== null && sessionMatches) ||
    (advice?.reply === 'sign_in_required' && reader === null);
  const showOverflow = advice?.overflow === true;

  const activity = conversationActivity(thread.nativeCard?.comments ?? undefined);
  const replyCount =
    activity.state === 'current'
      ? activity.count
      : thread.nativeCard
        ? undefined
        : thread.card?.activity
          ? (threadActivity(thread.card.activity).replyCount ?? undefined)
          : undefined;
  return (
    <FeedActionBar
      locale={locale}
      title={thread.title ?? m.threads_untitled({}, options)}
      href={href}
      publicShareHref={href}
      signedIn={reader !== null}
      reply={showReply ? { href: replyHref } : undefined}
      replyUnavailable={!showReply}
      replyCount={replyCount}
      reaction={{
        target: { kind: 'thread', id: thread.id },
        counts: reactionsAsOf ? (thread.reactions ?? {}) : {},
        countsAvailable: reactionsAsOf !== null && thread.reactions !== undefined,
        value: sessionMatches && reactionsAsOf ? (thread.viewerReaction ?? null) : null,
        viewerAvailable: sessionMatches && thread.viewerReaction !== undefined,
        personalReady: canReact || reactionSignIn,
        signInAllowed: reactionSignIn,
        ...(canReact
          ? {
              reactionOrigin: lifetime,
              sourceWatermark: reactionsAsOf!,
              ...(preparedTransport ? { preparedTransport } : {}),
            }
          : {}),
      }}
      reactionPresentation="feed"
      renderCard={(menu, footer) =>
        renderCard(
          <div data-slot="feed-card-menu">{menu}</div>,
          <div data-slot={advice ? 'community-actions' : undefined}>{footer}</div>,
        )
      }
      overflow={
        showOverflow && verification
          ? (readEntries) => (
              <PostActions
                target={{ kind: 'thread', id: thread.id }}
                canonicalHref={href}
                verification={verification}
                extraEntries={readEntries}
              />
            )
          : undefined
      }
    >
      {canWatch ? (
        <ThreadWatch
          threadId={thread.id}
          session="signed-in"
          sessionKnown
          viewerId={reader!}
          sessionStamp={source}
          admitted
          returnTo={replyHref}
          {...(currentWatch ? { initialWatching: currentWatch.watching } : {})}
          readAuthority={readAuthority}
          isCurrent={lifetime.isCurrent}
          {...(refreshAdvice ? { refreshAdvice } : {})}
          {...(preparedWatch ? { native: preparedWatch } : {})}
        />
      ) : canShowWatchAdvice ? (
        <ThreadWatch
          threadId={thread.id}
          session="signed-in"
          sessionKnown
          viewerId={reader!}
          sessionStamp={source}
          admitted
          returnTo={replyHref}
          adviceState={watchAdviceState!}
          readAuthority={readAuthority}
          isCurrent={lifetime.isCurrent}
          {...(refreshAdvice ? { refreshAdvice } : {})}
          {...(preparedWatch ? { native: preparedWatch } : {})}
        />
      ) : watchSignIn ? (
        <SignInPrompt returnTo={replyHref} label={m.thread_watch_anonymous({}, options)} compact />
      ) : null}
      {boardHref && (
        <a
          className="inline-flex min-h-8 items-center text-xs text-muted-foreground hover:underline focus-visible:outline-ring pointer-coarse:min-h-11"
          href={boardHref}
        >
          {m.subject_community_board({}, options)}
        </a>
      )}
    </FeedActionBar>
  );
}
