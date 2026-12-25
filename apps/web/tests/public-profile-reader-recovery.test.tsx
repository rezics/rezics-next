import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act, createElement, useState } from 'react';
import * as runtime from './public-profile-reader-fixture';

// Exercise the real caller adapter and public composition; only the existing native transport is deferred.
for (const view of ['overview', 'posts'] as const) {
  test(`mounted public ${view} recovers preferences without replacing public navigation or return recovery`, async () => {
    let handle = view === 'overview' ? 'haruka' : 'mira';
    let locale: 'en' | 'fr' = 'en';
    const address = () => `/${locale}/@${handle}${view === 'posts' ? '/posts?cursor=a%2Bb#reading' : ''}`;
    const window = new Window({ url: `https://rezics.test${address()}` });
    const restore = runtime.installWindow(window);
    // The Bun preload evaluated personalRead before the browser globals were installed.
    const query = { ...(await import('../src/kernel/query')) };
    mock.module('../src/kernel/query', () => ({ ...query, personalRead: { ...query.personalRead, enabled: true } }));
    const [
      { createRouter, createRootRoute, createMemoryHistory, RouterProvider },
      { withPageVisitHost },
      { m },
      { isRecord },
      { createRoot },
      { QueryClient, QueryClientProvider },
      { sessionQuery },
      { useProfileReading },
      { PublicProfilePage },
      { ReadingToolsProvider, ReadingToolsSlot },
      fixtures,
      { subjectPageMessages, viewTabLabels },
      { subjectTabs },
      { rememberContribution },
    ] = await Promise.all([
      import('@tanstack/react-router'),
      import('./helpers/subject-render'),
      import('../src/paraglide/messages.js'),
      import('../src/features/pages/shared'),
      import('react-dom/client'),
      import('@tanstack/react-query'),
      import('../src/session/query'),
      import('../src/accounts/public-profile/reader-presentation/adapter'),
      import('../src/accounts/public-profile/page'),
      import('../src/shell/reading-tools'),
      import('../src/stories/account/profile/fixtures'),
      import('../src/features/pages/route-support'),
      import('../src/features/pages/views'),
      import('../src/accounts/public-profile/contributions/navigation'),
    ]);
    const Profile = withPageVisitHost(PublicProfilePage);
    runtime.setReader('reader-a');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'reader-a', csrfToken: null });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const avatar = fixtures.profilePage({ verified: true });
    const nativeProfile = Object.values(avatar.reads).flatMap(({ body }) =>
      isRecord(body) && Array.isArray(body.accounts) ? body.accounts.filter(isRecord) : [],
    )[0];
    if (!nativeProfile?.avatar) throw new Error('A withheld profile avatar is required to exercise disclosure');
    const readPage = () => {
      const result =
        view === 'overview' ? fixtures.profilePage({ verified: true }) : fixtures.contributionPage('posts');
      if (!result.account) throw new Error('Missing public account');
      result.account = { ...result.account, handle };
      for (const { body } of Object.values(result.reads)) {
        if (!isRecord(body) || !Array.isArray(body.accounts)) continue;
        for (const account of body.accounts) {
          if (!isRecord(account) || account.id !== result.account.id) continue;
          account.avatar = structuredClone(nativeProfile.avatar);
          account.handle = handle;
        }
      }
      runtime.markCoversWithheld(result.reads);
      return result;
    };
    let page = readPage();
    const publicReads = JSON.stringify(page.reads);
    let enabled = true;
    let currentReading: import('../src/accounts/public-profile/reader-presentation/adapter').ProfileReading;
    function Caller() {
      const reading = useProfileReading({
        handle,
        locale,
        path: view === 'overview' ? { kind: 'overview' } : { kind: 'view', view },
        enabled,
        owner: page,
      });
      currentReading = reading;
      return enabled
        ? createElement(Profile, {
            page,
            locale,
            reading,
            messages: subjectPageMessages(),
            publicRealms: true,
            tabs: subjectTabs(page),
            tabLabels: viewTabLabels(),
            base: `/${locale}/@${handle}`,
            ...(view === 'posts'
              ? { view, heading: { title: 'Mira Okabe', label: 'Posts', href: `/${locale}/@${handle}` } }
              : {}),
            renderJsonLd: false,
          })
        : createElement('p', null, 'Public page unavailable');
    }
    let refresh = () => {};
    function Harness() {
      const [, force] = useState(0);
      refresh = () => force((value) => value + 1);
      return createElement(
        QueryClientProvider,
        { client },
        createElement(ReadingToolsProvider, {
          children: [createElement(Caller, { key: 'caller' }), createElement(ReadingToolsSlot, { key: 'tools' })],
        }),
      );
    }
    const router = createRouter({
      isServer: false,
      routeTree: createRootRoute({ component: Harness }),
      history: createMemoryHistory({
        initialEntries: [address()],
      }),
    });
    let mounted = false;
    const render = async () => {
      if (!mounted) {
        await router.load();
        await act(async () => root.render(createElement(RouterProvider, { router })));
        mounted = true;
      } else await act(async () => refresh());
      await runtime.settle();
    };
    const nextRead = async (count: number) => {
      for (let attempt = 0; attempt < 30 && runtime.nativeReads.length < count; attempt++) await runtime.settle();
      expect(runtime.nativeReads).toHaveLength(count);
      return runtime.nativeReads[count - 1]!;
    };
    const inline = () => host.querySelector('[data-slot="profile-reading"]');
    const menu = () => host.querySelector<HTMLDetailsElement>('[data-slot="profile-reading-tools"]');
    const status = () => (inline() ?? menu())!.querySelector('[role="status"]')!;
    const waitForStatus = async (text: string) => {
      for (let attempt = 0; attempt < 30 && !status()?.textContent?.includes(text); attempt++) await runtime.settle();
    };
    const retry = () => (inline() ?? menu())!.querySelector<HTMLButtonElement>('button')!;
    const safe = () => expect(host.querySelector('[data-slot="cover"][data-state="withheld"]')).not.toBeNull();
    const clickRetry = async () => {
      await act(async () => {
        if (!inline()) menu()!.open = true;
        retry().focus();
        retry().click();
      });
      await runtime.settle();
    };
    try {
      await render();
      const first = await nextRead(1);
      expect(first.accountId).toBe('reader-a');
      expect(first.authorization).toBe('Bearer reader-a-access-token');
      safe();
      expect(status().textContent).toContain('Reading your preferences');
      first.work.resolve({ status: 503, error: { code: 'unavailable' }, headers: new Headers() });
      await waitForStatus(m.profile_reading_unavailable());
      expect(status().textContent).toContain(m.profile_reading_unavailable());
      safe();
      const returnLink = () =>
        host.querySelector<HTMLAnchorElement>(
          view === 'posts' ? '[data-slot="view-heading"] a[href]' : '[data-slot="view-tabs"] a[data-view="overview"]',
        );
      const publicLink = returnLink()!;
      expect(publicLink).not.toBeNull();
      expect(publicLink.getAttribute('href')).toBe(`/${locale}/@${handle}`);
      const recovery = host.querySelector('[data-slot="contribution-return-recovery"]');
      if (view === 'posts') expect(recovery).not.toBeNull();
      const trigger = retry();
      await clickRetry();
      const recovered = await nextRead(2);
      expect(recovered.signal).toBeDefined();
      expect(recovered.signal?.aborted).toBe(false);
      safe();
      expect(retry() === trigger).toBe(true);
      expect(retry().getAttribute('aria-disabled')).toBe('true');
      // Moving focus while retry is pending must win over its completion.
      publicLink.focus();
      recovered.work.resolve(runtime.result('show'));
      await waitForStatus(m.settings_reading_show());
      expect(status().textContent).toContain(m.settings_reading_show());
      expect(inline()).toBeNull();
      expect(host.querySelector('[data-slot="cover"][data-state="withheld"]') === null).toBe(true);
      expect(publicLink.isConnected).toBe(true);
      expect(window.location.href).toBe(`https://rezics.test${address()}`);
      expect(router.history.location.href).toBe(address());
      expect(document.activeElement === publicLink).toBe(true);
      expect(host.querySelector('[data-slot="contribution-return-recovery"]') === recovery).toBe(true);
      expect(JSON.stringify(page.reads)).toBe(publicReads);
      // An explicit refresh in the account menu keeps its trigger and the public navigation in place.
      const reload = retry();
      const navigation = host.querySelector('[data-slot="profile-links"]');
      expect(navigation).not.toBeNull();
      await clickRetry();
      const cautious = await nextRead(3);
      expect(currentReading!.state).toBe('loading');
      expect(currentReading!.reader).toEqual({ spoilerLevel: 0, suitability: 'blur' });
      expect(
        Array.from(host.querySelectorAll('[data-slot="cover"]')).map((cover) => cover.getAttribute('data-state')),
      ).toContain('withheld');
      safe();
      cautious.work.resolve(runtime.result('blur'));
      await waitForStatus(m.settings_reading_blur());
      expect(status().textContent).toContain(m.settings_reading_blur());
      expect(inline()).toBeNull();
      expect(document.activeElement === reload).toBe(true);
      expect(host.querySelector('[data-slot="profile-links"]') === navigation).toBe(true);
      expect(menu()?.open).toBe(true);
      safe();
      const reveal = host.querySelector<HTMLButtonElement>('[data-slot="cover"] button')!;
      expect(reveal).not.toBeNull();
      await act(async () => reveal.click());
      await clickRetry();
      const failedRetry = await nextRead(4);
      safe(); // Explicit content reveals retire with the response, even before the new read completes.
      failedRetry.work.resolve({ status: 503, error: { code: 'unavailable' }, headers: new Headers() });
      await waitForStatus(m.profile_reading_unavailable());
      safe();
      expect(status().textContent).toContain(m.profile_reading_unavailable());
      await clickRetry();
      const retired = await nextRead(5);
      await act(async () => {
        runtime.setReader('reader-b');
        client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'reader-b', csrfToken: 'new' });
      });
      const replacement = await nextRead(6);
      expect(replacement.accountId).toBe('reader-b');
      expect(replacement.authorization).toBe('Bearer reader-b-access-token');
      expect(retired.signal?.aborted).toBe(true);
      expect(replacement.signal?.aborted).toBe(false);
      retired.work.resolve(runtime.result('show'));
      await runtime.settle();
      safe();
      replacement.work.resolve(runtime.result('blur'));
      await waitForStatus(m.settings_reading_blur());
      expect(status().textContent).toContain(m.settings_reading_blur());
      expect(inline()).toBeNull();
      safe();
      // Native prepared identity, rather than browser intent, decides whether a response matches.
      runtime.setReader('reader-a');
      await clickRetry();
      const mismatch = await nextRead(7);
      expect(mismatch.accountId).toBe('reader-a');
      mismatch.work.resolve(runtime.result('show'));
      await waitForStatus('do not match');
      safe();
      expect(status().textContent).toContain('do not match');
      runtime.setReader('reader-b');
      await clickRetry();
      const lateRoute = await nextRead(8);
      handle = 'other';
      locale = 'fr';
      page = readPage();
      window.history.replaceState(null, '', address());
      await act(async () => {
        router.history.replace(address());
        refresh();
      });
      await runtime.settle();
      const currentRoute = await nextRead(9);
      expect(returnLink()?.getAttribute('href')).toBe('/fr/@other');
      expect(router.history.location.href).toBe(address());
      expect(lateRoute.signal?.aborted).toBe(true);
      expect(currentRoute.signal?.aborted).toBe(false);
      const currentRouteNotice = status().textContent;
      const currentRouteFocus = document.activeElement;
      lateRoute.work.resolve(runtime.result('show'));
      await runtime.settle();
      safe();
      expect(status().textContent).toBe(currentRouteNotice);
      expect(document.activeElement).toBe(currentRouteFocus);
      currentRoute.work.resolve({ status: 503, error: { code: 'unavailable' }, headers: new Headers() });
      await waitForStatus(m.profile_reading_unavailable({}, { locale }));
      expect(status().textContent).toBe(m.profile_reading_unavailable({}, { locale }));
      await clickRetry();
      const retryAfterReturn = await nextRead(10);
      expect(retryAfterReturn).not.toBe(currentRoute);
      expect(retryAfterReturn.signal?.aborted).toBe(false);
      retryAfterReturn.work.resolve(runtime.result('blur'));
      await waitForStatus(m.profile_reading_ready({}, { locale }));
      expect(status().textContent).toBe(m.profile_reading_ready({}, { locale }));
      safe();
      // Existing return recovery survives preference updates for missing rows in both populated and empty lists.
      if (view === 'posts') {
        rememberContribution('missing-row', '/fr/threads/missing#post-missing');
        await clickRetry();
        const beforeEmpty = await nextRead(11);
        const oldPage = page;
        page = readPage();
        for (const { body } of Object.values(page.reads))
          if (isRecord(body) && Array.isArray(body.posts)) body.posts = [];
        await render();
        const emptyReading = await nextRead(12);
        beforeEmpty.work.resolve(runtime.result('show'));
        emptyReading.work.resolve(runtime.result('blur'));
        await runtime.settle();
        expect(page).not.toBe(oldPage);
        const notice = host.querySelector<HTMLElement>('[data-slot="contribution-return-recovery"]')!;
        expect(notice).not.toBeNull();
        expect(notice.hidden).toBe(false);
        expect(window.location.href).toBe('https://rezics.test/fr/@other/posts?cursor=a%2Bb#reading');
        expect(router.history.location.href).toBe(address());
      }
      await clickRetry();
      const pending = await nextRead(view === 'posts' ? 13 : 11);
      enabled = false;
      await render();
      pending.work.resolve(runtime.result('show'));
      await runtime.settle();
      expect(host.textContent).toBe('Public page unavailable');
      expect(
        client
          .getQueryCache()
          .findAll({ queryKey: ['agent-reader'] })
          .every((query) => !query.state.data),
      ).toBe(true);

      // Reopen the same public address as a visitor. No prior private reading may follow it.
      const beforeVisitor = runtime.nativeReads.length;
      runtime.setReader(null);
      await act(async () => {
        client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
      });
      enabled = true;
      await render();
      expect(currentReading!.state).toBe('signed-out');
      expect(currentReading!.reader).toEqual({ spoilerLevel: 0, suitability: 'blur' });
      expect(inline()).toBeNull();
      expect(menu()).toBeNull();
      expect(host.querySelector('[data-slot="profile-reading"] button')).toBeNull();
      expect(runtime.nativeReads).toHaveLength(beforeVisitor);
      expect(returnLink()?.getAttribute('href')).toBe('/fr/@other');
      expect(host.querySelector('[data-slot="account-management-links"], [data-slot="profile-staff"] nav')).toBeNull();
      safe();
    } finally {
      await act(async () => root.unmount());
      await runtime.settle();
      router.history.destroy();
      client.clear();
      mock.module('../src/kernel/query', () => query);
      restore();
      await window.happyDOM.abort();
    }
  }, 15000);
}
