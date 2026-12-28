import { completedUnitForType, libraryDisplayLabels } from './library-state-display.ts';
import type { CollectionProfile } from './collection-profile.ts';
import display from '../release/display.json';

function lookup(table: Record<string, Record<string, string>>, id: string) {
  return Object.hasOwn(table, id) ? table[id] : undefined;
}

export const bundledTypeDescriptions = (type: string) => lookup(display.typeDescriptions, type);
export function bundledCollectionProfile(type: string): CollectionProfile | undefined {
  const profiles = display.collectionProfiles as Record<string, CollectionProfile>;
  return Object.hasOwn(profiles, type) ? profiles[type] : undefined;
}
export const bundledLibraryStateLabels = (type: string, state: string) =>
  libraryDisplayLabels(display.libraryStateLabels, type, state);
export const bundledCompletedUnit = (type: string, unit: string) =>
  completedUnitForType(display.completedUnits, type, unit);
