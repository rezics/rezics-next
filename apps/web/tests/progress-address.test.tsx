import { afterAll, expect, spyOn, test } from 'bun:test';
import { createKernelClient, type KernelClient } from '@rezics/client';
import { dirname } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as router from '@tanstack/react-router';
import {
  progressIndexAddress,
  progressSessionAddress,
  progressAddressIssue,
  correctProgressAddress,
  ProgressAddressError,
} from '../src/library/progress-address';
import { loadProgressIndex, loadProgressSession } from '../src/library/progress-reads';
import type { SessionEnv } from '../src/session/client';
import { m } from '../src/paraglide/messages.js';

const id = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const opaque = 'signed/position+without-decoding=';
const env = {
  SITE_ORIGINS: 'https://site.test',
  AUTH_ISSUER: 'https://auth.test',
  API_RESOURCE: 'https://kernel.test',
  WEBSITE_SCOPES: 'openid',
  WEBSITE_CLIENT_ID: 'web',
  WEBSITE_CLIENT_KEY: 'unused',
  SESSIONS: {
    idFromName: (name: string) => name,
    get: () => ({
      credential: async () => ({ status: 'active', accessToken: 'owner', subject: 'owner', csrfToken: null }),
    }),
  },
} as unknown as SessionEnv;
const request = () =>
  new Request('https://site.test/en/library/progress', {
    headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
  });

test('route and server address admission retain invalid operands and share native cursor bounds', () => {
  for (const malformed of ['', 123, null, ['page'], 'x'.repeat(4097), '\n']) {
    expect(progressAddressIssue(progressIndexAddress({ subjectId: id, cursor: malformed }))).toBe('cursor');
    for (const field of ['changes', 'units'])
      expect(progressAddressIssue(progressSessionAddress({ id, [field]: malformed }))).toBe(field);
  }
  expect(progressAddressIssue(progressIndexAddress({ subjectId: 'invalid' }))).toBe('subjectId');
  expect(progressAddressIssue(progressSessionAddress({ id: 'invalid' }))).toBe('id');
  expect(progressAddressIssue({ subjectId: id, cursor: 'x'.repeat(4096) })).toBeUndefined();
  expect(progressAddressIssue({ id, changes: opaque, units: opaque })).toBeUndefined();
  expect(progressAddressIssue(progressIndexAddress({}))).toBeUndefined();
  expect(progressAddressIssue(progressIndexAddress({ cursor: opaque }))).toBeUndefined();
  expect(correctProgressAddress({ subjectId: id, cursor: 'invalid' }, 'cursor')).toEqual({ subjectId: id });
  expect(correctProgressAddress({ subjectId: 'invalid', cursor: opaque }, 'subjectId', id)).toEqual({
    subjectId: id,
    cursor: opaque,
  });
  expect(correctProgressAddress({ id, changes: 'bad', units: opaque, logs: opaque }, 'changes')).toEqual({
    id,
    units: opaque,
    logs: opaque,
  });
  expect(correctProgressAddress({ id, changes: opaque, units: 'bad', logs: opaque }, 'units', 'new')).toEqual({
    id,
    changes: opaque,
    units: 'new',
    logs: opaque,
  });
});

test('invalid Progress addresses stop before any native request', async () => {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const call = new Request(input, init);
      calls.push(call);
      return Response.json({ code: 'unexpected_request' }, { status: 500 });
    },
  });
  for (const input of [
    { subjectId: 'invalid' },
    { subjectId: '' },
    { subjectId: id, cursor: 'x'.repeat(4097) },
    { state: 'retired' },
    { mode: 'unknown' },
    { state: 'active', profileId: 'legacy-fixed-v1' },
  ]) {
    expect((await loadProgressIndex(client, request(), env, input)).addressIssue).toBeDefined();
  }
  for (const input of [{ id: 'invalid' }, { id, changes: '' }, { id, units: 'x'.repeat(4097) }])
    await expect(loadProgressSession(client, request(), env, input)).rejects.toBeInstanceOf(ProgressAddressError);
  expect(calls).toHaveLength(0);
});

type DiscoveryPage = NonNullable<Awaited<ReturnType<KernelClient['progressSessionDiscovery']['get']>>['data']>;
const discoveryUrl = 'https://kernel.test/v1/progressSessionDiscovery';
const noSessions = { viewerState: 'signed_in', progressSessions: [], next: null } satisfies DiscoveryPage;

