import type { InteractiveSubmission, InteractiveSummary } from '@rezics/operations/interactive-post';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useBlocker, useRouter } from '@tanstack/react-router';
import { RefreshCw } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { makeInteractiveResume } from '../author/resume';
import { actions, confirmedChange, type Action } from './management';
import { status, unavailable, useReview } from './session';

type Change = ReturnType<typeof confirmedChange>;
type Problem = { message: string; retry?: Change; refresh?: true; versions?: string };

function label(action: Action) {
  return {
    approve: m.av_approve,
    reject: m.av_reject,
    suspend: m.studio_interactive_suspend,
    restore: m.studio_interactive_restore,
    withdraw: m.studio_interactive_withdraw,
  }[action]();
}

function effect(action: Action) {
  return {
    approve: m.studio_interactive_approve_help,
    reject: m.studio_interactive_reject_help,
    suspend: m.studio_interactive_suspend_help,
    restore: m.studio_interactive_restore_help,
    withdraw: m.studio_interactive_withdraw_help,
  }[action]();
}

export function Decision({
  submission,
  saved,
  refresh,
  inspect,
  refuse,
}: {
  submission: InteractiveSubmission;
  refresh: () => void;
  saved: (receipt: InteractiveSummary) => void;
  inspect: (signal: AbortSignal) => Promise<InteractiveSubmission>;
  refuse: (error: unknown) => void;
}) {
  const { role, accountId, call, current } = useReview();
  const allowed = actions(role, accountId, submission);
  const router = useRouter();
  const [resumeFailed, failed] = useState(false);
  const returning = useRef<Action | undefined>(undefined);
  const controls = useRef<HTMLDivElement>(null);
  const [action, choose] = useState<Action>();
  const [reason, edit] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, fail] = useState<Problem>();
  const locked = busy || !!problem?.retry || !!problem?.refresh;
  const active = useRef<AbortController | null>(null);
  const focus = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const dirty = () => Boolean(active.current || reason || problem?.retry) && current();
  useBlocker({
    shouldBlockFn: () => dirty() && !window.confirm(m.studio_interactive_leave()),
    enableBeforeUnload: dirty,
  });
  useLayoutEffect(() => () => active.current?.abort(), []);
  useLayoutEffect(() => {
    if (action) focus.current?.focus();
    else if (returning.current) {
      controls.current?.querySelector<HTMLButtonElement>('[data-action="' + returning.current + '"]')?.focus();
      returning.current = undefined;
    }
  }, [action]);
  useLayoutEffect(() => {
    if (problem) alert.current?.focus();
  }, [problem]);

  // A fresh state can invalidate every offered decision. Keep the written reason independent of that menu.
  async function reconcile(signal: AbortSignal, retry?: Change) {
    const previous = submission.version;
    try {
      await nextVisibleRead(signal);
      if (!current()) return;
      const latest = await inspect(signal);
      if (signal.aborted || !current()) return;
      if (!retry && latest.version === previous) throw new Error('Unchanged submission after conflict');
      if (!retry) choose(undefined);
      const before = m.creator_editions_version({ version: previous });
      const after = m.creator_editions_version({ version: latest.version });
      fail({
        message: retry ? m.studio_interactive_uncertain() : m.studio_interactive_stale(),
        versions: previous === latest.version ? after : before + ' → ' + after,
        ...(retry && { retry }),
      });
    } catch (error) {
      if (signal.aborted || !current()) return;
      if (unavailable(error)) refuse(error);
      else
        fail({
          message: retry ? m.studio_interactive_uncertain() : m.studio_interactive_read_error(),
          refresh: true,
          ...(retry && { retry }),
        });
    }
  }

  async function submit(change?: Change) {
    if (!current() || active.current) return;
    const request = new AbortController();
    active.current = request;
    setBusy(true);
    fail(undefined);
    try {
      if (!change) return await reconcile(request.signal, problem?.retry);
      const receipt = await change(request.signal);
      if (!request.signal.aborted && current()) saved(receipt);
    } catch (error) {
      if (!change || request.signal.aborted || !current()) return;
      const code = status(error);
      if (unavailable(error)) refuse(error);
      else if (code === 409 || code === 412) await reconcile(request.signal);
      else if (code === 429 || (error && typeof error === 'object' && 'retryAfter' in error && error.retryAfter))
        fail({ message: m.studio_interactive_uncertain(), retry: change, refresh: true });
      else if (!code || code >= 500 || code === 408) await reconcile(request.signal, change);
      else fail({ message: m.studio_interactive_write_error() });
    } finally {
      active.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }

  function resume() {
    if (!current()) return;
    const href = makeInteractiveResume(submission);
    if (!href) return failed(true);
    void router.navigate({ href }).catch(() => {
      if (current()) failed(true);
    });
  }

  function cancel() {
    returning.current = action;
    choose(undefined);
    edit('');
    fail(undefined);
  }

  const rollback =
    role === 'author' &&
    submission.earlier &&
    submission.state === 'published' &&
    !!submission.postId &&
    !!submission.revisionId;
  const editable = role === 'author' && ['pending', 'approved', 'rejected'].includes(submission.state);
  const notice = problem && (
    <div tabIndex={-1} ref={alert} role="alert" className="flex flex-wrap items-center gap-3">
      <p>{problem.message}</p>
      {problem.versions && <bdi className="text-sm">{problem.versions}</bdi>}
      {problem.retry && (
        <Button type="button" className="ui-control" onClick={() => void submit(problem.retry)}>
          {m.changes_retry()}
        </Button>
      )}
      {problem.refresh && (
        <Button type="button" className="ui-control" variant="outline" onClick={() => void submit()}>
          {m.creator_offers_refresh()}
        </Button>
      )}
    </div>
  );
  if (!action)
    return (
      <div className="grid min-w-0 gap-3">
        {notice}
        {reason && (
          <div className="grid min-w-0 justify-items-start gap-2 text-sm">
            <label className="grid w-full min-w-0 gap-2">
              {m.thread_inspect_draft_title()}
              <Textarea value={reason} readOnly />
            </label>
            <Button type="button" className="ui-control" variant="outline" onClick={cancel}>
              {m.realm_appearance_discard()}
            </Button>
          </div>
        )}
        {editable && submission.state === 'pending' && (
          <p className="text-muted-foreground">{m.studio_interactive_independent()}</p>
        )}
        {editable && submission.state === 'approved' && <p>{m.studio_interactive_author_approved()}</p>}
        {editable && submission.target.kind !== 'opening' && (
          <p className="text-sm text-muted-foreground">
            {submission.draft ? m.studio_interactive_resume_draft() : m.studio_interactive_resume_post()}
          </p>
        )}
        {rollback && <p>{m.studio_interactive_rollback_help()}</p>}
        <div ref={controls} className="flex min-w-0 flex-wrap items-center gap-2">
          {(editable || rollback) && (
            <Button className="ui-control" type="button" onClick={resume}>
              {rollback ? m.studio_interactive_rollback() : m.publication_continue()}
            </Button>
          )}
          {allowed.map((value) => (
            <Button
              key={value}
              type="button"
              className="ui-control"
              data-action={value}
              variant={value === 'approve' || value === 'restore' ? 'default' : 'outline'}
              onClick={() => {
                fail(undefined);
                choose(value);
              }}
            >
              {label(value)}
            </Button>
          ))}
          {!reason && (
            <Button
              type="button"
              className="ui-control"
              variant="ghost"
              onClick={refresh}
              title={m.creator_offers_refresh()}
              aria-label={m.creator_offers_refresh()}
            >
              <RefreshCw aria-hidden />
              {!allowed.length && !editable && !rollback && m.creator_offers_refresh()}
            </Button>
          )}
        </div>
        {resumeFailed && <p role="alert">{m.studio_interactive_unavailable()}</p>}
      </div>
    );

  const withdraw = action === 'withdraw';
  const ready = !locked && allowed.includes(action) && (withdraw || !!reason.trim());
  return (
    <form
      className="grid min-w-0 gap-3"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || locked || event.nativeEvent.isComposing || event.defaultPrevented) return;
        event.preventDefault();
        if (!reason || window.confirm(m.studio_interactive_leave())) cancel();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) void submit(confirmedChange(call, submission, action, reason.trim()));
      }}
    >
      <h2 ref={focus} tabIndex={-1} className="text-lg font-semibold">
        {label(action)} · <bdi>{submission.title || submission.excerpt || m.threads_untitled()}</bdi>
      </h2>
      <p>{effect(action)}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {m.studio_interactive_submission()}
        <ResourceIdentifier value={submission.approvalId} label={m.studio_interactive_submission()} />
      </div>
      {!withdraw && (
        <label className="grid min-w-0 gap-2 text-sm font-medium">
          {m.studio_interactive_reason()}
          <Textarea
            value={reason}
            required
            maxLength={1024}
            readOnly={locked}
            onChange={(event) => edit(event.currentTarget.value)}
          />
        </label>
      )}
      {busy && <p role="status">{m.moderation_bulk_pending()}</p>}
      {notice}
      {!locked && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            className="ui-control"
            disabled={!ready}
            variant={action === 'approve' || action === 'restore' ? 'default' : 'destructive'}
          >
            {m.contribution_confirm()} · {label(action)}
          </Button>
          <Button type="button" variant="outline" className="ui-control" onClick={cancel}>
            {m.action_cancel()}
          </Button>
        </div>
      )}
    </form>
  );
}
