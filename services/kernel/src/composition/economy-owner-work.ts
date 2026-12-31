import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { ConfigError } from '../commerce/config.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import { advanceEconomyOwnerPage } from '../economy/ledger.ts';
import { createMarketRepairQueue, runMarketRepairWindow } from '../economy/storage/market-repair.ts';
import { createNativeMarket } from '../economy/storage/market-runner.ts';
import type { MarketStoreDatabase } from '../economy/storage/market-store.ts';
import { claimSpotMatches, SPOT_READY_LIMIT } from '../economy/storage/spot-store.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import { createNativeEconomyDatabase, createNativeEconomyLedger } from './economy.ts';
import { createNativeEconomyAuction, readEconomyAuctionConfig, type EconomyAuctionBinding } from './economy-auction.ts';
import { readEconomyMarketConfig } from './economy-market.ts';
import { registerEconomyPage, retireEconomySchedules, type EconomyPage } from './economy-page-service.ts';
import { createNativeEconomySpotWork } from './economy-spot.ts';

type BookBinding = Readonly<{ bookId: string; node: string }>;
type MarketBinding = BookBinding & Readonly<{ itemHomeId: string }>;
const marketWindow = 16;
const creditWindow = 32;

function binding(env: WorkContext['env']) {
  const bookId = env.KERNEL_ECONOMY_BOOK_ID;
  const node = env.KERNEL_ECONOMY_NODE;
  const itemHomeId = env.KERNEL_ECONOMY_MARKET_ITEM_HOME_ID;
  if (bookId !== undefined && !isEconomyBookId(bookId)) throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  if (node !== undefined && (!node.trim() || node.length > 255)) throw new ConfigError('KERNEL_ECONOMY_NODE');
  if (itemHomeId !== undefined && !isEconomyBookId(itemHomeId))
    throw new ConfigError('KERNEL_ECONOMY_MARKET_ITEM_HOME_ID');
  if (bookId === undefined || node === undefined) return {};
  const book = { bookId, node };
  return { book, market: itemHomeId === undefined ? undefined : { ...book, itemHomeId } };
}

function marketDatabase(pool: Pool): MarketStoreDatabase {
  const database = createNativeEconomyDatabase(pool);
  async function native<Value>(
    lane: 'read' | 'transaction',
    work: (client: Pick<PoolClient, 'query'>) => Promise<Value>,
  ) {
    const result = await database[lane](async (client) => ({ kind: 'ok', value: await work(client) }));
    if (result.kind !== 'ok') throw new Error('Economy market native store unavailable');
    return result.value;
  }
  return {
    read: (work) => native('read', work),
    transaction: (work) => native('transaction', work),
  };
}

function spotPages(pool: Pool, owner: BookBinding) {
  const work = createNativeEconomySpotWork(pool, owner);
  const book = owner.bookId;

  async function match(instrument: string, revision: bigint) {
    try {
      await work.match(instrument, revision);
    } catch {
      // A failed instrument stays on the ready index. Its neighbors can still advance.
    }
  }

  return {
    async wake() {
      const rows = await claimSpotMatches(pool, owner);
      for (const row of rows) await match(row.instrumentId, BigInt(row.revision));
      return rows.length === SPOT_READY_LIMIT;
    },
    matches: () =>
      advanceEconomyOwnerPage(pool, { book, lane: 'matches' }, async ({ afterInstrument }) => {
        const page = await work.readyMatches(afterInstrument ?? undefined);
        if (page.kind !== 'ok') throw new Error('Economy match page unavailable');
        for (const row of page.value) await match(row.instrumentId, row.revision);
        return page.value.length === SPOT_READY_LIMIT ? { afterInstrument: page.value.at(-1)!.instrumentId } : null;
      }),
    fills: () =>
      advanceEconomyOwnerPage(pool, { book, lane: 'fills' }, async () => {
        const page = await work.readyFills();
        if (page.kind !== 'ok') throw new Error('Economy fill page unavailable');
        for (const fillId of page.value) {
          try {
            const claim = await work.claimFill(fillId);
            if (claim.kind === 'ok') await work.settleFill(fillId, claim.value.token);
          } catch {
            // A claimed fill becomes due again at its native lease deadline.
          }
        }
        return null;
      }),
  };
}

