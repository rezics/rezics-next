import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { slug } from '@rezics/definitions/slug';
import { fromMarkdown } from '@rezics/document';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import platform from '@rezics/composition/profiles/platform.json';
import { SubjectPage as SubjectPageContent, type SubjectPageData } from '../src/features/pages/subject.tsx';
import type { PageMessages } from '../src/features/pages/data.tsx';
import { RatingsPreviewContext } from '../src/features/pages/subject-ratings-view';
import { GLOBAL, QUESTION, type RatingSources } from '../src/features/pages/subject-ratings';
import { m } from '../src/paraglide/messages.js';
import { subjectTabs } from '../src/features/pages/views';
import { SubjectCommunityRegion } from '../src/features/pages/subject-community-view';
import { renderedDocument } from './support/rendered-document';
import { withSubjectRoute } from './helpers/subject-render';

const SubjectPage = withSubjectRoute(SubjectPageContent);

const subjectId = '01a1740d-7480-71e4-841f-66c04022d7d0';
const authorId = '01a1740d-7480-71e4-841f-66c04022d7d1';
const mediaId = '01a1740d-7480-71e4-841f-66c04022d7e0';
const otherMediaId = '01a1740d-7480-71e4-841f-66c04022d7e1';
const context = '00000000-0000-8000-8000-000000000000';
const value = (content: unknown) => ({ type: 'value', content });
const snak = (property: string, dataType: string, snakValue: unknown) => ({
  property: { id: property, data_type: dataType },
  value: snakValue,
});
let statementCount = 0;
const statement = (property: string, dataType: string, statementValue: unknown, extra: object = {}) => ({
  id: `01a1740d-7480-71e4-841f-${String(++statementCount).padStart(12, '0')}`,
  rank: 'normal',
  ...snak(property, dataType, statementValue),
  qualifiers: [],
  references: [],
  rezics: { release: 'sha256:0', revision: 1 },
  ...extra,
});
const spoiler = (level: number) => snak('rezics:spoilerLevel', 'quantity', value({ amount: `+${level}`, unit: '1' }));
const documentBodies = new Map<string, ReturnType<typeof fromMarkdown>>();
const document = (text: string, language = 'en') => {
  const id = crypto.randomUUID();
  documentBodies.set(id, fromMarkdown(text, 'text'));
  return { language, document: id, digest: 'a'.repeat(64) };
};
const cover = {
  media: mediaId,
  width: 800,
  height: 1200,
  placeholder: { thumbhash: '3PcNNYSFeXh/b3eQa1p4iHaQeYD3/3gAAA==', color: '#6b4a33' },
  variants: [
    { format: 'webp' as const, width: 240 },
    { format: 'webp' as const, width: 480 },
  ],
  focalPoint: null,
  credit: { rightsHolder: 'Reynal & Hitchcock', via: { name: 'Open Library', url: 'https://openlibrary.org/' } },
};
const summary = (types: string[], withCover: typeof cover | null = cover) => ({
  id: subjectId,
  type: types[0]!,
  types,
  label: { value: 'The Little Prince', language: 'en' },
  creativeWork: true,
  cover: withCover,
});

const names = {
  [authorId]: { en: 'Antoine de Saint-Exupéry' },
  'schema:author': { en: 'Author' },
  'schema:datePublished': { en: 'Published' },
  'schema:inLanguage': { en: 'Language' },
  'schema:abstract': { en: 'Abstract' },
  'rezics:background': { en: 'Background' },
  'rezics:history': { en: 'History' },
  'schema:image': { en: 'Image' },
  'schema:isbn': { en: 'ISBN' },
  'schema:genre': { en: 'Genre' },
  'schema:keywords': { en: 'Keywords' },
  'rezics:spoilerLevel': { en: 'spoiler level' },
  'rezics:role': { en: 'Role' },
};

