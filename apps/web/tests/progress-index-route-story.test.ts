import { expect, test } from 'bun:test';
import { shelfArtwork } from '../src/kernel/fixtures/library-artwork';
import {
  progressInterfaceSubjectId,
  routes as progressInterfaceRoutes,
  setProgressInterfaceScenario,
} from '../src/kernel/fake/library-progress-interface';
import sessionRecording from '../src/kernel/recorded/library-progress-session.json';
import sessionsRecording from '../src/kernel/recorded/library-progress-sessions.json';
import {
  libraryProgressDiscoveryCursor,
  libraryProgressStoryLongSubjectLabel,
  libraryProgressStoryNextCursor,
  libraryProgressStoryRequestCursor,
  routes,
  setLibraryProgressStoryMode,
} from '../src/kernel/fake/library-progress-story';

const stored = (session: (typeof sessionsRecording.progressSessions)[number]) => [
  session.subjectId,
  session.mode,
  session.unit,
  session.amount,
  session.position,
  session.locator,
];

const onShelf = (row: (typeof sessionsRecording.progressSessions)[number]) => ({
  ...row,
  subject: { ...row.subject, cover: shelfArtwork(row.subjectId) },
});

test('the illustrated owner index keeps the exact session with a captured detail', async () => {
  const { id, subjectId } = sessionRecording.progressSession;
  const other = sessionsRecording.progressSessions.find((session) => session.subjectId !== subjectId)!;
  const list = routes.find((route) => route.method === 'GET' && route.path === '/v1/progressSessions')!;
  const journal = routes.find(
    (route) => route.method === 'GET' && route.path === `/v1/progressSessions/${id}/journal`,
  )!;
  const address = new URL('https://kernel.test/v1/progressSessions');
  address.searchParams.set('view', 'FULL');
  const read = () =>
    list.story!({
      request: new Request(address, { headers: { 'accept-language': 'fr' } }),
      recordings: {},
      match: null,
    });
  setLibraryProgressStoryMode('owner-index');
  try {
    address.searchParams.set('subjectId', subjectId);
    const session = onShelf(sessionsRecording.progressSessions.find((row) => row.id === id)!);
    expect(await read()).toEqual({ status: 200, progressSessions: [session], next: null });
    address.searchParams.set('presentation', 'FULL');
    const presentation = {
      meaning: 'known',
      unitLabel: 'chapitre',
      unitLabelLanguage: 'fr',
      unitCountForms: { one: 'chapitre', other: 'chapitres' },
      structure: 'unverified',
      recording: { state: 'unavailable' },
    };
    expect(await read()).toEqual({ status: 200, progressSessions: [{ ...session, presentation }], next: null });
    address.searchParams.set('cursor', 'old-window');
    expect(await read()).toEqual({ status: 409, code: 'stale_cursor' });
    address.searchParams.delete('cursor');
    address.searchParams.set('subjectId', other.subjectId);
    expect(await read()).toMatchObject({ status: 503, code: 'unavailable' });
    address.searchParams.delete('view');
    expect(await read()).toBeUndefined();
    expect(
      await journal.story!({
        request: new Request(`https://kernel.test/v1/progressSessions/${id}/journal`),
        recordings: {},
        match: null,
      }),
    ).toMatchObject({ status: 200, journal: { sessionId: id, revision: 0, reflection: null } });
    expect(routes.some((route) => route.path === `/v1/progressSessions/${other.id}/journal`)).toBe(false);
  } finally {
    setLibraryProgressStoryMode('recorded');
  }
});

test('the subject list keeps historical measures without detail recording rules', async () => {
  const list = progressInterfaceRoutes.find(
    (route) => route.method === 'GET' && route.path === '/v1/progressSessions',
  )!;
  const address = new URL('https://kernel.test/v1/progressSessions?view=FULL&presentation=FULL');
  address.searchParams.set('subjectId', progressInterfaceSubjectId);
  setProgressInterfaceScenario('unknown');
  try {
    const response = await list.story!({ request: new Request(address), recordings: {}, match: null });
    const historical = { structure: 'unverified', recording: { state: 'unavailable' } };
    const known = (unitLabel: string) => expect.objectContaining({ ...historical, meaning: 'known', unitLabel });
    if (!response) throw new Error('Progress list story declined the measured session');
    expect(response.progressSessions).toEqual([
      expect.objectContaining({
        presentation: known('chapter'),
        measures: [
          expect.objectContaining({ presentation: known('chapter') }),
          expect.objectContaining({ presentation: known('volume') }),
          expect.objectContaining({ presentation: { ...historical, meaning: 'unknown' } }),
        ],
      }),
    ]);
  } finally {
    setProgressInterfaceScenario();
  }
});

