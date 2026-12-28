import { readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { Value } from 'typebox/value';
import { validatePromotions } from '../economy/promotions.ts';
import { assetInventorySchema, type Inventory } from './asset-shop-contract.ts';
import { fingerprint, validateOffer } from './asset-shop-model.ts';
import { indexStockFile, type StockFile } from './asset-stock-file.ts';

export type Stock = { inventory: Inventory; files: ReadonlyMap<string, StockFile> };

// The operator approves a fixed portfolio and its beneficiaries before any seller can list a file.
// Load only immutable digest paths. A client cannot supply a storage URL or a path.
export function readStockDefinition(directory: string, filename: string): unknown {
  const max = 256 * 1024;
  const path = join(directory, filename);
  const info = lstatSync(path);
  if (!info.isFile() || info.size > max) throw new Error('Invalid test shop file.');
  const bytes = readFileSync(path);
  if (bytes.length > max) throw new Error('Oversize test shop file.');
  return JSON.parse(bytes.toString('utf8'));
}

export function loadStock(directory: string): Stock {
  const inventory = readStockDefinition(directory, 'store.json');
  if (!Value.Check(assetInventorySchema(), inventory)) throw new Error('Invalid asset shop inventory.');
  const ids = new Set(inventory.offers.map((row) => row.id));
  if (ids.size !== inventory.offers.length) throw new Error('Duplicate offer ID.');
  validatePromotions(inventory.promotions ?? [], inventory.assetId, ids);
  if (inventory.promotions?.some((rule) => rule.id.startsWith('member-')))
    throw new Error('Reserved membership campaign ID.');
  const plans = new Set<string>();
  for (const plan of inventory.plans ?? []) {
    const access = plan.access.map((id) => inventory.offers.find((offer) => offer.id === id));
    const seller = fingerprint(access[0]?.creators ?? []);
    if (
      plans.has(plan.id) ||
      !plan.terms.trim() ||
      plan.keep > plan.access.length ||
      plan.discountTargets.length > 0 !== (plan.discountBps > 0 || plan.credits !== '0') ||
      access.some((offer) => !offer || offer.requires.length > 0 || fingerprint(offer.creators) !== seller) ||
      plan.discountTargets.some(
        (id) => !inventory.offers.some((offer) => offer.id === id && fingerprint(offer.creators) === seller),
      )
    )
      throw new Error('Invalid subscription or mismatched beneficiaries.');
    plans.add(plan.id);
  }
  const files = new Map<string, StockFile>();
  let total = 0;
  for (const offer of inventory.offers) {
    validateOffer(offer, ids);
    for (const file of offer.files) {
      if (!files.has(file.sha256)) {
        total += file.size;
        if (total > 32 * 1024 ** 3) throw new Error('Stock exceeds 32 GiB.');
        files.set(
          file.sha256,
          indexStockFile(join(directory, file.sha256), file.size, file.sha256, total <= 8 * 1024 ** 2),
        );
      }
      if (files.get(file.sha256)!.size !== file.size) throw new Error('Test shop length mismatch.');
    }
  }
  return { inventory, files };
}
