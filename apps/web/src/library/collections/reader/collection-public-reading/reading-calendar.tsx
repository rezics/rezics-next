import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { collectionSharedMemberAddress } from '../../../../subject/collection-return';
import { calendarDayText } from '../../../calendar-day-field';
import { readingDate } from '../../reading-schedule';
import { readGuideCalendar } from './guide-start-query';

type Visit = { readingFrom: string; cursor: string | null };
type Result = Awaited<ReturnType<typeof readGuideCalendar>> | { kind: 'failed' };

export function ReadingCalendar({ collectionId, pageHref }: { collectionId: string; pageHref: string }) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        ref={opener}
        className="ui-control max-w-full"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(true)}
      >
        <CalendarDays aria-hidden />
        {m.collection_lists_agenda_title()}
      </Button>
      <ResponsiveDialog
        id={id}
        open={open}
        onOpenChange={setOpen}
        title={m.collection_lists_agenda_title()}
        description={m.collection_lists_agenda_scope()}
        closeLabel={m.library_entry_reading_close()}
        finalFocus={() => opener.current ?? false}
      >
        {open && <Dates collectionId={collectionId} pageHref={pageHref} />}
      </ResponsiveDialog>
    </>
  );
}

function Dates({ collectionId, pageHref }: { collectionId: string; pageHref: string }) {
  const [visit, setVisit] = useState<Visit>(() => ({ readingFrom: calendarDayText(new Date()), cursor: null }));
  const [result, setResult] = useState<Result>();
  const [day, setDay] = useState(visit.readingFrom);
  const results = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  function load(next: Visit) {
    moveFocus.current = true;
    setDay(next.readingFrom);
    setResult(undefined);
    setVisit(next);
  }
  useEffect(() => {
    const request = new AbortController();
    readGuideCalendar({ data: { collectionId, ...visit }, signal: request.signal }).then(
      (response) => {
        if (!request.signal.aborted) setResult(response);
      },
      () => {
        if (!request.signal.aborted) setResult({ kind: 'failed' });
      },
    );
    return () => request.abort();
  }, [collectionId, visit]);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    results.current?.focus();
    results.current?.scrollIntoView({ block: 'nearest' });
  }, [visit]);
  const next = result?.kind === 'ready' ? result.next : null;
  const restart = () => load({ ...visit, cursor: null });
  return (
    <div className="min-w-0 space-y-3 text-sm" data-reading-calendar>
      <form
        method="post"
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          load({ readingFrom: day, cursor: null });
        }}
      >
        <label className="grid min-w-0 flex-1 gap-1 font-medium">
          {m.collection_lists_agenda_from()}
          <Input
            type="date"
            required
            min="0001-01-01"
            max="9999-12-31"
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        </label>
        <Button className="ui-control" type="submit">
          {m.search_apply()}
        </Button>
      </form>
      <div
        hidden={day !== visit.readingFrom}
        ref={results}
        tabIndex={-1}
        aria-live="polite"
        className="min-w-0 outline-none"
      >
        {!result && <p role="status">{m.collection_lists_agenda_loading()}</p>}
        {result?.kind === 'gone' && <p>{m.collection_lists_agenda_gone()}</p>}
        {result?.kind === 'failed' && (
          <>
            <p>{m.collection_lists_agenda_error()}</p>
            <Button type="button" variant="outline" className="ui-control mt-2" onClick={() => load({ ...visit })}>
              {m.library_collections_retry()}
            </Button>
          </>
        )}
        {result?.kind === 'stale' && <p>{m.collection_lists_agenda_changed()}</p>}
        {result?.kind === 'ready' &&
          (result.rows.length ? (
            <ol className="divide-y border-y">
              {result.rows.map(({ id, day, chapter, title }) => (
                <li key={id}>
                  <a
                    href={collectionSharedMemberAddress(pageHref, id)}
                    className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-3 py-3 wrap-anywhere hover:bg-accent focus-visible:bg-accent sm:grid-cols-[auto_1fr_auto]"
                  >
                    <time className="text-muted-foreground tabular-nums sm:w-28" dateTime={day}>
                      {readingDate(day, getLocale())}
                    </time>
                    <span className="col-start-1 min-w-0 sm:col-start-2">
                      <span className="block font-semibold">{chapter}</span>
                      {title}
                    </span>
                    <ChevronRight
                      className="col-start-2 row-span-2 row-start-1 size-4 rtl:rotate-180 sm:col-start-3 sm:row-span-1"
                      aria-hidden
                    />
                  </a>
                </li>
              ))}
            </ol>
          ) : (
            <p>{next ? m.collection_lists_agenda_sparse() : m.collection_lists_agenda_empty()}</p>
          ))}
      </div>
      {day === visit.readingFrom && (next || visit.cursor || result?.kind === 'stale') && (
        <div className="flex flex-wrap justify-between gap-2">
          {(visit.cursor || result?.kind === 'stale') && (
            <Button type="button" className="ui-control" variant="ghost" onClick={restart}>
              {m.library_collections_first_page()}
            </Button>
          )}
          {next && (
            <Button
              type="button"
              className="ui-control ms-auto"
              variant="outline"
              onClick={() => load({ ...visit, cursor: next })}
            >
              {m.library_next_page()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
