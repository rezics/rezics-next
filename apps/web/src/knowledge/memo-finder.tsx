import { ResourceDetailsDialog } from '../resource-details';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ListChecks, Pin, Search, X } from 'lucide-react';
import { FilterButton } from '@rezics/ui/filter-panel';
import { Menu } from '@rezics/ui/menu';
import { SortMenu } from '@rezics/ui/sort-selector';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { getLocale } from '../paraglide/runtime.js';
import { productName } from '../shell/product-navigation';
import { m } from '../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { memoTag, validMemoTag } from './memo';
import type { MemoCriteria } from './memo-return';
import { MemoTagChoices, type TagReader } from './memo-tag-choices';
import { knowledgeControl } from './workspace';
import { day, midnight } from './memo-days';

const quickChoice = 'px-1 @max-[22rem]/criteria:[&>span:not([aria-hidden])]:sr-only';

export function MemoFinder({
  filters,
  apply,
  embedded,
  journal,
  current,
  tagReader,
  revision,
}: {
  filters: MemoCriteria;
  apply: (filters: MemoCriteria) => void;
  embedded: boolean;
  journal?: 'day' | 'week' | undefined;
  current: () => boolean;
  tagReader?: TagReader | undefined;
  revision: number;
}) {
  const [tagInput, setTagInput] = useState(filters.tag ?? '');
  const [composing, setComposing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState('');
  const toggle = useRef<HTMLButtonElement>(null);
  const latest = useRef({ current, apply });
  useLayoutEffect(() => {
    latest.current = { current, apply };
  }, [current, apply]);
  const visit = useId();
  const label =
    journal === 'week' ? m.notes_week_search() : journal ? m.notes_daily_search() : m.notes_workspace_search();
  const scopeLabel = productName('notes', getLocale());
  const header = useRegisterHeaderSearchPreset(
    useMemo(
      () =>
        embedded
          ? null
          : {
              isCurrent: () => latest.current.current(),
              list: {
                label,
                scopeLabel,
                compactPlaceholder: label,
                maxLength: 128,
                spellCheck: false,
                query: filters.q ?? '',
                draftKey: visit,
                onSubmit(text: string) {
                  if (!latest.current.current()) return;
                  const { q: _, ...rest } = filters;
                  const q = text.trim();
                  latest.current.apply(q ? { ...rest, q } : rest);
                },
              },
            },
      [embedded, filters, label, scopeLabel, visit],
    ),
  );
  const oldest = filters.order === 'oldest';
  const dates = journal
    ? ''
    : filters.from && filters.until
      ? day(filters.from) + ' – ' + day(filters.until, -1)
      : filters.from
        ? m.notes_workspace_from() + ' ' + day(filters.from)
        : filters.until
          ? m.notes_workspace_through() + ' ' + day(filters.until, -1)
          : '';
  const count = [filters.tag, filters.alsoTag, dates].filter(Boolean).length;
  const criteria = count + [filters.q, filters.pinned, filters.tasks, oldest].filter(Boolean).length;
  const tasks = {
    open: m.notes_tasks_open(),
    done: m.notes_tasks_done(),
    any: m.notes_tasks_any(),
  };
  const close = () => {
    setError('');
    setExpanded(false);
    setComposing(false);
    toggle.current?.focus();
  };
  const criteriaPanel = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  function clear(keys?: (keyof MemoCriteria)[]) {
    close();
    const query = root.current?.querySelector<HTMLInputElement>('input[data-criteria=q]');
    if (query && (!keys || keys.includes('q'))) query.value = '';
    const next: MemoCriteria = keys ? { ...filters } : {};
    for (const key of keys ?? []) delete next[key];
    apply(next);
  }
  useLayoutEffect(() => {
    setExpanded(false);
    setComposing(false);
    setError('');
  }, [filters.tag, filters.alsoTag]);
  const submit = (chosen?: string) => {
    if (!current()) return;
    const field = (name: string) =>
      (name === 'q' ? root : criteriaPanel).current?.querySelector<HTMLInputElement>(`input[data-criteria=${name}]`)
        ?.value;
    const q = String(field('q') ?? filters.q ?? '').trim();
    const tag = chosen ?? memoTag(String(field('tag') ?? filters.tag ?? ''));
    const alsoTag = memoTag(field('also') ?? filters.alsoTag ?? '');
    const from = String(field('from') ?? day(filters.from));
    const to = String(field('to') ?? day(filters.until, -1));
    if ((tag && !validMemoTag(tag)) || (alsoTag && !validMemoTag(alsoTag)))
      return setError(m.notes_workspace_tag_error());
    if (alsoTag && (!tag || tag.toLowerCase() === alsoTag.toLowerCase())) return setError(m.notes_filter_distinct());
    if ((from && to && from > to) || criteriaPanel.current?.querySelector('input[type=date]:invalid'))
      return setError(m.notes_workspace_date_error());
    close();
    apply({
      ...(q ? { q } : {}),
      ...(tag ? { tag } : {}),
      ...(alsoTag ? { alsoTag } : {}),
      ...(from ? { from: midnight(from) } : {}),
      ...(to ? { until: midnight(to, true) } : {}),
      ...(filters.pinned ? { pinned: true } : {}),
      ...(filters.tasks ? { tasks: filters.tasks } : {}),
      ...(oldest ? { order: 'oldest' } : {}),
    });
  };
  return (
    <div
      className="min-w-0 space-y-1"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          event.stopPropagation();
          submit();
        }
      }}
    >
      {!header && (
        <div className="flex items-center gap-1">
          <Input
            key={filters.q ?? ''}
            data-criteria="q"
            type="search"
            maxLength={128}
            aria-label={label}
            placeholder={label}
            autoComplete="off"
            spellCheck={false}
            defaultValue={filters.q}
          />
          <Button
            type="button"
            onClick={() => submit()}
            size="icon"
            variant="ghost"
            className="ui-touch-target"
            aria-label={m.search_submit()}
          >
            <Search aria-hidden />
          </Button>
        </div>
      )}
      {!journal && (
        <div className="@container/criteria flex flex-wrap items-center gap-x-0.5">
          <ToolbarButton
            variant={filters.pinned ? 'secondary' : 'ghost'}
            aria-pressed={!!filters.pinned}
            className={quickChoice}
            title={m.notes_workspace_pinned()}
            onClick={() => {
              const { pinned, ...rest } = filters;
              apply(pinned ? rest : { ...rest, pinned: true });
            }}
            label={m.notes_workspace_pinned()}
            icon={<Pin className={filters.pinned ? 'size-4 fill-current' : 'size-4'} />}
          />
          <Menu
            title={m.notes_tasks_title()}
            trigger={
              <ToolbarButton
                className={quickChoice}
                title={m.notes_tasks_title()}
                variant={filters.tasks ? 'secondary' : 'ghost'}
                icon={<ListChecks className="size-4" />}
                label={m.notes_tasks_title()}
                disclosure
              />
            }
            entries={[
              {
                type: 'radio',
                label: m.notes_tasks_title(),
                value: filters.tasks ?? 'all',
                options: [
                  { value: 'all', label: m.notes_tasks_all() },
                  { value: 'open', label: tasks.open },
                  { value: 'done', label: tasks.done },
                  { value: 'any', label: tasks.any },
                ],
                onValueChange(value) {
                  if (!current()) return;
                  const { tasks: _, ...rest } = filters;
                  if (value === 'all') apply(rest);
                  else if (value === 'open' || value === 'done' || value === 'any') apply({ ...rest, tasks: value });
                },
              },
            ]}
          />
          <SortMenu
            className="ms-auto px-1"
            label={m.library_sort_by()}
            value={oldest ? 'oldest' : 'newest'}
            options={[
              { value: 'newest', label: m.library_sort_newest() },
              { value: 'oldest', label: m.library_sort_oldest() },
            ]}
            onValueChange={(value) => {
              if (!current()) return;
              const { order, ...rest } = filters;
              apply(value === 'oldest' ? { ...rest, order: 'oldest' } : rest);
            }}
          />
          <FilterButton
            ref={toggle}
            aria-haspopup="dialog"
            aria-expanded={expanded}
            onClick={() => {
              setTagInput(filters.tag ?? '');
              setExpanded(true);
            }}
            count={count ? count.toLocaleString(getLocale()) : undefined}
            label={m.search_filters()}
          />
        </div>
      )}
      {!journal && (
        <ResourceDetailsDialog
          label={m.search_filters()}
          triggerRef={toggle}
          open={expanded}
          onOpenChange={(next) => {
            if (!next) close();
          }}
        >
          {expanded && (
            <div
              ref={criteriaPanel}
              key={JSON.stringify([filters.tag, filters.alsoTag, filters.from, filters.until])}
              className="grid min-w-0 gap-3 rounded-xl bg-muted/50 p-3 text-sm"
            >
              <label className="grid gap-1">
                {m.notes_workspace_tag()}
                <Input
                  data-criteria="tag"
                  maxLength={96}
                  value={tagInput}
                  placeholder={tagReader ? m.notes_tag_prefix() : undefined}
                  onChange={(event) => setTagInput(event.currentTarget.value)}
                  onCompositionStart={() => setComposing(true)}
                  onCompositionEnd={() => setComposing(false)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              {tagReader && !composing && (
                <MemoTagChoices
                  key={revision}
                  reader={tagReader}
                  input={tagInput}
                  choose={(label) => {
                    setTagInput(label);
                    submit(label);
                  }}
                />
              )}
              {(!embedded || filters.alsoTag) && (
                <label className="grid gap-1">
                  {m.notes_filter_also()}
                  <Input
                    data-criteria="also"
                    maxLength={96}
                    defaultValue={filters.alsoTag}
                    placeholder={m.notes_filter_exact()}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <label className="grid min-w-0 flex-auto gap-1">
                  {m.notes_workspace_from()}
                  <Input
                    type="date"
                    data-criteria="from"
                    min="0001-01-02"
                    max="9999-12-30"
                    defaultValue={day(filters.from)}
                  />
                </label>
                <label className="grid min-w-0 flex-auto gap-1">
                  {m.notes_workspace_through()}
                  <Input
                    type="date"
                    data-criteria="to"
                    min="0001-01-01"
                    max="9999-12-30"
                    defaultValue={day(filters.until, -1)}
                  />
                </label>
              </div>
              {error && <p role="alert">{error}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={() => submit()} className={knowledgeControl}>
                  {m.search_apply()}
                </Button>
                <Button type="button" variant="ghost" onClick={close} className={knowledgeControl}>
                  {m.editor_cancel()}
                </Button>
              </div>
            </div>
          )}
        </ResourceDetailsDialog>
      )}
      {criteria > 0 && (
        <div className="flex flex-wrap items-center gap-1 px-1 text-sm">
          {filters.tasks && <FilterChip label={tasks[filters.tasks]} clear={() => clear(['tasks'])} />}
          {filters.tag && (
            <FilterChip
              label={'#' + filters.tag}
              action={filters.alsoTag ? m.notes_filter_both_clear() : undefined}
              clear={() => clear(['tag', 'alsoTag'])}
            />
          )}
          {filters.alsoTag && (
            <FilterChip label={m.notes_filter_also() + ' #' + filters.alsoTag} clear={() => clear(['alsoTag'])} />
          )}
          {filters.q && <FilterChip label={filters.q} clear={() => clear(['q'])} />}
          {dates && <FilterChip label={dates} clear={() => clear(['from', 'until'])} />}
          {criteria > 1 && (
            <Button type="button" variant="ghost" className={knowledgeControl} onClick={() => clear()}>
              <X aria-hidden />
              {m.refinement_clear()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function FilterChip({ label, clear, action }: { label: string; clear: () => void; action?: string | undefined }) {
  return (
    <Button
      type="button"
      variant="secondary"
      className={knowledgeControl}
      aria-label={action ? label + ' · ' + action : m.notes_filter_clear({ label })}
      title={action}
      onClick={clear}
    >
      <bdi className="min-w-0 [overflow-wrap:anywhere]">{label}</bdi>
      <X aria-hidden />
    </Button>
  );
}
