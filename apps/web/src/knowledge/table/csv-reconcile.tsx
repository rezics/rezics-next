import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { available, type Draft, type Field, type Sheet } from './csv';
import { csvCopy } from './csv-copy';
import {
  applySheet,
  compareSheet,
  retainedCsvRows,
  type Comparison,
  type Decisions,
  type KeyFields,
  type TableOnlyRow,
} from './csv-match';
import { matchCopy } from './csv-match-copy';
import { cell } from './csv-output';
import { memoSheetCopy } from './memo-sheet-copy';
import type { Survey } from './memo-sheet';
import { CsvCellEditor, CsvRowEditor, MemoMapping } from './csv-review';
import type { ResearchTable, Study } from './records';
import { totalsCopy } from './totals-copy';

type Props = {
  table: ResearchTable;
  copy: TableCopy;
  file: Sheet;
  sources?: Survey[] | undefined;
  fields: Field[];
  keyFields: KeyFields;
  drafts: Draft[];
  update: (index: number, next: Draft) => void;
  back: () => void;
  reconcile: (table: ResearchTable, message: string) => void;
};

const pageSize = 4;

function unchanged(item: Comparison) {
  return !item.block && !item.fields.length;
}

function fieldName(field: Field, copy: TableCopy) {
  return field.property ? copy.properties + ' · ' + field.label : field.label;
}

function keyName(field: Field, keys: KeyFields, copy: TableCopy) {
  return keys.length === 1 || keys[0].label === keys[1].label ? fieldName(field, copy) : field.label;
}

