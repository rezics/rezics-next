import type { Release } from '../../src/portable.ts';

/** Keep the released P155 relation and add Person as a valid original holder and target. */
export function agentFollowsRelease(base: Release): Release {
  const release = structuredClone(base);
  const follows = release.properties['wdt:P155']!;
  follows.targets = [...new Set([...follows.targets!, 'schema:Person'])].sort();
  const person = release.types['schema:Person']!;
  person.properties = [...new Set([...person.properties, 'wdt:P155'])].sort();
  return release;
}
