import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { CalendarDays } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { ReadingChoices } from './reading-choices';
import { SavedReadings } from './saved-readings';
import { ReadingReview } from './reading-review';
import { savedPlan, storePlan, planLimit, type Deadline } from './reading-plan';
import { calendarDayText } from '../../../calendar-day-field';
import { readGuideCalendar } from './guide-start-query';

type Visit = { readingFrom: string; cursor: string | null };
type Result = Awaited<ReturnType<typeof readGuideCalendar>> | { kind: 'failed' };

export function ReadingCalendar({
  collectionId,
  pageHref,
  savedOnly = false,
}: {
  collectionId: string;
  pageHref: string;
  savedOnly?: boolean;
}) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (savedOnly) setAvailable(!!savedPlan(collectionId));
  }, [collectionId, savedOnly]);
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  if (savedOnly && !available) return null;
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
        onOpenChange={(next) => {
          setOpen(next);
          if (!next && savedOnly) setAvailable(!!savedPlan(collectionId));
        }}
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
  const [previous, setPrevious] = useState(() => savedPlan(collectionId));
  const [compare, setCompare] = useState(false);
  const [choices, setChoices] = useState<Deadline[]>([]);
  const [review, setReview] = useState(false);
  const [storageError, setStorageError] = useState(false);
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
  function back() {
    setReview(false);
    load({ ...visit });
  }
  if (review)
    return (
      <ReadingReview
        collectionId={collectionId}
        pageHref={pageHref}
        choices={choices}
        onChange={setChoices}
        back={back}
        compare={compare}
        previous={previous}
        onSaved={setPrevious}
      />
    );
  return (
    <div className="min-w-0 space-y-3 text-sm" data-reading-calendar>
      <SavedReadings collectionId={collectionId} />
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
      <div className="flex flex-wrap items-center gap-2">
        {choices.length ? (
          <Button className="ui-control" type="button" onClick={() => setReview(true)}>
            {m.collection_plan_review({ count: choices.length })}
          </Button>
        ) : previous ? (
          <Button
            className="ui-control"
            type="button"
            onClick={() => {
              setCompare(true);
              setChoices(previous.entries);
              setReview(true);
            }}
          >
            {m.collection_plan_compare({ count: previous.entries.length })}
          </Button>
        ) : result?.kind === 'ready' && result.rows.length > 0 ? (
          <p className="text-muted-foreground">{m.collection_plan_select()}</p>
        ) : null}
        {!choices.length && previous && (
          <Button
            className="ui-control"
            type="button"
            variant="ghost"
            onClick={() => {
              if (storePlan(collectionId, null)) {
                setPrevious(undefined);
                setCompare(false);
                setStorageError(false);
              } else setStorageError(true);
            }}
          >
            {m.collection_plan_forget()}
          </Button>
        )}
        {storageError && <p role="alert">{m.library_export_save_failed()}</p>}
        {choices.length >= planLimit && <p>{m.collection_plan_limit()}</p>}
      </div>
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
            <ReadingChoices pageHref={pageHref} rows={result.rows} choices={choices} onChange={setChoices} />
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
