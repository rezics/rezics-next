import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { expect } from 'bun:test';
import { Pool } from 'pg';
import type { Locator, Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { prepareAuctionReadback, auctionReadbackBinding, setAuctionReadbackGrant } from './auction-readback-fixture.ts';
import { startAuthStack } from './auth-stack.ts';
import { nativeTest } from './lifecycle.ts';
import { startNativeWebStack } from './stack.ts';

const marketPath = '/en/economy/market?panel=auctions';
const expectPage = browserExpect.configure({ timeout: 45_000 });

function fact(region: Locator, label: string) {
  return region.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]');
}

function receipt(region: Locator, label: string) {
  return region.locator('details').getByText(label, { exact: true }).locator('xpath=ancestor::dl[1]');
}

function auctionDetails(page: Page) {
  return page.getByRole('region', { name: 'Auction details', exact: true });
}

function myAuctions(page: Page) {
  return page.getByRole('region', { name: 'Your auction receipts', exact: true });
}

type Readback = Awaited<ReturnType<typeof prepareAuctionReadback>>;
type Persona = Readback['actors'][keyof Readback['actors']];

async function reopenAuction(page: Page, origin: string, fixture: Readback) {
  const itemCode = shortenIdentifier(fixture.itemId);
  const item = myAuctions(page).getByRole('link', { name: itemCode, exact: true });
  await expectPage(item).toBeVisible();
  const address = new URL((await item.getAttribute('href'))!, origin);
  expect(address.pathname).toBe('/en/economy/market');
  expect(address.searchParams.get('panel')).toBe('auctions');
  expect(address.searchParams.get('auction')).toBe(fixture.auctionId);
  await item.click();
  await page.waitForURL(address.href);
  const details = auctionDetails(page);
  await expectPage(details.getByRole('heading', { level: 3 }).getByText(itemCode, { exact: true })).toBeVisible();
  await details.getByText('References and fees', { exact: true }).click();
  await inspectReference(details, 'Auction ID', fixture.auctionId);
  await expectPage(fact(details, 'Item generation')).toHaveText(fixture.offeredGeneration);
  await expectPage(details.getByText('Sold', { exact: true })).toBeVisible();
  return details;
}

async function inspectReference(region: Locator, label: string, value: string) {
  const reference = fact(region.locator('details'), label);
  const code = reference.getByRole('button', { name: /^Copy full ID/ });
  await code.hover();
  await expectPage(region.page().getByRole('tooltip').getByText(value, { exact: true })).toBeVisible();
  await region.page().keyboard.press('Escape');
}

async function expectDelivery(details: Locator, fixture: Readback) {
  await inspectReference(details, 'Trade receipt', fixture.settlement.tradeId);
  const trade = details.getByRole('heading', { name: 'Trade receipt · Completed' }).locator('..');
  await expectPage(trade).toBeVisible();
  await expectPage(fact(trade, 'Bid amount')).toHaveText(`${fixture.settlement.amount} ${fixture.assetId}`);
  await expectPage(fact(trade, 'Auction fee')).toHaveText(`${fixture.settlement.feeAmount} ${fixture.assetId}`);
  await expectPage(fact(trade, 'Seller proceeds')).toHaveText(`${fixture.settlement.sellerAmount} ${fixture.assetId}`);
}

