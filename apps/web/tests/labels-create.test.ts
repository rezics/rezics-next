import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LabelShelfPageData } from '../src/library/shelf/label-shelf-read';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { LabelShelfPage } = await import('../src/library/shelf/entries-page');

test('a genuinely empty label shelf has one empty message and keeps its name and library navigation', () => {
  const page: LabelShelfPageData = {
    state: 'loaded',
    label: { id: '0192f3a0-6c1e-7b2a-9d4e-000000000832', name: 'Empty label', revision: 1 },
    entries: [],
    next: null,
    csrfToken: null,
  };
  for (const layout of ['grid', 'list', 'table'] as const) {
    const html = renderToStaticMarkup(
      createElement(LabelShelfPage, { page, locale: 'en', display: { layout, size: 'm' } }),
    );
    expect(html.split(m.library_label_shelf_empty())).toHaveLength(2);
    expect(html).toContain('role="status"');
    expect(html).toContain('data-slot="empty-state"');
    expect(html).toContain('Empty label');
    expect(html).toContain(`aria-label="${m.library_shelf_filters()}"`);
    expect(html).toContain('href="/en/library');
    expect(html).not.toContain('aria-label="Layout"');
    expect(html).not.toContain('data-slot="cover-card"');
    expect(html).not.toContain('data-slot="tombstone"');
  }
});

test('preparation, denied, unavailable, closed and signed-out shelves never render a source-empty state', () => {
  for (const state of ['preparing', 'denied', 'unavailable', 'closed', 'signed-out'] as const) {
    const html = renderToStaticMarkup(
      createElement(LabelShelfPage, { page: { state }, locale: 'en', display: { layout: 'grid', size: 'm' } }),
    );
    expect(html).not.toContain(m.library_label_shelf_empty());
    expect(html).not.toContain('data-slot="empty-state"');
  }
});
