import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  HOME_FEED_HISTORY_KEY,
  type FeedInput,
  type FeedItem,
  type FeedPage,
  type HomeFeedResult,
} from '../src/features/pages/home-feed-read';
import { discoveryCollectionCard } from '../src/kernel/fake/discovery-collection-card';
import { setLocale } from '../src/paraglide/runtime.js';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { HomeFeed, HomeFeedConsumer } = await import('../src/features/pages/home-feed');
const { homeFeedDestination } = await import('../src/features/pages/home-feed-destination');

const id = '00000000-0000-7000-8000-000000000001';
const realmId = '00000000-0000-7000-8000-000000000002';
const collection: FeedItem = {
  id: 'collection:1',
  source: 'discovery',
  occurredAt: null,
  key: { owner: 'commerce', kind: 'collection', route: 0, id },
  summary: {
    id,
    title: 'Curated books',
    description: 'A careful selection <script>.',
    card: discoveryCollectionCard({ id, title: 'Curated books', description: 'A careful selection <script>.' }),
  },
  destination: { kind: 'collection', id, title: 'Curated books' },
};
const result = (feedItems: FeedItem[] = [collection]) => ({
  state: 'ready' as const,
  page: {
    feedItems,
    next: null,
    asOf: '2026-11-04T00:00:00Z',
    sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
  } satisfies FeedPage,
});

test('public Collection descriptions stay escaped and sign-in alone grants no follow action', () => {
  setLocale('en', { reload: false });
  const html = renderToStaticMarkup(<HomeFeed result={result()} locale="en" signedIn />);
  expect(html).toContain('A careful selection &lt;script&gt;.');
  expect(html).not.toContain(m.library_follow_unavailable());
  expect(html).not.toContain('data-slot="follow-control"');
  const replaced = { ...collection, destination: { kind: 'collection' as const, id: realmId, title: 'Replacement' } };
  expect(homeFeedDestination(replaced, 'en')).toBeUndefined();
  expect(renderToStaticMarkup(<HomeFeed result={result([replaced])} locale="en" />)).not.toContain(
    `/collections/${realmId}`,
  );
});

test('mounted Home controls restore the exact owner return selection and same cursor on retry', async () => {
  mock.module('@tanstack/react-start', () => import('../.storybook/react-start'));
  mock.module('@tanstack/react-start/server', () => import('../.storybook/react-start'));
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en/' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient();
  client.setQueryData(['session'], { state: 'signed-in', subject: 'reader', csrfToken: 'current' });
  const input: FeedInput = {
    stream: 'following',
    kind: 'collection',
    realmId,
    ratingQuestionId: id,
    cursor: 'exact-native-frontier',
  };
  const descriptor = { version: 1, origin: 'https://site.test', pathname: '/en/', locale: 'en', input };
  window.history.replaceState({ [HOME_FEED_HISTORY_KEY]: descriptor, retained: 'entry' }, '', '/en/');
  const reads: FeedInput[] = [];
  const read = async (value: FeedInput): Promise<HomeFeedResult> => {
    reads.push(value);
    return reads.length === 1 ? { state: 'unavailable', code: 'dependency_unavailable' } : result();
  };
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <HomeFeedConsumer
            initial={result()}
            locale="en"
            signedIn
            origin="https://site.test"
            read={read}
            readKinds={async () => ({ status: 'unavailable' })}
            readRealm={async () => ({
              status: 'ready',
              realm: { realmId, headRevisionId: id, title: 'Room', address: 'reading-room' },
            })}
            readQuestions={async () => ({ status: 'unavailable', code: 'unavailable' })}
            readQuestion={async () => ({
              status: 'ready',
              question: {
                id,
                revision: 1,
                label: 'Overall',
                grain: 'work',
                scale: { min: 0, max: 10, displayStep: 1 },
              },
            })}
          />
        </QueryClientProvider>,
      ),
    );
    expect(reads).toEqual([input]);
    const retry = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.library_follow_retry(),
    )!;
    await act(async () => retry.click());
    expect(reads).toEqual([input, input]);
    const links = host.querySelectorAll(`li[data-feed-id] a[href="/en/collections/${id}"]`);
    expect(links).toHaveLength(1);
    expect(links[0]!.textContent).toContain('Curated books');
    expect(window.history.state).toEqual({ [HOME_FEED_HISTORY_KEY]: descriptor, retained: 'entry' });
    // Returning to this history entry restores the same frontier through the existing page owner.
    await act(async () => window.dispatchEvent(new window.PopStateEvent('popstate')));
    expect(reads).toEqual([input, input]);
    expect(host.querySelector('[aria-pressed="true"]')?.textContent).toContain(m.home_feed_following());
    expect(host.textContent).toContain('Curated books');
  } finally {
    await act(async () => root.unmount());
    client.clear();
    for (const key of Object.keys(globals)) {
      const old = previous.get(key);
      if (old) Object.defineProperty(globalThis, key, old);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
});

const realmItem = (id: string, address: string | null): Extract<FeedItem, { summary: { address: string | null } }> => ({
  id: `discovery:community:${id}`,
  source: 'discovery',
  occurredAt: null,
  key: { owner: 'community', kind: 'realm', route: 0, id },
  summary: { id, title: 'Reading room', address, summary: 'Notes on books.' },
  destination: { kind: 'realm', id, title: 'Reading room', address },
});

test('Home opens the same Realm by admitted address or identity and rejects changed discovery data', () => {
  const id = '00000000-0000-7000-8000-000000000011';
  const current = realmItem(id, 'reading-room');
  const unnamed = realmItem(id, null);
  expect(homeFeedDestination(current, 'en')).toBe('/en/realms/by-address/reading-room');
  expect(homeFeedDestination(unnamed, 'en')).toBe(`/en/realms/${id}`);
  const changed = { ...current, destination: { ...current.destination, address: 'changed' } };
  expect(homeFeedDestination(changed, 'en')).toBeUndefined();
  const render = (realm: FeedItem) => renderToStaticMarkup(<HomeFeed result={result([realm])} locale="en" />);
  expect(render(changed)).not.toContain('/realms/by-address/changed');
  expect(render(current)).toContain('href="/en/realms/by-address/reading-room"');
  const html = render(unnamed);
  expect(html).toContain(`href="/en/realms/${id}"`);
  expect(html).toContain('Reading room');
  expect(html).not.toContain('data-slot="follow-control"');
});
