import { Menu } from '@rezics/ui/menu';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Settings2, Columns3, Plus, Table2, Undo2 } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { readerSessionSource } from '../../reader/lifetime';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { useSession } from '../../session/query';
import { PageHeading } from '../../shell/page-heading';
import { productName } from '../../shell/product-navigation';
import { AuthoringDepartureBoundary } from '../../threads/authoring-departure';
import { knowledgeActionLink, knowledgeControl } from '../workspace';
import { tableCopy, type TableCopy } from './copy';
import { RecordEditor, useTableDeparture } from './editor';
import { CsvExport } from './csv-export';
import { CsvImport } from './csv-import';
import { csvCopy } from './csv-copy';
import { TableFiles } from './files';
import {
  capacity,
  emptyTable,
  matchingRows,
  defaultView,
  keys,
  updateStudy,
  type View,
  type Property,
  type ResearchTable,
  type Study,
} from './records';
import { ViewControls } from './controls';
import { PropertyEditor, ViewEditor } from './properties';
import { SourceChanges } from './source-changes';
import { RecordSelection, BatchReview, pick, type Selection } from './batch';
import { answerLabel, propertyLabel } from './labels';
import { TotalsPanel } from './totals-panel';
import { StudyViews } from './views';
import { useTableAccount } from '../table-account';
import { accountTables } from './account-library';
import { deviceTables } from './device-tables';
import { projectCopy } from './project-copy';
import { ProjectPanel, type Enter, type Libraries } from './project-panel';
import { useProjectSave } from './project-save';
import type { Project, Location } from './project-library';

const pageSize = 12;

