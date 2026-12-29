import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { useRouter } from '@tanstack/react-router';
import { BookOpenCheckIcon } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { threadCommentsHref, threadLocation } from './thread-href';
import type { Frontier, FrontierIntent, FrontierResult, ReadMark } from './thread-unread-request';

type Owner = { threadId: string; viewerId: string; csrfToken: string };
type Status =
  | { kind: 'loading' | 'unavailable' | 'denied' }
  | { kind: 'uncertain'; intent: FrontierIntent }
  | { kind: 'ready'; value: Frontier; notice?: 'changed' | 'saved' | 'cleared' };
type Visit = { key: string; reviewing?: string };
type Destination = { postId?: string; cursor?: string };
type Jump = {
  expected: Frontier;
  visit: Visit;
  navigate: (target: Destination, trigger: HTMLElement | undefined) => void;
};
type Controls = {
  readOnly: boolean;
  opened: Visit | null;
  status: Status;
  current(): boolean;
  bind(key: string, button: HTMLElement | null): void;
  toggle(key: string, open: boolean): void;
  set(mark: ReadMark | null): void;
  review(): void;
  retry(): void;
  jump(navigate: Jump['navigate']): void;
};
const Context = createContext<Controls | null>(null);

function canRetry(visit: Visit | null, intent: FrontierIntent) {
  return visit?.key === (intent.mark?.postId ?? 'header') || visit?.reviewing === intent.key;
}

function sameMark(value: Frontier, expected: ReadMark | null) {
  if (!expected) return value.state === 'none';
  return value.state === 'marked' && value.mark.postId === expected.postId && value.mark.edge === expected.edge;
}

function confirmedDestination(previous: Frontier, current: Frontier): Destination | null {
  if (previous.state === 'none' || current.state === 'none' || previous.version !== current.version) return null;
  if (previous.state === 'restart' && current.state === 'restart') return {};
  if (previous.state !== 'marked' || current.state !== 'marked' || !sameMark(current, previous.mark)) return null;
  const next = current.next;
  if (previous.next.state === 'unread' && next.state === 'unread' && previous.next.postId === next.postId)
    return { postId: next.postId };
  if (previous.next.state === 'more' && next.state === 'more') return { cursor: next.cursor };
  return null;
}

