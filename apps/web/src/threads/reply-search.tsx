import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ExternalLinkIcon } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { csrfHeaders } from './composer';
import { ConversationInspection } from './conversation-presentation';
import { exactRevisionHref } from './exact-revision-href';
import { normalizeReplyText } from './reply-search-projection';
import { searchThreadReplies, type ReplySearchResult } from './reply-search-read';
import { threadLocation } from './thread-href';

type Props = {
  thread: { id: string; title: string | null };
  viewerId: string | null;
  locale: string;
  isCurrent: () => boolean;
  placeReturn?: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
};

type Position = { cursor: string | null; previous: readonly (string | null)[] };
type Page = { position: Position; result: ReplySearchResult | { state: 'loading' } };
const first: Position = { cursor: null, previous: [] };
const control = 'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11';
const link = 'inline-flex min-h-9 items-center gap-1 underline underline-offset-4 pointer-coarse:min-h-11';
const external = { target: '_blank', rel: 'noopener noreferrer', className: link } as const;

function status(result: Page['result']) {
  switch (result.state) {
    case 'loading':
      return m.gapreplysearch_loading();
    case 'denied':
      return m.gapreplysearch_denied();
    case 'expired':
      return m.thread_review_cursor_expired();
    case 'unavailable':
      return m.gapreplysearch_unavailable();
    case 'ready':
      return result.matches.length
        ? m.gapreplysearch_count({ count: String(result.matches.length) })
        : result.next
          ? m.gapreplysearch_empty()
          : m.gapreplysearch_end();
  }
}

