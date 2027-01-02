import { pageClassificationLimits, type PageClassification, type PageFilter } from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { FilterButton, FilterChip, FilterSummary } from '@rezics/ui/filter-panel';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { optionLabel, optionText, selectedOptions, Toggle } from './options';

type Links = { policy: PageClassification; href: (filters: PageFilter) => string };

function filterWith(ids: string[], value: PageFilter) {
  const target: PageFilter = {};
  if (ids.length) {
    target.filters = ids.join(',');
    if (value.descendants) target.descendants = 'yes';
    if (ids.length > 1 && value.match === 'any') target.match = 'any';
  }
  return target;
}

export function ArticleFilters({ policy, value, href }: Links & { value: PageFilter }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<PageFilter>({});
  const ids = draft.filters?.split(',') ?? [];
  const applied = value.filters?.split(',') ?? [];
  const full = ids.length >= pageClassificationLimits.choices;
  if (!policy.fields.length && !applied.length) return null;
  function show() {
    setDraft(value);
    setOpen(true);
  }
  return (
    <>
      <FilterButton
        ref={trigger}
        label={m.collection_filters()}
        count={applied.length ? applied.length.toLocaleString(getLocale()) : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={show}
      />
      {applied.length > 0 && (
        <FilterSummary
          label={m.collection_filters()}
          moreLabel={(count) => m.search_filters_overflow({ count: count.toLocaleString(getLocale()) })}
          onMore={show}
          className="order-last basis-full"
        >
          {policy.fields.flatMap((field) =>
            selectedOptions(field, applied).map((option) => {
              const label = field.name + ' · ' + optionLabel(field, option);
              const rest = applied.filter((id) => id !== option.id);
              return (
                <FilterChip
                  key={option.id}
                  aria-label={m.rfm_remove_named({ name: label })}
                  href={href(filterWith(rest, value))}
                >
                  <bdi>{label}</bdi>
                </FilterChip>
              );
            }),
          )}
        </FilterSummary>
      )}
      <ResponsiveDialog
        id={id}
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => trigger.current ?? false}
        title={m.collection_filters()}
        description={m.blog_webfields_filter()}
        closeLabel={m.rcm_close()}
      >
        <div className="grid min-w-0 gap-4">
          {policy.fields.map((field) => (
            <fieldset key={field.id} className="min-w-0">
              <legend className="font-medium wrap-anywhere">
                <bdi>{field.name}</bdi>
              </legend>
              {field.options.map((option) => {
                const checked = ids.includes(option.id);
                return (
                  <Toggle
                    key={option.id}
                    checked={checked}
                    disabled={!checked && full}
                    onChange={(add) => {
                      const choices = add ? [...ids, option.id] : ids.filter((id) => id !== option.id);
                      const next = { ...draft };
                      if (choices.length) next.filters = choices.join(',');
                      else delete next.filters;
                      setDraft(next);
                    }}
                  >
                    {optionText(field, option)}
                  </Toggle>
                );
              })}
            </fieldset>
          ))}
          {full && (
            <p role="status" className="text-sm">
              {m.rcm_filter_limit()}
            </p>
          )}
          {ids.length > 1 && (
            <ChoiceField<'all' | 'any'>
              label={m.blog_webfields_match()}
              wrap
              value={draft.match ?? 'all'}
              items={[
                { value: 'all', label: m.rcm_all() },
                { value: 'any', label: m.rcm_any() },
              ]}
              onValueChange={(match) => setDraft({ ...draft, match })}
            />
          )}
          {policy.fields.some((field) => field.options.some((option) => option.parentId)) && (
            <Toggle
              checked={!!draft.descendants}
              onChange={(include) => {
                const next = { ...draft };
                if (include) next.descendants = 'yes';
                else delete next.descendants;
                setDraft(next);
              }}
            >
              {m.rcm_descendants()}
            </Toggle>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              className="ui-control me-auto"
              disabled={!ids.length}
              onClick={() => setDraft({})}
            >
              {m.collection_filter_clear()}
            </Button>
            <Button type="button" variant="outline" className="ui-control" onClick={() => setOpen(false)}>
              {m.action_cancel()}
            </Button>
            <a
              href={href(filterWith(ids, draft))}
              onClick={() => setOpen(false)}
              className={buttonVariants({ className: 'ui-control' })}
            >
              {m.collection_filter_apply()}
            </a>
          </div>
        </div>
      </ResponsiveDialog>
    </>
  );
}
