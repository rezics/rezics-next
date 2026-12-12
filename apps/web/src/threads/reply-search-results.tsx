import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLinkIcon } from 'lucide-react';
import { useId, useRef, type Ref, type SyntheticEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { exactRevisionHref } from './exact-revision-href';
import type { ReplySearchResult } from './reply-search-projection';
import { threadLocation } from './thread-href';

export type ReplyPosition = { cursor: string | null; previous: readonly (string | null)[] };
export type ReplyPage = { position: ReplyPosition; result: ReplySearchResult | { state: 'loading' } };

const first: ReplyPosition = { cursor: null, previous: [] };
const control = 'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11';
const link = 'inline-flex min-h-9 items-center gap-1 underline underline-offset-4 pointer-coarse:min-h-11';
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
        <nav className="flex flex-wrap gap-2" aria-label={name}>
          {(page.position.cursor || page.result.state === 'expired') && (
            <Button type="button" className={control} variant="ghost" onClick={() => go(first)}>
              {m.board_directory_restart()}
            </Button>
          )}
          {previous !== undefined && (
            <Button
              type="button"
              className={control}
              variant="outline"
              onClick={() => go({ cursor: previous, previous: page.position.previous.slice(0, -1) })}
            >
              {m.public_account_previous_page()}
            </Button>
          )}
          {page.result.state === 'unavailable' && (
            <Button type="button" className={control} variant="outline" onClick={() => go(page.position)}>
              {m.status_retry()}
            </Button>
          )}
          {next && (
            <Button
              type="button"
              className={control}
              variant="outline"
              onClick={() =>
                go({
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
    </>
  );
}
