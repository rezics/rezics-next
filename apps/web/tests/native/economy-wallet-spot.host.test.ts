import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { expect } from 'bun:test';
import { Pool } from 'pg';
import type { Locator, Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { lockNativeEconomyAdmission } from '../../../../services/kernel/src/access/gates/economy-admission.ts';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/governance-reach.ts';
import type { SpotOrderFill } from '../../../../services/kernel/src/economy/contract.ts';
import { createEconomyLedger } from '../../../../services/kernel/src/economy/ledger.ts';
import { createRewardCreditIssuePort } from '../../../../services/kernel/src/economy/reward-programme/issue.ts';
import { createSpotStore } from '../../../../services/kernel/src/economy/storage/spot-store.ts';
import { bookFixtureDatabase } from '../../../../services/kernel/test/economy/fixtures/book-reconciliation-native.ts';
import { startAuthStack } from './auth-stack.ts';
import { nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const binding = { bookId: `test:web-economy-${crypto.randomUUID()}`, node: 'b' };
const programme = {
  ...binding,
  mode: 'test',
  assetId: 'reward-credit',
  programId: 'private-reward',
  issuanceSource: 'fixture-contribution',
  amount: '1000',
} as const;
const baseAssetId = 'test-item';
const instrumentId = 'test-credit';
const walletPath = `/en/economy/wallet?asset=${programme.assetId}`;
const marketPath = `/en/economy/market?instrument=${instrumentId}`;
const ordersPath = `/v1/economy/spot/${instrumentId}/orders`;
const expectPage = browserExpect.configure({ timeout: 45_000 });

function value<T>(result: { kind: 'ok'; value: T } | { kind: string }, step: string): T {
  if (result.kind === 'ok' && 'value' in result) return result.value;
  throw new Error(`${step}: ${result.kind}`);
}

function commandHeaders() {
  return { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) };
}

async function setEconomyGrant(stack: NativeWebStack, accountId: string, action: 'grant' | 'revoke') {
  const response = await stack.kernel(
    action === 'grant' ? '/v1/grants' : '/v1/grants:revoke',
    {
      method: 'POST',
      headers: commandHeaders(),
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

function fact(region: Locator, label: string) {
  return region.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]');
}

function orderWrites(stack: NativeWebStack) {
  return stack
    .kernelRequests()
    .filter(
      ({ method, url, fixtureRequest }) =>
        method === 'POST' && !fixtureRequest && (url === ordersPath || url.startsWith(`${ordersPath}/`)),
    );
}

async function openEconomyPage(page: Page, stack: NativeWebStack, path: string) {
  page.setDefaultTimeout(45_000);
  const url = new URL(path, stack.web);
  const opened = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  expect(opened?.status()).toBe(200);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  expect(new URL(page.url()).pathname).toBe(url.pathname);
}

async function placeReviewedOrder(page: Page, stack: NativeWebStack, form: Locator) {
  try {
    await Promise.all([
      page.waitForURL((url) => url.pathname === '/en/economy/market' && url.searchParams.has('order')),
      form.getByRole('button', { name: 'Place order', exact: true }).click(),
    ]);
  } catch (cause) {
    await stack.syncKernelRequests();
    const writes = orderWrites(stack).map(({ responseStatus }) => responseStatus);
    const alerts = await form.getByRole('alert').allTextContents();
    throw new Error(
      `The order receipt did not open. Kernel responses ${JSON.stringify(writes)}. Form alerts ${JSON.stringify(alerts)}.`,
      { cause },
    );
  }
  const url = new URL(page.url());
  const id = url.searchParams.get('order');
  expect(url.searchParams.get('instrument')).toBe(instrumentId);
  expect(id).toMatch(/^[a-f0-9]{64}$/);
  return { url, id: id! };
}

nativeTest(
  'admitted buyers and sellers review native units, release unfilled lots and reopen the exact Wallet postings',
  600_000,
  async () => {
    const stack = await startNativeWebStack({ economy: binding });
    const auth = await startAuthStack(stack);
    const [buyer, seller] = await Promise.all([stack.authPersona('alice'), stack.authPersona('bob')]);
    await setEconomyGrant(stack, buyer.accountId, 'grant');
    await setEconomyGrant(stack, seller.accountId, 'grant');
    const pool = new Pool({ connectionString: stack.databaseUrl });
    try {
      const database = bookFixtureDatabase(pool);
      const ledger = createEconomyLedger(database, binding.bookId);
      const work = createSpotStore(database, binding.bookId);
      value(
        await ledger.provisionAssetProgram({
          id: programme.assetId,
          scale: 0,
          transferable: true,
          programId: programme.programId,
          issuanceSource: programme.issuanceSource,
          version: '1',
          supplyCap: programme.amount,
          redeemable: true,
          expiresAt: null,
        }),
        'provision transferable test reward credit',
      );
      value(
        await ledger.enrollAssetProgramRecipient({
          accountId: buyer.accountId,
          assetId: programme.assetId,
          issuanceSource: programme.issuanceSource,
        }),
        'enroll the admitted buyer',
      );
      const issuer = createRewardCreditIssuePort(database, {
        ...programme,
        admit: (tx, accountId) => lockNativeEconomyAdmission(tx, { accountId, node: binding.node }),
      });
      value(
        await issuer.issue({
          accountId: buyer.accountId,
          actionId: crypto.randomUUID(),
          sourceEventId: 'accepted-contribution-1',
        }),
        'issue fixture-earned credit',
      );
      value(
        await ledger.provisionAsset({ id: baseAssetId, scale: 0, transferable: true }),
        'provision the fixture item',
      );
      value(
        await ledger.issue({
          accountId: seller.accountId,
          assetId: baseAssetId,
          amount: '10',
          operationId: 'fixture-item',
        }),
        'issue stock to the admitted seller',
      );
      value(
        await work.provision({
          id: instrumentId,
          ledgerBookId: binding.bookId,
          policyVersion: 1n,
          baseAssetId,
          quoteAssetId: programme.assetId,
          baseUnitsPerLot: 2n,
          quoteUnitsPerPriceTick: 5n,
          makerFeeBps: 100n,
          takerFeeBps: 200n,
          feeAccountId: crypto.randomUUID(),
        }),
        'install the fixture spot pair',
      );

      const ask = await stack.kernel(
        ordersPath,
        {
          method: 'POST',
          headers: commandHeaders(),
          body: JSON.stringify({ side: 'sell', price: '100', lots: '2' }),
        },
        'bob',
      );
      expect(ask.status, `accept the test seller's ask: ${await ask.text()}`).toBe(200);
      const restingAsk = value(await work.match(instrumentId, 1n), 'rest the ask');
      expect(restingAsk.status).toBe('resting');

      const session = await auth.signIn('alice', { returnTo: walletPath, sessionOnly: true });
      const page = session.continueOnPage();
      await openEconomyPage(page, stack, walletPath);
      const balance = page
        .getByRole('region', { name: 'Asset balances', exact: true })
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name: programme.assetId, exact: true }) });
      const statement = page.getByRole('region', { name: `${programme.assetId} statement`, exact: true });
      await expectPage(fact(balance, 'Available')).toHaveText('1,000');
      await expectPage(fact(balance, 'Held')).toHaveText('0');
      await expectPage(
        fact(statement.getByRole('listitem').filter({ hasText: '+1,000' }), 'Posted change'),
      ).toBeVisible();

      await page.getByRole('link', { name: 'Spot market', exact: true }).click();
      const book = page.getByRole('region', { name: 'Order book', exact: true });
      const bids = book.getByRole('table', { name: 'Bids', exact: true });
      const asks = book.getByRole('table', { name: 'Asks', exact: true });
      await expectPage(book.getByText(`Book revision ${restingAsk.revision}`, { exact: true })).toBeVisible();
      await expectPage(bids.locator('tbody td')).toHaveText(['No bids']);
      await expectPage(asks.locator('tbody td')).toHaveText(['100', '2']);
      await expectPage(asks).toHaveAccessibleDescription(`Prices are in ${programme.assetId} minor units per lot.`);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await book.evaluate((region) => region.scrollWidth <= region.clientWidth + 1)).toBe(true);
        const [bidBox, askBox] = await Promise.all([bids.boundingBox(), asks.boundingBox()]);
        if (!bidBox || !askBox) throw new Error('Both depth tables must have a visible layout');
        if (width === 390) expect(askBox.y).toBeGreaterThan(bidBox.y + bidBox.height);
        else expect(askBox.x).toBeGreaterThan(bidBox.x + bidBox.width);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      const orderForm = page.getByRole('region', { name: 'New order', exact: true });
      await orderForm.getByRole('combobox', { name: 'Side', exact: true }).click();
      await page.getByRole('option', { name: 'Buy', exact: true }).click();
      await orderForm.getByLabel('Lots', { exact: true }).fill('5');
      const limitPrice = orderForm.getByLabel(/Limit price/);
      const reviewOrder = orderForm.getByRole('button', { name: 'Review order', exact: true });
      await limitPrice.fill('119');
      await expectPage(reviewOrder).toBeDisabled();
      await expectPage(orderForm.getByRole('status')).toHaveText('Enter a limit price in increments of 5 minor units.');
      await limitPrice.fill('125');
      await reviewOrder.click();
      const buyReview = orderForm.getByRole('region', { name: 'Review order', exact: true });
      await expectPage(fact(buyReview, 'Required hold')).toHaveText(`640 ${programme.assetId} minor units`);
      await buyReview.getByRole('button', { name: 'Edit order', exact: true }).click();
      await expectPage(limitPrice).toHaveValue('125');
      await limitPrice.fill('120');
      await reviewOrder.click();
      await expectPage(fact(buyReview, 'Side')).toHaveText('Buy');
      await expectPage(fact(buyReview, 'Lots')).toHaveText('5');
      await expectPage(fact(buyReview, 'Limit price')).toHaveText(`120 ${programme.assetId} minor units per lot`);
      await expectPage(fact(buyReview, 'Base quantity')).toHaveText(`10 ${baseAssetId} minor units`);
      await expectPage(fact(buyReview, 'Quote value at limit')).toHaveText(`600 ${programme.assetId} minor units`);
      await expectPage(fact(buyReview, 'Maker fee at limit')).toHaveText(
        `10 ${programme.assetId} minor units (100 bps)`,
      );
      await expectPage(fact(buyReview, 'Taker fee at limit')).toHaveText(
        `15 ${programme.assetId} minor units (200 bps)`,
      );
      await expectPage(fact(buyReview, 'Required hold')).toHaveText(`615 ${programme.assetId} minor units`);
      await expectPage(fact(buyReview, 'Policy version')).toHaveText('1');
      await stack.syncKernelRequests();
      expect(orderWrites(stack)).toHaveLength(0);
      const { url: orderUrl, id: orderId } = await placeReviewedOrder(page, stack, buyReview);

      await page.goto(new URL(walletPath, stack.web).href);
      await expectPage(fact(balance, 'Posted')).toHaveText('1,000');
      await expectPage(fact(balance, 'Available')).toHaveText('385');
      await expectPage(fact(balance, 'Held')).toHaveText('615');

      const ready = value(await work.readyMatches(), 'read the retained match');
      expect(ready).toHaveLength(1);
      const continuation = ready[0]!;
      expect(continuation.instrumentId).toBe(instrumentId);
      const match = value(
        await work.match(instrumentId, continuation.revision),
        'match the browser bid against the ask',
      );
      expect(match.fillIds).toHaveLength(1);
      const fillId = match.fillIds[0]!;
      await stack.authPersona('alice', 'renew');
      const orderRead = await stack.kernel(`${ordersPath}/${orderId}`, {}, 'alice');
      expect(orderRead.status).toBe(200);
      const order = (await orderRead.json()) as { sequence: string };
      expect(order).toMatchObject({ orderId, side: 'buy', lots: '5', remainingLots: '3', status: 'resting' });

      await page.goto(orderUrl.href);
      const selected = page.getByRole('region', { name: `Buy order #${order.sequence}`, exact: true });
      await expectPage(fact(selected, 'Status')).toHaveText('Partially filled');
      await expectPage(selected.getByText('Pending settlement', { exact: true })).toBeVisible();
      await expectPage(fact(selected.locator('ol > li'), 'Lots')).toHaveText('2');
      await expectPage(book.getByText(`Book revision ${match.revision}`, { exact: true })).toBeVisible();
      await expectPage(bids.locator('tbody td')).toHaveText(['120', '3']);
      await expectPage(asks.locator('tbody td')).toHaveText(['No asks']);
      await selected.getByRole('button', { name: 'Cancel remaining lots', exact: true }).click();
      await expectPage(fact(selected, 'Status')).toHaveText('Canceled');
      await expectPage(bids.locator('tbody td')).toHaveText(['No bids']);

      const claim = value(await work.claimFill(fillId), 'claim the protected partial fill');
      value(await work.settleFill(fillId, claim.token), 'settle the protected partial fill');
      await page.getByRole('button', { name: 'Refresh', exact: true }).click();
      const linked = selected.getByRole('link', { name: `${programme.assetId} statement`, exact: true });
      await expectPage(linked).toBeVisible();
      const linkedUrl = new URL((await linked.getAttribute('href'))!, stack.web);
      expect(linkedUrl.pathname).toBe('/en/economy/wallet');
      expect(linkedUrl.searchParams.get('asset')).toBe(programme.assetId);

      await stack.authPersona('alice', 'renew');
      const fills = await stack.kernel(`${ordersPath}/${orderId}/fills`, {}, 'alice');
      expect(fills.status).toBe(200);
      const body = (await fills.json()) as { fills: SpotOrderFill[] };
      const buyFill = body.fills[0];
      const operation = buyFill?.status === 'settled' ? buyFill.statementOperations.quote : undefined;
      expect(body.fills).toMatchObject([
        { status: 'settled', lots: '2', price: '100', baseUnits: '4', quoteUnits: '200', quoteFeeUnits: '4' },
      ]);
      expect(operation).toBeTruthy();
      expect(linkedUrl.searchParams.get('transaction')).toBe(operation);
      expect(linkedUrl.hash).toBe('#wallet-statement');

      for (let index = 0; index < 13; index++) {
        const hold = { accountId: buyer.accountId, assetId: programme.assetId, holdId: `receipt-page-${index}` };
        value(
          await ledger.reserve({
            ...hold,
            amount: '1',
            operationId: `reserve-${index}`,
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          }),
          'advance the statement without changing posted funds',
        );
        value(await ledger.release({ ...hold, operationId: `release-${index}` }), 'release the fixture hold');
      }
      const latest = await stack.kernel(`/v1/economy/wallets/${programme.assetId}/statement?limit=12`, {}, 'alice');
      expect(latest.status).toBe(200);
      const firstPage = (await latest.json()) as { entries: { operationId: string }[] };
      expect(firstPage.entries.some(({ operationId }) => operationId === operation)).toBe(false);

      await linked.click();
      await page.waitForURL(linkedUrl.href);
      await expectPage(fact(balance, 'Available')).toHaveText('796');
      await expectPage(fact(balance, 'Posted')).toHaveText('796');
      await expectPage(fact(balance, 'Held')).toHaveText('0');
      const posting = statement.getByRole('listitem').filter({ hasText: 'Hold captured' });
      await expectPage(posting.getByText(shortenIdentifier(operation!), { exact: true })).toBeVisible();
      await expectPage(fact(posting, 'Posted change')).toHaveText('-204');
      await expectPage(statement.getByRole('listitem')).toHaveCount(1);

      const bid = await stack.kernel(
        ordersPath,
        {
          method: 'POST',
          headers: commandHeaders(),
          body: JSON.stringify({ side: 'buy', price: '90', lots: '1' }),
        },
        'alice',
      );
      expect(bid.status, `accept the test buyer's bid: ${await bid.text()}`).toBe(200);
      const [restBid] = value(await work.readyMatches(), 'read the resting-bid continuation');
      expect(value(await work.match(instrumentId, restBid!.revision), 'rest the bid').status).toBe('resting');

      const sellerSession = await auth.signIn('bob', { returnTo: marketPath, sessionOnly: true });
      const sellerPage = sellerSession.continueOnPage();
      await openEconomyPage(sellerPage, stack, marketPath);
      const sellForm = sellerPage.getByRole('region', { name: 'New order', exact: true });
      await sellForm.getByRole('combobox', { name: 'Side', exact: true }).click();
      await sellerPage.getByRole('option', { name: 'Sell', exact: true }).click();
      await sellForm.getByLabel('Lots', { exact: true }).fill('3');
      await sellForm.getByLabel(/Limit price/).fill('80');
      await sellForm.getByRole('button', { name: 'Review order', exact: true }).click();
      const sellReview = sellForm.getByRole('region', { name: 'Review order', exact: true });
      await expectPage(fact(sellReview, 'Side')).toHaveText('Sell');
      await expectPage(fact(sellReview, 'Lots')).toHaveText('3');
      await expectPage(fact(sellReview, 'Limit price')).toHaveText(`80 ${programme.assetId} minor units per lot`);
      await expectPage(fact(sellReview, 'Base quantity')).toHaveText(`6 ${baseAssetId} minor units`);
      await expectPage(fact(sellReview, 'Quote value at limit')).toHaveText(`240 ${programme.assetId} minor units`);
      await expectPage(fact(sellReview, 'Maker fee at limit')).toHaveText(
        `3 ${programme.assetId} minor units (100 bps)`,
      );
      await expectPage(fact(sellReview, 'Taker fee at limit')).toHaveText(
        `6 ${programme.assetId} minor units (200 bps)`,
      );
      await expectPage(fact(sellReview, 'Required hold')).toHaveText(`6 ${baseAssetId} minor units`);
      await expectPage(fact(sellReview, 'Policy version')).toHaveText('1');
      await stack.syncKernelRequests();
      expect(orderWrites(stack)).toHaveLength(2);
      const { url: sellUrl, id: sellId } = await placeReviewedOrder(sellerPage, stack, sellReview);

      await stack.authPersona('bob', 'renew');
      const baseWallet = `/v1/economy/wallets/${baseAssetId}`;
      const reservedStock = await stack.kernel(baseWallet, {}, 'bob');
      expect(reservedStock.status).toBe(200);
      expect(await reservedStock.json()).toMatchObject({ posted: '6', available: '0', held: '6' });

      const [takeBid] = value(await work.readyMatches(), 'read the browser ask continuation');
      const sellMatch = value(
        await work.match(instrumentId, takeBid!.revision),
        'match the browser ask against the bid',
      );
      expect(sellMatch.fillIds).toHaveLength(1);
      const sellFillId = sellMatch.fillIds[0]!;
      const sellRead = await stack.kernel(`${ordersPath}/${sellId}`, {}, 'bob');
      expect(sellRead.status).toBe(200);
      const sellOrder = (await sellRead.json()) as { sequence: string };
      expect(sellOrder).toMatchObject({
        orderId: sellId,
        side: 'sell',
        lots: '3',
        remainingLots: '2',
        status: 'resting',
      });

      await sellerPage.goto(sellUrl.href, { waitUntil: 'domcontentloaded' });
      const sold = sellerPage.getByRole('region', { name: `Sell order #${sellOrder.sequence}`, exact: true });
      const sellerFill = sold.locator('ol > li');
      await expectPage(fact(sold, 'Status')).toHaveText('Partially filled');
      await expectPage(sellerFill.getByText('Pending settlement', { exact: true })).toBeVisible();
      await expectPage(fact(sellerFill, 'Execution price')).toHaveText('90');
      await expectPage(fact(sellerFill, 'Lots')).toHaveText('1');
      await expectPage(fact(sellerFill, `${programme.assetId} fee in minor units`)).toHaveText('2');
      await sold.getByRole('button', { name: 'Cancel remaining lots', exact: true }).click();
      await expectPage(fact(sold, 'Status')).toHaveText('Canceled');
      await expectPage(sold.getByRole('button', { name: 'Cancel remaining lots', exact: true })).toHaveCount(0);

      const cancelled = await stack.kernel(`${ordersPath}/${sellId}`, {}, 'bob');
      expect(cancelled.status).toBe(200);
      expect(await cancelled.json()).toMatchObject({ remainingLots: '2', status: 'cancelled' });
      const releasedStock = await stack.kernel(baseWallet, {}, 'bob');
      expect(releasedStock.status).toBe(200);
      expect(await releasedStock.json()).toMatchObject({ posted: '6', available: '4', held: '2' });

      const sellClaim = value(await work.claimFill(sellFillId), 'claim the protected sell fill');
      value(await work.settleFill(sellFillId, sellClaim.token), 'settle the protected sell fill');
      await sellerPage.getByRole('button', { name: 'Refresh', exact: true }).click();
      await expectPage(sellerFill.getByText('Settled', { exact: true })).toBeVisible();

      const sellFills = await stack.kernel(`${ordersPath}/${sellId}/fills`, {}, 'bob');
      expect(sellFills.status).toBe(200);
      const sellBody = (await sellFills.json()) as { fills: SpotOrderFill[] };
      expect(sellBody.fills).toMatchObject([
        { status: 'settled', lots: '1', price: '90', baseUnits: '2', quoteUnits: '90', quoteFeeUnits: '2' },
      ]);
      const settledSale = sellBody.fills[0];
      if (settledSale?.status !== 'settled') throw new Error('The sell fill has no settled statement operations');
      const stock = await stack.kernel(baseWallet, {}, 'bob');
      expect(stock.status).toBe(200);
      expect(await stock.json()).toMatchObject({ posted: '4', available: '4', held: '0' });

      const sellerProceeds = sold.getByRole('link', { name: `${programme.assetId} statement`, exact: true });
      const sellerProceedsUrl = new URL((await sellerProceeds.getAttribute('href'))!, stack.web);
      expect(sellerProceedsUrl.pathname).toBe('/en/economy/wallet');
      expect(sellerProceedsUrl.searchParams.get('asset')).toBe(programme.assetId);
      expect(sellerProceedsUrl.searchParams.get('transaction')).toBe(settledSale.statementOperations.quote);
      expect(sellerProceedsUrl.hash).toBe('#wallet-statement');
      await sellerProceeds.click();
      await sellerPage.waitForURL(sellerProceedsUrl.href);
      const sellerStatement = sellerPage.getByRole('region', { name: `${programme.assetId} statement`, exact: true });
      const proceeds = sellerStatement.getByRole('listitem');
      await expectPage(proceeds).toHaveCount(1);
      await expectPage(
        proceeds.getByText(shortenIdentifier(settledSale.statementOperations.quote), { exact: true }),
      ).toBeVisible();
      await expectPage(fact(proceeds, 'Posted change')).toHaveText('+88');
      await sellerSession.context.close();

      await stack.authPersona('alice', 'renew');
      const otherAccountFill = await stack.kernel(`${ordersPath}/${sellId}/fills`, {}, 'alice');
      expect(otherAccountFill.status).toBe(404);

      await stack.syncKernelRequests();
      expect(orderWrites(stack).map(({ url, responseStatus }) => [url, responseStatus])).toEqual([
        [ordersPath, 200],
        [`${ordersPath}/${orderId}/cancel`, 200],
        [ordersPath, 200],
        [`${ordersPath}/${sellId}/cancel`, 200],
      ]);

      await stack.authPersona('governor', 'renew');
      await setEconomyGrant(stack, buyer.accountId, 'revoke');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expectPage(page.getByRole('alert').getByText('Economy is unavailable for this account.')).toBeVisible();
      await expectPage(balance).toHaveCount(0);
      await expectPage(statement).toHaveCount(0);
      await openEconomyPage(page, stack, marketPath);
      await expectPage(page.getByRole('alert').getByText('Economy is unavailable for this account.')).toBeVisible();
      await expectPage(book).toHaveCount(0);
    } finally {
      await pool.end();
    }
    // Stop Auth while Web is still serving, then join the Web fixture's own bounded shutdown.
    await auth.stop();
    await stack.stop();
  },
);
