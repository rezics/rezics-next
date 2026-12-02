import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { BookOverviewAuthor } from '../src/features/pages/book-overview-author';
import { OverviewContext } from '../src/features/pages/overview-context';
import type { OverviewValue } from '../src/features/pages/overview';
import { bookAuthor, bookCoauthor, bookSummary } from '../src/kernel/fixtures/book-showcase';

test('the first author has no replacement when the first credit is withheld', () => {
  const node = 'credit-schema-author';
  const second = bookSummary(bookCoauthor.id);
  const value = {
    locale: 'en',
    reader: { spoilerLevel: 0 },
    relations: {},
    sections: new Map([
      [
        node,
        {
          ok: true,
          read: { kind: 'relations' },
          body: {
            relations: [
              { target: bookAuthor.id, statement: { id: 'first' }, label: '', summary: null },
              { target: bookCoauthor.id, statement: { id: 'second' }, label: bookCoauthor.label, summary: second },
            ],
          },
        },
      ],
    ]),
  } as unknown as OverviewValue;
  expect(
    renderToStaticMarkup(
      <OverviewContext.Provider value={value}>
        <BookOverviewAuthor node={node} />
      </OverviewContext.Provider>,
    ),
  ).toBe('');
});
