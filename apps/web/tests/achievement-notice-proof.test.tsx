import { afterAll, expect, mock, test } from 'bun:test';
import { findByRole, findByText, fireEvent, queryByText, waitFor, within } from '@testing-library/dom';
import { act } from 'react';
import type { AchievementNoticeProof, AchievementUnlockNotice } from '../src/features/achievements/contracts';
import type { AchievementNoticeProofTarget } from '../src/features/achievements/proof-address';
import type { AchievementReadResult } from '../src/features/achievement-live/transport.server';
import { parseSearch, stringifySearch } from '../src/router-search';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const priorScrollTo = Object.getOwnPropertyDescriptor(globalThis, 'scrollTo');
Object.defineProperty(globalThis, 'scrollTo', { configurable: true, value: dom.window.scrollTo });
afterAll(async () => {
  if (priorScrollTo) Object.defineProperty(globalThis, 'scrollTo', priorScrollTo);
  else Reflect.deleteProperty(globalThis, 'scrollTo');
  await dom.restore();
});

test('the Inbox link opens the exact earned proof and a replaced account never receives late evidence', async () => {
  const [
    { QueryClient, QueryClientProvider, notifyManager },
    { createMemoryHistory, createRootRouteWithContext, createRoute, createRouter, RouterProvider },
    { createRoot },
    { sessionQueryKey, cachedBrowserSession },
    { privateReaderFingerprint },
    sessionModule,
  ] = await Promise.all([
    import('@tanstack/react-query'),
    import('@tanstack/react-router'),
    import('react-dom/client'),
    import('../src/session'),
    import('../src/moderation/private-reader-origin'),
    import('../src/session/query'),
  ]);
  const client = new QueryClient();
  notifyManager.setScheduler((callback) => callback());
  const owner = {
    state: 'signed-in' as const,
    subject: '019a0000-0000-7000-8000-000000000301',
    csrfToken: 'owner-session',
  };
  const another = { ...owner, subject: '019a0000-0000-7000-8000-000000000302', csrfToken: 'another-session' };
  client.setQueryData(sessionQueryKey, owner);
  const origin = { subject: owner.subject, csrfFingerprint: await privateReaderFingerprint(owner.csrfToken) };
  const notice: AchievementUnlockNotice = {
    id: 'older-award',
    key: 'older-award',
    version: 1,
    proofId: 'a'.repeat(64),
    title: 'Original contributor award',
    description: 'The definition that earned the notice.',
    earnedAt: '2026-11-30T01:00:00Z',
  };
  const evidence = {
    source: 'approved-post' as const,
    reference: '019a0000-0000-7000-8000-000000000303',
    occurredAt: '2026-11-30T00:00:00Z',
  };
  const proof: AchievementNoticeProof = {
    key: notice.key,
    version: notice.version,
    title: notice.title,
    description: notice.description,
    earnedAt: notice.earnedAt,
    evidence: [
      { ...evidence, occurredAt: '2026-11-29T23:59:59.999Z' },
      evidence,
      evidence,
      { ...evidence, source: 'adopted-catalogue-correction', occurredAt: '2026-11-30T00:00:00.001Z' },
    ],
  };
  const ready = { state: 'ready', origin, value: proof } as const;
  const lateOwner = Promise.withResolvers<AchievementReadResult<AchievementNoticeProof>>();
  const nextAccount = Promise.withResolvers<AchievementReadResult<AchievementNoticeProof>>();
  let ownerReads = 0;
  const readProof = mock(({ data: _data }: { data: AchievementNoticeProofTarget }) => {
    if (client.getQueryData<typeof owner>(sessionQueryKey)?.subject === another.subject) return nextAccount.promise;
    return ++ownerReads === 1 ? Promise.resolve(ready) : lateOwner.promise;
  });
  const readMemberPage = mock();
  mock.module('../src/features/achievement-live/actions', () => ({
    readAchievementNoticeProof: readProof,
    readAchievementUnlockNotices: async () => ({ state: 'ready', origin, value: [notice] }),
    readAchievementBadges: mock(),
    readAchievementMemberPage: readMemberPage,
    readAchievementOperatorPage: mock(),
    writeAchievementVisibility: mock(),
    writeAchievementDefinition: mock(),
    previewAchievementVersion: mock(),
    compareAchievementVersions: mock(),
  }));
  mock.module('../src/shell/head-context', () => ({
    pageHeadContext: (path: string) => ({ origin: window.location.origin, locale: 'en', path }),
  }));
  // Bun does not apply the Start client transform. Keep the session and private
  // reader on the same real browser cache while selecting the browser accessor.
  const kernel = { ...(await import('../src/kernel/client')) };
  mock.module('../src/kernel/client', () => ({ ...kernel, preparePrivatePage: () => undefined }));
  mock.module('../src/session/query', () => ({ ...sessionModule, useSession: () => cachedBrowserSession(client) }));

  const [{ Route }, { InboxAchievementNotices }] = await Promise.all([
    import('../src/routes/achievements'),
    import('../src/features/achievement-live/projections'),
  ]);
  const parent = createRootRouteWithContext<{ queryClient: typeof client }>()({
    validateSearch: () => ({ parentHint: true }),
  });
  const inbox = createRoute({ getParentRoute: () => parent, path: '/inbox', component: InboxAchievementNotices });
  Route.update({ id: '/achievements', path: '/achievements', getParentRoute: () => parent } as never);
  const router = createRouter({
    routeTree: parent.addChildren([inbox, Route]),
    context: { queryClient: client },
    history: createMemoryHistory({ initialEntries: ['/inbox'] }),
    parseSearch,
    stringifySearch,
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const link = () => findByRole(host, 'link', { name: `${notice.title} · Achievement proof` });
  const click = (element: HTMLElement) =>
    act(async () => {
      fireEvent.click(element);
    });
  try {
    await act(async () => {
      await router.load();
    });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
    });
    const target = { key: notice.key, version: String(notice.version), proofId: notice.proofId };
    const firstLink = await link();
    expect(queryByText(host, notice.description)).toBeNull();
    expect(queryByText(host, evidence.reference)).toBeNull();
    const href = new URL(firstLink.getAttribute('href')!, window.location.origin);
    expect(href.pathname).toBe('/achievements');
    expect(Object.fromEntries(href.searchParams)).toEqual(target);
    expect(href.href).not.toContain(evidence.reference);
    await click(firstLink);
    await findByRole(host, 'heading', { name: notice.title });
    expect(queryByText(host, notice.description)).not.toBeNull();
    const contributions = await findByRole(host, 'region', { name: 'Qualifying contributions' });
    const days = within(contributions).getAllByRole('list', { name: /UTC/ });
    expect(days).toHaveLength(2);
    expect(within(days[0]!).getByText(evidence.reference)).toBeDefined();
    expect(within(days[0]!).getByText('23:59:59.999')).toBeDefined();
    expect(within(days[1]!).getAllByText(evidence.reference)).toHaveLength(3);
    expect(within(days[1]!).getAllByText('00:00:00')).toHaveLength(2);
    expect(within(days[1]!).getByText('00:00:00.001')).toBeDefined();
    expect(within(days[1]!).getByText('Adopted catalogue correction')).toBeDefined();
    expect(Array.from(contributions.querySelectorAll('time'), (time) => time.dateTime)).toEqual(
      proof.evidence.map((entry) => entry.occurredAt),
    );
    expect(within(contributions).queryByRole('link')).toBeNull();
    expect(host.querySelector('header time')?.getAttribute('datetime')).toBe(notice.earnedAt);
    expect(router.state.matches.at(-1)?.search).toMatchObject({ parentHint: true });
    expect(readProof.mock.calls[0]?.[0].data).toEqual(target);
    expect(readMemberPage).not.toHaveBeenCalled();

    const navigation = within(await findByRole(host, 'navigation', { name: 'Achievement proof' }));
    const back = navigation.getByRole('link', { name: 'Back to inbox' });
    expect(back.getAttribute('href')).toBe('/inbox?selection=all');
    expect(navigation.getByRole('link', { name: 'All achievements' }).getAttribute('href')).toBe('/achievements');
    await click(back);
    await click(await link());
    await waitFor(() => expect(readProof).toHaveBeenCalledTimes(2));
    expect(queryByText(host, evidence.reference)).toBeNull();
    await act(async () => {
      client.setQueryData(sessionQueryKey, another);
    });
    await waitFor(() => expect(readProof).toHaveBeenCalledTimes(3));
    await act(async () => {
      lateOwner.resolve(ready);
      nextAccount.resolve({ state: 'denied', stage: 'kernel-request' });
    });
    await findByText(host, 'This achievement proof is unavailable.');
    expect(within(host).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(within(host).getByRole('link', { name: 'Back to inbox' }).getAttribute('href')).toBe('/inbox?selection=all');
    expect(queryByText(host, evidence.reference)).toBeNull();
    expect(queryByText(host, notice.title)).toBeNull();
    expect(readMemberPage).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
    mock.module('../src/kernel/client', () => kernel);
  }
});