function subject(statements: ReturnType<typeof statement>[], extra: Record<string, unknown> = {}) {
  const grouped: Record<string, ReturnType<typeof statement>[]> = {};
  for (const entry of statements) (grouped[entry.property.id] ??= []).push(entry);
  return {
    id: subjectId,
    type: 'schema:Book',
    revision: 1,
    release: 'sha256:0',
    context,
    resolution: {},
    labels: { en: 'The Little Prince', fr: 'Le Petit Prince', 'zh-Hant': '小王子' },
    descriptions: {},
    aliases: {},
    statements: grouped,
    ...extra,
  };
}
const availableDocuments = (read: ReturnType<typeof subject>) =>
  Object.fromEntries(
    Object.values(read.statements).flatMap((rows) =>
      rows.flatMap((entry) => {
        const content = (
          entry.value as { type: string; content?: { document?: string; digest?: string; language?: string } }
        ).content;
        const body = content?.document ? documentBodies.get(content.document) : undefined;
        if (!body || !content?.digest || !content.language) return [];
        return [
          [
            entry.id,
            {
              id: content.document,
              subjectId: read.id,
              candidateId: entry.id,
              digest: content.digest,
              language: content.language,
              availability: 'available',
              body,
            },
          ] as const,
        ];
      }),
    ),
  );

// The work overview with the facts of its Details view before Sources, so one render shows every property.
const work = (
  platform.bases.find(({ base }) => base === 'schema:CreativeWork') as unknown as {
    views: { overview: CompositionDocument };
  }
).views.overview;
const workWithFacts: CompositionDocument = {
  ...work,
  content: [
    ...work.content.slice(0, -1),
    { type: 'MoreStatements', props: { id: 'more-statements' } },
    ...work.content.slice(-1),
  ],
};

function pageOf(
  read: { subject: ReturnType<typeof subject>; summary?: unknown; documents?: unknown },
  template: CompositionDocument = workWithFacts,
): SubjectPageData {
  const reads: SubjectPageData['reads'] = {};
  for (const [key, planned] of Object.entries(planReads(platformRegistry, template, { subject: subjectId }).reads))
    reads[key] =
      planned.kind === 'subject'
        ? {
            status: 200,
            body: {
              related: Object.fromEntries(Object.entries(names).map(([id, label]) => [id, { labels: label }])),
              summary: null,
              documents: read.documents ?? availableDocuments(read.subject),
              ...read,
            },
          }
        : planned.kind === 'links'
          ? { status: 200, body: { links: [], count: { value: 0, exact: true }, next: null } }
          : planned.kind === 'collections'
            ? { status: 200, body: { collections: [], count: { value: 0, exact: true }, next: null } }
            : { status: 200, body: { subjects: [], total: { value: 0, relation: 'exact' }, next: null, as_of: '' } };
  return {
    subject: subjectId,
    profile: 'sha256:0',
    template: { scope: 'base', key: 'schema:CreativeWork' },
    document: template as never,
    reads,
  };
}

const messages: PageMessages = {
  unknown: 'Unknown value',
  none: 'No value',
  unlabelled: 'Unlabelled',
  sources: 'Sources',
  aliases: 'Also known as',
  search: 'Search',
};
const render = (page: SubjectPageData, locale = 'en', props: Record<string, unknown> = {}) =>
  renderToString(createElement(SubjectPage, { page, locale, messages, renderJsonLd: false, ...props } as never));
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const tag = (html: string, pattern: RegExp) => pattern.exec(html)?.[0] ?? '';
const languageIn = (code: string, locale: string) => new Intl.DisplayNames([locale], { type: 'language' }).of(code)!;
const datePublished = statement(
  'schema:datePublished',
  'time',
  value({ time: '+1943-04-06T00:00:00Z', precision: 11, calendarmodel: 'http://www.wikidata.org/entity/Q1985727' }),
);

