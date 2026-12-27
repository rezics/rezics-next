import type { ShelfLabelTarget, ShelfLabelPopulation } from '../shelf-label-selection';
import { reviewShelfLabelTargets } from '../shelf-label-request';
import { readSelectionPage } from '../selection-page';
import { projected, type Option } from './csv';

export type Source = {
  viewer: string;
  address: ShelfLabelPopulation;
  targets: readonly ShelfLabelTarget[];
  current: () => boolean;
};

// An entry revision alone cannot detect a catalogue retitle or changed edition details.
export async function checkInventory(source: Source, fields: Option[], signal: AbortSignal) {
  const { targets, address, viewer } = source;
  const current = () => !signal.aborted && source.current();
  const expected = new Map(targets.map((target) => [target.entry.subjectId, target.inventory]));
  const checked = await reviewShelfLabelTargets(targets, current, async (position) => {
    const rows = await readSelectionPage(address, viewer, position, signal);
    if (!rows) return null;
    return rows.filter(({ subjectId, inventory }) => {
      const previous = expected.get(subjectId);
      if (!previous || !inventory || rows.filter((item) => item.subjectId === subjectId).length !== 1) return false;
      const fresh = projected(inventory, fields);
      return projected(previous, fields).every((value, index) => value === fresh[index]);
    });
  });
  if (!checked || !current()) return;
  return targets.filter((target) => !checked.includes(target.entry.subjectId)).map((target) => target.entry.subjectId);
}