/** Share one explicit read and one unresolved write across all the post controls in this visit. */
export function ThreadUnreadProvider({
  owner,
  readOnly = false,
  isCurrent,
  children,
}: {
  owner: Owner | null;
  readOnly?: boolean;
  isCurrent: () => boolean;
  children: ReactNode;
}) {
  const [result, setResult] = useState<{ owner: Owner; status: Status }>();
  const [panel, setPanel] = useState<{ owner: Owner; visit: Visit }>();
  const active = useRef<AbortController | null>(null);
  const visible = useRef<Visit | null>(null);
  const triggers = useRef(new Map<string, HTMLElement>());
  const opened = panel && panel.owner === owner ? panel.visit : null;
  const status: Status = result && result.owner === owner ? result.status : { kind: 'loading' };
  const reset = useCallback(() => {
    visible.current = null;
    active.current?.abort();
    active.current = null;
    setPanel(undefined);
    setResult(undefined);
  }, []);
  useLayoutEffect(() => reset, [owner, reset]);
  useLayoutEffect(() => {
    if (!readOnly || !opened) return;
    const hide = () => {
      if (document.visibilityState === 'hidden') reset();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', reset);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', reset);
    };
  }, [readOnly, opened, reset]);

  async function load(intent?: FrontierIntent, jump?: Jump) {
    if (!owner || (readOnly && intent) || active.current || !isCurrent()) return;
    const selected = owner;
    const { threadId, viewerId, csrfToken } = selected;
    const controller = new AbortController();
    const current = () => active.current === controller && isCurrent();
    const show = (status: Status) => setResult({ owner: selected, status });
    active.current = controller;
    show({ kind: 'loading' });
    async function send(write?: FrontierIntent): Promise<FrontierResult> {
      try {
        const { accessThreadUnread } = await import('./thread-unread-server');
        if (!current()) return { kind: 'denied' };
        return await accessThreadUnread({
          data: { threadId, viewerId, ...(write ? { intent: write } : {}) },
          headers: { 'X-CSRF-Token': csrfToken },
          signal: controller.signal,
        });
      } catch {
        return { kind: write ? 'uncertain' : 'unavailable' };
      }
    }
    try {
      const first = await send(intent);
      if (!current()) return;
      const refreshed = first.kind === 'confirmed' || first.kind === 'conflict' ? await send() : first;
      if (!current()) return;
      // A rejected retry (for example a rate limit) cannot settle the original delivery.
      if (intent && (first.kind === 'uncertain' || (first.kind === 'unavailable' && status.kind === 'uncertain')))
        return show({ kind: 'uncertain', intent });
      if (refreshed.kind !== 'ready') return show({ kind: refreshed.kind === 'denied' ? 'denied' : 'unavailable' });
      const { value } = refreshed;
      if (jump) {
        const target = confirmedDestination(jump.expected, value);
        show(target ? { kind: 'ready', value } : { kind: 'ready', value, notice: 'changed' });
        if (target && visible.current === jump.visit) {
          visible.current = null;
          setPanel(undefined);
          if (readOnly) setResult(undefined);
          jump.navigate(target, triggers.current.get(jump.visit.key));
        }
      } else if (intent) {
        if (!canRetry(visible.current, intent)) return show({ kind: 'ready', value });
        const changed = first.kind === 'conflict' || !sameMark(value, intent.mark);
        show({ kind: 'ready', value, notice: changed ? 'changed' : intent.mark ? 'saved' : 'cleared' });
      } else show({ kind: 'ready', value });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  const controls: Controls | null = owner && {
    readOnly,
    opened,
    status,
    current: isCurrent,
    bind(key, button) {
      if (button) triggers.current.set(key, button);
      else triggers.current.delete(key);
    },
    toggle(key, open) {
      if (open) {
        if (!isCurrent()) return;
        const visit = { key };
        visible.current = visit;
        setPanel({ owner, visit });
        if (status.kind !== 'uncertain') void load();
      } else if (visible.current?.key === key) {
        if (readOnly) return reset();
        visible.current = null;
        setPanel(undefined);
      }
    },
    set(mark) {
      if (!opened || opened !== visible.current || status.kind !== 'ready') return;
      if (opened.key !== (mark?.postId ?? 'header')) return;
      const expectedVersion = status.value.state === 'none' ? null : status.value.version;
      void load({ key: crypto.randomUUID(), mark, expectedVersion });
    },
    review() {
      if (!opened || opened !== visible.current || !isCurrent() || status.kind !== 'uncertain') return;
      const key = status.intent.mark?.postId ?? 'header';
      const trigger = triggers.current.get(key);
      // Return to the original control when possible. An editor can temporarily replace it.
      const origin =
        trigger?.isConnected && !trigger.closest('[hidden], [inert], [aria-hidden="true"]') ? trigger : null;
      const visit = origin ? { key } : { key: opened.key, reviewing: status.intent.key };
      visible.current = visit;
      setPanel({ owner, visit });
      if (origin) {
        origin.scrollIntoView({ block: 'center' });
        origin.focus({ preventScroll: true });
      }
    },
    retry() {
      if (!opened || opened !== visible.current) return;
      if (status.kind === 'uncertain' && !canRetry(opened, status.intent)) return;
      void load(status.kind === 'uncertain' ? status.intent : undefined);
    },
    jump(navigate) {
      if (opened && opened === visible.current && status.kind === 'ready')
        void load(undefined, { expected: status.value, visit: opened, navigate });
    },
  };
  return <Context.Provider value={controls}>{children}</Context.Provider>;
}

type ThreadTarget = {
  thread: { id: string; title?: string | null };
  placeReturn: string | undefined;
  pollReturn: string | undefined;
  subjectReturn: string | undefined;
  onJump?: (href: string, trigger: HTMLElement) => void;
};
const action = 'ui-control w-full';

export function ThreadUnread({ postId, target }: { postId?: string; target?: ThreadTarget }) {
  const control = useContext(Context);
  const router = useRouter({ warn: false });
  if (!control) return null;
  const key = postId ?? 'header';
  const { status, readOnly } = control;
  const open = control.opened?.key === key;
  const value = status.kind === 'ready' ? status.value : null;
  const notice = open && status.kind === 'ready' ? status.notice : undefined;
  const next = value?.state === 'marked' ? value.next : null;
  const pending = status.kind === 'uncertain' ? status.intent : null;
  const elsewhere = pending && (!open || !canRetry(control.opened, pending));

  function navigate({ postId: post, cursor }: Destination, trigger: HTMLElement | undefined) {
    if (!target || !router || !control?.current()) return;
    const { thread, placeReturn, pollReturn, subjectReturn } = target;
    const href = threadLocation(getLocale(), thread, cursor, post, undefined, placeReturn, pollReturn, subjectReturn);
    const destination = cursor ? threadCommentsHref(href) : href;
    if (trigger?.isConnected) target.onJump?.(destination, trigger);
    void router.navigate({ href: destination });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen, event) => {
        if (nextOpen && !control.current()) return event.cancel();
        control.toggle(key, nextOpen);
      }}
    >
      <PopoverTrigger
        ref={(button) => control.bind(key, button)}
        render={
          postId ? (
            <Button
              className="ui-touch-target"
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={m.thread_unread_mark()}
              title={m.thread_unread_mark()}
            />
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-history-return-key={readOnly && target ? 'unread-' + target.thread.id : undefined}
              className={readOnly ? 'ui-touch-target scroll-my-24 gap-1 px-1 text-xs' : 'ui-control-sm'}
            />
          )
        }
      >
        <BookOpenCheckIcon aria-hidden="true" className="size-4" />
        {!postId && (readOnly ? m.discussion_check_unread() : m.thread_unread_title())}
        {readOnly && <span className="sr-only"> · {target?.thread.title || m.threads_untitled()}</span>}
      </PopoverTrigger>
      <PopoverContent className="max-h-[var(--available-height)] max-w-[calc(100vw-2rem)] gap-2 overflow-y-auto wrap-anywhere">
        <PopoverTitle>{postId ? m.thread_unread_mark() : m.thread_unread_title()}</PopoverTitle>
        <PopoverDescription>{m.thread_unread_help()}</PopoverDescription>
        <div role="status" className="text-sm empty:hidden">
          {status.kind === 'loading' && m.thread_reading_position_checking()}
          {status.kind === 'denied' && m.thread_reading_position_unavailable()}
          {status.kind === 'unavailable' && m.thread_unread_failed()}
          {elsewhere ? (
            m.gapfrontier_elsewhere()
          ) : pending ? (
            <>
              <p>{m.thread_unread_uncertain()}</p>
              <p className="font-medium">
                {!pending.mark
                  ? m.thread_unread_clear()
                  : pending.mark.edge === 'from'
                    ? m.gapfrontier_from()
                    : m.gapfrontier_through()}
              </p>
            </>
          ) : null}
          {notice === 'changed' && m.thread_unread_changed()}
          {notice === 'saved' && m.thread_unread_saved()}
          {notice === 'cleared' && m.thread_unread_cleared()}
          {value?.state === 'none' && !postId && !notice && m.thread_unread_empty()}
          {value?.state === 'restart' && m.thread_unread_missing()}
          {target && next?.state === 'caught_up' && m.thread_unread_caught_up()}
          {target && next?.state === 'more' && m.gaptracked_more()}
        </div>
        {!readOnly &&
          value &&
          postId &&
          (['through', 'from'] as const).map((edge) => (
            <Button
              key={edge}
              type="button"
              className={action}
              variant={edge === 'through' ? 'secondary' : 'outline'}
              disabled={sameMark(value, { postId, edge })}
              onClick={() => control.set({ postId, edge })}
            >
              {edge === 'through' ? m.thread_unread_through() : m.thread_unread_from()}
            </Button>
          ))}
        {target && router && (next?.state === 'unread' || next?.state === 'more' || value?.state === 'restart') && (
          <Button type="button" className={action} onClick={() => control.jump(navigate)}>
            {next?.state === 'unread'
              ? m.thread_unread_jump()
              : next?.state === 'more'
                ? m.thread_unread_more()
                : m.thread_reading_position_restart()}
          </Button>
        )}
        {!readOnly && target && value && value.state !== 'none' && (
          <Button type="button" variant="ghost" className={action} onClick={() => control.set(null)}>
            {m.thread_unread_clear()}
          </Button>
        )}
        {elsewhere ? (
          <Button type="button" className={action} variant="outline" onClick={control.review}>
            {m.gapfrontier_review()}
          </Button>
        ) : (
          status.kind !== 'loading' &&
          (status.kind !== 'ready' || !!target) && (
            <Button type="button" className={action} variant="ghost" onClick={control.retry}>
              {status.kind === 'uncertain'
                ? m.thread_watch_retry_exact()
                : status.kind === 'ready'
                  ? m.thread_unread_refresh()
                  : m.changes_retry()}
            </Button>
          )
        )}
      </PopoverContent>
    </Popover>
  );
}
