import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { available, cellLimit, convert, type Draft, type Field, type Sheet } from './csv';
import { memoSheetCopy } from './memo-sheet-copy';
import type { Survey } from './memo-sheet';
import { csvCopy } from './csv-copy';
import { matchCopy } from './csv-match-copy';
import { writeTable, type ResearchTable, type Property, type Study } from './records';

const pageSize = 4;

type ReviewProps = {
  table: ResearchTable;
  copy: TableCopy;
  mapping: { properties: Property[]; fields: Field[] };
  file: Sheet;
  sources?: Survey[] | undefined;
  drafts: Draft[];
  page: number;
  setPage: (page: number) => void;
  update: (index: number, next: Draft) => void;
  back: () => void;
  append: (table: ResearchTable, count: number) => void;
};

export function CsvReview({
  table,
  copy,
  mapping,
  file,
  drafts,
  page,
  setPage,
  update,
  back,
  append,
  sources,
}: ReviewProps) {
  const words = csvCopy[getLocale()];
  const memo = memoSheetCopy[getLocale()];
  const { fields, properties } = mapping;
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<number>();
  const list = useRef<HTMLDivElement>(null);
  const room = available(table);
  const rows: Study[] = [];
  const issues: number[] = [];
  const results = drafts.map((draft, index) => {
    const result = convert(draft, fields, table.nextId + rows.length, copy, words.line);
    if (!draft.skip) {
      rows.push(result.row);
      if (result.errors.size) issues.push(index);
    }
    return { draft, index, ...result };
  });
  const first = issues[0];
  const canApply = rows.length > 0 && rows.length <= room && first === undefined;
  const skipped = file.header.flatMap((name, index) =>
    fields.some((field) => field.index === index) ? [] : [`${index + 1} · ${name || '—'}`],
  );
  const start = (page - 1) * pageSize;
  const pages = Math.ceil(drafts.length / pageSize);

  function apply() {
    if (!canApply) return;
    const next = {
      ...table,
      ...(properties.length ? { properties } : {}),
      nextId: table.nextId + rows.length,
      rows: [...rows, ...table.rows],
    };
    try {
      // Probe the actual backup contract before changing the visit.
      writeTable(next, true);
    } catch {
      setFailed(true);
      return;
    }
    append(next, rows.length);
  }
  return (
    <>
      {sources && <MemoMapping fields={fields} file={file} copy={copy} />}
      <p>
        {words.effect} <strong>{copy.queue}</strong>.
      </p>
      {!!skipped.length && (
        <p className="text-muted-foreground">
          {words.skipped} · {skipped.join(' / ')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button className={knowledgeControl} variant="outline" onClick={back}>
          {words.map}
        </Button>
        <span role="status" className={rows.length > room ? 'text-destructive' : ''}>
          {words.room} · {room} · {m.notes_import_skipped()} {drafts.length - rows.length}
        </span>
        {first !== undefined && (
          <Button
            className={knowledgeControl}
            variant="outline"
            onClick={() => {
              setPage(Math.floor(first / pageSize) + 1);
              setEditing(first);
            }}
          >
            {words.first} {first + 1}
            {sources && ` · ${memo.memo} ${sources[first]!.number}`} · 1/{issues.length}
          </Button>
        )}
        <Button className={knowledgeControl} disabled={!canApply} onClick={apply}>
          {words.apply} · {rows.length}
        </Button>
      </div>
      {failed && <p role="alert">{sources ? memo.bad : words.bad}</p>}
      <div ref={list} tabIndex={-1} className="divide-y divide-border border-y border-border scroll-mt-20">
        {results.slice(start, start + pageSize).map(({ draft, index, row, errors }) => {
          const source = sources
            ? `${memo.memo} ${sources[index]!.number}`
            : `${matchCopy[getLocale()].row} ${index + 1}`;
          return (
            <article key={index} className="space-y-2 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="mr-auto font-semibold">
                  {source} · <bdi>{row.title || '—'}</bdi>
                </h3>
                {draft.skip ? (
                  <span>{m.notes_import_skipped()}</span>
                ) : (
                  <CsvRowEditor
                    label={copy.edit}
                    source={source}
                    open={editing === index}
                    onOpenChange={(open) => setEditing(open ? index : undefined)}
                  >
                    {fields.map(({ index: column, label }) => (
                      <CsvCellEditor
                        key={column}
                        column={column}
                        prompt={sources ? file.header[column] : undefined}
                        label={label}
                        value={draft.cells[column]!}
                        original={file.rows[index]![column]!}
                        error={errors.get(column)}
                        correct={(next) => {
                          const cells = draft.cells.slice();
                          cells[column] = next;
                          update(index, { ...draft, cells });
                        }}
                      />
                    ))}
                  </CsvRowEditor>
                )}
                <Button
                  className={knowledgeControl}
                  variant="ghost"
                  onClick={() => update(index, { ...draft, skip: !draft.skip })}
                >
                  {draft.skip ? m.notes_import_undo_skip() : m.notes_import_skip()}
                </Button>
              </div>
              {sources && (
                <p className="text-muted-foreground">
                  {m.notes_form_stamp()} · <bdi>{sources[index]!.heading}</bdi> · {memo.captured} ·{' '}
                  <bdi>{sources[index]!.captured}</bdi>
                </p>
              )}
              {!draft.skip && (
                <div className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3">
                  {fields.map(({ index: column, target, label }) => {
                    const error = errors.get(column);
                    const value = draft.cells[column]!;
                    const output =
                      target === 'status'
                        ? copy[row.status]
                        : target === 'year'
                          ? row.year
                          : target === 'title' || target === 'source' || target === 'finding'
                            ? row[target]
                            : row.answers?.[target];
                    if (error)
                      return (
                        <p key={column} className="text-destructive">
                          {label} · <bdi>{value}</bdi> · {error}
                        </p>
                      );
                    if (target === 'title') return null;
                    return (
                      <div key={column}>
                        <p className="text-muted-foreground">{label}</p>
                        <p className="whitespace-pre-wrap" dir="auto">
                          {output ?? '—'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}
      </div>
      {pages > 1 && (
        <CataloguePageNavigation
          page={page}
          pages={pages}
          onPageChange={(next) => {
            setPage(next);
            list.current?.focus({ preventScroll: true });
            list.current?.scrollIntoView({ block: 'start' });
          }}
          labels={{
            navigation: copy.records,
            previous: m.prq_previous(),
            next: m.prq_next(),
            page: (number) => m.library_window_number({ page: number }),
          }}
        />
      )}
    </>
  );
}

export function CsvRowEditor({
  label,
  source,
  open,
  onOpenChange,
  children,
}: {
  label: string;
  source: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const fields = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger ref={trigger} render={<Button variant="outline" className={knowledgeControl} />}>
        {label}
      </DialogTrigger>
      <DialogContent
        className="@container gap-3 sm:max-w-3xl"
        finalFocus={trigger}
        initialFocus={() => fields.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? true}
      >
        <DialogTitle>
          {label} · {source}
        </DialogTitle>
        <div ref={fields} className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CsvCellEditor({
  column,
  prompt,
  label,
  value,
  original,
  error,
  correct,
}: {
  column: number;
  prompt?: string | undefined;
  label: string;
  value: string;
  original: string;
  error: string | undefined;
  correct: (value: string) => void;
}) {
  return (
    <div data-cell className="grid content-start gap-1">
      <label className="grid gap-1">
        <span>
          {label} · {prompt ? `#${column + 1} ${prompt}` : `${matchCopy[getLocale()].column} ${column + 1}`}
        </span>
        <Textarea
          className="min-h-12 max-h-44 scroll-my-24"
          dir="auto"
          autoComplete="off"
          spellCheck={false}
          value={value}
          maxLength={cellLimit}
          aria-invalid={!!error}
          onChange={(event) => correct(event.target.value)}
        />
        {error && <span className="text-destructive">{error}</span>}
      </label>
      {value !== original && (
        <div className="text-muted-foreground">
          <Button
            variant="ghost"
            className={knowledgeControl}
            onClick={(event) => {
              event.currentTarget.closest('[data-cell]')?.querySelector('textarea')?.focus();
              correct(original);
            }}
          >
            {m.editor_undo()}
          </Button>
          {m.catalogue_file_inspection_original_value()} · <bdi className="whitespace-pre-wrap">{original || '—'}</bdi>
        </div>
      )}
    </div>
  );
}

export function MemoMapping({ fields, file, copy }: { fields: Field[]; file: Sheet; copy: TableCopy }) {
  return (
    <dl className="grid gap-2 @md:grid-cols-2 @4xl:grid-cols-3">
      {fields.map((field) => (
        <div key={field.index}>
          <dt className="text-muted-foreground">
            {field.index + 1} · <bdi>{file.header[field.index]}</bdi>
          </dt>
          <dd className="font-medium">→ {field.property ? `${copy.properties} · ${field.label}` : field.label}</dd>
        </div>
      ))}
    </dl>
  );
}
