import { expect } from 'bun:test';
import type { Pool } from 'pg';
import { lockNativeEconomyAdmission } from '../../../../services/kernel/src/access/gates/economy-admission.ts';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/governance-reach.ts';
import type {
  AuctionBidReceipt,
  AuctionLocator,
  AuctionOptions,
  AuctionView,
} from '../../../../services/kernel/src/economy/auction/contract.ts';
import { createAuctionStore } from '../../../../services/kernel/src/economy/auction/store.ts';
import type { WalletBalance, WalletEntry, WalletStatement } from '../../../../services/kernel/src/economy/contract.ts';
import { createEconomyLedger } from '../../../../services/kernel/src/economy/ledger.ts';
import { marketTradeStatus } from '../../../../services/kernel/src/economy/market/trade.ts';
import { createNativeMarket } from '../../../../services/kernel/src/economy/storage/market-runner.ts';
import { bookFixtureDatabase } from '../../../../services/kernel/test/economy/fixtures/book-reconciliation-native.ts';
import type { NativeWebStack } from './stack.ts';

export const auctionReadbackBinding = {
  bookId: `test:web-auction-${crypto.randomUUID()}`,
  node: 'b',
  market: {
    itemHomeId: `item:web-auction-${crypto.randomUUID()}`,
    feeAccountId: crypto.randomUUID(),
    feeBps: 0n,
    policyVersion: 1n,
  },
  auction: true,
} as const;

const actors = { seller: 'alice', winner: 'bob', loser: 'editor', outsider: 'outsider' } as const;
type Persona = (typeof actors)[keyof typeof actors];

const assetId = 'points';
const offeredGeneration = '1';
const deliveredGeneration = '2';
const auctionsPath = '/v1/economy/market/auctions';
const walletPath = `/v1/economy/wallets/${assetId}`;
const winnerAmount = '59';
const loserAmount = '47';

function value<T>(result: { kind: 'ok'; value: T } | { kind: string }, step: string): T {
  if (result.kind === 'ok' && 'value' in result) return result.value;
  throw new Error(`${step}: ${result.kind}`);
}

function jsonCommand(body: object): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

async function readJson<T>(response: Response, step: string): Promise<T> {
  if (response.status !== 200) throw new Error(`${step}: HTTP ${response.status} ${await response.text()}`);
  return response.json() as Promise<T>;
}

export async function setAuctionReadbackGrant(stack: NativeWebStack, accountId: string, action: 'grant' | 'revoke') {
  if (action === 'revoke') await stack.authPersona('governor', 'renew');
  const response = await stack.kernel(
    action === 'grant' ? '/v1/grants' : '/v1/grants:revoke',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
      body: JSON.stringify({
        resource: { route: PLATFORM_RESOURCE.route, id: PLATFORM_RESOURCE.id },
        subject: { kind: 'account', id: accountId },
        actions: ['gate:economy'],
        valid: '(,)',
      }),
    },
    'governor',
  );
  expect(response.status, `${action} direct Economy admission: ${await response.text()}`).toBe(
    action === 'grant' ? 201 : 200,
  );
}

async function readBalance(stack: NativeWebStack, persona: Persona) {
  return readJson<WalletBalance>(await stack.kernel(walletPath, {}, persona), `read ${persona} Wallet`);
}

async function readWalletOutcome(
  stack: NativeWebStack,
  persona: Persona,
  posted: string,
  expected: Pick<WalletEntry, 'kind' | 'postedDelta' | 'heldDelta'>,
) {
  const balance = await readBalance(stack, persona);
  expect(balance).toMatchObject({ posted, held: '0', available: posted });
  const statement = await readJson<WalletStatement>(
    await stack.kernel(`${walletPath}/statement?limit=12`, {}, persona),
    `read ${persona} statement`,
  );
  const rows = statement.entries.filter(
    (entry) =>
      entry.kind === expected.kind &&
      entry.postedDelta === expected.postedDelta &&
      entry.heldDelta === expected.heldDelta,
  );
  expect(rows).toHaveLength(1);
  const { operationId, postedDelta, heldDelta } = rows[0]!;
  expect(operationId).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  return {
    posted: balance.posted,
    held: balance.held,
    available: balance.available,
    operationId,
    postedDelta,
    heldDelta,
  };
}

