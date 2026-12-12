import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { LockKeyholeIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { ReplyLock, ReplyLockCommand, ReplyLockRead, ReplyLockResult } from './reply-lock-actions';

type Owner = { threadId: string; viewerId: string | null; csrfToken?: string };
type Reason = NonNullable<ReplyLock['reason']>;
type Notice = 'stale' | 'changed';
type Visit = {
  owner: Owner;
  controller: AbortController;
  pending: boolean;
  refused: boolean;
  observed?: ReplyLock;
  attempt?: ReplyLockCommand;
};
type View = {
  visit: Visit;
  result: ReplyLockRead | null;
  notice?: Notice | undefined;
  blocked: boolean;
  changing?: 'pending' | 'uncertain';
};

const reasons = ['off_topic', 'safety', 'concluded'] as const;

function explain(reason: Reason) {
  return { off_topic: m.gaplock_topic, safety: m.gaplock_safety, concluded: m.gaplock_concluded }[reason]();
}

const actionClass = 'h-auto min-h-8 max-w-full whitespace-normal text-start pointer-coarse:min-h-11';

function ManageReplies({ lock, send }: { lock: ReplyLock; send: (next: ReplyLock['reason']) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Reason | 'reopen'>();
  const [review, setReview] = useState(false);
  if (!open)
    return (
      <Button type="button" size="sm" variant="outline" className={actionClass} onClick={() => setOpen(true)}>
        {lock.reason ? m.gaplock_manage() : m.gaplock_lock()}
      </Button>
    );

  return (
    <div className="min-w-0 space-y-3 rounded-lg border p-3">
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
          onClick={() => {
            if (!choice) return;
            if (!review) setReview(true);
            else send(choice === 'reopen' ? null : choice);
          }}
        >
          {!review ? m.gaplock_review() : choice === 'reopen' ? m.gaplock_reopen() : m.gaplock_apply()}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className={actionClass}
          onClick={() => {
            setOpen(false);
            setReview(false);
            setChoice(undefined);
          }}
        >
          {m.action_cancel()}
        </Button>
      </div>
    </div>
  );
}

/** One private observation per admitted reading visit. A recheck never grants permission to reply. */
export function useReplyLock(owner: Owner | undefined, isCurrent: () => boolean, refreshPage: () => void) {
  const active = useRef<Visit | undefined>(undefined);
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
      const { readReplyLock } = await import('./reply-lock-actions');
      if (!owns(visit)) return;
      const { threadId, viewerId } = visit.owner;
      result = await readReplyLock({ data: { threadId, viewerId }, signal: visit.controller.signal });
    } catch {
      result = { state: 'unavailable' };
    }
    if (!owns(visit)) return;
    visit.pending = false;
    if (visit.refused) {
      // A reply refusal overtook this read. Only a subsequent observation can lift that refusal.
      visit.refused = false;
      void read(visit, true);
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
  if (!selected || !result) return { blocked, refused, panel: null, locked: false };
  const { visit, changing, notice } = selected;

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
    visit.attempt = command;
    visit.pending = true;
    setView({ ...selected, changing: 'pending', blocked: true });
    let outcome: ReplyLockResult;
    try {
      const { changeReplyLock } = await import('./reply-lock-actions');
      if (!owns(visit)) return;
      outcome = await changeReplyLock({ data: command, headers: { 'X-CSRF-Token': csrfToken } });
    } catch {
      outcome = 'uncertain';
    }
    if (!owns(visit)) return;
    visit.pending = false;
    if (outcome === 'uncertain') {
      setView({ ...selected, changing: 'uncertain', blocked: true });
      return;
    }
    delete visit.attempt;
    visit.refused = false;
    if (outcome === 'denied') {
      delete visit.observed;
      setView({ visit, result: { state: 'denied' }, blocked: true });
      return;
    }
    void read(visit, true, outcome);
  }

  const manageable = lock?.canManage && visit.owner.viewerId && visit.owner.csrfToken;
  const panel =
    lock && !lock.reason && !manageable && !notice ? null : (
      <div data-slot="discussion-reply-lock" className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
        {notice ? <p role="status">{notice === 'changed' ? m.gaplock_changed() : m.gaplock_stale()}</p> : null}
        {lock?.reason ? (
          <div role="status" className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2">
            <LockKeyholeIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p>
              <strong>{m.gaplock_locked()}</strong> {explain(lock.reason)}
            </p>
          </div>
        ) : null}
        {changing ? (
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
            {!lock ? <span role="status">{m.gaplock_unavailable()}</span> : null}
            {lock && manageable ? (
              <ManageReplies
                lock={lock}
                send={(reason) => {
                  const { threadId, viewerId } = visit.owner;
                  if (!viewerId || !lock.canManage || lock.reason === reason || visit.attempt) return;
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
            {!lock || lock.reason || notice ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className={actionClass}
                onClick={() => {
                  if (!owns(visit) || visit.pending || visit.attempt) return;
                  if (lock) refreshPage();
                  else void read(visit, blocked);
                }}
              >
                {lock ? m.thread_post_refresh() : m.gaplock_refresh()}
              </Button>
            ) : null}
          </div>
        )}
      </div>
    );
  return { blocked, refused, panel, locked: !!lock?.reason };
}
