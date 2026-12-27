import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Columns3, Plus, Table2, Undo2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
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
import { TableFiles } from './files';
import {
  capacity,
  emptyTable,
  matchingRows,
  stages,
  unfiltered,
  updateStudy,
  type Filters,
  type ResearchTable,
  type Study,
} from './records';
import { StudyViews } from './views';

const pageSize = 12;

// A file visit holds no account data. Retire the entire visit at the same boundary as a visitor note.
export function ResearchTablePage() {
  const session = useSession();
  const source = readerSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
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
  if (session.state === 'unknown' || !source.read()) return <p role="status">{m.knowledge_private_preparing()}</p>;
  return (
    <AuthoringDepartureBoundary key={`${locale}-${revision}`} sessionBound={session.state === 'signed-in'}>
      <TableVisit copy={tableCopy[locale]} />
    </AuthoringDepartureBoundary>
  );
}

type Change = { before: ResearchTable; row: Study; removed: boolean };

function TableVisit({ copy }: { copy: TableCopy }) {
  const [table, setTable] = useState(emptyTable);
  const [kept, setKept] = useState(table);
  const [filters, setFilters] = useState(unfiltered);
  const [page, setPage] = useState(1);
  const [board, setBoard] = useState(false);
  const [editing, setEditing] = useState<Study>();
  const [change, setChange] = useState<Change>();
  const results = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const focus = useRef<number | 'add' | 'results' | null>(null);
  const dirty = table.rows !== kept.rows;
  useTableDeparture(dirty, copy);

  const matches = matchingRows(table, filters);
  const pages = Math.ceil(matches.length / pageSize);
  const start = (page - 1) * pageSize;
  const rows = matches.slice(start, start + pageSize);
  const full = table.rows.length >= capacity || table.nextId === Number.MAX_SAFE_INTEGER;
  const filtered = filters !== unfiltered;

  useLayoutEffect(() => {
    const target = focus.current;
    if (target === null) return;
    focus.current = null;
    const button =
      target === 'add'
        ? add.current
        : typeof target === 'number'
          ? results.current?.querySelector<HTMLButtonElement>(`[data-study="${target}"]`)
          : null;
    const node = button ?? results.current;
    node?.focus({ preventScroll: true });
    if (button) (button.closest('article') ?? button).scrollIntoView({ block: 'nearest' });
    else results.current?.scrollIntoView({ block: 'start' });
  });

  function filter(next: Filters) {
    setFilters(next.text || next.status || next.year ? next : unfiltered);
    setPage(1);
  }

  function show(next: ResearchTable, id: number) {
    setTable(next);
    setEditing(undefined);
    if (!next.rows.length) filter(unfiltered);
    const matched = matchingRows(next, filters);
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
    setChange({ before: table, row, removed });
    show(next, row.id);
  }

  function replace(next: ResearchTable) {
    setKept(next);
    setTable(next);
    setChange(undefined);
    filter(unfiltered);
    setBoard(false);
  }

  return (
    <div className="@container mx-auto min-w-0 max-w-6xl space-y-4 pb-16 [overflow-wrap:anywhere]">
      <header className="space-y-1">
        <Link className={`${knowledgeActionLink} gap-1.5 text-sm`} to="/knowledge" search={{}} preload={false}>
          <ArrowLeft className="size-4" aria-hidden />
          {productName('notes', getLocale())}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PageHeading>{copy.name}</PageHeading>
          {!editing && (
            <div className="flex min-w-0 flex-wrap gap-2">
              <TableFiles copy={copy} table={table} dirty={dirty} confirm={() => setKept(table)} replace={replace} />
            </div>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {dirty && <strong className="text-foreground">{copy.unsaved} · </strong>}
          {copy.notice}
        </p>
      </header>

      {editing ? (
        <RecordEditor
          copy={copy}
          initial={editing}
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
            {table.rows.length > 0 && (
              <div className="flex flex-wrap gap-1">
                <Button
                  className={knowledgeControl}
                  variant={board ? 'ghost' : 'secondary'}
                  aria-pressed={!board}
                  onClick={() => setBoard(false)}
                >
                  <Table2 aria-hidden />
                  {m.editor_table()}
                </Button>
                <Button
                  className={knowledgeControl}
                  variant={board ? 'secondary' : 'ghost'}
                  aria-pressed={board}
                  onClick={() => setBoard(true)}
                >
                  <Columns3 aria-hidden />
                  {copy.board}
                </Button>
              </div>
            )}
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
                    year: Number(filters.year) || null,
                    finding: '',
                    status: filters.status || 'queue',
                  })
                }
              >
                <Plus aria-hidden />
                {copy.add}
              </Button>
            )}
          </div>

          {table.rows.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="search"
                autoComplete="off"
                maxLength={160}
                aria-label={copy.search}
                placeholder={copy.search}
                className="ui-control min-w-0 flex-[2_1_18rem]"
                value={filters.text}
                onChange={(event) => filter({ ...filters, text: event.target.value })}
              />
              <div className="min-w-0 flex-[1_1_8rem]">
                <ChoiceField<Filters['status']>
                  wrap
                  aria-label={copy.status}
                  value={filters.status}
                  items={[{ value: '', label: copy.all }, ...stages.map((value) => ({ value, label: copy[value] }))]}
                  onValueChange={(status) => filter({ ...filters, status })}
                />
              </div>
              <Input
                autoComplete="off"
                aria-label={copy.year}
                placeholder={copy.year}
                className="ui-control w-20"
                inputMode="numeric"
                maxLength={4}
                value={filters.year}
                onChange={(event) => {
                  if (/^\d*$/.test(event.target.value)) filter({ ...filters, year: event.target.value });
                }}
              />
              {filtered && (
                <Button className={knowledgeControl} variant="ghost" onClick={() => filter(unfiltered)}>
                  {m.rw_personal_clear()}
                </Button>
              )}
            </div>
          )}

          <div ref={results} tabIndex={-1} className="min-w-0 scroll-mt-20 space-y-2 [&_button]:scroll-my-24">
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-sm">
              {!!table.rows.length && (
                <span className="tabular-nums text-muted-foreground">
                  {matches.length
                    ? `${copy.records} ${start + 1}–${start + rows.length} / ${matches.length}`
                    : m.editor_workbench_no_matches()}
                </span>
              )}
              {change && (
                <div className="flex flex-wrap items-center gap-1">
                  <span>
                    #{change.row.id} · {change.removed ? copy.removed : copy[change.row.status]}
                    {!change.removed && !matches.some((row) => row.id === change.row.id) && ` · ${copy.hidden}`}
                  </span>
                  <Button
                    variant="ghost"
                    className={knowledgeControl}
                    onClick={() => {
                      // Undo restores the rows without reissuing a previously displayed record number.
                      show({ ...change.before, nextId: table.nextId }, change.row.id);
                      setChange(undefined);
                    }}
                  >
                    <Undo2 aria-hidden />
                    {m.editor_undo()}
                  </Button>
                </div>
              )}
            </div>
            {!!rows.length && (
              <StudyViews
                rows={rows}
                matches={matches}
                board={board}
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
          </div>
        </>
      )}
    </div>
  );
}
