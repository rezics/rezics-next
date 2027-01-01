import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { analyzeResults } from '../src/search/result-analysis';
import { recordedBookState } from '../src/kernel/fake/library-entry-states';
import { readerStateText } from '../src/shell/reader-facts';
import { resultTitles } from '../src/search/result-titles';
import { resultPreview } from '../src/search/work-context/facts';
import { bookResultTags } from '../src/search/book-result-tags';
import { ResultList, ResultRow, type ResultHit } from '../src/search/results';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { DiscoveryResults } from '../src/search/discovery-results';
import { isCatalogueHit } from '../src/search/discovery';
import { renderedDocument } from './support/rendered-document';

const book = 'schema:Book';
const author = 'schema:author';
const published = 'schema:datePublished';
const genre = 'schema:genre';
const kokoro: ResultHit = {
  id: '00000000-0000-4000-8000-000000000111',
  type: book,
  labels: { en: 'Kokoro', ja: 'こころ' },
  descriptions: {
    en: 'A student meets a reclusive teacher. <em>Not markup</em>',
    ja: '学生が隠遁する先生と出会う小説。',
  },
};
const otherId = '00000000-0000-4000-8000-000000000112';

test('a late fragment borrows context only from its localized Book', () => {
  const fragment = 'the lighthouse on the shore';
  const description = 'A late train. '.repeat(20) + fragment + ' stays lit all winter.';
  const synopsis = (id: string, language = 'en', text = description) => {
    const hit: ResultHit = {
      ...kokoro,
      descriptions: { en: text },
      matchEvidence: {
        state: 'current',
        source: { id, revision: 1 },
        query: '0'.repeat(64),
        reasons: [{ field: 'description', language, text: fragment, spans: [{ start: 4, end: 14 }] }],
      },
    };
    return renderedDocument(
      renderToStaticMarkup(
        createElement(ResultList, {
          hits: [hit],
          locale: 'en',
          hitTypes: {},
          yearProperties: [],
        }),
      ),
    ).querySelector('[data-slot="search-result-description"]')!;
  };
  const excerpt = synopsis(kokoro.id);
  expect(excerpt.querySelector('mark')?.textContent).toBe('lighthouse');
  expect(excerpt.textContent).toStartWith('…');
  expect(excerpt.textContent).toEndWith(' stays lit all winter.');
  expect(synopsis(otherId).textContent).toBe(description);
  expect(synopsis(kokoro.id, 'fr').querySelector('mark')).toBeNull();
  expect(synopsis(kokoro.id, 'en', fragment + ' and ' + fragment).textContent).toBe(fragment);
});

test('badges prioritize only a disclosed direct match and omit repeated genres and labels', () => {
  const item = (id: string, en: string) => ({ kind: 'item' as const, id, labels: { en } });
  const hit: ResultHit = {
    ...kokoro,
    facts: { [genre]: [item('00000000-0000-4000-8000-000000000114', 'Fiction')] },
    bookTags: [
      item('00000000-0000-4000-8000-000000000115', 'Fiction'),
      item(kokoro.id, 'Coastal history'),
      item(otherId, 'Coastal history'),
    ],
  };
  expect(bookResultTags(hit, 'en', [otherId])).toMatchObject([{ id: otherId, matched: true }]);
  expect(bookResultTags(hit, 'en', ['unrelated']).every((tag) => !tag.matched)).toBe(true);
  expect(bookResultTags(kokoro, 'en', [otherId])).toEqual([]);
});

test('several formats cannot crowd the publisher out of a four-fact Edition', () => {
  const publisher = 'schema:publisher';
  const binding = 'wdt:P437';
  const language = 'schema:inLanguage';
  const hit: ResultHit = {
    ...kokoro,
    type: 'bf:Instance',
    listPresentation: { imageAspect: 'portrait', keyFacts: [language, binding, published, publisher] },
    facts: {
      [language]: [{ kind: 'code', value: 'en' }],
      [binding]: ['Print', 'Audio', 'Digital'].map((value) => ({ kind: 'code', value })),
      [published]: [{ kind: 'time', year: 2017 }],
      [publisher]: [{ kind: 'item', id: otherId, labels: { en: 'Slate Press' } }],
    },
  };
  const { facts } = resultPreview(hit, 'Kokoro', { locale: 'en', yearProperties: [published] });
  expect(facts.map((fact) => fact.property)).toEqual([language, binding, binding, publisher]);
  expect(facts.at(-1)?.id).toBe(otherId);
});

