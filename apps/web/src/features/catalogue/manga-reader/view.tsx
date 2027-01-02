import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Cover } from '@rezics/ui/cover';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { coverSrc } from '../../../media/cover-src';
import { SubjectListPreview } from '../../pages/subject-list-preview';
import { subjectHref } from '../../../subject/load-subject';
import type { Related, Subject } from '../../../subject/read-contract';
import type { RelationDefinition } from '../../../subject/relations';
import type { Reader } from '../../../subject/reader';
import { m } from '../../../paraglide/messages.js';
import { bestRank, pageText, PlainLink, spoilerLevel, type PageLink } from '../../pages/shared';
import { WorkReadingProvider, useWorkReading, type WorkReadingPort } from '../work-reading-port';
import type { ProfileRelationWindow } from '../../pages/profile-relation-windows';
import {
  volumeShelf,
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
import { useNativeContents } from '../../../books/reader/native-contents';
import { contextHref } from '../../pages/context-navigation';
import type { Locale } from '../../../paraglide/runtime.js';
import { MangaContinuation } from './continuation';
import { VolumeTile } from './volume-tile';
import { VolumeContents } from '../../../books/reader/volume-contents';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';

const textLink = cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start text-start', 'underline');
const previewLimit = 4;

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

function MangaRows({
  preview,
  shelf,
  native,
  initial,
  subject,
  definitions,
  locale,
  reader,
  originKey,
  children,
  empty,
  next,
}: {
  preview: string | undefined;
  shelf: boolean;
  native: ProfileRelationWindow | undefined;
  initial: MangaReaderRow[];
  subject: Subject;
  definitions: Record<string, RelationDefinition>;
  locale: string;
  reader: Reader;
  originKey: string | undefined;
  children: (row: MangaReaderRow, index: number, cursor?: string) => ReactNode;
  empty: ReactNode;
  next: ReactNode;
}) {
  const { rows, footer, inline, listId, exhausted } = useNativeContents({
    native,
    rows: initial,
    locale,
    revealIndex: initial.findIndex((row) => row.key === originKey),
    project(page) {
      const status = mangaReaderWindowStatus([page], definitions, reader, subject.id);
      if (status === 'empty-continued' || status === 'empty-exhausted') return [];
      return status === 'populated' ? mangaReaderRows([page], definitions, locale, reader, subject) : undefined;
    },
  });
  const list = (visible: number) => (
    <ul
      id={listId}
      className={
        shelf
          ? 'grid min-w-0 grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4 sm:gap-x-8 lg:gap-x-10'
          : 'min-w-0 divide-y divide-border/70'
      }
    >
      {rows.slice(0, visible).map(({ row, cursor }, index) => children(row, index, cursor))}
    </ul>
  );
  const reveal = rows.findIndex(({ row }) => row.key === originKey) >= previewLimit;
  return (
    <>
      {!rows.length ? (
        exhausted ? (
          <p role="status" className="text-sm text-muted-foreground">
            {statusText('empty-exhausted', locale)}
          </p>
        ) : (
          empty
        )
      ) : preview ? (
        <SubjectListPreview
          key={String(reveal)}
          locale={locale}
          label={preview}
          count={rows.length}
          limit={previewLimit}
          initiallyExpanded={reveal}
          fullHref={undefined}
        >
          {list}
        </SubjectListPreview>
      ) : (
        list(rows.length)
      )}
      {footer}
      {!inline && next}
    </>
  );
}

export function MangaReader({
  subject,
  related,
  locale,
  view,
  windows,
  definitions,
  reader,
  observation,
  recoveryHref,
  currentHref,
  returnSeries,
  propertyLabels,
  link = PlainLink,
  reading,
}: {
  subject: Subject;
  related?: Related | undefined;
  locale: string;
  view: string;
  windows: readonly ProfileRelationWindow[];
  definitions: Record<string, RelationDefinition>;
  reader: Reader;
  observation: MangaReaderObservation;
  recoveryHref: string;
  currentHref?: string | undefined;
  returnSeries?: string | undefined;
  propertyLabels?: MangaPropertyLabels | undefined;
  link?: PageLink;
  reading?: WorkReadingPort;
}) {
  const currentObservation = { ...observation, reader: mangaReaderPreferences(reader) };
  const captured = useRef<MangaReaderObservation | null>(currentObservation);
  const retiredVisit = useRef(false);
  const [selected, select] = useState<string | null>(null);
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
      native: view === 'contents' && readable ? window : undefined,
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
  // A terminal empty relation needs no separate section on a populated overview.
  const visibleGroups =
    (view === 'overview' && related) || (view === 'contents' && groups.some((group) => group.rows.length))
      ? groups.filter((group) => group.pending || group.status !== 'empty-exhausted')
      : groups;
  const state = groups.every(({ status }) => status === groups[0]?.status)
    ? (groups[0]?.status ?? 'unsupported')
    : 'mixed';
  const rows = groups.flatMap((group) => group.rows);
  const origin = mangaOccurrenceFromFragment(new URL(currentHref ?? recoveryHref, 'https://rezics.invalid').hash);
  const originKey = origin && mangaOccurrenceKey(origin);
  const originHandled = useRef(false);
  const rowControls = useRef(new Map<string, HTMLElement>());
  const [missingOrigin, setMissingOrigin] = useState(false);
  const active = rows.find((row) => row.key === selected);
  useLayoutEffect(() => {
    if (!retired && (!selected || rowControls.current.has(selected))) return;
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
    if (!originKey) {
      originHandled.current = true;
      return;
    }
    const key = originKey;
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
  }, [retired, originKey, rows, currentObservation.reader]);
  useEffect(() => {
    if (!retired) return;
    rowControls.current.clear();
  }, [retired]);
  const restart = mangaRestartAddress(recoveryHref);
  const canRestart = new URL(recoveryHref, 'https://rezics.invalid').searchParams.has('cursor');
  const sectionName = (kind: 'contents' | 'editions') =>
    kind === 'contents' ? m.manga_reader_parts({}, o) : m.manga_reader_editions({}, o);
  const only = visibleGroups.length === 1 ? visibleGroups[0] : undefined;
  const volumes = only && volumeShelf(only.rows);
  // A volume can name its parent in its own statements without a separate forward list.
  // A provided membership window, including withholding, is authoritative for that list.
  const parents =
    view === 'overview' &&
    !retired &&
    subject.type === 'schema:PublicationVolume' &&
    related &&
    propertyLabels?.['wdt:P179'] &&
    !current.some((window) => window.property === 'wdt:P179' && window.direction === 'forward')
      ? bestRank(subject.statements['wdt:P179'] ?? []).flatMap((statement) => {
          const target = statement.value.type === 'value' && statement.value.content;
          if (
            typeof target !== 'string' ||
            statement.property.id !== 'wdt:P179' ||
            statement.property.data_type !== 'wikibase-item' ||
            statement.rank === 'deprecated' ||
            spoilerLevel(statement) > reader.spoilerLevel ||
            !Object.hasOwn(related, target)
          )
            return [];
          const parent = related[target];
          if (!parent || parent.type !== 'schema:ComicSeries' || (parent.redirect ?? target) === returnSeries)
            return [];
          const label = pageText(parent.labels, locale);
          return label.text ? [{ key: statement.id, id: parent.redirect ?? target, label }] : [];
        })
      : [];
  const headingText =
    parents.length && !visibleGroups.length
      ? m.manga_reader_series({}, o)
      : view === 'contents' || view === 'editions'
        ? sectionName(view)
        : volumes
          ? m.book_contents_published_volumes({}, o)
          : only?.relation || m.manga_reader_title({}, o);
  const title = pageText(subject.labels, locale, originalLanguage(subject));
  const Link = link;
  const port = useWorkReading(reading);
  const selectedAddress = (row: MangaReaderRow, cursor?: string) => {
    if (!cursor) return mangaSelectedAddress(recoveryHref, row.occurrence);
    const url = new URL(recoveryHref, 'https://rezics.invalid');
    url.searchParams.set('node', row.node);
    url.searchParams.set('cursor', cursor);
    return mangaSelectedAddress(`${url.pathname}${url.search}`, row.occurrence);
  };
  const continuation =
    view === 'overview' &&
    !retired &&
    related &&
    propertyLabels?.['rezics:chapter'] &&
    observation.context === subject.context ? (
      <MangaContinuation
        subject={subject}
        label={title.text}
        rows={rows}
        related={propertyLabels['rezics:crossMediaCounterpart'] ? related : {}}
        scope={{
          release: subject.release,
          locale: locale as Locale,
          context: subject.context,
          realm: observation.realm,
          spoiler: reader.spoilerLevel,
        }}
        link={Link}
      />
    ) : null;
  if (view === 'overview' && related && !retired && !originKey && !visibleGroups.length && !parents.length)
    return continuation;
  return (
    <WorkReadingProvider port={port}>
      {continuation}
      <section
        id="manga-reader"
        data-slot="manga-reader"
        data-state={retired ? 'stale' : state}
        aria-labelledby="manga-reader-title"
        className={port.sectionClass}
        onFocusCapture={(event) => {
          focused.current = event.target;
        }}
      >
        <h2
          ref={heading}
          id="manga-reader-title"
          tabIndex={-1}
          className={
            view === 'contents' && !retired
              ? 'sr-only focus:not-sr-only'
              : 'scroll-mt-32 text-2xl leading-snug font-semibold tracking-tight [overflow-wrap:anywhere]'
          }
        >
          {headingText}
          {view === 'overview' && only?.count && (
            <span className="ms-3 text-sm font-normal tracking-normal text-muted-foreground tabular-nums">
              {only.count}
            </span>
          )}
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
            {parents.length > 0 && (
              <div className="space-y-1">
                {visibleGroups.length > 0 && (
                  <h3 className="text-sm text-muted-foreground">{m.manga_reader_series({}, o)}</h3>
                )}
                <SubjectListPreview
                  locale={locale}
                  label={m.manga_reader_series({}, o)}
                  count={parents.length}
                  limit={3}
                  fullHref={undefined}
                >
                  {(visible) => (
                    <ul className="min-w-0 divide-y divide-border/70">
                      {parents.slice(0, visible).map(({ id, key, label }) => (
                        <li key={key}>
                          <Link
                            href={withSubjectVisitReturn(
                              subjectHref({ id, label: label.text }, locale).href,
                              recoveryHref,
                              locale,
                            )}
                            className="ui-touch-target inline-flex items-center gap-2 font-medium text-primary underline-offset-4 hover:underline"
                          >
                            <bdi lang={label.lang}>{label.text}</bdi>
                            <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </SubjectListPreview>
              </div>
            )}
            {!groups.length && !parents.length && (
              <p role="status" className="text-sm text-muted-foreground">
                {statusText('unsupported', locale)}
              </p>
            )}
            {visibleGroups.map((group) => {
              const label = group.relation || sectionName(group.kind);
              const shelf = view === 'overview' && subject.type === 'schema:ComicSeries' && volumeShelf(group.rows);
              const unavailable = group.status === 'unavailable';
              return (
                <section key={group.node} className="min-w-0 space-y-2">
                  <h3
                    data-volume-heading={shelf && !only ? '' : undefined}
                    tabIndex={shelf && !only ? -1 : undefined}
                    className={cn(
                      'scroll-mt-32 text-base font-medium [overflow-wrap:anywhere]',
                      ((label === headingText && !group.count) ||
                        ((view === 'contents' || view === 'overview') && only)) &&
                        'sr-only',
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
                  <MangaRows
                    shelf={shelf}
                    preview={view === 'overview' && !shelf ? label : undefined}
                    native={group.native}
                    initial={group.rows}
                    subject={subject}
                    definitions={definitions}
                    locale={locale}
                    reader={reader}
                    originKey={originKey}
                    empty={
                      group.status !== 'populated' && (
                        <p role="status" className="text-sm text-muted-foreground">
                          {statusText(group.status, locale)}
                        </p>
                      )
                    }
                    next={
                      view !== 'overview' &&
                      group.next && (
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
                      )
                    }
                  >
                    {(row, index, cursor) => {
                      const label = row.label || m.subject_value_unlabelled({}, o);
                      const type = rowType(row, locale);
                      const cover = row.cover?.withheld && reader.suitability !== 'show' ? undefined : row.cover;
                      const selectedRow = row.key === selected;
                      const rowReturn = selectedAddress(row, cursor);
                      const href = withSubjectVisitReturn(
                        subjectHref({ id: row.id, label: row.label }, locale).href,
                        rowReturn,
                        locale,
                      );
                      const setControl = (element: HTMLElement | null) => {
                        if (element) rowControls.current.set(row.key, element);
                        else rowControls.current.delete(row.key);
                      };
                      if (
                        view === 'contents' &&
                        subject.type === 'schema:ComicSeries' &&
                        row.type === 'schema:PublicationVolume' &&
                        row.direction === 'inverse'
                      ) {
                        return (
                          <li
                            key={row.key}
                            data-statement-id={row.statementId}
                            data-node={row.node}
                            data-selected={selectedRow ? 'true' : undefined}
                            className="min-w-0 py-2"
                          >
                            <VolumeContents
                              context={observation.context ?? undefined}
                              realm={observation.realm ?? undefined}
                              spoiler={reader.spoilerLevel}
                              subjectId={row.id}
                              type={row.type}
                              title={label}
                              lang={row.labelLanguage}
                              href={contextHref(href, observation.realm)}
                              cover={row.cover}
                              suitability={reader.suitability}
                              buttonRef={setControl}
                              locale={locale}
                              workReturn={rowReturn}
                            />
                          </li>
                        );
                      }
                      const EvidenceLink: PageLink = (props) => (
                        <Link {...props} href={withSubjectVisitReturn(props.href, rowReturn, locale)} />
                      );
                      const inspect = (open: boolean) => {
                        if (retiredVisit.current) return;
                        originHandled.current = true;
                        select(open ? row.key : null);
                        setMissingOrigin(false);
                      };
                      const evidence = (
                        <MangaOccurrenceEvidence
                          row={row}
                          locale={locale}
                          definitions={definitions}
                          propertyLabels={propertyLabels}
                          link={EvidenceLink}
                          subjectTitle={title}
                        />
                      );
                      if (shelf) {
                        return (
                          <li
                            key={row.key}
                            data-statement-id={row.statementId}
                            data-node={row.node}
                            data-selected={selectedRow ? 'true' : undefined}
                            className="min-w-0"
                          >
                            <VolumeTile
                              row={row}
                              title={label}
                              series={title.text}
                              href={contextHref(href, observation.realm)}
                              reader={reader}
                              locale={locale}
                              linkRef={setControl}
                              onInspect={inspect}
                            >
                              {evidence}
                            </VolumeTile>
                          </li>
                        );
                      }
                      return (
                        <li
                          key={row.key}
                          data-statement-id={row.statementId}
                          data-node={row.node}
                          data-selected={selectedRow ? 'true' : undefined}
                          className="min-w-0 space-y-3 py-3"
                          onKeyDown={(event) => {
                            if (!selectedRow || event.defaultPrevented || event.key !== 'Escape') return;
                            event.preventDefault();
                            event.stopPropagation();
                            select(null);
                            rowControls.current.get(row.key)?.focus();
                          }}
                        >
                          <div className="grid min-w-0 gap-1">
                            <Link
                              href={href}
                              className="group flex min-h-11 min-w-0 items-center gap-3 rounded-md underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              {cover && (
                                <span className="shrink-0">
                                  <Cover
                                    subject={{ id: row.id, title: label, types: row.type ? [row.type] : [] }}
                                    cover={cover}
                                    suitability={reader.suitability}
                                    size="xs"
                                    decorative
                                    src={coverSrc}
                                  />
                                </span>
                              )}
                              <span className="min-w-0 space-y-1">
                                <bdi
                                  lang={row.labelLanguage}
                                  className="block font-medium group-hover:underline"
                                  id={`manga-label-${group.node}-${index}`}
                                >
                                  {label}
                                </bdi>
                                {(type || row.notes.length > 0) && (
                                  <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                                    {type && <span className={volumes ? 'sr-only' : undefined}>{type}</span>}
                                    {row.notes.map((note, i) => (
                                      <span key={i}>{note}</span>
                                    ))}
                                  </span>
                                )}
                              </span>
                            </Link>
                            <Button
                              ref={setControl}
                              type="button"
                              variant={selectedRow ? 'secondary' : 'ghost'}
                              size="sm"
                              aria-expanded={selectedRow}
                              aria-describedby={`manga-label-${group.node}-${index}`}
                              className="ui-control-sm min-h-11 w-full justify-start gap-1 px-0 text-sm whitespace-normal text-muted-foreground wrap-anywhere"
                              onClick={() => inspect(!selectedRow)}
                            >
                              {selectedRow ? m.manga_reader_close_inspection({}, o) : m.manga_reader_inspect({}, o)}
                              <ChevronDown aria-hidden="true" className={cn('size-4', selectedRow && 'rotate-180')} />
                            </Button>
                          </div>
                          {selectedRow && evidence}
                        </li>
                      );
                    }}
                  </MangaRows>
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
                      className="ui-touch-target me-6 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      href={mangaWindowAddress({ id: subject.id, label: title.text }, locale, kind, observation.realm)}
                    >
                      {kind === 'contents' ? m.manga_reader_open_contents({}, o) : m.manga_reader_open_editions({}, o)}
                      <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
                    </Link>
                  ),
              )}
          </>
        )}
      </section>
    </WorkReadingProvider>
  );
}
