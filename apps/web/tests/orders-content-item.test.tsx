import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrdersPage } from '../src/checkout/orders-page';
import type { BuyerOrder, BuyerOrderPage } from '../src/checkout/orders';
import paid from '../src/kernel/recorded/order-paid.json';
import { m } from '../src/paraglide/messages.js';
import { getLocale, setLocale } from '../src/paraglide/runtime.js';

test('Orders use shared items with captured historical money and distinct settlement and entitlement meanings', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/fr/orders' });
  const previousLocale = getLocale();
  const locale = 'fr';
  const zero: BuyerOrder = {
    ...paid.order,
    title: 'Captured zero-price edition <with notes> & commentary',
    settlement: 'paid',
    entitlementId: null,
    offerRevision: 7,
    currency: 'usd',
    unitAmountMinor: 0,
    moneyUnit: { system: 'stripe-api', exponent: 2, factsVersion: 'stripe-money-v1' },
    taxBehavior: 'exclusive',
    taxCode: 'txcd_10302000',
    amountTaxMinor: 0,
    contentEdition: null,
    contentPost: null,
  };
  const unknown: BuyerOrder = {
    ...zero,
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
    title: 'Captured historical terms',
    entitlementId: paid.order.entitlementId,
    currency: 'jpy',
    unitAmountMinor: 123456,
    moneyUnit: null,
    taxBehavior: null,
    amountTaxMinor: null,
    createdAt: '2026-10-27T23:58:00.000Z',
  };
  const cursor = 'opaque/+?=next&recorded=%25 #注文';
  const page: BuyerOrderPage = { orders: [zero, unknown], next: cursor };

  try {
    setLocale(locale, { reload: false });
    window.document.body.innerHTML = renderToStaticMarkup(<OrdersPage page={page} locale={locale} />);
    const rows = [...window.document.querySelectorAll('ul > li[data-order-row]')];
    expect(rows).toHaveLength(2);

    for (const [index, order] of page.orders.entries()) {
      const row = rows[index]!;
      const heading = row.querySelector('h2')!;
      const links = [...row.querySelectorAll('a')];
      expect(heading.textContent).toBe(order.title);
      expect(heading.hidden || heading.classList.contains('sr-only') || heading.hasAttribute('aria-hidden')).toBe(
        false,
      );
      expect(links).toHaveLength(1);
      const placed = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(order.createdAt),
      );
      const name = links[0]!.getAttribute('aria-label');
      expect(name).toContain(`${order.title} · ${m.orders_status_paid()} · ${placed}`);
      expect(name).toContain(m.order_receipt());
      expect(row.querySelector('button')).toBeNull();
      expect(links[0]!.getAttribute('href')).toBe(`/${locale}/orders/${order.id}`);
      expect(row.querySelector('li, a a, a button, img')).toBeNull();

      expect(row.textContent).toContain(
        order.entitlementId ? m.orders_entitlement_recorded() : m.orders_entitlement_none(),
      );
      expect(row.textContent).toContain(m.orders_status_paid());
      expect(row.textContent).toContain(placed);
      expect(row.querySelector('time')?.getAttribute('datetime')).toBe(order.createdAt);
    }

    const zeroPrice = rows[0]!.querySelector('[data-content-item-slot="trailing"]')!;
    expect(zeroPrice.querySelector('strong')?.textContent).toBe(
      new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(0),
    );
    expect(zeroPrice.textContent).toContain(m.commerce_before_tax());
    const unknownPrice = rows[1]!.querySelector('[data-content-item-slot="trailing"]')!;
    expect(unknownPrice.querySelector('strong')?.textContent).toBe(
      m.money_raw_minor_unknown_unit({ amount: '123456', currency: 'JPY' }, { locale }),
    );
    expect(unknownPrice.textContent).toContain(m.commerce_tax_unknown());

    const continuation = window.document.querySelector(`nav[aria-label="${m.orders_pagination()}"] a`)!;
    expect(continuation.getAttribute('rel')).toBe('next');
    expect(continuation.textContent).toBe(m.search_window_next());
    expect(continuation.getAttribute('href')).toBe(`/${locale}/orders?cursor=${encodeURIComponent(cursor)}`);
    expect(new URL(continuation.getAttribute('href')!, window.location.href).searchParams.get('cursor')).toBe(cursor);
    // Even repeated attempts with matching short references keep distinct, private links.
    const repeats = ['0192f3a0-6c1e-7b2a-9d4e-000000000002', '0192f3a0-6c1e-7b2a-9d4f-000000000002'].map((id) => ({
      ...zero,
      id,
    }));
    window.document.body.innerHTML = renderToStaticMarkup(
      <OrdersPage page={{ orders: repeats, next: null }} locale={locale} />,
    );
    const labels = [...window.document.querySelectorAll('[data-order-row] a')].map((link) =>
      link.getAttribute('aria-label'),
    );
    expect(new Set(labels).size).toBe(2);
    expect(window.document.querySelectorAll('[data-order-row] button')).toHaveLength(2);
    for (const repeat of repeats) {
      expect(window.document.body.textContent).not.toContain(repeat.id);
      expect(labels.join(' ')).not.toContain(repeat.id);
    }
  } finally {
    setLocale(previousLocale, { reload: false });
    await window.happyDOM.close();
  }
});
