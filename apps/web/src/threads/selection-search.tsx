import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { ChevronDown, ExternalLinkIcon, XIcon } from 'lucide-react';
import {
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { sessionCsrfToken } from '../reader/lifetime';
import { ResourceDetailsDialog } from '../resource-details';
import { InDiscussionToolbar } from './discussion-sort';
import { ConversationInspection } from './conversation-presentation';
import { discussionQueryLimit } from './discussion-filter-values';
import { replySearchTerm } from './reply-search-page';
import { normalizeReplyText } from './reply-search-projection';
import { firstReplyPosition, ReplySearchResults, type ReplyPosition, type SelectionPage } from './reply-search-results';
import type { SelectionSearchReader, SelectionSearchResult } from './selection-search-read';

type Props = {
  viewerId: string | null;
  locale: string;
  read: SelectionSearchReader;
  intent: 'replies' | 'openings' | 'all';
  isCurrent(): boolean;
  placeReturn?: string | undefined;
  subjectReturn?: ComponentProps<typeof ReplySearchResults>['subjectReturn'];
  initialText?: string | undefined;
  onResume?: (() => void) | undefined;
  scope?: 'selection' | 'place' | { subject: string; realm: string };
};

function searchTitle({ intent, scope }: Props) {
  if (typeof scope === 'object') return m.thread_related_questions({ subject: scope.subject });
  if (intent === 'openings') return m.rcm_search();
  if (intent === 'replies') return m.thread_search_replies();
  return scope === 'place' ? m.selection_search_place() : m.selection_search_answers();
}

/** One mounted selection owns private text, excerpts and previous positions. Closing retires all three. */
export function SelectionSearch(props: Props) {
  const [open, setOpen] = useState(!!props.initialText && !props.onResume);
  const title = searchTitle(props);
  const toolbar = useContext(InDiscussionToolbar);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [recovered, setRecovered] = useState(props.initialText);
  function toggle(value: boolean) {
    if (!value) setRecovered(undefined);
    setOpen(value);
  }
  const content = open && (
    <SearchWindow
      {...props}
      label={title}
      input={input}
      initialText={props.onResume ? props.initialText : recovered}
      close={() => toggle(false)}
    />
  );
  if (toolbar) {
    return (
      <>
        <Button
          type="button"
          ref={trigger}
          variant="ghost"
          className="ui-control h-auto max-w-full px-0 whitespace-normal text-muted-foreground"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => toggle(true)}
        >
          {title}
          <ChevronDown aria-hidden className="size-4" />
        </Button>
        <ResourceDetailsDialog
          label={title}
          open={open}
          onOpenChange={toggle}
          triggerRef={trigger}
          onOpenChangeComplete={(shown) => {
            const field = input.current;
            if (!shown || !field || !props.isCurrent()) return;
            const active = field.ownerDocument.activeElement;
            if (
              active === field.closest('[role="dialog"]') ||
              active?.getAttribute('data-responsive-control-id') === 'responsive-dialog-close'
            )
              field.focus({ preventScroll: true });
          }}
        >
          {content}
        </ResourceDetailsDialog>
      </>
    );
  }
  return (
    <ConversationInspection
      label={title}
      className={`scroll-mt-24 [&>summary]:min-h-11 [&>summary]:content-center ${props.onResume ? 'scroll-mb-[calc(var(--bottom-nav-height,0px)+8rem)]' : 'scroll-mb-[var(--bottom-nav-height,0px)]'}`}
      open={open}
      onOpenChange={toggle}
    >
      {content}
    </ConversationInspection>
  );
}

