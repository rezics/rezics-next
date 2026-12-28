import { useShoppingChoice } from './recipe-shopping-departure';
import { useState } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../paraglide/messages.js';
import { dishKey, dishLabel, type Dish, type ShoppingLine } from './recipe-shopping';
import { applyShoppingImport, reviewShopping, type ShoppingImport } from './recipe-shopping-import';
import { DishName, LineInfo } from './recipe-shopping-review';

export function ShoppingImportReview({
  review,
  dishes,
  locale,
  apply,
  cancel,
}: {
  review: ShoppingImport;
  dishes: Dish[];
  locale: string;
  apply: (items: Dish[]) => void;
  cancel: () => void;
}) {
  const o = { locale: locale as never };
  const [choices] = useState(() => reviewShopping(review));
  const [selected, setSelected] = useState(new Set<Dish | ShoppingLine>());
  useShoppingChoice(selected.size > 0);
  const [error, setError] = useState('');
  const all = [...dishes, ...review.incoming];
  const added = review.incoming.filter((item) => selected.has(item)).length;
  const stale = review.original !== dishes;

  function toggle(items: (Dish | ShoppingLine)[], checked: boolean) {
    const next = new Set(selected);
    for (const item of items) {
      if (checked) next.add(item);
      else next.delete(item);
    }
    setSelected(next);
    setError('');
  }
  function confirm() {
    const result = applyShoppingImport(review, dishes, selected);
    if (Array.isArray(result)) apply(result);
    else setError(result === 'limit' ? m.recipe_shop_limit({}, o) : m.recipe_import_stale({}, o));
  }

  function contents(item: Dish) {
    return (
      <NativeDisclosure
        label={m.recipe_cook_progress(
          { done: item.lines.filter((row) => row.bought).length, total: item.lines.length },
          o,
        )}
      >
        <ul className="divide-y">
          {item.lines.map((row) => (
            <li className="py-1" key={row.statement}>
              <LineInfo item={item} row={row} locale={locale} />
              {!!row.group && <span className="text-sm">{m.recipe_total_label({ number: row.group }, o)}</span>}
            </li>
          ))}
        </ul>
      </NativeDisclosure>
    );
  }

  return (
    <div className="space-y-3 wrap-anywhere">
      <p className="text-sm">{m.recipe_import_intro({}, o)}</p>
      <div className="divide-y border-y">
        {choices.map((choice) => {
          const { item } = choice;
          if (choice.kind === 'conflict') {
            return (
              <section key={dishKey(item)} className="space-y-2 py-3">
                <p className="text-sm font-medium">{m.recipe_import_conflict({}, o)}</p>
                <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  <div>
                    <p className="text-sm text-muted-foreground">{m.recipe_import_file({}, o)}</p>
                    <DishName item={item} dishes={all} locale={locale} />
                    {contents(item)}
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">{m.recipe_import_mine({}, o)}</p>
                    <DishName item={choice.mine} dishes={all} locale={locale} />
                    {contents(choice.mine)}
                  </div>
                </div>
              </section>
            );
          }
          if (choice.kind === 'add') {
            // Show the whole connected set beside one decision, in file order.
            if (item !== choice.linked[0]) return null;
            return (
              <section key={dishKey(item)} className="py-3">
                {choice.linked.map((dish) => (
                  <div className="flex flex-wrap items-start justify-between gap-x-3" key={dishKey(dish)}>
                    <DishName item={dish} dishes={all} locale={locale} />
                    {contents(dish)}
                  </div>
                ))}
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
                  <Checkbox
                    className="size-5"
                    checked={selected.has(item)}
                    onCheckedChange={(checked) => toggle(choice.linked, !!checked)}
                  />
                  <span>
                    {choice.linked.length > 1
                      ? m.recipe_import_linked({ count: choice.linked.length }, o)
                      : m.recipe_import_add({}, o)}
                    {choice.linked.map((dish) => (
                      <bdi className="sr-only" key={dishKey(dish)}>
                        {' '}
                        {dishLabel(dish, locale)}
                      </bdi>
                    ))}
                  </span>
                </label>
              </section>
            );
          }
          return (
            <section key={dishKey(item)} className="space-y-1 py-3">
              <DishName item={item} dishes={all} locale={locale} />
              {choice.kind === 'checks' ? (
                choice.differences.length ? (
                  <ul className="divide-y">
                    {choice.differences.map((row) => (
                      <li key={row.statement}>
                        <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
                          <Checkbox
                            className="mt-1 size-5"
                            checked={selected.has(row)}
                            onCheckedChange={(checked) => toggle([row], !!checked)}
                          />
                          <span className="min-w-0 flex-1">
                            <LineInfo item={item} row={row} locale={locale} />
                            <span className="text-sm font-medium">
                              {row.bought ? m.recipe_import_uncheck({}, o) : m.recipe_import_check({}, o)}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm">{m.recipe_import_same({}, o)}</p>
                )
              ) : (
                <p className="text-sm">{m.recipe_import_grouped({}, o)}</p>
              )}
            </section>
          );
        })}
      </div>
      <p className="text-sm tabular-nums" role="status">
        {m.recipe_import_effect({ added, changes: selected.size - added }, o)}
      </p>
      {(stale || error) && (
        <p className="text-sm text-destructive" role="alert">
          {stale ? m.recipe_import_stale({}, o) : error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button className="ui-control" type="button" disabled={stale || !selected.size} onClick={confirm}>
          {m.recipe_import_apply({}, o)}
        </Button>
        <Button className="ui-control" type="button" variant="outline" onClick={cancel}>
          {m.action_cancel({}, o)}
        </Button>
      </div>
    </div>
  );
}