test('Details groups each selected document once with the facts of its own Subject family', () => {
  const details: CompositionDocument = {
    root: { props: {} },
    content: [
      { type: 'Statements', props: { id: 'lead', properties: ['schema:datePublished'] } },
      { type: 'MoreStatements', props: { id: 'all' } },
    ],
  };
  const references = [{ parts: [snak('schema:url', 'url', value('https://example.test/archive'))] }];
  const date = {
    ...datePublished,
    qualifiers: [
      snak('rezics:note', 'monolingualtext', value({ text: 'Date of the first screening.', language: 'en' })),
    ],
    references,
  };
  const first = statement('rezics:history', 'document', value(document('The archive restored the original print.')), {
    references,
  });
  const second = statement('rezics:history', 'document', value(document('A different account.')));
  const movie = pageOf(
    {
      subject: subject(
        [
          second,
          first,
          date,
          statement('schema:url', 'url', value('https://example.test/film')),
          statement('rezics:background', 'document', value(document('The crew built the entire town on a pier.'))),
        ],
        { type: 'schema:Movie' },
      ),
    },
    details,
  );
  const screen = renderedDocument(render(movie, 'en', { view: 'details' }));
  expect(screen.querySelector('#detail-creation h2')?.textContent).toBe('Production');
  expect(screen.querySelector('#detail-creation')?.textContent).toContain('on a pier');
  expect(screen.querySelector('#detail-history h2')?.textContent).toBe('Release history');
  expect(screen.querySelector('#detail-history')?.textContent).toContain('April 6, 1943');
  expect(screen.querySelectorAll('#detail-history [data-slot="fact-row"]')).toHaveLength(2);
  expect(screen.body.textContent?.match(/restored the original print/g)).toHaveLength(1);
  expect(screen.body.textContent).not.toContain('A different account.');
  const history = screen.querySelector('#detail-history')!;
  const footer = screen.querySelector('[data-slot="subject-sources"]')!;
  const note = history.querySelector('dd sup a')!;
  expect(note.textContent).toBe('[a]');
  expect(history.textContent).not.toContain('Date of the first screening.');
  const target = footer.querySelector(note.getAttribute('href')!)!;
  expect(target.textContent).toContain('Date of the first screening.');
  expect(target.querySelector('a')?.getAttribute('href')).toBe('#' + note.closest('dd')!.id);
  const citation = history.querySelector('dt sup a')!;
  expect(citation.textContent).toBe('[1]');
  expect(footer.querySelector(citation.getAttribute('href')!)?.querySelector('a')?.getAttribute('href')).toBe(
    'https://example.test/archive',
  );
  expect(history.querySelector('dd a[href*="-reference-"]')).toBeNull();
  expect(screen.querySelectorAll('[data-slot="subject-bibliography"]')).toHaveLength(1);
  expect(screen.querySelectorAll('a[href="https://example.test/film"]')).toHaveLength(1);
  expect(footer.querySelector('a[href="https://example.test/film"]')).not.toBeNull();
  const person = pageOf(
    {
      subject: subject([statement('schema:abstract', 'document', value(document('A harbour architect.')))], {
        type: 'schema:Person',
      }),
    },
    { ...details, content: details.content.slice(1) },
  );
  const profile = renderedDocument(render(person, 'en', { view: 'details' }));
  expect(profile.querySelector('#detail-biography')?.textContent).toContain('A harbour architect.');
  expect(profile.querySelector('[data-slot="subject-encyclopedia"] nav')).toBeNull();
  expect(profile.querySelector('#detail-history')).toBeNull();
});

test('Details keeps localized roles and distinct aliases without repeated inspection controls', () => {
  const credit = statement('schema:contributor', 'wikibase-item', value(authorId), {
    qualifiers: [
      snak('schema:position', 'string', value('01')),
      snak('wdt:P1545', 'string', value('I')),
      snak('wdt:P1932', 'monolingualtext', value({ text: ' Antoine de Saint-Exupe\u0301ry ', language: 'fr' })),
      snak('wdt:P3831', 'string', value('Illustrateur')),
      snak('wdt:P1932', 'string', value('A. de Saint-Exupéry')),
      snak('schema:inLanguage', 'string', value('fr')),
    ],
  });
  const details = pageOf(
    { subject: subject([credit]) },
    {
      root: { props: {} },
      content: [{ type: 'MoreStatements', props: { id: 'all' } }],
    },
  );
  const page = renderedDocument(render(details, 'fr', { view: 'details' }));
  const row = page.querySelector('#detail-credits [data-slot="fact-row"]')!;
  expect([...row.querySelectorAll('dt')].map((label) => label.textContent)).toEqual([
    m.subject_credit_contributors({}, { locale: 'fr' }),
    m.subject_credit_role({}, { locale: 'fr' }),
    m.subject_credit_named({}, { locale: 'fr' }),
    m.subject_credit_language({}, { locale: 'fr' }),
  ]);
  expect(row.querySelector('[data-property="wdt:P1932"] dd')?.textContent).toBe('A. de Saint-Exupéry');
  expect(row.querySelector('details, a[href*="/value?"], a[href*="/edit?"], a[href*="/authored?"]')).toBeNull();
});

