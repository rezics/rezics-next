import { visitedPageName } from '../src/stories/support/visited-page-name';
import { openPostPanel } from './support/post-inspection';
import { installReactGlobals } from './support/dom-globals.ts';
import { expect, spyOn, test } from 'bun:test';
import { act, useState, type ComponentProps } from 'react';
import type { CreatorStatementPage } from '../src/checkout/creator-statement-page';
import type { CreatorStatementLine } from '../src/checkout/creator-statement-admission';
import {
  creatorLineFixture,
  creatorStatementFixture,
  paidCreatorStatementFixture,
} from '../src/kernel/fake/creator-statements';
import { m } from '../src/paraglide/messages.js';

type View = ComponentProps<typeof CreatorStatementPage>;
const cursor = 'signed/lines+page?filter=refund&locale=ja#二%';
const from = 'signed/statements+page?period=2026-10&locale=fr#三%';
const next = 'signed/next+lines?from=else&locale=de#四%';
const initial = (lines: CreatorStatementLine[]): View => ({
  id: creatorStatementFixture.id,
  locale: 'en',
  cursor,
  from,
  page: { kind: 'ready', statement: creatorStatementFixture, lines: { kind: 'ready', lines, next } },
});

// UNRUN: composed rendering cases only. Native, browser and visual acceptance remain controller-owned.
async function withPage(
  view: View,
  run: (page: {
    host: HTMLElement;
    show: (view: View) => Promise<void>;
    hoverLinks: () => Promise<void>;
  }) => Promise<void>,
) {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: `https://site.test/en/creator/statements/${view.id}`, width: 390, height: 844 });
  const restoreDomGlobals = installReactGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    KeyboardEvent: window.KeyboardEvent,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    Event: window.Event,
    MouseEvent: window.MouseEvent,
    FocusEvent: window.FocusEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    scrollTo: () => {},
  });
  const { createRoot } = await import('react-dom/client');
  const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } =
    await import('@tanstack/react-router');
  const { CreatorStatementPage } = await import('../src/checkout/creator-statement-page');
  const { getLocale, overwriteGetLocale, deLocalizeUrl, localizeUrl } = await import('../src/paraglide/runtime.js');
  const previousLocale = getLocale;
  overwriteGetLocale(() => 'en');
  let update!: (view: View) => void;
  const rootRoute = createRootRoute();
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/creator/statements/$id',
    component: function StatementFixture() {
      const [current, setCurrent] = useState(view);
      update = setCurrent;
      return <CreatorStatementPage {...current} />;
    },
  });
  const listRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/creator/statements',
    component: () => null,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([detailRoute, listRoute]),
    history: createMemoryHistory({ initialEntries: [`/en/creator/statements/${view.id}`] }),
    defaultPreload: 'intent',
    defaultPreloadDelay: 0,
    rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
  });
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const preload = spyOn(router, 'preloadRoute');
  const fetch = spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Statement lines use only supplied evidence'));
  try {
    await router.load();
    await act(async () => root.render(<RouterProvider router={router} />));
    await run({
      host,
      show: async (current) => {
        await act(async () => update(current));
      },
      hoverLinks: async () => {
        await act(async () => {
          for (const anchor of host.querySelectorAll('a')) {
            anchor.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
            anchor.dispatchEvent(new window.MouseEvent('mouseenter', { bubbles: false }));
            anchor.focus();
          }
          await new Promise((resolve) => setTimeout(resolve, 50));
        });
      },
    });
    expect(fetch.mock.calls).toHaveLength(0);
    expect(preload.mock.calls).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
    preload.mockRestore();
    fetch.mockRestore();
    overwriteGetLocale(previousLocale);
    await window.happyDOM.close();
    restoreDomGlobals();
  }
}

function field(row: Element, label: string, placement: 'primary' | 'record' = 'primary') {
  const terms = [...row.querySelectorAll('dt')].filter((term) => {
    const summary = term.closest('details')?.querySelector('summary');
    const recorded = summary?.textContent === m.rwstatement_units();
    return term.textContent === label && recorded === (placement === 'record');
  });
  expect(terms).toHaveLength(1);
  return terms[0]!.nextElementSibling!;
}

function link(host: HTMLElement, label: string | ((name: string) => boolean)) {
  const links = [...host.querySelectorAll<HTMLAnchorElement>('a')].filter((anchor) =>
    typeof label === 'string' ? anchor.textContent === label : label(anchor.getAttribute('aria-label') ?? ''),
  );
  expect(links).toHaveLength(1);
  return new URL(links[0]!.href);
}

