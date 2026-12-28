import { useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { RecipeMaterialReader } from './recipe-material-reader';
import { pickText } from '@rezics/composition';
import { useShoppingList } from './recipe-shopping-departure';
import { useSavedDishes } from './recipe-guide';
import { SavedDishIssue, SavedDishList } from './recipe-saved-dishes';
import { RecipeCookMode } from './recipe-cook-mode';
import { recipeMethod, type ReadMethod } from '../pages/recipe-publication/guide';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { CandidateValue } from '../pages/scalar-value';
import type { LinkProps } from '../pages/shared';
import type { RecipeRead } from './recipe-editor';
import { cookingList, portionText } from './recipe-portions';
import {
  adjustedAmount,
  emptyVersions,
  sides,
  validAmount,
  validServings,
  type Side,
  type Versions,
} from './recipe-versions';
import { RecipeVersionAmounts, RecipeVersionNames, RecipeVersionNotes } from './recipe-version-comparison';
import { RecipeShopping } from './recipe-shopping-view';
import { RecipeVersionFiles } from './recipe-version-files';

export function IngredientName({ children, lang }: LinkProps) {
  return <span lang={lang}>{children}</span>;
}

type CookingProps = {
  read: Extract<RecipeRead, { ok: true }>;
  locale: string;
  showOriginal: (id: string) => void;
  readMethod?: ReadMethod | undefined;
  materials?: Omit<ComponentProps<typeof RecipeMaterialReader>, 'children' | 'shopping'> | undefined;
};

export function RecipeCookingList(props: CookingProps) {
  const { owner } = useShoppingList();
  return <CookingVisit key={owner ?? 'unknown'} {...props} owner={owner} />;
}

function CookingVisit({
  read,
  locale,
  showOriginal,
  readMethod,
  materials,
  owner,
}: CookingProps & { owner: string | null }) {
  const saved = useSavedDishes(owner);
  const o = { locale: locale as never };
  const help = useId();
  const [open, setOpen] = useState(!!read.materialSelection);
  const checklist = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (!read.materialSelection) return;
    const summary = checklist.current?.querySelector('summary');
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView({ block: 'start' });
  }, [read.materialSelection]);
  const [position, move] = useState<string | null>();
  const [target, setTarget] = useState<string>();
  const [checked, setChecked] = useState(() => new Set<string>());
  const [versions, setVersions] = useState(emptyVersions);
  const [shopping, setShopping] = useState(false);
  const { dishes, change } = useShoppingList();
  const shop = useRef<HTMLButtonElement>(null);
  const [comparing, setComparing] = useState(false);
  const [active, setActive] = useState<Side>();
  const guide = useRef<HTMLButtonElement>(null);
  const switcher = useRef<HTMLButtonElement>(null);
  const recipe = read.public;
  const method = useMemo(
    () =>
      recipe && read.fields.includes('schema:recipeInstructions') ? recipeMethod(recipe.subject, locale) : undefined,
    [recipe, read.fields, locale],
  );
  const list = recipe && cookingList(read, recipe, locale);
  if (!recipe || !list) return materials ? <RecipeMaterialReader {...materials} /> : null;
  const title = pickText(recipe.subject.labels, locale).text;
  const { rows, partial, base } = list;
  const servings = target ?? base;
  const invalid = servings !== undefined && !validServings(servings);
  const input = { recipe, list, locale, versions, servings };
  const blocked =
    invalid || sides.some((side) => Object.values(versions[side].amounts).some((amount) => !validAmount(amount)));
  const ingredients = (guided: boolean) => {
    const prefix = guided ? help + '-guide' : help;
    return (
      <ul className="divide-y divide-border border-y border-border">
        {rows.map((entry) => {
          const { row, scalable } = entry;
          const personal = !comparing && active && versions[active];
          const changed = !invalid && base && servings && (servings !== base || (personal && personal.amounts[row.id]));
          const Wrapper = comparing ? 'div' : 'label';
          const done = !comparing && checked.has(row.id);
          const details = row.qualifiers.filter(({ property }) =>
            ['rezics:listSection', 'rezics:note', 'wdt:P1932'].includes(property.id),
          );
          const quantities = row.qualifiers.filter(({ property }) => property.id === 'wdt:P1114');
          return (
            <li
              key={row.id}
              className={
                comparing
                  ? 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]'
                  : 'flex min-w-0 items-start gap-x-3 py-1'
              }
            >
              <Wrapper
                className={comparing ? 'min-w-0' : 'flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 py-2'}
              >
                {!comparing && (
                  <Checkbox
                    className="mt-1 size-5"
                    checked={done}
                    onCheckedChange={(next) => {
                      const updated = new Set(checked);
                      if (next) updated.add(row.id);
                      else updated.delete(row.id);
                      setChecked(updated);
                    }}
                  />
                )}
                <span className={comparing ? 'grid gap-1' : 'grid min-w-0 flex-1 gap-x-4 gap-y-1 sm:grid-cols-2'}>
                  <span className="min-w-0">
                    <span id={prefix + row.id} className={done ? 'line-through' : 'font-medium'}>
                      <CandidateValue snak={row} related={recipe.related} locale={locale} link={IngredientName} />
                    </span>
                    {details.map((part, index) => (
                      <span className="block text-sm text-muted-foreground" key={index}>
                        <CandidateValue snak={part} related={recipe.related} locale={locale} />
                      </span>
                    ))}
                  </span>
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 tabular-nums">
                    {quantities.map((part, index) => (
                      <span key={index} className={changed && scalable ? 'text-sm text-muted-foreground' : ''}>
                        <CandidateValue snak={part} related={recipe.related} locale={locale} />
                      </span>
                    ))}
                    {changed && scalable && (
                      <strong className="font-semibold">
                        →{' '}
                        <bdi>
                          {personal
                            ? adjustedAmount(entry, personal, servings, base)
                            : portionText(scalable.value, scalable.unit, servings, base)}
                        </bdi>
                      </strong>
                    )}
                    {changed && !scalable && (
                      <span className="text-sm text-muted-foreground">{m.recipe_cook_original({}, o)}</span>
                    )}
                  </span>
                </span>
              </Wrapper>
              {comparing && <RecipeVersionAmounts entry={entry} label={prefix + row.id} input={input} edit={edit} />}
              {!guided && (
                <Button
                  type="button"
                  variant="link"
                  className={
                    comparing
                      ? 'ui-control col-end-[-1] row-start-1 max-w-26 whitespace-normal px-0 wrap-anywhere'
                      : 'ui-control max-w-1/3 whitespace-normal px-0 wrap-anywhere'
                  }
                  aria-describedby={prefix + row.id}
                  onClick={() => showOriginal(row.id)}
                >
                  {m.recipe_cook_source({}, o)}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    );
  };
  function edit(side: Side, update: Partial<Versions[Side]>) {
    setVersions((current) => ({ ...current, [side]: { ...current[side], ...update } }));
    if (update.amounts && active === side) setChecked(new Set());
  }
  function cook(side?: Side) {
    if (active !== side) setChecked(new Set());
    setActive(side);
    setComparing(false);
    switcher.current?.focus({ preventScroll: true });
    switcher.current?.scrollIntoView({ block: 'center' });
  }
  const cooking = (
    <NativeDisclosure
      ref={checklist}
      open={open}
      className="scroll-mt-24 text-base [&>summary]:scroll-mt-24"
      label={m.recipe_cook_title({}, o)}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {shopping && (
        <RecipeShopping
          input={input}
          active={active}
          dishes={dishes}
          change={change}
          back={() => {
            setShopping(false);
            requestAnimationFrame(() => shop.current?.focus());
          }}
        />
      )}
      {open && !shopping && (
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:gap-x-5">
            {base && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 font-medium">
                  {m.recipe_cook_servings({}, o)}
                  <Input
                    inputMode="numeric"
                    className="w-16 text-center tabular-nums sm:w-20"
                    value={servings}
                    aria-invalid={invalid}
                    aria-describedby={help}
                    onChange={(event) => {
                      setTarget(event.target.value);
                      setChecked(new Set());
                    }}
                  />
                </label>
                <span className="text-muted-foreground">{m.recipe_cook_base({ count: base }, o)}</span>
              </div>
            )}
            {!comparing && (
              <span className="ms-auto text-sm tabular-nums" role="status">
                {m.recipe_cook_progress({ done: checked.size, total: rows.length }, o)}
              </span>
            )}
            <Button
              ref={switcher}
              type="button"
              variant="outline"
              className="ui-control max-sm:px-2"
              onClick={() => (comparing ? cook() : setComparing(true))}
            >
              {comparing ? m.recipe_adapt_original({}, o) : m.recipe_adapt_compare({}, o)}
            </Button>
            {!comparing && (
              <Button
                ref={shop}
                type="button"
                variant="outline"
                className="ui-control max-sm:px-2"
                disabled={invalid}
                onClick={() => setShopping(true)}
              >
                {m.recipe_shop_title({}, o)}
                {dishes.length > 0 && <span className="tabular-nums">({dishes.length})</span>}
              </Button>
            )}
            {!comparing && (
              <Button
                type="button"
                variant="ghost"
                className="ui-control max-sm:px-1"
                disabled={!checked.size && servings === base && !active && !position}
                onClick={() => {
                  setChecked(new Set());
                  move(null);
                  setTarget(undefined);
                  setActive(undefined);
                }}
              >
                {m.recipe_cook_reset({}, o)}
              </Button>
            )}
          </div>
          {!comparing && method && (
            <RecipeCookMode
              trigger={guide}
              method={method}
              read={readMethod}
              position={position}
              move={move}
              invalid={invalid}
              title={title}
              cooking={{ input, active, checked }}
              saved={saved}
              fresh={
                position === undefined &&
                !active &&
                target === undefined &&
                !checked.size &&
                sides.every(
                  (side) =>
                    !versions[side].name && !versions[side].notes && !Object.keys(versions[side].amounts).length,
                )
              }
              restore={(dish) => {
                setTarget(dish.servings ?? undefined);
                setChecked(new Set(dish.rows.filter((row) => row.checked).map((row) => row.id)));
                if (dish.side) {
                  const amounts = Object.fromEntries(
                    dish.rows.flatMap((row) => (row.amount ? [[row.id, row.amount]] : [])),
                  );
                  edit(dish.side, { amounts });
                }
                setActive(dish.side ?? undefined);
                move(dish.locator);
              }}
            >
              {() => (
                <>
                  <h3 className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    {m.recipe_ingredients_heading({}, o)}
                    {servings && (
                      <span className="tabular-nums">
                        {m.recipe_cook_servings({}, o)} {servings}
                      </span>
                    )}
                  </h3>
                  {active && (
                    <div className="border-s-2 ps-3 text-sm">
                      <p className="font-medium">
                        {m.recipe_adapt_name({ side: active }, o)} <bdi>{versions[active].name}</bdi>
                      </p>
                      <p className="whitespace-pre-wrap" dir="auto">
                        {versions[active].notes}
                      </p>
                    </div>
                  )}
                  {partial && <p className="text-sm font-medium">{m.recipe_cook_partial({}, o)}</p>}
                  {ingredients(true)}
                </>
              )}
            </RecipeCookMode>
          )}
          {!comparing && !saved.blocked && (
            <SavedDishList saved={saved} recipe={recipe.subject.id} title={title} locale={locale} />
          )}
          <SavedDishIssue
            saved={saved}
            locale={locale}
            onReload={(keyboard) => {
              if (keyboard) (guide.current && !guide.current.disabled ? guide.current : switcher.current)?.focus();
            }}
          />
          <p id={help} className={comparing && base && !invalid ? 'sr-only' : 'text-sm text-muted-foreground'}>
            {invalid ? (
              <span role="alert" className="text-destructive">
                {m.recipe_cook_invalid({}, o)}
              </span>
            ) : base ? (
              m.recipe_cook_local({}, o)
            ) : (
              m.recipe_cook_fixed({}, o)
            )}
          </p>
          {partial && <p className="text-sm font-medium">{m.recipe_cook_partial({}, o)}</p>}
          {comparing ? (
            <RecipeVersionNames input={input} edit={edit} />
          ) : (
            active && (
              <div className="space-y-1 border-s-2 border-foreground ps-3">
                <p className="font-medium">
                  {m.recipe_adapt_name({ side: active }, o)}
                  {versions[active].name && (
                    <>
                      {' '}
                      · <bdi>{versions[active].name}</bdi>
                    </>
                  )}
                </p>
                <p className="whitespace-pre-wrap text-sm" dir="auto">
                  {versions[active].notes}
                </p>
              </div>
            )
          )}
          {ingredients(false)}
          {comparing && (
            <>
              <RecipeVersionNotes input={input} edit={edit} cook={cook} invalid={blocked} />
              <RecipeVersionFiles
                input={input}
                invalid={blocked}
                restore={(opened) => {
                  setVersions(opened.versions);
                  setTarget(opened.servings);
                  setActive(undefined);
                  setChecked(new Set());
                  switcher.current?.scrollIntoView({ block: 'center' });
                  return switcher.current;
                }}
              />
            </>
          )}
        </div>
      )}
    </NativeDisclosure>
  );
  return materials ? (
    <RecipeMaterialReader {...materials} shopping={shopping}>
      {cooking}
    </RecipeMaterialReader>
  ) : (
    cooking
  );
}
