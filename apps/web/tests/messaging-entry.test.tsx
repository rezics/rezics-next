import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import { installPostReadingDom } from './post-reading-dom';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
afterAll(() => mock.restore());

const first = '019a0000-0000-7000-8000-000000000001';
const second = '019a0000-0000-7000-8000-000000000002';

test('messaging entry requires the current viewer grant and profile actions never target the viewer', async () => {
  const dom = installPostReadingDom();
  const [
    { createRoot },
    { QueryClient, QueryClientProvider },
    { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterContextProvider },
    { deLocalizeUrl, localizeUrl },
    { browserObservation, sessionQueryKey },
    { ProfileMessagingActions },
    { ShellTopActions },
  ] = await Promise.all([
    import('react-dom/client'),
    import('@tanstack/react-query'),
    import('@tanstack/react-router'),
    import('../src/paraglide/runtime.js'),
    import('../src/session'),
    import('../src/messaging/entry'),
    import('../src/shell/top-bar'),
  ]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observation = browserObservation(client);
  const stop = observation.subscribe(() => {});
  const signedIn = (subject: string) =>
    client.setQueryData(sessionQueryKey, { state: 'signed-in', subject, csrfToken: null });
  const admit = (admitted: readonly string[]) => {
    const current = observation.getSnapshot();
    if (current.state !== 'signed-in') throw new Error('Expected an authenticated observation');
    const { id, subject } = current.observation;
    client.setQueryData(['exposure', 'viewer', subject, id], { subject, admitted, state: 'ready' });
  };
  const rootRoute = createRootRoute();
  const messagesRoute = createRoute({ getParentRoute: () => rootRoute, path: '/messages' });
  const router = createRouter({
    routeTree: rootRoute.addChildren([messagesRoute]),
    history: createMemoryHistory({ initialEntries: ['/en/messages'] }),
    rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
  });
  await router.load();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const links = () => Array.from(host.querySelectorAll<HTMLAnchorElement>('a[href*="/messages"]'));
  const changed = async (change: () => void) => {
    await act(async () => void change());
    await act(async () => Bun.sleep(5));
  };

  try {
    signedIn(first);
    admit(['gate:messaging', 'not_messaging']);
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <RouterContextProvider router={router}>
            <ShellTopActions
              session="signed-in"
              pathname="/messages"
              returnTo="/en/messages"
              account={null}
              notifications={<span />}
            />
            <ProfileMessagingActions accountId={second} />
            <ProfileMessagingActions accountId={second.toUpperCase()} />
          </RouterContextProvider>
        </QueryClientProvider>,
      );
    });
    expect(links()).toHaveLength(0);

    await changed(() => admit(['messaging']));
    expect(links().map((link) => link.getAttribute('href'))).toEqual([
      '/en/messages',
      `/en/messages?to=${second}`,
      `/en/messages?invite=${second}`,
    ]);
    expect(links()[0]?.getAttribute('aria-current')).toBe('page');

    await changed(() => {
      signedIn(second);
      admit([]);
    });
    expect(links()).toHaveLength(0);
    await changed(() => admit(['messaging']));
    expect(links().map((link) => link.getAttribute('href'))).toEqual(['/en/messages']);
    await changed(() => admit([]));
    expect(links()).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
    stop();
    client.clear();
    await dom.restore();
  }
});

test('native platform closure retires only the matching current viewer’s messaging admission', async () => {
  const [{ QueryClient }, { browserObservation, sessionQueryKey }, { invalidateMessagingAdmission }] =
    await Promise.all([
      import('@tanstack/react-query'),
      import('../src/session'),
      import('../src/messaging/admission'),
    ]);
  const client = new QueryClient();
  const lifetime = browserObservation(client);
  const stop = lifetime.subscribe(() => {});
  const install = (subject: string) => {
    client.setQueryData(sessionQueryKey, { state: 'signed-in', subject, csrfToken: null });
    const current = lifetime.getSnapshot();
    if (current.state !== 'signed-in') throw new Error('Expected an authenticated observation');
    const key = ['exposure', 'viewer', subject, current.observation.id];
    client.setQueryData(key, { state: 'ready', subject, admitted: ['collections', 'messaging'] });
    return { key, observation: current.observation };
  };

  try {
    const former = install(first);
    const current = install(second);
    await invalidateMessagingAdmission(client, former.observation);
    expect(client.getQueryData(current.key)).toMatchObject({ admitted: ['collections', 'messaging'] });
    expect(client.getQueryState(current.key)?.isInvalidated).toBe(false);
    await invalidateMessagingAdmission(client, current.observation);
    expect(client.getQueryData(current.key)).toMatchObject({ admitted: ['collections'] });
    expect(client.getQueryState(current.key)?.isInvalidated).toBe(true);
    expect(client.getQueryData(former.key)).toBeUndefined();
  } finally {
    stop();
    client.clear();
  }
});
