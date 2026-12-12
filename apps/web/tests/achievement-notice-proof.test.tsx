import { afterAll, expect, mock, test } from 'bun:test';
import { findByRole, findByText, fireEvent, queryByText, waitFor } from '@testing-library/dom';
import { act } from 'react';
import type {
  AchievementNoticeProof,
  AchievementNoticeProofTarget,
  AchievementUnlockNotice,
} from '../src/features/achievements/contracts';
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
    evidence: [evidence],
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
  const parent = createRootRouteWithContext<{ queryClient: typeof client }>()({});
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
  const link = () => findByRole(host, 'link', { name: `View achievement proof for ${notice.title}` });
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
    const href = new URL(firstLink.getAttribute('href')!, window.location.origin);
    expect(href.pathname).toBe('/achievements');
    expect(Object.fromEntries(href.searchParams)).toEqual(target);
    expect(href.href).not.toContain(evidence.reference);
    await click(firstLink);
    await findByRole(host, 'heading', { name: notice.title });
    await findByText(host, evidence.reference);
    expect(readProof.mock.calls[0]?.[0].data).toEqual(target);
    expect(readMemberPage).not.toHaveBeenCalled();

    await click(await findByRole(host, 'link', { name: 'Back to Inbox' }));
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
