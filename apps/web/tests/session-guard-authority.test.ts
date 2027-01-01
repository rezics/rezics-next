import { expect, mock, test } from 'bun:test';
import * as start from '../.storybook/react-start';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const unavailableSession = async () => ({ state: 'unavailable', csrfToken: null, subject: null });
mock.module('../src/session/state', () => ({
  readSessionIdentity: unavailableSession,
}));

const { QueryClient } = await import('@tanstack/react-query');
const { sessionQuery } = await import('../src/session/query');
const { isSignedInPath, requirePrivatePageAccess, requireSignedIn } = await import('../src/session/guard');

const location = (publicHref = '/fr/settings?from=account#security') => ({ publicHref });
const signedIn = { state: 'signed-in', subject: 'reader-one', csrfToken: 'csrf-one' } as const;

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

test('the private proposal list belongs to its reader from the initial page read', () => {
  expect(isSignedInPath('/my/withdrawn-proposals')).toBe(true);
  expect(isSignedInPath('/zh-Hant/my/withdrawn-proposals/')).toBe(true);
  expect(isSignedInPath('/catalogue')).toBe(false);
  expect(isSignedInPath('/my/withdrawn-proposals/public')).toBe(false);
});

test('studio and Realm insights are private from the first localized page read', () => {
  for (const path of ['studio', 'conversations', 'realms/one', 'participation/one']) {
    expect(isSignedInPath(`/insights/${path}`)).toBe(true);
    expect(isSignedInPath(`/zh-Hant/insights/${path}`)).toBe(true);
  }
  expect(isSignedInPath('/fr/realms/by-address/insights')).toBe(false);
});

test('private writers and operators skip public exposure preparation without claiming nearby reading pages', () => {
  for (const prefix of ['', '/zh-Hant', '/fr']) {
    for (const path of [
      '/achievements',
      '/platform/achievements',
      '/moderation/publication-signals/place',
      '/discussions/new/place',
      '/subjects/work/publish/place/book',
    ]) {
      expect(isSignedInPath(prefix + path)).toBe(true);
      expect(isSignedInPath(prefix + path + '/')).toBe(true);
    }
    for (const path of [
      '/discussions',
      '/realms/place/discussions',
      '/subjects/work/publish',
      '/subjects/work/publish/overview',
      '/subjects/work/achievements',
      '/realms/by-address/achievements',
      '/editions/edition',
    ]) {
      expect(isSignedInPath(prefix + path)).toBe(false);
    }
  }
});

test('a successful guard-seeded observation admits the current signed-in page', async () => {
  const queryClient = client();
  try {
    queryClient.setQueryData(sessionQuery.queryKey, signedIn);
    await expect(requireSignedIn({ context: { queryClient }, location: location() })).resolves.toBeUndefined();
  } finally {
    queryClient.clear();
  }
});

test('a successful signed-in observation with explicit null CSRF admits read-only personal routes', async () => {
  const queryClient = client();
  try {
    queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'reader-one', csrfToken: null });
    await expect(requireSignedIn({ context: { queryClient }, location: location() })).resolves.toBeUndefined();
    expect(queryClient.getQueryState(sessionQuery.queryKey)?.status).toBe('success');
  } finally {
    queryClient.clear();
  }
});

test('ensureQueryData retained errored data cannot authorize a personal loader', async () => {
  const queryClient = client();
  try {
    queryClient.setQueryData(sessionQuery.queryKey, signedIn);
    await queryClient
      .fetchQuery({
        ...sessionQuery,
        queryFn: async () => {
          throw new Error('background session failure');
        },
        staleTime: 0,
      })
      .catch(() => undefined);

    expect(queryClient.getQueryData(sessionQuery.queryKey)).toEqual(signedIn);
    expect(queryClient.getQueryState(sessionQuery.queryKey)?.status).toBe('error');
    await expect(queryClient.ensureQueryData(sessionQuery)).resolves.toEqual(signedIn);
    expect(queryClient.getQueryState(sessionQuery.queryKey)?.status).toBe('error');
    await expect(requireSignedIn({ context: { queryClient }, location: location() })).rejects.toThrow(
      'session_unavailable',
    );
  } finally {
    queryClient.clear();
  }
});

test('a current signed-out observation preserves the localized document redirect and return target', async () => {
  const queryClient = client();
  try {
    queryClient.setQueryData(sessionQuery.queryKey, {
      state: 'signed-out',
      subject: null,
      csrfToken: null,
    });
    const settings = '/fr/settings?from=account';
    const shortcuts = ['#contribution-progress', '#muted-discussions', '#trash'];
    for (const hash of [
      '#security',
      ...shortcuts,
      '#contribution-progress-other',
      '#muted-discussions-other',
      '#trash?ticket=private',
    ]) {
      const target = shortcuts.includes(hash) ? settings + hash : settings;
      const access = requireSignedIn({ context: { queryClient }, location: location(settings + hash) });
      await expect(access).rejects.toMatchObject({
        options: {
          href: `/auth/sign-in?return_to=${encodeURIComponent(target)}`,
          statusCode: 302,
          reloadDocument: true,
        },
      });
    }
  } finally {
    queryClient.clear();
  }
});

test('the four reported private destinations are protected routes', () => {
  for (const path of ['/en/library', '/en/realms', '/en/settings', '/en/creator/sales'])
    expect(isSignedInPath(path)).toBe(true);
});

test('the localized Staff landing uses the private shell path', () => {
  expect(isSignedInPath('/en/platform/staff')).toBe(true);
  expect(isSignedInPath('/zh-Hant/platform/staff/')).toBe(true);
});

test('localized Check-in uses the private shell path', () => {
  expect(isSignedInPath('/en/check-in')).toBe(true);
  expect(isSignedInPath('/zh-Hant/check-in/')).toBe(true);
});

test('unavailable and malformed observations fail closed with the existing unavailable error', async () => {
  const queryClient = client();
  try {
    const malformedObservations: unknown[] = [
      { state: 'unavailable', subject: null, csrfToken: null },
      { state: 'signed-in', subject: null, csrfToken: 'csrf-without-subject' },
      { state: 'signed-in', subject: 'reader-one', csrfToken: ' ' },
      { state: 'signed-in', csrfToken: null },
      { state: 'signed-in', subject: 12, csrfToken: null },
      { state: 'signed-in', subject: 'reader-one' },
      { state: 'signed-in', subject: 'reader-one', csrfToken: false },
      { state: 'signed-in', subject: 'reader-one', csrfToken: undefined },
      { subject: 'reader-one', csrfToken: null },
      { state: 1, subject: 'reader-one', csrfToken: null },
      null,
      [],
    ];
    for (const observation of malformedObservations) {
      queryClient.setQueryData(sessionQuery.queryKey, observation);
      await expect(requireSignedIn({ context: { queryClient }, location: location() })).rejects.toThrow(
        'session_unavailable',
      );
    }
  } finally {
    queryClient.clear();
  }
});

test('private destination guards throw the native unavailable outcome before a private loader runs', async () => {
  const queryClient = client();
  try {
    queryClient.setQueryData(sessionQuery.queryKey, { state: 'unavailable', subject: null, csrfToken: null });
    await expect(requirePrivatePageAccess({ context: { queryClient }, location: location() })).rejects.toMatchObject({
      status: 503,
      code: 'session_unavailable',
    });
  } finally {
    queryClient.clear();
  }
});
