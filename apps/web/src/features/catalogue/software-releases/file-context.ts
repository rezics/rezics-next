import { PAGE_GLOBAL_CONTEXT, type SelectedContext } from '@rezics/composition';

/** Plain Global pages omit the selection. The actual Subject or relation read must still name Global. */
export function fileContext(
  selected: SelectedContext | undefined,
  id: string | undefined,
  realm?: string,
): SelectedContext | undefined {
  if (selected === undefined) {
    if (realm === undefined && id === PAGE_GLOBAL_CONTEXT) return { id, population: { kind: 'global' } };
    return;
  }
  if (!id || selected.id !== id || (selected.population.kind === 'realm' && selected.population.id !== realm)) return;
  return selected;
}

export function sameContext(expected: SelectedContext, actual: SelectedContext | undefined) {
  return (
    actual?.id === expected.id &&
    (expected.population.kind === 'global'
      ? actual.population.kind === 'global'
      : actual.population.kind === 'realm' && actual.population.id === expected.population.id)
  );
}
