import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { LockKeyholeIcon } from 'lucide-react';
import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { ReplyLock, ReplyLockCommand, ReplyLockRead, ReplyLockResult } from './reply-lock-actions';

type Owner = { threadId: string; viewerId: string | null; csrfToken?: string; pageDenied?: boolean };
type Reason = NonNullable<ReplyLock['reason']>;
type Notice = 'stale' | 'changed' | 'failed';
type Visit = {
  owner: Owner;
  controller: AbortController;
  pending: boolean;
  refused: boolean;
  observed?: ReplyLock;
  checked?: ReplyLock;
  attempt?: ReplyLockCommand;
};
type View = {
  visit: Visit;
  result: ReplyLockRead | null;
  notice?: Notice | undefined;
  blocked: boolean;
  changing?: 'pending' | 'uncertain';
  refreshing?: 'pending' | 'failed';
};

const reasons = ['off_topic', 'safety', 'concluded'] as const;
const readTimeout = 10_000;
const changeTimeout = 15_000;

function explain(reason: Reason) {
  return { off_topic: m.gaplock_topic, safety: m.gaplock_safety, concluded: m.gaplock_concluded }[reason]();
}

const actionClass = 'ui-control-sm text-start';

function ManageReplies({
  lock,
  send,
}: {
  lock: ReplyLock;
  send: (next: ReplyLock['reason'], source?: HTMLButtonElement) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Reason | 'reopen'>();
  const [review, setReview] = useState(false);
  const title = lock.reason ? m.gaplock_manage() : m.gaplock_lock();
  function change(next: boolean) {
    setOpen(next);
    if (!next) {
      setReview(false);
      setChoice(undefined);
    }
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger render={<Button type="button" size="sm" variant="outline" className={actionClass} />}>
        {title}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle className="pe-8">{title}</DialogTitle>
        {review && choice ? (
          <div className="space-y-1" role="status">
            <p className="font-medium">{choice === 'reopen' ? m.gaplock_reopen() : explain(choice)}</p>
            <p>{choice === 'reopen' ? m.gaplock_open_effect() : m.gaplock_lock_effect()}</p>
          </div>
        ) : (
          <FieldSet className="gap-2">
            <FieldLegend id={id} variant="label">
              {m.gaplock_reason()}
            </FieldLegend>
            <RadioGroup
              value={choice ?? ''}
              aria-labelledby={id}
              onValueChange={(value) => {
                if (value === 'reopen' && lock.reason) setChoice('reopen');
                else setChoice(reasons.find((reason) => value === reason && reason !== lock.reason));
              }}
            >
              {reasons.map((reason) =>
                lock.reason === reason ? null : (
                  <Field key={reason} orientation="horizontal" className="items-center">
                    <RadioGroupItem id={id + reason} value={reason} />
                    <FieldLabel htmlFor={id + reason}>{explain(reason)}</FieldLabel>
                  </Field>
                ),
              )}
              {lock.reason ? (
                <Field orientation="horizontal" className="items-center">
                  <RadioGroupItem id={id + 'open'} value="reopen" />
                  <FieldLabel htmlFor={id + 'open'}>{m.gaplock_reopen()}</FieldLabel>
                </Field>
              ) : null}
            </RadioGroup>
          </FieldSet>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            className={actionClass}
            disabled={!choice}
            onClick={(event) => {
              if (!choice) return;
              if (!review) setReview(true);
              else send(choice === 'reopen' ? null : choice, event.detail === 0 ? event.currentTarget : undefined);
            }}
          >
            {!review ? m.gaplock_review() : choice === 'reopen' ? m.gaplock_reopen() : m.gaplock_apply()}
          </Button>
          <Button type="button" size="sm" variant="ghost" className={actionClass} onClick={() => change(false)}>
            {m.action_cancel()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** One private observation per admitted reading visit. A recheck never grants permission to reply. */
export function useReplyLock(
  owner: Owner | undefined,
  scope: object,
  isCurrent: () => boolean,
  refreshPage: () => Promise<unknown>,
) {
  const active = useRef<Visit | undefined>(undefined);
  const focus = usePageResultFocus(scope);
  const panelRef = useRef<HTMLDivElement>(null);
  const source = useRef({ owner, isCurrent });
  source.current = { owner, isCurrent };
  const [view, setView] = useState<View>();
  const owns = (visit: Visit) =>
    active.current === visit &&
    !visit.controller.signal.aborted &&
    source.current.owner === visit.owner &&
    source.current.isCurrent();

  async function read(visit: Visit, blocked: boolean, notice?: Notice) {
    if (!owns(visit) || visit.pending || visit.attempt) return;
    visit.pending = true;
    delete visit.observed;
    setView({ visit, blocked: true, result: null, notice });
    let result: ReplyLockRead;
    try {
      result = await readWithin<ReplyLockRead>(
        async (signal) => {
          const { readReplyLock } = await import('./reply-lock-actions');
          if (signal.aborted || !owns(visit)) return { state: 'unavailable' };
          const { threadId, viewerId } = visit.owner;
          return readReplyLock({ data: { threadId, viewerId }, signal });
        },
        visit.controller.signal,
        readTimeout,
      );
    } catch {
      result = { state: 'unavailable' };
    }
    if (!owns(visit)) return;
    visit.pending = false;
    if (visit.refused) {
      // A reply refusal overtook this read. Only a subsequent observation can lift that refusal.
      visit.refused = false;
      void read(visit, true, notice);
      return;
    }
    if (result.state === 'current') visit.observed = result.lock;
    setView({
      visit,
      result,
      notice,
      blocked: result.state === 'current' ? result.lock.reason !== null : blocked || result.state === 'denied',
    });
  }

  useEffect(() => {
    if (!owner) {
      setView(undefined);
      return;
    }
    const visit = { owner, controller: new AbortController(), pending: false, refused: false };
    active.current = visit;
    void read(visit, false);
    return () => {
      visit.controller.abort();
      if (active.current === visit) active.current = undefined;
    };
  }, [owner]);

  function refused() {
    const visit = active.current;
    if (!visit || visit.owner !== owner || !owns(visit)) return;
    if (visit.pending || visit.attempt) {
      visit.refused = true;
      setView((prior) => (prior?.visit === visit ? { ...prior, blocked: true } : prior));
    } else void read(visit, true);
  }

  const selected = view && view.visit.owner === owner && owns(view.visit) ? view : undefined;
  const result = selected?.result;
  const lock = result?.state === 'current' ? result.lock : undefined;
  const blocked = !!owner && (selected?.blocked ?? true);
  const recheckPage = !!(lock && !lock.reason && lock.version && owner?.pageDenied);
  // Only a completed change and its current lock observation can prompt one
  // automatic page read. An unrelated denial does not start a retry loop.
  const reopening =
    recheckPage &&
    selected &&
    selected.visit.checked !== lock &&
    !selected.changing &&
    (selected.notice === 'changed' || selected.notice === 'stale');
  useVisibleRead(selected, reopening ? 0 : null, () => {
    if (!reopening || !lock || !selected || !owns(selected.visit)) return;
    selected.visit.checked = lock;
    void refresh();
  });
  useLayoutEffect(() => {
    if (result && !reopening && !selected?.changing && selected?.refreshing !== 'pending') {
      const panel = panelRef.current;
      focus.settle(panel?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? panel);
    }
  }, [result, reopening, selected?.changing, selected?.refreshing]);
  if (!selected) return { blocked, refused, panel: null, recovery: null, locked: false };
  const { visit, changing, notice, refreshing } = selected;
  const feedback =
    !changing && notice ? (
      <p role="status">
        {notice === 'changed' ? m.gaplock_changed() : notice === 'stale' ? m.gaplock_stale() : m.gaplock_failed()}
      </p>
    ) : null;
  if (!result) return { blocked, refused, panel: feedback, recovery: null, locked: false };

  async function send(command: ReplyLockCommand) {
    const { csrfToken } = visit.owner;
    if (
      !selected ||
      !csrfToken ||
      !owns(visit) ||
      !lock?.canManage ||
      visit.observed !== lock ||
      visit.pending ||
      (visit.attempt && visit.attempt !== command)
    )
      return;
    const retrying = !!visit.attempt;
    visit.attempt = command;
    visit.pending = true;
    setView({ ...selected, changing: 'pending', blocked: true });
    let outcome: ReplyLockResult;
    let dispatched = false;
    try {
      // Bound the wait, without cancelling a dispatched command or letting a late import start it.
      outcome = await readWithin<ReplyLockResult>(
        async (signal) => {
          const { changeReplyLock } = await import('./reply-lock-actions');
          if (signal.aborted || !owns(visit)) return 'unavailable';
          dispatched = true;
          return changeReplyLock({ data: command, headers: { 'X-CSRF-Token': csrfToken } });
        },
        visit.controller.signal,
        changeTimeout,
      );
    } catch {
      outcome = dispatched ? 'uncertain' : 'unavailable';
    }
    if (!owns(visit)) return;
    visit.pending = false;
    // A failed replay can leave the first attempt unresolved.
    if (outcome === 'uncertain' || (retrying && outcome === 'unavailable')) {
      setView({ ...selected, changing: 'uncertain', blocked: true });
      return;
    }
    delete visit.attempt;
    visit.refused = false;
    if (outcome === 'denied' || outcome === 'unavailable') {
      delete visit.observed;
      setView({
        visit,
        result: { state: outcome },
        blocked: true,
        notice: outcome === 'unavailable' ? 'failed' : undefined,
      });
      return;
    }
    void read(visit, true, outcome);
  }

  async function refresh() {
    if (!selected || !owns(visit) || visit.pending || visit.attempt || visit.observed !== lock) return;
    if (!lock) {
      void read(visit, blocked, notice === 'failed' ? undefined : notice);
      return;
    }
    visit.pending = true;
    setView({ ...selected, refreshing: 'pending' });
    let failed = false;
    try {
      await readWithin(() => refreshPage(), visit.controller.signal, changeTimeout);
    } catch {
      failed = true;
    }
    if (!owns(visit)) return;
    visit.pending = false;
    if (visit.refused) {
      visit.refused = false;
      void read(visit, true, notice);
    } else if (failed) setView({ ...selected, refreshing: 'failed' });
    else setView({ visit, result: selected.result, blocked, notice });
  }

  const manageable = lock?.canManage && visit.owner.viewerId && visit.owner.csrfToken;
  const showRefresh = !lock || recheckPage || refreshing === 'failed';
  const readerLock = !!lock?.reason && !manageable && !notice && !changing;
  const panel =
    !showRefresh && !manageable && !lock?.reason && !notice ? null : (
      <div
        ref={panelRef}
        tabIndex={-1}
        data-slot="discussion-reply-lock"
        className={
          readerLock
            ? 'flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm [overflow-wrap:anywhere]'
            : 'min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]'
        }
      >
        {feedback}
        {lock?.reason && !changing ? (
          <div
            role="status"
            className={
              readerLock ? 'flex min-w-0 items-start gap-2' : 'flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2'
            }
          >
            <LockKeyholeIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p>
              <strong>{m.gaplock_locked()}</strong> {explain(lock.reason)}
            </p>
          </div>
        ) : null}
        {reopening || refreshing === 'pending' ? (
          <p role="status">{m.thread_activity_refreshing()}</p>
        ) : changing ? (
          changing === 'pending' ? (
            <p role="status">{m.gaplock_pending()}</p>
          ) : (
            <div className="space-y-2">
              <p role="alert">
                {m.gaplock_uncertain()} {visit.attempt?.reason ? explain(visit.attempt.reason) : m.gaplock_reopen()}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={actionClass}
                onClick={() => {
                  if (visit.attempt) void send(visit.attempt);
                }}
              >
                {m.gaplock_retry()}
              </Button>
            </div>
          )
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {refreshing === 'failed' ? (
              <span role="alert">{m.gaplock_refresh_failed()}</span>
            ) : !lock && notice !== 'failed' ? (
              <span role="status">{result.state === 'denied' ? m.gaplock_denied() : m.gaplock_unavailable()}</span>
            ) : recheckPage && !notice ? (
              <span role="status">{m.thread_reading_participation_unavailable()}</span>
            ) : null}
            {lock && manageable && !refreshing ? (
              <ManageReplies
                key={lock.version ?? 'initial'}
                lock={lock}
                send={(reason, source) => {
                  const { threadId, viewerId } = visit.owner;
                  if (!viewerId || !lock.canManage || lock.reason === reason || visit.attempt) return;
                  if (source) focus.capture(source);
                  void send({
                    threadId,
                    viewerId,
                    reason,
                    expectedVersion: lock.version,
                    idempotencyKey: crypto.randomUUID(),
                  });
                }}
              />
            ) : null}
            {showRefresh ? (
              <Button type="button" size="sm" variant="outline" className={actionClass} onClick={() => void refresh()}>
                {lock ? m.thread_answer_refresh() : m.gaplock_refresh()}
              </Button>
            ) : null}
          </div>
        )}
      </div>
    );
  if (!lock && !notice && !changing) return { blocked, refused, panel: null, recovery: panel, locked: false };
  return {
    blocked,
    refused,
    panel,
    recovery: null,
    locked: !changing && !!lock?.reason,
    recheckingDenial: recheckPage,
  };
}