async function expectOwnedItem(page: Page, fixture: Readback) {
  const owned = page.getByRole('region', { name: 'List an item for auction', exact: true });
  await owned.getByText('Find by item code', { exact: true }).click();
  await owned.getByLabel('Owned item ID', { exact: true }).fill(fixture.itemId);
  await owned.getByRole('button', { name: 'Find item', exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get('item') === fixture.itemId && !url.searchParams.has('auction'));
  await expectPage(owned.getByText(shortenIdentifier(fixture.itemId), { exact: true })).toBeVisible();
  await expectPage(owned.getByRole('button', { name: 'Change item' })).toBeVisible();
}

async function expectWallet(
  page: Page,
  fixture: Readback,
  entryTitle: 'Hold captured' | 'Hold released',
  expected: Readback['wallet']['winner'] | Readback['wallet']['loser'],
) {
  await page
    .getByRole('navigation', { name: 'Economy', exact: true })
    .getByRole('link', { name: 'Wallet', exact: true })
    .click();
  await page.waitForURL((url) => url.pathname === '/en/economy/wallet');
  const balances = page.getByRole('region', { name: 'Asset balances', exact: true });
  const asset = balances.getByRole('link', { name: fixture.assetId, exact: true });
  await asset.click();
  await page.waitForURL(
    (url) => url.pathname === '/en/economy/wallet' && url.searchParams.get('asset') === fixture.assetId,
  );
  const balance = balances.getByRole('listitem').filter({
    has: page.getByRole('link', { name: fixture.assetId, exact: true }),
  });
  await expectPage(fact(balance, 'Posted')).toHaveText(expected.posted);
  await expectPage(fact(balance, 'Available')).toHaveText(expected.available);
  await expectPage(fact(balance, 'Held')).toHaveText(expected.held);

  const statement = page.getByRole('region', { name: `${fixture.assetId} statement`, exact: true });
  const operation = shortenIdentifier(expected.operationId);
  await statement.locator('details').filter({ hasText: operation }).locator('summary').click();
  const matching = statement.getByRole('listitem').filter({
    has: page.getByText(operation, { exact: true }),
  });
  await expectPage(matching.getByText(entryTitle, { exact: true })).toBeVisible();
  if (expected.postedDelta !== '0') await expectPage(fact(matching, 'Posted change')).toHaveText(expected.postedDelta);
  await expectPage(fact(matching, 'Held change')).toHaveText(expected.heldDelta);
  await expectPage(statement.getByText(entryTitle, { exact: true })).toHaveCount(1);
}

async function openPage(page: Page, origin: string, path: string) {
  page.setDefaultTimeout(45_000);
  const url = new URL(path, origin);
  const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  expect(response?.status()).toBe(200);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  expect(new URL(page.url()).pathname).toBe(url.pathname);
}

nativeTest('CI-ECON-05 settled timed auction keeps item delivery and participant receipts exact', 600_000, async () => {
  const stack = await startNativeWebStack({ economy: auctionReadbackBinding });
  const auth = await startAuthStack(stack);
  const pool = new Pool({ connectionString: stack.databaseUrl });
  try {
    const fixture = await prepareAuctionReadback(stack, pool);
    const { actors, auctionId, winnerBid, loserBid, outsiderAccountId } = fixture;
    const lot = `${marketPath}&auction=${auctionId}`;

    async function inspect(persona: Persona, path: string, check: (page: Page) => Promise<void>) {
      const session = await auth.signIn(persona, { returnTo: path, sessionOnly: true });
      try {
        const page = session.continueOnPage();
        await openPage(page, stack.web, path);
        await check(page);
      } finally {
        await session.context.close();
      }
    }

    await inspect(actors.seller, marketPath, async (page) => {
      const details = await reopenAuction(page, stack.web, fixture);
      await expectDelivery(details, fixture);
      await expectPage(details.getByText('Your bid receipt', { exact: true })).toHaveCount(0);
      await expectPage(details.getByText(shortenIdentifier(loserBid.bidId), { exact: true })).toHaveCount(0);
    });

    await inspect(actors.winner, marketPath, async (page) => {
      const details = await reopenAuction(page, stack.web, fixture);
      const bid = receipt(details, 'Your bid receipt');
      await inspectReference(details, 'Your bid receipt', winnerBid.bidId);
      await expectPage(fact(bid, 'Status')).toHaveText('Winning bid');
      await expectDelivery(details, fixture);
      await expectPage(details.getByText(shortenIdentifier(loserBid.bidId), { exact: true })).toHaveCount(0);
      await expectOwnedItem(page, fixture);
      await expectWallet(page, fixture, 'Hold captured', fixture.wallet.winner);
    });

    await inspect(actors.loser, marketPath, async (page) => {
      const details = await reopenAuction(page, stack.web, fixture);
      const bid = receipt(details, 'Your bid receipt');
      await inspectReference(details, 'Your bid receipt', loserBid.bidId);
      await expectPage(fact(bid, 'Bid amount')).toHaveText(`${loserBid.amount} ${fixture.assetId}`);
      await expectPage(fact(bid, 'Status')).toHaveText('Bid refunded');
      await expectPage(details.getByText('Trade receipt', { exact: true })).toHaveCount(0);
      await expectPage(details.getByText(shortenIdentifier(winnerBid.bidId), { exact: true })).toHaveCount(0);
      await expectWallet(page, fixture, 'Hold released', fixture.wallet.loser);
    });

    await inspect(actors.outsider, lot, async (page) => {
      const details = auctionDetails(page);
      await expectPage(page.getByRole('alert').getByText('This page or record is unavailable.')).toBeVisible();
      await expectPage(details).toHaveCount(0);
      for (const id of [loserBid.bidId, winnerBid.bidId])
        await expectPage(page.getByText(shortenIdentifier(id), { exact: true })).toHaveCount(0);

      await setAuctionReadbackGrant(stack, outsiderAccountId, 'revoke');
      await openPage(page, stack.web, lot);
      await expectPage(page.getByRole('alert').getByText('Economy is unavailable for this account.')).toBeVisible();
      await expectPage(details).toHaveCount(0);
    });

    await stack.syncKernelRequests();
    const detailPath = `/v1/economy/market/auctions/${auctionId}`;
    const installedReads = stack
      .kernelRequests()
      .filter(({ fixtureRequest, method, url }) => !fixtureRequest && method === 'GET' && url === detailPath)
      .map(({ responseStatus }) => responseStatus);
    expect(installedReads.filter((status) => status === 200).length).toBeGreaterThanOrEqual(3);
    expect(installedReads).toContain(404);
  } finally {
    await pool.end();
  }
  await auth.stop();
  await stack.stop();
});
