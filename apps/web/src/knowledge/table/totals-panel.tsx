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
import { matchCopy } from './csv-match-copy';
import { RecordEditor } from './editor';
import { answerLabel, propertyLabel, optionLabel } from './labels';
import type { ResearchTable, Study, View, Stage } from './records';
import { totalsCopy } from './totals-copy';
import { StudyTitle } from './views';
import { groupValue, summarizeResults, type SummaryCell, type Choice, type Measure, type TextMeasure } from './totals';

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
  const labelsForMatch = matchCopy[locale];
  const properties = table.properties ?? [];
  const measures: Measure[] = [
    ...properties,
    { key: 'title', name: copy.title, type: 'text' },
    { key: 'source', name: copy.source, type: 'text' },
  ];
  const choices = measures.filter((p): p is Choice => p.type === 'choice');
  const [group, setGroup] = useState(() => choices.find((p) => p.key === view.group));
  const [measure, setMeasure] = useState<Measure | undefined>(
    () => properties.find((p) => p.type === 'count') ?? choices[0],
  );
  const [second, setSecond] = useState<TextMeasure>();
  const eligible = measures.filter((p): p is TextMeasure => p.type === 'text' && p.key !== measure?.key);
  const [detail, setDetail] = useState<Detail>();
  const [editing, setEditing] = useState<Study>();
  const [edited, setEdited] = useState<number>();
  const heading = useRef<HTMLHeadingElement>(null);
  const returnCell = useRef<string>(null);
  const section = useRef<HTMLElement>(null);
  const breakdown = summarizeResults(matches, measure, group, second);
  const number = new Intl.NumberFormat(locale);
  const describe = describeView({ ...view, board: false }, properties, copy);
  const filters = [table.views?.find((v) => v.view === view)?.name, view.text, describe.summary]
    .filter(Boolean)
    .join(' · ');
  function measureLabel(field: Measure) {
    if (field.key === 'title' || field.key === 'source') return field.name;
    return field.name === labelsForMatch.single
      ? `${copy.properties} · ${field.name}`
      : propertyLabel(field.name, copy);
  }
  const metric = measure ? measureLabel(measure) : copy.records;
  const fields = [measure, second].filter((p): p is Property => !!p && p.key !== 'title' && p.key !== 'source');
  const showSource = measure?.key === 'source' || second?.key === 'source';
  const grouping = group ? propertyLabel(group.name, copy) : copy.status;
  const labels = {
    records: copy.records,
    known: words.known,
    missing: words.missing,
    repeated: m.knowledge_table_repeated_rows(),
    different: words.different,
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
          <h3 className="font-semibold wrap-anywhere">
            {active.value !== null && <>{grouping} · </>}
            <bdi>{groupLabel(active.value)}</bdi> · <bdi>{metric}</bdi>
            {second && (
              <>
                {' '}
                + <bdi>{measureLabel(second)}</bdi>
              </>
            )}{' '}
            · {columnLabel(cell)} {cell.value === null ? '—' : number.format(cell.value)}
          </h3>
          <p role="status" className="text-muted-foreground">
            {records.length
              ? `${copy.records} ${start + 1}–${start + visible.length} / ${records.length}`
              : m.editor_workbench_no_matches()}
          </p>
          <ul className="divide-y divide-border border-y border-border">
            {visible.map((row) => (
              <li
                key={row.id}
                className="flex min-w-0 flex-wrap items-center gap-x-4 py-2 wrap-anywhere @xl:grid @xl:grid-cols-[2fr_1fr_1fr]"
              >
                <div className="w-full min-w-0">
                  <button
                    type="button"
                    className={`${knowledgeActionLink} scroll-my-28 text-start font-medium whitespace-break-spaces`}
                    data-contributor={row.id}
                    onClick={() => setEditing(row)}
                  >
                    <StudyTitle row={row} />
                  </button>
                  {(row.source.trim() || showSource) && (
                    <p dir="auto" className="whitespace-break-spaces text-muted-foreground">
                      {row.source.trim() ? row.source : `${copy.source} · ${words.missing}`}
                    </p>
                  )}
                </div>
                <span className="text-muted-foreground">
                  {measure?.type === 'text' && group && active.value === null ? (
                    <>
                      <bdi>{grouping}</bdi> · <bdi>{groupLabel(String(groupValue(row, group)))}</bdi>
                    </>
                  ) : (
                    <>
                      {row.year ?? '—'} · {copy[row.status]}
                    </>
                  )}
                </span>
                {!!fields.length && (
                  <div className="@xl:text-end">
                    {fields.map((field) => {
                      const answer = row.answers?.[field.key];
                      return (
                        <p key={field.key} className="font-medium whitespace-break-spaces">
                          {second && (
                            <span className="text-muted-foreground">
                              <bdi>{measureLabel(field)}</bdi> ·{' '}
                            </span>
                          )}
                          {answer === undefined ? (
                            <i className="text-muted-foreground">{words.missing}</i>
                          ) : (
                            <bdi>{typeof answer === 'number' ? number.format(answer) : answerLabel(field, answer)}</bdi>
                          )}
                        </p>
                      );
                    })}
                  </div>
                )}
              </li>
            ))}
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
          <div
            className={
              measure?.type === 'text'
                ? `grid items-end gap-3 @min-[21rem]:grid-cols-2 ${choices.length ? '@2xl:grid-cols-3' : ''}`
                : 'grid gap-3 @sm:grid-cols-2'
            }
          >
            <ChoiceField
              wrap
              label={words.measure}
              items={[
                { value: '', label: copy.records },
                ...measures.map((p) => ({ value: p.key, label: measureLabel(p) })),
              ]}
              value={measure?.key ?? ''}
              onValueChange={(key) => {
                setMeasure(measures.find((p) => p.key === key));
                setSecond(undefined);
              }}
            />
            {measure?.type === 'text' && (
              <ChoiceField
                wrap
                label={words.second}
                items={[
                  { value: '', label: labelsForMatch.single },
                  ...eligible.map((p) => ({ value: p.key, label: measureLabel(p) })),
                ]}
                value={second?.key ?? ''}
                onValueChange={(key) => setSecond(eligible.find((p) => p.key === key))}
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
                {measure?.type === 'text' && ` ${second ? words.pair : m.knowledge_table_repeated_scope()}`}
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
                      className={`grid grid-cols-2 items-end gap-x-2 py-3 first:bg-muted/50 @3xl:table-row ${
                        second ? '@min-[29rem]:grid-cols-4' : '@min-[22rem]:grid-cols-3'
                      }`}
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
