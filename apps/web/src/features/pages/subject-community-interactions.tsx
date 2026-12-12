import { QueryClientContext } from '@tanstack/react-query';
import { type ReactNode, useContext, useMemo, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import { normalizeSessionObservation } from '../../session/browser-state';
import { browserObservation, type BrowserObservationSnapshot } from '../../session';
import { SignInPrompt } from '../../threads/write-prompts';
import { threadCommentsHref } from '../../threads/thread-href';
import type { ThreadReactionsProps } from '../../threads/thread-reactions';
import { ThreadWatch, type ThreadWatchProps } from '../../threads/thread-watch';
import type { CommunityReactionFreshness, CommunityThread } from './subject-community';
import { useSubjectCommunityLifetime } from './subject-community-lifetime';
import { FeedActionBar } from '../feed/action-bar';
import { ThreadCardMenu, ThreadCardSave } from '../feed/thread-card-menu';
import { subjectReviewReplyCount } from './subject-review-row';
import type { VerificationConfig } from '../../report/turnstile';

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
  review = false,
  details,
  compact = false,
  children,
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
  review?: boolean;
  details?: ReactNode;
  compact?: boolean;
  children(actions: ReactNode, menu: ReactNode): ReactNode;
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
  const actionReader =
    client &&
    sessionKnown &&
    session.state === 'signed-in' &&
    observation.state === 'signed-in' &&
    observation.observation.subject === session.subject
      ? session.subject
      : null;
  const sessionMatches = actionReader !== null && actionReader === reader;
  const advice = thread.actions;
  const counts = reactionsAsOf === null ? undefined : thread.reactions;
  const viewerReaction = sessionMatches ? thread.viewerReaction : undefined;
  const watchAdvice = advice?.watch;
  const currentWatch = watchAdvice?.state === 'current' ? watchAdvice : null;
  const watchAdviceState =
    watchAdvice?.state === 'empty' || watchAdvice?.state === 'denied' || watchAdvice?.state === 'unavailable'
      ? watchAdvice.state
      : undefined;
  const canReact =
    !compact &&
    advice?.reaction === 'available' &&
    sessionMatches &&
    counts !== undefined &&
    viewerReaction !== undefined &&
    reactionsAsOf !== null;
  const canWatch = !compact && currentWatch !== null && reader !== null && sessionMatches;
  const canShowWatchAdvice = !compact && watchAdviceState !== undefined && reader !== null && sessionMatches;
  const lifetime = useSubjectCommunityLifetime({
    subjectId: subject.id,
    contextId,
    reader,
    route: href,
    source,
    targetId: thread.id,
    ready: true,
    locale,
    credentialEpoch:
      observation.state === 'signed-in' && observation.observation.subject === reader
        ? String(observation.observation.id)
        : null,
  });
  const readAuthority = useMemo(() => Object.freeze({}), [lifetime.key]);
  const options = { locale: locale as never };
  const replyHref = `${href}${href.includes('#') ? '' : '#reply'}`;
  const reactionSignIn =
    (review || !compact) && advice?.reaction === 'sign_in_required' && reader === null && session.state !== 'signed-in';
  const watchSignIn = !compact && advice?.watch?.state === 'sign_in_required' && reader === null;
  const showOverflow = advice?.overflow === true;

  const replyCount = subjectReviewReplyCount(thread);
  const target = { kind: 'thread' as const, id: thread.id };
  const reaction =
    counts === undefined
      ? undefined
      : {
          target,
          counts,
          value: viewerReaction ?? null,
          personalReady: canReact || reactionSignIn,
          signInAllowed: reactionSignIn,
          readOnly: !canReact && !reactionSignIn,
          ...(canReact
            ? {
                reactionOrigin: lifetime,
                readAuthority,
                queueChanges: false,
                settleWithRead: true,
                sourceWatermark: reactionsAsOf,
                ...(preparedTransport ? { preparedTransport } : {}),
              }
            : {}),
        };
  const watch = canWatch ? (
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
  ) : null;
  const title = thread.title ?? m.threads_untitled({}, options);
  const cardWatch = watchAdviceState === 'denied' || (!review && watch) ? false : canWatch ? watch : undefined;
  const overflow = (
    <ThreadCardMenu
      threadId={thread.id}
      title={title}
      href={href}
      shareHref={href}
      origin={lifetime}
      reader={actionReader}
      watch={cardWatch}
      details={details}
      {...(showOverflow && verification ? { verification } : {})}
    />
  );

  const privateControls = canReact || canWatch || canShowWatchAdvice;
  const actions = (
    <div
      className="flex w-full min-w-0 flex-wrap items-center gap-3 [&_[data-slot=feed-action-bar]]:w-auto"
      data-slot={privateControls ? 'community-actions' : undefined}
    >
      <FeedActionBar
        locale={locale}
        href={href}
        origin={lifetime}
        title={title}
        signedIn={sessionMatches}
        reaction={reaction}
        unavailableReaction={reaction ? undefined : reactionSignIn ? 'sign-in' : 'read-only'}
        viewerReactionUnavailable={sessionMatches && viewerReaction === undefined}
        replyCount={replyCount}
        reply={{ href: threadCommentsHref(href), public: true }}
        layout="engagement"
      >
        {review && (
          <div className="contents" data-slot="subject-review-overflow">
            {overflow}
          </div>
        )}
        <ThreadCardSave threadId={thread.id} title={title} href={href} origin={lifetime} reader={actionReader} />
      </FeedActionBar>
      {review ? null : watch}
    </div>
  );
  return children(actions, review ? null : overflow);
}
