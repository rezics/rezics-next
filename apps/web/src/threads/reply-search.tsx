import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { SearchIcon } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { ConversationTool } from './conversation-tool';
import { readReplyPage, replySearchTerm } from './reply-search-page';
import { ReplySearchResults, type ReplyPage, type ReplyPosition } from './reply-search-results';

type Props = {
  group: string;
  thread: { id: string; title: string | null };
  viewerId: string | null;
  locale: string;
  isCurrent: () => boolean;
  placeReturn?: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
};

const first: ReplyPosition = { cursor: null, previous: [] };
const control = 'ui-control';

/** One explicitly requested page. The parent keys the disclosure by conversation and reader visit. */
export function ReplySearch({
  group,
  thread,
  viewerId,
  locale,
  isCurrent,
  placeReturn,
  pollReturn,
  subjectReturn,
}: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const pending = useRef<AbortController | null>(null);
  const current = useRef(isCurrent);
  current.current = isCurrent;
  const [open, setOpen] = useState(false);
  const [denied, setDenied] = useState(false);
  const [text, setText] = useState('');
  const [page, setPage] = useState<ReplyPage | null>(null);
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

  useLayoutEffect(() => {
    if (open && current.current()) input.current?.focus();
  }, [open]);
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

  async function read(position: ReplyPosition) {
    if (!query || invalid || denied || pending.current) return;
    if (!active()) {
      if (!current.current()) retire();
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setPage({ position, result: { state: 'loading' } });
    const result = await readReplyPage(thread.id, viewerId, locale, text, position, controller.signal);
    if (pending.current !== controller) return;
    pending.current = null;
    if (!current.current() || result.state === 'denied') return retire();
    if (!active()) return reset('');
    setPage({ position, result });
  }

  function navigate(position: ReplyPosition) {
    summary.current?.focus();
    void read(position);
  }

  return (
    <ConversationTool
      icon={SearchIcon}
      label={m.gapreplysearch_title()}
      group={group}
      onOpenChange={(value) => {
        reset('');
        setOpen(value);
      }}
    >
      {open && denied ? (
        <p role="alert">{m.gapreplysearch_denied()}</p>
      ) : open ? (
        <div className="min-w-0 space-y-2">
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
              <FieldLabel className="sr-only" htmlFor={id}>
                {m.gapreplysearch_field()}
              </FieldLabel>
              <Input
                ref={input}
                id={id}
                type="search"
                placeholder={m.gapreplysearch_field()}
                dir="auto"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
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
          <p id={id + '-scope'} className="max-w-prose text-xs leading-relaxed text-muted-foreground">
            {m.gapreplysearch_scope()}
          </p>
          <ReplySearchResults
            thread={thread}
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
        </div>
      ) : null}
    </ConversationTool>
  );
}
