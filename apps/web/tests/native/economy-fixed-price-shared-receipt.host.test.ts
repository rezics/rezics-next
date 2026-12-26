import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { expect } from 'bun:test';
import { Pool } from 'pg';
import type { Locator, Page, Route } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/governance-reach.ts';
import type { EconomyResult, WalletStatement } from '../../../../services/kernel/src/economy/contract.ts';
import { startAuthStack } from './auth-stack.ts';
import { nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const marketPage = '/en/economy/market?panel=items';
const marketApi = '/v1/economy/market';
const assetId = 'test-points';
const openingBalance = '100';
const amount = '40';
const buyerBalance = '60';
const walletPage = `/en/economy/wallet?asset=${assetId}`;
const expectPage = browserExpect.configure({ timeout: 45_000 });

function value<T>(result: EconomyResult<T>, step: string): T {
  if (result.kind === 'ok') return result.value;
  throw new Error(`${step}: ${result.kind}`);
}

async function read<T>(stack: NativeWebStack, path: string, persona: string): Promise<T> {
  const response = await stack.kernel(path, {}, persona);
  expect(response.status, `Read ${path} as ${persona}`).toBe(200);
  return (await response.json()) as T;
}

async function grantEconomy(stack: NativeWebStack, accountId: string) {
  const granted = await stack.kernel(
    '/v1/grants',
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
  expect(granted.status).toBe(201);
}

async function open(page: Page, stack: NativeWebStack, path: string) {
  page.setDefaultTimeout(45_000);
  const url = new URL(path, stack.web);
  const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  expect(response?.status()).toBe(200);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  await expectAddress(page, url);
}

async function expectAddress(page: Page, target: URL) {
  await expectPage(page).toHaveURL(
    (url) =>
      url.origin === target.origin &&
      url.pathname === target.pathname &&
      url.searchParams.size === target.searchParams.size &&
      [...target.searchParams].every(([key, value]) => url.searchParams.get(key) === value),
  );
}

function fact(region: Locator, label: string) {
  return region.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]');
}

function onlyTrade(trades: { tradeId: string }[]) {
  expect(trades).toHaveLength(1);
  const id = trades[0]!.tradeId;
  expect(id).toMatch(/^[0-9a-f]{64}$/u);
  return id;
}

nativeTest('buyer and seller reopen one fixed-price trade after a lost purchase response', 600_000, async () => {
  const economy = {
    bookId: `test:web-fixed-price-${crypto.randomUUID()}`,
    node: 'b',
    market: { itemHomeId: 'fixed-price-test-items', feeAccountId: crypto.randomUUID(), feeBps: 0n, policyVersion: 1n },
  };
  const itemId = `test-item-${crypto.randomUUID()}`;
  const stack = await startNativeWebStack({ economy });
  // Kernel HTTP composition uses Reylo in the stack child. The case drives the owner stores against its test book.
  const [{ createNativeMarket }, { createEconomyLedger }, { bookFixtureDatabase }] = await Promise.all([
    import('../../../../services/kernel/src/economy/storage/market-runner.ts'),
    import('../../../../services/kernel/src/economy/ledger.ts'),
    import('../../../../services/kernel/test/economy/fixtures/book-reconciliation-native.ts'),
  ]);
  const auth = await startAuthStack(stack);
  const buyer = await stack.authPersona('alice');
  const seller = await stack.authPersona('bob');
  const outsider = await stack.authPersona('outsider');
  for (const { accountId } of [buyer, seller, outsider]) await grantEconomy(stack, accountId);

  const pool = new Pool({ connectionString: stack.databaseUrl });
  try {
    const database = bookFixtureDatabase(pool);
    const market = createNativeMarket(database, { bookId: economy.bookId, itemHomeId: economy.market.itemHomeId });
    const ledger = createEconomyLedger(database, economy.bookId);
    value(await ledger.provisionAsset({ id: assetId, scale: 0, transferable: true }), 'Provision test points');
    value(
      await ledger.issue({ accountId: buyer.accountId, assetId, operationId: 'opening', amount: openingBalance }),
      'Issue buyer test points',
    );
    expect(await market.item.register({ itemId, holderId: seller.accountId, marketable: true })).toMatchObject({
      kind: 'ok',
    });
    const itemPath = `${marketApi}/items/${itemId}`;
    expect(await read(stack, itemPath, 'bob')).toMatchObject({ itemId, generation: '1', reserved: false });

    const sellerSession = await auth.signIn('bob', { returnTo: marketPage, sessionOnly: true });
    const sellerPage = sellerSession.continueOnPage();
    await open(sellerPage, stack, marketPage);
    const sell = sellerPage.getByRole('region', { name: 'Sell an item', exact: true });
    await sell.getByText('Find by item code', { exact: true }).click();
    await sell.getByLabel('Owned item ID', { exact: true }).fill(itemId);
    await sell.getByRole('button', { name: 'Find item', exact: true }).click();
    await sell.getByRole('combobox', { name: 'Payment asset' }).click();
    await sellerPage.getByRole('option', { name: assetId, exact: true }).click();
    await sell.getByLabel(`Price in ${assetId}`, { exact: true }).fill(amount);
    await sell.getByRole('button', { name: 'Review listing', exact: true }).click();
    await expectPage(sell.getByText(shortenIdentifier(itemId), { exact: true })).toBeVisible();
    await sell.getByRole('button', { name: 'List item', exact: true }).click();
    await expectPage(sell.getByRole('button', { name: 'Cancel listing' })).toBeVisible();
    const {
      listing: { listingId },
    } = await read<{ listing: { listingId: string } }>(stack, itemPath, 'bob');
    await expectPage(sell.getByText(shortenIdentifier(listingId), { exact: true })).toBeVisible();
    const listingPath = `${marketApi}/listings/${listingId}`;
    expect(await read(stack, listingPath, 'alice')).toMatchObject({
      listingId,
      itemId,
      generation: '1',
      revision: '0',
      assetId,
      amount,
      status: 'open',
    });
    await sellerPage.close();

    const buyerSession = await auth.signIn('alice', { returnTo: marketPage, sessionOnly: true });
    const buyerPage = buyerSession.continueOnPage();
    await open(buyerPage, stack, marketPage);
    const openListings = buyerPage.getByRole('region', { name: 'Open listings', exact: true });
    const offer = openListings
      .getByRole('listitem')
      .filter({ has: buyerPage.getByText(shortenIdentifier(itemId), { exact: true }) });
    await offer.getByRole('button', { name: 'Review purchase', exact: true }).click();
    await expectPage(fact(offer, 'Price')).toHaveText(`${amount} ${assetId}`);

    const serverAction = '**/_serverFn/**';
    let first: { body: string; status: number } | undefined;
    let replayBody: string | undefined;
    const loseFirstPurchase = async (route: Route) => {
      const request = route.request();
      const body = request.postData();
      if (request.method() === 'POST' && body?.includes('buy-item') && body.includes(listingId)) {
        if (!first) {
          const response = await route.fetch({ maxRetries: 0 });
          first = { body, status: response.status() };
          await route.abort('failed');
          return;
        }
        replayBody = body;
      }
      await route.continue();
    };
    const tradesPath = `${marketApi}/trades`;
    const purchasePath = `${listingPath}/purchases`;
    const purchaseWrites = () =>
      stack
        .kernelRequests()
        .filter((request) => !request.fixtureRequest && request.method === 'POST' && request.url === purchasePath);
    let tradeId: string;
    await buyerPage.route(serverAction, loseFirstPurchase);
    try {
      await offer.getByRole('button', { name: 'Confirm purchase', exact: true }).click();
      const retry = openListings.getByRole('button', { name: 'Retry this purchase', exact: true });
      await expectPage(retry).toBeEnabled();
      expect(first?.status).toBe(200);
      await stack.syncKernelRequests();
      const [accepted] = purchaseWrites();
      expect(purchaseWrites()).toHaveLength(1);
      expect(accepted?.responseStatus).toBe(200);
      expect(accepted?.idempotencyKey).toMatch(/^"[0-9a-f-]{36}"$/u);
      tradeId = onlyTrade((await read<{ trades: { tradeId: string }[] }>(stack, tradesPath, 'alice')).trades);

      // Drive the native owner work for this disposable book before the command is replayed.
      const acknowledged: string[] = [];
      for (let pass = 0; pass < 4; pass++) {
        const work = await market.sweep(8);
        expect(work.retry).toEqual([]);
        acknowledged.push(...work.acknowledged);
      }
      const delivery = `market:deliver_item:${tradeId}`;
      expect(acknowledged.filter((id) => id === delivery)).toEqual([delivery]);
      expect(await read(stack, `${tradesPath}/${tradeId}`, 'alice')).toMatchObject({ status: 'completed' });

      await retry.click();
      await expectAddress(buyerPage, new URL(`${marketPage}&receipt=${tradeId}`, stack.web));
      const selected = buyerPage.getByRole('region', { name: 'Selected trade', exact: true });
      await expectPage(selected.getByText(shortenIdentifier(tradeId), { exact: true })).toBeVisible();
      await expectPage(selected.getByText('Completed', { exact: true })).toBeVisible();
      expect(replayBody).toBe(first?.body);
      await stack.syncKernelRequests();
      expect(purchaseWrites().map(({ idempotencyKey, responseStatus }) => [idempotencyKey, responseStatus])).toEqual([
        [accepted!.idempotencyKey, 200],
        [accepted!.idempotencyKey, 200],
      ]);
    } finally {
      await buyerPage.unroute(serverAction, loseFirstPurchase);
    }
    await buyerPage.close();
    expect(await market.sweep(8)).toEqual({ decisions: [], acknowledged: [], retry: [] });

    const receiptPath = `${marketPage}&receipt=${tradeId}`;
    const tradePath = `${tradesPath}/${tradeId}`;
    const receipt = {
      tradeId,
      listingId,
      itemId,
      itemName: itemId,
      scale: 0,
      status: 'completed',
      assetId,
      amount,
      fee: '0',
      sellerNet: amount,
    };
    // Match the ledger operations to the transaction UUIDs projected into the two Wallet statements.
    const captureOperation = `market:escrow_funds:${tradeId}`;
    const proceedsOperation = `market:release_proceeds:${tradeId}:seller`;
    const { rows: transactions } = await pool.query<{ operation: string; id: string }>(
      `SELECT operation_id AS operation, transaction_id::text AS id FROM economy.journal
       WHERE book_id = $1 AND asset_id = $2
         AND ((operation_id = $3 AND kind = 'capture_allocation') OR (operation_id = $4 AND kind = 'transfer'))
       ORDER BY operation_id`,
      [economy.bookId, assetId, captureOperation, proceedsOperation],
    );
    expect(transactions.map(({ operation }) => operation)).toEqual([captureOperation, proceedsOperation]);
    const [capture, proceeds] = transactions;
    const postings = [
      {
        persona: 'alice',
        session: buyerSession,
        operationId: capture!.id,
        kind: 'capture',
        postedDelta: `-${amount}`,
        heldDelta: `-${amount}`,
        posted: buyerBalance,
      },
      {
        persona: 'bob',
        session: sellerSession,
        operationId: proceeds!.id,
        transactionId: proceeds!.id,
        kind: 'transfer',
        postedDelta: amount,
        heldDelta: '0',
        posted: amount,
      },
    ] as const;
    for (const { persona, session, posted, ...posting } of postings) {
      expect(await read(stack, tradePath, persona)).toEqual(receipt);
      const page = await session.context.newPage();
      await open(page, stack, marketPage);
      const history = page.getByRole('region', { name: 'Your item trades', exact: true });
      await expectPage(history.getByRole('listitem')).toHaveCount(1);
      await history.getByRole('link', { name: shortenIdentifier(itemId), exact: true }).click();
      await expectAddress(page, new URL(receiptPath, stack.web));
      const selected = page.getByRole('region', { name: 'Selected trade', exact: true });
      await expectPage(selected.getByText('Completed', { exact: true })).toBeVisible();
      await expectPage(selected.getByText(shortenIdentifier(tradeId), { exact: true })).toBeVisible();
      await expectPage(fact(selected, 'Price')).toHaveText(`${amount} ${assetId}`);
      await expectPage(fact(selected, 'Fee')).toHaveText(`0 ${assetId}`);
      await expectPage(fact(selected, 'Seller proceeds')).toHaveText(`${amount} ${assetId}`);

      const { entries } = await read<WalletStatement>(stack, `/v1/economy/wallets/${assetId}/statement`, persona);
      expect(entries.filter((entry) => entry.postedDelta !== '0' && entry.kind !== 'issue')).toEqual([
        expect.objectContaining(posting),
      ]);
      await open(page, stack, walletPage);
      const balances = page.getByRole('region', { name: 'Asset balances', exact: true });
      const balance = balances
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name: assetId, exact: true }) });
      await expectPage(fact(balance, 'Posted')).toHaveText(posted);
      await expectPage(fact(balance, 'Held')).toHaveText('0');
      const statement = page.getByRole('region', { name: `${assetId} statement`, exact: true });
      const operation = shortenIdentifier(posting.operationId);
      if ('transactionId' in posting) {
        await statement.locator(`a[href*="transaction=${posting.transactionId}"]`).click();
      } else {
        await statement.locator('details').filter({ hasText: operation }).locator('summary').click();
      }
      const entry = statement.getByRole('listitem').filter({ has: page.getByText(operation, { exact: true }) });
      await expectPage(entry).toHaveCount(1);
      await expectPage(fact(entry, 'Posted change')).toHaveText(
        posting.kind === 'transfer' ? '+' + posting.postedDelta : posting.postedDelta,
      );
      if (posting.heldDelta !== '0') await expectPage(fact(entry, 'Held change')).toHaveText(posting.heldDelta);
      else await expectPage(fact(entry, 'Held change')).toHaveCount(0);
      await page.close();
    }

    expect(await market.item.readItem(itemId)).toMatchObject({ holderId: buyer.accountId, generation: 2n });
    expect(await read(stack, itemPath, 'alice')).toEqual({
      itemId,
      itemName: itemId,
      generation: '2',
      marketable: true,
      reserved: false,
      listing: null,
    });
    expect((await stack.kernel(itemPath, {}, 'bob')).status).toBe(404);

    expect(await read(stack, tradesPath, 'outsider')).toEqual({ trades: [], next: null });
    expect((await stack.kernel(tradePath, {}, 'outsider')).status).toBe(404);
    const outsiderSession = await auth.signIn('outsider', { returnTo: marketPage, sessionOnly: true });
    const outsiderPage = outsiderSession.continueOnPage();
    await open(outsiderPage, stack, marketPage);
    await expectPage(outsiderPage.getByText('You have no item trades on this page.', { exact: true })).toBeVisible();
    await open(outsiderPage, stack, receiptPath);
    await expectPage(outsiderPage.getByRole('alert')).toContainText('This page or record is unavailable.');
    await expectPage(outsiderPage.getByRole('region', { name: 'Selected trade', exact: true })).toHaveCount(0);
    await expectPage(outsiderPage.getByText(shortenIdentifier(tradeId), { exact: true })).toHaveCount(0);
  } finally {
    await pool.end();
  }
});
