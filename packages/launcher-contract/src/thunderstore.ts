import { isPortableFilename } from './workbench.ts';

export const isThunderstoreName = (value: string) =>
  /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value) && isPortableFilename(value);
export const isThunderstoreNamespace = (value: string) =>
  /^[A-Za-z0-9_](?:[A-Za-z0-9_-]{0,126}[A-Za-z0-9_])?$/u.test(value);

export type ThunderstoreProfile = { community: string; profile: string };
export type ThunderstoreSelection = ThunderstoreProfile & { roots: string[] };
export type ActiveThunderstoreProfile = ThunderstoreSelection & { revision: string; enabled: number };

type Mod = { pin: string; dependencies: string[]; loaderRoot?: string | undefined };

// Both the player review and the host use this closure. A disabled dependency cannot disappear
// beneath an enabled mod, and a cycle cannot cause an unbounded traversal.
export function thunderstoreSelection(packages: readonly Mod[], roots: readonly string[]) {
  const loader = packages.find((pkg) => pkg.loaderRoot !== undefined);
  const byPin = new Map(packages.map((pkg) => [pkg.pin, pkg]));
  const selected = new Set(roots);
  if (loader) selected.add(loader.pin);
  const requiredBy = new Map<string, string[]>();
  for (const pin of selected) {
    const pkg = byPin.get(pin);
    if (!pkg) throw new Error('Missing required Thunderstore archive: ' + pin);
    for (const dependency of pkg.dependencies) {
      selected.add(dependency);
      const names = requiredBy.get(dependency) ?? [];
      if (!names.includes(pin)) names.push(pin);
      requiredBy.set(dependency, names);
    }
  }
  return { selected, requiredBy, loader };
}

// Keep one independent choice for a dependency cycle. A library should turn off with its
// last consumer, even if the player picked every required ZIP in the same file dialog.
export function thunderstoreRoots(packages: readonly Mod[], pins: readonly string[]) {
  const graph = new Map(packages.map((pkg) => [pkg.pin, pkg.dependencies]));
  const roots = new Set(pins);
  for (const pin of pins) {
    roots.delete(pin);
    const reachable = new Set(roots);
    for (const source of reachable) {
      for (const dependency of graph.get(source) ?? []) reachable.add(dependency);
      if (reachable.has(pin)) break;
    }
    if (!reachable.has(pin)) roots.add(pin);
  }
  return [...roots];
}
