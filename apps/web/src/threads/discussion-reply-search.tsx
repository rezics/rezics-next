import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { XIcon } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { ConversationInspection } from './conversation-presentation';
import { isPublicationScopeId } from './publication-scope';
import { readReplyPage, replySearchTerm } from './reply-search-page';
import { firstReplyPosition, ReplySearchResults, type ReplyPage, type ReplyPosition } from './reply-search-results';

type Discussion = { id: string; title: string | null; subjectReturn?: string | undefined };
type Props = {
  label?: string;
  initialText?: string | undefined;
  threads: readonly Discussion[];
  viewerId: string | null;
  locale: string;
  placeReturn?: string | undefined;
  isCurrent: () => boolean;
};
const limit = 4;
const control = 'ui-control';

/** The list owner supplies the current reader and window. Opening the picker sends no requests. */
export function DiscussionReplySearch(props: Props) {
  const [open, setOpen] = useState(Boolean(props.initialText));
  const available = new Map<string, Discussion>();
  for (const row of props.threads) {
    if (isPublicationScopeId(row.id) && !available.has(row.id)) available.set(row.id, row);
  }
  if (!available.size) return null;
  return (
    <ConversationInspection
      label={props.label ?? m.discussion_reply_search_title()}
      className={props.label ? 'scroll-mt-[var(--shell-header-height,4rem)] [&>summary]:content-center' : 'py-2'}
      open={open}
      onOpenChange={setOpen}
    >
      {open && (
        <SearchWindow
          {...props}
          key={JSON.stringify([props.locale, props.viewerId, props.placeReturn, ...available.keys()])}
          threads={[...available.values()]}
        />
      )}
    </ConversationInspection>
  );
}

