import { createHash } from 'node:crypto';
import { ConfigError } from '../commerce/config.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import { advanceEconomyOwnerPage } from '../economy/ledger.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import { registerEconomyPage, retireEconomySchedules } from './economy-page-service.ts';
import {
  createNativeEconomyTestFunding,
  readEconomyTestFundingConfig,
  type EconomyTestFundingBinding,
} from './economy-test-funding.ts';

function binding(env: WorkContext['env']): EconomyTestFundingBinding | undefined {
  if (process.env.NODE_ENV !== 'development') return;
  const rail = readEconomyTestFundingConfig(env);
  if (!rail) return;
  const bookId = env.KERNEL_ECONOMY_BOOK_ID;
  if (bookId === undefined || !isEconomyBookId(bookId)) throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  const node = env.KERNEL_ECONOMY_NODE;
  if (node === undefined || !node.trim() || node.length > 255) throw new ConfigError('KERNEL_ECONOMY_NODE');
  return { ...rail, bookId, node };
}

export const economyTestFundingWorkModule: WorkModule = {
  name: 'economy-test-funding',
  async register(context) {
    const target = binding(context.env);
    if (context.drainOriginals) return;
    await retireEconomySchedules(context, [['economy.testFunding.every-10-seconds', 'economy.testFunding.dispatch']]);
    if (!target) return;
    const native = createNativeEconomyTestFunding(context.pool, target);
    const scope = createHash('sha256')
      .update(JSON.stringify([target.node, target.assetId, target.namespace, target.mode]))
      .digest('hex');
    registerEconomyPage(context, 'economy_test_funding', () =>
      advanceEconomyOwnerPage(context.pool, { book: target.bookId, lane: 'test_funding', scope }, async () => {
        await native.sweep();
        return null;
      }),
    );
  },
};
