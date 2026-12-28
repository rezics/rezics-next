import type { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../../src/access/gates/catalogue.ts';
import { createEconomyLedger } from '../../../src/economy/ledger.ts';
import type { AssetSaleLedgerConfig } from '../../../src/economy/asset-sale-contract.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { bookFixtureDatabase } from './book-reconciliation-native.ts';

export async function assetSaleFixture(pool: Pool) {
  const config = {
    mode: 'test',
    node: 'b',
    bookId: `test:asset-sale-${crypto.randomUUID()}`,
    assetId: 'points',
    feeAccountId: crypto.randomUUID(),
    escrowAccountId: crypto.randomUUID(),
  } satisfies AssetSaleLedgerConfig;
  const database = bookFixtureDatabase(pool);
  const ledger = createEconomyLedger(database, config.bookId);
  const buyerId = newId(0x6d10);
  const creatorA = newId(0x6d20);
  const creatorB = newId(0x6d30);

  async function grant(accountId: string) {
    await pool.query(
      `INSERT INTO access.resource_grant (route, resource_id, subject_id, subject_kind, action, valid, transaction_id)
       VALUES (0, $1, $2, 'identity', 'gate:economy', tstzrange(clock_timestamp(), NULL, '[)'), $3)`,
      [GLOBAL_CONTEXT.id, accountId, crypto.randomUUID()],
    );
  }

  async function revoke(accountId: string) {
    await pool.query(
      `UPDATE access.resource_grant SET valid = tstzrange(lower(valid), clock_timestamp(), '[)')
       WHERE route = 0 AND resource_id = $1 AND subject_id = $2 AND action = 'gate:economy' AND upper_inf(valid)`,
      [GLOBAL_CONTEXT.id, accountId],
    );
  }

  for (const accountId of [buyerId, creatorA, creatorB]) {
    await pool.query(
      "INSERT INTO access.account(route, account_id, kind, state, transaction_id) VALUES ($1,$2,'actor','active',$2)",
      [routeOf(accountId), accountId],
    );
    await grant(accountId);
  }
  const { assetId } = config;
  const asset = await ledger.provisionAsset({ id: assetId, scale: 0, transferable: true });
  if (asset.kind !== 'ok') throw new Error(asset.kind);
  const issue = await ledger.issue({ assetId, accountId: buyerId, operationId: 'initial', amount: '1000' });
  if (issue.kind !== 'ok') throw new Error(issue.kind);
  return { database, ledger, config, buyerId, creatorA, creatorB, grant, revoke };
}
