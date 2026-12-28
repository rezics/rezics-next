import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Sigma, SlidersHorizontal, BookmarkPlus } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { knowledgeControl } from '../workspace';
import { answerLabel, propertyLabel } from './labels';
import { FieldConditions, presenceSummary } from './conditions';
import { totalsCopy } from './totals-copy';
import { getLocale } from '../../paraglide/runtime.js';
import type { TableCopy } from './copy';
import { defaultView, stages, type ResearchTable, type Property, type View } from './records';

export function ViewControls({
  table: { properties = [], views = [], rows },
  resultCount,
  view,
  change,
  copy,
  save,
  totals,
}: {
  table: ResearchTable;
  resultCount: number;
  view: View;
  change: (view: View) => void;
  copy: TableCopy;
  save: () => void;
  totals: () => void;
}) {
  const { choices, sorts, groups, summary } = describeView(view, properties, copy);
  const canClear =
    view.text || view.year || view.status || view.sort || view.presence || Object.keys(view.where).length > 0;
  const saved = views.find((v) => v.view === view);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!!views.length && (
          <div className="min-w-0 flex-[1_1_10rem]">
            <ChoiceField
              wrap
              aria-label={m.library_view()}
              value={saved?.name ?? ''}
              items={[
                { value: '', label: copy.current, disabled: true },
                ...views.map(({ name }) => ({ value: name, label: name })),
              ]}
              onValueChange={(name) => change(views.find((v) => v.name === name)?.view ?? defaultView)}
            />
          </div>
        )}
        <Input
          type="search"
          autoComplete="off"
          maxLength={160}
          aria-label={copy.search}
          placeholder={views.length ? m.nav_search() : copy.search}
          className={
            views.length
              ? 'ui-control min-w-0 flex-[2_1_9rem] @md:flex-[2_1_18rem]'
              : 'ui-control min-w-0 flex-[2_1_18rem]'
          }
          value={view.text}
          onChange={(event) => change({ ...view, text: event.target.value })}
        />
        <Dialog>
          <DialogTrigger render={<Button variant="outline" className={knowledgeControl} />}>
            <SlidersHorizontal aria-hidden />
            {copy.organize}
          </DialogTrigger>
          <DialogContent className="@container gap-3 sm:max-w-3xl">
            <DialogTitle>{copy.organize}</DialogTitle>

            <div className="grid items-end gap-3 border-y border-border py-3 @md:grid-cols-2 @3xl:grid-cols-3">
              <div className="grid grid-cols-2 items-end gap-2 @md:contents">
                <ChoiceField<View['status']>
                  wrap
                  label={copy.status}
                  value={view.status}
                  items={[{ value: '', label: copy.all }, ...stages.map((value) => ({ value, label: copy[value] }))]}
                  onValueChange={(status) => change({ ...view, status })}
                />
                <span className="ui-control inline-flex items-center justify-end text-sm text-muted-foreground tabular-nums @md:hidden">
                  {copy.records} {resultCount} / {rows.length}
                </span>
              </div>
              <FieldConditions view={view} copy={copy} properties={properties} change={change} />
              <div className={view.sort ? 'grid grid-cols-2 items-end gap-2 @md:contents' : 'contents'}>
                <ChoiceField<View['sort']>
                  wrap
                  label={m.library_sort_by()}
                  items={sorts}
                  value={view.sort}
                  onValueChange={(sort) => change({ ...view, sort })}
                />
                {view.sort && (
                  <ChoiceField
                    wrap
                    aria-label={m.character_person_sort()}
                    items={[
                      { value: 'asc', label: m.sort_ascending() },
                      { value: 'desc', label: m.sort_descending() },
                    ]}
                    value={view.descending ? 'desc' : 'asc'}
                    onValueChange={(value) => change({ ...view, descending: value === 'desc' })}
                  />
                )}
              </div>
              {choices.length > 0 && (
                <ChoiceField<View['group']>
                  wrap
                  label={copy.group}
                  items={groups}
                  value={view.group}
                  onValueChange={(group) => change({ ...view, group, board: true })}
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
        <Button data-action="totals" variant="ghost" className={knowledgeControl} onClick={totals}>
          <Sigma aria-hidden />
          {totalsCopy[getLocale()].title}
        </Button>
        <Button data-action="save" variant="ghost" className={knowledgeControl} onClick={save}>
          <BookmarkPlus aria-hidden />
          {copy.saveView}
        </Button>
      </div>
      {(summary || view.text) && (
        <div className="flex items-center gap-2 text-sm">
          <span className="min-w-0 text-muted-foreground">{summary}</span>
          {canClear && (
            <Button
              className={knowledgeControl}
              variant="ghost"
              onClick={() => change({ ...defaultView, board: view.board, group: view.group })}
            >
              {m.rw_personal_clear()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function describeView(view: View, properties: Property[], copy: TableCopy) {
  const choices = properties.filter((p) => p.type === 'choice');
  const groups = [
    { value: 'status' as const, label: copy.status },
    ...choices.map((p) => ({ value: p.key, label: propertyLabel(p.name, copy) })),
  ];
  const sorts = [
    { value: '', label: copy.order },
    { value: 'title', label: copy.title },
    { value: 'year', label: copy.year },
    { value: 'status', label: copy.status },
    ...properties.map((p) => ({ value: p.key, label: propertyLabel(p.name, copy) })),
  ] as const;
  const summary = [
    view.status && copy[view.status],
    view.year,
    ...presenceSummary({ view, copy, properties }),
    ...properties.map((field) =>
      view.where[field.key] !== undefined
        ? `${propertyLabel(field.name, copy)} ${field.type === 'count' ? '≥' : field.type === 'text' ? '~' : '='} ${answerLabel(field, view.where[field.key])}`
        : '',
    ),
    view.sort && `${sorts.find((s) => s.value === view.sort)?.label} ${view.descending ? '↓' : '↑'}`,
    view.board && choices.length && `${copy.group} · ${groups.find((g) => g.value === view.group)?.label}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return { choices, sorts, groups, summary };
}
