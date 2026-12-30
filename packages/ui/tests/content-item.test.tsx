import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ContentItem } from '@rezics/ui/content-item';
import { ShelfListRow } from '@rezics/ui/shelf-list';

test('the row link gets its name from the heading and leaves every supplied control independent', () => {
  const html = renderToStaticMarkup(
    <ContentItem
      title="A translated title"
      titleLang="ja"
      headingLevel={3}
      href="/works/book"
      visual={<button>Open artwork</button>}
      context="Continue reading"
      metadata={<a href="/people/author">A. Author</a>}
      preview={
        <details>
          <NativeDisclosureSummary>Notes</NativeDisclosureSummary>
          <input aria-label="Personal note" />
        </details>
      }
      state={<a href="/status">Episode 3 of 12</a>}
      actions={<button>Continue</button>}
      trailing={<button>More actions</button>}
    />,
  );
  const heading = html.match(/<h3\b[^>]*>A translated title<\/h3>/)?.[0];
  expect(heading).toContain('lang="ja"');
  const id = heading?.match(/\bid="([^"]+)"/)?.[1];
  expect(id).toBeDefined();
  const links = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(([link]) => link);
  expect(links).toHaveLength(3);
  const primary = links.find((link) => link.includes('href="/works/book"'));
  expect(primary).toContain(`aria-labelledby="${id}"`);
  expect(primary).not.toContain('aria-label=');
  expect(primary!.slice(primary!.indexOf('>') + 1)).not.toMatch(/<(?:a|button|input|summary)\b/);
  expect(html).toContain('href="/people/author"');
  expect(html).toContain('href="/status"');
  expect([...html.matchAll(/data-content-item-slot="([^"]+)"/g)].map(([, slot]) => slot)).toEqual([
    'visual',
    'context',
    'title',
    'metadata',
    'preview',
    'state',
    'actions',
    'trailing',
  ]);
});

test('a supplied summary names just the destination and a blank summary falls back to the heading', () => {
  const title = 'A reply from Momo';
  for (const summary of ['A reply from Momo, unread', '  ']) {
    const html = renderToStaticMarkup(
      <ContentItem title={title} href="/reply" primaryLinkLabel={summary} actions={<button>Mark read</button>} />,
    );
    expect(html).toMatch(/<h2\b[^>]*>A reply from Momo<\/h2>/);
    const primary = html.match(/<a\b[^>]*>/)?.[0];
    if (summary.trim()) {
      expect(primary).toContain(`aria-label="${summary}"`);
      expect(primary).not.toContain('aria-labelledby=');
    } else {
      expect(primary).not.toContain('aria-label=');
      expect(primary).toContain('aria-labelledby=');
    }
    expect(html).toContain('>Mark read</button>');
  }
});

test('plain headings omit link announcements and absent controls leave no slots', () => {
  const html = renderToStaticMarkup(
    <ContentItem
      title="A heading without a destination"
      primaryLinkLabel="A hidden announcement"
      headingLevel={4}
      context="No destination is available"
      visual={false}
      state={false}
      actions={false}
      trailing={false}
    />,
  );
  expect(html).toMatch(/<h4\b[^>]*>A heading without a destination<\/h4>/);
  expect(html).toContain('No destination is available');
  expect(html).not.toContain('A hidden announcement');
  expect(html).not.toMatch(/<a\b|data-content-item-slot="(?:visual|state|actions|trailing)"/);

  for (const absentState of [{}, { status: false, date: false }]) {
    const shelf = renderToStaticMarkup(
      <ShelfListRow
        title="Plain work"
        href="/works/plain"
        cover={{ subject: { id: 'plain', title: 'Plain work', types: [] }, cover: null, src: () => '' }}
        labels={{ select: 'Select', menu: 'More' }}
        {...absentState}
      />,
    );
    expect(shelf).not.toContain('data-content-item-slot="state"');
  }
});
