import { isAbsolute } from 'node:path';
import type { Pool } from 'pg';
import { createAssetShopApplication } from '../commerce/asset-shop.ts';
import { loadStock, type Stock } from '../commerce/asset-shop-stock.ts';
import { lockNativeEconomyAdmission } from '../access/gates/economy-admission.ts';
import { ConfigError } from '../database/config-error.ts';
import type { AssetSaleLedgerConfig } from '../economy/asset-sale-contract.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import { createAssetSaleLedger } from '../economy/storage/asset-sale.ts';
import { promotionContext } from '../economy/storage/promotion-redemption.ts';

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

export function createAssetShop(pool: Pool, config: AssetSaleLedgerConfig, stock: Stock) {
  const ledger = createAssetSaleLedger(config, lockNativeEconomyAdmission);
  return createAssetShopApplication(pool, ledger, stock, promotionContext);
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