test('a Zone visit opens the public Atlas directory for the exact Subject without its return parameters', () => {
  const page = pageOf({ subject: subject([]) });
  const currentHref = `/en/zones/${otherMediaId}/subjects/${subjectId}?returnTo=private`;
  const overview = renderedDocument(render(page, 'en', { currentHref, geographyZone: otherMediaId }));
  const links = overview.querySelectorAll('a[href*="/atlases"]');
  expect(links).toHaveLength(1);
  const target = new URL(links[0]!.getAttribute('href')!, 'https://site.test');
  expect(target.pathname).toBe('/en/atlases');
  expect(target.searchParams.get('subjectId')).toBe(subjectId);
  expect(target.searchParams.get('scope') ?? 'public').toBe('public');
  expect(target.searchParams.has('realmId')).toBe(false);
  expect(target.searchParams.has('returnTo')).toBe(false);
});

test("the subject header shows the cover at the default or explicit ratio, the title in the reader's language with the original beside it, type, date and principal creators", () => {
  const read = {
    subject: subject([
      statement('schema:author', 'wikibase-item', value(authorId)),
      statement('schema:inLanguage', 'string', value('fr')),
      datePublished,
    ]),
    summary: summary(['schema:Book', 'schema:CreativeWork', 'schema:Thing']),
  };
  const html = render(pageOf(read), 'en', { typeLabel: 'book' });
  // The cover is the page's own: large, eager, at the book frame.
  const frame = tag(html, /<div[^>]*data-slot="cover"[^>]*data-size="lg"[^>]*>/);
  expect(frame).toContain('data-ratio="5:7"');
  expect(html).toMatch(/<img[^>]*fetchpriority="high"[^>]*>/i);
  expect(html).toContain(`/media/${mediaId}/webp-480 480w`);

  // The title in the reader's language, the original language's title quietly beside it.
  expect(html).toMatch(/<h1[^>]*>The Little Prince<\/h1>/);
  const original = tag(html, /<[a-z]+[^>]*lang="fr"[^>]*>Le Petit Prince<\/[a-z]+>/);
  expect(original).not.toBe('');
  expect(html.indexOf(original)).toBeGreaterThan(html.indexOf('</h1>'));
  expect(html.indexOf(original)).toBeLessThan(html.indexOf('<dt'));
  // Type and date in the reader's words.
  const header = html.slice(0, html.indexOf('<dt'));
  expect(text(header)).toContain('book');
  expect(text(header)).toContain('April 6, 1943');
  expect(text(header)).not.toContain('schema:Book');
  // The principal creator is linked from the header, before any fact row.
  expect(header).toContain(`href="/en/subjects/${authorId}/`);
  expect(text(header)).toContain('Antoine de Saint-Exupéry');

  // All subject types share the same default identity frame.
  const character = render(
    pageOf({
      subject: subject([], { type: 'wd:Q95074' }),
      summary: summary(['wd:Q95074', 'schema:Thing'], null),
    }),
  );
  expect(character).toContain('data-ratio="5:7"');
  // The definition release's own ratio wins over the default.
  expect(render(pageOf(read), 'en', { ratio: '1:1' })).toContain('data-ratio="1:1"');
  // A subject with no cover summary still draws the frame with its placeholder.
  const bare = render(pageOf({ subject: subject([]), summary: null }));
  expect(bare).toMatch(/data-slot="cover"[^>]*data-state="placeholder"/);
  expect(bare).toMatch(/<h1[^>]*>The Little Prince<\/h1>/);

  // Fallback titles expose their own language to assistive technologies.
  const traditional = pageOf({
    subject: subject([statement('schema:inLanguage', 'string', value('fr'))], {
      labels: { 'zh-Hant': '小王子' },
    }),
    summary: null,
  });
  const chinese = render(traditional, 'zh-Hans');
  expect(chinese).toMatch(/<h1[^>]*lang="zh-Hant"[^>]*>小王子<\/h1>/);
  expect(text(chinese)).toContain(languageIn('fr', 'zh-Hans'));
  // The reader's own language carries no tag.
  expect(text(render(pageOf(read), 'en'))).not.toContain(languageIn('en', 'en') + ' ');
  // A language value is a name, never a code.
  const french = render(pageOf({ subject: subject([statement('schema:inLanguage', 'string', value('fr'))]) }), 'en');
  expect(text(french)).toContain(languageIn('fr', 'en'));
  expect(french).not.toMatch(/>fr</);
});

