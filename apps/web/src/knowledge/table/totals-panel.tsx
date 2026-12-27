import { ArrowLeft, Undo2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { knowledgeActionLink, knowledgeControl } from '../workspace';
import { describeView } from './controls';
import type { TableCopy } from './copy';
import { RecordEditor } from './editor';
import { propertyLabel, optionLabel } from './labels';
import type { ResearchTable, Study, View, Stage } from './records';
import { totalsCopy } from './totals-copy';
import { summarizeResults, type SummaryCell, type Choice, type Measure } from './totals';

const size = 6;
type Detail = { group: number; column: number; page: number; anchor?: number };

export function TotalsPanel({
  table,
  view,
  matches,
  copy,
  apply,
  undo,
  close,
}: {
  table: ResearchTable;
  view: View;
  matches: Study[];
  copy: TableCopy;
  apply: (row: Study, removed?: boolean) => void;
  undo: () => void;
  close: () => void;
}) {
  const locale = getLocale();
  const words = totalsCopy[locale];
  const properties = table.properties ?? [];
  const measures = properties.filter((p): p is Measure => p.type !== 'text');
  const choices = measures.filter((p): p is Choice => p.type === 'choice');
  const [group, setGroup] = useState(() => choices.find((p) => p.key === view.group));
  const [measure, setMeasure] = useState<Measure | undefined>(
    () => measures.find((p) => p.type === 'count') ?? measures[0],
  );
  const [detail, setDetail] = useState<Detail>();
  const [editing, setEditing] = useState<Study>();
  const [edited, setEdited] = useState<number>();
  const heading = useRef<HTMLHeadingElement>(null);
  const returnCell = useRef<string>(null);
  const section = useRef<HTMLElement>(null);
  const breakdown = summarizeResults(matches, measure, group);
  const number = new Intl.NumberFormat(locale);
  const describe = describeView({ ...view, board: false }, properties, copy);
  const filters = [table.views?.find((v) => v.view === view)?.name, view.text, describe.summary]
    .filter(Boolean)
    .join(' · ');
  const metric = measure ? propertyLabel(measure.name, copy) : copy.records;
  const grouping = group ? propertyLabel(group.name, copy) : copy.status;
  const labels = {
    records: copy.records,
    known: words.known,
    missing: words.missing,
    sum: words.sum,
    low: m.library_insights_minimum(),
    high: m.library_insights_maximum(),
  };
  function columnLabel(cell: SummaryCell) {
    if (cell.kind === 'option')
      return measure?.type === 'choice' ? optionLabel(measure, cell.option!, [copy.records, words.missing]) : '';
    return labels[cell.kind];
  }
  function groupLabel(value: string | null) {
    if (value === null) return m.library_publication_current();
    if (!group) return copy[value as Stage];
    return value ? optionLabel(group, value) : m.subject_value_none();
  }
  const active = detail ? breakdown[detail.group]! : undefined;
  const cell = active && detail ? active.cells[detail.column]! : undefined;
  const records = cell?.rows ?? [];
  const pages = Math.ceil(records.length / size);
  const index = records.findIndex((row) => row.id === detail?.anchor);
  const page = index >= 0 ? Math.floor(index / size) + 1 : Math.max(1, Math.min(detail?.page ?? 1, pages));
  const start = (page - 1) * size;
  const visible = records.slice(start, start + size);
  useLayoutEffect(() => {
    if (editing) return;
    const selector = detail?.anchor
      ? `[data-contributor="${detail.anchor}"]`
      : returnCell.current
        ? `[data-total="${returnCell.current}"]`
        : null;
    returnCell.current = null;
    const target = selector ? section.current?.querySelector<HTMLButtonElement>(selector) : null;
    const node = target ?? heading.current;
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: target ? 'nearest' : 'start' });
  }, [detail, editing]);

  function finish(id: number) {
    if (detail) setDetail({ ...detail, page, anchor: id });
    setEditing(undefined);
  }

  if (editing)
    return (
      <RecordEditor
        copy={copy}
        initial={editing}
        rows={table.rows}
        properties={properties}
        creating={false}
        cancel={() => finish(editing.id)}
        apply={(row) => {
          apply(row);
          setEdited(row.id);
          finish(row.id);
        }}
        remove={() => {
          apply(editing, true);
          setEdited(editing.id);
          finish(editing.id);
        }}
      />
    );

  return (
    <section ref={section} className="space-y-3 border-t border-border pt-3 text-sm tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="scroll-mt-20 text-xl font-semibold" tabIndex={-1} ref={heading}>
          {words.title} · {matches.length} / {table.rows.length}
        </h2>
        <Button variant="ghost" className={knowledgeControl} onClick={close}>
          <ArrowLeft aria-hidden />
          {view.board ? copy.board : m.editor_table()}
        </Button>
      </div>
      <div>
        <p>{words.scope}</p>
        {filters && (
          <p className="text-muted-foreground">
            <bdi>{filters}</bdi>
          </p>
        )}
      </div>
      {edited !== undefined && (
        <div role="status" className="flex flex-wrap items-center gap-2">
          <span>
            #{edited} ·{' '}
            {!table.rows.some((row) => row.id === edited)
              ? copy.removed
              : !matches.some((row) => row.id === edited)
                ? copy.hidden
                : detail && !records.some((row) => row.id === edited)
                  ? words.outside
                  : m.library_filtered_status_applied()}
          </span>
          <Button
            className={knowledgeControl}
            variant="outline"
            onClick={() => {
              undo();
              finish(edited);
              setEdited(undefined);
            }}
          >
            <Undo2 aria-hidden />
            {m.editor_undo()}
          </Button>
        </div>
      )}
      {detail && cell && active ? (
        <div className="space-y-2">
          <Button
            className={knowledgeControl}
            variant="outline"
            onClick={() => {
              returnCell.current = `${detail.group}-${detail.column}`;
              setDetail(undefined);
            }}
          >
            <ArrowLeft aria-hidden />
            {words.title}
          </Button>
          <h3 className="font-semibold">
            {grouping} · <bdi>{groupLabel(active.value)}</bdi> · {metric} · {columnLabel(cell)}{' '}
            {cell.value === null ? '—' : number.format(cell.value)}
          </h3>
          <p role="status" className="text-muted-foreground">
            {records.length
              ? `${copy.records} ${start + 1}–${start + visible.length} / ${records.length}`
              : m.editor_workbench_no_matches()}
          </p>
          <ul className="divide-y divide-border border-y border-border">
            {visible.map((row) => {
              const answer = measure ? row.answers?.[measure.key] : undefined;
              return (
                <li key={row.id} className="grid items-center gap-x-4 py-2 @xl:grid-cols-[2fr_1fr_1fr]">
                  <div className="min-w-0">
                    <button
                      type="button"
                      className={`${knowledgeActionLink} scroll-my-28 gap-1 text-start font-medium`}
                      data-contributor={row.id}
                      onClick={() => setEditing(row)}
                    >
                      <span className="shrink-0">#{row.id} ·</span>
                      <bdi>{row.title}</bdi>
                    </button>
                    {row.source && (
                      <p dir="auto" className="text-muted-foreground">
                        {row.source}
                      </p>
                    )}
                  </div>
                  <span className="text-muted-foreground">
                    {row.year ?? '—'} · {copy[row.status]}
                  </span>
                  {measure && (
                    <strong className="font-medium @xl:text-end">
                      <bdi>
                        {typeof answer === 'number'
                          ? number.format(answer)
                          : answer && measure.type === 'choice'
                            ? optionLabel(measure, answer)
                            : m.subject_value_none()}
                      </bdi>
                    </strong>
                  )}
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <CataloguePageNavigation
              page={page}
              pages={pages}
              onPageChange={(page) => setDetail({ group: detail.group, column: detail.column, page })}
              labels={{
                navigation: copy.records,
                previous: m.prq_previous(),
                next: m.prq_next(),
                page: (page) => m.library_window_number({ page }),
              }}
            />
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-3 @sm:grid-cols-2">
            {measures.length > 0 && (
              <ChoiceField
                wrap
                label={words.measure}
                items={[
                  { value: '', label: copy.records },
                  ...measures.map((p) => ({ value: p.key, label: propertyLabel(p.name, copy) })),
                ]}
                value={measure?.key ?? ''}
                onValueChange={(key) => setMeasure(measures.find((p) => p.key === key))}
              />
            )}
            {choices.length > 0 && (
              <ChoiceField
                wrap
                label={copy.group}
                value={group?.key ?? 'status'}
                items={describe.groups}
                onValueChange={(key) => setGroup(choices.find((p) => p.key === key))}
              />
            )}
          </div>
          {!matches.length ? (
            <p role="status">{m.editor_workbench_no_matches()}</p>
          ) : (
            <>
              <p className="text-muted-foreground">
                {words.hint}
                {measure?.type === 'count' && ` ${words.dash}`}
              </p>
              <table className="block w-full text-start @3xl:table">
                <thead className="sr-only @3xl:not-sr-only">
                  <tr className="border-b border-border text-muted-foreground [&_th]:py-2 [&_th]:font-medium">
                    <th className="text-start" scope="col">
                      {grouping}
                    </th>
                    {breakdown[0]!.cells.map((c, i) => (
                      <th scope="col" key={i} className="ps-3 text-end">
                        <bdi>{columnLabel(c)}</bdi>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="block divide-y divide-border @3xl:table-row-group">
                  {breakdown.map(({ value, cells }, g) => (
                    <tr
                      key={g}
                      className="grid grid-cols-2 @min-[22rem]:grid-cols-3 items-end gap-x-2 py-3 first:bg-muted/50 @3xl:table-row"
                    >
                      <th scope="row" className="col-span-full py-1 text-start font-semibold @3xl:max-w-48 @3xl:py-3">
                        <bdi>{groupLabel(value)}</bdi>
                      </th>
                      {cells.map((c, i) => {
                        const display = c.value === null ? '—' : number.format(c.value);
                        return (
                          <td key={i} className="min-w-0 @3xl:ps-3 @3xl:text-end">
                            <span aria-hidden className="block text-muted-foreground @3xl:hidden">
                              <bdi>{columnLabel(c)}</bdi>
                            </span>
                            {c.rows.length ? (
                              <button
                                type="button"
                                data-total={`${g}-${i}`}
                                className={`${knowledgeActionLink} scroll-my-28 min-w-11 font-medium @3xl:justify-end`}
                                aria-label={`${groupLabel(value)} · ${columnLabel(c)} · ${display}`}
                                onClick={() => setDetail({ group: g, column: i, page: 1 })}
                              >
                                {display}
                              </button>
                            ) : (
                              <span className="ui-control inline-flex items-center text-muted-foreground">
                                {display}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </section>
  );
}
