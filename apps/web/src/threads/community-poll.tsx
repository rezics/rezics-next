import { Cover } from '@rezics/ui/cover';
import { pollDirectoryAnchor } from '../community/realm-community/polls-address';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useId, useRef, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { subjectHref } from '../subject/subject-href';
import type {
  PollCommand,
  PollMutation,
  PollMutationResult,
  PollRead,
  PollReader,
  ThreadPoll,
} from './community-poll-request';

type Owner = PollReader & { csrfToken?: string };
type ReadView = PollRead | { state: 'loading' };

export type CommunityPollTransport = {
  read: (reader: PollReader, signal: AbortSignal) => Promise<PollRead>;
  change: (command: PollCommand, csrfToken: string, current: () => boolean) => Promise<PollMutationResult>;
};

const native: CommunityPollTransport = {
  async read(data, signal) {
    const { readCommunityPoll } = await import('./community-poll-transport');
    signal.throwIfAborted();
    return readCommunityPoll({ data, signal });
  },
  async change(data, csrfToken, current) {
    const { changeCommunityPoll } = await import('./community-poll-transport');
    if (!current()) return 'denied';
    return changeCommunityPoll({ data, headers: { 'X-CSRF-Token': csrfToken } });
  },
};

function editableBallot(owner: Owner, poll: ThreadPoll) {
  return owner.csrfToken && poll.state === 'open' && poll.actions.vote ? poll.own : null;
}

function optionLabel({ target }: ThreadPoll['options'][number]) {
  return target.kind === 'text' ? target.label : (target.title ?? m.subject_value_unlabelled());
}

function PollOptionTitle({ option }: { option: ThreadPoll['options'][number] }) {
  const label = optionLabel(option);
  const { target } = option;
  if (target.kind === 'text') return <span>{label}</span>;
  return (
    <a
      className="inline-flex min-w-0 items-center gap-2 text-primary underline underline-offset-4"
      href={subjectHref({ id: target.subjectId, label }, getLocale()).href}
    >
      {target.cover ? (
        <Cover
          subject={{ id: target.subjectId, title: label, types: [] }}
          cover={target.cover}
          size="xs"
          src={coverSrc}
          decorative
        />
      ) : null}
      <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
    </a>
  );
}

