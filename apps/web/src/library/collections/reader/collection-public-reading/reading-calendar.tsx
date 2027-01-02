import { VisitedPageNavigation } from '../../../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../../../search/visited-pages';
import { MyChallenges } from './reading-challenges';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { CalendarDays } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { ReadingChoices } from './reading-choices';
import { SavedReadings } from './saved-readings';
import { ReadingReview } from './reading-review';
import { useGuideShelf, useShelfRevision, useShelfVisit } from './use-reading-shelf';
import { saveCalendar } from './reading-shelf';
import { shelfLabels } from './reading-shelf-labels';
import { savedPlan, planLimit, type Deadline, type SavedPlan } from './reading-plan';
import { calendarDayText } from '../../../calendar-day-field';
import { readGuideCalendar } from './guide-start-query';

type Visit = { readingFrom: string; pages: CursorPage[] };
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
  const owner = useGuideShelf(true);
  const revision = useShelfRevision();
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (savedOnly) setAvailable(!!(savedPlan(owner, collectionId) || (owner && savedPlan(null, collectionId))));
  }, [collectionId, savedOnly, owner, revision]);
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  if (savedOnly && !available && !open) return null;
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
          if (!next && savedOnly)
            setAvailable(!!(savedPlan(owner, collectionId) || (owner && savedPlan(null, collectionId))));
        }}
        title={m.collection_lists_agenda_title()}
        description={m.collection_lists_agenda_scope()}
        closeLabel={m.library_entry_reading_close()}
        finalFocus={() => opener.current ?? false}
      >
        {open && (
          <Dates
            key={JSON.stringify([owner, collectionId])}
            owner={owner}
            collectionId={collectionId}
            pageHref={pageHref}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function Dates({ collectionId, pageHref, owner }: { collectionId: string; pageHref: string; owner: string | null }) {
  const revision = useShelfRevision();
  const signal = useShelfVisit(owner);
  const [device, setDevice] = useState<SavedPlan>();
  const [previous, setPrevious] = useState(() => savedPlan(owner, collectionId));
  const [compare, setCompare] = useState<SavedPlan>();
  const [choices, setChoices] = useState<Deadline[]>([]);
  const [review, setReview] = useState(false);
  useEffect(() => {
    if (review || choices.length) return;
    setPrevious(savedPlan(owner, collectionId));
    setDevice(owner ? savedPlan(null, collectionId) : undefined);
    setCompare(undefined);
  }, [owner, revision, collectionId, review, choices.length]);
  const [storageError, setStorageError] = useState(false);
  const [visit, setVisit] = useState<Visit>(() => ({
    readingFrom: calendarDayText(new Date()),
    pages: firstCursorPage(),
  }));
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
    readGuideCalendar({
      data: { collectionId, readingFrom: visit.readingFrom, cursor: visit.pages.at(-1)?.cursor ?? null },
      signal: request.signal,
    }).then(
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
  const restart = () => load({ ...visit, pages: firstCursorPage() });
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
        owner={owner}
        compare={compare}
        previous={previous}
        onSaved={setPrevious}
      />
    );
  return (
    <div className="min-w-0 space-y-3 text-sm" data-reading-calendar>
      <MyChallenges collectionId={collectionId} />
      <SavedReadings collectionId={collectionId} />
      {owner && device && !choices.length && (
        <Button
          variant="outline"
          type="button"
          className="ui-control h-auto max-w-full whitespace-normal"
          onClick={() => {
            setCompare(device);
            setChoices(device.entries);
            setReview(true);
          }}
        >
          {shelfLabels().localPlan} ({device.entries.length})
        </Button>
      )}
      <form
        method="post"
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          load({ readingFrom: day, pages: firstCursorPage() });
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
            className="ui-control h-auto max-w-full whitespace-normal"
            type="button"
            onClick={() => {
              setCompare(previous);
              setChoices(previous.entries);
              setReview(true);
            }}
          >
            {owner && m.publishing_myself() + ' · '}
            {m.collection_plan_compare({ count: previous.entries.length })}
          </Button>
        ) : result?.kind === 'ready' && result.rows.length > 0 ? (
          <p className="text-muted-foreground">{m.collection_plan_select()}</p>
        ) : null}
        {!choices.length && previous && (
          <Button
            className="ui-control h-auto max-w-full whitespace-normal"
            type="button"
            variant="ghost"
            onClick={async () => {
              if (await saveCalendar(owner, collectionId, previous, null, signal())) {
                setPrevious(undefined);
                setCompare(undefined);
                setStorageError(false);
              } else setStorageError(true);
            }}
          >
            {owner && m.publishing_myself() + ' · '}
            {m.collection_plan_forget()}
          </Button>
        )}
        {storageError && <p role="alert">{owner ? shelfLabels().failed : m.library_export_save_failed()}</p>}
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
      {day === visit.readingFrom &&
        (result?.kind === 'ready' ? (
          <VisitedPageNavigation
            section={m.collection_lists_agenda_title()}
            {...cursorPageNavigation(visit.pages, next, (pages) => load({ ...visit, pages }))}
          />
        ) : visit.pages.at(-1)?.cursor || result?.kind === 'stale' ? (
          <Button type="button" className="ui-control" variant="ghost" onClick={restart}>
            {m.library_collections_first_page()}
          </Button>
        ) : null)}
    </div>
  );
}
