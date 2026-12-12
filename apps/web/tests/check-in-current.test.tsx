import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act } from 'react';
import type {
  CheckInAction,
  CheckInRead,
  CheckInScope,
  CheckInRealmRead,
  CheckInRealms,
  CheckInXpHistory,
} from '../src/features/check-in/server';

test('the mounted Check-in keeps attendance independent and rechecks exact Realm selection for the current viewer', async () => {
  const window = new Window({ url: 'https://site.test/en/check-in' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }

  const account = 'check-in-recipient';
  const otherAccount = 'another-recipient';
  const linkedAccount = 'linked-realm-recipient';
  const unadmittedAccount = 'unadmitted-recipient';
  const token = 'check-in-csrf';
  const day = '2026-11-30';
  const realm = '12800000-0000-7000-8000-000000000001';
  const lateSpace = '12800000-0000-7000-8000-000000000002';
  const lateSpaceName = 'Beyond the first page';
  const pending = Promise.withResolvers<CheckInRead>();
  const pendingHistory = Promise.withResolvers<CheckInXpHistory>();
  const secondPage = Promise.withResolvers<CheckInRealms>();
  const pendingOtherSpace = Promise.withResolvers<CheckInRealmRead>();
  let linkedSpaceResult: CheckInRealmRead = { kind: 'ready', realm: { id: lateSpace, name: lateSpaceName } };
  const spaceReads: { realmId: string; subject: string }[] = [];
  const pickerReads: { subject: string; cursor?: string }[] = [];
  const scopeReads: { scope: CheckInScope; subject: string }[] = [];
  const historyReads: { scope: CheckInScope; subject: string }[] = [];
  let denyHistory = false;
  const history: CheckInXpHistory = {
    kind: 'ready',
    rows: [
      { kind: 'correction', day, xpDelta: -25, reason: 'source_withdrawn' },
      { kind: 'award', day, xpDelta: 25 },
    ],
  };
  const attended = new Set<string>();
  const attendanceKey = ({ scope, subject }: { scope: CheckInScope; subject: string }) =>
    `${subject}:${scope.kind === 'realm' ? scope.realmId : 'global'}`;
  const writes: { scope: CheckInScope; action: CheckInAction; subject: string; token: string | null }[] = [];
  const server = { ...(await import('../src/features/check-in/server')) };
  const query = { ...(await import('../src/kernel/query')) };
  mock.module('../src/kernel/query', () => ({ ...query, personalRead: { ...query.personalRead, enabled: true } }));
  mock.module('../src/features/check-in/server', () => ({
    readCheckIn({ data }: { data: { scope: CheckInScope; subject: string } }): Promise<CheckInRead> {
      scopeReads.push(data);
      if (data.scope.kind === 'realm' && data.scope.realmId === realm) return pending.promise;
      return Promise.resolve({
        kind: 'ready',
        day,
        checkedIn: attended.has(attendanceKey(data)),
        xp:
          data.scope.kind === 'global' && (data.subject === otherAccount || data.subject === linkedAccount)
            ? {
                progress: { version: 1, totalXp: 25, level: 1, nextLevelXp: 100 },
                task: { id: 'catalogue_adoption', completed: true },
              }
            : null,
        xpUnavailable: false,
      });
    },
    readCheckInXpHistory({ data }: { data: { scope: CheckInScope; subject: string } }): Promise<CheckInXpHistory> {
      historyReads.push(data);
      if (denyHistory) return Promise.resolve({ kind: 'denied' });
      return historyReads.length === 2 ? pendingHistory.promise : Promise.resolve(history);
    },
    readCheckInRealm({ data }: { data: { realmId: string; subject: string } }): Promise<CheckInRealmRead> {
      spaceReads.push(data);
      if (data.subject === unadmittedAccount) return pendingOtherSpace.promise;
      return Promise.resolve(data.subject === linkedAccount ? linkedSpaceResult : { kind: 'denied' });
    },
    readCheckInRealms({ data }: { data: { subject: string; cursor?: string } }) {
      pickerReads.push(data);
      if (data.subject === linkedAccount && data.cursor === 'second-page') return secondPage.promise;
      return Promise.resolve({
        kind: 'ready',
        realms: data.subject === account || data.subject === linkedAccount ? [{ id: realm, name: 'Reading club' }] : [],
        next: data.subject === linkedAccount ? 'second-page' : null,
      });
    },
    submitCheckIn({
      data,
      headers,
    }: {
      data: { scope: CheckInScope; action: CheckInAction; subject: string };
      headers: HeadersInit;
    }) {
      writes.push({ ...data, token: new Headers(headers).get('x-csrf-token') });
      attended.add(attendanceKey(data));
      return Promise.resolve({ kind: 'complete' });
    },
  }));

  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { CheckInCurrent } = await import('../src/features/check-in/current');
  const client = new QueryClient();
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const setViewer = (subject: string) =>
    client.setQueryData(['session'], { state: 'signed-in', subject, csrfToken: token });
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));
  const until = async (predicate: () => boolean) => {
    const deadline = Date.now() + 2_000;
    while (!predicate() && Date.now() < deadline) await act(tick);
    expect(predicate()).toBe(true);
  };
  const button = (label: string, ancestor: Pick<typeof host, 'querySelectorAll'> = host) =>
    [...ancestor.querySelectorAll('button')].find((item) => item.textContent === label);
  const panel = (title: string) =>
    [...host.querySelectorAll('section')].find((section) => section.querySelector('h2')?.textContent === title);
  const open = (preselectedRealmId?: string) =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <CheckInCurrent {...(preselectedRealmId ? { preselectedRealmId } : {})} />
        </QueryClientProvider>,
      );
    });

  try {
    setViewer(account);
    await open();
    await until(() => !!button('Check in') && !!host.querySelector('select'));
    expect(host.textContent).not.toContain('XP');
    await act(async () => button('Check in')!.click());
    await until(() => !!button('Checked in')?.disabled);
    expect(writes).toEqual([{ scope: { kind: 'global' }, action: { kind: 'check-in' }, subject: account, token }]);

    await act(async () => {
      const picker = host.querySelector('select')!;
      picker.value = realm;
      picker.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    await until(() => host.querySelectorAll('h2')[2]?.textContent === 'Reading club');
    await act(async () => setViewer(otherAccount));
    await until(() => host.textContent.includes('You have no Realms available'));
    await act(async () => {
      pending.resolve({
        kind: 'ready',
        day,
        checkedIn: true,
        xp: {
          progress: { version: 1, totalXp: 75, level: 1, nextLevelXp: 100 },
          task: { id: 'realm_publication', completed: true },
        },
        xpUnavailable: false,
      });
    });
    expect(host.textContent).not.toContain('Reading club');
    expect(host.textContent).not.toContain('Level 1 · 75 XP');
    expect(button('Check in')?.disabled).toBe(false);
    expect(historyReads).toEqual([]);

    // A signed-in viewer can open authorized Global activity without an available Realm.
    await until(() => !!button('Recent XP activity'));
    await act(async () => button('Recent XP activity')!.click());
    await until(() => host.textContent.includes('Source withdrawn'));
    expect(host.textContent).toContain('XP corrected');
    expect(host.textContent).toContain('-25 XP');
    expect(host.querySelector('li time[datetime]')?.getAttribute('datetime')).toBe(day);
    expect(host.querySelectorAll('li time[datetime]')).toHaveLength(1);
    expect(host.textContent).toContain('+25 XP');
    expect(historyReads).toEqual([{ scope: { kind: 'global' }, subject: otherAccount }]);

    // A response that arrives after the account changes cannot restore private activity.
    await act(async () => button('Back to Global check-in')!.click());
    expect(window.document.activeElement).toBe(panel('Global check-in')?.querySelector('h2'));
    expect(button('Recent XP activity')!.getAttribute('aria-expanded')).toBe('false');
    expect(host.textContent).not.toContain('Source withdrawn');
    await act(async () => button('Recent XP activity')!.click());
    await until(() => historyReads.length === 2);
    await act(async () => setViewer(unadmittedAccount));
    await until(() => !!button('Check in') && !button('Recent XP activity'));
    await act(async () => pendingHistory.resolve(history));
    expect(host.textContent).not.toContain('Source withdrawn');
    expect(host.textContent).not.toContain('-25 XP');

    expect(spaceReads).toEqual([]);
    const writeCount = writes.length;
    await act(async () => root.render(null));
    setViewer(linkedAccount);
    await open(lateSpace);
    await until(
      () =>
        !!panel(lateSpaceName) &&
        !!button('Check in', panel(lateSpaceName)) &&
        !!host.querySelector('select')?.querySelector(`option[value="${realm}"]`),
    );
    expect(host.querySelector('select')?.value).toBe(lateSpace);
    expect(host.querySelector('h2')?.textContent).toBe('Realm check-in');
    expect(panel(lateSpaceName)?.querySelector('a')?.getAttribute('href')).toBe('/en/realms/' + lateSpace);
    expect(spaceReads).toEqual([{ realmId: lateSpace, subject: linkedAccount }]);
    expect(pickerReads.filter(({ subject }) => subject === linkedAccount).map(({ cursor }) => cursor)).toEqual([
      undefined,
    ]);
    expect(writes).toHaveLength(writeCount);
    expect(panel(lateSpaceName)?.textContent).not.toContain('XP');
    expect(panel(lateSpaceName)?.querySelector('input')).toBeNull();
    expect(button('Recent XP activity', panel(lateSpaceName))).toBeUndefined();

    const globalPanel = panel('Global check-in')!;
    await act(async () => button('Recent XP activity', globalPanel)!.click());
    await until(() => !!globalPanel.textContent?.includes('Source withdrawn'));
    expect(historyReads.at(-1)).toEqual({ scope: { kind: 'global' }, subject: linkedAccount });
    // Browsing another membership page keeps the exact admitted panel and never steals subsequent focus.
    const chosen = panel(lateSpaceName)!;
    const picker = host.querySelector('select')!;
    const readsBeforePaging = historyReads.length;
    await act(async () => button('More Realms')!.click());
    await until(() => picker.disabled);
    expect(window.document.activeElement).toBe(panel('Realm check-in')?.querySelector('h2'));
    const globalControl = button('Recent XP activity', globalPanel)!;
    globalControl.focus();
    await act(async () => {
      secondPage.resolve({ kind: 'ready', realms: [{ id: lateSpace, name: lateSpaceName }], next: null });
    });
    await until(() => !picker.disabled && !!button('Previous Realms'));
    expect(window.document.activeElement).toBe(globalControl);
    expect(picker.value).toBe(lateSpace);
    expect(picker.querySelectorAll(`option[value="${lateSpace}"]`)).toHaveLength(1);
    await act(async () => button('Previous Realms')!.click());
    await until(() => !picker.disabled && !!button('More Realms'));
    expect(window.document.activeElement).toBe(picker);
    expect(picker.value).toBe(lateSpace);
    expect(panel(lateSpaceName)).toBe(chosen);
    expect(button('Recent XP activity', chosen)).toBeUndefined();
    expect(globalPanel.textContent).toContain('Source withdrawn');
    expect(historyReads).toHaveLength(readsBeforePaging);
    expect(pickerReads.filter(({ subject }) => subject === linkedAccount).map(({ cursor }) => cursor)).toEqual([
      undefined,
      'second-page',
      undefined,
    ]);
    expect(writes).toHaveLength(writeCount);
    await act(async () => button('Check in', panel(lateSpaceName))!.click());
    await until(() => !!button('Checked in', panel(lateSpaceName))?.disabled);
    expect(button('Check in', globalPanel)?.disabled).toBe(false);
    expect(writes.slice(writeCount)).toEqual([
      { scope: { kind: 'realm', realmId: lateSpace }, action: { kind: 'check-in' }, subject: linkedAccount, token },
    ]);

    // A failed activity admission withdraws rows without claiming that attendance was denied.
    await act(async () => globalControl.click());
    denyHistory = true;
    await act(async () => globalControl.click());
    await until(() => !!globalPanel.textContent?.includes('You can’t view XP activity for this scope.'));
    expect(globalPanel.textContent).not.toContain('Source withdrawn');
    expect(button('Try again', globalPanel)).toBeUndefined();
    expect(button('Check in', globalPanel)?.disabled).toBe(false);
    await act(async () => globalControl.click());
    denyHistory = false;
    await act(async () => globalControl.click());
    await until(() => !!globalPanel.textContent?.includes('Source withdrawn'));
    expect(writes).toHaveLength(writeCount + 1);

    // A replacement viewer cannot use the old hint, label or history while its own admission is unresolved.
    await act(async () => setViewer(unadmittedAccount));
    await until(() =>
      spaceReads.some(({ realmId, subject }) => realmId === lateSpace && subject === unadmittedAccount),
    );
    expect(host.textContent).not.toContain(lateSpaceName);
    expect(host.textContent).not.toContain('Source withdrawn');
    await act(async () => pendingOtherSpace.resolve({ kind: 'denied' }));
    expect(scopeReads).not.toContainEqual({ scope: { kind: 'realm', realmId: lateSpace }, subject: unadmittedAccount });

    // Reopening the same address after membership loss must confirm the hint again.
    await act(async () => root.render(null));
    linkedSpaceResult = { kind: 'denied' };
    const lastLinkedReadCount = spaceReads.filter(({ subject }) => subject === linkedAccount).length;
    const lastLinkedSpaceReadCount = scopeReads.filter(
      ({ scope, subject }) => subject === linkedAccount && scope.kind === 'realm',
    ).length;
    setViewer(linkedAccount);
    await open(lateSpace);
    await until(
      () =>
        spaceReads.filter(({ subject }) => subject === linkedAccount).length > lastLinkedReadCount &&
        !!host.querySelector('select')?.querySelector(`option[value="${realm}"]`),
    );
    expect(host.querySelector('select')?.value).toBe('');
    expect(host.textContent).not.toContain(lateSpaceName);
    expect(scopeReads.filter(({ scope, subject }) => subject === linkedAccount && scope.kind === 'realm')).toHaveLength(
      lastLinkedSpaceReadCount,
    );
    expect(writes).toHaveLength(writeCount + 1);
  } finally {
    await act(async () => {
      root.unmount();
      client.clear();
      await tick();
    });
    await window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    mock.module('../src/features/check-in/server', () => server);
    mock.module('../src/kernel/query', () => query);
    mock.restore();
  }
});
