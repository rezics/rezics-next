import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Window } from 'happy-dom';
import { act } from 'react';
import type { AccountStaffRead } from '../src/accounts/staff-navigation/actions';
import { readAccountStaffEligibility } from '../src/accounts/staff-navigation/eligibility';
import { privateReaderFingerprint } from '../src/moderation/private-reader-origin';

const accountId = '019a0000-0000-7000-8000-000000000001';
const otherAccountId = '019a0000-0000-7000-8000-000000000002';
const viewerId = '019a0000-0000-7000-8000-000000000003';

test('the exact native reviews independently decide account staff eligibility', async () => {
  const requests: Request[] = [];
  const origin = 'https://kernel.test';
  let lifecycleId = accountId;
  let erasureStatus = 403;
  const transport: typeof fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push(request);
      const path = new URL(request.url).pathname;
      if (path.endsWith('/lifecycleReview')) {
        expect(await request.clone().json()).toEqual({});
        return Response.json({
          account: { id: lifecycleId, kind: 'actor', handle: 'private-handle', displayName: 'Private name' },
          actions: [],
          current: { state: 'active', minimumAuthnEpoch: '1', fenced: false },
        });
      }
      if (erasureStatus !== 200)
        return Response.json({ code: erasureStatus === 404 ? 'not_found' : 'forbidden' }, { status: erasureStatus });
      return Response.json({
        accountId,
        state: 'pending',
        at: '2026-10-01T10:00:00.000Z',
        completedAt: null,
        pendingParticipants: ['auth'],
        retentionOutstanding: false,
        lateItems: true,
        effectsFrontier: true,
      });
    },
    { preconnect: fetch.preconnect },
  );
  const client = createKernelClient(origin, { fetch: transport });
  const read = () =>
    readAccountStaffEligibility(
      client,
      origin,
      'Bearer viewer',
      { accountId, viewerId },
      new AbortController().signal,
      transport,
    );

  expect(await read()).toEqual({ lifecycle: true, erasure: false });
  expect(requests.map((request) => [request.method, new URL(request.url).pathname]).sort()).toEqual([
    ['GET', `/v1/accounts/${accountId}/erasureStatus`],
    ['POST', `/v1/accounts/${accountId}/lifecycleReview`],
  ]);
  expect(requests.every((request) => request.headers.get('authorization') === 'Bearer viewer')).toBe(true);
  lifecycleId = otherAccountId;
  erasureStatus = 200;
  expect(await read()).toEqual({ lifecycle: false, erasure: true });
  erasureStatus = 404;
  expect(await read()).toEqual({ lifecycle: false, erasure: false });
  erasureStatus = 403;
  expect(await read()).toEqual({ lifecycle: false, erasure: false });
});

test('selected staff links retire on target and session replacement and reject late results', async () => {
  const window = new Window({ url: 'https://site.test/en/@member' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    location: window.location,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const { AccountStaffLinks } = await import('../src/accounts/staff-navigation/links');
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const client = new QueryClient();
  const session = { state: 'signed-in', subject: viewerId, csrfToken: 'first-session' };
  client.setQueryData(['session'], session);
  const calls: { selected: string; signal: AbortSignal; resolve: (value: AccountStaffRead) => void }[] = [];
  const read = ({ accountId: selected }: { accountId: string }, signal: AbortSignal) =>
    new Promise<AccountStaffRead>((resolve) => calls.push({ selected, signal, resolve }));
  const draw = (selected: string) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <AccountStaffLinks accountId={selected} read={read} />
        </QueryClientProvider>,
      ),
    );
  const waitForRead = async (count: number) => {
    const deadline = Date.now() + 3_000;
    while (calls.length < count && Date.now() < deadline) await Bun.sleep(5);
    expect(calls).toHaveLength(count);
  };
  const result = async (selected: string, token: string, lifecycle: boolean, erasure: boolean) => ({
    accountId: selected,
    origin: { subject: viewerId, csrfFingerprint: await privateReaderFingerprint(token) },
    eligibility: { lifecycle, erasure },
    validUntil: Date.now() + 30_000,
  });
  const links = () => [...host.querySelectorAll('a')].map((link) => link.getAttribute('href'));
  try {
    await draw(accountId);
    await waitForRead(1);
    expect(calls[0]!.selected).toBe(accountId);
    const former = await result(accountId, session.csrfToken, true, false);
    await act(async () => calls[0]!.resolve(former));
    expect(links()).toEqual([`/en/platform/accounts/${accountId}`]);
    await draw(otherAccountId);
    await waitForRead(2);
    expect(links()).toEqual([]);
    expect(calls[1]!.selected).toBe(otherAccountId);

    const oldReader = await result(otherAccountId, session.csrfToken, true, true);
    await act(async () => client.setQueryData(['session'], { ...session, csrfToken: 'replacement-session' }));
    expect(calls[1]!.signal.aborted).toBe(true);
    await act(async () => calls[1]!.resolve(oldReader));
    expect(links()).toEqual([]);
    await waitForRead(3);
    const current = await result(otherAccountId, 'replacement-session', false, true);
    await act(async () => calls[2]!.resolve(current));
    expect(links()).toEqual([`/en/platform/accounts/${otherAccountId}/erasure`]);

    await act(async () => client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null }));
    expect(links()).toEqual([]);
    expect(calls).toHaveLength(3);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    for (const [key, value] of previous) {
      if (value) Object.defineProperty(globalThis, key, value);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
});
