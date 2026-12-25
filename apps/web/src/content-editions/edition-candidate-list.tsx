import { type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { editionRevisionDate } from './edition-identity';
import type { CandidateQuery, ReadCandidates } from './edition-candidates';
import type { EditionSourceIdentity } from './edition-create';

export type CandidatePosition = { kind: CandidateQuery['kind']; pages: string[] };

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
  const cursor = pages.at(-1) ?? null;
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['edition-candidates', accountId, kind, cursor],
    queryFn: () => read({ accountId, kind, cursor }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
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
              onMove({ kind: value, pages: [] });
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
          <Button type="button" variant="outline" onClick={() => void refetch()}>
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
      {(cursor || next) && (
        <div className="flex justify-between">
          {cursor && (
            <Button variant="outline" type="button" onClick={() => onMove({ kind, pages: pages.slice(0, -1) })}>
              {m.own_drafts_previous()}
            </Button>
          )}
          {next && (
            <Button variant="outline" type="button" onClick={() => onMove({ kind, pages: [...pages, next] })}>
              {m.creator_editions_next()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
