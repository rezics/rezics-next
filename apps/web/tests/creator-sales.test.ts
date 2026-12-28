import { describe, expect, mock, test } from 'bun:test';
import { CreatorCommerceAccess } from '../src/checkout/creator-commerce-navigation';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { CreatorSalesData } from '../src/checkout/creator-sales';
import { creatorSaleFixture, creatorSalesStoryPage } from '../src/kernel/fake/creator-sales';
import { websiteRegistrationScopes, websiteRequestedScopes } from '../src/session/website-scopes';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () => new Request('https://site.test'),
  setResponseHeader: () => {},
}));
const { creatorSalesAddressLoad, creatorSalesSearch, parseCreatorSalesPage } =
  await import('../src/checkout/creator-sales');
const { CreatorSalesPage, creatorSalesHref } = await import('../src/checkout/creator-sales-page');
const { isSignedInPath } = await import('../src/session/guard');
const { operationIsAdmitted } = await import('../src/kernel/exposure');
const { setLocale } = await import('../src/paraglide/runtime.js');
const page = (sales: unknown[] = [creatorSaleFixture]) => ({ sales, next: null, projectionState: 'ready' });
const render = (data: CreatorSalesData, cursor?: string, selling = false) =>
  renderToString(
    createElement(
      CreatorCommerceAccess.Provider,
      { value: { offers: selling, statements: selling, sales: true } },
      createElement(CreatorSalesPage, { page: data, locale: 'en', cursor }),
    ),
  );

