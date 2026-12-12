import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Item } from '../src/features/pages/overview';
import { ExactEditionLink, isExactEdition } from '../src/features/pages/cover-list';
import { literaryFixture } from '../src/kernel/fake/catalogue-literary-profile';
import {
  literaryAuthorityKey,
  literaryWorkIdentity,
  literaryReaderRetired,
} from '../src/features/catalogue/literary-reader/model';
import { LiteraryReader } from '../src/features/catalogue/literary-reader/view';
import { listView } from '../src/features/pages/views';

test('literary work identity keeps multilingual names, and only exact editions leave the bounded work window', () => {
  const subject = literaryFixture().publicRead().subject;
  subject.labels = { en: 'The harbour', ja: '港' };
  subject.aliases = { en: ['Harbour stories'] };
  subject.descriptions = { en: 'A novel about a changing port town.' };
  const identity = literaryWorkIdentity(subject, 'en');
  const markup = renderToStaticMarkup(
    createElement(LiteraryReader, {
      identity,
      locale: 'en',
      editionHref: `/en/subjects/${subject.id}/editions`,
      factsHref: `/en/subjects/${subject.id}/details`,
    }),
  );

  expect(identity.id).toBe(subject.id);
  expect(identity.titles).toEqual([
    { language: 'en', text: 'The harbour' },
    { language: 'ja', text: '港' },
  ]);
  expect(markup).toMatch(/<li lang="ja"[^>]*>港<\/li>/);
  expect(markup).toContain('Harbour stories');
  expect(markup).toContain(`href="/en/subjects/${subject.id}/editions"`);
  expect(markup).toContain(`href="/en/subjects/${subject.id}/details"`);
  expect(markup.replace(/<[^>]*>/g, '')).not.toContain(subject.id);
  expect(listView('schema:workExample')).toBe('editions');

  const edition: Item = {
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000910',
    label: { text: 'The harbour, first edition' },
    type: 'bf:Instance',
    notes: [],
    gated: false,
  };
  const work: Item = { ...edition, type: 'schema:Book' };
  expect(isExactEdition(edition)).toBe(true);
  expect(isExactEdition(work)).toBe(false);

  const href = `/en/subjects/${edition.id}/first-edition`;
  const link = renderToStaticMarkup(createElement(ExactEditionLink, { href, children: 'Open exact edition' }));
  expect(link).toContain(`href="${href}"`);
  expect(link).toContain('target="_blank"');
  expect(link).toContain('rel="noopener noreferrer"');
});

test('authority and locale changes retire the same reader source; a replacement source starts fresh', () => {
  const source = {};
  const captured = {
    source,
    subject: 'work-a',
    locale: 'en',
    context: null,
    authority: literaryAuthorityKey({ state: 'signed-out', csrfToken: null }),
  };

  expect(
    literaryReaderRetired(captured, {
      ...captured,
      authority: literaryAuthorityKey({ state: 'signed-in', subject: 'account-a', csrfToken: 'next' }),
    }),
  ).toBe(true);
  expect(literaryReaderRetired(captured, { ...captured, locale: 'ja' })).toBe(true);
  expect(literaryReaderRetired(captured, { ...captured, context: 'realm-a' })).toBe(true);
  expect(literaryReaderRetired(captured, { ...captured, source: {} })).toBe(false);
});

test('literary overview composition keeps identity and reading while detailed lists render exactly once', async () => {
  const { bookOverviewDocument, isBookOverview, literaryDetailDocument } =
    await import('../src/features/pages/book-overview');
  const document = {
    root: { props: {} },
    content: [
      { type: 'SubjectHeader', props: { id: 'header' } },
      { type: 'Summary', props: { id: 'summary' } },
      { type: 'Statements', props: { id: 'facts' } },
      { type: 'SubjectList', props: { id: 'members', property: 'wdt:P179' } },
      { type: 'SubjectList', props: { id: 'editions', property: 'schema:exampleOfWork' } },
      { type: 'ReviewList', props: { id: 'reviews' } },
    ],
  };
  for (const type of ['schema:Book', 'schema:BookSeries', 'bf:Instance']) {
    expect(isBookOverview(type, 'overview', false, true)).toBe(true);
    expect(isBookOverview(type, 'editions', false, true)).toBe(false);
    expect(isBookOverview(type, 'overview', true, true)).toBe(false);
  }
  expect(bookOverviewDocument(document).content.map(({ props }) => props.id)).toEqual([
    'header',
    'summary',
    'facts',
    'reviews',
  ]);
  expect(
    literaryDetailDocument(document, new Set(['members', 'editions'])).content.map(({ props }) => props.id),
  ).toEqual(['header', 'summary', 'facts', 'reviews']);
  expect(document.content).toHaveLength(6);
});

test('long descriptions and alternate names expand without hiding the current identity or discarding text', () => {
  const work = literaryFixture().publicRead().subject;
  const longDescription = 'A harbour town changes through the eyes of its readers. '.repeat(12);
  work.labels = { en: 'The harbour', ja: '港' };
  work.aliases = { en: ['Harbour stories'] };
  work.descriptions = { en: longDescription, ja: '港の物語。' };
  const markup = renderToStaticMarkup(
    createElement(LiteraryReader, { identity: literaryWorkIdentity(work, 'en'), locale: 'en' }),
  );
  expect(markup).toContain('Read more');
  expect(markup).toContain('Show less');
  expect(markup).toContain(longDescription.trim());
  expect(markup).toContain('港の物語。');
  expect(markup).toContain('Harbour stories');
  expect(markup).not.toContain('<select');
});
