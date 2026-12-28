import { join } from 'node:path';
import { Value } from 'typebox/value';
import { routeOf } from '../../route/route.ts';
import { indexStockFile, type StockFile } from '../asset-stock-file.ts';
import { readStockDefinition } from '../asset-shop-stock.ts';
import { inventorySchema, type Approval } from './contract.ts';

export function loadGiveawayStock(directory: string) {
  const inventory: unknown = readStockDefinition(directory, 'giveaways.json');
  if (!Value.Check(inventorySchema, inventory)) throw new Error('Invalid book giveaway approvals.');
  const records = new Map<string, { approval: Approval; bytes: StockFile }>();
  for (const approval of inventory) {
    const { id, hostId, subjectId, file, host, edition, terms } = approval;
    if (
      records.has(id) ||
      routeOf(hostId) === null ||
      routeOf(subjectId) === null ||
      [host, edition, ...terms].some((value) => !value.trim())
    )
      throw new Error('Invalid book giveaway approval.');
    const bytes = indexStockFile(join(directory, file.sha256), file.size, file.sha256, false);
    records.set(id, { approval, bytes });
  }
  return records;
}
