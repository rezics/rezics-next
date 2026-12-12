import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { subjectHref } from '../../../subject/load-subject';
import type { Subject } from '../../../subject/types';
import type { RelationDefinition } from '../../../subject/relations';
import type { Reader } from '../../../subject/reader';
import { m } from '../../../paraglide/messages.js';
import { pageText, PlainLink, type PageLink } from '../../pages/shared';
import { WorkReadingProvider, useWorkReading, type WorkReadingPort } from '../work-reading-port';
import type { ProfileRelationWindow } from '../../pages/views';
import {
  mangaRelationGroup,
  mangaRelationLabel,
  mangaReaderPreferences,
  mangaReaderRetired,
  mangaReaderRows,
  mangaReaderWindowScope,
  mangaReaderWindowStatus,
  type MangaReaderObservation,
  type MangaReaderRow,
  type MangaWindowStatus,
} from './model';
import { formatCount } from '../../count';
import { originalLanguage } from '../../../subject/language';
import { MangaOccurrenceEvidence, type MangaPropertyLabels } from './evidence';
import {
  mangaOccurrenceKey,
  mangaOccurrenceFromFragment,
  mangaRestartAddress,
  mangaSelectedAddress,
  mangaWindowAddress,
} from './navigation';
import { VolumeContents } from '../../../books/reader/volume-contents';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';

const textLink = cn(
  buttonVariants({ variant: 'link' }),
  'h-auto min-h-7 max-w-full justify-start whitespace-normal py-1 text-start [overflow-wrap:anywhere]',
  'underline',
);
const compactWrap = 'h-auto min-h-6 max-w-full justify-start whitespace-normal text-start [overflow-wrap:anywhere]';

function options(locale: string) {
  return { locale: locale as never };
}

function statusText(status: Exclude<MangaWindowStatus, 'populated'>, locale: string) {
  const o = options(locale);
  switch (status) {
    case 'unsupported':
      return m.manga_reader_window_unsupported({}, o);
    case 'withheld':
      return m.manga_reader_window_withheld({}, o);
    case 'unavailable':
      return m.manga_reader_window_unavailable({}, o);
    case 'empty-exhausted':
      return m.manga_reader_window_empty({}, o);
    case 'empty-continued':
      return m.manga_reader_window_empty_more({}, o);
  }
}

function rowType(row: MangaReaderRow, locale: string) {
  const o = options(locale);
  if (row.type === 'schema:PublicationVolume') return m.manga_reader_volume({}, o);
  if (row.type === 'schema:ComicSeries') return m.manga_reader_series({}, o);
  return null;
}

