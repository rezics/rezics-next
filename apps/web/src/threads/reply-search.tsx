import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { SearchIcon, XIcon } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { readReplyPage, replySearchTerm } from './reply-search-page';
import { firstReplyPosition, ReplySearchResults, type ReplyPage, type ReplyPosition } from './reply-search-results';

type Props = {
  thread: { id: string; title: string | null };
  viewerId: string | null;
  locale: string;
  isCurrent: () => boolean;
  placeReturn?: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
};

const control = 'ui-touch-target size-9 shrink-0 rounded-full text-muted-foreground';

/** One explicitly requested page. The parent keys the disclosure by conversation and reader visit. */
export function ReplySearch({ thread, viewerId, locale, isCurrent, placeReturn, pollReturn, subjectReturn }: Props) {
  const router = useRouter({ warn: false });
  // Only the addressed conversation owns the shell. Embedded discussions keep independent controls.
  const primary = router?.state.location.pathname.startsWith(`/threads/${encodeURIComponent(thread.id)}/`);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const header = useRef<HTMLInputElement | null>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const pending = useRef<AbortController | null>(null);
  const current = useRef(isCurrent);
  current.current = isCurrent;
  const [open, setOpen] = useState(false);
  const [denied, setDenied] = useState(false);
  const [text, setText] = useState('');
  const [page, setPage] = useState<(ReplyPage & { text: string }) | null>(null);
  const { query, invalid } = replySearchTerm(text);
  const busy = page?.result.state === 'loading';

  const cancel = useCallback(() => {
    const controller = pending.current;
    pending.current = null;
    controller?.abort();
  }, []);
  const reset = useCallback(
    (value: string) => {
      cancel();
      setPage(null);
      setText(value);
    },
    [cancel],
  );
  const retire = useCallback(() => {
    reset('');
    setDenied(true);
  }, [reset]);

  useLayoutEffect(() => cancel, [cancel]);
  useLayoutEffect(() => {
    if (open && current.current()) input.current?.focus({ preventScroll: true });
    if (!open && restoreFocus.current) {
      restoreFocus.current = false;
      const target = trigger.current?.getClientRects().length ? trigger.current : input.current;
      target?.focus({ preventScroll: true });
    }
  }, [open]);
  useLayoutEffect(() => {
    if ((open || page) && !denied && !isCurrent()) retire();
  });
  useLayoutEffect(() => {
    if (!open) return;
    function depart() {
      setOpen(false);
      retire();
    }
    function outside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setOpen(false);
        reset('');
      }
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('pagehide', depart);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      window.removeEventListener('pagehide', depart);
    };
  }, [open, reset, retire]);

  function close() {
    restoreFocus.current = true;
    reset('');
    setOpen(false);
  }
  const read = useCallback(
    async (position: ReplyPosition) => {
      const field = input.current ?? header.current;
      if (!field || denied || pending.current) return;
      const text = field.value;
      const { query, invalid } = replySearchTerm(text);
      if (!query || invalid) return;
      if (!current.current()) return retire();
      const controller = new AbortController();
      pending.current = controller;
      setPage({ position, text, result: { state: 'loading' } });
      const result = await readReplyPage(thread.id, viewerId, locale, text, position, controller.signal);
      if (pending.current !== controller) return;
      pending.current = null;
      if (!current.current() || result.state === 'denied') return retire();
      if (!field.isConnected || field.value !== text) return reset('');
      setPage({ position, text, result });
    },
    [denied, thread.id, viewerId, locale, reset, retire],
  );
  const navigate = useCallback(
    (position: ReplyPosition) => {
      summary.current?.focus();
      void read(position);
    },
    [read],
  );
  const results = useMemo(() => {
    function guard(event: SyntheticEvent) {
      const field = input.current ?? header.current;
      if (field && field.value === page?.text && current.current() && !pending.current) return;
      event.preventDefault();
      event.stopPropagation();
      if (!current.current()) retire();
    }
    if (denied) return <p role="alert">{m.gapreplysearch_denied()}</p>;
    return (
      <>
        {!page && (
          <p id={id + '-scope'} className="max-w-prose text-xs leading-relaxed text-muted-foreground">
            {m.gapreplysearch_scope()}
          </p>
        )}
        <ReplySearchResults
          thread={{ id: thread.id, title: thread.title }}
          locale={locale}
          page={page}
          placeReturn={placeReturn}
          pollReturn={pollReturn}
          subjectReturn={subjectReturn}
          guard={guard}
          navigate={navigate}
          statusId={id + '-status'}
          invalid={invalid}
          summaryRef={summary}
        />
      </>
    );
  }, [
    denied,
    id,
    thread.id,
    thread.title,
    locale,
    page,
    placeReturn,
    pollReturn,
    subjectReturn,
    navigate,
    invalid,
    retire,
  ]);
  const describedBy = (page ? '' : id + '-scope ') + id + '-status';
  const preset = useMemo(() => {
    if (!primary) return null;
    return {
      isCurrent: () => current.current(),
      list: {
        label: m.gapreplysearch_title(),
        scopeLabel: m.search_realm_author_replies(),
        query: '',
        draftKey: id,
        maxLength: 256,
        spellCheck: false,
        results: { content: results, invalid, readOnly: denied, ...(denied ? {} : { describedBy }) },
        onDraftChange(value: string, field: HTMLInputElement | null) {
          header.current = field;
          if (page && (!field || page.text !== value)) reset(value);
          else setText(value);
        },
        onSubmit: () => navigate(firstReplyPosition),
      },
    };
  }, [primary, id, results, invalid, denied, describedBy, page, reset, navigate]);
  const mounted = useRegisterHeaderSearchPreset(preset);
  if (mounted) return null;

  return (
    <div
      ref={root}
      className="reply-search"
      data-open={open}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <Button
        ref={trigger}
        type="button"
        size="icon"
        variant="ghost"
        className={control}
        aria-label={m.gapreplysearch_title()}
        aria-controls={id + '-form'}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <SearchIcon aria-hidden />
      </Button>
      <form
        id={id + '-form'}
        role="search"
        aria-label={m.gapreplysearch_title()}
        method="post"
        autoComplete="off"
        className="items-center rounded-full border bg-background focus-within:ring-2 focus-within:ring-ring"
        onSubmit={(event) => {
          event.preventDefault();
          void read(firstReplyPosition);
        }}
      >
        <Button
          type="submit"
          variant="ghost"
          size="icon"
          className={control}
          aria-label={m.search_submit()}
          disabled={busy || invalid || !query || denied}
          focusableWhenDisabled
        >
          <SearchIcon aria-hidden />
        </Button>
        <Input
          ref={input}
          id={id}
          type="search"
          aria-label={m.gapreplysearch_field()}
          placeholder={m.thread_search_replies()}
          className="min-w-0 flex-1 rounded-full border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent [&::-webkit-search-cancel-button]:hidden"
          dir="auto"
          readOnly={denied}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={256}
          aria-invalid={invalid}
          aria-describedby={open && !denied ? describedBy : undefined}
          value={text}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setOpen(true);
            reset(event.currentTarget.value);
          }}
        />
        {open && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={control}
            aria-label={m.header_search_close()}
            onClick={close}
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </form>
      {open && (
        <div
          data-reply-results=""
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(55dvh,28rem)] space-y-2 overflow-y-auto overscroll-contain rounded-xl border bg-popover p-3 text-sm text-popover-foreground shadow-lg"
        >
          {results}
        </div>
      )}
    </div>
  );
}
