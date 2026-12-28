import { combineShopping, dishKey, type Dish, type ShoppingLine } from './recipe-shopping';

type Mismatch = 'changed' | 'servings';

function sameMeasure(a: ShoppingLine['measure'], b: ShoppingLine['measure']) {
  if (a.kind === 'fixed' && b.kind === 'fixed') {
    return (
      a.original === b.original && a.units.length === b.units.length && a.units.every((unit, i) => unit === b.units[i])
    );
  }
  return (
    a.kind === 'measured' &&
    b.kind === 'measured' &&
    a.personal === b.personal &&
    a.source.unit === b.source.unit &&
    a.source.amount === b.source.amount &&
    a.source.lowerBound === b.source.lowerBound &&
    a.source.upperBound === b.source.upperBound
  );
}

export function sameDishSource(current: Dish, saved: Dish) {
  return (
    dishKey(current) === dishKey(saved) &&
    current.version === saved.version &&
    current.revision === saved.revision &&
    current.title === saved.title &&
    current.partial === saved.partial &&
    current.base === saved.base
  );
}

export function sameUse(source: ShoppingLine, row: ShoppingLine) {
  return (
    source.statement === row.statement &&
    source.position === row.position &&
    source.name === row.name &&
    source.details === row.details &&
    sameMeasure(source.measure, row.measure)
  );
}

// The v2 file only describes retained uses. A matching slot alone does not establish
// that those uses still describe the same recipe, quantities or family choices.
export function omittedIngredients(current: Dish, saved: Dish): ShoppingLine[] | Mismatch {
  // A full native visit can prove additional ingredients for a saved preview. Retain every
  // original use at its position and keep file-to-file comparisons strict.
  const expanding = saved.partial && !current.partial;
  if (!sameDishSource(current, expanding ? { ...saved, partial: false } : saved)) return 'changed';

  const seen = new Set<string>();
  for (const row of current.lines) {
    if (seen.has(row.statement)) return 'changed';
    seen.add(row.statement);
  }
  for (const row of saved.lines) {
    const source = current.lines[row.position - 1];
    if (!source || !sameUse(source, row)) return 'changed';
    seen.delete(row.statement);
  }
  if (current.servings !== saved.servings) return 'servings';
  return current.lines.filter((row) => row.name && seen.has(row.statement));
}

export function includeOmitted(
  dishes: Dish[],
  current: Dish,
  selected: ReadonlySet<string>,
): ReturnType<typeof combineShopping> | Mismatch {
  const saved = dishes.find((item) => dishKey(item) === dishKey(current));
  if (!saved || !selected.size) return 'changed';
  const available = omittedIngredients(current, saved);
  if (typeof available === 'string') return available;
  const additions = available.filter((row) => selected.has(row.statement));
  if (additions.length !== selected.size) return 'changed';
  const retained = new Map(saved.lines.map((row) => [row.statement, row]));
  // Use the current source order, including the original gaps. Existing purchases and
  // total membership come exclusively from the list, never from the cooking checks.
  const lines = current.lines.flatMap((row) => {
    const existing = retained.get(row.statement);
    if (existing) return [existing];
    return selected.has(row.statement) ? [{ ...row, bought: false, group: 0 }] : [];
  });
  return combineShopping(
    [],
    dishes.map((item) =>
      item === saved
        ? { ...item, lines, partial: item.partial && (current.partial || lines.length !== current.lines.length) }
        : item,
    ),
  );
}
