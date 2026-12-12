import { afterAll, expect, test } from 'bun:test';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createSubjectViewRecovery, SubjectViewError } from '../src/subject/view-error';
import { deLocalizeUrl, getLocale, locales, localizeUrl, setLocale, type Locale } from '../src/paraglide/runtime.js';
import { renderedDocument } from './support/rendered-document';
import { m } from '../src/paraglide/messages.js';

const originalLocale = getLocale();
afterAll(() => setLocale(originalLocale, { reload: false }));

async function render(entry: string, message = 'unavailable', visitLocale?: Locale) {
  const root = createRootRoute({
    component: () => createElement(SubjectViewError, { error: new Error(message), reset: () => {} }),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: [entry] }),
    ...(visitLocale
      ? {
          rewrite: {
            input: ({ url }) => deLocalizeUrl(url).href,
            output: ({ url }) => localizeUrl(url, { locale: visitLocale }).href,
          },
        }
      : {}),
  });
  await router.load();
  return { document: renderedDocument(renderToString(createElement(RouterProvider, { router }))), router };
}

test('shared subject recovery actions remain distinct accessible controls while preserving exact retry and restart destinations', async () => {
  setLocale('en', { reload: false });
  const entry =
    '/en/subjects/example/%E6%9C%AC%20%26%20book/relations?cursor=refused%2Bcursor&realm=reading&node=related&context=review%2Fnotes#selection';
  const { document, router } = await render(entry);
  const article = document.querySelector('article')!;
  const button = article.querySelector('button')!;
  const link = article.querySelector('a')!;
  expect(button.type).toBe('button');
  expect(button.textContent).toBe(m.subject_view_retry());
  expect(link.textContent).toBe(m.subject_view_restart());
  expect(article.querySelector('button a, a button')).toBeNull();
  expect(article.getAttribute('aria-labelledby')).toBe(article.querySelector('h1')?.id);
  expect(document.querySelector('main')).toBeNull();
  const href = link.getAttribute('href');
  expect(href).toBe(
    '/en/subjects/example/%E6%9C%AC%20%26%20book/relations?realm=reading&node=related&context=review%2Fnotes#selection',
  );
  expect(router.state.location.href).toBe(entry);
});

test('restart also preserves repeated query values and works without a cursor or remaining query', async () => {
  for (const entry of [
    '/en/subjects/example/book/relations?tag=one&cursor=old&tag=two&context=notes',
    '/en/subjects/example/book/relations?realm=reading',
    '/en/subjects/example/book/relations?cursor=old',
  ]) {
    const { document, router } = await render(entry);
    const href = document.querySelector('article a')?.getAttribute('href');
    const destination = new URL(href!, 'https://rezics.test');
    const original = new URL(entry, 'https://rezics.test');
    expect(destination.pathname).toBe(original.pathname);
    expect(destination.searchParams.has('cursor')).toBe(false);
    original.searchParams.delete('cursor');
    // Compare parsed values because the router owns query serialization.
    expect(router.options.parseSearch!(destination.search)).toEqual(router.options.parseSearch!(original.search));
  }
});

test('all eight public visit locales name recovery after route rewriting even when the ambient locale differs', async () => {
  setLocale('en', { reload: false });
  for (const locale of locales) {
    const href = `/${locale}/subjects/example/book/relations`;
    const { document: unavailable, router } = await render(href, 'private upstream cause', locale);
    const { document: dependency } = await render(href, 'dependency_unavailable', locale);
    expect(router.state.location.pathname).toBe('/subjects/example/book/relations');
    expect(router.state.location.publicHref).toBe(href);
    for (const document of [unavailable, dependency]) {
      expect(document.querySelector('h1')?.textContent).toBe(m.subject_view_unavailable({}, { locale }));
      expect(document.querySelector('button')?.textContent).toBe(m.subject_view_retry({}, { locale }));
      expect(document.querySelector('a')?.textContent).toBe(m.subject_view_restart({}, { locale }));
      expect(document.body.innerHTML).not.toContain('private upstream cause');
      expect(document.body.innerHTML).not.toContain('dependency_unavailable');
    }
  }
});

test('retry invalidates failed view data, coalesces clicks, and stays available after another failure', async () => {
  let reads = 0;
  const root = createRootRoute();
  const view = createRoute({
    getParentRoute: () => root,
    path: '/subjects/$subjectId/$view',
    loader: async () => (++reads < 3 ? Promise.reject(new Error('private cause')) : 'fresh page'),
  });
  const router = createRouter({
    routeTree: root.addChildren([view]),
    history: createMemoryHistory({ initialEntries: ['/subjects/book/relations?cursor=failed'] }),
  });
  await router.load().catch(() => {});
  const recover = createSubjectViewRecovery();
  const visit = router.state.location;
  let resets = 0;
  const first = recover(router, visit, () => resets++);
  expect(recover(router, { ...visit, state: { ...visit.state } }, () => resets++)).toBe(first);
  await first.catch(() => {});
  expect([reads, resets]).toEqual([2, 0]);
  const current = router.state.location;
  await recover(router, { ...current, state: { ...current.state } }, () => resets++);
  expect([reads, router.state.matches.at(-1)?.loaderData, resets]).toEqual([3, 'fresh page', 1]);
});

test('a completed recovery cannot reset another history entry at the same subject address', async () => {
  const state = {
    location: { href: '/en/subjects/book/relations?cursor=first', state: { __TSR_key: 'first-visit' } },
    matches: [{ status: 'success' }],
  };
  let finish!: () => void;
  let resets = 0;
  const router = { state, invalidate: () => new Promise<void>((resolve) => (finish = resolve)) };
  const visit = state.location;
  const pending = createSubjectViewRecovery()(router, visit, () => resets++);
  await Promise.resolve();
  state.location = { ...visit, state: { __TSR_key: 'second-visit' } };
  finish();
  await pending;
  expect(resets).toBe(0);
});
