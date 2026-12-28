import { combineShopping, dishKey, type Dish, type ShoppingLine } from './recipe-shopping';
import { sameDishSource, sameUse } from './recipe-shopping-omissions';
import { shoppingGroups } from './recipe-shopping-totals';

export type ShoppingImport = { original: Dish[]; incoming: Dish[] };

export function reviewShopping({ original, incoming }: ShoppingImport) {
  const local = new Map(original.map((item) => [dishKey(item), item]));
  const groups = shoppingGroups(incoming);

  // Taking only part of a reviewed total could leave a valid-looking but smaller
  // purchase. Follow links through dishes contributing to more than one total.
  function linkedDishes(item: Dish) {
    const linked = new Set([item]);
    const seen = new Set<number>();
    for (const dish of linked) {
      for (const { group } of dish.lines) {
        if (!group || seen.has(group)) continue;
        seen.add(group);
        for (const member of groups.get(group)!) linked.add(member.item);
      }
    }
    return incoming.filter((dish) => linked.has(dish));
  }

  return incoming.map((item) => {
    const mine = local.get(dishKey(item));
    if (!mine) {
      const linked = linkedDishes(item);
      if (linked.some((dish) => local.has(dishKey(dish)))) return { kind: 'grouped', item } as const;
      return { kind: 'add', item, linked } as const;
    }
    if (
      !sameDishSource(mine, item) ||
      mine.servings !== item.servings ||
      mine.lines.length !== item.lines.length ||
      !mine.lines.every((row, i) => sameUse(row, item.lines[i]!))
    ) {
      return { kind: 'conflict', item, mine } as const;
    }
    // A group number has no meaning across files. Leave manual decisions alone.
    if (mine.lines.some((row) => row.group) || item.lines.some((row) => row.group)) {
      return { kind: 'grouped', item } as const;
    }
    const differences = mine.lines.filter((row, i) => row.bought !== item.lines[i]!.bought);
    return { kind: 'checks', item, differences } as const;
  });
}

export function applyShoppingImport(
  review: ShoppingImport,
  current: Dish[],
  selected: ReadonlySet<Dish | ShoppingLine>,
) {
  if (review.original !== current || !selected.size) return 'stale';
  const additions: Dish[] = [];
  const changes = new Set<ShoppingLine>();
  for (const choice of reviewShopping(review)) {
    if (choice.kind === 'add' && selected.has(choice.item)) {
      if (choice.linked.some((other) => !selected.has(other))) return 'stale';
      additions.push(choice.item);
    }
    if (choice.kind === 'checks') {
      for (const row of choice.differences) if (selected.has(row)) changes.add(row);
    }
  }
  if (changes.size + additions.length !== selected.size) return 'stale';
  const updated = current.map((item) => ({
    ...item,
    lines: item.lines.map((row) => (changes.has(row) ? { ...row, bought: !row.bought } : row)),
  }));
  return combineShopping(updated, additions);
}
