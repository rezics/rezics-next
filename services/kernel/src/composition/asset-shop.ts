import { isAbsolute } from 'node:path';
import type { Pool } from 'pg';
import { ConfigError } from '../commerce/config.ts';
import { createAssetShop } from '../commerce/asset-shop.ts';
import { loadStock } from '../commerce/asset-shop-model.ts';
import { isEconomyBookId } from '../economy/contract.ts';

export function readAssetShopConfig(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== 'development') return;
  const directory = env.KERNEL_TEST_ASSET_SHOP;
  if (directory === undefined) return;
  if (!isAbsolute(directory)) throw new ConfigError('KERNEL_TEST_ASSET_SHOP');
  const bookId = env.KERNEL_ECONOMY_BOOK_ID,
    node = env.KERNEL_ECONOMY_NODE;
  if (!bookId?.startsWith('test:') || !isEconomyBookId(bookId)) throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  if (!node?.trim() || node.length > 255) throw new ConfigError('KERNEL_ECONOMY_NODE');
  return { directory, bookId, node };
}

export function bindAssetShop(
  pool: Pool,
  config: { assetShop?: NonNullable<ReturnType<typeof readAssetShopConfig>> },
  environment: string | undefined,
) {
  if (environment !== 'development' || !config.assetShop) return;
  const { bookId, node, directory } = config.assetShop;
  const stock = loadStock(directory);
  const { assetId, feeAccountId, escrowAccountId } = stock.inventory;
  return createAssetShop(pool, { bookId, node, assetId, feeAccountId, escrowAccountId, mode: 'test' }, stock);
}
