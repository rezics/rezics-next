import { saveLimits } from '@rezics/narrata';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowRight, Check, GitFork, Route, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession, Reading } from './session';
import { VisitSearch } from './visit-search-view';
import { visitSearchCopy } from './visit-search-copy';
import { VisitMarker } from './visit-marker';
import { visitRows, type VisitFilter } from './visit-model';

type Page = Awaited<ReturnType<typeof visitRows>>;
type Props = {
  session: GamebookSession;
  reading: Reading;
  disabled: boolean;
  revisit: (step: number) => void;
  map: (step: number, button: HTMLButtonElement) => void;
  initial?: VisitFilter;
};

export function VisitList({ session, reading, disabled, revisit, map, initial = 'all' }: Props) {
  const copy = narrataReaderCopy(session.scope.locale);
  const { writable, markers, endings } = reading.timeline.page;
  const [finding, setFinding] = useState(false);
  const [filter, setFilter] = useState<VisitFilter>(initial);
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<Page>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const results = useRef<HTMLDivElement>(null);
  const active = filter === 'endings' && !endings?.length ? 'all' : filter;
  const start = active === 'bookmarks' && offset >= (markers?.length ?? 0) ? 0 : offset;
  useEffect(() => {
    if (finding) return;
    let current = true;
    setFailed(false);
    void visitRows(session, reading, active, start).then(
      (next) => {
        if (current) setPage(next);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [session, reading, active, start, attempt, finding]);
  function change(value: VisitFilter, index: number) {
    setFinding(false);
    if (!finding && value === filter && index === start) return;
    if (value === filter) results.current?.focus();
    setFilter(value);
    setOffset(index);
    setPage(undefined);
  }
  const filters: [VisitFilter, string][] = [
    ['all', copy.allVisits],
    ['bookmarks', copy.bookmarks],
  ];
  if (endings?.length) filters.push(['endings', copy.endings]);
  const controls = (
    <div className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label={copy.history}>
      {filters.map(([value, label]) => (
        <Button
          key={value}
          type="button"
          variant={!finding && active === value ? 'secondary' : 'ghost'}
          className="ui-control px-3"
          aria-pressed={!finding && active === value}
          onClick={() => change(value, 0)}
        >
          {label}
        </Button>
      ))}
      {reading.timeline.page.count > 0 && (
        <Button
          type="button"
          className="ui-control px-3"
          variant={finding ? 'secondary' : 'ghost'}
          aria-pressed={finding}
          onClick={() => setFinding(true)}
        >
          <Search aria-hidden />
          {visitSearchCopy(session.scope.locale).find}
        </Button>
      )}
    </div>
  );
  if (finding) {
    const { generation, revision, epoch } = reading.timeline.page;
    return (
      <div className="grid min-w-0 grid-cols-1 gap-2" data-slot="story-visits">
        {controls}
        {!disabled && (
          <VisitSearch
            session={session}
            reading={reading}
            key={JSON.stringify([session.scope.release, generation, revision, epoch, reading.preference])}
          />
        )}
      </div>
    );
  }
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2" data-slot="story-visits">
      {controls}
      <div
        ref={results}
        tabIndex={-1}
        className="min-w-0 scroll-mt-20 rounded-lg outline-none"
        aria-busy={!page && !failed}
      >
        {(failed || page?.retry) && (
          <p role="alert" className="text-sm">
            {copy.unavailable}
            <Button
              type="button"
              variant="link"
              className="ui-control"
              onClick={() => {
                results.current?.focus();
                setAttempt((i) => i + 1);
              }}
            >
              {copy.retry}
            </Button>
          </p>
        )}
        {!page && !failed && (
          <p role="status" className="py-2 text-sm">
            {copy.loading}
          </p>
        )}
        {page?.groups.size === 0 && (
          <p role="status" className="py-3 text-sm text-muted-foreground">
            {copy.emptyMarks}
          </p>
        )}
        {page &&
          [...page.groups].map(([fork, rows]) => (
            <section key={fork ?? 'opening'} className="min-w-0">
              {fork !== undefined && (
                <h3 className="flex min-h-9 items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
                  <GitFork aria-hidden className="size-3.5 rotate-180" />
                  {copy.fromFork} {fork + 1}
                </h3>
              )}
              <ol className="divide-y text-sm">
                {rows.map((row) => {
                  const current = row.step === reading.step;
                  const name = row.title && markers?.find((marker) => marker.step === row.step)?.name;
                  const label = copy.visit + ' ' + (row.step + 1);
                  return (
                    <li
                      key={row.step}
                      className={cn('flex min-w-0 flex-wrap items-center rounded-lg', current && 'bg-muted')}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        aria-current={current ? 'step' : undefined}
                        className="ui-control h-auto min-w-0 flex-1 justify-start gap-2 rounded-lg px-2 py-3 text-start font-normal whitespace-normal disabled:text-muted-foreground disabled:opacity-100"
                        disabled={disabled || !row.title || (!current && !writable)}
                        onClick={() => revisit(row.step)}
                      >
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          <span className="sr-only">{copy.visit} </span>
                          {String(row.step + 1).padStart(2, '0')}
                        </span>
                        <span className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
                          <bdi className="font-medium">{name || row.title || copy.unavailableChapter}</bdi>
                          {name && <bdi className="text-xs text-muted-foreground">{row.title}</bdi>}
                          {row.step > 0 && (
                            <span className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground">
                              {(row.parent !== fork || !row.choice) && (
                                <span className="inline-flex shrink-0 items-center gap-1">
                                  {copy.visit} {row.parent + 1}
                                  <ArrowRight className="size-3 rtl:rotate-180" aria-hidden />
                                </span>
                              )}
                              {row.choice ? (
                                <bdi className="line-clamp-2 min-w-0 flex-1" title={row.choice}>
                                  {row.choice}
                                </bdi>
                              ) : (
                                row.step + 1
                              )}
                            </span>
                          )}
                          {(current || row.ending) && (
                            <span className="flex flex-wrap items-center gap-1 text-xs font-medium text-teal-800 dark:text-teal-200">
                              {current && (
                                <>
                                  <Check aria-hidden className="size-3" />
                                  {copy.current}
                                </>
                              )}
                              {row.ending && (
                                <span>
                                  {current && '· '}
                                  {copy.ending}
                                </span>
                              )}
                            </span>
                          )}
                        </span>
                      </Button>
                      {row.title && (
                        <>
                          <Button
                            variant="ghost"
                            type="button"
                            size="icon"
                            className="ui-touch-target shrink-0"
                            title={copy.center}
                            aria-label={copy.center + ' · ' + label}
                            disabled={disabled}
                            onClick={(event) => map(row.step, event.currentTarget)}
                          >
                            <Route aria-hidden />
                          </Button>
                          <VisitMarker
                            session={session}
                            reading={reading}
                            step={row.step}
                            disabled={disabled}
                            compact
                            onRemoved={active === 'bookmarks' ? () => results.current?.focus() : undefined}
                            ending={row.ending}
                          />
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 empty:hidden">
        {page?.more && (
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            onClick={() => change(active, start + saveLimits.page)}
          >
            {copy.older}
          </Button>
        )}
        {page && start > 0 && (
          <Button
            type="button"
            variant="outline"
            className="ui-control ms-auto"
            onClick={() => change(active, Math.max(0, start - saveLimits.page))}
          >
            {copy.newer}
          </Button>
        )}
      </div>
    </div>
  );
}
