import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ListFilter, Pin, Search, X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { getLocale } from '../paraglide/runtime.js';
import { productName } from '../shell/product-navigation';
import { m } from '../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { memoTag, validMemoTag, type MemoFilters } from './memo';
import { MemoTagChoices, type TagReader } from './memo-tag-choices';
import { knowledgeControl } from './workspace';
import { day, midnight } from './memo-days';

export function MemoFinder({
  filters,
  apply,
  embedded,
  journal,
  current,
  tagReader,
  revision,
}: {
  filters: MemoFilters;
  apply: (filters: MemoFilters) => void;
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
  const summary = [filters.q, !tagReader && filters.tag && '#' + filters.tag, dates].filter(Boolean);
  const active = !!(summary.length || filters.tag || filters.pinned || oldest);
  const close = () => {
    setError('');
    setExpanded(false);
    setComposing(false);
    toggle.current?.focus();
  };
  const root = useRef<HTMLDivElement>(null);
  const submit = (chosen?: string) => {
    if (!current()) return;
    const field = (name: string) =>
      root.current?.querySelector<HTMLInputElement>(`input[data-criteria=${name}]`)?.value;
    const q = String(field('q') ?? filters.q ?? '').trim();
    const tag = chosen ?? memoTag(String(field('tag') ?? filters.tag ?? ''));
    const from = String(field('from') ?? day(filters.from));
    const to = String(field('to') ?? day(filters.until, -1));
    if (tag && !validMemoTag(tag)) return setError(m.notes_workspace_tag_error());
    if ((from && to && from > to) || root.current?.querySelector('input[type=date]:invalid'))
      return setError(m.notes_workspace_date_error());
    close();
    apply({
      ...(q ? { q } : {}),
      ...(tag ? { tag } : {}),
      ...(from ? { from: midnight(from) } : {}),
      ...(to ? { until: midnight(to, true) } : {}),
      ...(filters.pinned ? { pinned: true } : {}),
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
        <div className="flex flex-wrap items-center gap-x-1">
          <Button
            type="button"
            variant={filters.pinned ? 'secondary' : 'ghost'}
            aria-pressed={!!filters.pinned}
            className={knowledgeControl}
            onClick={() => {
              const { pinned, ...rest } = filters;
              apply(pinned ? rest : { ...rest, pinned: true });
            }}
          >
            <Pin aria-hidden className={filters.pinned ? 'fill-current' : ''} />
            {m.notes_workspace_pinned()}
          </Button>
          <Button
            type="button"
            ref={toggle}
            variant={expanded || filters.tag || dates ? 'secondary' : 'ghost'}
            aria-expanded={expanded}
            className={knowledgeControl}
            onClick={() => {
              if (expanded) return close();
              setTagInput(filters.tag ?? '');
              setExpanded(true);
            }}
          >
            <ListFilter aria-hidden />
            {m.search_filters()}
          </Button>
          <Button
            type="button"
            className={knowledgeControl + ' ms-auto'}
            variant="ghost"
            onClick={() => {
              const { order, ...rest } = filters;
              apply(order === 'oldest' ? rest : { ...rest, order: 'oldest' });
            }}
          >
            {oldest ? <ArrowUpNarrowWide aria-hidden /> : <ArrowDownWideNarrow aria-hidden />}
            {oldest ? m.library_sort_oldest() : m.library_sort_newest()}
          </Button>
        </div>
      )}
      {!journal && expanded && (
        <div
          key={JSON.stringify([filters.tag, filters.from, filters.until])}
          className="grid min-w-0 gap-3 rounded-xl bg-muted/50 p-3 text-sm"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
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
      {active && (
        <div className="flex flex-wrap items-center gap-1 px-1 text-sm">
          {tagReader && filters.tag && (
            <Button
              type="button"
              variant="secondary"
              className={knowledgeControl + ' max-w-full whitespace-normal'}
              aria-label={m.notes_workspace_remove({ tag: filters.tag })}
              onClick={() => {
                close();
                const { tag, ...rest } = filters;
                apply(rest);
              }}
            >
              <bdi className="min-w-0 [overflow-wrap:anywhere]">#{filters.tag}</bdi>
              <X aria-hidden />
            </Button>
          )}
          {summary.map((text, index) => (
            <bdi className="max-w-full break-words rounded-md bg-muted px-2 py-1" key={index}>
              {text}
            </bdi>
          ))}
          {(!tagReader || summary.length > 0 || filters.pinned || oldest) && (
            <Button
              type="button"
              variant="ghost"
              className={knowledgeControl}
              onClick={() => {
                close();
                const query = root.current?.querySelector<HTMLInputElement>('input[data-criteria=q]');
                if (query) query.value = '';
                apply({});
              }}
            >
              <X aria-hidden />
              {m.refinement_clear()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