/** The mounted reader keys this surface by thread and admitted session visit. */
export function CommunityPoll({
  owner,
  isCurrent,
  focusOnOpen = false,
  transport = native,
}: {
  owner: Owner;
  isCurrent: () => boolean;
  focusOnOpen?: boolean;
  transport?: CommunityPollTransport;
}) {
  const heading = useId();
  const group = useId();
  const outcome = useId();
  const concealedVote = useId();
  const section = useRef<HTMLElement>(null);
  const focused = useRef(false);
  const visit = useRef<AbortController | null>(null);
  const changing = useRef(false);
  const retained = useRef<PollCommand | null>(null);
  const [view, setView] = useState<ReadView>({ state: 'loading' });
  const [selection, setSelection] = useState<string | null>(null);
  const [notice, setNotice] = useState<'stale' | 'changed' | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryAction, setRetryAction] = useState<'vote' | 'withdraw' | 'close' | null>(null);
  const retry = retryAction !== null;
  const [confirmClose, setConfirmClose] = useState(false);

  const source = useRef(isCurrent);
  source.current = isCurrent;
  const current = (candidate: AbortController) =>
    visit.current === candidate && !candidate.signal.aborted && source.current();

  async function read(candidate: AbortController, draftOptionId: string | null = null) {
    if (!current(candidate)) return;
    setView({ state: 'loading' });
    setSelection(draftOptionId);
    let result: PollRead;
    try {
      result = await transport.read({ threadId: owner.threadId, viewerId: owner.viewerId }, candidate.signal);
    } catch {
      result = { state: 'unavailable' };
    }
    if (!current(candidate)) return;
    setView(result);
    // Keep a draft choice through read retries, never across a loss of access.
    if (result.state === 'unavailable') return;
    const poll = result.state === 'current' ? result.poll : null;
    const canRestore =
      draftOptionId !== null &&
      poll &&
      editableBallot(owner, poll) &&
      poll.options.some((option) => option.id === draftOptionId);
    setSelection(canRestore ? draftOptionId : (poll?.own?.optionId ?? null));
  }

  useEffect(() => {
    const opened = new AbortController();
    visit.current = opened;
    retained.current = null;
    changing.current = false;
    setRetryAction(null);
    setBusy(false);
    setNotice(null);
    setConfirmClose(false);
    void read(opened);
    return () => opened.abort();
  }, [owner.threadId, owner.viewerId, owner.csrfToken, transport]);

  useEffect(() => {
    const opened = visit.current;
    const poll = view.state === 'current' ? view.poll : null;
    if (!opened || busy || retry || poll?.state !== 'open' || !poll.closesAt) return;

    // Only the server closes the poll. Avoid a tight loop if the device clock is ahead.
    const deadline = Date.parse(poll.closesAt);
    const now = Date.now();
    const refreshAt = deadline > now ? deadline : now + 30_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (document.hidden || !current(opened) || changing.current || retained.current) return;
      const remaining = refreshAt - Date.now();
      if (remaining > 0) {
        timer = setTimeout(schedule, Math.min(remaining, 2_147_483_647));
        return;
      }

      changing.current = true;
      setNotice(null);
      setConfirmClose(false);
      const draft = selection === poll.own?.optionId ? null : selection;
      void read(opened, draft).finally(() => {
        if (current(opened)) changing.current = false;
      });
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [view, busy, retry, selection]);

  async function send(mutation?: PollMutation) {
    const opened = visit.current;
    const { viewerId, threadId, csrfToken } = owner;
    if (!opened || !current(opened) || !viewerId || !csrfToken || changing.current) return;
    if (mutation && retained.current) return;
    const command = mutation
      ? { ...mutation, threadId, viewerId, idempotencyKey: crypto.randomUUID() }
      : retained.current;
    if (!command) return;
    retained.current = command;
    changing.current = true;
    setNotice(null);
    setBusy(true);
    setConfirmClose(false);

    let result: PollMutationResult;
    try {
      result = await transport.change(command, csrfToken, () => current(opened));
    } catch {
      result = 'unavailable';
    }
    if (!current(opened)) return;
    if (result === 'unavailable') {
      setRetryAction(command.kind === 'close' ? 'close' : command.optionId === null ? 'withdraw' : 'vote');
    } else {
      retained.current = null;
      setRetryAction(null);
      if (result === 'denied') {
        setSelection(null);
        setView({ state: 'denied' });
      } else {
        setNotice(result === 'stale-option' ? 'stale' : result);
        // Preserve drafts on revision conflicts only. A rejected option must not
        // survive even a failed refresh or a later manual read retry.
        const draftOptionId = result === 'stale' && command.kind === 'ballot' ? command.optionId : null;
        await read(opened, draftOptionId);
      }
    }
    if (!current(opened)) return;
    changing.current = false;
    setBusy(false);
  }

  useEffect(() => {
    if (!focusOnOpen || focused.current || !section.current || !isCurrent()) return;
    focused.current = true;
    section.current.focus({ preventScroll: true });
    section.current.scrollIntoView?.({ block: 'start' });
  }, [focusOnOpen, isCurrent, view]);

  if (!isCurrent() || view.state === 'denied') return null;
  if (view.state === 'unavailable') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="text-sm text-muted-foreground">
          {notice === 'changed' ? m.thread_poll_updated() + ' ' : null}
          {m.thread_poll_read_failed()}
        </p>
        <Button
          className="ui-control-sm"
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            if (visit.current) void read(visit.current, selection);
          }}
        >
          {m.thread_poll_refresh()}
        </Button>
      </div>
    );
  }
  if (view.state !== 'current' || !view.poll) return null;
  const poll = view.poll;
  const ballot = editableBallot(owner, poll);
  const hasConcealedVote = poll.own?.hasSelection && poll.own.optionId === null;
  const retryLabel =
    retryAction === 'close'
      ? m.thread_poll_close()
      : retryAction === 'withdraw'
        ? m.thread_poll_withdraw()
        : retryAction === 'vote'
          ? m.thread_poll_vote()
          : null;
  const canClose = !!owner.csrfToken && poll.state === 'open' && poll.actions.close;
  const locale = getLocale();
  const counts = new Intl.NumberFormat(locale);
  const closes = poll.closesAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(poll.closesAt))
    : null;

  return (
    <section
      ref={section}
      id={pollDirectoryAnchor}
      tabIndex={-1}
      aria-labelledby={heading}
      aria-busy={busy}
      className="min-w-0 scroll-mt-24 space-y-3 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <div className="space-y-1">
        <h2 id={heading} className="font-semibold">
          {poll.question}
        </h2>
        {poll.state === 'closed' ? (
          <p className="text-sm text-muted-foreground">{m.thread_poll_closed()}</p>
        ) : closes && !retry ? (
          <p className="text-sm text-muted-foreground">{m.thread_poll_closes_at({ time: closes })}</p>
        ) : null}
      </div>
      {/* A retained command can already have committed. Neither the prior vote nor
          the checked draft represents a confirmed result until the next read. */}
      <fieldset hidden={retry} disabled={!ballot || busy || retry}>
        <legend className="sr-only">{m.thread_poll_heading()}</legend>
        <ul role="list" className="divide-y divide-border" aria-label={m.thread_poll_results()}>
          {poll.options.map((option) => (
            <li key={option.id} className="flex min-w-0 items-center gap-3 py-2">
              {ballot ? (
                <input
                  className="shrink-0 accent-primary"
                  type="radio"
                  name={group}
                  aria-label={optionLabel(option)}
                  checked={selection === option.id}
                  onChange={() => setSelection(option.id)}
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <PollOptionTitle option={option} />
                {poll.own?.optionId === option.id ? (
                  <span className="block text-xs text-muted-foreground">{m.thread_poll_your_vote()}</span>
                ) : null}
              </div>
              <span
                className="shrink-0 text-sm tabular-nums text-muted-foreground"
                aria-label={m.thread_poll_votes({ count: counts.format(option.count) })}
              >
                {counts.format(option.count)}
              </span>
            </li>
          ))}
        </ul>
      </fieldset>
      {!retry && hasConcealedVote ? (
        <p id={concealedVote} className="text-sm text-muted-foreground">
          {m.thread_poll_concealed_vote()}
        </p>
      ) : null}
      <p id={outcome} role="status" className="text-sm text-muted-foreground empty:sr-only">
        {retry
          ? `${retryLabel} — ${m.thread_poll_outcome_unknown()}`
          : notice === 'changed'
            ? m.thread_poll_updated()
            : notice === 'stale'
              ? m.thread_poll_stale()
              : null}
      </p>
      {retry ? (
        <Button
          className="ui-control-sm"
          type="button"
          variant="outline"
          size="sm"
          aria-describedby={outcome}
          onClick={() => void send()}
          disabled={busy}
        >
          {m.thread_poll_retry()}
        </Button>
      ) : ballot || canClose ? (
        <div className="flex flex-wrap items-center gap-2">
          {ballot ? (
            <>
              <Button
                className="ui-control-sm"
                type="button"
                size="sm"
                disabled={busy || selection === null || selection === ballot.optionId}
                onClick={() => void send({ kind: 'ballot', optionId: selection, expectedRevision: ballot.revision })}
              >
                {m.thread_poll_vote()}
              </Button>
              {ballot.hasSelection ? (
                <Button
                  className="ui-control-sm"
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-describedby={hasConcealedVote ? concealedVote : undefined}
                  onClick={() => void send({ kind: 'ballot', optionId: null, expectedRevision: ballot.revision })}
                >
                  {m.thread_poll_withdraw()}
                </Button>
              ) : null}
            </>
          ) : null}
          {canClose && confirmClose ? (
            <>
              <Button className="ui-control-sm" type="button" variant="destructive" size="sm" onClick={() => void send({ kind: 'close' })}>
                {m.thread_poll_confirm_close()}
              </Button>
              <Button className="ui-control-sm" type="button" variant="outline" size="sm" onClick={() => setConfirmClose(false)}>
                {m.thread_poll_cancel_close()}
              </Button>
            </>
          ) : canClose ? (
            <Button className="ui-control-sm" type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirmClose(true)}>
              {m.thread_poll_close()}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
