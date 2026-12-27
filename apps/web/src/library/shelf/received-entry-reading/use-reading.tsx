import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PanelRightOpenIcon } from 'lucide-react';
import { useLibraryPanes } from '../../workspace/panes';
import { ShelfSourceList } from './source-list';
import { Button } from '@rezics/ui/shadcn/button';
import { useNavigate } from '@tanstack/react-router';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { displayLibraryTitle } from '../../title';
import { PersonalShelfOrigin } from '../personal-shelf-origin';
import type { PersonalLibraryEntry } from '../entries-read';
import type { ShelfRow } from '../shelf-rows';
import {
  captureReceivedEntryVisit,
  receivedEntryObservation,
  receivedEntryVisitIsCurrent,
  type ReceivedEntryReadSource,
  type ReceivedEntryVisit,
} from './current';
import type { OpenShelfChapter } from '../shelf-return';
import { recordEdition, shelfEditionPeers } from './edition';
import { ReceivedEntryProgress } from './progress';
import { EntryChapters } from './chapters';
import { ReceivedEntryReader } from './view';

type Reading = { visit: ReceivedEntryVisit; row: ShelfRow };
type TriggerReference = { observation: string; element: HTMLButtonElement };

/** A local, one-row reading state that consumes the shelf's admitted page and original origin. */
export function useReceivedEntryReading(source: Omit<ReceivedEntryReadSource, 'origin'>) {
  const navigate = useNavigate();
  const workspace = useLibraryPanes('entry');
  const returnTarget = useRef<HTMLButtonElement | null>(null);
  const origin = useContext(PersonalShelfOrigin);
  const currentSource: ReceivedEntryReadSource = { ...source, origin };
  const latest = useRef(currentSource);
  latest.current = currentSource;
  const [hydrated, setHydrated] = useState(false);
  const [originChange, setOriginChange] = useState(0);
  const [reading, setReading] = useState<Reading | null>(null);
  const readingRef = useRef<Reading | null>(reading);
  readingRef.current = reading;
  const mounted = useRef(true);
  const retireFocus = useRef(false);
  const focusOrigin = useRef<{
    visit: ReceivedEntryVisit;
    element: HTMLButtonElement;
  } | null>(null);
  const triggerElements = useRef(new Map<string, TriggerReference>());
  const shelf = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const readerId = useId();
  const editionPeers = shelfEditionPeers(source.rows, source.locale);
  const editionOf = (entry: PersonalLibraryEntry) =>
    recordEdition(entry, source.locale, editionPeers.get(entry.subjectId));

  useEffect(() => setHydrated(true), []);
  useEffect(() => origin?.watch(() => setOriginChange((value) => value + 1)), [origin]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (readingRef.current) readingRef.current.visit.active = false;
    };
  }, []);

  const currentRow = (visit: ReceivedEntryVisit, candidate: ReceivedEntryReadSource) =>
    candidate.rows.find(
      (row) =>
        row.entry.subjectId === visit.subjectId &&
        row.entry.revision === visit.revision &&
        row.entry.incarnationId === visit.incarnationId &&
        (row.entry.subject?.id ?? null) === visit.associatedSubjectId &&
        receivedEntryObservation(row.entry) === visit.entryObservation,
    );
  const visitCurrent = (visit: ReceivedEntryVisit, candidate = latest.current) =>
    mounted.current && hydrated && receivedEntryVisitIsCurrent(visit, candidate) && !!currentRow(visit, candidate);
  const focusShelf = () => shelf.current?.focus();
  const retire = (focus = true) => {
    const active = readingRef.current;
    if (active) active.visit.active = false;
    readingRef.current = null;
    focusOrigin.current = null;
    setReading(null);
    if (focus) retireFocus.current = true;
  };

  // Clear private values in the same render that detects a stale source, before stale content can commit.
  if (reading && workspace?.active !== 'entry') retire(false);
  else if (reading && !visitCurrent(reading.visit, currentSource)) retire();

  const originTrigger = (visit: ReceivedEntryVisit, entry: PersonalLibraryEntry) => {
    const original = focusOrigin.current;
    if (
      original &&
      currentRow(original.visit, latest.current) &&
      original.element.isConnected &&
      !original.element.disabled
    )
      return original.element;
    const current = triggerElements.current.get(entry.subjectId);
    return current?.observation === visit.entryObservation && current.element.isConnected && !current.element.disabled
      ? current.element
      : undefined;
  };
  const close = () => {
    const active = readingRef.current;
    if (!active || !visitCurrent(active.visit)) {
      retire();
      return;
    }
    const target = originTrigger(active.visit, active.row.entry);
    active.visit.active = false;
    readingRef.current = null;
    focusOrigin.current = null;
    setReading(null);
    returnTarget.current = target ?? null;
    retireFocus.current = true;
  };

  useLayoutEffect(() => {
    if (!reading && workspace?.active === 'entry') workspace.inspect(null);
    if (retireFocus.current && !reading) {
      retireFocus.current = false;
      const target = returnTarget.current;
      returnTarget.current = null;
      if (target?.isConnected && !target.disabled && target.getClientRects().length) {
        target.focus({ preventScroll: true });
      } else focusShelf();
    }
  }, [reading, originChange, source.population, source.locale, workspace]);
  useLayoutEffect(() => {
    const active = readingRef.current;
    if (focusRequest > 0 && active && visitCurrent(active.visit)) heading.current?.focus();
  }, [focusRequest, reading]);

  const registerTrigger = (entry: PersonalLibraryEntry, element: HTMLButtonElement | null) => {
    const observation = receivedEntryObservation(entry);
    if (element) triggerElements.current.set(entry.subjectId, { observation, element });
    else if (triggerElements.current.get(entry.subjectId)?.observation === observation)
      triggerElements.current.delete(entry.subjectId);
  };

  const open = (row: ShelfRow, opener?: HTMLButtonElement) => {
    if (!workspace?.pane) return;
    const { entry } = row;
    const observation = receivedEntryObservation(entry);
    if (!latest.current.isCurrent()) return;
    const active = readingRef.current;
    if (
      active &&
      active.visit.subjectId === entry.subjectId &&
      active.visit.entryObservation === observation &&
      visitCurrent(active.visit)
    ) {
      heading.current?.focus();
      return;
    }
    const visit = captureReceivedEntryVisit(latest.current, row);
    if (!visit) return;
    if (active) active.visit.active = false;
    if (opener) focusOrigin.current = { visit, element: opener };
    workspace.inspect('entry');
    readingRef.current = { visit, row };
    setReading(readingRef.current);
    setFocusRequest((value) => value + 1);
  };
  const menu = (row: ShelfRow, opener: () => HTMLButtonElement | null) => {
    if (
      !hydrated ||
      !workspace?.pane ||
      !currentSource.isCurrent() ||
      !currentSource.population.some((entry) => entry.subjectId === row.entry.subjectId)
    )
      return null;
    const clue = editionOf(row.entry)?.actionClue;
    const heading = m.library_entry_reading_heading({}, { locale: currentSource.locale as Locale });
    return {
      type: 'item' as const,
      label: clue ? heading + ' · ' + clue : heading,
      onSelect() {
        const button = opener();
        if (button?.isConnected) open(row, button);
      },
    };
  };

  const trigger = (row: ShelfRow, placement: 'list' | 'cover' | 'table' = 'table') => {
    const entry = row.entry;
    const observation = receivedEntryObservation(entry);
    const position = currentSource.population.findIndex((received) => received.subjectId === entry.subjectId) + 1;
    if (!hydrated || !workspace?.pane || position < 1 || !currentSource.isCurrent()) return null;
    const title = entry.subject ? displayLibraryTitle(entry.subject.label, currentSource.locale).text : null;
    const titleText =
      editionOf(entry)?.name ?? title ?? m.library_subject_unavailable({}, { locale: currentSource.locale as Locale });
    const selected =
      !!reading &&
      reading.visit.subjectId === entry.subjectId &&
      reading.visit.entryObservation === observation &&
      visitCurrent(reading.visit, currentSource);
    const options = { locale: currentSource.locale as Locale };
    return (
      <Button
        ref={(element) => registerTrigger(entry, element)}
        type="button"
        variant={placement === 'table' ? 'link' : 'ghost'}
        size={placement === 'table' ? 'sm' : 'icon-sm'}
        title={m.library_entry_reading_heading({}, options)}
        className={
          placement === 'cover'
            ? 'ui-touch-target absolute! start-0 z-20 size-9 items-end justify-start rounded-none rounded-es-lg border-none bg-[radial-gradient(farthest-corner_at_20%_80%,#000a,transparent_76%)] ps-2 pb-1.5 text-white hover:bg-black/30 hover:text-white focus-visible:bg-black/50 bottom-0 @max-[88px]/cover-controls:hidden md:pointer-fine:opacity-0 md:pointer-fine:focus-visible:opacity-100 md:pointer-fine:in-[[data-slot=cover-card]:is(:hover,:focus-within)]:opacity-100'
            : placement === 'list'
              ? 'ui-touch-target relative z-20 text-muted-foreground'
              : 'ui-control-sm relative z-20 h-auto max-w-full px-1 text-xs whitespace-normal wrap-anywhere'
        }
        aria-label={m.library_entry_reading_open_named({ position, title: titleText }, options)}
        aria-controls={reading && selected ? readerId : undefined}
        aria-expanded={!!selected}
        data-received-entry-reading-trigger=""
        onClick={(event) => {
          event.stopPropagation();
          open(row, event.currentTarget);
        }}
      >
        {placement !== 'table' ? (
          <PanelRightOpenIcon aria-hidden className="size-4" />
        ) : selected ? (
          m.library_entry_reading_selected({}, options)
        ) : (
          m.library_entry_reading_open({}, options)
        )}
      </Button>
    );
  };

  const active = reading && visitCurrent(reading.visit, currentSource) ? reading : null;
  const activeRow = active ? currentRow(active.visit, currentSource) : undefined;
  const choose = (index: number) => {
    const next = latest.current.rows[index];
    if (!active || !next || !visitCurrent(active.visit)) return;
    open(next);
  };
  const openProgress = (visit: ReceivedEntryVisit, entry: PersonalLibraryEntry) => {
    if (!visitCurrent(visit) || !latest.current.progressAdmitted() || !entry.subject) return;
    visit.active = false;
    readingRef.current = null;
    setReading(null);
    focusOrigin.current = null;
    // Keep the exact existing row destination and query identity; browser history retains the shelf address.
    void navigate({ to: '/library/progress', search: { subjectId: entry.subject.id } });
  };

  // The Collection only names the subject. Eligibility and local row reconciliation stay on the shelf.
  const matched =
    workspace?.active === 'member' && workspace.summary && currentSource.isCurrent()
      ? currentSource.rows.find(({ entry }) => entry.subject?.id === workspace.summary?.subjectId)
      : null;
  const entry = matched && !matched.conflict && !matched.unknownIntent && !matched.unknownRemove ? matched.entry : null;
  const details =
    entry && workspace?.summary
      ? createPortal(
          <div className="min-w-0 space-y-2 text-sm">
            <p className="text-muted-foreground">
              {[entry.subject?.typeLabel, entry.stateLabel].filter(Boolean).join(' · ')}
            </p>
            {currentSource.progressAdmitted() && entry.activeProgressSession ? (
              <ReceivedEntryProgress progress={entry.activeProgressSession} locale={currentSource.locale} />
            ) : null}
          </div>,
          workspace.summary.element,
        )
      : null;
  return {
    shelf,
    editionPeers,
    trigger,
    menu,
    surface: (openChapter: OpenShelfChapter) =>
      active && activeRow && workspace?.pane ? (
        <>
          {workspace.rail
            ? createPortal(
                <ShelfSourceList
                  rows={currentSource.rows}
                  current={activeRow}
                  choose={choose}
                  locale={currentSource.locale}
                  peers={editionPeers}
                />,
                workspace.rail,
              )
            : null}
          {createPortal(
            <ReceivedEntryReader
              position={{ index: currentSource.rows.indexOf(activeRow), count: currentSource.rows.length, choose }}
              key={focusRequest}
              peers={editionPeers.get(activeRow.entry.subjectId)}
              chapters={
                <EntryChapters
                  row={activeRow}
                  locale={currentSource.locale as Locale}
                  isCurrent={() => visitCurrent(active.visit)}
                  openChapter={openChapter}
                />
              }
              id={readerId}
              headingRef={heading}
              row={activeRow}
              locale={currentSource.locale}
              isCurrent={() => visitCurrent(active.visit)}
              progressAdmitted={currentSource.progressAdmitted()}
              close={close}
              openProgress={() => openProgress(active.visit, active.row.entry)}
            />,
            workspace.pane,
          )}
        </>
      ) : (
        details
      ),
  };
}
