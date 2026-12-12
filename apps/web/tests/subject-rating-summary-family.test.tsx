// UNRUN under MINIMAL: mounted presentation regression; native/browser verification follows integration.
import { afterAll, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import type { Figure, Ratings } from '../src/features/pages/subject-ratings';
import type { PopulationItem } from '../src/features/pages/subject-rating-populations';
import type { PopulationTransport } from '../src/features/pages/subject-rating-populations-view';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/de/subjects/subject' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { RatingsView, RatingPopulationsContext } = await import('../src/features/pages/subject-ratings-view');
const { SubjectRatingPopulations } = await import('../src/features/pages/subject-rating-populations-view');
const { GLOBAL, QUESTION } = await import('../src/features/pages/subject-ratings');
const { m } = await import('../src/paraglide/messages.js');

afterAll(async () => {
  mock.restore();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  await window.happyDOM.close();
});

test('supplied and selected Realm summaries share semantic headings, useful figures and independent removal without presentation reads', async () => {
  const locale = 'de';
  const options = { locale } as const;
  const number = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const subject = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
  const realm = (suffix: number, name: string) => ({
    id: `0192f3a0-6c1e-7b2a-9d4e-${String(suffix).padStart(12, '0')}`,
    name,
  });
  const missing = realm(1, 'Readers awaiting a supplied figure');
  const zero = realm(2, 'Readers without ratings yet');
  const leading = realm(
    3,
    `Readers comparing translations across languages and editions ${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(4)}`,
  );
  const pending = realm(4, 'Night Shift Translators');
  const threshold = realm(5, 'The Quiet Novel Club');
  const noMean = realm(6, 'Small Press Discussion');
  const tie = realm(7, 'Archive Readers');
  const last = realm(8, 'Weekend Readers');
  const realms = [missing, zero, leading, pending, threshold, noMean, tie, last];
  const asOf = '2026-11-01T12:30:00.000Z';
  const freshness = { asOf, updating: false };
  const figures: Figure[] = [
    { population: GLOBAL, count: 500, mean: 16 },
    { population: zero.id, count: 0, freshness },
    {
      population: leading.id,
      count: 1205,
      mean: 16.8,
      histogram: Array.from({ length: 21 }, (_, index) => (index === 16 ? 241 : index === 17 ? 964 : 0)),
      freshness,
    },
    {
      population: pending.id,
      count: 40,
      mean: 20,
      histogram: Array.from({ length: 21 }, (_, index) => (index === 20 ? 40 : 0)),
      freshness: { asOf: null, updating: true },
    },
    { population: threshold.id, count: 3, remaining: 2, freshness },
    { population: noMean.id, count: 9 },
    { population: tie.id, count: 9, mean: 12 },
    { population: last.id, count: 1, remaining: 4 },
  ];
  const data: Ratings = {
    question: {
      id: QUESTION,
      revision: 7,
      label: 'How much did you like this work?',
      grain: 'work',
      scale: { min: 0, max: 20, displayStep: 1 },
    },
    figure: {
      questionId: QUESTION,
      populationId: GLOBAL,
      scale: { min: 0, max: 20, displayStep: 1 },
      count: 500,
      state: 'ready',
      mean: 8,
      score: 7.9,
    },
    figures,
    realms: [
      { id: GLOBAL, name: 'Duplicate Global must be omitted' },
      ...realms,
      { id: leading.id, name: 'Duplicate Realm must be omitted' },
    ],
    statistics: [],
    own: null,
  };
  const requests: Parameters<PopulationTransport>[0][] = [];
  const session = { state: 'signed-in' as const, subject: 'summary-reader', csrfToken: null };
  const read: PopulationTransport = async (input) => {
    requests.push({ ...input, ...(input.selected ? { selected: [...input.selected] } : {}) });
    const items: PopulationItem[] = (
      input.selected ? realms.filter((realm) => input.selected!.includes(realm.id)) : realms
    ).map((realm) => {
      const figure = figures.find((figure) => figure.population === realm.id);
      return {
        ...realm,
        figure: !input.selected
          ? { kind: 'idle' }
          : figure
            ? { kind: 'ready', value: figure }
            : { kind: 'unavailable' },
      };
    });
    return {
      reader: session.subject,
      subject: input.id,
      question: input.question,
      result: { kind: 'ready', value: { items, incomplete: false, next: null } },
    };
  };
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  cache.setQueryData(['session'], session);
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const fetchBefore = globalThis.fetch;
  let unexpectedReads = 0;
  globalThis.fetch = (() => {
    unexpectedReads++;
    throw new Error('Summary presentation must not fetch');
  }) as typeof fetch;
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const until = async (predicate: () => boolean) => {
    for (let attempt = 0; attempt < 40 && !predicate(); attempt++) await act(tick);
    expect(predicate()).toBe(true);
  };
  const rows = (parent: Element) => Array.from(parent.querySelectorAll<HTMLElement>('[data-slot="rating-comparison"]'));
  const titles = (parent: Element) => rows(parent).map((row) => row.querySelector('h3, h4')!.textContent);
  const summaryRow = (parent: Element, name: string, level: 3 | 4) => {
    const row = rows(parent).find((row) => row.querySelector(`h${level}`)?.textContent === name)!;
    expect(row).toBeDefined();
    expect(row.tagName).toBe('LI');
    expect(row.parentElement?.tagName).toBe('UL');
    const heading = row.querySelector(`h${level}`)!;
    expect(heading.closest('[aria-hidden="true"]')).toBeNull();
    expect(row.querySelector('a')).toBeNull();
    return row;
  };
  try {
    await act(async () => {
      root.render(
        <QueryClientProvider client={cache}>
          <RatingPopulationsContext.Provider
            value={
              <SubjectRatingPopulations
                subjectId={subject}
                question={data.question}
                locale={locale}
                session={session}
                read={read}
              />
            }
          >
            <RatingsView data={data} id="ratings" subject={subject} locale={locale} />
          </RatingPopulationsContext.Provider>
        </QueryClientProvider>,
      );
    });
    await until(() => host.querySelectorAll('input[type="checkbox"]').length === realms.length);
    expect(requests).toEqual([{ id: subject, question: QUESTION, locale, expectedReader: session.subject }]);
    const disclosure = host.querySelector<HTMLDetailsElement>('[data-slot="rating-comparisons"]')!;
    expect(titles(disclosure)).toEqual([leading.name, pending.name, noMean.name, tie.name, threshold.name]);
    expect(host.textContent).not.toContain('Duplicate Global');
    expect(host.textContent).not.toContain('Duplicate Realm');
    const mean = m.rating_public_mean({ mean: number(8.4), maximum: number(10) }, options);
    const count = m.subject_ratings_realm_count({ count: number(1205), population: leading.name }, options);
    const remaining = m.subject_ratings_remaining({ count: number(2) }, options);
    const suppliedMean = summaryRow(disclosure, leading.name, 3);
    expect(suppliedMean.textContent).toContain(mean);
    expect(suppliedMean.textContent).toContain(count);
    const updating = summaryRow(disclosure, pending.name, 3);
    expect(updating.querySelector('[role="status"]')?.textContent).toBe(m.rating_public_updating({}, options));
    expect(updating.textContent).not.toContain(
      m.rating_public_mean({ mean: number(10), maximum: number(10) }, options),
    );
    expect(summaryRow(disclosure, threshold.name, 3).textContent).toContain(remaining);
    expect(summaryRow(disclosure, noMean.name, 3).textContent).toContain(
      m.subject_ratings_figure_unavailable({}, options),
    );
    const more = disclosure.querySelector<HTMLButtonElement>('button')!;
    expect(more.type).toBe('button');
    expect(more.textContent).toBe(m.subject_ratings_more_comparisons({ count: number(3) }, options));
    expect(more.getAttribute('aria-expanded')).toBe('false');
    const remainder = host.querySelector<HTMLElement>(`#${more.getAttribute('aria-controls')}`)!;
    expect(remainder.hidden).toBe(true);
    expect(remainder.children).toHaveLength(0);
    const beforeReveal = requests.length;
    await act(async () => {
      disclosure.open = true;
      more.click();
    });
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(more.textContent).toBe(m.subject_ratings_fewer_comparisons({}, options));
    expect(remainder.hidden).toBe(false);
    expect(titles(remainder)).toEqual([missing.name, zero.name, last.name]);
    expect(summaryRow(remainder, missing.name, 3).textContent).toContain(
      m.subject_ratings_figure_unavailable({}, options),
    );
    expect(summaryRow(remainder, zero.name, 3).textContent).toContain(m.subject_ratings_empty({}, options));
    expect(rows(disclosure)).toHaveLength(8);
    await act(async () => more.click());
    expect(remainder.hidden).toBe(true);
    expect(remainder.children).toHaveLength(0);
    expect(rows(disclosure)).toHaveLength(5);
    expect(requests).toHaveLength(beforeReveal);

    const selected = () => host.querySelector<HTMLElement>('[data-slot="rating-selected"]')!;
    const boxes = Array.from(host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    const box = (name: string) => boxes.find((input) => input.closest('label')?.textContent === name)!;
    for (const choice of [leading, missing, zero, threshold, pending]) {
      await act(async () => box(choice.name).click());
      await until(
        () =>
          selected()?.getAttribute('aria-busy') === 'false' &&
          rows(selected()).length === boxes.filter((input) => input.checked).length,
      );
    }
    const heading = selected().querySelector('h3')!;
    expect(heading.textContent).toBe(m.rating_population_source_selected({}, options));
    expect(selected().getAttribute('aria-labelledby')).toBe(heading.id);
    const selectedMean = summaryRow(selected(), leading.name, 4);
    expect(selectedMean.textContent).toContain(mean);
    expect(selectedMean.textContent).toContain(count);
    expect(selectedMean.textContent).toContain(
      m.rating_population_as_of(
        { date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(asOf)) },
        options,
      ),
    );
    const unavailable = summaryRow(selected(), missing.name, 4);
    expect(unavailable.textContent).toContain(m.rating_population_unavailable({}, options));
    expect(unavailable.textContent).not.toContain(m.subject_ratings_empty({}, options));
    expect(summaryRow(selected(), zero.name, 4).textContent).toContain(m.subject_ratings_empty({}, options));
    expect(summaryRow(selected(), threshold.name, 4).textContent).toContain(remaining);
    expect(summaryRow(selected(), pending.name, 4).textContent).toContain(m.rating_public_updating({}, options));
    const remove = selectedMean.querySelector('button')!;
    expect(selectedMean.querySelectorAll('button')).toHaveLength(1);
    expect(remove.type).toBe('button');
    expect(remove.textContent).toBe(m.rating_population_remove({ name: leading.name }, options));
    expect(remove.closest('a')).toBeNull();
    const beforeRemove = requests.length;
    await act(async () => {
      remove.focus();
      remove.click();
    });
    const legend = host.querySelector('legend')!;
    expect(window.document.activeElement).toBe(legend);
    await until(() => rows(selected()).length === 4 && selected().getAttribute('aria-busy') === 'false');
    expect(window.document.activeElement).toBe(legend);
    expect(box(leading.name).checked).toBe(false);
    expect(titles(selected())).not.toContain(leading.name);
    expect(requests.slice(beforeRemove)).toEqual([
      {
        id: subject,
        question: QUESTION,
        locale,
        expectedReader: session.subject,
        selected: [missing.id, zero.id, threshold.id, pending.id],
      },
    ]);
    expect(requests).toHaveLength(7); // One directory, five selections and one removal.
    expect(requests.filter((input) => input.selected === undefined)).toHaveLength(1);
    expect(rows(disclosure)).toHaveLength(5);
    expect(unexpectedReads).toBe(0);
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    host.remove();
    globalThis.fetch = fetchBefore;
  }
});