test('a single sparse game on another page keeps its type and reference, and game credits travel into choices', () => {
  const presentation = {
    locale: 'en',
    hitTypes: { 'schema:VideoGame': { en: 'Game' }, 'wd:Q209163': { en: 'Add-on' } },
    yearProperties: [],
    scopeType: 'schema:VideoGame',
  };
  const sparse = { id: kokoro.id, type: 'schema:VideoGame', labels: { en: 'Harbour' } };
  const detail = (hit: ResultHit) => analyzeResults({ ...presentation, hits: [hit] }).types[0]!.entries[0]!.detail;
  expect(detail(sparse)).toContain('Game');
  expect(detail(sparse)).not.toBe(detail({ ...sparse, id: otherId }));
  expect(detail({ ...sparse, type: 'wd:Q209163' })).toContain('Add-on');
  const hit = {
    ...sparse,
    facts: {
      [published]: [{ kind: 'time' as const, year: 2026 }],
      'wdt:P178': [{ kind: 'item' as const, id: otherId, labels: { en: 'North Quay' } }],
      'schema:gamePlatform': [{ kind: 'item' as const, id: otherId, labels: { en: 'PC' } }],
    },
  };
  const row = renderedDocument(renderToStaticMarkup(createElement(ResultList, { ...presentation, hits: [hit] })));
  const choice = row.querySelector('[data-slot="list-row-link"]')!.getAttribute('aria-label')!;
  for (const fact of ['Game', '2026', 'North Quay', 'PC']) {
    expect(choice).toContain(fact);
    expect(detail(hit)).toContain(fact);
  }
});

test('digital releases with the same title use their own dates and distinguish ties by ID', () => {
  const type = 'wd:Q20631656';
  const hit = (id: string, day: number): ResultHit => ({
    id,
    type,
    labels: { en: 'Letters · Digital edition' },
    facts: { [published]: [{ kind: 'time', year: 2025, month: 6, day }] },
  });
  const hits = [hit(kokoro.id, 11), hit(otherId, 12), hit('00000000-0000-4000-8000-000000000113', 12)];
  const document = renderedDocument(
    renderToStaticMarkup(
      createElement(ResultList, {
        hits,
        locale: 'en',
        hitTypes: { [type]: { en: 'Game release' } },
        yearProperties: [],
      }),
    ),
  );
  const choices = hits.map(({ id }) =>
    document
      .querySelector(`a[href^="/en/subjects/${id}/"]`)!
      .closest('li')!
      .querySelector('a[data-slot="list-row-link"]')!
      .getAttribute('aria-label'),
  );
  expect(choices[0]).toContain('June 11, 2025');
  expect(choices[1]).toContain('June 12, 2025');
  expect(choices[2]).toContain('June 12, 2025');
  expect(choices[1]).not.toBe(choices[2]);
});

test('same-title results keep their own Subject route and only the disclosed description', () => {
  const document = renderedDocument(
    renderToStaticMarkup(
      createElement(ResultList, {
        hits: [kokoro, { id: otherId, type: book, labels: kokoro.labels }],
        scopeType: book,
        locale: 'ja',
        hitTypes: { [book]: { ja: '本' } },
        yearProperties: [],
      }),
    ),
  );
  const headings = Array.from(document.querySelectorAll('[data-content-item-slot="title"]'));
  expect(headings.map((heading) => heading.textContent)).toEqual(['こころ', 'こころ']);
  for (const id of [kokoro.id, otherId]) {
    const row = document.querySelector(`a[href^="/ja/subjects/${id}/"]`)!.closest('li')!;
    expect(row.textContent).not.toContain('本');
    expect(row.querySelector('a[data-slot="list-row-link"]')!.getAttribute('aria-label')).toBe(
      id === kokoro.id ? `こころ ·\u00a0${kokoro.descriptions!.ja}` : 'こころ',
    );
    const preview = row.querySelector('[data-content-item-slot="preview"]');
    if (id === kokoro.id) expect(preview?.textContent).toBe(kokoro.descriptions!.ja);
    else expect(preview).toBeNull();
  }
});