function SearchWindow({ threads, viewerId, locale, placeReturn, isCurrent, initialText }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const firstChoice = useRef<HTMLSpanElement>(null);
  const owner = useRef(isCurrent);
  owner.current = isCurrent;
  const requests = useRef(new Map<string, AbortController>());
  const [selected, setSelected] = useState<string[]>([]);
  const [text, setText] = useState(initialText ?? '');
  const [denied, setDenied] = useState(false);
  const [pages, setPages] = useState<ReadonlyMap<string, ReplyPage>>(new Map());
  const { query, invalid } = replySearchTerm(text);
  const busy = [...pages.values()].some((page) => page.result.state === 'loading');

  const cancel = useCallback(() => {
    for (const request of requests.current.values()) request.abort();
    requests.current.clear();
  }, []);
  const reset = useCallback(() => {
    cancel();
    setPages(new Map());
  }, [cancel]);
  const retire = useCallback(() => {
    reset();
    setSelected([]);
    setText('');
    setDenied(true);
  }, [reset]);
  useLayoutEffect(() => {
    if (!initialText || !owner.current() || document.activeElement !== document.body) return;
    firstChoice.current?.focus({ preventScroll: true });
    input.current?.closest('details')?.scrollIntoView?.({ block: 'start' });
  }, [initialText]);
  useLayoutEffect(() => {
    if (!denied && !isCurrent()) retire();
  });
  useLayoutEffect(() => {
    const depart = () => {
      const disclosure = input.current?.closest('details');
      if (disclosure) disclosure.open = false;
      retire();
    };
    window.addEventListener('pagehide', depart);
    return () => {
      window.removeEventListener('pagehide', depart);
      cancel();
    };
  }, [cancel, retire]);

  function current() {
    const field = input.current;
    return !!field && field.closest('details')?.open && field.value === text && owner.current();
  }
  function choose(threadId: string, checked: boolean) {
    if (!current()) return;
    reset();
    setSelected((earlier) => {
      if (!checked) return earlier.filter((id) => id !== threadId);
      if (earlier.length >= limit || earlier.includes(threadId)) return earlier;
      return [...earlier, threadId];
    });
  }

  function replace(threadId: string, page: ReplyPage) {
    setPages((old) => new Map(old).set(threadId, page));
  }
  async function search(threadId: string, position: ReplyPosition) {
    if (!current() || !selected.includes(threadId) || requests.current.has(threadId) || invalid || !query) return;
    const request = new AbortController();
    requests.current.set(threadId, request);
    replace(threadId, { position, result: { state: 'loading' } });
    const result = await readReplyPage(threadId, viewerId, locale, text, position, request.signal);
    if (requests.current.get(threadId) !== request) return;
    requests.current.delete(threadId);
    // A refusal may be a changed browser credential. Do not leave sibling results on display.
    if (!current() || result.state === 'denied') return retire();
    replace(threadId, { position, result });
  }
  function guard(threadId: string, event: SyntheticEvent) {
    if (current() && !requests.current.has(threadId)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!owner.current()) retire();
  }

  if (denied) return <p role="alert">{m.discussion_reply_search_denied()}</p>;
  const options = threads.map((thread, index) => {
    const title = thread.title?.trim();
    const number = String(index + 1);
    const label = title ? number + '. ' + title : m.discussion_reply_search_untitled({ number });
    return { thread, label };
  });
  let finished = 0;
  let matches = 0;
  for (const { result } of pages.values()) {
    if (result.state !== 'ready') continue;
    finished++;
    matches += result.matches.length;
  }
  return (
    <div className="min-w-0 space-y-3 pt-2">
      <p id={id + '-scope'} className="max-w-prose text-sm text-muted-foreground">
        {m.discussion_reply_search_help()}
      </p>
      <form
        role="search"
        aria-label={m.discussion_reply_search_title()}
        method="post"
        autoComplete="off"
        className="min-w-0 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || !current() || !query || invalid || !selected.length || requests.current.size) return;
          for (const threadId of selected) void search(threadId, firstReplyPosition);
        }}
      >
        <FieldSet className="min-w-0 gap-1" aria-describedby={id + '-scope'}>
          <FieldLegend className="text-sm font-medium">{m.discussion_reply_search_choose()}</FieldLegend>
          <div className="grid max-h-44 min-w-0 sm:max-h-56 gap-x-4 overflow-y-auto overscroll-contain border-y py-1 sm:grid-cols-2">
            {options.map(({ thread, label }) => {
              const checked = selected.includes(thread.id);
              return (
                <label
                  key={thread.id}
                  className="flex min-h-10 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1 hover:bg-muted has-aria-checked:bg-muted has-disabled:cursor-default has-disabled:text-muted-foreground pointer-coarse:min-h-11"
                >
                  <Checkbox
                    ref={thread.id === threads[0]?.id ? firstChoice : undefined}
                    checked={checked}
                    disabled={!checked && selected.length === limit}
                    onCheckedChange={(value) => choose(thread.id, value === true)}
                  />
                  <span className="min-w-0 wrap-anywhere" dir="auto">
                    {label}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 text-sm">
            <span role="status" className="text-muted-foreground">
              {m.discussion_reply_search_selected({ count: String(selected.length) })}
              {selected.length === limit && <> {m.discussion_reply_search_limit()}</>}
            </span>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="ui-control-sm"
              disabled={!selected.length}
              onClick={() => {
                reset();
                setSelected([]);
                input.current?.focus();
              }}
            >
              {m.discussion_reply_search_clear()}
            </Button>
          </div>
        </FieldSet>
        <div className="flex flex-wrap items-end gap-2">
          <Field className="min-w-0 flex-[1_1_11rem] gap-1">
            <FieldLabel htmlFor={id}>{m.gapreplysearch_field()}</FieldLabel>
            <div className="relative">
              <Input
                className="pe-11 [&::-webkit-search-cancel-button]:hidden"
                ref={input}
                id={id}
                type="search"
                dir="auto"
                maxLength={256}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={invalid}
                aria-describedby={id + '-scope ' + id + '-status'}
                value={text}
                onChange={(event) => {
                  reset();
                  setText(event.currentTarget.value);
                }}
              />
              {text && (
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={m.discussion_reply_search_reset()}
                  size="icon"
                  className="ui-control-sm absolute end-0 top-1/2 -translate-y-1/2"
                  onClick={() => {
                    reset();
                    setText('');
                    input.current?.focus();
                  }}
                >
                  <XIcon aria-hidden />
                </Button>
              )}
            </div>
          </Field>
          <Button
            type="submit"
            disabled={busy || !selected.length || !query || invalid}
            focusableWhenDisabled
            className={control}
          >
            {m.search_submit()}
          </Button>
        </div>
        <p id={id + '-status'} role="status" aria-atomic="true" className="text-sm text-muted-foreground empty:m-0">
          {invalid
            ? m.gapreplysearch_invalid()
            : finished && selected.length > 1
              ? m.discussion_reply_search_summary({
                  finished: String(finished),
                  count: String(selected.length),
                  matches: String(matches),
                })
              : busy
                ? m.gapreplysearch_loading()
                : null}
        </p>
      </form>
      {options.map(({ thread, label }) => {
        const page = pages.get(thread.id);
        if (!page) return null;
        return (
          <section key={thread.id} className="min-w-0 space-y-2 border-t pt-3" aria-label={label}>
            <h3 className="text-base font-medium wrap-anywhere" dir="auto">
              {label}
            </h3>
            <ReplySearchResults
              thread={thread}
              locale={locale}
              page={page}
              label={label}
              placeReturn={placeReturn}
              subjectReturn={thread.subjectReturn}
              guard={(event) => guard(thread.id, event)}
              navigate={(position) => void search(thread.id, position)}
            />
          </section>
        );
      })}
    </div>
  );
}
