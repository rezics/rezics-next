import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { ShelfList, ShelfListRow } from '@rezics/ui/shelf-list';

const cover = { subject: { id: 'book', title: 'Book', types: ['schema:Book'] }, cover: null, src: () => '' };
const labels = { select: 'Select book', menu: 'More actions' };

test('a list row has no divider or border at rest and shows its rounded overlay only on hover with a fine pointer, on keyboard focus inside it and while pressed', () => {
  const html = renderToStaticMarkup(
    createElement(ListRow, {
      children: createElement(ListRowLink, { href: '/book', children: 'Book' }),
    }),
  );
  expect(html).toContain('list-row-overlay');
  const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const overlay = styles.match(/@utility list-row-overlay \{([^}]+)\}/)?.[1];
  expect(overlay).toContain('before:rounded-xl');
  expect(overlay).toContain('before:bg-foreground/[0.03]');
  expect(overlay).toContain('[@media(hover:hover)_and_(pointer:fine)]:hover:before:opacity-100');
  expect(overlay).toContain('has-[:focus-visible]:before:opacity-100');
  expect(overlay).toContain('active:before:opacity-100');
  expect(overlay).toContain('before:-inset-1');
  expect(overlay).toContain('before:opacity-0');
  expect(overlay).toContain('data-[overlay=visible]:before:opacity-100');
  expect(overlay).toContain('motion-reduce:before:transition-none');
  expect(html).not.toContain('divide-y');
  expect(html).not.toMatch(/(?:^|\s)border(?:-|\s|\")/);
});

test('a click anywhere on a row that is not a control follows the row link; its menu, status, stepper, checkbox and other links keep their own target', () => {
  const shelfRow = createElement(ShelfListRow, {
    key: 'book',
    href: '/book',
    cover,
    title: 'Book',
    status: createElement('a', { href: '/status' }, 'Reading'),
    stepper: { onStep: () => {}, decreaseLabel: 'Decrease', increaseLabel: 'Increase' },
    menu: createElement('span', null, 'Remove'),
    labels,
    selectable: true,
    selected: false,
    onSelectedChange: () => {},
  });
  const html = renderToStaticMarkup(
    createElement(ShelfList, {
      children: [
        shelfRow,
        createElement(
          ListRow,
          { key: 'other' },
          createElement(ListRowLink, { href: '/another', children: 'Another item' }),
          createElement(
            ListRowControl,
            null,
            createElement('input', { type: 'checkbox', 'aria-label': 'Select another' }),
            createElement('button', { type: 'button', 'aria-label': 'More actions' }),
            createElement('a', { href: '/other' }, 'Other item'),
          ),
        ),
      ],
    }),
  );
  expect(html).toContain('href="/book"');
  expect(html).toContain('data-slot="list-row-link"');
  expect(html).toContain('absolute inset-1 z-0');
  expect(html.match(/data-slot="list-row-control"/g)?.length).toBeGreaterThanOrEqual(4);
  expect(html).toContain('href="/status"');
  expect(html).toContain('href="/other"');
  expect(html).toContain('aria-label="Select book"');
  expect(html).toContain('aria-label="Decrease"');
  expect(html).toContain('aria-label="Increase"');
  expect(html).toContain('aria-label="More actions"');
  expect(html).toContain('>Reading</a>');
});

test("a shelf list row's vertical cover is at least 72 px wide on a phone and 96 px from sm up, and the row height follows the cover instead of a fixed height", () => {
  const html = renderToStaticMarkup(
    createElement(ShelfList, {
      children: createElement(ShelfListRow, { href: '/book', cover, title: 'Book', labels }),
    }),
  );
  expect(html).toContain('w-[72px]');
  expect(html).toContain('sm:w-24');
  expect(html).toMatch(/<div\b[^>]*data-slot="cover"[^>]*data-ratio="5:7"[^>]*data-size="fill"/);
  const frame = html.match(/<div\b[^>]*data-slot="aspect-ratio"[^>]*>/)?.[0];
  expect(frame).toContain(`style="--ratio:${5 / 7}"`);
  expect(frame).toContain('aspect-(--ratio)');
  expect(html.match(/<li\b[^>]*>/)?.[0]).not.toMatch(/(?:^|[\s:"])h-(?:\d|\[)/);
  expect(html).not.toContain('divide-y');
});