test('the owner discovery fixture keeps typed and opaque inputs on the discovery route', async () => {
  const [kokoro, genji] = sessionsRecording.progressSessions;
  const discovery = routes.find((route) => route.method === 'GET' && route.path === '/v1/progressSessionDiscovery')!;
  const oldList = routes.find((route) => route.method === 'GET' && route.path === '/v1/progressSessions')!;
  const address = new URL('https://kernel.test/v1/progressSessionDiscovery');
  const read = () => discovery.story!({ request: new Request(address), recordings: {}, match: null });
  const session = (row: typeof kokoro) =>
    expect.objectContaining({
      ...onShelf(row!),
      allowedActions: expect.objectContaining({ open: { allowed: true, reason: null } }),
    });

  setLibraryProgressStoryMode('owner-discovery');
  try {
    expect(await read()).toEqual({
      status: 200,
      viewerState: 'signed_in',
      progressSessions: [session(genji), session(kokoro)],
      next: null,
    });
    address.searchParams.set('state', 'active');
    expect(await read()).toMatchObject({ progressSessions: [session(genji)], next: libraryProgressDiscoveryCursor });
    address.searchParams.set('cursor', libraryProgressDiscoveryCursor);
    expect(await read()).toMatchObject({ progressSessions: [session(kokoro)], next: null });
    address.searchParams.set('cursor', 'older/opaque+==');
    expect(await read()).toEqual({ status: 409, code: 'stale_cursor' });
    address.searchParams.delete('cursor');
    expect(await read()).toMatchObject({ progressSessions: [session(genji)], next: libraryProgressDiscoveryCursor });

    address.searchParams.set('subjectId', kokoro!.subjectId);
    expect(await read()).toMatchObject({ progressSessions: [session(kokoro)], next: null });
    address.searchParams.delete('subjectId');
    address.searchParams.set('state', 'completed');
    expect(await read()).toEqual({ status: 200, viewerState: 'signed_in', progressSessions: [], next: null });

    setLibraryProgressStoryMode('owner-discovery-refused');
    expect(await read()).toEqual({ status: 403, code: 'forbidden' });
    expect(
      await oldList.story!({
        request: new Request('https://kernel.test/v1/progressSessions?view=FULL'),
        recordings: {},
        match: null,
      }),
    ).toBeUndefined();
  } finally {
    setLibraryProgressStoryMode('recorded');
  }
});

test('the routed Progress story uses constructed response examples without changing stored or private identity', async () => {
  const list = routes.find((route) => route.method === 'GET' && route.path === '/v1/progressSessions')!;
  const address = new URL('https://kernel.test/v1/progressSessions');
  address.searchParams.set('subjectId', sessionsRecording.progressSessions[0]!.subjectId);
  address.searchParams.set('view', 'FULL');
  address.searchParams.set('presentation', 'FULL');
  address.searchParams.set('cursor', libraryProgressStoryRequestCursor);
  setLibraryProgressStoryMode('constructed-unknown-identity');
  try {
    const response = (await list.story!({ request: new Request(address), recordings: {}, match: null })) as unknown as {
      progressSessions: typeof sessionsRecording.progressSessions;
      next: string;
    };
    const rows = response.progressSessions;
    expect([address.searchParams.get('subjectId'), address.searchParams.get('cursor')]).toEqual([
      sessionsRecording.progressSessions[0]!.subjectId,
      libraryProgressStoryRequestCursor,
    ]);
    expect(response.next).toBe(libraryProgressStoryNextCursor);
    expect(rows.map(stored)).toEqual(sessionsRecording.progressSessions.map(stored));
    expect(rows.map((row) => row.subject?.id ?? null)).toEqual(
      sessionsRecording.progressSessions.map((row) => row.subject?.id ?? null),
    );
    expect(rows.every((row) => !('unitLabel' in row) && !('presentation' in row))).toBe(true);
    expect(rows[0]!.subject?.label).toBe(libraryProgressStoryLongSubjectLabel);
  } finally {
    setLibraryProgressStoryMode('recorded');
  }
});