export function CsvReconcile({
  table,
  copy,
  file,
  sources,
  fields,
  keyFields,
  drafts,
  update,
  back,
  reconcile,
}: Props) {
  const labels = matchCopy[getLocale()];
  const words = csvCopy[getLocale()];
  const memo = sources && memoSheetCopy[getLocale()];
  const position = (index: number) =>
    sources && memo ? memo.memo + ' ' + sources[index]!.number : labels.row + ' ' + (index + 1);
  const [choices, setChoices] = useState<Decisions>(() => new Map());
  const [editing, setEditing] = useState<{ index: number; visible: number[] }>();
  const [show, setShow] = useState(false);
  const [page, setPage] = useState(1);
  const [review, setReview] = useState(false);
  const [failed, setFailed] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  const compare = () => compareSheet(table, drafts, fields, keyFields, copy, words.line);
  const { comparisons, absent, incomplete } = compare();
  const selected = comparisons.filter((item) => choices.has(item.index));
  const retained = sources ? [] : retainedCsvRows(review ? selected : comparisons, drafts, fields);
  const additions = selected.filter((item) => !item.existing).length;
  const room = available(table);
  const blocked = (item: Comparison) => !!item.block || (!!sources && !item.existing && !room);
  const counts = (items: Comparison[]) => {
    const ready = items.filter((item) => !blocked(item) && item.fields.length);
    const added = ready.filter((item) => !item.existing).length;
    return labels.updates + ' · ' + (ready.length - added) + ' / ' + labels.newRows + ' · ' + added;
  };
  const skipped = file.header.flatMap((name, index) =>
    fields.some((field) => field.index === index) ? [] : [index + 1 + ' · ' + (name || '—')],
  );
  const same = comparisons.filter(unchanged).length;
  // Correcting a key can hide an earlier duplicate. Keep the open editor on its page until close.
  const visible = review
    ? selected
    : editing
      ? editing.visible.map((index) => comparisons[index]!)
      : comparisons.filter((item) => show || !unchanged(item));
  const pages = Math.ceil(visible.length / pageSize);
  const current = Math.min(page, pages || 1);
  const start = (current - 1) * pageSize;

  useLayoutEffect(() => {
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'start' });
  }, [current, review]);

  function toggleReview() {
    setPage(1);
    setEditing(undefined);
    setReview(!review);
  }

  function apply() {
    let next: ResearchTable;
    try {
      next = applySheet(table, compare().comparisons, choices);
    } catch {
      setFailed(true);
      return;
    }
    reconcile(
      next,
      (sources ? m.notes_month_count({ count: selected.length }) : words.action) + ' · ' + counts(selected),
    );
  }

  const blankRows = retained.length > 0 && (
    <ComparisonList label={labels.blankRows} rows={retained} hint={labels.blankRowsHint}>
      {({ index, id, blanks }) => (
        <li key={index} className="grid gap-x-3 gap-y-1 py-2 @xl:grid-cols-[9rem_1fr]">
          <strong>
            {position(index)} · #{id}
          </strong>
          <BlankColumns blanks={blanks} header={file.header} copy={copy} />
        </li>
      )}
    </ComparisonList>
  );

  return (
    <>
      <h3 className="scroll-mt-24 text-base font-semibold" ref={top} tabIndex={-1}>
        {review ? labels.review : labels.match}
        {keyFields.length === 1 || sources
          ? ' · ' + keyFields.map((field) => fieldName(field, copy)).join(' + ')
          : null}
      </h3>
      {!sources && keyFields.length === 2 && (
        <ol className="grid gap-1 @2xl:grid-cols-2">
          {keyFields.map((field, i) => (
            <li key={field.index}>
              <strong>
                {i + 1}. {fieldName(field, copy)}
              </strong>
              <span className="text-muted-foreground">
                {' '}
                · {labels.column} {field.index + 1}
                {file.header[field.index] && (
                  <>
                    {' '}
                    · <bdi>{file.header[field.index]}</bdi>
                  </>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      {sources && <MemoMapping fields={fields} file={file} copy={copy} />}
      {memo && <p>{memo.compare}</p>}
      {!review && (
        <>
          <p>{memo && !room ? memo.full : labels.hint}</p>
          {!!skipped.length && (
            <p className="text-muted-foreground">
              {words.skipped} · {skipped.join(' / ')}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>{counts(comparisons)}</span>
            <span>
              {labels.blocked} · {comparisons.filter(blocked).length}
            </span>
            <TableOnly label={memo?.absent ?? labels.absent} rows={absent} keyFields={keyFields} copy={copy} />
            {incomplete.length > 0 && (
              <TableOnly label={labels.incomplete} rows={incomplete} keyFields={keyFields} copy={copy} />
            )}
            {blankRows}
            {!!same && (
              <label className="flex min-h-11 items-center gap-2">
                <Checkbox
                  checked={show}
                  onCheckedChange={(checked) => {
                    setEditing(undefined);
                    setShow(checked);
                    setPage(1);
                  }}
                />
                {labels.show} · {same}
              </label>
            )}
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" className={knowledgeControl} onClick={review ? toggleReview : back}>
          {review ? m.rw_knowledge_preview() : words.map}
        </Button>
        <Button
          className={knowledgeControl + ' max-w-full whitespace-normal'}
          disabled={!selected.length || additions > room}
          onClick={review ? apply : toggleReview}
        >
          {review ? labels.apply : labels.review} · {selected.length}
        </Button>
        <span role="status" className={additions > room ? 'text-destructive' : ''}>
          {review && <>{counts(selected)} · </>}
          {!review && additions > room && (
            <>
              {labels.newRows} {additions} ·{' '}
            </>
          )}
          {words.room} · {room}
        </span>
        {review && pages > 1 && blankRows}
      </div>
      {failed && <p role="alert">{memo?.bad ?? words.bad}</p>}
      <div className="divide-y divide-border border-y border-border">
        {visible.slice(start, start + pageSize).map((item) => {
          const { index } = item;
          const draft = drafts[index]!;
          return (
            <ComparisonRow
              key={index}
              {...{ copy, item, fields, keyFields, draft, review, table }}
              original={file.rows[index]!}
              position={position}
              source={sources?.[index]}
              header={file.header}
              canAdd={!sources || additions < room || choices.has(index)}
              blanks={review ? retained.find((row) => row.index === index)?.blanks : undefined}
              chosen={choices.get(index) ?? []}
              choose={(columns) => {
                const next = new Map(choices);
                if (columns.length) next.set(index, columns);
                else next.delete(index);
                setChoices(next);
              }}
              editing={editing?.index === index}
              edit={() =>
                setEditing(editing?.index === index ? undefined : { index, visible: visible.map((row) => row.index) })
              }
              correct={(column, value) => {
                const next = new Map(choices);
                next.delete(index);
                const cells = draft.cells.slice();
                cells[column] = value;
                // Only the complete key can invalidate another selection, including on other pages.
                if (keyFields.some((field) => field.index === column)) {
                  for (const i of next.keys()) {
                    if (keyFields.every((field) => drafts[i]!.cells[field.index] === cells[field.index]))
                      next.delete(i);
                  }
                }
                setChoices(next);
                update(index, { ...draft, cells });
              }}
            />
          );
        })}
      </div>
      {pages > 1 && (
        <CataloguePageNavigation
          page={current}
          pages={pages}
          onPageChange={(next) => {
            setEditing(undefined);
            setPage(next);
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

function Value({ value }: { value: string }) {
  if (!value) return <i className="text-muted-foreground">{totalsCopy[getLocale()].missing}</i>;
  return <bdi className="whitespace-pre-wrap">{value.trim() === value ? value : JSON.stringify(value)}</bdi>;
}

function TableOnly({
  label,
  rows,
  keyFields,
  copy,
}: {
  label: string;
  rows: TableOnlyRow[];
  keyFields: KeyFields;
  copy: TableCopy;
}) {
  return (
    <ComparisonList label={label} rows={rows}>
      {({ row, repeated }) => (
        <li key={row.id} className="grid gap-x-3 gap-y-1 py-2 @xl:grid-cols-3">
          <span className="font-semibold">
            #{row.id} · <bdi>{row.title}</bdi>
          </span>
          {keyFields.map((field) => (
            <span key={field.index}>
              <span className="text-muted-foreground">{keyName(field, keyFields, copy)} · </span>
              <Value value={cell(row, field.target)} />
            </span>
          ))}
          {repeated && <span className="col-span-full">{matchCopy[getLocale()].ambiguous}</span>}
        </li>
      )}
    </ComparisonList>
  );
}

function ComparisonList<T>({
  label,
  rows,
  hint,
  children,
}: {
  label: string;
  rows: T[];
  hint?: string;
  children: (row: T) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const list = useRef<HTMLOListElement>(null);
  const pages = Math.ceil(rows.length / pageSize);
  const current = Math.min(page, pages);
  const start = (current - 1) * pageSize;
  if (!rows.length) return <span>{label} · 0</span>;
  const title = label + ' · ' + rows.length;
  return (
    <Dialog>
      <DialogTrigger
        render={<Button type="button" variant="outline" className={knowledgeControl + ' h-auto whitespace-normal'} />}
      >
        {title}
      </DialogTrigger>
      <DialogContent className="@container gap-3 sm:max-w-3xl">
        <DialogTitle>{title}</DialogTitle>
        {hint && <p>{hint}</p>}
        <ol ref={list} tabIndex={-1} aria-label={label} className="scroll-mt-32 divide-y divide-border">
          {rows.slice(start, start + pageSize).map(children)}
        </ol>
        {pages > 1 && (
          <CataloguePageNavigation
            page={current}
            pages={pages}
            onPageChange={(next) => {
              setPage(next);
              list.current?.focus({ preventScroll: true });
              list.current?.scrollIntoView({ block: 'start' });
            }}
            labels={{
              navigation: label,
              previous: m.prq_previous(),
              next: m.prq_next(),
              page: (number) => m.library_window_number({ page: number }),
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BlankColumns({ blanks, header, copy }: { blanks: Field[]; header: string[]; copy: TableCopy }) {
  const labels = matchCopy[getLocale()];
  return (
    <div className="space-y-1">
      {blanks.map((field) => (
        <p key={field.index}>
          <span className="text-muted-foreground">
            {labels.column} {field.index + 1}
            {header[field.index] && (
              <>
                {' '}
                · <bdi>{header[field.index]}</bdi>
              </>
            )}
          </span>
          {' → '}
          <bdi>{fieldName(field, copy)}</bdi>
        </p>
      ))}
    </div>
  );
}

function ComparisonRow({
  table,
  copy,
  item,
  fields,
  keyFields,
  draft,
  original,
  position,
  source,
  header,
  canAdd,
  review,
  blanks,
  chosen,
  choose,
  editing,
  edit,
  correct,
}: {
  copy: TableCopy;
  table: ResearchTable;
  item: Comparison;
  fields: Field[];
  keyFields: KeyFields;
  draft: Draft;
  original: string[];
  position: (index: number) => string;
  source: Survey | undefined;
  header: string[];
  canAdd: boolean;
  review: boolean;
  blanks: Field[] | undefined;
  chosen: readonly number[];
  choose: (columns: number[]) => void;
  editing: boolean;
  edit: () => void;
  correct: (column: number, value: string) => void;
}) {
  const labels = matchCopy[getLocale()];
  const memo = source && memoSheetCopy[getLocale()];
  const { index, existing, proposed, errors, block } = item;
  const changes = review ? item.fields.filter((field) => chosen.includes(field.index)) : item.fields;
  const value = (row: Study, field: Field) => (field.target === 'status' ? copy[row.status] : cell(row, field.target));
  const all = item.fields.map((field) => field.index);
  return (
    <article className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="mr-auto">
          <h4 className="font-semibold">
            {position(index)} · {existing && '#' + existing.id + ' · '}
            <bdi>{existing?.title || proposed.title || '—'}</bdi>
          </h4>
          {source && memo && (
            <p className="text-muted-foreground">
              {m.notes_form_stamp()} · <bdi>{source.heading}</bdi> · {m.notes_export_saved({ date: source.saved })}
            </p>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {keyFields.map((field) => (
              <p key={field.index}>
                <span className="text-muted-foreground">{keyName(field, keyFields, copy)} · </span>
                <Value value={draft.cells[field.index]!} />
              </p>
            ))}
            {existing?.reference && <span>{copy.note}</span>}
          </div>
        </div>
        {block ? (
          <div className="font-semibold text-destructive">
            {block !== 'ambiguous' && (
              <p>
                {block === 'needsTitle' && !canAdd
                  ? csvCopy[getLocale()].room + ' · 0'
                  : block === 'repeated' && memo
                    ? memo.duplicateKey
                    : labels[block]}
                {item.repeated.length > 0 && (
                  <>
                    {' '}
                    · {item.repeated.slice(0, 4).map(position).join(', ')}
                    {item.repeated.length > 4 ? '…' : ''}
                  </>
                )}
              </p>
            )}
            {item.ambiguous.length > 0 && (
              <p>
                {labels.ambiguous} ·{' '}
                {item.ambiguous
                  .slice(0, 4)
                  .map((i) => '#' + table.rows[i]!.id)
                  .join(', ')}
                {item.ambiguous.length > 4 ? '…' : ''}
              </p>
            )}
          </div>
        ) : unchanged(item) ? (
          <span>{labels.unchanged}</span>
        ) : review ? (
          <strong>{existing ? labels.updates : copy.add}</strong>
        ) : (
          (!existing || changes.length > 1) && (
            <label className="flex min-h-11 items-center gap-2">
              <Checkbox
                className="data-indeterminate:before:h-0.5 data-indeterminate:before:w-2.5 data-indeterminate:before:bg-current data-indeterminate:[&_svg]:hidden"
                indeterminate={chosen.length > 0 && chosen.length < all.length}
                disabled={!existing && !canAdd}
                checked={chosen.length === all.length}
                onCheckedChange={(checked) => choose(checked ? all : [])}
              />
              {existing ? labels.all : copy.add}
              {!existing && !canAdd && <span> · {csvCopy[getLocale()].room} · 0</span>}
            </label>
          )
        )}
        {!review && (
          <CsvRowEditor
            label={copy.edit}
            source={position(index)}
            open={editing}
            onOpenChange={(next) => {
              if (next !== editing) edit();
            }}
          >
            <>
              <p className="col-span-full text-muted-foreground">{labels.edit}</p>

              {fields.map((field) => (
                <CsvCellEditor
                  key={field.index}
                  column={field.index}
                  prompt={source ? header[field.index] : undefined}
                  label={fieldName(field, copy)}
                  value={draft.cells[field.index]!}
                  original={original[field.index]!}
                  error={errors.get(field.index)}
                  correct={(next) => correct(field.index, next)}
                />
              ))}
            </>
          </CsvRowEditor>
        )}
      </div>
      {source &&
        fields.map((field) =>
          original[field.index] === draft.cells[field.index] ? null : (
            <p key={field.index} className="text-muted-foreground">
              {m.catalogue_file_inspection_original_value()} · {header[field.index]} ·{' '}
              <Value value={original[field.index]!} />
            </p>
          ),
        )}
      {block ? (
        <div>
          {existing && proposed.title && existing.title !== proposed.title && (
            <p>
              {labels.proposed} · {copy.title} · <Value value={proposed.title} />
            </p>
          )}
          {fields
            .filter((field) => errors.has(field.index))
            .map((field) => (
              <p key={field.index}>
                {fieldName(field, copy)} · <Value value={draft.cells[field.index]!} /> · {errors.get(field.index)}
              </p>
            ))}
        </div>
      ) : !existing ? (
        <dl className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
          {changes
            .filter((field) => !keyFields.some((part) => part.index === field.index) && field.target !== 'title')
            .map((field) => (
              <div key={field.index}>
                <dt className="text-muted-foreground">{fieldName(field, copy)}</dt>
                <dd>
                  <Value value={value(proposed, field)} />
                </dd>
              </div>
            ))}
          {!fields.some((field) => field.target === 'status') && (
            <div>
              <dt className="text-muted-foreground">{copy.status}</dt>
              <dd>{copy.queue}</dd>
            </div>
          )}
        </dl>
      ) : (
        changes.map((field) => {
          const checked = chosen.includes(field.index);
          return (
            <div key={field.index} className="grid items-baseline gap-x-3 border-t border-border py-1 @xl:grid-cols-3">
              {review ? (
                <strong>{fieldName(field, copy)}</strong>
              ) : (
                <label className="flex min-h-11 items-center gap-2 font-medium">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(on) =>
                      choose(on ? [...chosen, field.index] : chosen.filter((i) => i !== field.index))
                    }
                  />
                  {fieldName(field, copy)}
                </label>
              )}
              <p>
                <span className="text-muted-foreground">{labels.current} · </span>
                <Value value={value(existing, field)} />
              </p>
              <p>
                <span className="text-muted-foreground">{labels.proposed} · </span>
                <Value value={value(proposed, field)} />
              </p>
            </div>
          );
        })
      )}
      {blanks && (
        <div className="grid items-baseline gap-x-3 border-t border-border py-1 @xl:grid-cols-3">
          <strong>{labels.keptFromTable}</strong>
          <div className="@xl:col-span-2">
            <BlankColumns blanks={blanks} header={header} copy={copy} />
          </div>
        </div>
      )}
    </article>
  );
}
