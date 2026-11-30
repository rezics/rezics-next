import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ContentSectionTitleLink } from '../src/components/content-section.tsx';

test('a section title is a named heading with a native link to the supplied destination', () => {
  const href = '/fr/zones/books?list=new';
  const html = renderToStaticMarkup(
    <ContentSectionTitleLink href={href} id="new-books" lang="fr">
      Nouveautés
    </ContentSectionTitleLink>,
  );

  expect(html).toMatch(/^<h2\b[^>]*><a\b[^>]*>Nouveautés<\/a><\/h2>$/u);
  expect(html).toContain(`href="${href}"`);
  expect(html).toContain('id="new-books"');
  expect(html).toContain('lang="fr"');
  const nested = renderToStaticMarkup(
    <ContentSectionTitleLink href={href} level={3}>
      Nouveautés
    </ContentSectionTitleLink>,
  );
  expect(nested).toMatch(/^<h3\b[^>]*><a\b[^>]*>Nouveautés<\/a><\/h3>$/u);
});
