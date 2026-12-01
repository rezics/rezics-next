import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import type { Page } from 'playwright';
import {
  startNativeCreatorStatementsFixture,
  type NativeCreatorStatementsFixture,
} from './native-creator-statements-fixture.ts';

setDefaultTimeout(600_000);

let fixture: NativeCreatorStatementsFixture;

function localizedAddress(address: string, locale: string): URL {
  const url = new URL(address);
  url.pathname = url.pathname.replace(/^\/en\//, `/${locale}/`);
  return url;
}

async function openStatement(page: Page, address: URL) {
  await page.goto(address.href, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

beforeAll(async () => {
  fixture = await startNativeCreatorStatementsFixture();
}, 600_000);

afterAll(async () => {
  await fixture?.close();
}, 180_000);

describe('native creator statements', () => {
  test('binds admitted provider records, owner reads, independent continuations, and served routes', async () => {
    expect(fixture.accounts.creator).not.toBe(fixture.accounts.otherCreator);
    expect(fixture.accounts.creator).not.toBe(fixture.accounts.payoutOperator);
    expect(fixture.accounts.buyer).not.toBe(fixture.accounts.creator);
    expect(fixture.responses.webhook.every((response) => response.status === 200)).toBe(true);

    expect(fixture.statements.paid).toMatchObject({
      creatorAccountId: fixture.accounts.creator,
      currency: 'usd',
      state: 'open',
      revision: 1,
    });
    expect(fixture.statements.paged).toMatchObject({ creatorAccountId: fixture.accounts.creator });
    expect(fixture.statements.otherCreator).toMatchObject({ creatorAccountId: fixture.accounts.otherCreator });
    expect(fixture.statements.paid.period).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
    expect(fixture.statements.paid.moneyUnit).toMatchObject({ system: 'stripe-api', factsVersion: 'stripe-money-v1' });

    const paid = (await fixture.responses.markPaid.clone().json()).statement;
    expect(paid).toMatchObject({
      id: fixture.statements.paid.id,
      state: 'paid',
      paidReference: expect.stringMatching(/^external-test-reference:/),
      revision: fixture.statements.paid.revision + 1,
    });
    expect(Number.isFinite(Date.parse(paid.paidAt))).toBe(true);
    expect(paid.paidAt.slice(0, 7) > fixture.statements.paid.period).toBe(true);

    expect(fixture.responses.listFirst.status).toBe(200);
    expect(fixture.responses.listNext.status).toBe(200);
    expect(fixture.listCursor.length).toBeGreaterThan(0);
    expect(fixture.lines.first.lines).toHaveLength(1);
    expect(fixture.lines.next.lines).toHaveLength(1);
    expect(fixture.lines.first.next).toBe(fixture.lineCursor);
    expect(fixture.lines.next.next).toBeNull();
    expect(fixture.lines.next.lines[0]).toMatchObject({
      statementId: fixture.statements.paged.id,
      creatorAccountId: fixture.accounts.creator,
      kind: 'refund',
    });
    expect(fixture.lines.next.lines[0]!.grossMinor).toBeLessThan(0);
    expect(fixture.lines.next.lines[0]!.netReceiptsMinor).toBeLessThan(0);
    expect(fixture.lines.next.lines[0]!.period).toBe(fixture.statements.paged.period);
    expect(new Date(fixture.lines.next.lines[0]!.recordedAt).toISOString()).toBe(
      fixture.lines.next.lines[0]!.recordedAt,
    );

    const address = new URL(fixture.addresses.detailLineContinuation);
    expect(address.pathname).toBe(`/en/creator/statements/${fixture.statements.paged.id}`);
    expect(address.searchParams.get('cursor')).toBe(fixture.lineCursor);
    expect(address.searchParams.get('from')).toBe(fixture.listCursor);
    expect(fixture.lineCursor).not.toBe(fixture.listCursor);
    expect(fixture.responses.webList.status).toBe(200);
    expect(fixture.responses.webDetail.status).toBe(200);
    expect(fixture.responses.otherCreatorWebDetail.status).toBe(200);
    const concealedHtml = await fixture.responses.otherCreatorWebDetail.clone().text();
    expect(concealedHtml).not.toContain(paid.paidReference);
    expect(concealedHtml).not.toContain(fixture.lines.next.lines[0]!.balanceTransactionId);

    expect(fixture.responses.otherCreatorDetail.status).toBe(404);
    expect(fixture.responses.suspendedList.status).toBe(404);
    const denied = `${await fixture.responses.otherCreatorDetail.clone().text()} ${await fixture.responses.suspendedList
      .clone()
      .text()}`;
    expect(denied).not.toContain(paid.paidReference);
    expect(denied).not.toContain(fixture.statements.paid.creatorAccountId);
    expect(Object.values(fixture.commandKeys).every((key) => key.length > 0)).toBe(true);
    expect(new Set(Object.values(fixture.commandKeys)).size).toBe(Object.values(fixture.commandKeys).length);
  });

  test('opens the paid statement from Sales without exposing statement evidence on Sales', async () => {
    const { paidReference } = (await fixture.responses.markPaid.clone().json()).statement as {
      paidReference: string;
    };
    const fundsUnknown = 'Whether royalties are payable or funds are available is unknown.';
    const creator = await fixture.auth.context('alice');
    const page = await creator.newPage();
    try {
      await openStatement(page, new URL('/en/creator/sales', fixture.stack.web));
      await page.getByRole('heading', { name: 'Sales history', exact: true }).waitFor({ state: 'visible' });
      await page.getByRole('heading', { name: 'Native statement USD edition', exact: true }).waitFor({
        state: 'visible',
      });
      const salesText = (await page.locator('body').textContent()) ?? '';
      expect(salesText.includes(paidReference)).toBe(false);
      expect(salesText.includes(fundsUnknown)).toBe(false);

      await page.getByRole('link', { name: 'Royalty statements', exact: true }).click();
      await page.waitForURL(fixture.addresses.list, { waitUntil: 'domcontentloaded' });
      const detail = new URL(fixture.addresses.paidDetail);
      await page.locator(`a[href="${detail.pathname}"]`).click();
      await page.waitForURL(detail.href, { waitUntil: 'domcontentloaded' });
      await page.getByText(paidReference, { exact: true }).waitFor({ state: 'visible' });
      await page.getByText(fundsUnknown, { exact: true }).waitFor({ state: 'visible' });
    } finally {
      await page.close();
    }
  });

  test('reopens the prior-month attestation and preserves the list and line continuations across locales', async () => {
    const { paidAt, paidReference } = (await fixture.responses.markPaid.clone().json()).statement as {
      paidAt: string;
      paidReference: string;
    };
    const creator = await fixture.auth.context('alice');
    const locales = [
      ['en', 'Royalty statement', 'Back to statements', 'External payment recorded', 'Refund adjustment'],
      ['zh-Hant', '版稅結算單詳情', '返回結算單列表', '已記錄外部付款', '退款調整'],
      ['ja', 'ロイヤリティ明細の詳細', '明細一覧に戻る', '外部支払いの記録あり', '返金調整'],
    ] as const;

    for (const [locale, heading, back, paidLabel, refundLabel] of locales) {
      const page = await creator.newPage();
      try {
        await openStatement(page, localizedAddress(fixture.addresses.paidDetail, locale));
        await page.getByRole('heading', { name: heading, exact: true }).waitFor({ state: 'visible' });
        await page.getByText(paidLabel, { exact: true }).waitFor({ state: 'visible' });
        await page.getByText(paidReference, { exact: true }).waitFor({ state: 'visible' });
        await page.locator(`section[aria-labelledby="statement-payment"] time[datetime="${paidAt}"]`).waitFor({
          state: 'visible',
        });

        const line = localizedAddress(fixture.addresses.detailLineContinuation, locale);
        const refund = page.getByRole('heading', { name: refundLabel, exact: true });
        await openStatement(page, line);
        await refund.waitFor({ state: 'visible' });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
        await refund.waitFor({ state: 'visible' });
        const reopened = new URL(page.url());
        expect(reopened.pathname).toBe(line.pathname);
        expect(reopened.searchParams.get('cursor')).toBe(fixture.lineCursor);
        expect(reopened.searchParams.get('from')).toBe(fixture.listCursor);

        const list = localizedAddress(fixture.addresses.listContinuation, locale);
        await page.getByRole('link', { name: back, exact: true }).click();
        await page.waitForURL(
          (url) => url.pathname === list.pathname && url.searchParams.get('cursor') === fixture.listCursor,
        );
        await page.reload({ waitUntil: 'domcontentloaded' });
        const row = page.locator(`a[href^="${line.pathname}?"]`);
        await row.waitFor({ state: 'visible' });
        expect(new URL(page.url()).searchParams.get('cursor')).toBe(fixture.listCursor);
        const rowHref = new URL((await row.getAttribute('href'))!, list);
        expect(rowHref.searchParams.get('from')).toBe(fixture.listCursor);
        expect(rowHref.searchParams.has('cursor')).toBe(false);
      } finally {
        await page.close();
      }
    }
  });
});
