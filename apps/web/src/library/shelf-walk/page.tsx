import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { readCopiesCurrent } from '../copies-actions';
import { matchesCopiesRead } from '../copies-current-match';
import type { CopiesOrigin } from '../copies-page';
import { copiesAddress, validCopiesLocation } from '../copies-query';
import { Checklist, Tally } from './checklist';
import { reconcile, withEntries, type Position, type Sheet } from './walk';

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
  const [sheet, setSheet] = useState<Sheet>();
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'forbidden'>('loading');
  const checked = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const target = visit ? heading.current : field.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [visit]);

  useEffect(() => {
    if (!visit || !viewer || !isCurrent('copy.list')) return;
    const controller = new AbortController();
    const active = () => !controller.signal.aborted && isCurrent('copy.list');
    const data = { location: visit.location, kind: 'physical', status: 'owned', cursor: visit.cursor };
    const address = copiesAddress(data, locale);
    if (address.issue) {
      setState('failed');
      return;
    }
    void readCopiesCurrent({ data, signal: controller.signal })
      .then((value) => {
        if (!active()) return;
        if (!matchesCopiesRead(value, viewer, address) || value.page.inventoryState) {
          if (value.page?.inventoryState === 'forbidden') {
            setSheet(undefined);
            setState('forbidden');
          } else setState('failed');
          return;
        }
        setSheet((old) => reconcile(old, visit, value.page));
        setState('ready');
      })
      .catch(() => {
        if (active()) setState('failed');
      });
    return () => controller.abort();
  }, [visit, viewer, isCurrent, locale]);

  function read(position: Visit) {
    if (!isCurrent('copy.list') || !validCopiesLocation(position.location) || !position.location.trim()) return;
    checked.current = true;
    setState('loading');
    setVisit({ ...position });
  }
  function start(location: string) {
    read({ location, cursor: undefined, index: 0, review: false });
  }
  function reset() {
    if (!isCurrent('copy.list')) return;
    setSheet(undefined);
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
      ) : (
        <>
          <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
            <bdi className="whitespace-pre-wrap">{visit.location}</bdi>
            {visit.review && <> · {m.library_walk_paused()}</>}
          </h2>
          {state === 'loading' ? (
            <p role="status">{m.candidate_loading()}</p>
          ) : state !== 'ready' || !sheet ? (
            <div className="space-y-3">
              <p role="alert">
                {state === 'forbidden' ? m.library_copy_inventory_forbidden() : m.library_scan_unavailable()}
              </p>
              {sheet && (
                <>
                  <Tally sheet={sheet} />
                  <p className="text-sm">{m.library_walk_kept()}</p>
                </>
              )}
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
          ) : (
            <Checklist
              origin={origin}
              sheet={sheet}
              review={visit.review}
              toggle={(id, mark) => {
                if (!isCurrent('copy.list')) return;
                const entries = new Map(sheet.pages[sheet.index]!.entries);
                const entry = entries.get(id)!;
                entries.set(id, { ...entry, mark: entry.mark === mark ? undefined : mark });
                setSheet(withEntries(sheet, entries));
              }}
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
