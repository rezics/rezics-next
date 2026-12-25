import { expect, test } from 'bun:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useDirectoryReviewer } from '../src/accounts/management/reviewer';
import { privateReaderFingerprint, type PrivateReaderOrigin } from '../src/moderation/private-reader-origin';
import type { ReactNode } from 'react';
import { AccountManagementPage, ManagedAccountsPage, managementHref } from '../src/accounts/management/pages';
import type { Cursors, Detail, Inventory, Page, PageFailure } from '../src/accounts/management/data';
import { automation, detailExample, human, inventoryExample, organization } from '../src/accounts/management/story-api';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, overwriteGetLocale } from '../src/paraglide/runtime.js';

// UNRUN. Mounted actual-view coverage, with supplied data only. Happy DOM cannot establish pixel geometry;
// the additive canonical phone390/desktop1280/RTL story plays author that separate browser obligation.
test('directory, organization, account and recovery retain independent phone controls and supplied authority', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/accounts', width: 390, height: 844 });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const previousGetLocale = getLocale;
  const previousFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    throw new Error('A supplied management presentation must not perform IO');
  }) as typeof fetch;
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient();
  const mount = async (view: ReactNode) => {
    await act(async () => root.render(view));
  };
  const link = (href: string) => {
    const anchors = [...host.querySelectorAll<HTMLAnchorElement>('a')];
    expect(anchors.map((item) => item.getAttribute('href'))).toContain(href);
    const found = anchors.find((item) => item.getAttribute('href') === href);
    return found!;
  };
  const text = () => host.textContent!;
  let retries = 0;
  const retry = () => {
    retries++;
  };
  const cursors: Cursors = {
    organizationsCursor: 'org +/=?& before',
    operatorsCursor: 'operator +/=?& before',
    membersCursor: 'member +/=?& before',
  };
  const ready = <T,>(value: T): Extract<Page<T>, { state: 'ready' }> => ({
    state: 'ready',
    value,
    issuer: 'https://auth.example.test',
    organizationsAvailable: true,
  });
  const inventory = inventoryExample();
  inventory.account = {
    ...human,
    displayName: 'Alexandria · 読書会 · Cercle de lecture · 독서 모임 · ' + 'HumanName'.repeat(24),
  };
  inventory.viewer.account = inventory.account;
  inventory.organizations.next = 'org +/=?& after';
  inventory.responsibilities.next = 'operator +/=?& after';
  // A reconciling identity may expose its supplied public profile, never management authority.
  inventory.responsibilities.items.push({
    ...inventory.responsibilities.items[0]!,
    reservationId: '01a1a000-0000-7000-8000-000000000188',
    state: 'reconciling',
    account: { ...automation, id: '01a1a000-0000-7000-8000-000000000189', handle: 'retired +/=?&' },
    navigation: { state: 'unavailable' },
  });
  const detail = detailExample(organization.id);
  detail.members.items.push({ accountId: '01a1a000-0000-7000-8000-000000000199', account: null, role: 'member' });
  detail.members.next = 'member +/=?& after';
  detail.responsibilities!.next = inventory.responsibilities.next;
  const self = { ...detailExample(human.id), account: inventory.account };
  const operated = { ...detailExample(automation.id), operator: null };
  const directory = (page: Page<Inventory> = ready(inventory)) => (
    <ManagedAccountsPage page={page} cursors={cursors} retry={retry} />
  );
  const account = (value: Detail) => <AccountManagementPage page={ready(value)} cursors={cursors} retry={retry} />;
  const assertPaging = (field: keyof Cursors, next: string) => {
    const anchor = [...host.querySelectorAll<HTMLAnchorElement>('a[rel="next"]')].find(
      (item) => new URL(item.href).searchParams.get(field) === next,
    );
    expect(anchor).toBeDefined();
    const query = new URL(anchor!.href).searchParams;
    expect([...query.keys()].sort()).toEqual(Object.keys(cursors).sort());
    for (const key of Object.keys(cursors) as (keyof Cursors)[])
      expect(query.get(key)).toBe(key === field ? next : cursors[key]!);
  };
  const assertControls = () => {
    for (const control of host.querySelectorAll<HTMLElement>('a, button')) {
      expect(control.closest('a a, a button, button a, button button')).toBeNull();
      if (control.matches(':disabled')) continue;
      control.focus();
      expect(window.document.activeElement).toBe(control);
    }
    expect(host.querySelectorAll('h1')).toHaveLength(1);
  };
  try {
    // One connected view walk: use the actual emitted destination to choose the next supplied page.
    overwriteGetLocale(() => 'en');
    await mount(directory());
    assertControls();
    expect(text()).toContain(m.managed_owner());
    expect(text()).toContain(m.acctdirectory_operated_by_you());
    expect(text()).toContain(m.managed_reconciling());
    const pending = [...host.querySelectorAll('li')].find((item) =>
      item.textContent?.includes(m.managed_reconciling()),
    );
    expect(pending?.textContent).toContain(m.rw_account_pending());
    expect(pending?.querySelector('a[data-content-item-link="management"]')).toBeNull();
    expect(link(managementHref(automation, cursors)).closest('li')?.textContent).toContain(m.rw_account_hold());
    expect(host.querySelector('a[href*="01a1a000-0000-7000-8000-000000000189"]')).toBeNull();
    link('/en/@retired%20%2B%2F%3D%3F%26');
    const nextPages = new Map<string, ReactNode>([
      [managementHref(organization, cursors), account(detail)],
      [managementHref(human, cursors), account(self)],
      [managementHref(automation, cursors), account(operated)],
      ['/en/accounts', directory()],
    ]);
    const follow = async (href: string) => {
      const emitted = link(href).getAttribute('href')!;
      expect(nextPages.has(emitted)).toBe(true);
      await mount(nextPages.get(emitted));
      assertControls();
    };
    assertPaging('organizationsCursor', inventory.organizations.next!);
    assertPaging('operatorsCursor', inventory.responsibilities.next!);
    link(`/en/accounts/${human.id}/verification`);
    expect(host.querySelector('a[href$="/review/account-verifications"]')).toBeNull();
    link('/en/settings#account');
    link('/en/settings#profile');
    const session = (csrfToken: string) =>
      client.setQueryData(['session'], { state: 'signed-in', subject: human.id, csrfToken });
    type Result = { origin: PrivateReaderOrigin; validUntil: number };
    const reads: { signal: AbortSignal; resolve: (value: Result) => void }[] = [];
    const read = (signal: AbortSignal) => new Promise<Result>((resolve) => reads.push({ signal, resolve }));
    function ReviewerDirectory() {
      const reviewer = useDirectoryReviewer(human.id, read);
      return (
        <ManagedAccountsPage
          page={ready(inventory)}
          cursors={cursors}
          reviewer={reviewer.current}
          retry={reviewer.refresh}
        />
      );
    }
    const waitForRead = async (count: number) => {
      const deadline = Date.now() + 2000;
      while (reads.length < count && Date.now() < deadline) await Bun.sleep(5);
      expect(reads).toHaveLength(count);
    };
    const result = {
      origin: { subject: human.id, csrfFingerprint: await privateReaderFingerprint('original') },
      validUntil: Date.now() + 30_000,
    };
    session('original');
    await mount(
      <QueryClientProvider client={client}>
        <ReviewerDirectory />
      </QueryClientProvider>,
    );
    await waitForRead(1);
    await act(async () => reads[0]!.resolve(result));
    link('/en/review/account-verifications');
    assertControls();
    await act(async () => host.querySelector<HTMLButtonElement>('button')!.click());
    await waitForRead(2);
    expect(host.querySelector('a[href$="/review/account-verifications"]')).toBeNull();
    await act(async () => {
      session('replacement');
    });
    await waitForRead(3);
    expect(reads[1]!.signal.aborted).toBe(true);
    await act(async () => {
      reads[1]!.resolve(result);
      reads[2]!.resolve(result);
    });
    expect(host.querySelector('a[href$="/review/account-verifications"]')).toBeNull();
    await mount(directory());
    link('https://auth.example.test/organizations/new');
    await follow(managementHref(organization, cursors));
    link(`/en/@${human.handle}`);
    link(`/en/settings?managedAccount=${organization.id}#account`);
    assertPaging('membersCursor', detail.members.next!);
    assertPaging('operatorsCursor', detail.responsibilities!.next!);
    const unavailableHolder = [...host.querySelectorAll('li')].find((row) =>
      row.textContent!.includes(m.managed_member()),
    );
    expect(unavailableHolder!.querySelector('a')).toBeNull();
    expect(host.innerHTML).not.toContain('01a1a000-0000-7000-8000-000000000199');
    expect(host.querySelector('a[href*="/organizations/members"]')).toBeNull();
    const membersHref = `https://auth.example.test/organizations/members?organizationId=${organization.id}`;
    const appsHref = `https://auth.example.test/developers?organization_id=${organization.id}`;
    const projected = (accountId: string, value: Detail): Page<Detail> => ({
      ...ready(value),
      authNavigation: {
        accountId,
        viewerId: human.id,
        actions: {
          members: { state: 'available', href: membersHref },
          apps: { state: 'available', href: appsHref },
          transfer: { state: 'denied' },
          rename: { state: 'denied' },
          delete: { state: 'denied' },
        },
      },
    });
    const owner = projected(organization.id, detail);
    await mount(<AccountManagementPage page={owner} retry={retry} />);
    expect(host.querySelector('a[href*="/developers"]')).toBeNull();
    await mount(<AccountManagementPage page={owner} organizationViewerId={automation.id} retry={retry} />);
    expect(host.querySelector('a[href*="/developers"]')).toBeNull();
    await mount(<AccountManagementPage page={owner} organizationViewerId={human.id} retry={retry} />);
    expect(link(appsHref).getAttribute('referrerpolicy')).toBe('no-referrer');
    assertControls();
    const restricted: Detail = {
      ...detail,
      role: 'member',
      responsibilities: null,
      members: { ...detail.members, state: 'denied' },
    };
    await mount(
      <AccountManagementPage
        page={projected(organization.id, restricted)}
        organizationViewerId={human.id}
        cursors={{ fromOrganizations: 'groups-2', fromOperators: 'ops-2', membersCursor: 'private' }}
        retry={retry}
      />,
    );
    assertControls();
    link('/en/accounts?organizationsCursor=groups-2&operatorsCursor=ops-2');
    const members = host.querySelector('[data-management-feed="membersCursor"]')!;
    expect(members.contains(link(membersHref))).toBe(true);
    expect(host.querySelector('a[href*="/developers"]')).toBeNull();
    expect(members.querySelector('input, li, nav')).toBeNull();
    expect(members.textContent).toContain(m.managed_holders_denied());
    expect(members.textContent).not.toContain(human.displayName);
    await mount(<AccountManagementPage page={projected(automation.id, detail)} retry={retry} />);
    expect(host.querySelector('a[href*="/organizations/members"]')).toBeNull();
    expect(host.querySelector('[data-management-feed="membersCursor"] input[type="search"]')).toBeTruthy();
    const stale = projected(organization.id, self);
    if (stale.state !== 'ready' || !stale.authNavigation) throw new Error('Expected management actions');
    stale.authNavigation.actions.rename = { state: 'available', href: 'https://auth.example.test/account/rename' };
    await mount(<AccountManagementPage page={stale} retry={retry} />);
    expect(host.querySelector('a[href*="/account/rename"], a[href*="/organizations/members"]')).toBeNull();
    await follow('/en/accounts');
    await follow(managementHref(human, cursors));
    expect(text()).toContain(inventory.account.displayName!);
    expect(text()).toContain(m.managed_operation_status());
    link('https://auth.example.test/account/delete');
    link('/en/settings#profile');
    link(`/en/settings?managedAccount=${human.id}#account`);
    await follow('/en/accounts');
    await follow(managementHref(automation, cursors));
    expect(text()).toContain(m.managed_missing_title());
    expect(text()).toContain(m.managed_transfer_unavailable());
    expect(host.querySelector('a[href="https://auth.example.test/account/delete"]')).toBeNull();
    const refresh = host.querySelector<HTMLButtonElement>('button')!;
    expect(retries).toBe(0);
    await act(async () => refresh.click());
    expect(retries).toBe(1);
    expect(window.document.activeElement).toBe(refresh);

    for (const locale of locales) {
      window.history.replaceState(null, '', `/${locale}/accounts`);
      overwriteGetLocale(() => locale);
      expect(getLocale()).toBe(locale);
      for (const dir of ['ltr', 'rtl'] as const) {
        host.dir = dir;
        await mount(directory());
        assertControls();
        // A direct address has First but no invented Previous; a live visit supplies exact predecessors.
        expect(host.querySelector('a[rel="prev"]')).toBeNull();
        for (const view of [
          <ManagedAccountsPage
            page={ready(inventory)}
            cursors={cursors}
            retry={retry}
            navigation={{ trail: () => ({ page: 2, prior: [undefined] }), move: () => {} }}
          />,
          <AccountManagementPage
            page={ready(detail)}
            cursors={cursors}
            retry={retry}
            navigation={{ trail: () => ({ page: 2, prior: [undefined] }), move: () => {} }}
          />,
        ]) {
          await mount(view);
          assertControls();
          for (const region of host.querySelectorAll('[data-management-feed]')) {
            const field = region.getAttribute('data-management-feed') as keyof Cursors;
            const backward = [...region.querySelectorAll<HTMLAnchorElement>('nav a')].filter(
              (anchor) => anchor.rel !== 'next',
            );
            expect(backward).toHaveLength(1);
            expect(backward[0]!.rel).toBe('prev');
            expect(backward[0]!.textContent).toBe('1');
            for (const anchor of backward) {
              const query = new URL(anchor.href).searchParams;
              expect(query.has(field)).toBe(false);
              for (const other of Object.keys(cursors) as (keyof Cursors)[])
                if (other !== field) expect(query.get(other)).toBe(cursors[other]!);
            }
          }
        }
        // Supplied capability, section preparation and page emptiness remain distinct.
        for (const available of [false, null] as const) {
          await mount(directory({ ...ready(inventory), organizationsAvailable: available }));
          expect(text()).not.toContain(m.managed_create_organization());
          expect(text()).toContain(m.managed_owner());
          expect(host.querySelector('a[href="https://auth.example.test/organizations/new"]')).toBeNull();
        }
        for (const next of [null, 'sparse-next']) {
          const empty = {
            ...inventory,
            organizations: { state: 'ready' as const, items: [], next },
            responsibilities: { items: [], next },
          };
          await mount(directory(ready(empty)));
          expect(text()).toContain(next ? m.managed_no_current_page() : m.managed_no_organizations());
          expect(text()).toContain(
            next ? m.settings_managed_no_responsibilities_page() : m.managed_no_responsibilities(),
          );
        }
        await mount(directory(ready({ ...inventory, organizations: { state: 'preparing', items: [], next: null } })));
        expect(text()).toContain(m.managed_preparing_text());
        expect(text()).not.toContain(m.managed_no_organizations());
        await mount(
          account({
            ...detail,
            role: 'member',
            members: { state: 'denied', items: [], next: null },
            responsibilities: null,
          }),
        );
        expect(text()).toContain(m.managed_holders_denied());
        expect(text()).toContain(m.managed_member());
        expect(text()).not.toContain(human.displayName);
        expect(host.innerHTML).not.toContain(human.id);
        for (const state of ['preparing', 'denied', 'missing', 'signed-out', 'unavailable'] as const) {
          const failure: PageFailure = { state };
          const messages = {
            preparing: [m.managed_preparing_title(), m.managed_preparing_text()],
            denied: [m.managed_denied_title(), m.managed_denied_text()],
            missing: [m.managed_missing_title(), m.managed_missing_text()],
            'signed-out': [m.managed_sign_in_title(), m.managed_sign_in_text()],
            unavailable: [m.managed_unavailable_title(), m.managed_unavailable_text()],
          };
          for (const view of [directory(failure), <AccountManagementPage page={failure} retry={retry} />]) {
            await mount(view);
            assertControls();
            expect(host.innerHTML).not.toContain(organization.id);
            expect(host.innerHTML).not.toContain('managedAccount=');
            expect(text()).not.toContain(m.managed_no_organizations());
            expect(host.querySelector('[role="alert"]')).not.toBeNull();
            for (const message of messages[state]) expect(text()).toContain(message);
            if (state === 'signed-out') {
              link(`/auth/sign-in?return_to=${encodeURIComponent(`/${locale}/accounts`)}`);
              expect(host.querySelector('button')).toBeNull();
            } else {
              const before = retries;
              await act(async () => host.querySelector<HTMLButtonElement>('button')!.click());
              expect(retries).toBe(before + 1);
            }
          }
        }
      }
    }
    // An external continuation outside the closed URL grammar cannot become a retained coordinate.
    await mount(
      directory(ready({ ...inventory, organizations: { ...inventory.organizations, next: 'x'.repeat(4097) } })),
    );
    expect(host.querySelector('[data-management-feed="organizationsCursor"] a[rel="next"]')).toBeNull();
    // Native management pages admit 20 candidates, so a 64-row witness would misrepresent the bound.
    // These supplied-data sizes establish construction only, not native query growth or measured render cost.
    for (const size of [1, 8, 20]) {
      const rows = Array.from({ length: size }, (_, index) => ({
        account: { ...organization, id: `01a1a000-0000-7000-8000-${String(index).padStart(12, '0')}` },
        role: 'owner' as const,
        navigation: { state: 'admitted' as const },
      }));
      await mount(
        directory(
          ready({
            ...inventory,
            organizations: { state: 'ready', items: rows, next: null },
            responsibilities: { items: [], next: null },
          }),
        ),
      );
      expect(host.querySelectorAll('[data-management-feed="organizationsCursor"] [data-directory-row]')).toHaveLength(
        size,
      );
    }
    expect(requests).toBe(0);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    await window.happyDOM.close();
    overwriteGetLocale(previousGetLocale);
    globalThis.fetch = previousFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
