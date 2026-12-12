import { expect, test } from 'bun:test';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Cover, placeholderColors } from '@rezics/ui/cover';
import { CoverCard, CoverGrid, CoverRow, type CoverCardProps } from '@rezics/ui/cover-card';

const subject = { id: 'book', title: 'A book', types: ['schema:Book'], byline: 'A. Author' };
const cover = { subject, cover: null, src: () => '' };
const card = (props: Partial<CoverCardProps> = {}) =>
  createElement(CoverCard, { href: '/book', title: subject.title, cover, ...props });

test('the same work keeps its titled placeholder and colour in a tile, rail and standalone frame', () => {
  const bare = createElement(Cover, { ...cover, size: 'md' });
  const rail = createElement(CoverRow, { ratio: '2:3', label: 'Continue', children: card() });
  for (const view of [bare, rail, card()]) {
    const html = renderToStaticMarkup(view);
    expect(html).toContain(`background-color:${placeholderColors(subject).background}`);
    expect(html).toContain('data-slot="cover-placeholder-title"');
    expect(html).toContain('A. Author');
    expect(html).not.toContain('data-slot="cover-card-actions-row"');
    expect(html).not.toContain('data-slot="cover-card-status"');
  }
});

test('only an unknown Type inherits the grid or rail ratio', () => {
  const unknown = { id: 'unknown', title: 'Unknown', types: ['type:NotReleased'] };
  const other = () => card({ title: unknown.title, cover: { ...cover, subject: unknown } });
  const grid = renderToStaticMarkup(
    createElement(CoverGrid, { ratio: '1:1', children: createElement(Fragment, null, card(), other()) }),
  );
  const row = renderToStaticMarkup(createElement(CoverRow, { ratio: '2:3', label: 'Continue', children: other() }));
  expect([...grid.matchAll(/data-ratio="([^"]+)"/gu)].map((match) => match[1])).toEqual(['5:7', '1:1']);
  expect(row).toContain('data-ratio="2:3"');
});

test('card metadata and progress replace their fallbacks without losing a supplied status or badge', () => {
  for (const value of [0, 0.42, 1, null]) {
    const label = value === null ? 'Chapter 5' : `${value * 100}%`;
    const tile = card({
      secondary: 'Fallback author',
      meta: createElement('a', { href: '/people/author' }, 'Writer'),
      status: { label: 'Reading' },
      badge: '2 new',
      state: 'Fallback state',
      progress: { value, label },
    });
    const html = renderToStaticMarkup(
      value === null
        ? createElement(CoverRow, { ratio: '2:3', label: 'Continue', children: tile })
        : createElement(CoverGrid, { ratio: '2:3', density: 'small', children: tile }),
    );
    expect(html).not.toContain('Fallback');
    expect(html).toContain('2 new');
    expect(html).toContain('href="/people/author"');
    expect(html.match(/>Reading</g)).toHaveLength(1);
    expect(html.match(/data-slot="progress-row"/g)).toHaveLength(1);
    const order = ['title', 'secondary', 'status', 'state'].map((slot) =>
      html.indexOf(`data-slot="cover-card-${slot}"`),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((left, right) => left - right));
    expect(html).toContain(`>${label}</span>`);
    if (value === null) {
      expect(html).not.toContain('role="progressbar"');
    } else {
      const bars = html.match(/<div\b[^>]*role="progressbar"[^>]*>/g);
      expect(bars).toHaveLength(1);
      expect(bars![0]).toContain(`aria-valuenow="${value * 100}"`);
      expect(bars![0]).toContain(`aria-label="${label}"`);
    }
  }
});
