import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SidebarInset } from '@rezics/ui/shadcn/sidebar';
import { m } from '../src/paraglide/messages.js';
import { PendingPage } from '../src/shell/pending';

function loadingRegion(markup: string): string | undefined {
  return /<section\b[^>]*\brole="region"[^>]*>/.exec(markup)?.[0];
}

test('router pending content keeps the AppShell main and a named busy region, with an accessible standalone render', () => {
  const shellMarkup = renderToStaticMarkup(createElement(SidebarInset, null, createElement(PendingPage)));
  expect(shellMarkup.match(/<main\b/g) ?? []).toHaveLength(1);
  const shellRegion = loadingRegion(shellMarkup);
  expect(shellRegion).toContain('aria-busy="true"');
  expect(shellRegion).toContain(`aria-label="${m.route_loading_page()}"`);

  const standaloneMarkup = renderToStaticMarkup(createElement(PendingPage));
  const standaloneRegion = loadingRegion(standaloneMarkup);
  expect(standaloneRegion).toContain('aria-busy="true"');
  expect(standaloneRegion).toContain(`aria-label="${m.route_loading_page()}"`);
  expect(standaloneMarkup).toContain('motion-reduce:animate-none');
});