function SearchWindow({
  viewerId,
  locale,
  isCurrent,
  read,
  intent,
  scope,
  initialText,
  label,
  input,
  close,
  onResume,
  placeReturn,
  subjectReturn,
}: Props & { label: string; input: RefObject<HTMLInputElement | null>; close(): void }) {
  const toolbar = useContext(InDiscussionToolbar);
  const id = useId();
  const summary = useRef<HTMLParagraphElement>(null);
  const owner = useRef(isCurrent);
  owner.current = isCurrent;
  const pending = useRef<AbortController | null>(null);
  const [text, setText] = useState(initialText ?? '');
  const [page, setPage] = useState<SelectionPage | null>(null);
  const { query, invalid } = replySearchTerm(text);
  const busy = page?.result.state === 'loading';
  const denied = page?.result.state === 'denied';
  const cancel = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
  }, []);
  const retire = useCallback(() => {
    cancel();
    setText('');
    setPage({ position: firstReplyPosition, result: { state: 'denied' } });
  }, [cancel]);

  useLayoutEffect(() => {
    const field = input.current;
    if (field && owner.current()) {
      field.focus({ preventScroll: true });
      if (!toolbar) field.closest('details')?.scrollIntoView?.({ block: 'nearest' });
    }
    window.addEventListener('pagehide', retire);
    return () => {
      window.removeEventListener('pagehide', retire);
      cancel();
    };
  }, [cancel, retire, toolbar]);
  useLayoutEffect(() => {
    if (!denied && !isCurrent()) retire();
  });

  useLayoutEffect(() => {
    const status = summary.current;
    if (page && !busy && status && status.ownerDocument.activeElement === status)
      (toolbar ? status : status.closest('details'))?.scrollIntoView?.({ block: 'nearest' });
  }, [page, busy, toolbar]);

  function edit(next: string) {
    cancel();
    setPage(null);
    setText(next);
  }
  function current() {
    const field = input.current;
    return field?.isConnected && (toolbar || field.closest('details')?.open) && field.value === text && owner.current();
  }
  function guard(event: SyntheticEvent) {
    if (current() && !pending.current) return;
    event.preventDefault();
    event.stopPropagation();
    if (!owner.current()) retire();
  }
  async function search(position: ReplyPosition) {
    if (pending.current || !query || invalid || !current()) return;
    const token = viewerId ? sessionCsrfToken() : null;
    if (viewerId && !token) return retire();
    const request = new AbortController();
    pending.current = request;
    setPage({ position, result: { state: 'loading' } });
    summary.current?.focus();
    let result: SelectionSearchResult;
    try {
      result = await readWithin(
        (signal) =>
          read({
            data: {
              viewerId,
              locale,
              phrase: text,
              includeOpenings: intent !== 'replies',
              ...(position.cursor ? { cursor: position.cursor } : {}),
            },
            signal,
            ...(token ? { headers: { 'X-CSRF-Token': token } } : {}),
          }),
        request.signal,
        12_000,
      );
    } catch {
      result = { state: 'unavailable' };
    }
    if (pending.current !== request) return;
    pending.current = null;
    if (!current() || result.state === 'denied' || (viewerId && token !== sessionCsrfToken())) return retire();
    if (result.state !== 'ready') return setPage({ position, result });
    const { nextCursor: next, coverage } = result.page;
    // Prefer the readable title when it contains the phrase. A long title can match beyond its label.
    const matches = result.page.matches.map((hit) =>
      hit.kind === 'title' && normalizeReplyText(hit.title).toLowerCase().includes(query)
        ? { ...hit, excerpt: hit.title }
        : hit,
    );
    if (next && (next === position.cursor || position.previous.includes(next)))
      return setPage({ position, result: { state: 'expired' } });
    setPage({ position, result: { state: 'ready', matches, next, coverage } });
  }

  const resume = onResume && (
    <Button
      type="button"
      variant="secondary"
      className="ui-control"
      onClick={() => {
        if (!owner.current()) return retire();
        cancel();
        close();
        onResume();
      }}
    >
      {m.thread_related_continue()}
    </Button>
  );
  if (denied)
    return (
      <>
        <p role="alert">{onResume ? m.thread_related_search_denied() : m.discussion_reply_search_denied()}</p>
        {resume}
      </>
    );
  return (
    <>
      {typeof scope === 'object' && placeReturn && (
        <div className="flex flex-wrap items-center gap-x-3">
          <p className="min-w-0 wrap-anywhere">{m.thread_related_sections({ realm: scope.realm })}</p>
          <a
            href={placeReturn}
            target="_blank"
            rel="noopener noreferrer"
            className="ui-control inline-flex items-center gap-1 underline underline-offset-4"
            onClick={guard}
            onAuxClick={guard}
            onContextMenu={guard}
            onDragStart={guard}
          >
            {m.thread_related_browse_questions()}
            <ExternalLinkIcon aria-hidden className="size-3.5" />
            <span className="sr-only">{m.catalogue_context_new_tab()}</span>
          </a>
        </div>
      )}
      <form
        role="search"
        aria-label={label}
        className="min-w-0 space-y-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void search(firstReplyPosition);
        }}
      >
        <Label htmlFor={id}>{intent === 'replies' ? m.gapreplysearch_field() : m.selection_search_phrase()}</Label>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Input
              ref={input}
              id={id}
              type="search"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              dir="auto"
              maxLength={discussionQueryLimit}
              value={text}
              aria-invalid={invalid}
              aria-describedby={id + '-hint ' + id + '-result'}
              onChange={(event) => edit(event.currentTarget.value)}
              className="pe-10 [&::-webkit-search-cancel-button]:hidden"
            />
            {text && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="ui-touch-target absolute end-0 top-1/2 -translate-y-1/2"
                aria-label={m.discussion_reply_search_reset()}
                onClick={() => {
                  edit('');
                  input.current?.focus();
                }}
              >
                <XIcon aria-hidden="true" />
              </Button>
            )}
          </div>
          <Button type="submit" className="ui-control" disabled={busy || invalid || !query}>
            {m.search_submit()}
          </Button>
        </div>
        <p id={id + '-hint'} className="text-sm text-muted-foreground">
          {intent === 'all' ? m.selection_search_writer_hint() : m.selection_search_hint()}
        </p>
      </form>
      <ReplySearchResults
        locale={locale}
        label={label}
        page={page}
        placeReturn={placeReturn}
        subjectReturn={subjectReturn}
        guard={guard}
        navigate={search}
        statusId={id + '-result'}
        invalid={invalid}
        summaryRef={summary}
      />
      {resume}
    </>
  );
}