function discoveryFixture(
  respond: (url: URL) => Response,
  selectedSubject?: { id: string; type: string; label: string },
) {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { 'accept-language': 'fr' },
    fetch: (async (input, init) => {
      const call = new Request(input, init);
      calls.push(call);
      const url = new URL(call.url);
      expect(call.headers.get('authorization')).toBe('Bearer owner');
      expect(call.headers.get('accept-language')).toBe('fr');
      expect(call.method).toBe('GET');
      if (selectedSubject && url.href === `https://kernel.test/v1/subjects/${selectedSubject.id}`)
        return Response.json({ subject: selectedSubject, summary: selectedSubject });
      expect(url.origin + url.pathname).toBe(discoveryUrl);
      return respond(url);
    }) as typeof fetch,
  });
  return { calls, client };
}

test('owner-wide discovery reads exact native occurrences and distinguishes empty owner and filtered pages', async () => {
  const sessionId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
  const repeatId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
  const concealedId = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
  const concealedSubjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000005';
  const row = {
    id: sessionId,
    subjectId: id,
    versionSubjectId: null,
    mode: 'scalar_amount',
    unit: 'page',
    total: '100',
    amount: '40',
    locator: null,
    position: null,
    completedUnitCount: 0,
    state: 'active',
    revision: 2,
    startedAt: '2026-01-02T00:00:00Z',
    completedAt: null,
    subject: { id, type: 'schema:Book', label: 'La lecture' },
    versionSubject: null,
    presentation: {
      meaning: 'known',
      unitLabel: 'pages',
      structure: 'unverified',
      recording: { state: 'unavailable' },
    },
    allowedActions: {
      open: { allowed: true, reason: null },
      edit: { allowed: false, reason: 'not_authorized' },
      complete: { allowed: false, reason: 'not_authorized' },
      abandon: { allowed: false, reason: 'not_authorized' },
    },
  } satisfies DiscoveryPage['progressSessions'][number];
  const { calls, client } = discoveryFixture((url) =>
    Response.json(
      url.searchParams.has('cursor') || url.searchParams.has('mode')
        ? noSessions
        : ({
            viewerState: 'signed_in',
            progressSessions: [
              row,
              { ...row, id: repeatId, startedAt: '2026-01-01T00:00:00Z' },
              {
                ...row,
                id: concealedId,
                subjectId: concealedSubjectId,
                subject: null,
                startedAt: '2025-12-31T00:00:00Z',
              },
            ],
            next: opaque,
          } satisfies DiscoveryPage),
    ),
  );
  const owner = await loadProgressIndex(client, request(), env, {});
  expect(owner).toMatchObject({ signedIn: true, next: opaque });
  expect(owner.sessions.map(({ id, subjectId }) => [id, subjectId])).toEqual([
    [sessionId, id],
    [repeatId, id],
    [concealedId, concealedSubjectId],
  ]);
  expect(owner.sessions[0]).toMatchObject({
    amount: '40',
    meaning: 'known',
    recordingState: 'unavailable',
    unitLabel: 'pages',
    allowedActions: row.allowedActions,
  });
  expect(owner.sessions[2]).toMatchObject({
    subject: null,
    allowedActions: { open: { allowed: true, reason: null } },
  });
  const end = await loadProgressIndex(client, request(), env, { cursor: opaque });
  expect(end).toMatchObject({ signedIn: true, sessions: [], next: null, admittedCursor: opaque });
  const filtered = await loadProgressIndex(client, request(), env, { mode: 'cursor_position' });
  expect(filtered).toMatchObject({
    signedIn: true,
    mode: 'cursor_position',
    sessions: [],
    next: null,
    emptyKind: 'filtered-empty',
  });
  expect(calls.map((call) => Object.fromEntries(new URL(call.url).searchParams))).toEqual([
    { limit: '20' },
    { limit: '20', cursor: opaque },
    { limit: '20', mode: 'cursor_position' },
  ]);

  const empty = discoveryFixture(() => Response.json(noSessions));
  expect(await loadProgressIndex(empty.client, request(), env, {})).toMatchObject({
    signedIn: true,
    sessions: [],
    next: null,
    emptyKind: 'owner-empty',
  });
  expect(empty.calls).toHaveLength(1);
});

test('stale owner discovery restarts once with the same subject, typed filter and credential', async () => {
  const selectedSubject = { id, type: 'schema:Book', label: 'La lecture' };
  const { calls, client } = discoveryFixture(
    (url) =>
      url.searchParams.has('cursor')
        ? Response.json({ code: 'stale_cursor' }, { status: 409 })
        : Response.json(noSessions),
    selectedSubject,
  );
  const page = await loadProgressIndex(client, request(), env, { subjectId: id, state: 'completed', cursor: opaque });
  expect(page).toMatchObject({
    subjectId: id,
    state: 'completed',
    admittedCursor: null,
    cursorRestarted: true,
    emptyKind: 'filtered-empty',
    selectedSubject,
  });
  expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
    '/v1/progressSessionDiscovery',
    '/v1/progressSessionDiscovery',
    `/v1/subjects/${id}`,
  ]);
  expect(calls.slice(0, 2).map((call) => Object.fromEntries(new URL(call.url).searchParams))).toEqual([
    { subjectId: id, state: 'completed', limit: '20', cursor: opaque },
    { subjectId: id, state: 'completed', limit: '20' },
  ]);
});

