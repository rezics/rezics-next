import { afterAll, beforeEach, expect, mock, test } from 'bun:test';
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import { duringPublicCacheRender, PublicCacheReadError } from '../src/security/page-cache';
import { SESSION_COOKIE } from '../src/session/cookies';
import { m } from '../src/paraglide/messages.js';
import { sessionQueryKey } from '../src/session/browser-state';
import { mountDiscovery } from './support/discovery-dom';

const owner = { viewer: 'player', csrfToken: 'session' };
const run = {
  originId: '00000000-0000-4000-8000-000000000001',
  targetId: '00000000-0000-7000-8000-000000000002',
  startedAt: '2026-04-01T09:00:00.000Z',
  endedAt: '2026-04-01T09:01:00.000Z',
  durationSeconds: 60,
};
const sessionId = 's'.repeat(43);
const site = 'https://activity.test';
const request = new Request(`${site}/my/footprints`, {
  headers: { cookie: `${SESSION_COOKIE}=${sessionId}`, authorization: 'Bearer explicit' },
});
type Lookup =
  | { status: 'active'; subject: string; csrfToken: string | null; accessToken: string }
  | { status: 'absent' | 'unavailable' };
let session: Lookup = { status: 'unavailable' };
let incoming = request;
const credential = mock(async () => session);
const idFromName = mock((name: string) => name);
const env = {
  PUBLIC_ORIGIN: 'https://main.test',
  AUTH_ISSUER: 'https://auth.test',
  API_RESOURCE: 'https://kernel.test',
  WEBSITE_SCOPES: 'footprint:read footprint:write',
  WEBSITE_CLIENT_ID: 'footprint-test',
  WEBSITE_CLIENT_KEY: 'unused',
  SESSIONS: { idFromName, get: () => ({ credential }) },
};
const page = { entries: [], next: null };
const readPage = mock(async (_options: { fetch: { signal: AbortSignal } }) => ({ data: page }));
const kernelClient = mock((_locale: undefined, _authorization: string) => ({ footprints: { get: readPage } }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () => incoming,
  setResponseHeader() {},
}));
mock.module('cloudflare:workers', () => ({ env }));
mock.module('../src/kernel/client', () => ({ kernelClient }));
const { readFootprints, importLauncherRun } = await import('../src/footprint/server');
const { RunSelection } = await import('../src/footprint/run-selection');
beforeEach(() => {
  incoming = request;
  session = { status: 'unavailable' };
  credential.mockClear();
  idFromName.mockClear();
  kernelClient.mockClear();
  readPage.mockClear();
});
afterAll(() => mock.restore());

test('Launcher reads the current site again on the same request and dispatches only with its fresh credential', async () => {
  const data = { runTimeline: true, targetId: run.targetId };
  session = { status: 'active', subject: owner.viewer, csrfToken: null, accessToken: 'first' };
  expect(await readFootprints({ data })).toEqual({
    kind: 'ready',
    viewer: owner.viewer,
    csrfToken: null,
    page,
    totals: null,
    providers: null,
  });
  expect(await importLauncherRun({ data: { ...owner, run } })).toEqual({ state: 'refused' });
  session = { status: 'active', subject: 'other', csrfToken: 'changed', accessToken: 'second' };
  expect(await readFootprints({ data })).toEqual({
    kind: 'ready',
    viewer: 'other',
    csrfToken: 'changed',
    page,
    totals: null,
    providers: null,
  });
  credential.mockRejectedValueOnce(new Error('Session unavailable'));
  expect(await importLauncherRun({ data: { ...owner, run } })).toEqual({ state: 'retry' });
  expect(credential).toHaveBeenCalledTimes(4);
  expect(idFromName.mock.calls).toEqual(Array(4).fill([`site:${site}:${sessionId}`]));
  expect(kernelClient.mock.calls).toEqual([
    [undefined, 'Bearer first'],
    [undefined, 'Bearer second'],
  ]);
  expect(readPage).toHaveBeenCalledTimes(2);
  for (const [options] of readPage.mock.calls) expect(options.fetch.signal).toBe(request.signal);
});

test('Footprint admission checks configuration before cookies and keeps public-render failures visible', async () => {
  const data = { ...owner, run };
  env.WEBSITE_CLIENT_ID = '';
  try {
    await duringPublicCacheRender(request, async () => {
      expect(await readFootprints({ data: {} })).toEqual({ kind: 'unavailable' });
      expect(await importLauncherRun({ data })).toEqual({ state: 'refused' });
    });
  } finally {
    env.WEBSITE_CLIENT_ID = 'footprint-test';
  }
  await expect(duringPublicCacheRender(request, () => readFootprints({ data: {} }))).rejects.toBeInstanceOf(
    PublicCacheReadError,
  );
  for (const cookie of ['', `${SESSION_COOKIE}=invalid`]) {
    incoming = new Request(request.url, { headers: { cookie } });
    expect(await readFootprints({ data: {} })).toEqual({ kind: 'signed-out' });
    expect(await importLauncherRun({ data })).toEqual({ state: 'refused' });
  }
  expect(idFromName).not.toHaveBeenCalled();
  expect(credential).not.toHaveBeenCalled();
  expect(kernelClient).not.toHaveBeenCalled();
});

test('Footprints distinguish a failed session read from sign-out and refuse a different import owner', async () => {
  expect(await readFootprints({ data: {} })).toEqual({ kind: 'unavailable' });
  session = { status: 'absent' };
  expect(await readFootprints({ data: {} })).toEqual({ kind: 'signed-out' });
  const data = { ...owner, run };
  expect(await importLauncherRun({ data })).toEqual({ state: 'refused' });
  for (const [subject, csrfToken] of [
    ['other', owner.csrfToken],
    [owner.viewer, 'replacement'],
  ] as const) {
    session = { status: 'active', subject, csrfToken, accessToken: 'replacement' };
    expect(await importLauncherRun({ data })).toEqual({ state: 'refused' });
  }
  expect(kernelClient).not.toHaveBeenCalled();
});

test('a Launcher retry during a session outage keeps the original command and any acknowledged record', async () => {
  const { client, host, root, close } = await mountDiscovery('/en/my/footprints');
  client.setQueryData(sessionQueryKey, { state: 'signed-in', subject: owner.viewer, csrfToken: owner.csrfToken });
  const row = { line: 2, run };
  const command = { ...owner, run };
  const reload = mock(async () => {});
  try {
    for (const held of [{ state: 'retry' }, { state: 'retry', id: '00000000-0000-7000-8000-000000000003' }] as const) {
      const requests = { current: new Map([[row.line, command]]) };
      const report = mock();
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <RunSelection
              {...owner}
              title="Game"
              targetId={run.targetId}
              rows={[row]}
              requests={requests}
              outcomes={new Map([[row.line, held]])}
              report={report}
              reload={reload}
              busy={false}
              disabled={false}
              stale={false}
              device={undefined}
              software={undefined}
              chosen={[]}
              choose={() => {}}
              setBusy={() => {}}
              back={() => {}}
            />
          </QueryClientProvider>,
        ),
      );
      credential.mockClear();
      const label = 'id' in held ? m.footprint_record_retry() : m.footprint_retry();
      const retry = [...host.querySelectorAll('button')].find((button) => button.textContent === label);
      await act(async () => retry!.click());
      expect(credential).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledWith([[row.line, held]]);
      expect(requests.current.get(row.line)).toBe(command);
    }
    expect(kernelClient).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  } finally {
    await close();
  }
});
