import { catalogueContext, realmContinuity } from './helpers/realm-continuity';
import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { dirname } from 'node:path';
import * as start from '../.storybook/react-start';
import type { RealmPageData, ShelfPage } from '../src/community/realm-page-model';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/realms/by-address/shelf' });
const globals = {
  ...Object.fromEntries(
    'document navigator location HTMLElement Element Node Document DocumentFragment HTMLButtonElement HTMLFormElement MutationObserver ResizeObserver'
      .split(' ')
      .map((key) => [key, window[key as keyof typeof window]]),
  ),
  window,
  scrollTo: window.scrollTo.bind(window),
  getComputedStyle: window.getComputedStyle.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const actions = await import('../src/community/realm-actions');
mock.module('../src/community/realm-actions', () => ({
  ...actions,
  readRealmPage: async () => ({ ...page, readerOrigin: { kind: 'signed-in', subject: 'reader' } }),
  readRealmPublications: async ({
    data,
  }: {
    data: { category?: 'characters'; cursor?: string; credentialMode: string };
  }) => {
    const readerOrigin = { kind: 'signed-in', subject: 'reader' };
    const category = data.category ? { key: data.category, id: identity(3) } : undefined;
    if (data.credentialMode !== 'session') return { kind: 'denied', readerOrigin };
    if (category && !data.cursor)
      return {
        kind: 'page',
        category,
        items: [added(category.key, 'original-character')],
        next: 'characters-next',
        unavailable: 0,
        readerOrigin,
      };
    const result = await read(data.category ?? 'publications', data);
    return { ...result, ...(category && result.kind === 'page' ? { category } : {}), readerOrigin };
  },
}));
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { useCommunityApplication } = await import('../src/session/community-application');
const { RealmShelf } = await import('../src/community/realm-page');
const { CategoryShelf } = await import('../src/community/realm-community/category-shelf');
const { captureRealmPageAdmission, RealmPageLifetimeHost, releaseRealmPageSessionSource } =
  await import('../src/community/realm-page-lifetime');
const { addressedRealmQuery } = await import('../src/community/realm-queries');
const { sessionQuery } = await import('../src/session/query');
const { m } = await import('../src/paraglide/messages.js');
const identity = (value: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(value).padStart(12, '0')}`;
const added = (kind: string, label = 'new-entry') => ({
  id: identity((kind === 'characters' ? 100 : 200) + (label.startsWith('original') ? 1 : 2)),
  label,
  labels: { en: label },
  types: [kind === 'characters' ? 'wd:Q95074' : 'schema:Book'],
  cover: null,
});
const page: RealmPageData = {
  realm: {
    id: identity(1),
    continuity: realmContinuity(identity(1), catalogueContext),
    title: 'Realm',
    summary: '',
    visibility: 'public',
    viewer: null,
    address: 'shelf',
    boards: [],
    published: [added('publications', 'original-publication')],
    publicationNext: 'publications-next',
    credentialMode: 'session',
  },
};
const deferred = () => Promise.withResolvers<ShelfPage<ReturnType<typeof added>>>();
const reads: Record<'characters' | 'publications', ReturnType<typeof deferred>[]> = {
  characters: [],
  publications: [],
};
const cursors: (string | undefined)[] = [];
function read(kind: 'characters' | 'publications', input: { cursor?: string }) {
  const response = deferred();
  reads[kind].push(response);
  cursors.push(input.cursor);
  return response.promise;
}
// The category starts with a native read. Only the unfiltered shelf is seeded by the Realm page.
function Shelves({ realm }: RealmPageData) {
  const application = { ...useCommunityApplication(), Follow: () => null };
  return (
    <>
      <CategoryShelf
        category="characters"
        application={application}
        realm={realm}
        returnTo="/en/realms/by-address/shelf"
        onReadingChange={() => {}}
      />
      <RealmShelf application={application} realm={realm} frozen />
    </>
  );
}
const host = document.createElement('main');
document.body.append(host);
let root: ReturnType<typeof createRoot>;
let client: InstanceType<typeof QueryClient>;
let loaded: import('../src/community/realm-queries').RealmPageQueryResult;
let frame: React.ReactNode;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function load() {
  const target = { kind: 'address' as const, address: 'shelf' };
  const admission = captureRealmPageAdmission(client, { target, locale: 'en', credentialMode: 'session' });
  const result = await client.fetchQuery({ ...addressedRealmQuery('shelf', 'en', 'session', admission), staleTime: 0 });
  loaded = result;
  frame = (
    <RealmPageLifetimeHost {...result} target={target} locale="en" credentialMode="session">
      <Shelves realm={result.page.realm} />
    </RealmPageLifetimeHost>
  );
}
async function settle(action: () => void) {
  await act(async () => {
    action();
    await tick();
  });
}
async function paint() {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => frame }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  await settle(() =>
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
}
async function mount() {
  await close();
  reads.characters.length = reads.publications.length = cursors.length = 0;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'reader', csrfToken: null });
  await load();
  root = createRoot(host);
  await paint();
  await settle(() => {});
  expect(section('characters').textContent).toContain('original-character');
  expect(section('publications').textContent).toContain('original-publication');
}
async function close() {
  await settle(() => root?.unmount());
  root = undefined!;
  if (client) {
    releaseRealmPageSessionSource(client);
    client.clear();
  }
}
afterEach(close);
afterAll(() => {
  mock.restore();
  host.remove();
  window.happyDOM.abort();
  for (const [key, value] of previous) {
    if (value) Object.defineProperty(globalThis, key, value);
    else Reflect.deleteProperty(globalThis, key);
  }
});
const section = (kind: string) =>
  host
    .querySelector<HTMLElement>(kind === 'characters' ? '#realm-characters-heading' : '#realm-published-heading')!
    .closest('section')!;
function continuation(kind: string) {
  const labels = [
    m.realm_shelf_retry(),
    m.realm_shelf_restart(),
    kind === 'characters' ? m.inbox_load_more() : m.realm_publications_more(),
  ];
  return [...section(kind).querySelectorAll('button')].find((node) => labels.includes(node.textContent?.trim() ?? ''));
}
async function activate(kind: string, pointer = false) {
  await settle(() => {
    const node = continuation(kind)!;
    if (!pointer) node.focus();
    node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: pointer ? 1 : 0 }));
  });
}
async function accept(
  kind: 'characters' | 'publications',
  items: ReturnType<typeof added>[],
  next: string | null = null,
) {
  await settle(() => reads[kind].at(-1)!.resolve({ kind: 'page', items, next, unavailable: 1 }));
}
const announcement = (kind: string) => section(kind).querySelector('.sr-only[role="status"]')!.textContent;
const kinds = ['characters', 'publications'] as const;

const name = (kind: string) => (kind === 'characters' ? m.character_person_characters() : m.realm_published_heading());
test('each keyboard shelf continues, recovers at its cursor, and focuses named new or sparse portions independently', async () => {
  await mount();
  for (const kind of kinds) {
    await activate(kind);
    await settle(() => reads[kind].at(-1)!.resolve({ kind: 'unavailable' }));
    expect(document.activeElement).toBe(continuation(kind));
    expect(continuation(kind)?.textContent).toBe(m.realm_shelf_retry());
    await activate(kind);
    await accept(
      kind,
      [added(kind, kind === 'characters' ? 'original-character' : 'original-publication'), added(kind)],
      'sparse-next',
    );
    expect(document.activeElement?.textContent).toContain('new-entry');
    expect(section(kind).contains(document.activeElement)).toBe(true);
    expect(announcement(kind)).toBe(m.realm_shelf_added({ shelf: name(kind), count: 1 }));
    for (const next of ['sparse-next', null]) {
      await activate(kind);
      await accept(kind, next ? [] : [added(kind)], next);
      expect(document.activeElement).toBe(section(kind).querySelector('h2'));
      expect(announcement(kind)).toBe(m.realm_shelf_sparse({ shelf: name(kind) }));
    }
    expect(continuation(kind)).toBeUndefined();
    expect(reads[kind]).toHaveLength(4);
  }
  expect(cursors).toEqual(kinds.flatMap((kind) => [`${kind}-next`, `${kind}-next`, 'sparse-next', 'sparse-next']));
});

test('pointer continuation and moving focus elsewhere suppress handoff and announcement in either shelf', async () => {
  for (const kind of kinds)
    for (const pointer of [true, false]) {
      await mount();
      await activate(kind, pointer);
      const other = continuation(kind === 'characters' ? 'publications' : 'characters')!;
      other.focus();
      await accept(kind, [added(kind)]);
      expect(document.activeElement).toBe(other);
      expect(announcement(kind)).toBe('');
    }
});

test('source replacement, Leave and session revocation discard late rows, focus and announcements', async () => {
  for (const retirement of ['source', 'leave', 'revocation']) {
    await mount();
    await activate('characters');
    await activate('publications');
    await settle(() => {
      if (retirement === 'leave') root.render(<button>Destination</button>);
      else if (retirement === 'revocation')
        client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
      else client.setQueryData(addressedRealmQuery('shelf', 'en', 'session').queryKey, loaded);
    });
    if (retirement === 'source') {
      await load();
      await paint();
    }
    await accept('characters', [added('characters', 'obsolete-character')]);
    await accept('publications', [added('publications', 'obsolete-publication')]);
    expect(host.textContent).not.toContain('obsolete');
    if (retirement === 'source') {
      expect(section('characters').textContent).toContain('original-character');
      expect(section('publications').textContent).toContain('original-publication');
      expect(announcement('characters')).toBe('');
      expect(announcement('publications')).toBe('');
    } else {
      expect(host.querySelector('#realm-characters-heading, #realm-published-heading')).toBeNull();
    }
  }
});
