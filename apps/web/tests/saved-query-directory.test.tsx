import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { savedQueryCollection as collection } from './factories/collections';
import { SavedQueryDirectory } from '../src/library/saved-query-directory';
import { savedQueryRuleReturn } from '../src/library/saved-query-results';
import { m } from '../src/paraglide/messages.js';

function directory(props: Partial<Parameters<typeof SavedQueryDirectory>[0]> = {}) {
  return renderToStaticMarkup(
    <SavedQueryDirectory
      collections={[]}
      capability="available"
      viewerId="alice"
      canEditRules
      currentHref="/en/library/collections?layout=rows"
      {...props}
    />,
  );
}

test.each(['rows', 'previews'] as const)(
  'links only current-owner saved queries back to the %s window, without a second pager',
  (layout) => {
    const currentHref = `/en/library/collections?cursor=previous%2B%2F%3D%3D&layout=${layout}`;
    const html = directory({
      currentHref,
      collections: [
        collection('saved/query'),
        collection('other-owner', { curatorAccountId: 'bob' }),
        collection('state-view', { builtinKind: 'state' }),
        collection('curated', { membershipKind: 'curated' }),
      ],
    });
    expect(html).toContain('Saved queries');
    expect(html).toContain('data-collection-row="saved/query"');
    expect(html).not.toContain('data-collection-visibility=');
    expect(html).not.toContain('data-collection-member-count=');
    expect(html).not.toContain(m.library_collection_open());
    expect(html).not.toContain(m.library_collection_more());
    const resultLink = `href="/en/collections/saved%2Fquery?returnTo=${encodeURIComponent(currentHref)}"`;
    expect(html.split(resultLink)).toHaveLength(2);
    const editHref = [...html.matchAll(/href="([^"]+)"/g)]
      .map((match) => match[1])
      .find((href) => href.includes('/rule?returnTo='));
    expect(editHref).toBeDefined();
    const resultAddress = new URL(editHref!, 'https://rezics.invalid').searchParams.get('returnTo');
    const expectedResultAddress = `/en/collections/saved%2Fquery?returnTo=${encodeURIComponent(currentHref)}`;
    expect(resultAddress).toBe(expectedResultAddress);
    expect(savedQueryRuleReturn(resultAddress!, 'saved/query', 'en')).toBe(expectedResultAddress);
    expect(html).not.toContain('other-owner');
    expect(html).not.toContain('state-view');
    expect(html).not.toContain('curated');
    expect(html).not.toContain('931');
    expect(html).not.toContain('2025-01-02');
  },
);

test('duplicate titles retain their own inspectable identities and never inherit a foreign return address', () => {
  const html = directory({
    canEditRules: false,
    currentHref: 'https://elsewhere.test/en/library/collections?cursor=private',
    collections: ['first', 'second'].map((id) => ({ ...collection(id), title: 'Weekend reading' })),
  });
  expect(html).toContain('<code');
  for (const id of ['first', 'second']) {
    expect(html).toContain(`>${id}</code>`);
    expect(html).toContain(`href="/en/collections/${id}?returnTo=%2Fen%2Flibrary%2Fcollections"`);
  }
  expect(html).not.toContain('elsewhere.test');
  expect(html).not.toContain('cursor%3Dprivate');
  expect(html).not.toContain(m.library_rule_edit());
});

test('an empty admitted inventory is empty; unknown, denied and unavailable admission remain distinct', () => {
  expect(directory({ capability: 'available' })).toContain(m.library_saved_queries_empty_page());
  expect(directory({ capability: 'unknown' })).toContain('data-capability="unknown"');
  expect(directory({ capability: 'denied' })).toContain('data-capability="denied"');
  const html = directory({ capability: 'unavailable' });
  expect(html).toContain(m.library_saved_queries_unavailable());
  expect(html).not.toContain(m.library_saved_queries_empty_page());
  expect(html).toContain('href="/en/library/collections?layout=rows"');
  expect(html).not.toContain(m.library_collection_more());
});
