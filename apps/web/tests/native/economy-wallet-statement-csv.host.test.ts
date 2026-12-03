import { expect } from 'bun:test';
import { text } from 'node:stream/consumers';
import { Pool } from 'pg';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/governance-reach.ts';
import { createEconomyLedger } from '../../../../services/kernel/src/economy/ledger.ts';
import { bookFixtureDatabase } from '../../../../services/kernel/test/economy/fixtures/book-reconciliation-native.ts';
import { startAuthStack } from './auth-stack.ts';
import { nativeTest, settledWithin } from './lifecycle.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack } from './stack.ts';
import { observeWebDocumentModules } from './web-document-modules.ts';

const assetId = 'statement-csv-credit';
const rawOperationId = '=SUM(1,2)';
const rawUnits = '9007199254740993';
const walletPath = `/en/economy/wallet?asset=${assetId}`;
const expectPage = browserExpect.configure({ timeout: 45_000 });

function value<T>(result: { kind: 'ok'; value: T } | { kind: string }): T {
  if (result.kind !== 'ok' || !('value' in result)) throw new Error(`Wallet CSV fixture failed: ${result.kind}`);
  return result.value;
}

nativeTest(
  'an admitted tester exports only the current statement page, with a fresh grant check and shared Wallet entry',
  bundledWebFixtureTimeoutMs + 180_000,
  async () => {
    const binding = { bookId: `test:web-wallet-csv-${crypto.randomUUID()}`, node: 'b' };
    const stack = await startNativeWebStack({ economy: binding, bundledClient: true });
    const auth = await startAuthStack(stack);
    const [alice, bob] = await Promise.all([stack.authPersona('alice'), stack.authPersona('bob')]);
    const { accountId } = alice;

    async function openHomeAccount(page: Page, phone: boolean) {
      const homeStart = (await stack.sampleKernelRequests()).length;
      await page.setViewportSize({ width: phone ? 390 : 1280, height: 860 });
      const opened = await page.goto(`${stack.web}/en`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      expect(opened?.status()).toBe(200);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      const trigger = page.locator(phone ? '#phone-account-menu-button' : '#account-menu-button');
      await expectPage(trigger).toBeVisible();
      const menuStart = (await stack.sampleKernelRequests()).length;
      const wallet = page.getByRole('link', { name: 'Wallet', exact: true });
      await expectPage(wallet).toHaveCount(0);
      await trigger.click();
      const menu = page.locator(phone ? '#phone-account-menu' : '#account-menu');
      await expectPage(menu).toBeVisible();
      await expectPage
        .poll(async () =>
          (await stack.sampleKernelRequests()).slice(menuStart).some((request) => {
            if (
              request.fixtureRequest ||
              request.method !== 'POST' ||
              request.url !== '/v1/viewerActions' ||
              !request.body ||
              request.responseStatus !== 200
            )
              return false;
            const { resources } = JSON.parse(request.body);
            return resources?.length === 1 && resources[0].type === 'access.account' && resources[0].id === accountId;
          }),
        )
        .toBe(true);
      await expectPage(menu.locator('[data-economy-account-entry]')).toHaveAttribute('aria-busy', 'false');
      const expectNoEconomyDataRead = async () => {
        const economyReads = (await stack.sampleKernelRequests())
          .slice(homeStart)
          .filter((request) => !request.fixtureRequest && request.url.startsWith('/v1/economy/'));
        expect(economyReads.map(({ url }) => url)).toEqual([]);
      };
      await expectNoEconomyDataRead();
      return { menu, expectNoEconomyDataRead };
    }

    async function setAdmission(action: 'grant' | 'revoke') {
      await stack.authPersona('governor', 'renew');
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
      expect(response.status, await response.text()).toBe(action === 'grant' ? 201 : 200);
    }

    const pool = new Pool({ connectionString: stack.databaseUrl });
    try {
      const ledger = createEconomyLedger(bookFixtureDatabase(pool), binding.bookId);
      const wallet = { accountId, assetId };
      const openingUnits = (BigInt(rawUnits) + 100n).toString();
      value(await ledger.provisionAsset({ id: assetId, scale: 2, transferable: true }));
      value(await ledger.issue({ ...wallet, operationId: 'opening', amount: openingUnits }));
      value(
        await ledger.transfer({ ...wallet, recipientId: bob.accountId, operationId: rawOperationId, amount: rawUnits }),
      );
      for (let position = 3; position <= 14; position++) {
        value(await ledger.issue({ ...wallet, operationId: `statement-row-${position}`, amount: '1' }));
      }
      const firstPage = value(await ledger.readStatement({ ...wallet, limit: 12 }));
      expect(firstPage.next).toBe('3');
      const { entries } = value(await ledger.readStatement({ ...wallet, before: firstPage.next!, limit: 12 }));
      expect(entries).toHaveLength(2);
      expect(entries[0]).toMatchObject({ operationId: rawOperationId, postedDelta: `-${rawUnits}` });

      const session = await auth.signIn('alice', { returnTo: walletPath, sessionOnly: true });
      const page = session.continueOnPage();
      page.setDefaultTimeout(45_000);
      const url = new URL(walletPath, stack.web);
      const denied = page.getByRole('alert').getByText('Economy is unavailable for this account.');
      const downloadButton = page.getByRole('button', { name: 'Download current page as CSV', exact: true });
      const modules = await observeWebDocumentModules(page, url, (target) => {
        if (target.origin !== url.origin) return 'outside-web';
        return target.pathname.startsWith('/assets/') ? 'built-asset' : 'other-web';
      });
      const runtimeErrors = new Set<string>();
      const observeError = ({ name }: Error) =>
        runtimeErrors.add(/^(?:TypeError|ReferenceError|SyntaxError|RangeError)$/u.test(name) ? name : 'other');
      page.on('pageerror', observeError);
      let documentStatus: number | undefined;
      try {
        const opened = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120_000 });
        documentStatus = opened?.status();
        expect(documentStatus).toBe(200);
        expect(new URL(page.url()).pathname).toBe(url.pathname);
        await expectPage(denied).toBeVisible({ timeout: 120_000 });
      } catch (cause) {
        const bootstrap = await settledWithin(modules.bootstrap(), 500).catch(() => null);
        throw new Error(
          `Wallet document startup: ${JSON.stringify({ documentStatus, runtimeErrors: [...runtimeErrors], modules: modules.snapshot(), bootstrap })}`,
          { cause },
        );
      } finally {
        page.off('pageerror', observeError);
        await settledWithin(modules.close(), 500).catch(() => {});
      }
      await expectPage(downloadButton).toHaveCount(0);

      const ordinary = await openHomeAccount(page, false);
      await expectPage(ordinary.menu.getByRole('link', { name: /^(Wallet|Market)$/ })).toHaveCount(0);

      const anonymous = await auth.newContext('anonymous', { viewport: { width: 1280, height: 860 } });
      try {
        const guest = await anonymous.newPage();
        await guest.goto(`${stack.web}/en`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
        await guest.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
        const economyLinks = { name: /^(Wallet|Market)$/ };
        await expectPage(guest.locator('[data-shell-sign-in]')).toBeVisible();
        await expectPage(guest.locator('#account-menu-button')).toHaveCount(0);
        await expectPage(guest.getByRole('link', economyLinks)).toHaveCount(0);
        await guest.setViewportSize({ width: 390, height: 860 });
        await guest.locator('#phone-account-menu-button').click();
        const menu = guest.getByRole('dialog', { name: 'You', exact: true });
        await expectPage(menu.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
        await expectPage(menu.getByRole('link', economyLinks)).toHaveCount(0);
      } finally {
        await anonymous.close();
      }

      await setAdmission('grant');
      for (const phone of [false, true]) {
        const { menu, expectNoEconomyDataRead } = await openHomeAccount(page, phone);
        const wallet = menu.getByRole('link', { name: 'Wallet', exact: true });
        await expectPage(wallet).toHaveAttribute('href', '/en/economy/wallet');
        if (!phone) await wallet.hover();
        await expectNoEconomyDataRead();
        await wallet.click();
        await expectPage(page).toHaveURL(new URL('/en/economy/wallet', stack.web).href);
        await expectPage(
          page.getByRole('region', { name: 'Asset balances', exact: true }).getByRole('link', {
            name: assetId,
            exact: true,
          }),
        ).toBeVisible();
      }

      await page.setViewportSize({ width: 1280, height: 860 });
      await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      const statement = page.getByRole('region', { name: `${assetId} statement`, exact: true });
      await statement.getByRole('link', { name: 'Next page', exact: true }).click();
      await page.waitForURL((address) => address.searchParams.get('before') === firstPage.next);
      await expectPage(statement.getByText(rawOperationId, { exact: true })).toBeVisible();
      const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
      expect(download.suggestedFilename()).toBe('wallet-statement.csv');
      expect(await text(await download.createReadStream())).toBe(
        [
          '"recorded_at_utc","asset_id","scale","posted_delta_minor_units","held_delta_minor_units","operation_id"',
          `"${entries[0]!.recordedAt}","${assetId}","2","-${rawUnits}","0","pct:%3DSUM(1%2C2)"`,
          `"${entries[1]!.recordedAt}","${assetId}","2","${openingUnits}","0","${entries[1]!.operationId}"`,
          '',
        ].join('\r\n'),
      );

      let extraDownloads = 0;
      page.on('download', () => extraDownloads++);
      await statement.getByRole('link', { name: 'First page', exact: true }).click();
      await expectPage(statement.getByText(firstPage.entries[0]!.operationId, { exact: true })).toBeVisible();
      value(await ledger.issue({ ...wallet, operationId: 'statement-row-15', amount: '1' }));
      await downloadButton.click();
      await expectPage(statement.getByRole('status')).toHaveText(
        'The statement page changed. Refresh to review it before downloading.',
      );

      await setAdmission('revoke');
      await expectPage(downloadButton).toBeVisible();
      await downloadButton.click();
      await expectPage(denied).toBeVisible();
      await expectPage(downloadButton).toHaveCount(0);
      expect(extraDownloads).toBe(0);
      const revoked = await openHomeAccount(page, true);
      await expectPage(revoked.menu.getByRole('link', { name: /^(Wallet|Market)$/ })).toHaveCount(0);
    } finally {
      await pool.end();
    }
  },
);
