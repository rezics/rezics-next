import type { Release } from './portable.ts';
type Definitions = Pick<Release, 'types' | 'properties'>;

export function typeExtends(release: Definitions, type: string, target: string, seen = new Set<string>()): boolean {
  if (type === target) return true;
  if (seen.has(type)) return false;
  seen.add(type);
  return (release.types[type]?.bases ?? []).some((base) => typeExtends(release, base, target, seen));
}

/** A source can receive a quotation exactly when the released quotation can name it. */
export function quotationSource(release: Definitions, type: string) {
  return !!release.properties['schema:about']?.targets?.some((base) => typeExtends(release, type, base));
}

/** A game distribution can represent several works, with one statement slot for each. */
export function isGameReleaseWorkLink(holder: unknown, property: string): boolean {
  return holder === 'wd:Q20631656' && property === 'schema:exampleOfWork';
}

// Shared relation properties can have a narrower range on one holder.
export function effectiveRelationTargets(holder: string, property: string, targets: readonly string[]) {
  if (holder === 'schema:TVSeason' && property === 'schema:isPartOf')
    return targets.filter((target) => target === 'schema:TVSeries');
  if (isGameReleaseWorkLink(holder, property))
    return ['schema:VideoGame', 'wd:Q209163'].filter(
      (target) => targets.includes('schema:CreativeWork') || targets.includes(target),
    );
  return targets;
}
