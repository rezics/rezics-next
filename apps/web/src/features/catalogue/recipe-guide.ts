import { useCallback, useLayoutEffect, useState } from 'react';
import * as v from 'valibot';
import { stepLocator } from '../../subject/step-locator';
import type { Method } from '../pages/recipe-publication/guide';
import { validAmount, validServings, type VersionInput, type Side } from './recipe-versions';

export const dishLimit = 8;
const count = v.nullable(v.pipe(v.string(), v.check(validServings)));
const id = v.pipe(v.string(), v.uuid());
const saved = v.strictObject({
  recipe: id,
  revision: v.pipe(v.number(), v.safeInteger()),
  candidate: id,
  digest: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  locator: v.pipe(
    v.string(),
    v.check((value) => !!stepLocator(value)),
  ),
  ordinal: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
  base: count,
  servings: count,
  partial: v.boolean(),
  side: v.nullable(v.picklist(['A', 'B'])),
  rows: v.pipe(
    v.array(
      v.strictObject({
        id,
        checked: v.boolean(),
        scalable: v.boolean(),
        amount: v.nullable(v.pipe(v.string(), v.check(validAmount))),
      }),
    ),
    v.minLength(1),
    v.maxLength(512),
  ),
});
const collection = v.pipe(
  v.array(saved),
  v.maxLength(dishLimit),
  v.check((items) => new Set(items.map((item) => item.recipe)).size === items.length),
);

export type SavedDish = v.InferOutput<typeof saved>;
export type Cooking = { input: VersionInput; active: Side | undefined; checked: Set<string> };

// Only numeric choices and source coordinates belong in the tab. Never copy the method or family text.
export function dishAt(
  method: Method,
  step: Pick<SavedDish, 'locator' | 'ordinal'>,
  { input, active, checked }: Cooking,
): SavedDish {
  const { recipe, revision, candidate, digest } = method;
  return {
    recipe,
    revision,
    candidate,
    digest,
    locator: step.locator,
    ordinal: step.ordinal,
    base: input.list.base ?? null,
    servings: input.servings ?? null,
    partial: input.list.partial,
    side: active ?? null,
    rows: input.list.rows.map(({ row, scalable }) => ({
      id: row.id,
      checked: checked.has(row.id),
      scalable: !!scalable,
      amount: active ? (input.versions[active].amounts[row.id] ?? null) : null,
    })),
  };
}

export function matchesReading(dish: SavedDish, method: Method, { list }: VersionInput) {
  return (
    dish.recipe === method.recipe &&
    dish.revision === method.revision &&
    dish.candidate === method.candidate &&
    dish.digest === method.digest &&
    dish.base === (list.base ?? null) &&
    !!dish.servings === !!list.base &&
    dish.partial === list.partial &&
    dish.rows.length === list.rows.length &&
    dish.rows.every(({ id, scalable, amount }, index) => {
      const current = list.rows[index]!;
      return (
        id === current.row.id && scalable === !!current.scalable && (!amount || !!(dish.side && scalable && list.base))
      );
    })
  );
}

export function sameProgress(dish: SavedDish, current: SavedDish) {
  return (
    dish.locator === current.locator &&
    dish.side === current.side &&
    dish.servings === current.servings &&
    dish.rows.every(
      ({ amount, checked }, i) => amount === current.rows[i]?.amount && checked === current.rows[i]?.checked,
    )
  );
}

const limit = 512 * 1024;
type Issue = 'read' | 'changed' | 'write';

function readDishes(key: string) {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw === null) return [];
    if (raw.length <= limit) return v.parse(collection, JSON.parse(raw));
  } catch {
    // An interrupted or malformed read is never an empty list.
  }
}

export function useSavedDishes(owner: string | null) {
  const key = owner && 'rezics:recipe-dishes:' + owner;
  const [items, setItems] = useState<SavedDish[]>([]);
  const [issue, setIssue] = useState<Issue>();
  const blocked = issue === 'read' || issue === 'changed';
  const reload = useCallback(() => {
    if (!key) return false;
    const latest = readDishes(key);
    setItems(latest ?? []);
    setIssue(latest ? undefined : 'read');
    return !!latest;
  }, [key]);
  useLayoutEffect(() => {
    reload();
  }, [reload]);

  // Both sides passed through the same strict schema, including the ordered ingredient rows.
  function reviewed(recipe: string) {
    if (!key || blocked) return;
    const latest = readDishes(key);
    if (!latest) {
      setIssue('read');
      return;
    }
    const target = (item: SavedDish) => item.recipe === recipe;
    if (JSON.stringify(latest.find(target)) !== JSON.stringify(items.find(target))) {
      setIssue('changed');
      return;
    }
    return latest;
  }

  function replace(recipe: string, dish?: SavedDish) {
    if (!key || (dish && dish.recipe !== recipe)) return false;
    const latest = reviewed(recipe);
    if (!latest) return false;
    const next = latest.filter((item) => item.recipe !== recipe);
    if (dish && next.length >= dishLimit) {
      setItems(latest);
      setIssue(undefined);
      return false;
    }
    if (dish) next.unshift(dish);
    try {
      if (dish || next.length !== latest.length) {
        const data = JSON.stringify(v.parse(collection, next));
        if (data.length > limit) throw new Error('Cooking progress exceeds the tab limit');
        if (next.length) sessionStorage.setItem(key, data);
        else sessionStorage.removeItem(key);
      }
      setItems(next);
      setIssue(undefined);
      return true;
    } catch {
      setIssue('write');
      return false;
    }
  }
  return { items, replace, reviewed, reload, issue, blocked, enabled: !!key };
}
export type SavedDishes = ReturnType<typeof useSavedDishes>;