describe("Creator's real private sales history page and statement navigation", () => {
  test('sales addresses reject invalid positions before a private read', () => {
    const nonString = creatorSalesSearch({ cursor: 3 });
    const longValue = 'x'.repeat(4097);
    const overlong = creatorSalesSearch({ cursor: longValue });
    const reads: unknown[] = [];
    expect(nonString).toEqual({ kind: 'invalid-address' });
    expect(overlong).toEqual({ kind: 'invalid-address', cursor: longValue });
    expect(creatorSalesAddressLoad(nonString, (query) => (reads.push(query), query))).toBeNull();
    expect(creatorSalesAddressLoad(overlong, (query) => (reads.push(query), query))).toBeNull();
    expect(creatorSalesAddressLoad(creatorSalesSearch({ cursor: 'signed+current/=' }), (query) => query)).toEqual({
      cursor: 'signed+current/=',
    });
    expect(reads).toEqual([]);
  });

  test('only the minimal accounting DTO crosses the BFF; malformed pages fail closed and historic units stay unknown', () => {
    const extra = {
      ...creatorSaleFixture,
      buyerEmail: 'secret@example.test',
      library: ['private'],
      creatorAccountId: 'internal',
    };
    const sanitized = parseCreatorSalesPage({ ...page([extra]), count: 100, buyer: 'internal' });
    expect(sanitized).toEqual(page());
    for (const privateValue of ['secret@example.test', 'private', 'internal', 'count'])
      expect(JSON.stringify(sanitized)).not.toContain(privateValue);
    for (const invalid of [
      { ...page(), projectionState: undefined },
      { ...page(), next: '' },
      page([creatorSaleFixture, creatorSaleFixture]),
      page([{ ...creatorSaleFixture, unitAmountMinor: Number.MAX_SAFE_INTEGER + 1 }]),
      page([{ ...creatorSaleFixture, settlement: 'refunded' }]),
      page([{ ...creatorSaleFixture, createdAt: 'invalid' }]),
      page(
        Array.from({ length: 21 }, (_, n) => ({
          ...creatorSaleFixture,
          orderId: `019a2100-0000-7000-8000-${String(n).padStart(12, '0')}`,
        })),
      ),
    ])
      expect(parseCreatorSalesPage(invalid)).toBeNull();
    const historic = parseCreatorSalesPage(page([{ ...creatorSaleFixture, moneyUnit: null, taxBehavior: null }]));
    expect(historic?.sales[0]?.moneyUnit).toBeNull();
    expect(historic?.sales[0]?.taxBehavior).toBeNull();
  });

  test('sales link to existing statements/offers without buyer-order or guessed offer links and keep exact currencies separate', () => {
    setLocale('en', { reload: false });
    const html = render(creatorSalesStoryPage('history'), 'signed-current', true);
    for (const text of [
      '$12.99',
      '€6.75',
      'Purchase payment recorded',
      'Payment pending',
      'Payment failed',
      'Payment status unknown',
      'A purchase payment is not a royalty payout',
      'Captured title of a delisted or unavailable offer',
    ])
      expect(html).toContain(text);
    expect(html).toContain('href="/en/creator/statements"');
    expect(html).toContain('href="/en/creator/offers"');
    expect(html).toContain('cursor=story-signed%2Bnext%2F%3D');
    for (const absent of ['/en/orders/', `/en/offers/${creatorSaleFixture.offerId}`, 'Total', 'Withdraw', 'buyerEmail'])
      expect(html).not.toContain(absent);
    expect(render(creatorSalesStoryPage('second-page'))).toContain('¥800');
    const unknown = render(creatorSalesStoryPage('unknown-unit'));
    expect(unknown).toContain('Recorded amount 1299 USD. The unit meaning is unknown.');
    expect(unknown).not.toContain('$12.99');
    expect(creatorSalesHref('de', 'a+b/=')).toBe('/de/creator/sales?cursor=a%2Bb%2F%3D');
  });

  test('a Sales-only visit returns to Studio without borrowing selling grants, and denial removes the workspace', () => {
    setLocale('en', { reload: false });
    const limited = render(creatorSalesStoryPage('history'));
    expect(limited).toContain('href="/en/studio"');
    expect(limited).toContain('aria-current="page"');
    expect(limited).not.toContain('href="/en/creator/statements"');
    expect(limited).not.toContain('href="/en/creator/offers"');
    for (const kind of ['denied', 'loading', 'unavailable'] as const) {
      const withdrawn = render({ kind }, undefined, true);
      expect(withdrawn).not.toContain('data-shell-context-navigation');
      expect(withdrawn).not.toContain('href="/en/studio"');
      expect(withdrawn).not.toContain(creatorSaleFixture.title);
    }
  });

  test('preparing and loading never assert zero or completeness; empty pages and retries preserve their meaning', () => {
    setLocale('en', { reload: false });
    for (const state of ['preparing', 'incomplete', 'loading', 'unavailable', 'denied'] as const) {
      const html = render(creatorSalesStoryPage(state));
      expect(html).not.toContain('No sales recorded yet');
      expect(html).not.toContain('No sales on this page');
    }
    expect(render(creatorSalesStoryPage('preparing'))).toContain('still being prepared');
    expect(render(creatorSalesStoryPage('incomplete'))).toContain(creatorSaleFixture.title);
    expect(render(creatorSalesStoryPage('empty'))).toContain('No sales recorded yet');
    expect(render(creatorSalesStoryPage('empty'), 'current')).toContain('No sales on this page');
    expect(render(creatorSalesStoryPage('unavailable'), 'current')).toContain(
      'href="/en/creator/sales?cursor=current"',
    );
    expect(render(creatorSalesStoryPage('stale'), 'current')).not.toContain(
      'href="/en/creator/sales?cursor=current">Back',
    );
  });

  test('private sales require a current session and explicit sales consent', async () => {
    const { Route } = await import('../src/routes/creator/sales/index');
    const { QueryClient } = await import('@tanstack/react-query');
    const { sessionQuery } = await import('../src/session/query');
    const { locales } = await import('../src/paraglide/runtime.js');
    for (const locale of locales) expect(isSignedInPath('/' + locale + '/creator/sales')).toBe(true);
    expect(Route.options.gcTime).toBe(0);
    expect(Route.options.staticData?.publicCache).not.toBe(true);
    const queryClient = new QueryClient();
    queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
    const guard = Route.options.beforeLoad!;
    const input = { context: { queryClient }, location: { publicHref: '/en/creator/sales' } };
    try {
      await expect(guard(input as Parameters<typeof guard>[0])).rejects.toMatchObject({
        options: { statusCode: 302, reloadDocument: true },
      });
    } finally {
      queryClient.clear();
    }
    expect(operationIsAdmitted('commerce_sale.list', ['selling'])).toBe(false);
    expect(operationIsAdmitted('commerce_sale.list', ['commerce_sale.list'])).toBe(true);
    const registration = websiteRegistrationScopes(['offer:list', 'commerce_sale:list']);
    expect(registration.filter((scope) => scope === 'commerce_sale:list')).toHaveLength(1);
    expect(websiteRegistrationScopes(['offer:list'])).not.toContain('commerce_sale:list');
    expect(websiteRequestedScopes(registration.join(' '))).toContain('commerce_sale:list');
    expect(websiteRequestedScopes('openid offline_access offer:list')).not.toContain('commerce_sale:list');
  });
});
