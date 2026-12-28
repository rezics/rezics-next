import { useLayoutEffect, useRef, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { sourceCopy } from './source-copy';
import { exportCopy } from './csv-export-copy';
import { describeView } from './controls';
import { useTableDeparture } from './editor';
import { propertyLabel } from './labels';
import { FillInput, fillLabel, planFill } from './property-fill';
import { totalsCopy } from './totals-copy';
import { fillCopy } from './property-fill-copy';
import { matchingRows, stages, type ResearchTable, type PropertyKey, type Study, type View } from './records';

const includeHidden = {
  en: 'Also change selected records outside these filters',
  'zh-Hans': '同时更改筛选结果之外的已选记录',
  'zh-Hant': '一併變更篩選結果以外的已選記錄',
  de: 'Ausgewählte Einträge außerhalb dieser Filter ebenfalls ändern',
  es: 'Cambiar también los registros seleccionados fuera de estos filtros',
  fr: 'Modifier aussi les fiches sélectionnées hors de ces filtres',
  ja: '絞り込み結果に含まれない選択済みの記録も変更する',
  ko: '필터 결과에 없는 선택한 기록도 변경',
};

export type Selection = ReadonlySet<number>;

export function pick(selected: Selection, rows: Study[], checked: boolean) {
  const next = new Set(selected);
  for (const { id } of rows) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return next;
}

export function RecordCheck({
  row,
  selected,
  change,
}: {
  row: Study;
  selected: Selection;
  change: (next: Selection) => void;
}) {
  return (
    <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
      <Checkbox
        aria-label={`${m.favorites_select()} #${row.id} · ${row.title}`}
        checked={selected.has(row.id)}
        onCheckedChange={(checked) => change(pick(selected, [row], checked))}
      />
    </label>
  );
}

type SelectionProps = {
  matches: Study[];
  copy: TableCopy;
  selected: Selection;
};

export function SelectionBar({
  here,
  matches,
  copy,
  selected,
  clear,
  exportChecked,
  sources,
  review,
}: SelectionProps & {
  here: number;
  clear: () => void;
  exportChecked: () => void;
  sources: (() => void) | undefined;
  review: () => void;
}) {
  const outside = selected.size - matches.filter((row) => selected.has(row.id)).length;
  return (
    <div className="z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border bg-background py-2 text-sm [@media(min-height:36rem)]:sticky bottom-0">
      <div role="status" className="tabular-nums">
        <strong>{m.library_selection_page_count({ total: selected.size, here })}</strong>
        {outside > 0 && (
          <span>
            {' '}
            · {copy.hidden} · {outside}
          </span>
        )}
      </div>
      <div
        className={`grid w-full ${sources ? 'grid-cols-2' : 'grid-cols-3'} gap-1 @max-md:[&_button]:px-2 @max-md:[&_button]:text-center @md:flex @md:w-auto @md:flex-wrap`}
      >
        <Button className={knowledgeControl} variant="ghost" onClick={clear}>
          {m.library_selection_clear()}
        </Button>
        <Button className={knowledgeControl} variant="outline" data-action="exportChecked" onClick={exportChecked}>
          {exportCopy[getLocale()].exportChecked}
        </Button>
        {sources && (
          <Button className={knowledgeControl} variant="outline" data-action="sources" onClick={sources}>
            {sourceCopy[getLocale()].action}
          </Button>
        )}
        <Button className={knowledgeControl} data-action="batch" onClick={review}>
          {m.library_selection_review()}
        </Button>
      </div>
    </div>
  );
}

const reviewSize = 6;

export function BatchReview({
  table,
  view,
  matches,
  selected,
  copy,
  pageSize,
  close,
  apply,
}: SelectionProps & {
  table: ResearchTable;
  view: View;
  pageSize: number;
  close: () => void;
  apply: (edit: { next: ResearchTable; included: Selection; label: string; count: number; pages: number }) => void;
}) {
  const [included, setIncluded] = useState(selected);
  const [field, setField] = useState<'status' | PropertyKey>('status');
  const [raw, setRaw] = useState('');
  const [replace, setReplace] = useState(false);
  const [origin] = useState({ table, selected, view });
  const words = fillCopy[getLocale()];
  const properties = table.properties ?? [];
  const property = properties.find((p) => p.key === field);
  const status = field === 'status' ? stages.find((stage) => stage === raw) : undefined;
  const [confirmed, setConfirmed] = useState(false);
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLParagraphElement>(null);
  useTableDeparture(!!raw, copy);

  // Keep the original list stable while checking and unchecking across review pages.
  const records = table.rows.filter((row) => selected.has(row.id));
  const start = (page - 1) * reviewSize;
  const visible = records.slice(start, start + reviewSize);
  // This panel is exclusive. A replacement file or a different selection must start a new review.
  const stale =
    table !== origin.table ||
    selected !== origin.selected ||
    view !== origin.view ||
    records.length !== selected.size ||
    (field !== 'status' && !property);
  const plan = property && planFill(property, raw, records, included, replace);
  const changes = plan?.changes ?? new Map<number, Study>();
  if (status) {
    for (const row of records) {
      if (included.has(row.id) && row.status !== status) changes.set(row.id, { ...row, status });
    }
  }
  const next = { ...table, rows: table.rows.map((row) => changes.get(row.id) ?? row) };
  const label = property ? propertyLabel(property.name, copy) : status ? copy[status] : '';
  const after = changes.size ? matchingRows(next, view) : matches;
  const summary = [view.text, describeView(view, table.properties ?? [], copy).summary].filter(Boolean).join(' · ');
  const locations = (rows: Study[]) => new Map(rows.map((row, i) => [row.id, Math.floor(i / pageSize) + 1]));
  const current = locations(matches);
  const future = locations(after);
  const hidden = [...changes.keys()].filter((id) => !current.has(id)).length;
  const allowed = !stale && changes.size > 0 && (!hidden || confirmed);
  const position = (page?: number) => (page ? m.library_window_number({ page }) : copy.hidden);

  function edit(value: string) {
    setRaw(value);
    setReplace(false);
    setConfirmed(false);
  }

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  return (
    <section className="space-y-3 border-t border-border pt-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold">
          {m.library_selection_review()}
        </h2>
        <Button className={knowledgeControl} variant="ghost" onClick={close}>
          {m.editor_cancel()}
        </Button>
      </div>
      {stale && <p role="alert">{exportCopy[getLocale()].stale}</p>}
      <div className="grid items-start gap-3 @2xl:grid-cols-2">
        <div className={properties.length ? 'grid min-w-0 gap-3 @sm:grid-cols-2' : ''}>
          {properties.length > 0 && (
            <ChoiceField<'status' | PropertyKey>
              wrap
              label={m.candidate_field()}
              value={field}
              items={[
                { value: 'status', label: copy.status },
                ...properties.map((p) => ({ value: p.key, label: propertyLabel(p.name, copy) })),
              ]}
              onValueChange={(key) => {
                if (key === field) return;
                setField(key);
                edit('');
                setPage(1);
              }}
            />
          )}
          {property ? (
            <FillInput key={property.key} field={property} raw={raw} change={edit} />
          ) : (
            <ChoiceField
              wrap
              label={m.library_copy_new_status()}
              value={status ?? ''}
              items={[
                { value: '', label: m.library_selection_choose(), disabled: true },
                ...stages.map((value) => ({ value, label: copy[value] })),
              ]}
              onValueChange={edit}
            />
          )}
        </div>
        <div role="status" className="space-y-1 tabular-nums">
          <p className="font-medium">
            {m.board_layout_selected({ count: included.size })}
            {included.size < records.length && ` · ${m.notes_import_skipped()} ${records.length - included.size}`}
            {' · '}
            {m.notes_workspace_results()} {matches.length}
            {changes.size > 0 && after.length !== matches.length && ` → ${after.length}`}
          </p>
          {summary && (
            <p className="text-muted-foreground">
              <bdi>{summary}</bdi>
            </p>
          )}
          {plan && (
            <p>
              {plan.value === undefined ? totalsCopy[getLocale()].missing : words.fill} {plan.blanks}
              {plan.existing > 0 && ` · ${replace ? words.replace : words.kept} ${plan.existing}`}
              {plan.same > 0 && ` · ${words.same} ${plan.same}`}
            </p>
          )}
          {status && (
            <p>{m.library_bulk_status_estimate({ changes: changes.size, already: included.size - changes.size })}</p>
          )}
        </div>
      </div>
      {plan && plan.value !== undefined && plan.existing > 0 && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 ps-3.5 font-medium">
          <Checkbox
            checked={replace}
            onCheckedChange={(value) => {
              setReplace(value);
              setConfirmed(false);
            }}
          />
          {words.replace} · {plan.existing}
        </label>
      )}
      <p ref={list} tabIndex={-1} className="scroll-mt-20 tabular-nums text-muted-foreground">
        {copy.order} · {start + 1}–{start + visible.length} / {records.length}
      </p>
      <ul className="divide-y divide-border border-y border-border">
        {visible.map((row) => {
          const beforePage = current.get(row.id);
          const afterPage = future.get(row.id);
          return (
            <li key={row.id} className="flex items-start py-1">
              <RecordCheck
                row={row}
                selected={included}
                change={(next) => {
                  setIncluded(next);
                  setReplace(false);
                  setConfirmed(false);
                }}
              />
              <div className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-1 py-2 @2xl:grid-cols-[2fr_1fr_1fr]">
                <div className="min-w-0">
                  <p className="font-medium">
                    #{row.id} · <bdi>{row.title}</bdi>
                  </p>
                  <p className="text-muted-foreground">
                    <bdi>{row.source}</bdi>
                    {row.source && row.year && ' · '}
                    {row.year}
                  </p>
                </div>
                <span className="min-w-0">
                  <bdi className="whitespace-pre-wrap">
                    {property ? fillLabel(property, row.answers?.[property.key]) : copy[row.status]}
                  </bdi>
                  {!included.has(row.id) ? (
                    <span className="text-muted-foreground"> · {m.notes_import_skipped()}</span>
                  ) : (
                    changes.has(row.id) && (
                      <>
                        {' '}
                        →{' '}
                        <strong>
                          <bdi className="whitespace-pre-wrap">
                            {property ? fillLabel(property, plan?.value) : label}
                          </bdi>
                        </strong>
                      </>
                    )
                  )}
                </span>
                <span className="text-muted-foreground">
                  {position(beforePage)}
                  {beforePage !== afterPage && (
                    <>
                      {' '}
                      → <strong className="text-foreground">{position(afterPage)}</strong>
                    </>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {records.length > reviewSize && (
        <CataloguePageNavigation
          page={page}
          pages={Math.ceil(records.length / reviewSize)}
          onPageChange={(next) => {
            setPage(next);
            list.current?.focus();
          }}
          labels={{
            navigation: m.library_selection_review(),
            previous: m.prq_previous(),
            next: m.prq_next(),
            page: (number) => m.library_window_number({ page: number }),
          }}
        />
      )}
      {hidden > 0 && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 ps-3 font-medium">
          <Checkbox checked={confirmed} onCheckedChange={setConfirmed} />
          {includeHidden[getLocale()]} · {hidden}
        </label>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {property && plan?.value !== undefined && (
          <p className="min-w-0">
            <bdi>{label}</bdi> →{' '}
            <strong className="whitespace-pre-wrap">
              <bdi>{fillLabel(property, plan.value)}</bdi>
            </strong>
          </p>
        )}
        <Button
          className={knowledgeControl}
          disabled={!allowed}
          onClick={() => {
            if (allowed)
              apply({
                next,
                included,
                label: property ? `${label} · ${copy.records}` : label,
                count: changes.size,
                pages: Math.ceil(after.length / pageSize),
              });
          }}
        >
          {m.editor_apply()}
          {label && ` · ${property ? copy.records : label} × ${changes.size}`}
        </Button>
      </div>
    </section>
  );
}
