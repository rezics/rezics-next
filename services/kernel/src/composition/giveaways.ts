import { isAbsolute } from 'node:path';
import type { Pool } from 'pg';
import { createGiveaways } from '../commerce/giveaways/service.ts';
import { loadGiveawayStock } from '../commerce/giveaways/stock.ts';
import { ConfigError } from '../database/config-error.ts';
import { isEconomyBookId } from '../economy/contract.ts';

export function readGiveawayConfig(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== 'development') return;
  const directory = env.KERNEL_TEST_BOOK_GIVEAWAYS;
  if (directory === undefined) return;
  if (!isAbsolute(directory)) throw new ConfigError('KERNEL_TEST_BOOK_GIVEAWAYS');
  const bookId = env.KERNEL_ECONOMY_BOOK_ID,
    node = env.KERNEL_ECONOMY_NODE;
  if (!bookId?.startsWith('test:') || !isEconomyBookId(bookId)) throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  if (!node?.trim() || node.length > 255) throw new ConfigError('KERNEL_ECONOMY_NODE');
  return { directory, bookId, node };
}

export function bindGiveaways(
  pool: Pool,
  config: { giveaways?: NonNullable<ReturnType<typeof readGiveawayConfig>> },
  environment: string | undefined,
) {
  if (environment === 'development' && config.giveaways)
    return createGiveaways(pool, config.giveaways, loadGiveawayStock(config.giveaways.directory));
}