test('length follows each exact holder and omits conflicting, missing and non-count quantities', () => {
  const count = (amount: string, unit = '1') => ({ kind: 'quantity' as const, amount, unit });
  const document = renderedDocument(
    renderToStaticMarkup(
      createElement(ResultList, {
        hits: [
          {
            ...kokoro,
            facts: {
              'rezics:characterCount': [count('1400000')],
              'rezics:chapterCount': [count('120'), count('121')],
              'schema:wordCount': [count('230000')],
            },
          },
          {
            id: otherId,
            type: 'bf:Instance',
            labels: kokoro.labels,
            facts: {
              'schema:exampleOfWork': [{ kind: 'item', id: kokoro.id, labels: kokoro.labels }],
              'rezics:characterCount': [count('1250000', 'cm')],
              'rezics:chapterCount': [count('0')],
            },
          },
        ],
        locale: 'en',
        hitTypes: {},
        yearProperties: [],
      }),
    ),
  );
  const labels = (id: string) =>
    Array.from(
      document.querySelectorAll(`[data-search-hit="${id}"] [data-slot="book-length"] bdi`),
      (node) => node.textContent,
    );
  expect(labels(kokoro.id)).toEqual(['1,400,000 characters', '230,000 words']);
  expect(labels(otherId)).toEqual(['0 chapters']);
  expect(
    document.querySelector(`[data-search-hit="${kokoro.id}"] a[data-slot="list-row-link"]`)?.getAttribute('aria-label'),
  ).toContain('Work');
  expect(
    document.querySelector(`[data-search-hit="${otherId}"] a[data-slot="list-row-link"]`)?.getAttribute('aria-label'),
  ).toContain('Edition');
  expect(document.querySelector('[data-property="schema:wordCount"]')).toBeNull();
});

test('namesake Book links and shelf actions use displayed credits and break remaining ties by original ID', () => {
  const hits = ['Ada Marsh', 'Otis Reed', 'Ada Marsh'].map((name, index) => {
    const id = `00000000-0000-4000-8000-00000000010${index}`;
    const writer = `00000000-0000-4000-8000-00000000020${index}`;
    return {
      id,
      type: book,
      labels: { en: 'The Lantern Ferry' },
      summary: { id, type: book, creativeWork: true },
      facts: { [author]: [{ kind: 'item' as const, id: writer, labels: { en: name } }] },
    };
  });
  const presentation = {
    librarySignedIn: true,
    scopeType: book,
    locale: 'en',
    hitTypes: { [book]: { en: 'Book' } },
    yearProperties: [],
  };
  const titles = resultTitles(hits, presentation);
  const state = recordedBookState('active')!;
  const choices = hits.map((hit, index) => {
    const row = renderedDocument(
      renderToStaticMarkup(
        createElement(ResultRow, {
          ...presentation,
          titles,
          hit,
          entry: index === 1 ? { state: 'present', entryState: state } : { state: 'absent' },
        }),
      ),
    );
    const link = row.querySelector('a[data-slot="list-row-link"]')!;
    const choice = link.getAttribute('aria-label')!;
    const writer = hit.facts[author][0]!;
    expect(link.getAttribute('href')).toContain(hit.id);
    expect(choice).toContain(writer.labels.en);
    expect(row.querySelector('[data-property] a')!.getAttribute('href')).toContain(writer.id);
    const shelf = row.querySelector('[data-slot="feed-library-action"]')!;
    expect(shelf.textContent).toBe(index === 1 ? readerStateText(book, state, 'en') : '');
    expect(shelf.getAttribute('aria-label')).toContain(choice);
    expect(shelf.getAttribute('href')).toBe(link.getAttribute('href') + '?slot=collections');
    const short = row.querySelector('[data-content-item-slot="metadata"] bdi')?.textContent;
    if (writer.labels.en === 'Otis Reed') expect(short).toBeUndefined();
    else expect(choice).toContain(short!);
    return choice;
  });
  expect(new Set(choices).size).toBe(3);
});

