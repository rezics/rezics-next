// Issue a fixed opening set through the real owners. Repeating the command cannot replace a sold copy.
import { Pool } from 'pg';
import { lockNativeEconomyAdmission } from '../src/access/gates/economy-admission.ts';
import { isEconomyBookId } from '../src/economy/contract.ts';
import { createEconomyLedger } from '../src/economy/ledger.ts';
import { createNativeMarket } from '../src/economy/storage/market-runner.ts';
import type { MarketStoreDatabase } from '../src/economy/storage/market-store.ts';
import { derivedId, routeOf } from '../src/route/route.ts';

const [holder, ...rest] = process.argv.slice(2);
const accountId = holder?.toLowerCase();
const {
  DATABASE_URL: connectionString,
  KERNEL_ECONOMY_BOOK_ID: bookId,
  KERNEL_ECONOMY_MARKET_ITEM_HOME_ID: itemHomeId,
  KERNEL_ECONOMY_NODE: node,
} = process.env;

if (
  process.env.NODE_ENV !== 'development' ||
  !connectionString ||
  !node?.trim() ||
  !bookId?.startsWith('test:') ||
  !isEconomyBookId(bookId) ||
  !itemHomeId?.startsWith('test:') ||
  !isEconomyBookId(itemHomeId) ||
  !accountId ||
  routeOf(accountId) === null ||
  rest.length
)
  throw new Error('Choose a development database, node, test book, test item home and one admitted account.');

const pool = new Pool({ connectionString });
try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '5s'");
    const admission = await lockNativeEconomyAdmission(client, { node, accountId });
    if (admission !== 'allowed') throw new Error('Test account unavailable.');
    const database: MarketStoreDatabase = { transaction: (work) => work(client), read: (work) => work(client) };
    const { item } = createNativeMarket(database, { bookId, itemHomeId });
    for (const copy of [1, 2, 3]) {
      const result = await item.register({
        itemId: derivedId(accountId, `inventory/Northwind/${copy}`, 0),
        definitionId: 'Northwind-2.3.1',
        holderId: accountId,
        marketable: copy !== 3,
      });
      if (result.kind !== 'ok') throw new Error('Incompatible test item.');
    }
    const ledger = createEconomyLedger(database, bookId);
    for (const [id, inventory, amount] of [
      ['Iron-ore', true, '500'],
      ['points', false, '1000'],
    ] as const) {
      const asset = await ledger.provisionAsset({ id, inventory, scale: 0, transferable: true });
      if (asset.kind !== 'ok') throw new Error('Incompatible test asset.');
      const issued = await ledger.issue({
        assetId: id,
        amount,
        accountId,
        operationId: `inventory/opening/${id}/${accountId}`,
      });
      if (issued.kind !== 'ok') throw new Error('Test issue unavailable.');
    }
    await client.query('COMMIT');
    console.log('Inventory demo opening recorded. Repeating it retains the same items and credits.');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