export function MangaReader({
  subject,
  locale,
  view,
  windows,
  definitions,
  reader,
  observation,
  recoveryHref,
  currentHref,
  propertyLabels,
  link = PlainLink,
  reading,
}: {
  subject: Subject;
  locale: string;
  view: string;
  windows: readonly ProfileRelationWindow[];
  definitions: Record<string, RelationDefinition>;
  reader: Reader;
  observation: MangaReaderObservation;
  recoveryHref: string;
  currentHref?: string | undefined;
  propertyLabels?: MangaPropertyLabels | undefined;
  link?: PageLink;
  reading?: WorkReadingPort;
}) {
  const currentObservation = { ...observation, reader: mangaReaderPreferences(reader) };
  const captured = useRef<MangaReaderObservation | null>(currentObservation);
  const retiredVisit = useRef(false);
  const [selected, select] = useState<string | null>(null);
  const [openVolume, setOpenVolume] = useState<string>();
  const [, refreshLifetime] = useReducer((version: number) => version + 1, 0);
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef<EventTarget | null>(null);
  if (captured.current && mangaReaderRetired(captured.current, currentObservation)) {
    retiredVisit.current = true;
    captured.current = null;
  } else if (captured.current?.reader === undefined && !retiredVisit.current) {
    // Bind once, including actual default-valued preferences, before comparing later observations.
    captured.current = currentObservation;
  }
  const retired = retiredVisit.current;
  useEffect(() => {
    const retire = () => {
      if (retiredVisit.current) return;
      retiredVisit.current = true;
      captured.current = null;
      refreshLifetime();
    };
    const restore = () => {
      if (retiredVisit.current) refreshLifetime();
    };
    window.addEventListener('pagehide', retire);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', retire);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  const o = options(locale);
  const current = retired ? [] : mangaReaderWindowScope(windows, definitions, view);
  const groups = current.map((window) => {
    const status = mangaReaderWindowStatus([window], definitions, reader, subject.id);
    const rows = status === 'populated' ? mangaReaderRows([window], definitions, locale, reader, subject) : [];
    const readable = status === 'populated' || status === 'empty-continued' || status === 'empty-exhausted';
    return {
      node: window.node,
      kind: mangaRelationGroup(window, definitions)!,
      relation: mangaRelationLabel(window, definitions),
      status,
      rows,
      next: readable ? window.next : undefined,
      // A total must not reveal a row concealed by this reader's preferences.
      count: readable && rows.length === window.rows.length ? formatCount(window.count, locale) : '',
      pending: readable && window.caughtUp === false,
    };
  });
  const state = groups.every(({ status }) => status === groups[0]?.status)
    ? (groups[0]?.status ?? 'unsupported')
    : 'mixed';
  const rows = groups.flatMap((group) => group.rows);
  const originHandled = useRef(false);
  const rowControls = useRef(new Map<string, HTMLButtonElement>());
  const [missingOrigin, setMissingOrigin] = useState(false);
  const active = rows.find((row) => row.key === selected);
  useLayoutEffect(() => {
    if (!retired && (!selected || active)) return;
    if (selected) select(null);
    const target = focused.current;
    focused.current = null;
    // Removed evidence cannot retain selection or steal focus from another control.
    if (
      target instanceof Element &&
      target.closest('[data-selected="true"]') &&
      !target.isConnected &&
      document.activeElement === document.body
    )
      heading.current?.focus();
  }, [retired, selected, active]);
  useLayoutEffect(() => {
    if (retired || originHandled.current) return;
    const fragment = new URL(currentHref ?? recoveryHref, 'https://rezics.invalid').hash;
    const occurrence = mangaOccurrenceFromFragment(fragment);
    if (!occurrence) {
      originHandled.current = true;
      return;
    }
    const key = mangaOccurrenceKey(occurrence);
    const row = rows.find((candidate) => candidate.key === key);
    // Safe defaults may conceal a pending return. Resolve it against the first actual disclosure.
    if (!row && currentObservation.reader === undefined) return;
    originHandled.current = true;
    if (row) select(key);
    else setMissingOrigin(true);
    // Only an explicit occurrence return may move focus, and only while focus is still unclaimed.
    if (document.activeElement === document.body) {
      if (row) rowControls.current.get(key)?.focus();
      else heading.current?.focus();
    }
  }, [retired, currentHref, recoveryHref, rows, currentObservation.reader]);
  useEffect(() => {
    if (!retired) return;
    rowControls.current.clear();
  }, [retired]);
  const restart = mangaRestartAddress(recoveryHref);
  const canRestart = new URL(recoveryHref, 'https://rezics.invalid').searchParams.has('cursor');
  const sectionName = (kind: 'contents' | 'editions') =>
    kind === 'contents' ? m.manga_reader_parts({}, o) : m.manga_reader_editions({}, o);
  const headingText = view === 'contents' || view === 'editions' ? sectionName(view) : m.manga_reader_title({}, o);
  const title = pageText(subject.labels, locale, originalLanguage(subject));
  const Link = link;
  const port = useWorkReading(reading);
  const selectedAddress = (row: MangaReaderRow) => mangaSelectedAddress(recoveryHref, row.occurrence);
  const selectedReturn = active ? selectedAddress(active) : recoveryHref;
  const EvidenceLink = useMemo<PageLink>(
    () =>
      function OccurrenceLink(props) {
        return <Link {...props} href={withSubjectVisitReturn(props.href, selectedReturn, locale)} />;
      },
    [Link, locale, selectedReturn],
  );
  return (
    <WorkReadingProvider port={port}>
      <section
        id="manga-reader"
        data-slot="manga-reader"
        data-state={retired ? 'stale' : state}
        aria-labelledby="manga-reader-title"
        className={`${port.sectionClass} min-w-0 space-y-5`}
        onFocusCapture={(event) => {
          focused.current = event.target;
        }}
      >
        <h2
          ref={heading}
          id="manga-reader-title"
          tabIndex={-1}
          className="text-xl leading-snug font-semibold tracking-tight sm:text-2xl"
        >
          {headingText}
        </h2>
        {retired ? (
          <div role="status" className="space-y-2 text-sm text-muted-foreground">
            <p>{m.manga_reader_stale({}, o)}</p>
            <a className={textLink} href={recoveryHref}>
              {m.manga_reader_recover({}, o)}
            </a>
            {canRestart && (
              <a className={textLink} href={restart}>
                {m.manga_reader_restart({}, o)}
              </a>
            )}
          </div>
        ) : (
          <>
            {missingOrigin ? (
              <div role="status" className="space-y-1 text-sm text-muted-foreground">
                <p>{m.manga_reader_origin_missing({}, o)}</p>
                <a className={textLink} href={restart}>
                  {m.manga_reader_restart({}, o)}
                </a>
              </div>
            ) : null}
            <p className="sr-only" role="status" aria-live="polite">
              {active ? m.manga_reader_selected({ label: active.label || m.subject_value_unlabelled({}, o) }, o) : ''}
            </p>
            {!groups.length && (
              <p role="status" className="text-sm text-muted-foreground">
                {statusText('unsupported', locale)}
              </p>
            )}
            {groups.map((group) => {
              const label = group.relation || sectionName(group.kind);
              const unavailable = group.status === 'unavailable';
              return (
                <section key={group.node} className="min-w-0 space-y-2">
                  <h3
                    className={cn(
                      'text-base font-medium [overflow-wrap:anywhere]',
                      label === headingText && !group.count && 'sr-only',
                    )}
                  >
                    {label}
                    {group.count && (
                      <span className="ms-2 text-sm font-normal text-muted-foreground"> {group.count}</span>
                    )}
                  </h3>
                  {group.pending && (
                    <p role="status" className="text-sm text-muted-foreground">
                      {m.work_parts_pending({}, o)}
                    </p>
                  )}
                  {group.status !== 'populated' && (
                    <p role="status" className="text-sm text-muted-foreground">
                      {statusText(group.status, locale)}
                    </p>
                  )}
                  {unavailable && (
                    <div className="flex flex-wrap gap-x-4">
                      <a href={recoveryHref} className={textLink}>
                        {m.manga_reader_retry({}, o)}
                      </a>
                      {canRestart && (
                        <a href={restart} className={textLink}>
                          {m.manga_reader_restart({}, o)}
                        </a>
                      )}
                    </div>
                  )}
                  {!!group.rows.length && (
                    <ul className="min-w-0 divide-y divide-border">
                      {group.rows.map((row, index) => {
                        const label = row.label || m.subject_value_unlabelled({}, o);
                        const type = rowType(row, locale);
                        const selectedRow = row.key === selected;
                        return (
                          <li
                            key={row.key}
                            data-statement-id={row.statementId}
                            data-node={row.node}
                            data-selected={selectedRow ? 'true' : undefined}
                            className="min-w-0 space-y-3 py-3"
                          >
                            <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                              <Link
                                href={withSubjectVisitReturn(
                                  subjectHref({ id: row.id, label: row.label }, locale).href,
                                  selectedAddress(row),
                                  locale,
                                )}
                                lang={row.labelLanguage}
                                className="inline-flex min-h-9 items-center font-semibold underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
                              >
                                <span id={`manga-label-${group.node}-${index}`}>{label}</span>
                              </Link>
                              <Button
                                ref={(element) => {
                                  if (element) rowControls.current.set(row.key, element);
                                  else rowControls.current.delete(row.key);
                                }}
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-expanded={selectedRow}
                                aria-describedby={`manga-label-${group.node}-${index}`}
                                className={cn(compactWrap, 'pointer-coarse:min-h-11 sm:justify-self-end')}
                                onClick={() => {
                                  if (retiredVisit.current) return;
                                  originHandled.current = true;
                                  select(selectedRow ? null : row.key);
                                  setMissingOrigin(false);
                                }}
                              >
                                {selectedRow ? m.manga_reader_close_inspection({}, o) : m.manga_reader_inspect({}, o)}
                              </Button>
                            </div>
                            {(type || row.notes.length > 0) && (
                              <ul className="min-w-0 space-y-1 border-s-2 border-border ps-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                                {type ? <li>{type}</li> : null}
                                {row.notes.map((note, i) => (
                                  <li key={i} className="[overflow-wrap:anywhere]">
                                    {note}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {view === 'contents' &&
                              subject.type === 'schema:ComicSeries' &&
                              row.type === 'schema:PublicationVolume' &&
                              row.direction === 'inverse' && (
                                <VolumeContents
                                  subjectId={row.id}
                                  locale={locale}
                                  workReturn={selectedAddress(row)}
                                  open={openVolume === row.key}
                                  onOpenChange={(open) =>
                                    setOpenVolume((current) =>
                                      open ? row.key : current === row.key ? undefined : current,
                                    )
                                  }
                                />
                              )}
                            {selectedRow ? (
                              <MangaOccurrenceEvidence
                                row={row}
                                locale={locale}
                                definitions={definitions}
                                propertyLabels={propertyLabels}
                                link={EvidenceLink}
                                subjectTitle={title}
                              />
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {view !== 'overview' && group.next && (
                    <Link
                      className={textLink}
                      href={mangaWindowAddress(
                        { id: subject.id, label: title.text },
                        locale,
                        group.kind,
                        observation.realm,
                        { node: group.node, cursor: group.next },
                      )}
                    >
                      {m.manga_reader_next({}, o)}
                    </Link>
                  )}
                </section>
              );
            })}
            {view === 'overview' &&
              (['contents', 'editions'] as const).map(
                (kind) =>
                  groups.some(
                    (group) =>
                      group.kind === kind && (group.status === 'populated' || group.status === 'empty-continued'),
                  ) && (
                    <Link
                      key={kind}
                      className={textLink}
                      href={mangaWindowAddress({ id: subject.id, label: title.text }, locale, kind, observation.realm)}
                    >
                      {kind === 'contents' ? m.manga_reader_open_contents({}, o) : m.manga_reader_open_editions({}, o)}
                    </Link>
                  ),
              )}
          </>
        )}
      </section>
    </WorkReadingProvider>
  );
}