test('complete result rows separate metadata from the passive description and retain admitted budgets', () => {
  const hit: ResultHit = {
    ...kokoro,
    facts: {
      [author]: Array.from({ length: 4 }, (_, index) => ({
        kind: 'item',
        id: `00000000-0000-4000-8000-00000000020${index + 1}`,
        labels: { en: `Writer ${index + 1}` },
      })),
      [published]: [{ kind: 'time', year: 1914, month: 4, day: 20 }],
      [genre]: ['Fable', 'Fiction', 'Hidden fifth fact'].map((value) => ({ kind: 'code', value })),
      'schema:omitted': [{ kind: 'code', value: 'Unselected property' }],
    },
    aliases: { en: ['The heart', 'Heart', 'Spirit', 'Hidden fourth alias'], ja: ['Unchosen alias language'] },
    listPresentation: { imageAspect: 'portrait', keyFacts: [author, genre, published] },
    storyOverlay: true,
    figure: {
      questionId: '00000000-0000-7000-8000-000000000001',
      populationId: '00000000-0000-8000-8000-000000000000',
      scale: { min: 0, max: 10, displayStep: 0.5 },
      count: 5,
      state: 'ready',
      mean: 8,
      score: 7.5,
    },
  };
  const render = (scopeType?: string, publicationRange = false) =>
    renderToStaticMarkup(
      createElement(ResultList, {
        hits: [hit],
        scopeType,
        publicationRange,
        locale: 'en',
        hitTypes: { [book]: { en: 'Book' } },
        yearProperties: [published],
      }),
    );
  const scoped = renderedDocument(render(book)).querySelector('[data-content-item-slot="metadata"]')!;
  expect(scoped.textContent).not.toContain('Book');
  expect(scoped.textContent).not.toContain('1914');
  expect(renderedDocument(render(book, true)).querySelector('[data-slot="date"]')?.textContent).toBe('April 20, 1914');
  // The public Book page can arrive before the display definitions.
  const analysis = analyzeResults({ hits: [hit, hit], locale: 'en', hitTypes: {}, yearProperties: [] });
  expect(analysis.dates[0]?.label).toBe('1914');
  expect(analysis.dates[0]?.entries.map(({ id, detail }) => [id, detail])).toEqual([[hit.id, 'April 20, 1914']]);
  const html = render();
  const document = renderedDocument(html);
  const row = document.querySelector('ul > li')!;
  const title = row.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"][href]')!;
  expect(row.querySelector('h2')?.textContent).toBe('Kokoro');
  expect(title.getAttribute('aria-labelledby')).toBe(row.querySelector('h2')!.id);
  expect(title.getAttribute('href')).toBe(`/en/subjects/${hit.id}/kokoro`);
  const metadata = row.querySelector('[data-content-item-slot="metadata"]')!;
  expect(metadata.textContent).toContain('Book');
  expect(metadata.textContent).not.toContain('1914');
  for (const alias of ['The heart', 'Heart', 'Spirit']) expect(metadata.textContent).toContain(alias);
  expect(row.querySelectorAll('[data-property]')).toHaveLength(4);
  expect(row.querySelectorAll('[data-slot="feed-card-byline"] a[href]')).toHaveLength(3);
  expect(metadata.textContent).not.toContain('A student meets');
  const preview = row.querySelector('[data-content-item-slot="preview"]')!;
  expect(preview.textContent).toContain('A student meets a reclusive teacher. <em>Not markup</em>');
  expect(preview.querySelector('em, a, button, [tabindex]')).toBeNull();
  for (const hidden of [
    'Writer 4',
    'Fiction',
    'Hidden fifth fact',
    'Unselected property',
    'Hidden fourth alias',
    'Unchosen alias language',
  ])
    expect(html).not.toContain(hidden);
  expect(html).toContain('data-overlay="visible"');
  expect(html).toContain('data-ratio="5:7"');
  expect(html).toContain('8 out of 10');
  expect(html).toContain('5 ratings');
  expect(html).not.toContain('7.5');
});

