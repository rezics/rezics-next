import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { XIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { WatchAction } from '../watch-action';
import { WatchGuidance, WatchRequest } from '../thread-watch-guidance';
import type { BoardOpeningReactionOrigin } from '../board-opening';
import { watchOptionNames, type BoardWatchNative, type BoardWatchTarget } from './contract';
import { BoardWatchVisit, type BoardWatchView, type BoardWatchVisitBinding } from './visit';
import { useClassificationRefresh } from '../../community/realm-community/classification-refresh';
import { useWatchChoiceAdmission } from './choice-admission';

export type BoardWatchSession = Readonly<{
  state: string;
  subject?: string | null;
  csrfToken?: string | null;
}>;

export type BoardWatchControlProps = Readonly<{
  boardId: string;
  placeTitle?: string | undefined;
  choice?: BoardWatchTarget;
  returnTo: string;
  session: BoardWatchSession;
  authority: Pick<BoardOpeningReactionOrigin, 'key' | 'isCurrent'>;
  native: BoardWatchNative;
}>;

const actionClass = 'ui-control-sm shrink text-start leading-snug';

function phaseMessage(view: BoardWatchView): string {
  if (view.command === 'sending') return m.board_watch_sending();
  if (view.phase === 'checking') return m.board_watch_checking();
  if (view.phase === 'read-failed') return m.thread_watch_read_failed();
  if (view.phase === 'unknown') return m.board_watch_outcome_unknown();
  if (view.phase === 'conflict') return m.board_watch_conflict();
  if (view.phase === 'denied') return m.board_watch_access_lost();
  if (view.phase === 'unavailable') return m.board_watch_unavailable();
  if (view.phase === 'retired') return '';
  const viewer = view.page?.viewer;
  if (!viewer?.watching) return m.board_watch_current_not_watching();
  if (viewer.scope === null) return m.board_watch_choice_unavailable();
  if (viewer.scope) {
    const [first] = viewer.scope.choices;
    return viewer.scope.choices.length === 1
      ? m.board_watch_choice_current({ field: first!.fieldName, name: first!.name })
      : m.board_watch_scope_current({ count: viewer.scope.choices.length });
  }
  return m.board_watch_current_watching();
}

function SignedInBoardWatchControl({
  boardId,
  accountId,
  csrfToken,
  authority,
  choice,
  native,
}: {
  boardId: string;
  accountId: string;
  csrfToken: string;
  authority: BoardWatchControlProps['authority'];
  choice?: BoardWatchTarget;
  native: BoardWatchNative;
}) {
  const value: BoardWatchVisitBinding = {
    boardId,
    accountId,
    csrfToken,
    authorityKey: authority.key,
    ...(choice ? { choice } : {}),
    isCurrent: authority.isCurrent,
    native,
  };
  const latest = useRef<{ value: BoardWatchVisitBinding }>({ value });
  const [visit, setVisit] = useState(() => new BoardWatchVisit(value, () => latest.current));
  // Select the empty replacement view before commit without publishing to the previous store.
  // A discarded render neither updates its authority nor disconnects the committed visit.
  if (!visit.matches(value)) setVisit(new BoardWatchVisit(value, () => latest.current));
  useWatchChoiceAdmission(accountId, visit.observeChoices);
  const view = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const host = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const hadFocus = useRef(false);
  const consequence = useId();
  const busy = view.phase === 'checking' || view.command === 'sending';
  const advice = view.page
    ? view.page.viewer.watching
      ? view.page.actions.unwatch
      : view.page.actions.watch
    : 'not-applicable';
  const scope = view.page?.viewer.scope;
  useClassificationRefresh(!!scope, visit.read);
  const canAdd = visit.canAdd();
  const canRemove = visit.canRemove();
  const atLimit = !!(
    choice &&
    scope?.choices.length === 32 &&
    !scope.choices.some((item) => item.choiceId === choice.choiceId)
  );
  const staleTarget = !!(choice && scope && scope.policyRevision !== choice.policyRevision);
  const canAct = visit.canBegin();
  const canKeep = visit.canKeepListed();
  const reviewing = canKeep && view.reviewingListed;
  const canReplace =
    visit.canReplace() &&
    !(canKeep && choice && scope?.choices.length === 1 && scope.choices[0]?.choiceId === choice.choiceId);
  const replaceLabel = choice ? m.board_watch_replace_choice() : m.board_watch_replace_place();
  const readOnly = view.phase === 'current' && view.command !== 'sending' && advice !== 'available';
  const reloadSelection =
    !!choice && view.command !== 'unknown' && (staleTarget || view.phase === 'conflict' || view.phase === 'denied');
  const canInspect =
    ['read-failed', 'unknown', 'conflict', 'unavailable', 'denied'].includes(view.phase) ||
    view.command === 'unknown' ||
    scope === null ||
    scope?.incomplete ||
    readOnly ||
    staleTarget;

  useLayoutEffect(() => {
    latest.current = { value };
  });
  // Disconnect in commit, before input or late work can use the previous Board visit.
  // The visit itself distinguishes a StrictMode reconnect from a permanent departure.
  useLayoutEffect(() => visit.connect(), [visit]);
  useEffect(() => {
    const element = host.current;
    if (!element || !hadFocus.current || busy) return;
    if (
      document.activeElement === document.body ||
      document.activeElement === element.closest('[role="dialog"]') ||
      element.contains(document.activeElement)
    ) {
      // A new list can put a removal button in the position of the action just taken.
      if (scope !== undefined || view.command === 'acknowledged') status.current?.focus();
      else element.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    }
  }, [busy, view.phase, view.command, scope, visit]);

  if (view.phase === 'retired') return null;
  return (
    <div
      ref={host}
      className="flex min-w-0 max-w-full flex-col items-start gap-1 text-sm"
      aria-busy={busy}
      data-slot="board-watch-control"
      onFocusCapture={() => {
        hadFocus.current = true;
      }}
      onBlurCapture={(event) => {
        if (
          event.relatedTarget &&
          event.relatedTarget !== event.currentTarget.closest('[role="dialog"]') &&
          !event.currentTarget.contains(event.relatedTarget as Node)
        )
          hadFocus.current = false;
      }}
    >
      <p
        ref={status}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {phaseMessage(view)}
      </p>
      {scope && scope.choices.length > 1 ? (
        <ul className="max-h-[min(16rem,34svh)] w-full divide-y divide-border overflow-y-auto overscroll-contain">
          {watchOptionNames(scope).map(({ choiceId, field, name }) => (
            <li key={choiceId} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="text-muted-foreground">
                  <bdi>{field}</bdi> ·{' '}
                </span>
                <bdi>{name}</bdi>
              </span>
              {canRemove ? (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="ui-touch-target shrink-0"
                  title={m.board_watch_remove_choice({ field, name })}
                  aria-label={m.board_watch_remove_choice({ field, name })}
                  onClick={() => visit.remove(choiceId)}
                >
                  <XIcon aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {scope?.incomplete ? (
        <p id={consequence} role="status" className="text-muted-foreground">
          {reviewing ? m.board_watch_keep_warning() : m.board_watch_scope_partial()}
        </p>
      ) : null}
      {atLimit ? (
        <p role="status" className="text-muted-foreground">
          {m.board_watch_scope_limit()}
        </p>
      ) : null}
      {staleTarget ? <p role="status">{m.board_watch_conflict()}</p> : null}
      {view.command === 'acknowledged' &&
      (!view.page ||
        view.page.viewer.revision !== view.acknowledgement?.revision ||
        view.page.viewer.watching !== view.acknowledgement?.watching) ? (
        <p role="status" aria-live="polite">
          {m.board_watch_command_acknowledged()}
        </p>
      ) : null}
      {readOnly ? <p role="status">{m.board_watch_read_only()}</p> : null}
      {canAdd ? (
        <Button type="button" size="sm" className={actionClass} onClick={visit.add}>
          {m.board_watch_add_choice()}
        </Button>
      ) : null}
      {canKeep ? (
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={reviewing ? 'outline' : 'default'}
            className={actionClass}
            aria-describedby={consequence}
            onClick={() => visit.reviewListed(view)}
          >
            {reviewing ? m.action_cancel() : m.board_watch_keep_listed()}
          </Button>
          {reviewing ? (
            <Button
              type="button"
              size="sm"
              className={actionClass}
              aria-describedby={consequence}
              onClick={() => visit.keepListed(view)}
            >
              {m.board_watch_keep_confirm()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {canReplace && !reviewing && !staleTarget ? (
        <Button
          type="button"
          size="sm"
          variant={canAdd || canKeep ? 'outline' : 'default'}
          className={actionClass}
          onClick={visit.replace}
        >
          {replaceLabel}
        </Button>
      ) : null}
      {canAct && !reviewing ? (
        <WatchAction
          scope="publication"
          secondary={canReplace || canKeep}
          watching={!!view.page?.viewer.watching}
          begin={visit.begin}
        />
      ) : null}
      {!busy && typeof view.retryWatching === 'boolean' ? (
        <WatchRequest
          action={
            view.retryEdit === 'add'
              ? m.board_watch_add_choice()
              : view.retryEdit === 'remove'
                ? m.board_watch_remove_one()
                : view.retryEdit === 'keep'
                  ? m.board_watch_keep_request()
                  : view.retryReplace
                    ? replaceLabel
                    : view.retryWatching
                      ? m.board_watch_start()
                      : m.board_watch_stop()
          }
        />
      ) : null}
      {view.command === 'unknown' ? (
        <Button
          type="button"
          size="sm"
          className={actionClass}
          disabled={busy || !visit.canRetry()}
          onClick={visit.retry}
        >
          {m.board_watch_retry_exact()}
        </Button>
      ) : null}
      {canInspect && !reviewing ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={actionClass}
          disabled={busy}
          onClick={() => (reloadSelection ? window.location.reload() : void visit.read())}
        >
          {reloadSelection ? m.shell_client_reload() : m.board_watch_check_again()}
        </Button>
      ) : null}
      {!busy && view.phase !== 'unknown' && view.command === 'unknown' ? (
        <p className="text-xs text-muted-foreground">{m.board_watch_outcome_unknown()}</p>
      ) : null}
      {view.phase === 'conflict' ? (
        <p className="text-xs text-muted-foreground">{m.board_watch_inspect_conflict()}</p>
      ) : null}
      <WatchGuidance scope="publication" />
    </div>
  );
}

export function BoardWatchControl(props: BoardWatchControlProps) {
  if (props.session.state === 'signed-out')
    return (
      <div className="flex min-w-0 max-w-full flex-col items-start gap-1 text-sm" data-slot="board-watch-control">
        <WatchAction
          scope="publication"
          target={props.placeTitle ?? m.realm_follow_discussion_notifications()}
          returnTo={props.returnTo}
          current={props.authority.isCurrent}
        />
        <WatchGuidance scope="publication" />
      </div>
    );
  if (
    props.session.state !== 'signed-in' ||
    typeof props.session.subject !== 'string' ||
    props.session.subject.length === 0 ||
    typeof props.session.csrfToken !== 'string' ||
    props.session.csrfToken.length === 0
  ) {
    const unavailable = props.session.state === 'unavailable' || props.session.state === 'signed-in';
    return (
      <div className="min-w-0 space-y-2" data-slot="board-watch-unready">
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {unavailable ? m.board_watch_unavailable() : m.board_watch_checking()}
        </p>
        {unavailable ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ui-control-sm"
            onClick={() => window.location.reload()}
          >
            {m.shell_client_reload()}
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <SignedInBoardWatchControl
      boardId={props.boardId}
      accountId={props.session.subject}
      csrfToken={props.session.csrfToken}
      authority={props.authority}
      native={props.native}
      {...(props.choice ? { choice: props.choice } : {})}
    />
  );
}