test("the cover's credit is absent from captions and remains in Sources at the end of the overview", () => {
  const referenced = statement('schema:isbn', 'external-id', value('978-0156012195'), {
    references: [{ parts: [snak('schema:url', 'url', value('https://example.com/isbn'))], hash: 'a' }],
  });
  const html = render(
    pageOf({
      subject: subject([referenced]),
      summary: summary(['schema:Book', 'schema:CreativeWork']),
    }),
  );
  expect(html).not.toContain('<figcaption');
  expect(html).toContain('Open cover: The Little Prince');

  // Sources close the overview, after every fact row, and list the credit, the fact's source and the identifier.
  const sources = html.lastIndexOf('Sources');
  expect(sources).toBeGreaterThan(html.lastIndexOf('</dl>'));
  const section = html.slice(html.lastIndexOf('<section', sources));
  expect(text(section)).toContain('© Reynal & Hitchcock');
  expect(section).toContain('href="https://openlibrary.org/"');
  expect(section).toContain('href="https://example.com/isbn"');
  expect(text(section)).toContain('978-0156012195');
  expect(section).toContain(`href="/en/subjects/${subjectId}/${slug('The Little Prince')}/details?via=`);
  // A source is listed once, not under its fact as well.
  expect(html.match(/href="https:\/\/example\.com\/isbn"/g)).toHaveLength(1);

  // Without a cover credit or sources, the Sources section has nothing to render.
  const plain = render(pageOf({ subject: subject([]), summary: null }));
  expect(plain).not.toContain('<figcaption');
  expect(plain).not.toContain('data-slot="subject-sources"');
  expect(plain).not.toContain(`href="/en/subjects/${subjectId}/${slug('The Little Prince')}/details"`);
});

test('a media value renders through Cover and a document value through the document renderer, never as an id or an empty row', () => {
  const abstract = statement('schema:abstract', 'document', value(document('A pilot meets a prince.')));
  const read = {
    subject: subject([
      statement('schema:image', 'media', value(mediaId)),
      statement('schema:image', 'media', value(otherMediaId)),
      abstract,
      statement('schema:keywords', 'string', value('')),
    ]),
    summary: summary(['schema:Book', 'schema:CreativeWork']),
  };
  const html = render(pageOf(read));
  // The summary's own cover is the header's; the other image is a Cover too, with its placeholder.
  expect(html).not.toContain(otherMediaId);
  expect(html).not.toContain(`>${mediaId}<`);
  const frames = html.match(/data-slot="cover"/g) ?? [];
  expect(frames.length).toBeGreaterThan(1);
  expect(html).toMatch(/<dt[^>]*>Image<\/dt>/);
  // The abstract is the document's paragraphs, not an empty labelled row.
  expect(html).toMatch(/<dt[^>]*>Abstract<\/dt>/);
  expect(html).toMatch(/<p[^>]*>A pilot meets a prince\.<\/p>/);

  // An image that is only the header's cover leaves no empty row behind.
  const only = render(
    pageOf({
      subject: subject([statement('schema:image', 'media', value(mediaId))]),
      summary: summary(['schema:Book', 'schema:CreativeWork']),
    }),
  );
  expect(only).not.toMatch(/<dt[^>]*>Image<\/dt>/);
  // A value the page cannot present is left out of the reading view.
  const unreadable = render(
    pageOf({
      subject: subject([statement('schema:abstract', 'document', value({ language: 'en', document: { doc: 1 } }))]),
    }),
  );
  expect(unreadable).not.toMatch(/<dt[^>]*>Abstract<\/dt>/);

  // The summary shown is the reader's language, with the language named when it is not theirs.
  const traditional = statement('schema:abstract', 'document', value(document('王子', 'zh-Hant')));
  const englishText = statement('schema:abstract', 'document', value(document('A prince')));
  const abstracts = pageOf({
    subject: subject([traditional, englishText]),
  });
  const simplified = render(abstracts, 'zh-Hans');
  expect(simplified).toMatch(/lang="zh-Hant"/);
  expect(simplified).toContain('王子');
  expect(simplified).not.toContain('A prince');
  expect(text(simplified)).toContain(languageIn('zh-Hant', 'zh-Hans'));
  const english = render(abstracts, 'en');
  expect(english).toContain('A prince');
  expect(english).not.toContain('王子');
});

