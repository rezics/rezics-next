import { readFileSync } from 'node:fs';

const inventories = new Map<string, unknown>();

// Profile and inventory tests read different parts of the same pinned source snapshots.
export function readInventory<T>(source: 'bangumi' | 'vndb'): T {
  if (!inventories.has(source)) {
    const file = new URL(`../../sources/${source}.yaml`, import.meta.url);
    inventories.set(source, Bun.YAML.parse(readFileSync(file, 'utf8')));
  }
  return inventories.get(source) as T;
}