test('optional result data stays absent and multilingual titles, aliases and facts keep their language', () => {
  const title = 'رحلة طويلة عبر المدن والكتب واللغات '.repeat(6);
  const alias = '長い別名と多言語の作品'.repeat(12);
  const html = renderToStaticMarkup(
    createElement(ResultList, {
      hits: [
        {
          id: otherId,
          type: book,
          labels: { ar: title },
          aliases: { ja: [alias] },
          descriptions: { ar: 'وصف طويل للكتاب يلتف داخل مساحة المعاينة. '.repeat(8) },
          facts: {
            [author]: [
              {
                kind: 'item',
                id: '00000000-0000-4000-8000-000000000201',
                labels: { de: 'EinsehrlangerAutorenname'.repeat(16) },
              },
            ],
          },
        },
      ],
      locale: 'en',
      hitTypes: { [book]: { ja: '多言語の長い種類名'.repeat(12) } },
      yearProperties: [],
    }),
  );
  const document = renderedDocument(html);
  const heading = document.querySelector('h2[lang="ar"][dir="auto"]')!;
  expect(heading.textContent).toBe(title);
  expect(document.querySelector('a[data-slot="list-row-link"][lang="ar"]')?.getAttribute('aria-labelledby')).toBe(
    heading.id,
  );
  expect(document.querySelector('[data-slot="search-result-aliases"][lang="ja"][dir="auto"]')?.textContent).toBe(alias);
  expect(document.querySelector('[data-property][lang="de"][dir="auto"] a')?.textContent).toBe(
    'EinsehrlangerAutorenname'.repeat(16),
  );
  expect(html).toContain('data-state="placeholder"');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('data-slot="public-rating-figure"');
  expect(html).not.toContain('data-content-item-slot="trailing"');
  expect(html).not.toContain('data-slot="year"');
  const unlabelled = renderToStaticMarkup(
    createElement(ResultList, {
      hits: [{ id: otherId, type: 'catalogue:Unknown', labels: {} }],
      locale: 'en',
      hitTypes: {},
      yearProperties: [],
    }),
  );
  expect(unlabelled).toContain('Unlabelled');
  expect(unlabelled).not.toContain('data-content-item-slot="metadata"');
  expect(unlabelled).not.toContain('data-content-item-slot="preview"');
});

test('a Person fact and an Account sharing a native id have distinct targets outside the Book link', () => {
  const page = structuredClone(discoveryExample);
  const subject = page.hits.find((hit) => hit.summary.kind === 'subject' && hit.key.kind === book)!;
  const person = page.hits.find((hit) => hit.key.kind === 'schema:Person')!;
  if (!isCatalogueHit(subject)) throw new Error('Expected the public Book fixture');
  subject.descriptions = { en: 'An atlas of reading journeys.' };
  subject.aliases = { en: ['Reading atlas'] };
  subject.facts = { [author]: [{ kind: 'item', id: person.key.id, labels: { en: 'Mira' } }] };
  const document = renderedDocument(
    renderToStaticMarkup(createElement(DiscoveryResults, { state: { status: 'ready', page }, locale: 'en' })),
  );
  expect(document.querySelector('a[href="/en/@mira"]')).not.toBeNull();
  const title = document.querySelector(
    `a[data-slot="list-row-link"][href="/en/subjects/${subject.key.id}/mira-s-atlas"]`,
  )!;
  const row = title.closest('li')!;
  expect(row.querySelector('h2')?.textContent).toBe('Mira’s Atlas');
  expect(row.textContent).toContain('Reading atlas');
  expect(row.textContent).toContain(subject.descriptions.en);
  const fact = row.querySelector(`a[href="/en/subjects/${person.key.id}/mira"]`)!;
  expect(fact.textContent).toBe('Mira');
  expect(fact.closest('h2')).toBeNull();
});

test('page analysis distinguishes matching labels, overlapping links and absent years', () => {
  const contributor = (id: string) => ({ kind: 'item', id, labels: { en: 'Lee' } }) as const;
  const writer = contributor('00000000-0000-4000-8000-000000000211');
  const namesake = contributor('00000000-0000-4000-8000-000000000212');
  const thirdId = '00000000-0000-4000-8000-000000000113';
  const first: ResultHit = {
    ...kokoro,
    facts: {
      [author]: [writer, writer],
      [published]: [{ kind: 'time', year: 0 }],
    },
    listPresentation: { imageAspect: 'portrait', keyFacts: [author] },
  };
  const analysis = analyzeResults({
    locale: 'en',
    hitTypes: { [book]: { en: 'Book' } },
    yearProperties: [published, 'schema:dateCreated'],
    factDefinitions: {
      [author]: { labels: { en: 'Author' } },
      [published]: { labels: { en: 'Published' } },
      'schema:dateCreated': { labels: { en: 'Created' } },
    },
    hits: [
      first,
      { ...first, id: otherId, facts: { [author]: [namesake], 'schema:dateCreated': [{ kind: 'time', year: 0 }] } },
      { ...first, id: thirdId, facts: { [author]: [writer], [genre]: [namesake] } },
    ],
  });
  expect(analysis.links.map((group) => group.entries.map((entry) => entry.id))).toEqual([[first.id, thirdId]]);
  expect(analysis.dates.map((group) => group.label)).toEqual([
    'Published · 0',
    'Created · 0',
    'No year in these results',
  ]);
});