test("a value or entry above the reader's spoiler level is hidden behind a reveal control, and the spoiler level is not printed as a qualifier", () => {
  const read = {
    subject: subject([
      statement('schema:genre', 'string', value('open-ending'), { qualifiers: [spoiler(0)] }),
      statement('schema:genre', 'string', value('minor-twist'), {
        qualifiers: [spoiler(1), snak('rezics:role', 'string', value('plot'))],
      }),
      statement('schema:genre', 'string', value('major-twist'), { qualifiers: [spoiler(2)] }),
      statement('schema:keywords', 'string', value('plain')),
    ]),
  };
  const render0 = (reader?: { spoilerLevel: 0 | 1 | 2; suitability: 'blur' | 'show' }) =>
    render(pageOf(read), 'en', reader ? { reader } : {});
  const hidden = render0();
  const concealed = (html: string) => [
    ...renderedDocument(html).querySelectorAll('[data-slot="spoiler-blur-content"][inert][aria-hidden="true"]'),
  ];
  expect(hidden).toContain('open-ending');
  expect(hidden).toContain('plain');
  const hiddenFacts = concealed(hidden);
  expect(hiddenFacts).toHaveLength(2);
  const [minorFact, majorFact] = hiddenFacts;
  expect(minorFact?.textContent).toContain('minor-twist');
  expect(minorFact?.textContent).toContain('plot');
  expect(majorFact?.textContent).toContain('major-twist');
  const minor = render0({ spoilerLevel: 1, suitability: 'blur' });
  expect(minor).toContain('minor-twist');
  const remaining = concealed(minor);
  expect(remaining).toHaveLength(1);
  expect(remaining[0]?.textContent).toContain('major-twist');

  const all = render0({ spoilerLevel: 2, suitability: 'show' });
  expect(all).toContain('major-twist');
  expect(concealed(all)).toHaveLength(0);

  // The level is a gate, not a fact: no qualifier row names it or prints its number. Other qualifiers stay.
  for (const html of [hidden, minor, all]) {
    expect(text(html)).not.toMatch(/spoiler level/i);
    expect(text(html)).not.toContain('+1');
    expect(text(html)).not.toContain('+2');
  }
  expect(text(minor)).toMatch(/Role plot/);

  // The reader's suitability setting goes to every cover on the page.
  const withheld = pageOf({
    subject: subject([]),
    summary: summary(['schema:Book', 'schema:CreativeWork'], { ...cover, withheld: 'suitability' } as never),
  });
  expect(render(withheld)).toMatch(/data-slot="cover"[^>]*data-state="withheld"/);
  expect(render(withheld, 'en', { reader: { spoilerLevel: 0, suitability: 'show' } })).not.toContain(
    'data-state="withheld"',
  );
});