// A file can hold private references. Retire the entire visit at the same boundary as a visitor note.
export function ResearchTablePage() {
  const session = useSession();
  const source = readerSessionSource(useQueryClient());
  useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const locale = getLocale();
  const [hidden, setHidden] = useState(false);
  useLayoutEffect(() => {
    const hide = () => flushSync(() => setHidden(true));
    const restore = () => setHidden(false);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  if (hidden) return null;
  if (session.state === 'unavailable') return <p role="alert">{m.knowledge_private_unavailable()}</p>;
  const current = source.read();
  if (session.state === 'unknown' || !current || current.state !== session.state || current.subject !== session.subject)
    return <p role="status">{m.knowledge_private_preparing()}</p>;
  return (
    <AuthoringDepartureBoundary
      key={JSON.stringify([locale, session.state, session.subject])}
      sessionBound={session.state === 'signed-in' ? 'subject' : false}
    >
      <TableWorkspace
        copy={tableCopy[locale]}
        owner={session.state === 'signed-in' ? 'account:' + session.subject : 'visitor'}
      />
    </AuthoringDepartureBoundary>
  );
}

// Remember only the chosen shelf. A preference can never select a table or grant access.
function shelf(owner: string, choose?: Location): Location {
  if (owner === 'visitor') return 'device';
  const key = 'rezics:tables:home:' + owner;
  try {
    if (choose === 'account') localStorage.setItem(key, 'account');
    else if (choose === 'device') localStorage.removeItem(key);
    else if (localStorage.getItem(key) === 'account') return 'account';
  } catch {
    // Choosing a shelf still works when the browser blocks preferences.
  }
  return 'device';
}

function TableWorkspace({ copy, owner }: { copy: TableCopy; owner: string }) {
  const device = useMemo(() => deviceTables(owner), [owner]);
  const admission = useTableAccount();
  const account = useMemo(() => (admission.access ? accountTables(admission.access) : null), [admission.access]);
  const libraries: Libraries = { device, account, key: admission.key, refreshing: admission.refreshing };
  const [visit, setVisit] = useState<{
    location: Location;
    initial: Project | undefined;
    key: number;
    admission: string;
  }>(() => ({
    location: shelf(owner),
    initial: undefined,
    key: 0,
    admission: admission.key,
  }));
  const enter: Enter = (location, initial) => {
    shelf(owner, location);
    setVisit({ location, initial, key: visit.key + 1, admission: admission.key });
  };
  // A pending same-viewer check pauses account actions. A withdrawn read closes the project.
  const retired = visit.location === 'account' && (!account || (visit.initial && visit.admission !== admission.key));
  if (retired && visit.initial) {
    setVisit({ location: 'device', initial: undefined, key: visit.key + 1, admission: admission.key });
    return null;
  }
  return (
    <TableVisit
      key={visit.key}
      copy={copy}
      visitor={owner === 'visitor'}
      libraries={libraries}
      location={retired ? 'device' : visit.location}
      initial={visit.initial}
      enter={enter}
    />
  );
}

type Change =
  | { before: ResearchTable; row: Study; removed: boolean; outcome: string }
  | { before: ResearchTable; previous: View; message: string; resume?: { page: number; selected: Selection } };
type Panel =
  | { kind: 'property'; initial: Property | undefined }
  | { kind: 'save' }
  | { kind: 'csv' }
  | { kind: 'batch' }
  | { kind: 'sources' }
  | { kind: 'totals' }
  | { kind: 'export' | 'exportChecked' };

function TableVisit({
  copy,
  visitor,
  location,
  libraries,
  initial,
  enter,
}: {
  copy: TableCopy;
  visitor: boolean;
  location: Location;
  libraries: Libraries;
  initial: Project | undefined;
  enter: Enter;
}) {
  const words = projectCopy[getLocale()];
  const [table, setTable] = useState(initial?.table ?? emptyTable);
  const [kept, setKept] = useState(table);
  const [view, setView] = useState(initial?.view ?? defaultView);
  const [panel, setPanel] = useState<Panel>();
  const board = view.board;
  const started = !!(table.rows.length || table.properties?.length || table.views?.length);
  const properties = table.properties ?? [];
  const workspace = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(initial?.page ?? 1);
  const [selected, setSelected] = useState<Selection>(() => new Set());

  const [editing, setEditing] = useState<Study>();
  const [change, setChange] = useState<Change>();
  const results = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const focus = useRef<number | 'add' | 'results' | Panel['kind'] | null>(null);
  const matches = matchingRows(table, view);
  const pages = Math.ceil(matches.length / pageSize);
  const current = { table, view, page: Math.max(1, Math.min(page, pages)) };
  const save = useProjectSave(libraries[location]!, initial, current, location, libraries.refreshing);
  const dirty = initial ? save.changed || save.saving || (!!save.error && save.remote !== 'changed') : table !== kept;
  const home = !initial && !started && !dirty && !board && !editing && !panel && !change;
  const controls = !editing && !panel;
  const status =
    location === 'account' && libraries.refreshing
      ? m.knowledge_private_preparing()
      : save.remote
        ? null
        : save.error || (save.offline && save.changed)
          ? copy.unsaved
          : save.saving
            ? words.saving
            : !save.writable
              ? words.readonly
              : controls
                ? words.saved
                : null;
  useTableDeparture(dirty, copy);

  const start = (page - 1) * pageSize;
  const rows = matches.slice(start, start + pageSize);
  const here = rows.filter((row) => selected.has(row.id)).length;
  const full = table.rows.length >= capacity || table.nextId === Number.MAX_SAFE_INTEGER;

  useLayoutEffect(() => {
    const target = focus.current;
    if (target === null) return;
    focus.current = null;
    if (target === 'exportChecked' || target === 'sources') {
      // On narrow lists the secondary action lives in the collapsed selection menu.
      const frame = requestAnimationFrame(() => {
        const button = results.current?.querySelector<HTMLButtonElement>(
          `[data-action="${target}"], [data-selection-more]`,
        );
        (button ?? results.current)?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(frame);
    }
    const button =
      target === 'add'
        ? add.current
        : typeof target === 'string' && target !== 'results'
          ? workspace.current?.querySelector<HTMLButtonElement>(`[data-action="${target}"]`)
          : typeof target === 'number'
            ? results.current?.querySelector<HTMLButtonElement>(`[data-study="${target}"]`)
            : null;
    const node = button ?? results.current;
    node?.focus({ preventScroll: true });
    if (button) (button.closest('article') ?? button).scrollIntoView({ block: 'nearest' });
    else results.current?.scrollIntoView({ block: 'start' });
  });

  function filter(next: View) {
    setView(next);
    setPage(1);
  }
  function closePanel() {
    if (panel?.kind === 'totals') setPage(Math.max(1, Math.min(page, pages)));
    focus.current = panel?.kind ?? 'results';
    setPanel(undefined);
  }
  function commit(next: ResearchTable, current: View, message: string) {
    if (panel?.kind === 'csv') {
      setChange({ before: table, previous: view, message, resume: { page, selected } });
      setSelected(new Set());
    } else setChange({ before: table, previous: view, message });
    setTable(next);
    filter(current);
    setPanel(undefined);
    focus.current = 'results';
  }

  function show(next: ResearchTable, id: number) {
    setTable(next);
    setEditing(undefined);
    // A summary correction leaves its caller's page in place until the panel closes.
    if (panel?.kind === 'totals') return;

    const matched = matchingRows(next, view);
    const index = matched.findIndex((row) => row.id === id);
    setPage(
      index < 0 ? Math.max(1, Math.min(page, Math.ceil(matched.length / pageSize))) : Math.floor(index / pageSize) + 1,
    );
    focus.current = id;
  }

  function apply(row: Study, removed = false) {
    const next = removed
      ? { ...table, rows: table.rows.filter((item) => item.id !== row.id) }
      : updateStudy(table, row);
    const previous = table.rows.find((item) => item.id === row.id);
    const field = board && properties.find((p) => p.key === view.group);
    const outcome =
      field && (!previous || previous.answers?.[field.key] !== row.answers?.[field.key])
        ? `${propertyLabel(field.name, copy)} · ${answerLabel(field, row.answers?.[field.key])}`
        : previous?.status !== row.status
          ? copy[row.status]
          : m.knowledge_table_record_updated();
    setChange({ before: table, row, removed, outcome });
    if (removed) setSelected(pick(selected, [row], false));
    show(next, row.id);
  }

  function undo() {
    if (!change) return;
    // Retire all numbers issued by an addition or import, including later selections.
    const issued = change.before.nextId !== table.nextId;
    const before = issued ? { ...change.before, nextId: table.nextId } : change.before;
    if (issued) setSelected(new Set([...selected].filter((id) => id < change.before.nextId)));
    if ('previous' in change) {
      setTable(before);
      setView(change.previous);
      setPage(change.resume?.page ?? 1);
      if (change.resume) setSelected(change.resume.selected);
      focus.current = 'results';
    } else {
      show(before, change.row.id);
    }
    setChange(undefined);
  }

  function replace(next: ResearchTable) {
    setKept(next);
    setSelected(new Set());
    setTable(next);
    setChange(undefined);
    filter(next.views?.[0]?.view ?? defaultView);
  }

  return (
    <div
      ref={workspace}
      className="@container mx-auto min-w-0 max-w-6xl space-y-3 @md:space-y-4 pb-16 [overflow-wrap:anywhere]"
    >
      <header className="space-y-1">
        <Link className={`${knowledgeActionLink} gap-1.5 text-sm`} to="/knowledge" search={{}} preload={false}>
          <ArrowLeft className="size-4" aria-hidden />
          {productName('notes', getLocale())}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PageHeading>{initial?.entry.name ?? copy.name}</PageHeading>
          {controls && !home && (
            <ProjectPanel
              key={libraries.key}
              {...{ copy, visitor, home, location, libraries, enter, initial, current, save, dirty }}
            />
          )}
        </div>
        {home && (
          <ProjectPanel
            key={libraries.key}
            {...{ copy, visitor, home, location, libraries, enter, initial, current, save, dirty }}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          {initial ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{words[location]}</span>
              {status && (
                <span role="status" className="text-muted-foreground">
                  · {status}
                </span>
              )}
            </div>
          ) : (
            <h2 className="font-semibold">{words.temporary}</h2>
          )}
          {controls && (
            <div
              className={`flex min-w-0 flex-wrap gap-2 @max-md:[&_button]:px-2 @max-md:[&_svg]:hidden ${started && !initial ? '@max-md:grid @max-md:basis-full @max-md:grid-cols-2' : ''}`}
            >
              <TableFiles
                exportCsv={() => setPanel({ kind: 'export' })}
                csv={() => setPanel({ kind: 'csv' })}
                copy={copy}
                table={table}
                dirty={!initial && dirty}
                confirm={() => setKept(table)}
                replace={initial ? undefined : replace}
              />
            </div>
          )}
        </div>
        {initial && visitor && <p className="text-sm text-muted-foreground">{words.visitor}</p>}
        {initial && location === 'account' && save.writable && !save.error && (
          <p className="text-sm text-muted-foreground" role="status">
            {save.offline ? words.offline : words.remote}
          </p>
        )}
        {(!initial || (!save.writable && !save.remote)) && (
          <p className="text-sm text-muted-foreground">
            {dirty && <strong className="text-foreground">{copy.unsaved} · </strong>}
            {copy.notice}
          </p>
        )}
        {save.error && (
          <div role="alert" className="text-sm text-destructive">
            {words[save.error]}{' '}
            {save.error === 'unavailable' && (
              <Button variant="outline" className={knowledgeControl} onClick={save.retry}>
                {m.knowledge_retry()}
              </Button>
            )}
          </div>
        )}
      </header>

      {panel?.kind === 'totals' ? (
        <TotalsPanel
          table={table}
          view={view}
          matches={matches}
          copy={copy}
          apply={apply}
          undo={undo}
          close={closePanel}
        />
      ) : panel?.kind === 'sources' ? (
        <SourceChanges
          {...{ table, matches, selected, copy }}
          close={closePanel}
          apply={(next, message) => {
            setChange({ before: table, previous: view, message, resume: { page, selected } });
            setTable(next);
            setPage(Math.min(page, Math.max(1, Math.ceil(matchingRows(next, view).length / pageSize))));
            setPanel(undefined);
            focus.current = 'results';
          }}
        />
      ) : panel?.kind === 'batch' ? (
        <BatchReview
          table={table}
          matches={matches}
          view={view}
          selected={selected}
          pageSize={pageSize}
          copy={copy}
          close={closePanel}
          apply={({ next, included, label, count, pages }) => {
            setChange({
              before: table,
              previous: view,
              resume: { page, selected: included },
              message: `${m.library_filtered_status_applied()} · ${label} × ${count}`,
            });
            setTable(next);
            setSelected(included);
            setPage(Math.max(1, Math.min(page, pages)));
            setPanel(undefined);
            focus.current = 'results';
          }}
        />
      ) : panel?.kind === 'export' || panel?.kind === 'exportChecked' ? (
        <CsvExport checked={selected} table={table} matches={matches} view={view} copy={copy} close={closePanel} />
      ) : panel?.kind === 'csv' ? (
        <CsvImport
          table={table}
          copy={copy}
          cancel={closePanel}
          destination={initial && save.writable ? location : 'temporary'}
          addNotes={(next, message) => commit(next, { ...defaultView, board: view.board, group: view.group }, message)}
          reconcile={(next, message) => commit(next, defaultView, message)}
          append={(next, count) => commit(next, defaultView, `${csvCopy[getLocale()].action} · ${count}`)}
        />
      ) : panel?.kind === 'property' ? (
        <PropertyEditor
          copy={copy}
          initial={panel.initial}
          table={table}
          view={view}
          cancel={closePanel}
          commit={commit}
        />
      ) : panel ? (
        <ViewEditor copy={copy} table={table} view={view} cancel={closePanel} commit={commit} />
      ) : editing ? (
        <RecordEditor
          copy={copy}
          initial={editing}
          rows={table.rows}
          properties={properties}
          creating={editing.id === table.nextId}
          cancel={() => {
            focus.current = editing.id === table.nextId ? 'add' : editing.id;
            setEditing(undefined);
          }}
          apply={(row) => apply(row)}
          remove={() => apply(editing, true)}
        />
      ) : (
        <>
          {!table.rows.length && <p>{copy.empty}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1 @max-md:[&_button]:px-2 @max-md:[&_svg]:hidden">
              <Button
                className={knowledgeControl}
                variant={board ? 'ghost' : 'secondary'}
                aria-pressed={!board}
                onClick={() => board && setView({ ...view, board: false })}
              >
                <Table2 aria-hidden />
                {m.editor_table()}
              </Button>
              <Button
                className={knowledgeControl}
                variant={board ? 'secondary' : 'ghost'}
                aria-pressed={board}
                onClick={() => !board && setView({ ...view, board: true })}
              >
                <Columns3 aria-hidden />
                {copy.board}
              </Button>
              {properties.length ? (
                <Menu
                  title={copy.properties}
                  trigger={
                    <Button className={knowledgeControl} variant="ghost" data-action="property">
                      <Settings2 aria-hidden />
                      {copy.properties}
                    </Button>
                  }
                  entries={[
                    ...properties.map((property) => ({
                      type: 'item' as const,
                      label: property.name,
                      onSelect: () => setPanel({ kind: 'property', initial: property }),
                    })),
                    ...(properties.length < keys.length
                      ? [
                          {
                            type: 'item' as const,
                            label: copy.addProperty,
                            icon: <Plus aria-hidden />,
                            onSelect: () => setPanel({ kind: 'property', initial: undefined }),
                          },
                        ]
                      : []),
                  ]}
                />
              ) : (
                <Button
                  className={knowledgeControl}
                  variant="ghost"
                  data-action="property"
                  onClick={() => setPanel({ kind: 'property', initial: undefined })}
                >
                  <Settings2 aria-hidden />
                  {copy.addProperty}
                </Button>
              )}
            </div>
            {full ? (
              <p className="text-sm">{copy.full}</p>
            ) : (
              <Button
                ref={add}
                className={knowledgeControl}
                onClick={() =>
                  setEditing({
                    id: table.nextId,
                    title: '',
                    source: '',
                    year: Number(view.year) || null,
                    finding: '',
                    status: view.status || 'queue',
                    ...(properties.length
                      ? {
                          answers: Object.fromEntries(
                            properties
                              .filter((p) => p.type === 'choice' && view.where[p.key] !== undefined)
                              .map((p) => [p.key, view.where[p.key]]),
                          ),
                        }
                      : {}),
                  })
                }
              >
                <Plus aria-hidden />
                {copy.add}
              </Button>
            )}
          </div>

          {started || view.text || view.status || view.year || view.sort || view.presence ? (
            <ViewControls
              resultCount={matches.length}
              copy={copy}
              table={table}
              view={view}
              change={filter}
              save={() => setPanel({ kind: 'save' })}
              totals={() => setPanel({ kind: 'totals' })}
            />
          ) : null}
          <div
            ref={results}
            tabIndex={-1}
            className="min-w-0 scroll-mt-20 space-y-2 [&_button]:scroll-my-24 [&_[role=checkbox]]:scroll-my-32"
          >
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-sm">
              {!!table.rows.length && (
                <div className="flex flex-wrap items-center gap-x-4">
                  {!!rows.length && (
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 ps-3.5 font-medium">
                      <Checkbox
                        className="data-indeterminate:before:h-0.5 data-indeterminate:before:w-2.5 data-indeterminate:before:bg-current data-indeterminate:[&_svg]:hidden"
                        checked={here === rows.length}
                        indeterminate={here > 0 && here < rows.length}
                        onCheckedChange={(checked) => setSelected(pick(selected, rows, checked))}
                      />
                      {m.library_selection_page()}
                    </label>
                  )}
                  <span className="tabular-nums text-muted-foreground">
                    {matches.length
                      ? `${copy.records} ${start + 1}–${start + rows.length} / ${matches.length}`
                      : m.editor_workbench_no_matches()}
                  </span>
                </div>
              )}
              {change && (
                <div className="flex flex-wrap items-center gap-1">
                  {'message' in change ? (
                    <bdi>{change.message}</bdi>
                  ) : (
                    <span>
                      #{change.row.id} · {change.removed ? copy.removed : <bdi>{change.outcome}</bdi>}
                      {!change.removed && !matches.some((row) => row.id === change.row.id) && ` · ${copy.hidden}`}
                    </span>
                  )}
                  <Button variant="ghost" className={knowledgeControl} onClick={undo}>
                    <Undo2 aria-hidden />
                    {m.editor_undo()}
                  </Button>
                </div>
              )}
            </div>
            {(!!rows.length || (board && !table.rows.length)) && (
              <StudyViews
                selected={selected}
                select={setSelected}
                rows={rows}
                matches={matches}
                view={view}
                properties={properties}
                copy={copy}
                edit={setEditing}
                move={(row) => apply(row)}
              />
            )}
            {pages > 1 && (
              <CataloguePageNavigation
                page={page}
                pages={pages}
                onPageChange={(next) => {
                  setPage(next);
                  focus.current = 'results';
                }}
                labels={{
                  navigation: copy.records,
                  previous: m.prq_previous(),
                  next: m.prq_next(),
                  page: (number) => m.library_window_number({ page: number }),
                }}
              />
            )}
            {!!selected.size && (
              <RecordSelection
                copy={copy}
                here={here}
                matches={matches}
                selected={selected}
                clear={() => {
                  setSelected(new Set());
                  focus.current = 'results';
                }}
                sources={
                  table.rows.some((row) => selected.has(row.id) && row.reference?.target.kind === 'revision')
                    ? () => setPanel({ kind: 'sources' })
                    : undefined
                }
                exportChecked={() => setPanel({ kind: 'exportChecked' })}
                review={() => setPanel({ kind: 'batch' })}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
