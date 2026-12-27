import { Button } from '@rezics/ui/shadcn/button';
import { Pagination, PaginationContent, PaginationItem } from '@rezics/ui/shadcn/pagination';
import { VisitedPages } from '../library/shelf/shelf-pagination';
import { ExternalLinkIcon } from 'lucide-react';
import { useId, useRef, type Ref, type SyntheticEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { exactRevisionHref } from './exact-revision-href';
import type { ReplySearchResult } from './reply-search-projection';
import { threadLocation } from './thread-href';

export type ReplyPosition = { number: number; cursor: string | null; previous: readonly (string | null)[] };
export type ReplyPage = { position: ReplyPosition; result: ReplySearchResult | { state: 'loading' } };

export const firstReplyPosition: ReplyPosition = { number: 1, cursor: null, previous: [] };
const control = 'ui-control';
const link = 'ui-touch-target inline-flex min-h-9 items-center gap-1 underline underline-offset-4';
const external = { target: '_blank', rel: 'noopener noreferrer', className: link } as const;

function status(result: ReplyPage['result']) {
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

type Props = {
  thread: { id: string; title: string | null };
  locale: string;
  page: ReplyPage | null;
  placeReturn?: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
  guard: (event: SyntheticEvent) => void;
  navigate: (position: ReplyPosition) => void;
  label?: string | undefined;
  statusId?: string | undefined;
  invalid?: boolean | undefined;
  summaryRef?: Ref<HTMLParagraphElement> | undefined;
};

export function ReplySearchResults({
  thread,
  locale,
  page: requested,
  placeReturn,
  pollReturn,
  subjectReturn,
  guard,
  navigate,
  label,
  statusId,
  invalid,
  summaryRef,
}: Props) {
  const id = useId();
  const localSummary = useRef<HTMLParagraphElement>(null);
  const name = label ?? m.gapreplysearch_title();
  const page = invalid ? null : requested;
  const previous = page?.position.previous.at(-1);
  const next = page?.result.state === 'ready' ? page.result.next : null;
  const canPage = page?.result.state !== 'loading' && page?.result.state !== 'denied';

  function go(position: ReplyPosition) {
    localSummary.current?.focus();
    navigate(position);
  }

  function revisit(cursor: string | null) {
    if (!page) return;
    const { number, previous } = page.position;
    const index = previous.indexOf(cursor);
    if (index >= 0) go({ number: number - previous.length + index, cursor, previous: previous.slice(0, index) });
  }

  return (
    <>
      <p
        ref={summaryRef ?? localSummary}
        id={statusId}
        aria-label={label}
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
          aria-label={name}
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
      {page && canPage && (page.position.cursor || next || page.result.state !== 'ready') && (
        <Pagination aria-label={name} className="justify-start">
          <PaginationContent className="flex-wrap">
            {((page.position.cursor && !page.position.previous.includes(null)) || page.result.state === 'expired') && (
              <PaginationItem>
                <Button type="button" className={control} variant="ghost" onClick={() => go(firstReplyPosition)}>
                  {m.board_directory_restart()}
                </Button>
              </PaginationItem>
            )}
            {previous !== undefined && !(previous === null && page.result.state === 'expired') && (
              <PaginationItem>
                <Button type="button" className={control} variant="ghost" onClick={() => revisit(previous)}>
                  {m.public_account_previous_page()}
                </Button>
              </PaginationItem>
            )}
            {page.result.state !== 'expired' && (
              <VisitedPages current={page.position.number} visited={page.position.previous} choose={revisit} />
            )}
            {page.result.state === 'unavailable' && (
              <PaginationItem>
                <Button type="button" className={control} variant="outline" onClick={() => go(page.position)}>
                  {m.status_retry()}
                </Button>
              </PaginationItem>
            )}
            {next && (
              <PaginationItem>
                <Button
                  type="button"
                  className={control}
                  variant="ghost"
                  onClick={() =>
                    go({
                      number: page.position.number + 1,
                      cursor: next,
                      previous: [...page.position.previous, page.position.cursor].slice(-8),
                    })
                  }
                >
                  {m.threads_next_page()}
                </Button>
              </PaginationItem>
            )}
          </PaginationContent>
        </Pagination>
      )}
    </>
  );
}
