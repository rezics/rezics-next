import { expect, test } from 'bun:test';
import { createRequire } from 'node:module';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { createKernelClient } from '@rezics/client';
import realmRecording from '../src/kernel/recorded/board-realm-realm.json';
import { m } from '../src/paraglide/messages.js';
import { deLocalizeUrl, getLocale, localizeUrl, setLocale } from '../src/paraglide/runtime.js';
import { readThreadPublicationContext } from '../src/threads/thread-page';
import { PublicationContext } from '../src/threads/thread-context';

const require = createRequire(import.meta.url);
const { Window } = await import(createRequire(require.resolve('@puckeditor/core')).resolve('happy-dom'));
type Props = ComponentProps<typeof PublicationContext>;
const realm = { id: realmRecording.realm.realmId, title: realmRecording.realm.title };
const signal = new AbortController().signal;

// Public router and SSR APIs; no Link mock, private rendering channel or cache injection.
async function render(props: Props, direction: 'ltr' | 'rtl' = 'ltr') {
  const root = createRootRoute({
    component: () => createElement('main', { dir: direction }, createElement(PublicationContext, props)),
  });
  const realms = createRoute({ getParentRoute: () => root, path: '/realms/$id', component: () => null });
  const discussions = createRoute({ getParentRoute: () => root, path: '/discussions', component: () => null });
  const router = createRouter({
    routeTree: root.addChildren([realms, discussions]),
    history: createMemoryHistory({ initialEntries: [`/${getLocale()}/`] }),
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url).href,
      output: ({ url }) => localizeUrl(url).href,
    },
  });
  await router.load();
  const window = new Window({ url: `https://site.test/${getLocale()}/` });
  window.document.body.innerHTML = renderToStaticMarkup(createElement(RouterProvider, { router }));
  return { document: window.document, close: () => window.happyDOM.abort() };
}

test('publication context links to the supplied place or the selected discussion window in each locale', async () => {
  const previous = getLocale();
  try {
    for (const locale of ['en', 'ja', 'zh-Hant'] as const) {
      setLocale(locale, { reload: false });
      const home = `/${locale}/realms/${realm.id}`;
      const origin = `${home}/discussions?sort=hot&cursor=a%2Bb#discussion-42`;
      const cases: { props: Props; href: string; title: string }[] = [
        { props: { global: true }, href: `/${locale}/discussions`, title: m.board_directory_global() },
        { props: { realm }, href: home, title: realm.title },
        { props: { realm, prominent: true, returnHref: origin }, href: origin, title: realm.title },
      ];
      for (const { props, href, title } of cases) {
        const view = await render(props);
        try {
          const nav = view.document.querySelector('nav');
          expect(nav?.getAttribute('aria-label')).toBe(m.board_context_label());
          const links = [...view.document.querySelectorAll('a')];
          expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([[title, href]]);
        } finally {
          await view.close();
        }
      }
    }
  } finally {
    setLocale(previous, { reload: false });
  }
});

test('a named Realm is resolved once with the reader credential and its title stays plain text', async () => {
  const title = 'غرفة القراءة 共讀 <script>private()</script>';
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new Request(input, init));
      return Response.json({ realm: { ...realmRecording.realm, title } });
    },
  });
  const context = await readThreadPublicationContext(client, { placeId: realm.id }, 'Bearer supplied', signal);
  expect(calls.map((request) => new URL(request.url).pathname)).toEqual([`/v1/realms/${realm.id}`]);
  expect(calls[0]!.headers.get('authorization')).toBe('Bearer supplied');
  const view = await render({ realm: context.realm, prominent: true }, 'rtl');
  try {
    expect(view.document.querySelector('nav a')?.textContent).toBe(title);
    expect(view.document.querySelector('script')).toBeNull();
    expect(view.document.body.textContent).not.toContain(realmRecording.realm.summary);
  } finally {
    await view.close();
  }
});

test('a missing or mismatched Realm name preserves the placement without inferring Global or linking a private target', async () => {
  for (const response of [
    () => Response.json({ realm: { ...realmRecording.realm, realmId: '01a17ce8-284e-719b-a9ea-69f9a6a873b5' } }),
    () => Response.json({ realm: { ...realmRecording.realm, state: 'suspended' } }),
    () => Response.json({ realm: { ...realmRecording.realm, state: undefined } }),
    () => Response.json({ realm: { ...realmRecording.realm, title: '' } }),
    () => Response.json({ code: 'not_found' }, { status: 404 }),
    () => Response.json({ code: 'forbidden' }, { status: 403 }),
    () => Response.json({ code: 'dependency_unavailable' }, { status: 503 }),
    () => {
      throw new Error('Supplied optional read failure');
    },
  ]) {
    let calls = 0;
    const client = createKernelClient('https://kernel.test', {
      fetch: () => {
        calls++;
        return Promise.resolve(response());
      },
    });
    const context = await readThreadPublicationContext(client, { placeId: realm.id }, null, signal);
    expect(context).toEqual({ publicationPlace: { id: realm.id, kind: 'realm' } });
    expect(calls).toBe(1);
  }
  expect(renderToStaticMarkup(<PublicationContext prominent returnHref={`/en/realms/${realm.id}`} />)).toBe('');
});
