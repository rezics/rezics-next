import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act } from 'react';
import type { CheckInAction, CheckInRead, CheckInScope, CheckInXpHistory } from '../src/features/check-in/server';

test('the mounted Check-in keeps attendance available when XP is closed and retires private scope results', async () => {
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
  const token = 'check-in-csrf';
  const day = '2026-11-30';
  const space = '12800000-0000-7000-8000-000000000001';
  const pending = Promise.withResolvers<CheckInRead>();
  const pendingHistory = Promise.withResolvers<CheckInXpHistory>();
  const historyReads: { scope: CheckInScope; subject: string }[] = [];
  const history: CheckInXpHistory = {
    kind: 'ready',
    rows: [{ kind: 'correction', day, xpDelta: -25, reason: 'source_withdrawn' }],
  };
  const attended = new Set<string>();
  const writes: { scope: CheckInScope; action: CheckInAction; subject: string; token: string | null }[] = [];
  const server = { ...(await import('../src/features/check-in/server')) };
  const query = { ...(await import('../src/kernel/query')) };
  mock.module('../src/kernel/query', () => ({ ...query, personalRead: { ...query.personalRead, enabled: true } }));
  mock.module('../src/features/check-in/server', () => ({
    readCheckIn({ data }: { data: { scope: CheckInScope; subject: string } }): Promise<CheckInRead> {
      if (data.scope.kind === 'space') return pending.promise;
      return Promise.resolve({
        kind: 'ready',
        day,
        checkedIn: attended.has(data.subject),
        xp:
          data.subject === otherAccount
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
      return historyReads.length === 1 ? Promise.resolve(history) : pendingHistory.promise;
    },
    readCheckInSpaces({ data }: { data: { subject: string } }) {
      return Promise.resolve({
        kind: 'ready',
        spaces: data.subject === account ? [{ id: space, name: 'Reading club' }] : [],
        next: null,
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
      attended.add(data.subject);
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
  const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label);

  try {
    setViewer(account);
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <CheckInCurrent />
        </QueryClientProvider>,
      );
    });
    await until(() => !!button('Check in') && !!host.querySelector('select'));
    expect(host.textContent).not.toContain('XP');
    await act(async () => button('Check in')!.click());
    await until(() => !!button('Checked in')?.disabled);
    expect(writes).toEqual([{ scope: { kind: 'global' }, action: { kind: 'check-in' }, subject: account, token }]);

    await act(async () => {
      const picker = host.querySelector('select')!;
      picker.value = space;
      picker.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    await until(() => host.querySelectorAll('h2')[2]?.textContent === 'Reading club');
    await act(async () => setViewer(otherAccount));
    await until(() => host.textContent.includes('You have no Spaces available'));
    await act(async () => {
      pending.resolve({
        kind: 'ready',
        day,
        checkedIn: true,
        xp: {
          progress: { version: 1, totalXp: 75, level: 1, nextLevelXp: 100 },
          task: { id: 'space_publication', completed: true },
        },
        xpUnavailable: false,
      });
    });
    expect(host.textContent).not.toContain('Reading club');
    expect(host.textContent).not.toContain('Level 1 · 75 XP');
    expect(button('Check in')?.disabled).toBe(false);
    expect(historyReads).toEqual([]);

    // A signed-in viewer can open authorized Global activity without an available Space.
    await until(() => !!button('Recent XP activity'));
    await act(async () => button('Recent XP activity')!.click());
    await until(() => host.textContent.includes('Source withdrawn'));
    expect(host.textContent).toContain('XP corrected');
    expect(host.textContent).toContain('-25 XP');
    expect(host.querySelector('li time[datetime]')?.getAttribute('datetime')).toBe(day);
    expect(historyReads).toEqual([{ scope: { kind: 'global' }, subject: otherAccount }]);

    // A response that arrives after the account changes cannot restore private activity.
    await act(async () => button('Recent XP activity')!.click());
    await act(async () => button('Recent XP activity')!.click());
    await until(() => historyReads.length === 2);
    await act(async () => setViewer('unadmitted-recipient'));
    await until(() => !!button('Check in') && !button('Recent XP activity'));
    await act(async () => pendingHistory.resolve(history));
    expect(host.textContent).not.toContain('Source withdrawn');
    expect(host.textContent).not.toContain('-25 XP');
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
