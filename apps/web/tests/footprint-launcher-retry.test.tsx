import { afterAll, expect, mock, test } from 'bun:test';
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import type { SubjectSlotSession } from '../src/library/subject-slot';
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
const unavailable = { state: 'unavailable', csrfToken: null, sessionUnavailable: true } as const;
let session: SubjectSlotSession = unavailable;
const readSubjectSlotSession = mock(async () => session);
const kernelClient = mock(() => {
  throw new Error('No Footprint request is authorized');
});
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () => new Request('https://site.test/my/footprints'),
  setResponseHeader() {},
}));
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/kernel/client', () => ({ kernelClient }));
mock.module('../src/library/subject-slot', () => ({ readSubjectSlotSession }));
const { readFootprints, importLauncherRun } = await import('../src/footprint/server');
const { RunSelection } = await import('../src/footprint/run-selection');
afterAll(() => mock.restore());

test('Footprints distinguish a failed session read from sign-out and refuse a different import owner', async () => {
  session = unavailable;
  expect(await readFootprints({ data: {} })).toEqual({ kind: 'unavailable' });
  session = { state: 'signed-out', csrfToken: null };
  expect(await readFootprints({ data: {} })).toEqual({ kind: 'signed-out' });
  const data = { ...owner, run };
  expect(await importLauncherRun({ data })).toEqual({ state: 'refused' });
  for (const [subject, csrfToken] of [
    ['other', owner.csrfToken],
    [owner.viewer, 'replacement'],
  ] as const) {
    session = { state: 'signed-in', subject, csrfToken, authorization: 'Bearer replacement' };
    expect(await importLauncherRun({ data })).toEqual({ state: 'refused' });
  }
  expect(kernelClient).not.toHaveBeenCalled();
});

test('a Launcher retry during a session outage keeps the original command and any acknowledged record', async () => {
  session = unavailable;
  const { client, host, root, close } = await mountDiscovery('/en/my/footprints');
  client.setQueryData(sessionQueryKey, { state: 'signed-in', subject: owner.viewer, csrfToken: owner.csrfToken });
  const row = { line: 2, run };
  const command = { ...owner, run };
  const reload = mock(async () => {});
  try {
    for (const held of [
      { state: 'retry' },
      { state: 'retry', id: '00000000-0000-7000-8000-000000000003' },
    ] as const) {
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
      readSubjectSlotSession.mockClear();
      const retry = [...host.querySelectorAll('button')].find((button) => button.textContent === m.footprint_retry());
      await act(async () => retry!.click());
      expect(readSubjectSlotSession).toHaveBeenCalledTimes(1);
      expect(report.mock.calls).toEqual([[row.line, held]]);
      expect(requests.current.get(row.line)).toBe(command);
    }
    expect(kernelClient).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  } finally {
    await close();
  }
});
