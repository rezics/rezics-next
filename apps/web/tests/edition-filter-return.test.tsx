import { expect, test } from 'bun:test';
import { act } from 'react';
import {
  editionBookmark,
  readEditionBookmark,
  type EditionChoices,
} from '../src/features/catalogue/literary-reader/edition-history';
import { installLayoutGlobals } from './support/dom-globals';

const work = '0192f3a0-6c1e-7b2a-9d4e-000000000922';
const edition = '0192f3a0-6c1e-7b2a-9d4e-000000000923';
const address = `/en/subjects/${work}/atlas/editions`;
const scope = {
  work,
  node: 'editions',
  address: address + '#literary-reader',
  facets: ['schema:exampleOfWork', 'schema:inLanguage', 'schema:datePublished', 'wdt:P437'],
};
const choices = {
  picks: [
    {
      id: edition,
      type: 'bf:Instance',
      membership: 'first',
      returnTo: `/en/subjects/${work}/old-title/editions?node=editions&cursor=native&focus=editions%3Afirst#literary-reader`,
    },
  ],
  search: { language: 'ja', year: '2024', format: work, cursor: 'second', trail: { page: 2, prior: [undefined] } },
} satisfies EditionChoices;

test('a saved printing uses the current Work address and cannot supply a destination or unvisited page', () => {
  const raw = editionBookmark('visit', choices, { id: edition, type: 'bf:Instance', statement: null }, 112)!;
  const read = (raw: string) => readEditionBookmark(raw, 'visit', scope);
  expect(raw).not.toContain('old-title');
  const restored = read(raw);
  expect(restored?.picks[0]?.returnTo).toBe(
    address + '?node=editions&cursor=native&focus=editions%3Afirst#literary-reader',
  );
  expect(restored?.search).toEqual(choices.search);
  expect(readEditionBookmark(raw, 'visit', { ...scope, facets: ['schema:exampleOfWork'] })).toBeUndefined();
  const saved = JSON.parse(raw);
  expect(
    read(JSON.stringify({ ...saved, picks: [{ ...saved.picks[0], returnTo: '//another.test' }] })),
  ).toBeUndefined();
  expect(read(JSON.stringify({ ...saved, picks: [...saved.picks, ...saved.picks] }))).toBeUndefined();
  expect(read(JSON.stringify({ ...saved, search: { ...saved.search, next: 'unvisited' } }))).toBeUndefined();
  expect(
    read(JSON.stringify({ ...saved, search: { ...saved.search, trail: { page: 2, prior: ['second'] } } })),
  ).toBeUndefined();
  // A hidden page filter must never survive a whole-Work search.
  expect(read(JSON.stringify({ ...saved, selection: { title: 'Bunko', filters: {} } }))).toBeUndefined();
  expect(read(JSON.stringify({ ...saved, search: { ...saved.search, year: '0' } }))).toBeUndefined();
  expect(readEditionBookmark(raw, 'visit', { ...scope, facets: scope.facets.slice(0, -1) })).toBeUndefined();
});

test(
  'Back from advanced filters with a fresh router keeps choices only for the original reader and entry',
  async () => {
    const { Window } = await import('happy-dom');
    const browser = new Window({ url: 'https://site.test' + address });
    const restore = installLayoutGlobals(browser, { scrollTo: browser.scrollTo.bind(browser) });
    const { createRoot } = await import('react-dom/client');
    const { createBrowserHistory, createRootRoute, createRoute, createRouter, RouterProvider } =
      await import('@tanstack/react-router');
    const { useEditionFilterVisit } = await import('../src/features/catalogue/literary-reader/edition-filter-visit');
    const host = document.createElement('main');
    const other = document.createElement('button');
    document.body.append(host, other);
    const root = createRoot(host);
    let account: string | undefined = 'first';
    let visit!: ReturnType<typeof useEditionFilterVisit>;
    function Editions() {
      visit = useEditionFilterVisit({ ...scope, scope: work, preparingReader: false, account, current: () => true });
      return (
        <section tabIndex={-1}>
          <button>Advanced filters</button>
        </section>
      );
    }
    async function mount() {
      const parent = createRootRoute();
      const editions = createRoute({
        getParentRoute: () => parent,
        path: '/en/subjects/$id/$slug/editions',
        component: Editions,
      });
      const search = createRoute({ getParentRoute: () => parent, path: '/en/search', component: () => null });
      const router = createRouter({
        routeTree: parent.addChildren([editions, search]),
        history: createBrowserHistory({ window: browser as unknown as globalThis.Window }),
      });
      await router.load();
      await act(async () => root.render(<RouterProvider router={router} />));
      return router;
    }
    let router = await mount();
    const target = () => host.querySelector('button')!;
    const traverse = (move: 'back' | 'forward') =>
      act(async () => {
        router.history[move]();
        await browser.happyDOM.whenAsyncComplete();
      });
    try {
      await act(async () => {
        visit.setPicks(choices.picks);
        visit.setSearch(choices.search);
      });
      visit.rememberSearch(target());
      await act(async () => router.navigate({ href: '/en/search' }));
      await traverse('back');
      expect(visit.search).toEqual(choices.search);
      visit.restoreSearch(null);
      visit.restoreSearch(target());
      expect(document.activeElement).toBe(target());

      await traverse('forward');
      await act(async () => root.render(null));
      router.history.destroy();
      router = await mount();
      await traverse('back');
      expect(visit.search).toEqual(choices.search);
      expect(visit.initial).toBeUndefined();
      expect(visit.picks.map((pick) => pick.id)).toEqual([edition]);
      visit.restoreSearch(target());
      expect(document.activeElement).toBe(target());
      other.focus();
      other.blur();
      visit.restoreSearch(target());
      expect(document.activeElement).not.toBe(target());

      for (const reader of [undefined, 'second']) {
        await traverse('forward');
        account = reader;
        await traverse('back');
        expect(visit.initial).toBeUndefined();
        expect(visit.search).toEqual({});
        expect(visit.picks).toEqual([]);
      }
      await traverse('forward');
      account = 'first';
      await traverse('back');
      expect(visit.initial).toBeUndefined();
      const section = host.querySelector('section')!;
      visit.restoreFallback(section);
      expect(document.activeElement).toBe(section);
      await traverse('forward');
      await act(async () => router.navigate({ href: address }));
      expect(visit.search).toEqual({});
      expect(visit.picks).toEqual([]);
    } finally {
      await act(async () => root.unmount());
      router.history.destroy();
      await browser.happyDOM.close();
      restore();
    }
  },
);
