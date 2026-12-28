import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { RecipeRead } from './recipe-editor';
import {
  ingredientWindow,
  type MaterialWindow,
  type MaterialPage,
  type MaterialSelection,
  type ReadMaterials,
  type RetiredRecipe,
} from './recipe-materials';

export function RecipeMaterialReader({
  recipe,
  locale,
  read,
  apply,
  render,
  retire,
  children,
  shopping,
}: {
  children?: ReactNode;
  shopping?: boolean;
  recipe: NonNullable<Extract<RecipeRead, { ok: true }>['public']>;
  locale: string;
  read: ReadMaterials;
  apply: (value: MaterialSelection) => void;
  render: (row: MaterialPage['rows'][number], related: MaterialPage['related']) => ReactNode;
  retire: (reason: RetiredRecipe) => void;
}) {
  const o = { locale: locale as never };
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<'closed' | 'pending' | 'unavailable' | 'ready'>('closed');
  const [visit, setVisit] = useState<MaterialWindow>();
  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (state === 'pending') {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [state]);

  function close() {
    request.current?.abort();
    setVisit(undefined);
    setState('closed');
    trigger.current?.focus();
  }

  async function load(previous?: MaterialWindow) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { id, revision, release } = recipe.subject;
    const cursor = previous?.page.next;
    setVisit(previous);
    setState('pending');
    try {
      const result = await read({ id, revision, release, ...(cursor && { cursor }) }, controller.signal);
      if (controller.signal.aborted) return;
      if (typeof result === 'string') {
        if (result === 'unavailable') setState(result);
        else retire(result);
        return;
      }
      const next = ingredientWindow(recipe, result, previous);
      if (!next) return setState('unavailable');
      setVisit(next);
      setState('ready');
    } catch {
      if (!controller.signal.aborted) setState('unavailable');
    }
  }

  const selected = visit?.selection;
  const wording = recipe.subject.statements['schema:recipeIngredient']?.length;
  const canApply =
    selected &&
    (!visit?.page.next || !!visit.page.rows.length) &&
    (selected.rows.length || (selected.complete && wording));
  return (
    <div className="min-w-0 space-y-2">
      {!shopping && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {state !== 'closed' && (
            <h3 className="scroll-my-24 font-semibold" tabIndex={-1} ref={heading}>
              {m.recipe_ingredients_heading({}, o)}
            </h3>
          )}
          <Button
            type="button"
            className="ui-control h-auto max-w-full whitespace-normal"
            variant={state === 'closed' ? 'outline' : 'ghost'}
            aria-expanded={state !== 'closed'}
            ref={trigger}
            onClick={() => (state === 'closed' ? void load() : close())}
          >
            {state === 'closed' ? m.recipe_materials_check({}, o) : m.candidate_cancel({}, o)}
          </Button>
        </div>
      )}
      <div hidden={state !== 'closed'}>{children}</div>
      {state !== 'closed' && (
        <div className="space-y-3">
          {state === 'pending' && <p role="status">{m.access_loading({}, o)}</p>}
          {state === 'unavailable' && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="basis-full" role="alert">
                {m.recipe_materials_failed({}, o)}
              </p>
              <Button className="ui-control" variant="outline" type="button" onClick={() => void load(visit)}>
                {m.catalogue_retry_loading_result({}, o)}
              </Button>
              {visit && (
                <Button className="ui-control" variant="ghost" type="button" onClick={() => void load()}>
                  {m.av_first_page({}, o)}
                </Button>
              )}
            </div>
          )}
          {state === 'ready' && visit && selected && (
            <>
              {visit.independent && (
                <p className="text-sm" role="status">
                  {m.recipe_materials_limit({}, o)}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {visit.history && (
                  <Button className="ui-control" variant="ghost" type="button" onClick={() => void load()}>
                    {m.av_first_page({}, o)}
                  </Button>
                )}
                {visit.page.next && (
                  <Button
                    className="ui-control h-auto max-w-full whitespace-normal"
                    variant="outline"
                    type="button"
                    onClick={() => void load(visit)}
                  >
                    {m.recipe_materials_read({}, o)}
                  </Button>
                )}
              </div>
              {visit.page.rows.length ? (
                <ul className="divide-y border-y">
                  {visit.page.rows.map((row) => (
                    <li className="min-w-0 py-1 wrap-anywhere" key={row.id}>
                      {render(row, visit.page.related)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p role="status">{m.recipe_materials_empty({}, o)}</p>
              )}
              {(!selected.complete || (!!wording && !!selected.rows.length)) && (
                <p className="max-w-prose text-sm">{m.recipe_cook_partial({}, o)}</p>
              )}
              {canApply ? (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="basis-full max-w-prose text-sm text-muted-foreground">
                    {m.recipe_materials_reset({}, o)}
                  </p>
                  <Button
                    className="ui-control h-auto max-w-full whitespace-normal"
                    type="button"
                    onClick={() => apply(selected)}
                  >
                    {visit.history && !visit.independent && selected.rows.length > 1
                      ? m.recipe_materials_use({ count: selected.rows.length }, o)
                      : m.recipe_materials_replace({}, o)}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </div>
  );
}
