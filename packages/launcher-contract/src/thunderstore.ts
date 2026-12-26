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
