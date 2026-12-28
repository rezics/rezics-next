import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { readPhysicalPage } from './read';
import { CompareLocations } from './compare-locations';
import type { CopiesOrigin } from '../copies-page';
import { validCopiesLocation } from '../copies-query';
import { Checklist, Tally } from './checklist';
import { OpenObservations, SaveObservations } from './files';
import type { Suggestions } from './observation-file';
import { MoveReview } from './move-review';
import { MOVE_LIMIT, type Picked } from './move';
import { reconcile, WALK_PAGES, withEntries, type Mark, type Position, type Sheet } from './walk';

type Visit = Position & { location: string; review: boolean };

export default function ShelfWalk({
  origin,
  locations,
  onDone,
}: {
  origin: CopiesOrigin;
  locations: string[];
  onDone(checked: boolean): void;
}) {
  const { viewer, isCurrent } = origin;
  const locale = getLocale();
  const [text, setText] = useState('');
  const [visit, setVisit] = useState<Visit>();
  const [suggestions, setSuggestions] = useState<Suggestions>();
  const [sheet, setSheet] = useState<Sheet>();
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'forbidden'>('loading');
  const [picks, setPicks] = useState<Picked[]>([]);
  const [comparing, setComparing] = useState(false);
  const [moving, setMoving] = useState(false);
  const authorized = isCurrent('copy.get') && isCurrent('copy.update');
  const pick = useCallback(
    ({ id, revision, note, subject }: Picked) => {
      if (!isCurrent('copy.list') || !isCurrent('copy.get') || !isCurrent('copy.update')) return;
      setPicks((list) =>
        list.some((copy) => copy.id === id)
          ? list.filter((copy) => copy.id !== id)
          : list.length < MOVE_LIMIT
            ? [...list, { id, revision, note, subject }]
            : list,
      );
    },
    [isCurrent],
  );
  const checked = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    if (moving) return;
    const target = visit ? heading.current : field.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [visit, moving]);

  useEffect(() => {
    if (!visit || !viewer || !isCurrent('copy.list')) return;
    const controller = new AbortController();
    const active = () => !controller.signal.aborted && isCurrent('copy.list');
    void readPhysicalPage({ viewer, isCurrent }, controller.signal, visit.cursor, visit.location)
      .then((page) => {
        if (!active()) return;
        if (page === 'forbidden') {
          forbidden();
          return;
        }
        if (page === 'failed') {
          setState('failed');
          return;
        }
        if (visit.index === WALK_PAGES) setPicks([]);
        setSheet((old) => reconcile(old, visit, page));
        setState('ready');
      })
      .catch(() => {
        if (active()) setState('failed');
      });
    return () => controller.abort();
  }, [visit, viewer, isCurrent, locale]);

  const toggle = useCallback(
    (id: string, mark: Mark) => {
      if (!isCurrent('copy.list')) return;
      setSheet((current) => {
        if (!current) return current;
        const entries = new Map(current.pages[current.index]!.entries);
        const entry = entries.get(id);
        if (!entry) return current;
        entries.set(id, { ...entry, mark: entry.mark === mark ? undefined : mark });
        return withEntries(current, entries);
      });
    },
    [isCurrent],
  );

  function read(position: Visit) {
    if (!isCurrent('copy.list') || !validCopiesLocation(position.location) || !position.location.trim()) return;
    checked.current = true;
    setState('loading');
    setVisit({ ...position });
  }
  function start(location: string) {
    read({ location, cursor: undefined, index: 0, review: false });
  }
  function forbidden() {
    setComparing(false);
    setSheet(undefined);
    setSuggestions(undefined);
    setPicks([]);
    setState('forbidden');
  }
  function reset() {
    if (!isCurrent('copy.list')) return;
    setSheet(undefined);
    setPicks([]);
    setSuggestions(undefined);
    setText('');
    setVisit(undefined);
  }
  const invalid = text.length > 0 && !validCopiesLocation(text);
  return (
    <div className="max-w-4xl space-y-4 wrap-anywhere">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {!visit && (
          <Button
            variant="link"
            size="sm"
            className="ui-control-sm px-0"
            onClick={() => isCurrent('copy.list') && onDone(checked.current)}
          >
            <ArrowLeftIcon aria-hidden="true" />
            {m.library_copy_heading()}
          </Button>
        )}
        <PageHeading className="text-2xl sm:text-4xl">{m.library_walk_check()}</PageHeading>
      </header>
      {!visit ? (
        <>
          <p className="max-w-prose text-sm">{m.library_walk_scope()}</p>
          <OpenObservations origin={origin} file={suggestions} setFile={setSuggestions} start={start} />
          {!suggestions && (
            <>
              <form
                className="max-w-lg space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  start(text);
                }}
              >
                <label className="block space-y-1 text-sm font-medium">
                  {m.library_copy_location()}
                  <Input
                    ref={field}
                    autoComplete="off"
                    value={text}
                    aria-invalid={invalid}
                    onChange={(event) => setText(event.target.value)}
                  />
                </label>
                {invalid && <p role="alert">{m.library_copy_field_input_location_limit()}</p>}
                <Button className="ui-control" disabled={invalid || !text.trim()} type="submit">
                  {m.library_walk_start()}
                </Button>
              </form>
              {!!locations.length && (
                <section className="space-y-2">
                  <h2 className="text-sm text-muted-foreground">{m.library_walk_locations()}</h2>
                  <div className="flex flex-wrap gap-2">
                    {locations.map((location) => (
                      <Button
                        key={location}
                        className="ui-control h-auto max-w-full whitespace-pre-wrap text-start"
                        variant="outline"
                        onClick={() => start(location)}
                      >
                        <bdi className="min-w-0 wrap-anywhere">{location}</bdi>
                      </Button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
            <bdi className="whitespace-pre-wrap">{visit.location}</bdi>
            {visit.review && <> · {m.library_walk_paused()}</>}
          </h2>
          {state === 'loading' ? (
            <>
              <p role="status">{m.candidate_loading()}</p>
              {suggestions && (
                <Button variant="outline" className="ui-control" onClick={reset}>
                  {m.library_walk_end()}
                </Button>
              )}
            </>
          ) : state !== 'ready' || !sheet ? (
            <div className="space-y-3">
              <p role="alert">
                {state === 'forbidden' ? m.library_copy_inventory_forbidden() : m.library_scan_unavailable()}
              </p>
              {sheet && (
                <>
                  <Tally sheet={sheet} />
                  <p className="text-sm">{m.library_walk_kept()}</p>
                  <SaveObservations origin={origin} sheet={sheet} location={visit.location} />
                </>
              )}
              <div className="flex flex-wrap gap-2">
                {state === 'failed' && (
                  <Button className="ui-control" onClick={() => read(visit)}>
                    {m.subject_view_retry()}
                  </Button>
                )}
                {sheet && sheet.index !== visit.index && (
                  <Button
                    className="ui-control"
                    variant="outline"
                    onClick={() =>
                      read({ location: visit.location, index: sheet.index, cursor: sheet.cursor, review: true })
                    }
                  >
                    {m.library_walk_back()}
                  </Button>
                )}
                <Button className="ui-control" variant="link" onClick={reset}>
                  {m.library_walk_end()}
                </Button>
              </div>
            </div>
          ) : comparing && suggestions ? (
            <CompareLocations
              origin={origin}
              file={suggestions}
              forbidden={forbidden}
              close={() => {
                if (!isCurrent('copy.list')) return;
                setComparing(false);
                read(visit);
              }}
            />
          ) : moving && authorized ? (
            <MoveReview
              origin={origin}
              sheet={sheet}
              source={visit.location}
              picks={picks}
              close={(attempted) => {
                setMoving(false);
                if (attempted) {
                  setPicks([]);
                  // The same cursor can still be offered after the move. Recount later pages only on fresh reads.
                  setSheet({ ...sheet, through: 0 });
                  read({ location: visit.location, cursor: undefined, index: 0, review: true });
                }
              }}
            />
          ) : (
            <Checklist
              location={visit.location}
              suggestions={suggestions}
              compare={(current) => {
                if (!isCurrent('copy.list')) return;
                setSheet(current);
                setComparing(true);
              }}
              forget={() => {
                if (!isCurrent('copy.list')) return;
                setSuggestions(undefined);
                heading.current?.focus();
              }}
              picks={picks}
              pick={authorized ? pick : null}
              clear={() => setPicks([])}
              prepare={(current) => {
                setSheet(current);
                setMoving(true);
              }}
              origin={origin}
              sheet={sheet}
              review={visit.review}
              toggle={toggle}
              move={(current, position, review) => {
                if (!isCurrent('copy.list')) return;
                setSheet(current);
                read({ location: visit.location, ...position, review });
              }}
              reset={reset}
            />
          )}
        </>
      )}
    </div>
  );
}
