import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { BuyerEntitlement, BuyerEntitlementPage } from '../src/checkout/entitlement-read';
import { EntitlementsPage } from '../src/checkout/entitlements-page';
import { EntitlementPage } from '../src/checkout/entitlement-page';
import { OrdersPage } from '../src/checkout/orders-page';
import { activeEntitlement, revokedEntitlement } from '../src/kernel/fake/entitlements';
import { isSignedInPath } from '../src/session/guard';
import { m } from '../src/paraglide/messages.js';
import { setLocale } from '../src/paraglide/runtime.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
setLocale('en', { reload: false });
const renderDetail = (page: BuyerEntitlementPage) =>
  renderToString(createElement(EntitlementPage, { page, locale: 'en' }));

test('Buyers can find current purchased-access records without mistaking history or Library for a benefit', () => {
  const list = renderToString(
    createElement(EntitlementsPage, {
      page: {
        kind: 'ready',
        data: {
          entitlements: [activeEntitlement, { ...revokedEntitlement, id: '01a17a7a-4856-7052-a40c-074c3803e6cf' }],
          next: 'signed+/cursor=',
        },
      },
      locale: 'en',
    }),
  );
  expect(list).toContain('Active record');
  expect(list).toContain('Revoked');
  expect(list).toContain(`/en/entitlements/${activeEntitlement.id}`);
  expect(list).toContain('cursor=signed%2B%2Fcursor%3D');
  const revoked = renderDetail({ kind: 'ready', data: revokedEntitlement });
  expect(revoked).toContain('Revoked');
  expect(revoked.toLowerCase()).toContain(`datetime="${revokedEntitlement.revokedAt}"`.toLowerCase());
  expect(revoked.replace(/<!--.*?-->/g, '')).toContain('(refund)');
  expect(revoked).toContain(`/en/orders/${activeEntitlement.orderId}`);
  expect(revoked).toContain(m.entitlements_refund_consequence());
  expect(revoked).not.toMatch(/href="[^"]*(?:library|download)|>Use<|>Download</);
  const orders = renderToString(createElement(OrdersPage, { page: { orders: [], next: null }, locale: 'en' }));
  expect(orders).toContain('href="/en/entitlements"');
});

test('denied detail conceals the record and both routes require sign-in', () => {
  expect(renderDetail({ kind: 'denied' })).not.toContain(activeEntitlement.id);
  for (const path of ['/en/entitlements', `/zh-Hant/entitlements/${activeEntitlement.id}`])
    expect(isSignedInPath(path)).toBe(true);
});

test('empty continuations and interrupted reads never claim there are no access records', () => {
  const continuation = renderToString(
    createElement(EntitlementsPage, {
      page: { kind: 'ready', data: { entitlements: [], next: null } },
      locale: 'en',
      history: { entitlementsCursor: 'signed-current' },
    }),
  );
  expect(continuation).toContain('No records on this page');
  expect(continuation).not.toContain('No purchased access records');
  for (const kind of ['preparing', 'cursor-error', 'denied', 'unavailable'] as const) {
    const html = renderToString(createElement(EntitlementsPage, { page: { kind }, locale: 'en' }));
    expect(html).not.toContain('No purchased access records');
  }
});

test('unknown delivery and undisclosed subjects never become a file licence or a guessed subject link', () => {
  const withheld: BuyerEntitlement = { ...activeEntitlement, summary: null };
  const html = renderDetail({ kind: 'ready', data: withheld });
  expect(html).toContain('Subject unavailable');
  expect(html).toContain(m.benefit_details_unknown());
  expect(html).not.toContain(`/subjects/${withheld.targetSubjectId}`);
  expect(html).not.toMatch(/href="[^"]*(?:library|download)|>Use<|>Download</);
  const disclosed = renderDetail({ kind: 'ready', data: activeEntitlement });
  expect(disclosed).toContain(`/en/subjects/${withheld.targetSubjectId}`);
  expect(disclosed).toContain(m.benefit_details_unknown());
  expect(disclosed).not.toContain('/editions/');
});
