import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { renderedDocument } from './support/rendered-document';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SubjectOffer, SubjectOffersData } from '../src/checkout/subject-offers';
import { subjectOfferFixture as supplied } from '../src/kernel/fake/subject-offers';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, setLocale } from '../src/paraglide/runtime.js';

mock.module('@tanstack/react-start', () => import('../.storybook/react-start'));
mock.module('@tanstack/react-start/server', () => import('../.storybook/react-start'));
mock.module('cloudflare:workers', () => ({ env: {} }));
const { SubjectOffersView } = await import('../src/checkout/subject-offers-region');
const { createRoot } = await import('react-dom/client');
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);

async function rendered(
  run: (ui: {
    window: InstanceType<typeof Window>;
    host: ReturnType<InstanceType<typeof Window>['document']['createElement']>;
    render: (page: SubjectOffersData, locale?: string, version?: number) => Promise<void>;
    click: (node: { click(): void } | null | undefined) => Promise<void>;
  }) => Promise<void>,
) {
  const window = new Window({ url: 'https://site.test/fr/subjects/example' });
  const globals = {
    window,
    document: window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    ShadowRoot: window.ShadowRoot,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    getComputedStyle: window.getComputedStyle.bind(window),
    navigator: window.navigator,
  };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  try {
    await run({
      window,
      host,
      render: async (page, locale = 'fr', version = 0) => {
        await act(async () => root.render(<SubjectOffersView page={page} locale={locale} pageVersion={version} />));
      },
      click: async (node) => {
        expect(node).toBeDefined();
        expect(node).not.toBeNull();
        await act(async () => node!.click());
      },
    });
  } finally {
    await act(async () => root.unmount());
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
}
const ready = (offers: SubjectOffer[]): SubjectOffersData => ({
  kind: 'ready',
  offers,
  next: null,
  projectionState: 'ready',
});

test('a comparison keeps both offers when titles and editions match and opens the selected revision', async () => {
  const locale = 'fr';
  const originalLocale = getLocale();
  const first = {
    ...supplied,
    id: 'captured /+?=#版%',
    title: 'Captured <title> & commentary / '.repeat(12),
    revision: 7,
  };
  const second = { ...first, id: 'second-offer', revision: 11, unitAmountMinor: 1299 };
  const third: SubjectOffer = {
    ...first,
    id: 'third-offer',
    contentEdition: {
      ...first.contentEdition!,
      benefit: {
        ...first.contentEdition!.benefit,
        resource: { ...first.contentEdition!.benefit.resource, id: '0192f3a0-6c1e-7b2a-9d4e-000000000099' },
        version: { revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000098', sha256: 'b'.repeat(64) },
      },
      source: { licence: 'A separately supplied licence / '.repeat(6) },
    },
  };
  const page = ready([first, second, third]);
  try {
    setLocale('en', { reload: false });
    await rendered(async ({ window, host, render, click }) => {
      await render(page);
      const rows = [...host.querySelectorAll('ul[aria-label] > li')];
      expect(rows).toHaveLength(3);
      for (const [index, offer] of [first, second, third].entries()) {
        const row = rows[index]!;
        const heading = row.querySelector('h3')!;
        const links = row.querySelectorAll('a');
        expect(heading.textContent).toBe(offer.title);
        expect(links).toHaveLength(1);
        expect(links[0]!.getAttribute('href')).toBe(`/fr/offers/${encodeURIComponent(offer.id)}`);
        expect(links[0]!.getAttribute('aria-label')).toBe(
          m.subject_purchase_review_offer({ title: offer.title }, { locale }),
        );
        expect(row.querySelector('li, img, a a, a button, a summary, a form')).toBeNull();
        expect(row.querySelector('button[aria-pressed]')?.getAttribute('aria-pressed')).toBe('false');
        expect(row.textContent).toContain(m.subject_choice_revision({ revision: offer.revision }, { locale }));
        expect(row.textContent).toContain(offer.contentEdition!.source.licence);
      }
      expect(rows[0]!.querySelector('[data-offer-capture-label]')?.textContent).toBe(
        rows[1]!.querySelector('[data-offer-capture-label]')?.textContent,
      );
      expect(rows[2]!.querySelector('[data-offer-capture-label]')?.textContent).not.toBe(
        rows[0]!.querySelector('[data-offer-capture-label]')?.textContent,
      );
      const inspect = rows[1]!.querySelector('button')!;
      await click(inspect);
      const inspection = host.querySelector('[data-offer-inspection]')!;
      expect(window.document.activeElement).toBe(inspection.querySelector('h2'));
      expect(inspection.textContent).toContain(second.id);
      expect(inspection.textContent).toContain(m.subject_choice_revision({ revision: 11 }, { locale }));
      const close = [...inspection.querySelectorAll('button')].find(
        (node) => node.textContent === m.subject_choice_close({}, { locale }),
      );
      await click(close);
      expect(window.document.activeElement).toBe(inspect);
      const toggles = rows.map((row) => row.querySelectorAll('button')[1]!);
      await click(toggles[1]);
      await click(toggles[0]);
      expect(toggles[2]!.disabled).toBe(true);
      const compare = [...host.querySelectorAll('button')].find(
        (node) => node.textContent === m.subject_choice_compare({}, { locale }),
      )!;
      await click(compare);
      const comparison = host.querySelector('[data-offer-comparison]')!;
      const operands = [...comparison.querySelectorAll('[data-offer-comparison-operand]')];
      expect(operands).toHaveLength(2);
      for (const [index, offer] of [second, first].entries()) {
        const operand = operands[index]!;
        expect(operand.textContent).toContain(offer.id);
        expect(operand.textContent).toContain(String(offer.revision));
        expect(operand.textContent).toContain(offer.contentEdition!.benefit.version.revisionId);
        expect(operand.textContent).toContain(offer.contentEdition!.benefit.version.sha256);
        expect(operand.textContent).toContain(offer.contentEdition!.source.licence);
        expect(operand.querySelector('a')?.getAttribute('href')).toBe(`/fr/offers/${encodeURIComponent(offer.id)}`);
      }
      expect(operands[0]!.querySelector('[data-offer-recorded-price]')?.textContent).toMatch(/12,99\s+USD/);
      expect(comparison.textContent).toContain(m.subject_choice_same_edition({}, { locale }));
      expect(compare.textContent).toBe(m.subject_choice_edit({}, { locale }));
      await click(compare);
      expect(window.document.activeElement).toBe(compare);
      expect(toggles[0]!.getAttribute('aria-pressed')).toBe('true');
      await click(toggles[0]);
      await click(toggles[2]);
      await click(compare);
      expect(host.querySelector('[data-offer-comparison]')?.textContent).toContain(
        m.subject_choice_different_editions({}, { locale }),
      );
      const navigations: string[] = [];
      host.addEventListener('click', (event) => {
        const target = event.target as unknown as HTMLElement;
        const link = target.closest('a');
        if (link) {
          event.preventDefault();
          navigations.push(link.getAttribute('href')!);
        }
      });
      await click(host.querySelector('[data-offer-comparison-operand="2"] a'));
      expect(navigations).toEqual([`/fr/offers/${encodeURIComponent(third.id)}`]);
      await click(
        [...host.querySelectorAll('button')].find(
          (node) => node.textContent === m.subject_choice_clear({}, { locale }),
        ),
      );
      expect(
        host.querySelector(
          '[data-offer-comparison], [data-offer-inspection], button[aria-pressed="true"], a[href*="/editions/"], form',
        ),
      ).toBeNull();
      expect(window.document.activeElement).toBe(toggles[1]);
    });
  } finally {
    setLocale(originalLocale, { reload: false });
  }
});

test('inspection keeps the recorded price and version together and distinguishes absent terms from known ones', async () => {
  const unknown = {
    ...supplied,
    id: 'historical',
    title: 'Historical seller title',
    moneyUnit: null,
    taxBehavior: null,
    contentEdition: null,
  };
  const invalid: SubjectOffer = {
    ...supplied,
    id: 'mismatched',
    currency: 'jpy',
    unitAmountMinor: 1299,
    moneyUnit: { system: 'stripe-api', exponent: 0, factsVersion: 'stripe-money-v1' },
    taxBehavior: 'inclusive',
    contentEdition: { ...supplied.contentEdition!, targetSubjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000099' },
  };
  for (const locale of locales) {
    const markup = renderToStaticMarkup(
      <SubjectOffersView page={ready([supplied, unknown, invalid])} locale={locale} />,
    );
    expect(markup).toContain(m.rw_buyer_missing_terms({}, { locale }));
    expect(markup).toContain(
      m.money_raw_minor_unknown_unit(
        { amount: String(unknown.unitAmountMinor), currency: unknown.currency.toUpperCase() },
        { locale },
      ),
    );
    expect(markup).not.toContain('subject_choice_');
  }
  await rendered(async ({ host, render, click }) => {
    await render(ready([supplied, unknown, invalid]));
    const rows = [...host.querySelectorAll('ul[aria-label] > li')];
    await click(rows[0]!.querySelector('button'));
    let inspection = host.querySelector('[data-offer-inspection]')!;
    const hash = [...inspection.querySelectorAll('code')].find(
      (node) => node.textContent === supplied.contentEdition!.benefit.version.sha256,
    )!;
    const references = hash.closest('details')!;
    expect(references.open).toBe(false);
    expect(inspection.textContent).toContain(m.commerce_before_tax({}, { locale: 'fr' }));
    await click(references.querySelector('summary'));
    expect(references.open).toBe(true);
    const fields = [...references.querySelectorAll('code')].map((node) => node.textContent);
    expect(fields).toContain(String(supplied.unitAmountMinor));
    expect(fields).toContain(supplied.currency);
    expect(fields).toContain('stripe-api · stripe-money-v1 · 2');
    expect(fields).toContain('exclusive');
    await click(rows[1]!.querySelector('button'));
    inspection = host.querySelector('[data-offer-inspection]')!;
    expect(inspection.textContent).toContain(m.creator_inspect_unknown_licence({}, { locale: 'fr' }));
    expect(inspection.textContent).toContain(
      m.money_raw_minor_unknown_unit(
        { amount: String(unknown.unitAmountMinor), currency: unknown.currency.toUpperCase() },
        { locale: 'fr' },
      ),
    );
    expect(inspection.textContent).toContain(m.creator_inspect_unknown_quantity({}, { locale: 'fr' }));
    expect(inspection.querySelector('a[href*="/editions/"], form')).toBeNull();
    expect(inspection.textContent).not.toContain(supplied.contentEdition!.source.licence);
    await click(rows[2]!.querySelector('button'));
    inspection = host.querySelector('[data-offer-inspection]')!;
    expect(inspection.querySelector('[data-offer-recorded-price]')?.textContent).toContain('1 299');
    expect(inspection.textContent).toContain(m.commerce_tax_unknown({}, { locale: 'fr' }));
    expect(inspection.textContent).not.toContain(m.benefit_acquisition({}, { locale: 'fr' }));
    await click(rows[0]!.querySelector('button[aria-pressed]'));
    await click(rows[1]!.querySelector('button[aria-pressed]'));
    await click(
      [...host.querySelectorAll('button')].find(
        (node) => node.textContent === m.subject_choice_compare({}, { locale: 'fr' }),
      ),
    );
    expect(host.querySelector('[data-offer-comparison]')?.textContent).toContain(
      m.subject_choice_unknown_difference({}, { locale: 'fr' }),
    );
  });
});

test('unavailable and incomplete windows expose only applicable recovery actions', () => {
  const locale = 'fr';
  const retry = m.subject_purchase_retry({}, { locale });
  const restart = m.subject_purchase_restart({}, { locale });
  const preparing = m.subject_purchase_preparing({}, { locale });
  const cases: [SubjectOffersData | { kind: 'pending' }, 'status' | 'alert', string, string[]][] = [
    [{ kind: 'pending' }, 'status', m.subject_purchase_pending({}, { locale }), [retry]],
    [{ kind: 'preparing' }, 'status', preparing, [retry]],
    [
      { kind: 'ready', offers: [supplied], projectionState: 'preparing', next: 'exact/+?=#cursor' },
      'status',
      preparing,
      [restart, retry],
    ],
    [
      { kind: 'denied', status: 403, code: 'insufficient_scope' },
      'alert',
      m.subject_purchase_denied({}, { locale }),
      [],
    ],
    [{ kind: 'unavailable' }, 'alert', m.subject_purchase_unavailable({}, { locale }), [retry]],
    [{ kind: 'cursor-error' }, 'alert', m.subject_purchase_cursor_error({}, { locale }), [restart]],
  ];
  for (const [page, role, notice, actions] of cases) {
    const later = page.kind === 'ready' || page.kind === 'cursor-error';
    const document = renderedDocument(
      renderToStaticMarkup(
        <SubjectOffersView
          page={page}
          locale={locale}
          onNext={() => {}}
          onRetry={() => {}}
          {...(later ? { onRestart: () => {} } : {})}
        />,
      ),
    );
    expect(document.querySelector(`[role="${role}"]`)?.textContent).toBe(notice);
    expect(document.querySelector('h2, ul, a, form')).toBeNull();
    expect([...document.querySelectorAll('button')].map((button) => button.textContent)).toEqual(actions);
  }
  expect(renderToStaticMarkup(<SubjectOffersView page={ready([])} locale={locale} />)).toBe('');
});