test('owner discovery keeps refusal, unavailable and invalid or exhausted stale cursors out of empty results', async () => {
  for (const { status, code, expected, callCount } of [
    { status: 401, code: 'unauthorized', expected: { viewerState: 'signed_out' }, callCount: 1 },
    { status: 403, code: 'forbidden', expected: { viewerState: 'forbidden' }, callCount: 1 },
    { status: 503, code: 'unavailable', expected: { viewerState: 'unavailable' }, callCount: 1 },
    { status: 400, code: 'invalid_cursor', expected: { addressIssue: 'cursor' }, callCount: 1 },
    { status: 409, code: 'stale_cursor', expected: { staleContinuation: true }, callCount: 2 },
  ]) {
    const { calls, client } = discoveryFixture(() => Response.json({ code }, { status }));
    const operand = { profileId: 'retained-profile:v1', cursor: opaque };
    const page = await loadProgressIndex(client, request(), env, operand);
    expect(page).toMatchObject({ ...expected, profileId: operand.profileId, sessions: [], next: null });
    expect(page.emptyKind).toBeUndefined();
    expect(calls.map((call) => Object.fromEntries(new URL(call.url).searchParams))).toEqual(
      callCount === 1
        ? [{ ...operand, limit: '20' }]
        : [
            { ...operand, limit: '20' },
            { profileId: operand.profileId, limit: '20' },
          ],
    );
  }
});

test('native stale history recovery resets only its own position', async () => {
  const calls: URL[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const url = new URL(new Request(input, init).url);
      calls.push(url);
      if (url.pathname.endsWith('/changes'))
        return url.searchParams.has('cursor')
          ? Response.json({ code: 'stale_cursor', status: 409 }, { status: 409 })
          : Response.json({ changes: [], next: null });
      if (url.pathname.endsWith('/completedUnits')) return Response.json({ completedUnits: ['episode:7'], next: null });
      return Response.json({
        progressSession: { id, subjectId: id, mode: 'completed_units', unit: 'episode', state: 'active', revision: 1 },
      });
    },
  });
  const page = await loadProgressSession(client, request(), env, { id, changes: 'stale', units: opaque });
  expect(page).toMatchObject({ signedIn: true, unitsCursor: opaque, session: { changes: [], units: ['episode:7'] } });
  expect(page).not.toHaveProperty('changesCursor');
  expect(calls.filter((url) => url.pathname.endsWith('/changes')).map((url) => url.searchParams.get('cursor'))).toEqual(
    ['stale', null],
  );
  expect(
    calls.filter((url) => url.pathname.endsWith('/completedUnits')).map((url) => url.searchParams.get('cursor')),
  ).toEqual([opaque]);
});

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window();
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const navigations: unknown[] = [];
const routeSpy = spyOn(router, 'useRouter').mockReturnValue({
  navigate: (location: unknown) => {
    navigations.push(location);
    return Promise.resolve();
  },
} as unknown as ReturnType<typeof router.useRouter>);
const { ProgressAddressCorrection } = await import('../src/library/progress-address-correction');
afterAll(async () => {
  routeSpy.mockRestore();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  await window.happyDOM.close();
});

test('explicit correction retains the independent requested histories and pending operands', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const address = { id, changes: 'invalid', units: opaque, logs: 'logs-position' };
  try {
    await act(async () => root.render(<ProgressAddressCorrection address={address} issue="changes" pending />));
    expect([...host.querySelectorAll('input')].map((input) => input.value)).toEqual([
      id,
      'invalid',
      opaque,
      'logs-position',
    ]);
    expect([...host.querySelectorAll('button')].every((button) => button.disabled)).toBe(true);
    expect(navigations).toHaveLength(0);
    await act(async () => root.render(<ProgressAddressCorrection address={address} issue="changes" />));
    expect(host.textContent).toContain(
      m.library_progress_address_invalid({ field: m.library_progress_address_changes() }),
    );
    const form = host.querySelectorAll('form')[1]!;
    await act(async () => (form.querySelector('button[type="button"]') as HTMLButtonElement).click());
    expect(navigations).toEqual([
      { to: '/library/progress/$id', params: { id }, search: { units: opaque, logs: 'logs-position' } },
    ]);
    expect(host.textContent).not.toContain(m.library_progress_empty());
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
