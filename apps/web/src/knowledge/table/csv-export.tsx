import { ArrowDown, ArrowUp } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { knowledgeControl } from '../workspace';
import type { Selection } from './batch';
import type { TableCopy } from './copy';
import { describeView } from './controls';
import { exportCopy } from './csv-export-copy';
import { CsvDelivery } from './csv-delivery';
import { cell, exportColumns, project } from './csv-output';
import { distinct, type ResearchTable, type Study, type View } from './records';

type Scope = 'checked' | 'matches' | 'all' | 'template';

export function CsvExport({
  table,
  checked,
  matches,
  view,
  copy,
  close,
}: {
  table: ResearchTable;
  checked: Selection;
  matches: Study[];
  view: View;
  copy: TableCopy;
  close: () => void;
}) {
  const words = exportCopy[getLocale()];
  const properties = table.properties ?? [];
  const [columns, setColumns] = useState(() => exportColumns(copy, properties));
  const [scope, setScope] = useState<Scope>(checked.size ? 'checked' : table.rows.length ? 'matches' : 'template');
  const [review, setReview] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const prefix = useId();
  // Resolve live IDs in the same file order as Review selection, independent of the board or current page.
  const records = table.rows.filter(({ id }) => checked.has(id));
  const outside = new Set(checked);
  for (const { id } of matches) outside.delete(id);
  const stale = scope === 'checked' && records.length !== checked.size;
  const options = {
    checked: `${words.checked} · ${copy.order} · ${records.length}`,
    matches: `${words.matches} · ${matches.length}`,
    all: `${words.all} · ${table.rows.length}`,
    template: words.template,
  };
  const rows = { checked: records, matches, all: table.rows, template: [] }[scope];
  const selected = columns.filter((column) => column.checked);
  const duplicate = !distinct(selected.map((column) => column.header));
  const empty = scope !== 'template' && !rows.length;
  const summary =
    scope === 'matches' &&
    [view.text, describeView({ ...view, board: false }, properties, copy).summary || copy.order]
      .filter(Boolean)
      .join(' · ');

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, [review]);

  function move(index: number, target: number) {
    const next = columns.slice();
    next[index] = columns[target]!;
    next[target] = columns[index]!;
    setColumns(next);
  }

  return (
    <section className="space-y-3 border-t border-border pt-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold">
          {words.action}
          {review && ` · ${m.rw_knowledge_preview()}`}
        </h2>
        <Button className={knowledgeControl} variant="ghost" onClick={close}>
          {m.editor_workbench_close()}
        </Button>
      </div>
      {review && !stale && !empty ? (
        <CsvDelivery
          copy={copy}
          scope={options[scope]}
          selection={scope === 'checked' ? { records, outside } : undefined}
          omitted={table.rows.length - rows.length}
          references={rows.filter((row) => row.reference).length}
          skipped={columns.filter((column) => !column.checked).map((column) => column.label)}
          output={project(rows, selected)}
          back={() => setReview(false)}
        />
      ) : (
        <>
          <div className="grid items-center gap-2 @2xl:grid-cols-2 @2xl:gap-5">
            <ChoiceField<Scope>
              wrap
              label={copy.records}
              items={(['checked', 'matches', 'all', 'template'] as const).map((value) => ({
                value,
                label: options[value],
                disabled: value === 'checked' && !checked.size,
              }))}
              value={scope}
              onValueChange={setScope}
            />
            {scope === 'checked' ? (
              <p role="status" className="tabular-nums">
                {m.notes_workspace_results()} {matches.length} · {copy.hidden} · {outside.size}
              </p>
            ) : (
              summary && <bdi className="text-muted-foreground">{summary}</bdi>
            )}
          </div>
          {stale ? <p role="alert">{words.stale}</p> : empty && <p role="status">{m.editor_workbench_no_matches()}</p>}
          <h3 className="font-semibold" aria-live="polite">
            {m.library_columns()} · {selected.length} / {columns.length}
          </h3>
          <div className="divide-y divide-border border-y border-border">
            {columns.map((column, index) => {
              const { key, label, checked } = column;
              const order = selected.indexOf(column);
              const example = rows.find((row) => cell(row, key) !== '');
              const id = `${prefix}-${key}`;
              return (
                <div
                  key={key}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1 pl-2 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_6rem]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Checkbox
                      id={id}
                      checked={checked}
                      onCheckedChange={(value) =>
                        setColumns(columns.map((c) => (c === column ? { ...c, checked: value } : c)))
                      }
                    />
                    <FieldLabel htmlFor={id} className="min-h-11 min-w-0 flex-1 cursor-pointer">
                      <bdi>{label}</bdi>
                    </FieldLabel>
                  </div>
                  <p
                    className="col-start-1 row-start-2 line-clamp-2 min-w-0 whitespace-pre-wrap pl-7 text-muted-foreground @2xl:col-start-2 @2xl:row-start-1 @2xl:pl-0"
                    dir="auto"
                  >
                    {example ? (
                      <>
                        <span className="tabular-nums">#{example.id} · </span>
                        <bdi>{cell(example, key)}</bdi>
                      </>
                    ) : scope === 'template' ? (
                      column.header
                    ) : (
                      '—'
                    )}
                  </p>
                  {checked && (
                    <div className="col-start-2 row-start-1 flex items-center justify-end @2xl:col-start-3">
                      <span className="tabular-nums text-muted-foreground">{order + 1}</span>
                      {([-1, 1] as const).map((step) => {
                        const target = selected[order + step];
                        const Icon = step < 0 ? ArrowUp : ArrowDown;
                        const title = step < 0 ? m.editor_preferences_move_up() : m.editor_preferences_move_down();
                        return (
                          <Button
                            key={step}
                            size="icon"
                            className="ui-touch-target"
                            variant="ghost"
                            title={title}
                            aria-label={`${title} · ${label}`}
                            aria-disabled={!target}
                            onClick={() => target && move(index, columns.indexOf(target))}
                          >
                            <Icon aria-hidden className={!target ? 'opacity-30' : undefined} />
                          </Button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {duplicate && <p role="alert">{words.duplicate}</p>}
          <Button
            className={knowledgeControl}
            disabled={stale || empty || !selected.length || duplicate}
            onClick={() => setReview(true)}
          >
            {m.rw_knowledge_preview()} CSV
          </Button>
        </>
      )}
    </section>
  );
}
