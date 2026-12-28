import { m } from '../../paraglide/messages.js';
import { unitSymbols } from '../../subject/quantity-presentation';
import { portionNumber, portionRatio, reduceRatio } from './recipe-portions';
import { chosenQuantity, dishLabel, displayMeasure, exactUnit, type Dish, type ShoppingLine } from './recipe-shopping';

export type Contribution = { item: Dish; row: ShoppingLine };

export function shoppingGroups(dishes: Dish[]) {
  const groups = new Map<number, Contribution[]>();
  for (const item of dishes)
    for (const row of item.lines) {
      if (!row.group) continue;
      const members = groups.get(row.group) ?? [];
      members.push({ item, row });
      groups.set(row.group, members);
    }
  return groups;
}

export function shoppingProgress(dishes: Dish[]) {
  const groups = shoppingGroups(dishes);
  const rest = dishes.flatMap((item) => item.lines.filter((row) => !row.group));
  const lines = [...rest, ...Array.from(groups.values(), (members) => members[0]!.row)];
  return { groups, rest, done: lines.filter((row) => row.bought).length, total: lines.length };
}

export function totalAmount(members: Contribution[]) {
  if (members.length < 2) return;
  const unit = exactUnit(members[0]!.row);
  if (!unit) return;
  let sum = { top: 0n, bottom: 1n };
  for (const { item, row } of members) {
    if (row.measure.kind !== 'measured' || exactUnit(row) !== unit) return;
    const { top, bottom } = portionRatio(chosenQuantity(row.measure).amount, item.servings ?? '1', item.base ?? '1');
    // Up to eight distinct yield denominators plus decimal places. Reduce after each addition.
    sum = reduceRatio(sum.top * bottom + top * sum.bottom, sum.bottom * bottom);
  }
  return [portionNumber(sum), unitSymbols[unit]].filter(Boolean).join(' ');
}

export function groupNames(members: Contribution[]) {
  return [...new Set(members.map(({ row }) => row.name))].join(' / ');
}

export function combineLines(dishes: Dish[], selected: Set<ShoppingLine>) {
  // The file validator checks every member after assigning a fresh group number.
  const group = shoppingGroups(dishes).size + 1;
  return dishes.map((item) => ({
    ...item,
    lines: item.lines.map((row) => (selected.has(row) ? { ...row, group } : row)),
  }));
}

export function splitGroups(dishes: Dish[], groups: Set<number>) {
  return dishes.map((item) => ({
    ...item,
    lines: item.lines.map((row) => (groups.has(row.group) ? { ...row, group: 0 } : row)),
  }));
}

export function changeServingCount(dishes: Dish[], dish: Dish, servings: string) {
  const affected = new Set(dish.lines.map((row) => row.group).filter(Boolean));
  return dishes.map((item) => ({
    ...item,
    servings: item === dish ? servings : item.servings,
    lines: item.lines.map((row) =>
      (item === dish && row.measure.kind === 'measured') || affected.has(row.group) ? { ...row, bought: false } : row,
    ),
  }));
}

export function shoppingText(dishes: Dish[], locale: string) {
  const o = { locale: locale as never };
  const lines = [m.recipe_shop_title({}, o)];
  for (const [group, members] of shoppingGroups(dishes)) {
    lines.push(
      '',
      [
        members[0]!.row.bought ? '[x]' : '[ ]',
        m.recipe_total_label({ number: group }, o),
        groupNames(members),
        totalAmount(members),
      ].join(' '),
    );
  }
  for (const item of dishes) {
    lines.push(
      '',
      dishLabel(item, locale),
      item.recipe + ' · ' + m.recipe_adapt_revision({ revision: item.revision }, o),
    );
    if (item.base) lines.push(m.recipe_cook_base({ count: item.base }, o));
    if (item.partial) lines.push(m.recipe_cook_partial({}, o));
    for (const row of item.lines) {
      const { amount, original } = displayMeasure(item, row);
      const prefix = row.group ? '  ↳ ' + m.recipe_total_label({ number: row.group }, o) : row.bought ? '[x]' : '[ ]';
      lines.push([prefix, '#' + row.position, row.name, row.details, amount || original].filter(Boolean).join(' '));
      if (amount || item.servings !== item.base)
        lines.push('    ' + m.recipe_cook_original({}, o) + (amount ? ' · ' + original : ''));
    }
  }
  return lines.join('\n') + '\n';
}