test('Creator statement lines use the shared item surface while retaining every exact ledger field and independent source disclosure', async () => {
  const refund: CreatorStatementLine = {
    ...creatorLineFixture,
    kind: 'refund',
    balanceTransactionId: 'txn_refund',
    grossMinor: -9007199254740991,
    taxMinor: -101,
    feeMinor: 57,
    disputeFeeMinor: -2,
    netReceiptsMinor: -1101,
    royaltyBasisPoints: 9001,
  };
  const yen: CreatorStatementLine = {
    ...creatorLineFixture,
    kind: 'dispute',
    balanceTransactionId: 'txn_yen',
    currency: 'jpy',
    moneyUnit: { system: 'stripe-api', exponent: 0, factsVersion: 'stripe-money-v1' },
    netReceiptsMinor: -315,
  };
  const unknown: CreatorStatementLine = { ...creatorLineFixture, balanceTransactionId: 'txn_unknown', moneyUnit: null };
  await withPage(initial([refund, yen, unknown]), async ({ host, show }) => {
    const rows = [...host.querySelectorAll<HTMLLIElement>('#statement-lines ~ div > ul > li')];
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.querySelector('[data-content-item-slot="title"]')?.textContent)).toEqual([
      m.statements_refund(),
      m.statements_dispute(),
      m.statements_charge(),
    ]);
    const sources: HTMLElement[] = [];
    const { within, waitFor } = await import('@testing-library/dom');
    for (const [index, row] of rows.entries()) {
      const line = [refund, yen, unknown][index]!;
      expect(row.querySelector('h3[data-content-item-slot="title"]')).not.toBeNull();
      expect(row.querySelector('li, [data-content-item-slot="preview"]')).toBeNull();
      expect(row.textContent).not.toContain(line.balanceTransactionId);
      const dialog = await openPostPanel(row, m.statements_line_source_details());
      sources.push(dialog.cloneNode(true) as HTMLElement);
      expect(dialog.querySelector('a')?.getAttribute('href')).toBe(`/en/offers/${line.offerId}`);
      expect(field(dialog, m.statements_recording_month()).textContent).toBe('October 2026');
      expect(field(row, m.statements_recorded_rate()).textContent).toBe(index === 0 ? '90.01%' : '90%');
      expect(field(row, m.statements_order_source()).querySelector('code[hidden]')?.textContent).toBe(line.orderId);
      expect(field(dialog, m.statements_royalty_basis()).textContent).toBe(index === 0 ? '9,001' : '9,000');
      expect(field(dialog, m.statements_created()).querySelector('time')?.dateTime).toBe(line.created);
      expect(field(row, m.statements_recorded()).querySelector('time')?.dateTime).toBe(line.recordedAt);
      for (const label of [m.statements_gross(), m.statements_tax(), m.statements_fee(), m.statements_dispute_fee()]) {
        expect(field(dialog, label).closest('[role="dialog"]')).not.toBeNull();
      }
      expect(field(row, m.statements_net()).closest('[role="dialog"], [hidden], .sr-only')).toBeNull();
      for (const [label, value] of [
        [m.statements_transaction(), line.balanceTransactionId],
        [m.statements_order_source(), line.orderId],
        [m.statements_offer_source(), line.offerId],
      ]) {
        expect([...field(dialog, label!).querySelectorAll('code')].some((code) => code.textContent === value)).toBe(
          true,
        );
        expect(field(dialog, label!).closest('[role="dialog"]')).not.toBeNull();
      }
      await act(async () => within(dialog).getByRole('button', { name: m.post_sections_close() }).click());
      await waitFor(() => expect(dialog.isConnected).toBe(false));
    }
    for (const [label, display, amount] of [
      [m.statements_gross(), '-$90,071,992,547,409.91', '-9007199254740991'],
      [m.statements_tax(), '-$1.01', '-101'],
      [m.statements_fee(), '$0.57', '57'],
      [m.statements_dispute_fee(), '-$0.02', '-2'],
      [m.statements_net(), '-$11.01', '-1101'],
    ]) {
      expect(field(label === m.statements_net() ? rows[0]! : sources[0]!, label!).textContent).toBe(display!);
      expect(field(sources[0]!, label!, 'record').textContent).toBe(
        m.money_formatted_recorded_minor({ display: display!, amount: amount!, currency: 'USD', exponent: '2' }),
      );
    }
    expect(field(rows[1]!, m.statements_net()).textContent).toBe('-¥315');
    expect(field(sources[1]!, m.statements_net(), 'record').textContent).toBe(
      m.money_formatted_recorded_minor({ display: '-¥315', amount: '-315', currency: 'JPY', exponent: '0' }),
    );
    expect(sources[2]!.querySelector('details')).toBeNull();
    for (const [label, amount] of [
      [m.statements_gross(), '1000'],
      [m.statements_tax(), '200'],
      [m.statements_fee(), '50'],
      [m.statements_dispute_fee(), '0'],
      [m.statements_net(), '750'],
    ])
      expect(field(sources[2]!, label!).textContent).toBe(
        m.money_raw_minor_unknown_unit({ amount: amount!, currency: 'USD' }),
      );
    expect(sources[2]!.textContent).not.toContain('$7.50');

    await show(initial([unknown, yen, refund]));
    const reordered = [...host.querySelectorAll('#statement-lines ~ div > ul > li')];
    expect(reordered[0]).toBe(rows[2]);
    expect(reordered[1]).toBe(rows[1]);
    expect(reordered[2]).toBe(rows[0]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

test('Creator statement source and bounded first-page next refresh and from navigation retain exact nonpreloading operands', async () => {
  await withPage(initial([creatorLineFixture]), async ({ host, show, hoverLinks }) => {
    const point = `/en/creator/statements/${creatorStatementFixture.id}`;
    const back = link(host, m.statements_back());
    expect(back.pathname).toBe('/en/creator/statements');
    expect([...back.searchParams]).toEqual([['cursor', from]]);
    const refresh = link(host, m.statements_refresh());
    expect(refresh.pathname).toBe(point);
    expect([...refresh.searchParams]).toEqual([
      ['cursor', cursor],
      ['from', from],
    ]);
    const restart = link(host, visitedPageName('first'));
    expect(restart.pathname).toBe(point);
    expect([...restart.searchParams]).toEqual([['from', from]]);
    const following = link(host, visitedPageName('next'));
    expect(following.pathname).toBe(point);
    expect([...following.searchParams]).toEqual([
      ['cursor', next],
      ['from', from],
    ]);
    expect(host.textContent).not.toContain(cursor);
    expect(host.textContent).not.toContain(from);
    const source = await openPostPanel(
      host.querySelector('#statement-lines ~ div > ul > li')!,
      m.statements_line_source_details(),
    );
    const offer = link(source, m.creator_sale_open_offer());
    expect([offer.pathname, offer.search, offer.hash]).toEqual([`/en/offers/${creatorLineFixture.offerId}`, '', '']);
    expect(host.querySelector(`a[href*="${creatorLineFixture.orderId}"]`)).toBeNull();
    await hoverLinks();

    await show({
      ...initial([]),
      page: { kind: 'ready', statement: creatorStatementFixture, lines: { kind: 'ready', lines: [], next } },
    });
    expect(host.querySelector('[role="status"]')?.textContent).toContain(m.statements_lines_empty());
    expect(host.querySelectorAll('nav a')).toHaveLength(2);
    const first = initial([creatorLineFixture]);
    delete first.cursor;
    delete first.from;
    await show(first);
    expect(host.querySelectorAll('nav a')).toHaveLength(1);
    expect(link(host, m.statements_back()).search).toBe('');
    expect([...link(host, visitedPageName('next')).searchParams]).toEqual([['cursor', next]]);

    await show({
      ...initial([]),
      navigation: { page: 3, prior: [undefined, 'line-previous+/='] },
      page: { kind: 'ready', statement: creatorStatementFixture, lines: { kind: 'ready', lines: [], next: null } },
    });
    expect(host.querySelector('[role="status"]')?.textContent).toContain(m.statements_lines_empty());
    expect([...link(host, visitedPageName('previous')).searchParams]).toEqual([
      ['cursor', 'line-previous+/='],
      ['from', from],
    ]);
    expect([...link(host, visitedPageName('first')).searchParams]).toEqual([['from', from]]);

    await show({ ...initial([]), navigation: { page: 2, prior: [undefined] } });
    expect([...link(host, visitedPageName('previous')).searchParams]).toEqual([['from', from]]);
    expect(host.textContent).not.toContain(m.library_collections_first_page());
  });
});

test('Creator statement incomplete error refused and preparing states preserve honest recovery without stale line bodies', async () => {
  await withPage(initial([creatorLineFixture]), async ({ host, show }) => {
    for (const kind of ['unavailable', 'error', 'stale', 'denied'] as const) {
      const view = initial([]);
      view.page = { kind: 'ready', statement: creatorStatementFixture, lines: { kind } };
      await show(view);
      expect(host.querySelectorAll('ul > li')).toHaveLength(0);
      expect(host.querySelectorAll('#statement-summary, #statement-payment')).toHaveLength(2);
      expect(host.querySelector('[role="alert"]')).not.toBeNull();
      expect([...link(host, m.statements_retry()).searchParams]).toEqual([
        ['cursor', cursor],
        ['from', from],
      ]);
      expect([...link(host, visitedPageName('first')).searchParams]).toEqual([['from', from]]);
    }
    await show({ ...initial([]), page: { kind: 'denied' } });
    expect(host.querySelector('#statement-summary, #statement-payment, ul')).toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.statements_denied());
    await show({ ...initial([]), page: { kind: 'preparing' } });
    expect(host.querySelector('[role="status"]')?.textContent).toContain(m.statements_preparing());
    expect([...link(host, visitedPageName('first')).searchParams]).toEqual([['from', from]]);
  });
});

test('the statement keeps recorded royalties independent of the line window and payment evidence', async () => {
  await withPage(initial([]), async ({ host, show }) => {
    const accounting = host.querySelector('[aria-labelledby="statement-summary"]')!;
    const breakdown = accounting.querySelector('details')!;
    expect(breakdown.open).toBe(false);
    expect(breakdown.querySelector('summary')?.textContent).toBe(m.rw_creator_breakdown());
    const share = field(accounting, m.statements_creator_share());
    expect(share.closest('details')).toBeNull();
    expect(share.querySelector('strong')?.textContent).toBe('-$3.15');
    expect(share.textContent).toBe('-$3.15');
    expect(field(accounting, m.statements_net()).textContent).toBe('-$3.50');
    expect(accounting.textContent).toContain(m.statements_amount_note());
    const recordedShare = field(accounting, m.statements_creator_share(), 'record');
    const records = recordedShare.closest('details')!;
    expect(records.open).toBe(false);
    expect(records.querySelectorAll('dd')).toHaveLength(9);
    expect(recordedShare.textContent).toBe(
      m.money_formatted_recorded_minor({ display: '-$3.15', amount: '-315', currency: 'USD', exponent: '2' }),
    );
    expect(field(accounting, m.statements_refunds()).closest('details')).toBe(breakdown);
    for (const label of [m.statements_lines(), m.statements_payment_heading()]) {
      const jump = [...host.querySelectorAll('a')].find((anchor) => anchor.textContent === label)!;
      expect(jump.target).toBe('_self');
      expect(host.querySelector(jump.hash)?.getAttribute('tabindex')).toBe('-1');
    }
    expect(link(host, m.statements_lines()).hash).toBe('#statement-lines');
    expect(link(host, m.statements_payment_heading()).hash).toBe('#statement-payment');
    await act(async () => breakdown.querySelector('summary')!.click());
    expect(breakdown.open).toBe(true);
    expect(records.open).toBe(false);
    await act(async () => records.querySelector('summary')!.click());
    expect(records.open).toBe(true);
    await show(initial([creatorLineFixture]));
    expect(share.isConnected).toBe(true);
    expect(breakdown.open).toBe(true);
    expect(records.open).toBe(true);
    const payment = () => host.querySelector('[aria-labelledby="statement-payment"]')!;
    expect(payment().closest('details, [hidden]')).toBeNull();
    expect(payment().textContent).toContain(m.statements_open());
    expect(payment().textContent).toContain(m.statements_funds_unknown());
    await show({
      id: paidCreatorStatementFixture.id,
      locale: 'en',
      page: { kind: 'ready', statement: paidCreatorStatementFixture, lines: { kind: 'ready', lines: [], next: null } },
    });
    expect(payment().textContent).toContain(m.statements_paid());
    expect(payment().textContent).toContain(m.statements_payment_meaning());
    expect(payment().textContent).toContain(paidCreatorStatementFixture.paidReference!);
    expect(payment().querySelector('time')?.dateTime).toBe(paidCreatorStatementFixture.paidAt);
    await show({ ...initial([]), page: { kind: 'denied' } });
    expect(host.querySelector('details, #statement-payment, #statement-lines, a[href^="#"]')).toBeNull();
  });
});
