import { dirname, basename } from 'node:path';
import { parseArgs } from 'node:util';
import { Value } from 'typebox/value';
import { assetInventorySchema } from '../src/commerce/asset-shop-contract.ts';
import { readStockDefinition } from '../src/commerce/asset-shop-stock.ts';
import { previewSharing } from '../src/commerce/asset-sharing-preview.ts';
const text = { type: 'string' } as const;
const {
  values: { stock, id, scenario },
} = parseArgs({ options: { stock: text, id: text, scenario: text } });
if (!stock || !id) throw new Error('Choose --stock DIRECTORY and --id OFFER.');
const inventory = readStockDefinition(stock, 'store.json');
if (!Value.Check(assetInventorySchema(), inventory)) throw new Error('Invalid test stock.');
const matches = inventory.offers.filter((offer) => offer.id === id);
if (matches.length !== 1) throw new Error('Choose one exact offer.');
const proposal = scenario === undefined ? undefined : readStockDefinition(dirname(scenario), basename(scenario));
console.log(JSON.stringify(previewSharing(matches[0]!, proposal), null, 2));
