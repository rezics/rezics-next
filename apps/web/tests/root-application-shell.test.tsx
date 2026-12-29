import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import type { ShellCommunities } from '../src/shell/community-navigation';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url', () => ({
  default: '/manrope.woff2',
}));

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en', width: 390, height: 844 });
const restoreDomGlobals = installLayoutGlobals(window, {
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLSelectElement: window.HTMLSelectElement,
  HTMLFormElement: window.HTMLFormElement,
  ShadowRoot: window.ShadowRoot,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  KeyboardEvent: window.KeyboardEvent,
  PointerEvent: window.PointerEvent,
  matchMedia: window.matchMedia.bind(window),
  scrollTo: window.scrollTo.bind(window),
});

let currentSession: { state: 'signed-out' | 'signed-in' | 'unavailable'; subject?: string; csrfToken: string | null } =
  {
    state: 'signed-out',
    csrfToken: null,
  };
let communityReads = 0;
let guestZoneReads = 0;
function preview(subject: string, id = subject): ShellCommunities {
  return {
    subject,
    locale: 'en',
    items: [{ id, kind: 'realm', title: `${id} followed Realm`, path: `/realms/${id}` }],
    more: false,
  };
}
const initialReads: string[] = [];
const pending = Promise.withResolvers<ShellCommunities>();
let firstSignal: AbortSignal | undefined;
mock.module('../src/shell/sidebar-settings', () => ({
  readInitialSidebar: async ({ data, signal }: { data: string; signal: AbortSignal }) => {
    initialReads.push(data);
    if (data === 'viewer-a') firstSignal = signal;
    return {
      snapshot: { subject: data, settings: null, editable: false, version: '1' },
      follows: data === 'viewer-a' ? pending.promise : Promise.resolve(preview(data)),
    };
  },
  confirmSidebarPreferenceVersion: () => {},
}));
mock.module('../src/shell/guest-zone-navigation-action', () => ({
  readShellGuestZones: async () => {
    guestZoneReads++;
    return [{ id: 'guest', kind: 'zone', title: 'Guest Zone', path: '/zones/guest' }];
  },
}));
mock.module('../src/shell/community-navigation-actions', () => ({
  readShellCommunities: async () => {
    communityReads++;
    if (currentSession.state !== 'signed-in' || !currentSession.subject) return null;
    return preview(currentSession.subject);
  },
}));

const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { within, waitFor } = await import('@testing-library/dom');
const { default: userEvent } = await import('@testing-library/user-event');
const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRouteWithContext, createRouter, RouterProvider } =
  await import('@tanstack/react-router');
const { Root } = await import('../src/routes/__root');
const { sessionQuery } = await import('../src/session/query');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');
const { refreshFollowing, shellFollowingQueryKey } = await import('../src/library/mine-following-refresh');
const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');
const previousLocale = getLocale();
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterAll(async () => {
  setLocale(previousLocale, { reload: false });
  await window.happyDOM.close();
  restoreDomGlobals();
  mock.restore();
});