test('Book Overview preserves the admitted rating, reading action, synopsis and supplied review page', () => {
  const synopsis = 'A pilot meets a young traveller in the desert.';
  const page = pageOf({
    subject: subject([
      statement('schema:author', 'wikibase-item', value(authorId)),
      statement('schema:abstract', 'document', value(document(synopsis))),
    ]),
    summary: summary(['schema:Book', 'schema:CreativeWork']),
  });
  page.views = ['overview', 'relations', 'reviews', 'discussion', 'editions', 'details'];
  // Even an entirely fitting relation preview now belongs on the canonical Relations route.
  const related = '01a1740d-7480-71e4-841f-66c04022d7f0';
  const plan = planReads(platformRegistry, page.document as CompositionDocument, { subject: subjectId });
  for (const [key, planned] of Object.entries(plan.reads)) {
    if (planned.kind === 'links')
      page.reads[key] = {
        status: 200,
        body: {
          links: [{ subject: related, property: planned.property, label: 'A related edition' }],
          count: { value: 1, exact: true },
          next: null,
        },
      };
  }
  page.community = {
    now: '2026-11-01T00:00:00Z',
    authors: {},
    regions: {
      review: {
        state: 'ready',
        next: 'native-next',
        context: { subjectId, subjectLabel: 'The Little Prince', place: { kind: 'global', id: GLOBAL } },
        reactionsAsOf: { epoch: 1, position: '1' },
        threads: Array.from({ length: 5 }, (_, index) => ({
          id: `review-${index}`,
          title: `Admitted review ${index}`,
          summary: `Reader impression ${index}`,
          boardId: 'book-board',
          authorId,
          createdAt: '2026-10-31T00:00:00Z',
          licence: 'CC-BY-4.0',
          voteCitation: null,
          reactions: {},
        })),
      },
    },
  };
  const ratings: RatingSources = {
    question: { kind: 'absent' },
    global: { kind: 'absent' },
    statistics: { kind: 'absent' },
    figure: {
      kind: 'ready',
      value: {
        questionId: QUESTION,
        populationId: GLOBAL,
        scale: { min: 0, max: 20, displayStep: 1 },
        count: 12,
        state: 'ready',
        mean: 8.4,
        score: 7.9,
      },
    },
  };
  const tabs = subjectTabs(page);
  expect(tabs.some(({ view }) => view === 'relations')).toBe(true);
  const html = renderToString(
    createElement(
      RatingsPreviewContext.Provider,
      { value: ratings },
      createElement(SubjectPage, {
        page,
        locale: 'en',
        messages,
        renderJsonLd: false,
        tabs,
        tabLabels: {
          views: 'Subject views',
          names: {
            overview: 'Overview',
            relations: 'Relations',
            reviews: 'Reviews',
            discussion: 'Discussion',
            editions: 'Editions',
            details: 'Details',
          },
        } as never,
        actions: () => createElement('a', { href: '/en/library', 'data-slot': 'reading-action' }, 'My reading'),
      }),
    ),
  );
  expect(html).toContain('data-slot="book-overview"');
  expect(html).toContain('Antoine de Saint-Exupéry');
  expect(html).toContain('8.40');
  expect(html).toContain('12');
  expect(html).toContain('data-slot="work-rating-headline"');
  expect(html).toContain('href="/en/library"');
  expect(html).toContain(synopsis);
  for (const index of [0, 1, 2, 3, 4]) expect(html).toContain(`Admitted review ${index}`);
  expect(html).toContain('A related edition');
  expect(html).toContain(`/en/subjects/${subjectId}/${slug('The Little Prince')}/relations`);
  // Rendering the preview does not mutate or consume its retained native window.
  expect(page.community.regions.review?.state === 'ready' && page.community.regions.review.threads).toHaveLength(5);
  const region = page.community.regions.review!;
  const full = renderToString(
    createElement(SubjectCommunityRegion, {
      id: 'full-reviews',
      kind: 'review',
      region,
      authors: {},
      now: page.community.now,
      subject: { id: subjectId, label: 'The Little Prince' },
      locale: 'en',
      href: `/en/subjects/${subjectId}/the-little-prince/reviews`,
      paged: true,
      previewLimit: 3,
    }),
  );
  for (const index of [0, 1, 2, 3, 4]) expect(full).toContain(`Admitted review ${index}`);
  expect(full).toContain('data-slot="community-next"');
});
