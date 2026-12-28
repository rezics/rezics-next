import { useLayoutEffect, useRef, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { exportCopy } from './csv-export-copy';
import { describeView } from './controls';
import { matchingRows, stages, type ResearchTable, type Stage, type Study, type View } from './records';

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
  review,
}: SelectionProps & {
  here: number;
  clear: () => void;
  exportChecked: () => void;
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
      <div className="grid w-full grid-cols-3 gap-1 @max-md:[&_button]:px-2 @max-md:[&_button]:text-center @md:flex @md:w-auto @md:flex-wrap">
        <Button className={knowledgeControl} variant="ghost" onClick={clear}>
          {m.library_selection_clear()}
        </Button>
        <Button className={knowledgeControl} variant="outline" data-action="exportChecked" onClick={exportChecked}>
          {exportCopy[getLocale()].exportChecked}
        </Button>
        <Button className={knowledgeControl} data-action="batch" onClick={review}>
          {m.library_selection_review()}
        </Button>
      </div>
    </div>
  );
}

const reviewSize = 6;

export function StatusReview({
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
  apply: (edit: { next: ResearchTable; included: Selection; status: Stage; count: number; pages: number }) => void;
}) {
  const [included, setIncluded] = useState(selected);
  const [status, setStatus] = useState<Stage | ''>('');
  const [confirmed, setConfirmed] = useState(false);
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLParagraphElement>(null);

  // Keep the original list stable while checking and unchecking across review pages.
  const records = table.rows.filter((row) => selected.has(row.id));
  const start = (page - 1) * reviewSize;
  const visible = records.slice(start, start + reviewSize);
  const changes = new Set(
    records.filter((row) => status && included.has(row.id) && row.status !== status).map((row) => row.id),
  );
  const next = {
    ...table,
    rows: table.rows.map((row) => (status && changes.has(row.id) ? { ...row, status } : row)),
  };
  const after = changes.size ? matchingRows(next, view) : matches;
  const summary = [view.text, describeView(view, table.properties ?? [], copy).summary].filter(Boolean).join(' · ');
  const locations = (rows: Study[]) => new Map(rows.map((row, i) => [row.id, Math.floor(i / pageSize) + 1]));
  const current = locations(matches);
  const future = locations(after);
  const hidden = [...changes].filter((id) => !current.has(id)).length;
  const allowed = changes.size > 0 && (!hidden || confirmed);
  const position = (page?: number) => (page ? m.library_window_number({ page }) : copy.hidden);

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
      <div className="grid items-center gap-3 @2xl:grid-cols-2">
        <ChoiceField<Stage | ''>
          wrap
          label={m.library_copy_new_status()}
          value={status}
          items={[
            { value: '', label: m.library_selection_choose(), disabled: true },
            ...stages.map((value) => ({ value, label: copy[value] })),
          ]}
          onValueChange={(value) => {
            setStatus(value);
            setConfirmed(false);
          }}
        />
        <div role="status" className="space-y-1 tabular-nums">
          <p className="font-medium">
            {m.board_layout_selected({ count: included.size })} · {m.notes_workspace_results()} {matches.length}
            {changes.size > 0 && after.length !== matches.length && ` → ${after.length}`}
          </p>
          {summary && (
            <p className="text-muted-foreground">
              <bdi>{summary}</bdi>
            </p>
          )}
          {status && (
            <p>{m.library_bulk_status_estimate({ changes: changes.size, already: included.size - changes.size })}</p>
          )}
        </div>
      </div>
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
                <span>
                  {copy[row.status]}
                  {status && changes.has(row.id) && (
                    <>
                      {' '}
                      → <strong>{copy[status]}</strong>
                    </>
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
      <Button
        className={knowledgeControl}
        disabled={!allowed}
        onClick={() => {
          if (allowed && status)
            apply({ next, included, status, count: changes.size, pages: Math.ceil(after.length / pageSize) });
        }}
      >
        {m.editor_apply()}
        {status && ` · ${copy[status]} × ${changes.size}`}
      </Button>
    </section>
  );
}