test('the installed root shell renders anonymously and follows admitted viewer replacement', async () => {
  setLocale('en', { reload: false });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  currentSession = { state: 'signed-out', csrfToken: null };
  let ready!: (value: typeof currentSession) => void;
  const prepared = new Promise<typeof currentSession>((resolve) => {
    ready = resolve;
  });
  const preparation = client.fetchQuery({ ...sessionQuery, queryFn: () => prepared });
  client.setQueryData(['exposure', 'anonymous'], { state: 'ready', admitted: ['personal_library'] });

  const route = createRootRouteWithContext<{
    queryClient: InstanceType<typeof QueryClient>;
    credentialMode: 'anonymous' | 'session';
  }>()({
    component: () => (
      <Root>
        <h1>Ordinary root page</h1>
      </Root>
    ),
  });
  const router = createRouter({
    routeTree: route,
    history: createMemoryHistory({ initialEntries: ['/en?q=Prince&cursor=next%2Fpage#shelf'] }),
    context: { queryClient: client, credentialMode: 'anonymous' },
  });
  const host = document;
  const user = userEvent.setup({ document: host, delay: null });
  const root = createRoot(host);
  const render = () => (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  const resize = (width: number) => act(async () => window.happyDOM.setWindowSize({ width, height: 900 }));
  const createTrigger = (surface: 'header' | 'phone') => {
    const scope = host.querySelector<HTMLElement>(surface === 'header' ? 'header' : '[data-phone-navigation]')!;
    return within(scope).getByRole('button', { name: 'Create' });
  };
  const openCreate = async () => {
    const trigger = createTrigger('phone');
    await act(async () => user.click(trigger));
    // The first press loads the sheet before its portal can mount.
    const panel = await within(host.body).findByRole('dialog', { name: 'Create' });
    await waitFor(() => expect(panel.contains(host.activeElement)).toBe(true));
    return { trigger, panel };
  };
  const dismiss = async ({ trigger, panel }: Awaited<ReturnType<typeof openCreate>>) => {
    await act(async () => user.keyboard('{Escape}'));
    await waitFor(() => {
      expect(panel.isConnected).toBe(false);
      expect(host.querySelector('[role="dialog"]')).toBeNull();
      expect(host.activeElement).toBe(trigger);
    });
  };
  const expectGuestCreation = async (panel: HTMLElement) => {
    const book = await within(panel).findByRole('link', { name: 'New book' });
    expect(book.getAttribute('href')).toBe('/auth/sign-in?return_to=%2Fen%2Fstudio%3Fbooks%3Dnew');
    for (const link of panel.querySelectorAll('a'))
      expect(link.getAttribute('href')).toStartWith('/auth/sign-in?return_to=');
  };
  const signIn = '/auth/sign-in?return_to=%2Fen%3Fq%3DPrince%26cursor%3Dnext%252Fpage';
  const admit = (subject: string) => {
    const snapshot = browserObservation(client).getSnapshot();
    if (snapshot.state !== 'signed-in' || snapshot.observation.subject !== subject)
      throw new Error(`Expected the installed reader observation for ${subject}`);
    client.setQueryData(viewerExposureQuery(snapshot.observation).queryKey, {
      subject,
      state: 'ready',
      admitted: ['personal_library'],
    });
  };

  try {
    await act(async () => {
      root.render(render());
      await router.load();
      await settle();
    });
    expect(host.querySelector('h1')?.textContent).toBe('Ordinary root page');
    expect(host.querySelector('[data-session-pending]')).not.toBeNull();
    expect(communityReads).toBe(0);
    expect(guestZoneReads).toBe(0);
    const preparing = await openCreate();
    expect(preparing.panel.querySelector('[role="status"][aria-busy="true"]')).not.toBeNull();
    expect(preparing.panel.querySelector('a')).toBeNull();
    await act(async () => {
      ready(currentSession);
      await preparation;
      await settle();
    });
    await expectGuestCreation(preparing.panel);
    await dismiss(preparing);
    await resize(1280);
    expect(createTrigger('header').hasAttribute('disabled')).toBe(false);
    expect(host.querySelector('[data-shell-sign-in]')?.getAttribute('href')).toBe(signIn);
    expect(host.querySelector('[data-shell-sign-up]')?.getAttribute('href')).toBe(`${signIn}&screen=signup`);
    await resize(390);
    const guest = await openCreate();
    await expectGuestCreation(guest.panel);
    await dismiss(guest);
    expect(guestZoneReads).toBe(1);
    await act(async () => {
      currentSession = { state: 'unavailable', csrfToken: null };
      client.setQueryData(sessionQuery.queryKey, currentSession);
      await settle();
    });
    const failed = await openCreate();
    expect(failed.panel.textContent).toContain('Account status unavailable');
    expect(failed.panel.querySelector('a')?.getAttribute('href')).toBe(signIn);
    expect(communityReads).toBe(0);
    await dismiss(failed);

    await resize(1280);
    await act(async () => {
      currentSession = { state: 'signed-in', subject: 'viewer-a', csrfToken: 'csrf-a' };
      client.setQueryData(sessionQuery.queryKey, currentSession);
      admit('viewer-a');
      await settle();
    });
    await waitFor(() => expect(client.isFetching({ queryKey: shellFollowingQueryKey('viewer-a') })).toBe(1));
    expect(initialReads).toEqual(['viewer-a']);
    expect(communityReads).toBe(0);
    // A confirmed Follow must retire the pending first window and read through the normal transport.
    await act(async () => {
      refreshFollowing(client, 'viewer-a', false);
      await settle();
      pending.resolve(preview('viewer-a', 'old'));
      await settle();
    });
    await waitFor(() =>
      expect(host.querySelector('a[href="/en/realms/viewer-a"]')?.textContent).toContain('viewer-a followed Realm'),
    );
    expect(firstSignal?.aborted).toBe(true);
    expect(communityReads).toBe(1);
    expect(host.querySelector('a[href="/en/realms/old"]')).toBeNull();
    expect(host.querySelector('a[href="/en/zones/guest"]')).toBeNull();

    await act(async () => {
      currentSession = { state: 'signed-in', subject: 'viewer-b', csrfToken: 'csrf-b' };
      client.setQueryData(sessionQuery.queryKey, currentSession);
      admit('viewer-b');
      await settle();
    });
    await waitFor(() =>
      expect(host.querySelector('a[href="/en/realms/viewer-b"]')?.textContent).toContain('viewer-b followed Realm'),
    );
    expect(initialReads).toEqual(['viewer-a', 'viewer-b']);
    expect(communityReads).toBe(1);
    expect(host.querySelector('a[href="/en/realms/viewer-a"]')).toBeNull();
    expect(guestZoneReads).toBe(1);
    await resize(390);
    const focused = createTrigger('phone');
    await act(async () => {
      focused.focus();
      await router.navigate({ href: '/en?q=Next#shelf' });
      await settle();
    });
    expect(host.activeElement).toBe(focused);
  } finally {
    await act(async () => {
      ready(currentSession);
      await preparation;
      root.unmount();
    });
    client.clear();
  }
});
