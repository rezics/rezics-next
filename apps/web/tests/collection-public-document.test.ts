import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { loadEditableCollectionPage } from '../src/library/collections/reader/collection-load';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderedDocument } from './support/rendered-document';
import { m } from '../src/paraglide/messages.js';
import { collectionPublicItemList } from '../src/library/collections/reader/collection-public-document';
import { locales } from '../src/paraglide/runtime.js';
import collection from '../src/kernel/recorded/library-collection.json';
import members from '../src/kernel/recorded/library-collection-members.json';

mock.module('cloudflare:workers', () => ({ env: { PUBLIC_ORIGIN: 'https://rezics.com' } }));
const { collectionPageHead } = await import('../src/library/collections/reader/collection-page-head');
const { CollectionExport } = await import('../src/library/collections/reader/collection-export');
const context = { origin: 'https://rezics.com', locale: 'en', path: '/collections/public-list' } as const;

async function publicPage() {
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      expect(request.headers.has('authorization')).toBe(false);
      return Response.json(new URL(request.url).pathname.endsWith('/members') ? members : collection);
    },
  });
  const page = await loadEditableCollectionPage(
    client,
    new Request('https://rezics.com/en/collections/public-list'),
    {},
    { id: collection.collection.id },
    'anonymous',
  );
  if ('preparing' in page) throw new Error('Expected a curated page');
  return page;
}

test('one public list describes visible occurrences and each export describes its own contents', async () => {
  const page = await publicPage();
  for (const locale of locales) {
    const localized = { ...context, locale };
    const { scripts } = collectionPageHead(page, localized);
    expect(scripts).toHaveLength(1);
    const head = JSON.parse(scripts[0]!.children);
    const exported = head['@graph'][0].mainEntity;
    expect(exported['@type']).toBe('ItemList');
    expect(exported.itemListElement[0]).toMatchObject({
      '@type': 'ListItem',
      position: 1,
      item: {
        '@id': `https://rezics.com/${locale}/subjects/01a17a3b-6c01-77c8-94fd-810a3ae73369/snow-country`,
        name: 'Snow Country',
      },
    });
    expect(JSON.stringify(exported)).not.toMatch(/curatorAccountId|revision|visibility/);
    const document = renderedDocument(
      renderToStaticMarkup(createElement(CollectionExport, { page, context: localized })),
    );
    const labels = new Map([
      [m.library_collection_export_download({}, { locale }), m.library_collection_export_note({}, { locale })],
      [m.library_collection_export_copy({}, { locale }), m.library_collection_export_note({}, { locale })],
      [m.notes_export_download({}, { locale }) + ' Markdown', m.library_collection_export_markdown_note({}, { locale })],
      [
        m.library_collection_export_markdown_copy({}, { locale }),
        m.library_collection_export_markdown_note({}, { locale }),
      ],
    ]);
    const controls = [...document.querySelectorAll('button')];
    expect(controls).toHaveLength(labels.size);
    for (const control of controls) {
      expect(control.disabled).toBe(false);
      const description = document.getElementById(control.getAttribute('aria-describedby')!);
      expect(description).not.toBeNull();
      expect(description!.textContent).toBe(labels.get(control.textContent!));
    }
    expect(document.querySelector('[role="status"]')).not.toBeNull();
  }
});

test('missing evidence, owner/private, unlisted, filtered, later, pending and dynamic payloads fail closed', async () => {
  const page = await publicPage();
  const missing = (
    key: 'memberState' | 'publicExport' | 'firstPage' | 'next' | 'disclosedVisibility' | 'visibility',
  ) => {
    const copy = { ...page } as Partial<typeof page>;
    delete copy[key];
    return { ...copy, id: page.id, members: page.members };
  };
  const variants = [
    ...(['memberState', 'publicExport', 'firstPage', 'next', 'disclosedVisibility', 'visibility'] as const).map(
      missing,
    ),
    { ...page, visibility: 'public' as const },
    { ...page, visibility: 'private' as const },
    { ...page, disclosedVisibility: 'unlisted' as const },
    { ...page, publicExport: false, memberCount: null },
    { ...page, publicExport: false, members: [] },
    { ...page, firstPage: false },
    { ...page, next: 'next-page' },
    { ...page, cursor: 'later-page' },
    { ...page, memberState: 'preparing' as const },
    { ...page, memberState: 'unavailable' as const },
    { ...page, filterActive: true },
    { ...page, filter: { and: [] } },
    { ...page, filterIgnored: ['ignored'] },
    { ...page, filterStatus: 'unsupported' as const },
    { ...page, filterStatus: 'preparing' as const },
    { ...page, filterStatus: 'failed' as const },
    { ...page, preparing: false },
  ];
  for (const variant of variants) {
    expect(renderToStaticMarkup(createElement(CollectionExport, { page: variant, context }))).toBe('');
    const headPage = { ...variant, title: page.title, description: page.description, curator: page.curator };
    expect(JSON.stringify(collectionPageHead(headPage, context).scripts)).not.toContain('ItemList');
  }
  expect(renderToStaticMarkup(createElement(CollectionExport, { page, context, laterPage: true }))).toBe('');
  expect(collectionPublicItemList(page, context, true)).toBeNull();
  // An unknown native total supplies no completeness evidence; an explicit certificate still suffices.
  const unknownCount = { ...page, memberCount: null };
  expect(collectionPublicItemList(unknownCount, context)?.numberOfItems).toBe(4);
  expect(collectionPublicItemList({ ...page, members: [] }, context)?.numberOfItems).toBe(0);
});

test('visible occurrences keep their positions and public notes without disclosing hidden entries, IDs or native totals', async () => {
  const page = await publicPage();
  const safe = { ...page.members[0]!, note: 'Visible note' };
  const payload = {
    ...page,
    memberCount: 987654,
    curatorAccountId: 'private-account',
    source: 'private-source',
    transaction: 'private-transaction',
    pins: ['private-pin'],
    members: [safe, { ...safe, id: 'hidden-occurrence', subject: null, note: 'hidden-note' }, safe],
  };
  const exported = collectionPublicItemList(payload, context)!;
  expect(exported.numberOfItems).toBe(2);
  expect(exported.itemListElement).toEqual([
    {
      '@type': 'ListItem',
      position: 1,
      item: {
        '@id': 'https://rezics.com/en/subjects/01a17a3b-6c01-77c8-94fd-810a3ae73369/snow-country',
        name: 'Snow Country',
      },
      description: 'Visible note',
    },
    {
      '@type': 'ListItem',
      position: 3,
      item: {
        '@id': 'https://rezics.com/en/subjects/01a17a3b-6c01-77c8-94fd-810a3ae73369/snow-country',
        name: 'Snow Country',
      },
      description: 'Visible note',
    },
  ]);
  expect(JSON.stringify(exported)).not.toMatch(/987654|private|hidden|identifier|revision|source|transaction|pins/);
  expect(renderToStaticMarkup(createElement(CollectionExport, { page: payload, context }))).toBe('');
});

test('head URLs require a canonical HTTP origin', async () => {
  const page = await publicPage();
  for (const origin of [
    'javascript:alert(1)',
    'https://rezics.com/path',
    'https://user:pass@rezics.com',
    '//evil.test',
  ]) {
    expect(() => collectionPublicItemList(page, { ...context, origin })).toThrow('PUBLIC_ORIGIN');
  }
});