function marketPage(pool: Pool, target: MarketBinding, auctionBinding?: EconomyAuctionBinding): EconomyPage {
  const database = marketDatabase(pool);
  const market = createNativeMarket(database, target);
  const auction = auctionBinding === undefined ? undefined : createNativeEconomyAuction(pool, auctionBinding);
  const queue = createMarketRepairQueue(database, target);
  const scope = createHash('sha256')
    .update(JSON.stringify([target.node, target.itemHomeId]))
    .digest('hex');
  return () =>
    advanceEconomyOwnerPage(pool, { book: target.bookId, lane: 'market', scope }, async () => {
      try {
        await runMarketRepairWindow(queue, market.resumeTrade);
      } catch {
        // Unsettled requests become due when their leases expire. The ordinary sweep still runs.
      }
      if (auction) await auction.sweep(marketWindow).catch(() => null);
      await market.sweep(marketWindow);
      return null;
    });
}

function creditPage(pool: Pool, book: string): EconomyPage {
  const ledger = createNativeEconomyLedger(pool, book);
  return () =>
    advanceEconomyOwnerPage(pool, { book, lane: 'expiry' }, async (cursor) => {
      let program = cursor.program;
      if (!program) {
        const selected = await ledger.nextExpiredAssetProgram();
        if (selected.kind !== 'ok') throw new Error('Economy expiry head unavailable');
        program = selected.value;
      }
      if (!program) return null;

      const page = await ledger.listExpiredProgramCredits({
        assetId: program.assetId,
        limit: creditWindow,
        ...(cursor.afterAccount && { after: cursor.afterAccount }),
      });
      if (page.kind === 'ok') {
        for (const accountId of page.value.accounts) {
          try {
            await ledger.expireProgramCredits({ assetId: program.assetId, accountId });
          } catch {
            // Positive positions remain due even when an earlier wallet was locked.
          }
        }
        if (page.value.next) return { program, afterAccount: page.value.next };
        // Retirement locks the issuer and probes the native positive-wallet index.
        await ledger.retireExpiredAssetProgram(program.assetId).catch(() => undefined);
      }
      // A failed programme stays due for the next pass without blocking later programmes.
      const following = await ledger.nextExpiredAssetProgram(program);
      if (following.kind !== 'ok') throw new Error('Economy expiry continuation unavailable');
      return following.value ? { program: following.value, afterAccount: null } : null;
    });
}

/** Resolve the immutable native owners before installing any service. */
export function createEconomyOwnerPages(pool: Pool, env: WorkContext['env']) {
  const { book, market } = binding(env);
  if (!book) return;
  const auction =
    market && env.KERNEL_ECONOMY_AUCTION_MODE !== undefined
      ? readEconomyAuctionConfig(env, readEconomyMarketConfig(env))
      : undefined;
  return {
    ...spotPages(pool, book),
    expiry: creditPage(pool, book.bookId),
    market: market ? marketPage(pool, market, auction ? { ...auction, ...market } : undefined) : undefined,
  };
}

export const economyOwnerWorkModule: WorkModule = {
  name: 'economy',
  async register(context) {
    const pages = createEconomyOwnerPages(context.pool, context.env);
    if (context.drainOriginals) return;
    await retireEconomySchedules(context, [
      ['economy.spot.ownerWork.every-10-seconds', 'economy.spot.ownerWork'],
      ['economy.market.ownerWork.every-10-seconds', 'economy.market.ownerWork'],
      ['economy.creditExpiry.every-10-seconds', 'economy.creditExpiry'],
    ]);
    if (!pages) return;
    registerEconomyPage(context, 'economy_spot_wake', pages.wake, 500);
    registerEconomyPage(context, 'economy_spot_matches', pages.matches);
    registerEconomyPage(context, 'economy_spot_fills', pages.fills);
    registerEconomyPage(context, 'economy_credit_expiry', pages.expiry);
    if (pages.market) registerEconomyPage(context, 'economy_market', pages.market);
  },
};
