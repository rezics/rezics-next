import { readSparseWindows, resolvedCursorPages } from '../search/read-sparse-windows';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { editionRevisionDate } from './edition-format';
import type { CandidateQuery, ReadCandidates } from './edition-candidates';
import type { EditionSourceIdentity } from './edition-create';

export type CandidatePosition = { kind: CandidateQuery['kind']; pages: CursorPage[] };

export function EditionCandidateList({
  position: { kind, pages },
  onMove,
  read,
  accountId,
  onChoose,
}: {
  position: CandidatePosition;
  onMove: (position: CandidatePosition) => void;
  read: ReadCandidates;
  accountId: string;
  onChoose: (event: MouseEvent<HTMLButtonElement>, source: EditionSourceIdentity) => void;
}) {
  const cursor = pages.at(-1)?.cursor ?? null;
  const {
    data: observed,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['edition-candidates', accountId, kind, cursor],
    queryFn: ({ signal }) =>
      readSparseWindows({
        cursor,
        signal,
        prior: pages.slice(0, -1).map(({ cursor }) => cursor),
        read: (address) => read({ accountId, kind, cursor: address }).catch(() => null),
        next: (value) => (value && !value.entries.length ? value.next : null),
      }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const visible = resolvedCursorPages(pages, observed?.cursor);
  const data = observed?.reason === 'cycle' ? null : observed?.value;
  const next = data?.next;
  const labels = {
    review: m.board_directory_reviews(),
    discussion: m.board_directory_discussion(),
    reply: m.search_realm_author_replies(),
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{m.edition_candidates_help()}</p>
      <div className="flex flex-wrap gap-1 border-b">
        {(['review', 'discussion', 'reply'] as const).map((value) => (
          <Button
            key={value}
            variant="ghost"
            type="button"
            aria-pressed={kind === value}
            className="ui-control rounded-none border-0 px-3 text-muted-foreground aria-pressed:shadow-[inset_0_-2px_currentColor] aria-pressed:text-foreground"
            onClick={() => {
              onMove({ kind: value, pages: firstCursorPage() });
            }}
          >
            {labels[value]}
          </Button>
        ))}
      </div>
      {isPending ? (
        <p role="status">{m.edition_publication_loading()}</p>
      ) : isError || !data ? (
        <div role="alert">
          <p>{m.edition_candidates_failed()}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => (visible !== pages ? onMove({ kind, pages: visible }) : void refetch())}
          >
            {m.edition_publication_retry()}
          </Button>
        </div>
      ) : data.entries.length ? (
        <ul className="divide-y">
          {data.entries.map(({ postId, revisionId, title, excerpt, date }) => (
            <li key={postId}>
              <button
                type="button"
                className="flex w-full items-center gap-4 rounded-md py-3 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                onClick={(event) => onChoose(event, { postId, revisionId })}
              >
                <span className="grid min-w-0 grow gap-1">
                  <span className="font-semibold">{title || excerpt || labels[kind]}</span>
                  {title && excerpt && title !== excerpt && <span className="line-clamp-2 text-sm">{excerpt}</span>}
                  <time dateTime={date} className="text-sm text-muted-foreground">
                    {editionRevisionDate(date)}
                  </time>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 rtl:rotate-180" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3 py-3">
          <p role="status" className="max-w-prose">
            {m.edition_candidates_empty()}
          </p>
          <a className={buttonVariants({ variant: 'outline', className: 'ui-control' })} href={localizeHref('/search')}>
            {m.search_heading()}
          </a>
        </div>
      )}
      <VisitedPageNavigation
        section={labels[kind]}
        busy={isPending}
        {...cursorPageNavigation(visible, next, (pages) => onMove({ kind, pages }))}
      />
    </div>
  );
}
