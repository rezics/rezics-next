import { expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { DiscoveryResults, discoveryAccountHref } from '../src/search/discovery-results';
import type { DiscoveryPage } from '../src/search/discovery';
import { subjectHref } from '../src/subject/subject-href';

type AccountHit = Extract<DiscoveryPage['hits'][number], { summary: { kind: 'account' } }>;

function mixedPage(): DiscoveryPage {
  return {
    ...discoveryExample,
    hits: discoveryExample.hits.filter((hit) => hit.summary.kind === 'account' || hit.key.kind === 'schema:Book'),
  };
}

function rendered(page: DiscoveryPage) {
  const html = renderToStaticMarkup(
    createElement(DiscoveryResults, { state: { status: 'ready', page }, locale: 'en' }),
  );
  const window = new Window();
  return new window.DOMParser().parseFromString(html, 'text/html');
}

test('mixed discovery composes account ContentItems with catalogue rows and preserves native destinations', () => {
  const page = mixedPage();
  const accountHits = page.hits.filter((hit): hit is AccountHit => hit.summary.kind === 'account');
  const account = accountHits.find((hit) => hit.summary.value.handle === 'mira');
  const handleless = accountHits.find((hit) => hit.summary.value.handle === null);
  if (!account || !handleless) throw new Error('Expected linked and handleless Account results.');
  const personId = discoveryExample.hits[0]!.key.id;
  const book = page.hits.find((hit) => hit.key.kind === 'schema:Book');
  if (!book || book.summary.kind !== 'subject') throw new Error('Expected a catalogue result.');
  const document = rendered(page);
  const rows = [...document.querySelectorAll('[data-slot="discovery-results"] > li')];
  expect(rows).toHaveLength(3);

  const accountRow = rows[0]!.querySelector(`[data-discovery-account="${account.key.id}"]`);
  const handlelessRow = rows[1]!.querySelector(`[data-discovery-account="${handleless.key.id}"]`);
  expect(accountRow).not.toBeNull();
  expect(handlelessRow).not.toBeNull();

  const heading = accountRow!.querySelector('h2[data-content-item-slot="title"]');
  expect(heading?.textContent).toBe('Mira');
  const links = accountRow!.querySelectorAll('a');
  expect(links).toHaveLength(2);
  expect(links[0]?.getAttribute('href')).toBe('/en/@mira');
  expect(links[0]?.getAttribute('aria-labelledby')).toBe(heading?.id);
  expect(links[1]?.getAttribute('href')).toBe(`/en/subjects/${personId}/mira`);
  expect(links[1]?.closest('[data-content-item-slot="metadata"]')).not.toBeNull();
  expect(accountRow!.querySelector('[data-content-item-slot="visual"] [data-slot="cover"]')).not.toBeNull();

  expect(handlelessRow!.querySelector('h2')?.textContent).toBe('Mira Reading Room');
  expect(handlelessRow!.querySelector('a')).toBeNull();
  expect(rows[2]!.querySelector('a')?.getAttribute('href')).toBe(
    subjectHref({ id: book.key.id, label: 'Mira’s Atlas' }, 'en').href,
  );
});

test('an invalid current account handle leaves a plain account heading and keeps verified Subject navigation separate', () => {
  const page = mixedPage();
  const account = page.hits.find(
    (hit): hit is AccountHit => hit.summary.kind === 'account' && hit.summary.value.handle === 'mira',
  );
  if (!account) throw new Error('Expected the linked Account discovery hit.');
  const invalidAccount = {
    ...account,
    summary: { ...account.summary, value: { ...account.summary.value, handle: 'mira / invalid' } },
  };
  const invalidPage: DiscoveryPage = {
    ...page,
    hits: page.hits.map((hit) => (hit.key.id === account.key.id ? invalidAccount : hit)),
  };
  expect(discoveryAccountHref(invalidAccount.summary.value, 'en')).toBeUndefined();

  const invalidRow = rendered(invalidPage).querySelector(`[data-discovery-account="${account.key.id}"]`);
  expect(invalidRow?.querySelector('h2')?.textContent).toBe('Mira');
  expect(invalidRow?.querySelector('a[href^="/en/@"]')).toBeNull();
  expect(invalidRow?.querySelector('a')?.getAttribute('href')).toBe(
    '/en/subjects/00000000-0000-4000-8000-000000000811/mira',
  );
});
