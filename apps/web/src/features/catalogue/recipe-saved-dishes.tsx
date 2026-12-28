import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { readOriginalSubjectWindow } from '../../subject/preview-lookup';
import { candidateContext } from './candidate-context';
import { recipeCorrectionHref } from './recipe-current-visit';
import type { SavedDish, SavedDishes } from './recipe-guide';

export function dishSummary(dish: SavedDish, locale: string) {
  const o = { locale: locale as never };
  return [
    m.recipe_step_title({ number: String(dish.ordinal) }, o),
    dish.side ? m.recipe_adapt_name({ side: dish.side }, o) : m.recipe_cook_original({}, o),
    dish.servings && m.recipe_cook_servings({}, o) + ' ' + dish.servings,
    m.recipe_cook_progress({ done: dish.rows.filter((row) => row.checked).length, total: dish.rows.length }, o),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function SavedDishIssue({
  saved,
  locale,
  onReload,
}: {
  saved: SavedDishes;
  locale: string;
  onReload: (keyboard: boolean) => void;
}) {
  const o = { locale: locale as never };
  const reload = useRef<HTMLButtonElement>(null);
  const wasBlocked = useRef(saved.blocked);
  // A failed action can disappear (Forget) or become disabled (Finish).
  useLayoutEffect(() => {
    const button = reload.current;
    if (!wasBlocked.current && button && !button.closest('[inert], [aria-hidden="true"]')) button.focus();
    wasBlocked.current = saved.blocked;
  }, [saved.blocked]);
  if (!saved.issue) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <p role="alert" className="min-w-0 flex-auto wrap-anywhere sm:flex-1">
        {saved.issue === 'changed'
          ? m.recipe_guide_conflict({}, o)
          : saved.issue === 'read'
            ? m.recipe_guide_unreadable({}, o)
            : m.recipe_guide_failed({}, o)}
      </p>
      {saved.blocked && (
        <Button
          ref={reload}
          type="button"
          variant="outline"
          className="h-auto min-h-11 max-w-full whitespace-normal"
          onClick={(event) => {
            if (saved.reload()) onReload(event.detail === 0);
          }}
        >
          {m.recipe_guide_reload({}, o)}
        </Button>
      )}
    </div>
  );
}

export function SavedDishList({
  saved,
  recipe,
  title,
  locale,
}: {
  saved: SavedDishes;
  recipe: string;
  title: string;
  locale: string;
}) {
  const o = { locale: locale as never };
  const [open, setOpen] = useState(false);
  const label = useId();
  const ids = saved.items.map((item) => item.recipe).filter((id) => id !== recipe);
  const previews = useQuery({
    queryKey: ['recipe-cooking-titles', locale, ids],
    enabled: open && ids.length > 0,
    queryFn: ({ signal }) => readOriginalSubjectWindow(ids, null, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (!saved.items.length) return null;
  return (
    <NativeDisclosure
      label={m.recipe_guide_dishes({ count: saved.items.length }, o)}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <ul className="divide-y border-y">
        {saved.items.map((item, index) => {
          const current = item.recipe === recipe;
          const target = previews.data?.get(item.recipe);
          const href =
            target?.types.includes('schema:Recipe') &&
            recipeCorrectionHref({ id: item.recipe, label: target.title }, locale, { context: candidateContext });
          return (
            <li key={item.recipe} className="flex min-w-0 items-center gap-3 py-2 text-sm">
              <div className="min-w-0 flex-1 wrap-anywhere" id={label + index}>
                {current ? (
                  <bdi className="font-medium">{title}</bdi>
                ) : href && target ? (
                  <a
                    className="inline-flex min-h-11 items-center font-medium text-destination underline underline-offset-4"
                    href={href}
                  >
                    <bdi>{target.title}</bdi>
                  </a>
                ) : previews.isFetching ? (
                  m.recipe_guide_loading_titles({}, o)
                ) : (
                  m.candidate_value_unavailable({}, o)
                )}
                <p className="text-muted-foreground">{dishSummary(item, locale)}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                aria-describedby={label + index}
                onClick={(event) => {
                  if (!saved.replace(item.recipe) || event.detail !== 0) return;
                  const list = event.currentTarget.closest('details');
                  const remaining = saved.items.length > 1 ? list : list?.parentElement?.closest('details');
                  remaining?.querySelector('summary')?.focus();
                }}
              >
                {m.recipe_guide_forget({}, o)}
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">{m.recipe_guide_local({}, o)}</p>
      {previews.isError && (
        <Button type="button" variant="link" onClick={() => void previews.refetch()}>
          {m.catalogue_create_retry({}, o)}
        </Button>
      )}
    </NativeDisclosure>
  );
}
