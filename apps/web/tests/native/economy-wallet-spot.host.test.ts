import { expect } from 'bun:test';
import { Pool } from 'pg';
import type { Locator } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { lockNativeEconomyAdmission } from '../../../../services/kernel/src/access/gates/economy-admission.ts';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/governance-reach.ts';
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

nativeTest(
  'a signed-in tester buys two lots, releases the remainder and sees the exact linked Wallet posting',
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
      const award = value(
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
          quoteUnitsPerPriceTick: 1n,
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
      expect(value(await work.match(instrumentId, 1n), 'rest the ask').status).toBe('resting');

      const session = await auth.signIn('alice', { returnTo: walletPath, sessionOnly: true });
      const page = session.continueOnPage();
      page.setDefaultTimeout(45_000);
      const opened = await page.goto(new URL(walletPath, stack.web).href, {
        waitUntil: 'domcontentloaded',
        timeout: 120_000,
      });
      expect(opened?.status()).toBe(200);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      expect(new URL(page.url()).pathname).toBe('/en/economy/wallet');
      const balance = page
        .getByRole('region', { name: 'Asset balances', exact: true })
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name: programme.assetId, exact: true }) });
      const statement = page.getByRole('region', { name: `${programme.assetId} statement`, exact: true });
      await expectPage(fact(balance, 'Available')).toHaveText('1,000');
      await expectPage(fact(balance, 'Held')).toHaveText('0');
      await expectPage(statement.getByText(award.statementOperationId, { exact: true })).toBeVisible();

      await page.getByRole('link', { name: 'Spot market', exact: true }).click();
      const orderForm = page.getByRole('region', { name: 'New order', exact: true });
      await orderForm.getByRole('combobox', { name: 'Side', exact: true }).selectOption('buy');
      await orderForm.getByLabel('Lots', { exact: true }).fill('5');
      await orderForm.getByLabel(/Limit price/).fill('120');
      try {
        await Promise.all([
          page.waitForURL((url) => url.pathname === '/en/economy/market' && url.searchParams.has('order')),
          orderForm.getByRole('button', { name: 'Place order', exact: true }).click(),
        ]);
      } catch (cause) {
        await stack.syncKernelRequests();
        const writes = stack
          .kernelRequests()
          .filter(({ method, url, fixtureRequest }) => method === 'POST' && url === ordersPath && !fixtureRequest)
          .map(({ responseStatus }) => responseStatus);
        const alerts = await orderForm.getByRole('alert').allTextContents();
        throw new Error(
          `The order receipt did not open. Kernel responses ${JSON.stringify(writes)}. Form alerts ${JSON.stringify(alerts)}.`,
          { cause },
        );
      }
      const orderUrl = new URL(page.url());
      const orderId = orderUrl.searchParams.get('order')!;
      expect(orderUrl.searchParams.get('instrument')).toBe(instrumentId);
      expect(orderId).toMatch(/^[a-f0-9]{64}$/);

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
      await selected.getByRole('button', { name: 'Cancel remaining lots', exact: true }).click();
      await expectPage(fact(selected, 'Status')).toHaveText('Canceled');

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
      const body = (await fills.json()) as {
        fills: { status: string; lots: string; statementOperations: { quote: string } }[];
      };
      const operation = body.fills[0]?.statementOperations.quote;
      expect(body.fills).toHaveLength(1);
      expect(body.fills[0]?.status).toBe('settled');
      expect(body.fills[0]?.lots).toBe('2');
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
      await expectPage(posting.getByText(operation!, { exact: true })).toBeVisible();
      await expectPage(fact(posting, 'Posted change')).toHaveText('-204');
      await expectPage(statement.getByRole('listitem')).toHaveCount(1);

      await stack.syncKernelRequests();
      const writes = stack
        .kernelRequests()
        .filter(
          ({ method, url, fixtureRequest }) =>
            method === 'POST' && !fixtureRequest && (url === ordersPath || url === `${ordersPath}/${orderId}/cancel`),
        );
      expect(writes.map(({ url, responseStatus }) => [url, responseStatus])).toEqual([
        [ordersPath, 200],
        [`${ordersPath}/${orderId}/cancel`, 200],
      ]);

      await stack.authPersona('governor', 'renew');
      await setEconomyGrant(stack, buyer.accountId, 'revoke');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expectPage(page.getByRole('alert').getByText('Economy is unavailable for this account.')).toBeVisible();
      await expectPage(balance).toHaveCount(0);
      await expectPage(statement).toHaveCount(0);
    } finally {
      await pool.end();
    }
  },
);
