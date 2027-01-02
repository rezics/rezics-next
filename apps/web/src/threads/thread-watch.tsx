import { useLayoutEffect, useRef } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { WatchAction } from './watch-action';
import { WatchGuidance, WatchRequest } from './thread-watch-guidance';
import { useThreadWatchCurrent, type ThreadWatchProps, type ThreadWatchView } from './thread-watch-current';

export type { ThreadWatchProps } from './thread-watch-current';

const actionClass = 'ui-control-sm shrink text-start leading-snug';

function status(view: ThreadWatchView): string {
  const confirmation =
    view.confirmation === true
      ? m.thread_watch_confirm_started()
      : view.confirmation === false
        ? m.thread_watch_confirm_stopped()
        : '';
  const observed =
    confirmation ||
    (typeof view.watching === 'boolean'
      ? view.watching
        ? m.thread_watch_watching()
        : m.thread_watch_not_watching()
      : '');
  if (view.refreshingAdvice) return `${observed} ${m.thread_watch_refreshing()}`.trim();
  if (view.phase === 'advice-refresh-failed') return `${observed} ${m.thread_watch_refresh_failed()}`.trim();
  switch (view.phase) {
    case 'confirmed':
      return observed;
    case 'sending':
      return m.board_watch_sending();
    case 'unknown':
      return observed ? `${observed} · ${m.thread_watch_outcome_unknown()}` : m.thread_watch_outcome_unknown();
    case 'read-failed':
      return view.command
        ? `${m.thread_watch_read_failed()} ${m.thread_watch_outcome_unknown()}`
        : m.thread_watch_read_failed();
    case 'refused':
      return m.thread_watch_refused();
    case 'access-lost':
      return m.thread_watch_access_lost();
    case 'unavailable':
      return m.thread_watch_unavailable();
    case 'advice-empty':
      return m.thread_watch_advice_empty();
    case 'advice-denied':
      return m.thread_watch_advice_denied();
    case 'advice-unavailable':
      return m.thread_watch_advice_unavailable();
    default:
      return m.thread_watch_checking();
  }
}

/** The existing header's private, deliberate point control. Conversation and shared actions remain independent. */
export function ThreadWatch(props: ThreadWatchProps & { title?: string }) {
  const { visit, view } = useThreadWatchCurrent(props);
  const host = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);
  // A changed page-backed watch needs fresh permission before showing its inverse.
  // A lost response only permits an observation, never a second write.
  const readStatus = view.phase === 'unknown' && !!view.command && view.watching === undefined;
  const updatePage = view.phase === 'confirmed' && !view.refreshingAdvice && visit.canRefreshAdvice();
  useVisibleRead(view, readStatus || updatePage ? 0 : null, () => {
    if (visit.snapshot() !== view) return;
    if (readStatus) void visit.read();
    else if (updatePage) void visit.refreshAdvice();
  });
  const busy = view.phase === 'checking' || view.phase === 'sending' || readStatus;
  const adviceRefreshBusy = updatePage || view.refreshingAdvice === true;
  const signedIn = props.sessionKnown && props.session === 'signed-in';
  const canRecover =
    view.phase === 'read-failed' ||
    view.phase === 'refused' ||
    view.phase === 'unavailable' ||
    view.phase === 'unknown';

  useLayoutEffect(() => {
    const element = host.current;
    if (!element || !hadFocus.current || busy || adviceRefreshBusy) return;
    // Keep keyboard recovery reachable when a pending button becomes a different deliberate action.
    if (
      document.activeElement === document.body ||
      element.contains(document.activeElement) ||
      document.activeElement === element.closest('[role="dialog"]')
    )
      element.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [busy, adviceRefreshBusy, view.phase, visit]);

  return (
    <div
      ref={host}
      className="flex min-w-0 max-w-full flex-col items-start gap-1 text-sm"
      aria-busy={visit.ready && (busy || adviceRefreshBusy)}
      onFocusCapture={() => {
        hadFocus.current = true;
      }}
      onBlurCapture={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget as Node) &&
          event.relatedTarget !== event.currentTarget.closest('[role="dialog"]')
        )
          hadFocus.current = false;
      }}
    >
      {!props.sessionKnown || (signedIn && !props.viewerId) ? <p role="status">{m.thread_watch_checking()}</p> : null}
      {props.sessionKnown && props.session === 'signed-out' && props.admitted ? (
        <>
          <WatchAction
            scope="thread"
            target={props.title ?? m.thread_reply_notifications()}
            returnTo={props.returnTo}
            current={props.isCurrent}
          />
          <WatchGuidance scope="thread" />
        </>
      ) : null}
      {props.sessionKnown && !signedIn && (props.session !== 'signed-out' || !props.admitted) ? (
        <p role="status">{m.thread_watch_unavailable()}</p>
      ) : null}
      {signedIn && !props.admitted ? <p role="status">{m.thread_watch_access_lost()}</p> : null}
      {signedIn && props.admitted && props.viewerId ? (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <p role="status" aria-live="polite" aria-atomic="true">
            {status(view)}
          </p>
          {visit.ready &&
          view.phase === 'confirmed' &&
          !adviceRefreshBusy &&
          visit.canBegin() &&
          (typeof props.initialWatching !== 'boolean' || view.watching === props.initialWatching) ? (
            <WatchAction scope="thread" watching={!!view.watching} begin={visit.begin} />
          ) : null}
          {visit.ready && view.command && canRecover ? (
            <WatchRequest action={view.command.watching ? m.thread_watch_watch() : m.thread_watch_stop()} />
          ) : null}
          {visit.ready && view.command && canRecover && !busy ? (
            <Button type="button" size="sm" className={actionClass} onClick={visit.retry}>
              {m.thread_watch_retry_exact()}
            </Button>
          ) : null}
          {visit.ready && view.command && canRecover && !busy && props.allowDiscard ? (
            <Button type="button" variant="ghost" size="sm" className={actionClass} onClick={visit.discard}>
              {m.reaction_discard()}
            </Button>
          ) : null}
          {visit.ready && canRecover && !busy ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={`${actionClass} transition-colors`}
              onClick={() => void visit.read()}
            >
              {m.thread_watch_check_again()}
            </Button>
          ) : null}
          {visit.ready && props.refreshAdvice && !adviceRefreshBusy && visit.canRefreshAdvice() ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={actionClass}
              onClick={() => void visit.refreshAdvice()}
            >
              {m.thread_watch_refresh_advice()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {signedIn && props.admitted ? <WatchGuidance scope="thread" /> : null}
    </div>
  );
}