export async function prepareAuctionReadback(stack: NativeWebStack, pool: Pool) {
  const {
    bookId,
    node,
    market: { itemHomeId, feeAccountId, feeBps, policyVersion },
  } = auctionReadbackBinding;
  const [seller, winner, loser, outsider] = await Promise.all([
    stack.authPersona(actors.seller),
    stack.authPersona(actors.winner),
    stack.authPersona(actors.loser),
    stack.authPersona(actors.outsider),
  ]);
  const accounts = {
    seller: seller.accountId,
    winner: winner.accountId,
    loser: loser.accountId,
    outsider: outsider.accountId,
  };
  for (const accountId of Object.values(accounts)) await setAuctionReadbackGrant(stack, accountId, 'grant');

  const database = bookFixtureDatabase(pool);
  const ledger = createEconomyLedger(database, bookId);
  const market = createNativeMarket(database, { bookId, itemHomeId });
  const auction = createAuctionStore(database, {
    bookId,
    itemHomeId,
    assetIds: [assetId],
    feeAccountId,
    feeBps,
    policyVersion,
    admit: (client, parties) => lockNativeEconomyAdmission(client, { node, ...parties }),
  });
  value(await ledger.provisionAsset({ id: assetId, scale: 0, transferable: true }), 'provision test points');
  for (const [accountId, amount] of [
    [accounts.winner, '90'],
    [accounts.loser, '73'],
  ] as const)
    value(await ledger.issue({ accountId, assetId, amount, operationId: `issue:${accountId}` }), 'issue test points');
  const itemId = 'c16a12c9-27ac-44f2-bc81-3965bcb0072f';
  value(
    await market.item.register({ itemId, holderId: accounts.seller, marketable: true }),
    'register the seller item',
  );
  const options = await readJson<AuctionOptions>(
    await stack.kernel(`${auctionsPath}/options`, {}, actors.seller),
    'read active auction terms before arming the cutoff',
  );
  expect(options).toEqual({
    assets: [{ assetId, scale: 0 }],
    feeBps: '0',
    feePolicyVersion: '1',
    feeAccountId,
  });

  const { rows } = await pool.query<{ cutoff: string }>(
    'SELECT (floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint + 20000)::text AS cutoff',
  );
  const closesAt = rows[0]!.cutoff;
  const listing = {
    operationId: 'fixture-create',
    itemId,
    generation: offeredGeneration,
    assetId,
    openingAmount: '40',
    closesAt,
    feePolicyVersion: options.feePolicyVersion,
  };
  const { auctionId } = await readJson<AuctionLocator>(
    await stack.kernel(auctionsPath, jsonCommand(listing), actors.seller),
    'list the auction through Kernel',
  );
  const detail = `${auctionsPath}/${auctionId}`;
  async function bid(persona: Persona, amount: string, key: string) {
    return readJson<AuctionBidReceipt>(
      await stack.kernel(`${detail}/bids`, jsonCommand({ operationId: key, assetId, amount }), persona),
      `submit ${persona} sealed bid`,
    );
  }
  const [loserBid, winnerBid] = await Promise.all([
    bid(actors.loser, loserAmount, 'fixture-lower-bid'),
    bid(actors.winner, winnerAmount, 'fixture-higher-bid'),
  ]);
  expect(loserBid.bidId).not.toBe(winnerBid.bidId);
  const [loserHeld, winnerHeld, observerResponse] = await Promise.all([
    readBalance(stack, actors.loser),
    readBalance(stack, actors.winner),
    stack.kernel(detail, {}, actors.outsider),
  ]);
  expect(loserHeld).toMatchObject({ posted: '73', held: loserAmount, available: '26' });
  expect(winnerHeld).toMatchObject({ posted: '90', held: winnerAmount, available: '31' });
  const observer = await readJson<AuctionView>(observerResponse, 'read the open outsider view');
  expect(observer).toMatchObject({ auctionId, status: 'open', ownBid: null, settlement: null });
  expect(JSON.stringify(observer)).not.toContain(winnerBid.bidId);
  expect(JSON.stringify(observer)).not.toContain(loserBid.bidId);

  await pool.query(
    'SELECT pg_sleep(greatest(0, $1::double precision / 1000 - extract(epoch FROM clock_timestamp())) + 0.01)',
    [closesAt],
  );
  expect(await auction.sweep(16)).toMatchObject({ closed: 1, deferred: 0 });
  expect(value(await auction.closeAuction(auctionId), 'replay retained auction close')).toBe('settling');
  for (let phase = 0; phase < 6; phase++) expect((await market.sweep(16)).retry).toEqual([]);
  expect(await auction.sweep(16)).toMatchObject({ closed: 0, released: 1, deferred: 0 });

  expect(await bid(actors.winner, winnerAmount, 'fixture-higher-bid')).toEqual(winnerBid);
  expect(
    await readJson<AuctionLocator>(
      await stack.kernel(auctionsPath, jsonCommand(listing), actors.seller),
      'replay listing',
    ),
  ).toEqual({ auctionId });
  expect(await auction.sweep(16)).toEqual({ closed: 0, released: 0, deferred: 0 });
  expect((await market.sweep(16)).acknowledged).toEqual([]);

  const trade = await market.market.readTrade(winnerBid.bidId);
  expect(trade && marketTradeStatus(trade)).toBe('completed');
  const trades = await pool.query<{ id: string }>(
    'SELECT trade_id AS id FROM economy.market_trade WHERE book_id = $1 AND listing_id = $2',
    [bookId, auctionId],
  );
  expect(trades.rows).toEqual([{ id: winnerBid.bidId }]);
  expect(await market.item.readItem(itemId)).toMatchObject({ holderId: accounts.winner, generation: 2n });

  const settled = await readJson<AuctionView>(
    await stack.kernel(detail, {}, actors.seller),
    'read the seller settlement',
  );
  expect(settled).toMatchObject({
    status: 'sold',
    ownBid: null,
    settlement: {
      tradeId: winnerBid.bidId,
      status: 'completed',
      amount: winnerAmount,
      feeAmount: '0',
      sellerAmount: winnerAmount,
    },
  });
  if (!settled.settlement) throw new Error('The retained auction omitted its seller settlement receipt');
  expect((await stack.kernel(detail, {}, actors.outsider)).status).toBe(404);

  await readWalletOutcome(stack, actors.seller, winnerAmount, {
    kind: 'transfer',
    postedDelta: winnerAmount,
    heldDelta: '0',
  });
  const wallet = {
    winner: await readWalletOutcome(stack, actors.winner, '31', {
      kind: 'capture',
      postedDelta: `-${winnerAmount}`,
      heldDelta: `-${winnerAmount}`,
    }),
    loser: await readWalletOutcome(stack, actors.loser, '73', {
      kind: 'release',
      postedDelta: '0',
      heldDelta: `-${loserAmount}`,
    }),
  };
  expect((await stack.kernel(`${walletPath}/statement/${wallet.winner.operationId}`, {}, actors.outsider)).status).toBe(
    404,
  );
  return {
    actors,
    outsiderAccountId: accounts.outsider,
    auctionId,
    itemId,
    assetId,
    offeredGeneration,
    deliveredGeneration,
    winnerBid,
    loserBid,
    settlement: settled.settlement,
    wallet,
  };
}