/** One explicitly requested page. The parent keys the disclosure by conversation and reader visit. */
export function ReplySearch({ thread, viewerId, locale, isCurrent, placeReturn, pollReturn, subjectReturn }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const pending = useRef<AbortController | null>(null);
  const current = useRef(isCurrent);
  current.current = isCurrent;
  const [open, setOpen] = useState(false);
  const [denied, setDenied] = useState(false);
  const [text, setText] = useState('');
  const [page, setPage] = useState<Page | null>(null);
  const query = normalizeReplyText(text).toLowerCase();
  const invalid = text.length > 256 || query.length > 256 || !text.isWellFormed() || /\p{Cc}/u.test(query);
  const busy = page?.result.state === 'loading';
  const previous = page?.position.previous.at(-1);
  const next = page?.result.state === 'ready' ? page.result.next : null;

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

  useLayoutEffect(() => {
    if (open && !denied && !isCurrent()) retire();
  });
  useLayoutEffect(() => {
    if (!open) return;
    function depart() {
      // A frozen document may be restored before React can commit the cleared result.
      const disclosure = input.current?.closest('details');
      if (disclosure) disclosure.open = false;
      retire();
    }
    window.addEventListener('pagehide', depart);
    return () => {
      window.removeEventListener('pagehide', depart);
      cancel();
    };
  }, [open, cancel, retire]);

  // Native details closes before its toggle event. No late completion can reopen a hidden result.
  function active() {
    const field = input.current;
    return !!field && field.value === text && field.closest('details')?.open && current.current();
  }
  function guard(event: SyntheticEvent) {
    if (active() && !pending.current) return;
    event.preventDefault();
    event.stopPropagation();
    if (!current.current()) retire();
  }

  async function read(position: Position) {
    if (!query || invalid || denied || pending.current) return;
    if (!active()) {
      if (!current.current()) retire();
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setPage({ position, result: { state: 'loading' } });
    let result: ReplySearchResult;
    try {
      result = await searchThreadReplies({
        data: {
          threadId: thread.id,
          viewerId,
          locale,
          query: text,
          ...(position.cursor === null ? {} : { cursor: position.cursor }),
        },
        signal: controller.signal,
        ...(viewerId ? { headers: csrfHeaders() } : {}),
      });
    } catch {
      result = { state: 'unavailable' };
    }
    if (pending.current !== controller) return;
    pending.current = null;
    if (!current.current() || result.state === 'denied') return retire();
    if (!active()) return reset('');
    if (
      result.state === 'ready' &&
      result.next &&
      (result.next === position.cursor || position.previous.includes(result.next))
    ) {
      setPage({ position, result: { state: 'expired' } });
      return;
    }
    setPage({ position, result });
  }

  function navigate(position: Position) {
    summary.current?.focus();
    void read(position);
  }

  return (
    <ConversationInspection
      label={m.gapreplysearch_title()}
      className="max-w-full open:basis-full"
      onOpenChange={(value) => {
        reset('');
        setOpen(value);
      }}
    >
      {open && denied ? (
        <p role="alert">{m.gapreplysearch_denied()}</p>
      ) : open ? (
        <div className="min-w-0 space-y-2">
          <p id={id + '-scope'} className="max-w-prose text-xs leading-relaxed text-muted-foreground">
            {m.gapreplysearch_scope()}
          </p>
          <form
            role="search"
            aria-label={m.gapreplysearch_title()}
            method="post"
            autoComplete="off"
            className="flex min-w-0 flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void read(first);
            }}
          >
            <Field className="min-w-0 flex-[1_1_14rem] gap-1">
              <FieldLabel htmlFor={id}>{m.gapreplysearch_field()}</FieldLabel>
              <Input
                ref={input}
                id={id}
                type="search"
                dir="auto"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="pointer-coarse:min-h-11"
                maxLength={256}
                aria-invalid={invalid}
                aria-describedby={id + '-scope ' + id + '-status'}
                value={text}
                onChange={(event) => reset(event.currentTarget.value)}
              />
            </Field>
            <Button type="submit" className={control} disabled={busy || invalid || !query} focusableWhenDisabled>
              {m.search_submit()}
            </Button>
          </form>
          <p
            ref={summary}
            id={id + '-status'}
            role="status"
            aria-live="polite"
            aria-atomic="true"
            tabIndex={-1}
            className="scroll-mt-24 text-sm text-muted-foreground empty:m-0"
          >
            {invalid ? m.gapreplysearch_invalid() : page ? status(page.result) : null}
          </p>
          {page?.result.state === 'ready' && page.result.matches.length > 0 && (
            <ol
              className="min-w-0 divide-y"
              aria-label={m.gapreplysearch_title()}
              onClickCapture={guard}
              onAuxClickCapture={guard}
              onContextMenuCapture={guard}
              onDragStartCapture={guard}
            >
              {page.result.matches.map(({ postId, revisionId, excerpt }, index) => {
                const description = id + '-match-' + index;
                const href = threadLocation(
                  locale,
                  thread,
                  undefined,
                  postId,
                  undefined,
                  placeReturn,
                  pollReturn,
                  subjectReturn,
                );
                return (
                  <li key={postId} className="min-w-0 py-2">
                    <p id={description} dir="auto" className="whitespace-pre-wrap wrap-anywhere">
                      {excerpt}
                    </p>
                    <div className="flex min-w-0 flex-wrap gap-x-4">
                      <a {...external} href={href} aria-describedby={description}>
                        {m.gapreplysearch_open()}
                        <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="sr-only">{m.catalogue_context_new_tab()}</span>
                      </a>
                      <a
                        {...external}
                        href={exactRevisionHref({ postId, revisionId }, locale)}
                        aria-describedby={description}
                      >
                        {m.gapreplysearch_revision()}
                        <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="sr-only">{m.catalogue_context_new_tab()}</span>
                      </a>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {page && !busy && (page.position.cursor || next || page.result.state !== 'ready') && (
            <nav className="flex flex-wrap gap-2" aria-label={m.gapreplysearch_title()}>
              {(page.position.cursor || page.result.state === 'expired') && (
                <Button type="button" className={control} variant="ghost" onClick={() => navigate(first)}>
                  {m.board_directory_restart()}
                </Button>
              )}
              {previous !== undefined && (
                <Button
                  type="button"
                  className={control}
                  variant="outline"
                  onClick={() => navigate({ cursor: previous, previous: page.position.previous.slice(0, -1) })}
                >
                  {m.public_account_previous_page()}
                </Button>
              )}
              {page.result.state === 'unavailable' && (
                <Button type="button" className={control} variant="outline" onClick={() => navigate(page.position)}>
                  {m.status_retry()}
                </Button>
              )}
              {next && (
                <Button
                  type="button"
                  className={control}
                  variant="outline"
                  onClick={() =>
                    navigate({
                      cursor: next,
                      previous: [...page.position.previous, page.position.cursor].slice(-8),
                    })
                  }
                >
                  {m.threads_next_page()}
                </Button>
              )}
            </nav>
          )}
        </div>
      ) : null}
    </ConversationInspection>
  );
}
