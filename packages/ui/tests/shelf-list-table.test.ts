import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ShelfList, ShelfListRow } from '@rezics/ui/shelf-list';
import { ShelfTable, defaultShelfColumns } from '@rezics/ui/shelf-table';
import { ShelfTabs } from '@rezics/ui/shelf-toolbar';
import { RelativeTime } from '@rezics/ui/relative-time';

const cover = { subject: { id: 'book', title: 'Book', types: ['schema:Book'] }, cover: null, src: () => '' };
const labels = { select: 'Select Book', menu: 'More', decrease: 'Decrease', increase: 'Increase' };
const columns = defaultShelfColumns.map((column) => ({ ...column, label: column.id }));

test('a filtered shelf with zero matches stays distinct from a total count of zero', () => {
  const html = renderToStaticMarkup(
    createElement(ShelfTabs, {
      tabs: [
        { value: 'active', label: 'Reading', shown: 0, count: 10, href: '/library?status=active' },
        { value: 'done', label: 'Finished', count: 0, href: '/library?status=done' },
      ],
      value: 'active',
      onValueChange() {},
    }),
  );
  const [active, done] = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
  expect(active).toContain('aria-current="page"');
  expect(active).toContain('href="/library?status=active"');
  expect(active).toContain('0 / 10');
  expect(done).not.toContain('aria-current');
  expect(done).toContain('href="/library?status=done"');
  expect(done).toContain('>0</span>');
});

test('ShelfListRow keeps one responsive state control and supplied metadata for known and unknown progress', () => {
  const html = renderToStaticMarkup(
    createElement(
      ShelfList,
      null,
      createElement(ShelfListRow, {
        href: '/book/unknown',
        title: 'Unknown progress book',
        cover,
        meta: createElement('a', { href: '/people/author' }, 'A. Author'),
        status: 'Reading',
        statusMenuEntries: [{ type: 'item', label: 'Mark complete', onSelect: () => {} }],
        progress: { value: null, label: 'Position unavailable' },
        stepper: { onStep: () => {}, decreaseLabel: 'Decrease', increaseLabel: 'Increase' },
        date: 'Today',
        menuEntries: [{ type: 'item', label: 'Remove', onSelect: () => {} }],
        labels,
        selectable: true,
        selected: true,
      }),
      createElement(ShelfListRow, {
        href: '/book/known',
        title: 'Known progress book',
        cover,
        meta: 'Studio edition',
        status: 'Planned',
        progress: { value: 0.5, label: 'Ep 6/12' },
        stepper: { onStep: () => {}, decreaseLabel: 'Decrease', increaseLabel: 'Increase' },
        date: 'Yesterday',
        labels,
      }),
    ),
  );
  const rows = [...html.matchAll(/<li\b[^>]*data-slot="list-row"[\s\S]*?<\/li>/gu)].map(([row]) => row!);
  expect(rows).toHaveLength(2);
  const [unknown, known] = rows;
  for (const row of rows) {
    for (const part of ['state', 'status', 'progress', 'stepper', 'date']) {
      expect(row.split(`data-slot="shelf-list-row-${part}"`)).toHaveLength(2);
    }
    expect(row.match(/aria-label="Decrease"/g)).toHaveLength(1);
    expect(row.match(/aria-label="Increase"/g)).toHaveLength(1);
  }
  expect(unknown).toContain('aria-label="More"');
  expect(unknown).toContain('aria-label="Select Book"');
  expect(unknown).toContain('href="/people/author"');
  expect(unknown).toContain('A. Author');
  expect(unknown).toContain('Position unavailable');
  expect(unknown).not.toContain('role="progressbar"');
  expect(unknown.match(/Today/g)).toHaveLength(1);
  expect(unknown).toContain('aria-checked="true"');
  expect(known).toContain('Studio edition');
  expect(known).toContain('Ep 6/12');
  expect(known.match(/role="progressbar"/g)).toHaveLength(1);
  expect(known.match(/Yesterday/g)).toHaveLength(1);
});

test('table renders visible columns, sticky sortable header and caller supplied editors', () => {
  const html = renderToStaticMarkup(
    createElement(ShelfTable, {
      columns,
      rows: [
        {
          id: 'book',
          href: '/book',
          title: 'Book',
          cover,
          titleContext: createElement('a', { href: '/edition' }, 'First edition'),
          creator: 'Hidden creator',
          status: createElement('button', null, 'Reading'),
          progress: createElement('button', null, 'Ep 3/6'),
          rating: createElement('button', null, 'Rate'),
          selectable: true,
          selected: true,
          onSelectedChange: () => {},
          selectLabel: 'Select Book',
        },
      ],
      sort: { field: 'title', direction: 'asc' },
      onSort: () => {},
    }),
  );
  expect(html).toMatch(/<thead\b[^>]*\bsticky\b/);
  expect(html).toContain('aria-sort="ascending"');
  expect(html).toContain('aria-checked="true"');
  expect(html).toContain('aria-label="Select Book"');
  expect(html).toMatch(/<a\b[^>]*href="\/book"[^>]*>Book<\/a>/);
  expect(html).toContain('<a href="/edition">First edition</a>');
  expect(html).not.toContain('Hidden creator');
  expect(html).not.toContain('>creator</');
  for (const label of ['Reading', 'Ep 3/6', 'Rate']) expect(html).toContain(`<button>${label}</button>`);
});

test('shelf timestamps use elapsed time across midnight and preserve a comparable older date', () => {
  const now = new Date('2026-10-27T12:00:00Z');
  const render = (value: string) =>
    renderToStaticMarkup(createElement(RelativeTime, { value, now, locale: 'en-US', timeZone: 'UTC' }));
  expect(render('2026-10-27T00:00:00Z')).toContain('>12h</time>');
  expect(render('2026-10-26T00:00:00Z')).toContain('>1d</time>');
  expect(render('2026-10-21T00:00:00Z')).toContain('>6d</time>');
  expect(render('2026-10-26T23:55:00Z')).toContain('>12h</time>');
  expect(render('2026-10-27T13:00:00Z')).toContain('10/27/26');
  expect(render('invalid')).toBe('');
  const older = render('2026-10-20T00:00:00Z');
  expect(older).toContain('10/20/26');
  expect(older).toContain('dateTime="2026-10-20T00:00:00.000Z"');
  expect(older).toContain('title=');
});
