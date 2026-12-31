import { installReactGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient, type KernelClient } from '@rezics/client';
import type { LibraryProfile } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Release } from '../src/subject/definitions';
import type { ConfiguredLibraryVisit, VisitProgress } from '../src/library/configured-profile-controls/visit';
import {
  CONFIGURED_PAGE_ROW_CAP,
  CONFIGURED_VISIT_NATIVE_CALLS,
  observeLibraryWork,
} from '../src/library/configured-profile-controls/cost';
import * as start from '../.storybook/react-start';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;

mock.module('@tanstack/react-start', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/session/request', () => ({
  prepareSession: async () => false,
  viewerCredential: (request: Request) => request.headers.get('authorization'),
  requestCsrfToken: (request: Request) => request.headers.get('x-csrf-token'),
  sessionSubject: () => 'owner-1',
}));
mock.module('../src/library/copies-actions', () => ({
  createCopy() {},
  updateCopy() {},
  deleteCopy() {},
  readCopySubject() {},
  readCopyDetail() {},
  undoCopy() {},
}));
mock.module('../src/library/copies-page', () => ({
  CopyForm: () => createElement('div', { 'data-copy-form': '1' }),
}));
const headers = spyOn(await import('../src/session/browser-state'), 'csrfHeaders').mockImplementation(() => ({
  'X-CSRF-Token': 'csrf',
}));
afterAll(() => {
  headers.mockRestore();
});
mock.module('../src/threads/authoring-departure', () => ({ useAuthoringDeparture() {} }));
let copyListAllowed = true;
const allowed = (operation: string) => operation !== 'copy.list' || copyListAllowed;
mock.module('../src/kernel/exposure', () => ({
  Exposure: ({ children }: { children: ReactNode }) => createElement(Fragment, null, children),
  useOperation: allowed,
}));
mock.module('../src/library/workspace/library-workspace-admission', () => ({
  useLibraryWorkspaceAdmission: () => ({ store: { allowed } }),
}));

const startCalls: { data: unknown; headers: unknown }[] = [];
const recordCalls: unknown[] = [];
let startResult: { ok: true; id: string } | { ok: false; reason: string } = { ok: false, reason: 'unavailable' };
let recordResult:
  | { ok: true; session: { id: string; revision: number; amount: string } }
  | { ok: false; reason: string } = { ok: false, reason: 'conflict' };
mock.module('../src/library/activity/progress/progress-server', () => ({
  startProgressSession: async (input: { data: unknown; headers: unknown }) => {
    startCalls.push(input);
    return startResult;
  },
  recordProgressSession: async (input: { data: unknown; headers: unknown }) => {
    recordCalls.push(input);
    return recordResult;
  },
}));
mock.module('../src/library/configured-profile-controls/actions', () => ({
  readConfiguredLibraryVisit: async () => ({ state: 'unavailable', work: { nativeCallCount: 0 } }),
  readConfiguredProgressHistory: async () => ({ signedIn: false, idempotencyKey: id(9) }),
}));

const { loadConfiguredLibraryVisit } = await import('../src/library/configured-profile-controls/visit');
const { readConfiguredProfileCapabilities, MANGA_SERIES_TYPE, MANGA_VOLUME_TYPE } =
  await import('../src/library/configured-profile-controls/capabilities');
const { ConfiguredProfileControls, ConfiguredLibraryVisitView } =
  await import('../src/library/configured-profile-controls/view');
const { ConfiguredProgressPanel } = await import('../src/library/configured-profile-controls/progress-panel');
const { createGuardedCommand, dispatchGuardedCommand, progressWriteOutcome } =
  await import('../src/library/configured-profile-controls/commands');
const { m } = await import('../src/paraglide/messages.js');

test('counting an installed client call preserves the exact Library request', async () => {
  const calls: string[] = [];
  const requests: Request[] = [];
  const native = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json({ copies: [], next: null });
    },
  });
  const client = observeLibraryWork(native, (name) => calls.push(name));
  const response = await client.copies.get({
    query: { limit: '20', subjectId: id(1) },
    headers: { authorization: 'Bearer owner-token' },
  });
  expect(response.status).toBe(200);
  expect(calls).toEqual(['copies.get']);
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]!.url).pathname).toBe('/v1/copies');
  expect(new URL(requests[0]!.url).searchParams.get('subjectId')).toBe(id(1));
  expect(requests[0]!.headers.get('authorization')).toBe('Bearer owner-token');
});

const SERIES = id(1);
const VOLUME = id(2);
const OTHER = id(3);

function unit(unitId: string, label: string) {
  return {
    id: unitId,
    labels: { en: label },
    minimum: '0',
    precision: 0,
    totalPolicy: 'optional' as const,
    identity: { kind: 'none' as const },
    structure: { kind: 'none' as const },
  };
}

function mangaProfile(profileId: string, statePrefix: string, unitId: string, unitLabel: string): LibraryProfile {
  return {
    id: profileId,
    entryStateSet: {
      id: `${profileId}-states`,
      states: [
        { id: `${statePrefix}-reading`, labels: { en: `${statePrefix} reading` }, role: 'active' },
        { id: `${statePrefix}-completed`, labels: { en: `${statePrefix} completed` }, role: 'completed' },
      ],
    },
    progress: { allowed: [{ mode: 'scalar_amount', units: [unit(unitId, unitLabel)] }] },
    copies: {
      kinds: [
        {
          id: 'physical',
          labels: { en: 'Physical' },
          statuses: [
            { id: 'owned', labels: { en: 'Owned' } },
            { id: 'lent', labels: { en: 'Lent' } },
          ],
        },
        {
          id: 'digital',
          labels: { en: 'Digital' },
          statuses: [{ id: 'owned', labels: { en: 'Owned digital' } }],
        },
      ],
    },
    importSources: [],
  };
}

const seriesProfile = mangaProfile('manga.series', 'series', 'chapter', 'Chapters');
const volumeProfile = mangaProfile('manga.volume', 'volume', 'page', 'Pages');
const release = {
  types: {
    [MANGA_SERIES_TYPE]: { library: { profileId: 'manga.series' } },
    [MANGA_VOLUME_TYPE]: { library: { profileId: 'manga.volume' } },
  },
  properties: {},
  libraryProfiles: { 'manga.series': seriesProfile, 'manga.volume': volumeProfile },
} as unknown as Release;
const bareRelease = {
  types: { [MANGA_SERIES_TYPE]: {}, [MANGA_VOLUME_TYPE]: {} },
  properties: {},
} as unknown as Release;

const knownPresentation = {
  meaning: 'known' as const,
  structure: 'unverified' as const,
  recording: { state: 'supported' as const, inputRules: { step: '1', total: 'optional' as const } },
  unitLabel: 'Chapters',
  unitLabelLanguage: 'en',
};

type RawCopy = {
  id: string;
  subjectId: string;
  kind: string;
  status: string;
  revision: number;
  location: string | null;
  source: string | null;
  acquiredOn: string | null;
  disposedOn: string | null;
  note: string | null;
};
type RawSession = {
  id: string;
  subjectId: string;
  mode: 'scalar_amount';
  unit: string;
  amount: string | null;
  total: string | null;
  state: 'active' | 'completed';
  revision: number;
  presentation?: typeof knownPresentation;
};
type Store = {
  entries: Map<string, { subjectId: string; state: string; revision: number }>;
  copies: RawCopy[];
  sessions: RawSession[];
};

function pageSlice<T>(items: T[], cursor: string | undefined, limit: number) {
  const start = cursor ? Number(cursor) || 0 : 0;
  const slice = items.slice(start, start + limit);
  return { slice, next: start + limit < items.length ? String(start + limit) : null };
}

function kernel(store: Store): KernelClient {
  return {
    libraryEntries: ({ subjectId }: { subjectId: string }) => ({
      get: async () => {
        const entry = store.entries.get(subjectId);
        if (!entry) return { status: 404, data: null, error: { status: 404 } };
        return { status: 200, data: { libraryEntry: entry }, error: null };
      },
    }),
    copies: {
      get: async (options: { query?: { subjectId?: string; cursor?: string; limit?: number } }) => {
        const subjectId = options.query?.subjectId;
        const matched = store.copies.filter((copy) => !subjectId || copy.subjectId === subjectId);
        const { slice, next } = pageSlice(matched, options.query?.cursor, options.query?.limit ?? 100);
        return { status: 200, data: { copies: slice, next }, error: null };
      },
    },
    progressSessionDiscovery: {
      get: async (options: { query?: { subjectId?: string; cursor?: string; state?: string; limit?: number } }) => {
        const subjectId = options.query?.subjectId;
        const matched = store.sessions.filter(
          (session) => session.subjectId === subjectId && session.state === options.query?.state,
        );
        const { slice, next } = pageSlice(matched, options.query?.cursor, options.query?.limit ?? 100);
        return { status: 200, data: { viewerState: 'signed_in', progressSessions: slice, next }, error: null };
      },
    },
  } as KernelClient;
}

function copyRow(n: number, subjectId: string, kind = 'physical'): RawCopy {
  return {
    id: id(100 + n),
    subjectId,
    kind,
    status: 'owned',
    revision: 1,
    location: null,
    source: null,
    acquiredOn: null,
    disposedOn: null,
    note: `note-${n}`,
  };
}

function sessionRow(n: number, subjectId: string, amount: string | null, unitId: string): RawSession {
  return {
    id: id(200 + n),
    subjectId,
    mode: 'scalar_amount',
    unit: unitId,
    amount,
    total: null,
    state: 'active',
    revision: 3,
    presentation: { ...knownPresentation, unitLabel: unitId === 'page' ? 'Pages' : 'Chapters' },
  };
}

function populate(
  unrelated: number,
  selected: { copies: RawCopy[]; sessions: RawSession[]; entryState?: string },
): Store {
  const copies = [...selected.copies];
  const sessions = [...selected.sessions];
  for (let i = 0; i < unrelated; i++) {
    copies.push(copyRow(i, OTHER, i % 2 ? 'digital' : 'physical'));
    sessions.push(sessionRow(i, OTHER, String(i), 'chapter'));
  }
  const entries = new Map<string, { subjectId: string; state: string; revision: number }>();
  if (selected.entryState) entries.set(SERIES, { subjectId: SERIES, state: selected.entryState, revision: 4 });
  entries.set(VOLUME, { subjectId: VOLUME, state: 'volume-reading', revision: 2 });
  return { entries, copies, sessions };
}

function request() {
  return new Request('https://site.test/en/library', {
    headers: { authorization: 'Bearer owner-token', 'x-csrf-token': 'csrf', 'accept-language': 'en' },
  });
}

async function visit(
  type: string,
  subjectId: string,
  store: Store,
  extra: { copyCursor?: string; sessionCursor?: string; release?: Release } = {},
) {
  return loadConfiguredLibraryVisit(
    kernel(store),
    request(),
    {},
    {
      subjectId,
      type,
      locale: 'en',
      ...(extra.copyCursor ? { copyCursor: extra.copyCursor } : {}),
      ...(extra.sessionCursor ? { sessionCursor: extra.sessionCursor, sessionUnit: 'chapter' } : {}),
    },
    extra.release ?? release,
  );
}

function markup(loaded: ConfiguredLibraryVisit, subject: { id: string; type: string; label: string }) {
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(ConfiguredProfileControls, {
        subject,
        locale: 'en',
        session: { state: 'signed-in', subject: 'owner-1', csrfToken: 'csrf' },
        returnTo: '/en/subjects/series',
        visit: loaded,
        release,
      }),
    ),
  );
}

test('series and volume resolve distinct profiles, units and copy targets', async () => {
  const seriesCaps = readConfiguredProfileCapabilities(release, MANGA_SERIES_TYPE, 'en');
  const volumeCaps = readConfiguredProfileCapabilities(release, MANGA_VOLUME_TYPE, 'en');
  expect(seriesCaps.state).toBe('ready');
  expect(volumeCaps.state).toBe('ready');
  if (seriesCaps.state !== 'ready' || volumeCaps.state !== 'ready') return;
  expect(seriesCaps.identity).toBe('series');
  expect(volumeCaps.identity).toBe('volume');
  expect(seriesCaps.measure?.unit.id).toBe('chapter');
  expect(volumeCaps.measure?.unit.id).toBe('page');
  expect(seriesCaps.states.map((state) => state.id)).toEqual(['series-reading', 'series-completed']);
  expect(volumeCaps.states.map((state) => state.id)).toEqual(['volume-reading', 'volume-completed']);
  expect(seriesCaps.copies.kinds.map((kind) => kind.id)).toEqual(['physical', 'digital']);
  const store = populate(8, {
    copies: [copyRow(900, SERIES, 'physical'), copyRow(901, SERIES, 'digital')],
    sessions: [sessionRow(900, SERIES, '12', 'chapter')],
    entryState: 'series-reading',
  });
  store.copies.push(copyRow(902, VOLUME, 'physical'));
  store.sessions.push(sessionRow(902, VOLUME, '40', 'page'));
  const seriesVisit = await visit(MANGA_SERIES_TYPE, SERIES, store);
  const volumeVisit = await visit(MANGA_VOLUME_TYPE, VOLUME, store);
  expect(seriesVisit.state).toBe('ready');
  expect(volumeVisit.state).toBe('ready');
  if (seriesVisit.state !== 'ready' || volumeVisit.state !== 'ready') return;
  expect(seriesVisit.identity).toBe('series');
  expect(volumeVisit.identity).toBe('volume');
  expect(seriesVisit.entry.meaning === 'current' && seriesVisit.entry.state).toBe('series-reading');
  expect(volumeVisit.entry.meaning === 'current' && volumeVisit.entry.state).toBe('volume-reading');
  expect(seriesVisit.progress.meaning === 'recorded' && seriesVisit.progress.measure.unit.id).toBe('chapter');
  expect(volumeVisit.progress.meaning === 'recorded' && volumeVisit.progress.measure.unit.id).toBe('page');
  expect(seriesVisit.copies.items.map((item) => item.id)).toEqual([id(1000), id(1001)]);
  expect(volumeVisit.copies.items.map((item) => item.id)).toEqual([id(1002)]);
  const html = markup(seriesVisit, { id: SERIES, type: MANGA_SERIES_TYPE, label: 'One Piece' });
  expect(html).toContain(m.library_configured_series());
  expect(html).toContain('series reading');
  expect(html).not.toContain('volume reading');
});

test('unavailable release, unsupported manga type, refused owner read and historical state stay distinct', async () => {
  const store = populate(0, {
    copies: [copyRow(1, SERIES)],
    sessions: [sessionRow(1, SERIES, '3', 'chapter')],
    entryState: 'planned',
  });
  const missing = await loadConfiguredLibraryVisit(
    kernel(store),
    request(),
    {},
    { subjectId: SERIES, type: MANGA_SERIES_TYPE, locale: 'en' },
    undefined,
  );
  expect(missing).toMatchObject({ state: 'unavailable', work: { nativeCallCount: 0 } });
  const unsupported = await visit(MANGA_SERIES_TYPE, SERIES, store, { release: bareRelease });
  expect(unsupported).toMatchObject({ state: 'unsupported', identity: 'series', work: { nativeCallCount: 0 } });
  expect(markup(unsupported, { id: SERIES, type: MANGA_SERIES_TYPE, label: 'One Piece' })).toContain(
    m.library_configured_unsupported(),
  );
  const refusedClient = {
    ...kernel(store),
    libraryEntries: () => ({
      get: async () => ({ status: 403, data: null, error: { status: 403 } }),
    }),
  } as KernelClient;
  const refused = await loadConfiguredLibraryVisit(
    refusedClient,
    request(),
    {},
    { subjectId: SERIES, type: MANGA_SERIES_TYPE, locale: 'en' },
    release,
  );
  expect(refused.state).toBe('refused');
  expect(markup(refused, { id: SERIES, type: MANGA_SERIES_TYPE, label: 'One Piece' })).toContain(
    m.library_configured_refused(),
  );
  const historical = await visit(MANGA_SERIES_TYPE, SERIES, store);
  expect(historical.state === 'ready' && historical.entry.meaning).toBe('historical');
  if (historical.state === 'ready') expect(historical.entry.state).toBe('planned');
  const html = markup(historical, { id: SERIES, type: MANGA_SERIES_TYPE, label: 'One Piece' });
  expect(html).toContain(m.library_configured_historical());
  expect(html).toContain(m.library_configured_admitted_states());
});

test('zero amount, absent amount and absent session are distinct single-manual meanings', async () => {
  const zeroStore = populate(0, {
    copies: [],
    sessions: [sessionRow(1, SERIES, '0', 'chapter')],
    entryState: 'series-reading',
  });
  const zero = await visit(MANGA_SERIES_TYPE, SERIES, zeroStore);
  expect(zero.state === 'ready' && zero.progress.meaning).toBe('zero');
  expect(markup(zero, { id: SERIES, type: MANGA_SERIES_TYPE, label: 'One Piece' })).toContain(
    m.library_configured_progress_zero(),
  );
  const emptyAmount = populate(0, {
    copies: [],
    sessions: [sessionRow(1, SERIES, null, 'chapter')],
    entryState: 'series-reading',
  });
  const cleared = await visit(MANGA_SERIES_TYPE, SERIES, emptyAmount);
  expect(cleared.state === 'ready' && cleared.progress.meaning).toBe('absent');
  if (cleared.state === 'ready' && cleared.progress.meaning === 'absent')
    expect(cleared.progress.session?.id).toBe(id(201));
  expect(markup(cleared, { id: SERIES, type: MANGA_SERIES_TYPE, label: 'One Piece' })).toContain(
    m.library_configured_absent_progress(),
  );
  const noSession = populate(0, { copies: [], sessions: [], entryState: 'series-reading' });
  const absent = await visit(MANGA_SERIES_TYPE, SERIES, noSession);
  expect(absent.state === 'ready' && absent.progress.meaning).toBe('absent');
  if (absent.state === 'ready' && absent.progress.meaning === 'absent') expect(absent.progress.session).toBeUndefined();
});

test('a released copy-only Subject needs only the owner inventory and distinguishes platforms privately', async () => {
  const copies = ['Juniper Arcade', 'Lantern Quay'].map((platformLabel, index) => ({
    ...copyRow(index, SERIES, 'digital'),
    platformId: id(820 + index),
    platformLabel,
    platformAccount: 'Weekend player',
  }));
  const store = populate(0, { copies, sessions: [] });
  for (const type of ['schema:SoftwareApplication', 'schema:MusicAlbum', MANGA_VOLUME_TYPE]) {
    const loaded = await visit(type, SERIES, store, { release: bundledRelease });
    expect(loaded).toMatchObject({
      state: 'ready',
      entry: { meaning: 'unsupported' },
      progress: { meaning: 'unsupported' },
      work: { nativeCalls: ['copies.get'], nativeCallCount: 1, pageRows: 2 },
    });
    const html = markup(loaded, { id: SERIES, type, label: 'After the Rain' });
    expect(html).toContain(m.library_configured_add_copy());
    for (const copy of copies) expect(html).toContain(copy.platformLabel);
    expect(html).not.toContain('Weekend player');
    expect(html).not.toContain(m.library_configured_absent_state());
    expect(html).not.toContain(m.library_configured_progress_heading());
  }
});

test('released work profiles keep their exact manual Progress choices', () => {
  const releasedPairs = [
    ['schema:VideoGame', 'minute'],
    ['schema:TVSeries', 'episode'],
    ['schema:Book', 'page'],
  ] as const;
  for (const [type, unitId] of releasedPairs) {
    expect(readConfiguredProfileCapabilities(bundledRelease, type, 'en')).toMatchObject({
      state: 'ready',
      identity: null,
      measure: { mode: 'scalar_amount', unit: { id: unitId } },
    });
  }
  expect(readConfiguredProfileCapabilities(bundledRelease, 'schema:Person', 'en')).toEqual({
    state: 'unsupported',
    identity: null,
  });
});

test('game Progress resumes a percent-only session on the minute-first profile without Copy admission', async () => {
  const store = populate(0, {
    copies: [copyRow(1, SERIES)],
    sessions: [sessionRow(1, SERIES, '12', 'percent')],
    entryState: 'in_progress',
  });
  const type = 'schema:VideoGame';
  const load = (subjectType: string) =>
    loadConfiguredLibraryVisit(
      kernel(store),
      request(),
      {},
      { subjectId: SERIES, type: subjectType, locale: 'en', scope: 'progress' },
      bundledRelease,
    );
  const loaded = await load(type);
  expect(loaded).toMatchObject({
    state: 'ready',
    identity: null,
    entry: { meaning: 'current', state: 'in_progress' },
    progress: {
      meaning: 'recorded',
      session: { id: id(201), unit: 'percent' },
      rules: { min: '0', max: '100', step: '0.01', total: 'forbidden' },
    },
    work: { nativeCalls: ['libraryEntries.get', 'progressSessionDiscovery.get'], nativeCallCount: 2 },
  });
  expect(await load('schema:Person')).toMatchObject({ state: 'unsupported', work: { nativeCallCount: 0 } });

  copyListAllowed = false;
  try {
    const html = markup(loaded, { id: SERIES, type, label: 'A visual novel' });
    expect(html).toContain(m.library_configured_progress_heading());
    expect(html).toContain(`href="/en/library/progress/${id(201)}"`);
    expect(html).not.toContain(m.library_configured_series());
    expect(html).not.toContain('data-copy-form');
  } finally {
    copyListAllowed = true;
  }
});

test('a partial active-session page never offers Start or obscures a later matching unit', async () => {
  const completed = Array.from({ length: 99 }, (_, i) => ({
    ...sessionRow(i, SERIES, '8', 'chapter'),
    state: 'completed' as const,
  }));
  const active = sessionRow(100, SERIES, '3', 'chapter');
  const store = populate(0, { copies: [], sessions: [...completed, active] });
  const load = (sessionCursor?: string) =>
    visit(MANGA_SERIES_TYPE, SERIES, store, sessionCursor ? { sessionCursor } : {});
  expect(await load()).toMatchObject({ progress: { meaning: 'recorded', session: { id: active.id } } });
  store.sessions.unshift(...Array.from({ length: 20 }, (_, i) => sessionRow(i + 101, SERIES, '2', 'page')));
  const first = await load();
  expect(first).toMatchObject({ progress: { meaning: 'more', next: '20', unit: 'chapter' } });
  const html = markup(first, { id: SERIES, type: MANGA_SERIES_TYPE, label: 'Book' });
  expect(html).toContain(m.library_configured_check_more());
  expect(html).not.toContain(m.library_configured_start_progress());
  expect(html).not.toContain(m.library_configured_absent_progress());
  const last = await load('20');
  expect(last).toMatchObject({
    progress: { meaning: 'recorded', session: { id: active.id, revision: active.revision } },
  });
  expect(markup(last, { id: SERIES, type: MANGA_SERIES_TYPE, label: 'Book' })).toContain(
    `/library/progress/${active.id}`,
  );
  active.unit = 'page';
  expect(await load('20')).toMatchObject({ progress: { meaning: 'absent' } });
});

test('a withheld subject summary keeps its independent measure and exact point read after recording', async () => {
  const active = {
    ...sessionRow(100, SERIES, '28', 'page'),
    subject: null,
    measures: [
      { unit: 'page', amount: '28', total: null, presentation: knownPresentation },
      { unit: 'chapter', amount: '7', total: null, presentation: knownPresentation },
    ],
  };
  const store = populate(0, { copies: [], sessions: [active] });
  const selected = await visit(MANGA_SERIES_TYPE, SERIES, store);
  expect(selected).toMatchObject({
    progress: { meaning: 'recorded', session: { id: active.id, unit: 'chapter', amount: '7' } },
  });
  const point = mock(({ sessionId }: { sessionId: string }) => ({
    get: async () => ({
      status: 200,
      error: null,
      data: { progressSession: { ...active, id: sessionId, revision: 4 } },
    }),
  }));
  const refresh = () =>
    loadConfiguredLibraryVisit(
      { ...kernel(store), progressSessions: point } as unknown as KernelClient,
      request(),
      {},
      {
        subjectId: SERIES,
        type: MANGA_SERIES_TYPE,
        locale: 'en',
        sessionUnit: 'chapter',
        sessionId: active.id,
        scope: 'progress',
      },
      release,
    );
  active.measures[1]!.amount = '9';
  expect(await refresh()).toMatchObject({
    progress: { meaning: 'recorded', session: { id: active.id, unit: 'chapter', amount: '9', revision: 4 } },
    work: { nativeCalls: ['libraryEntries.get', 'progressSessions.get'] },
  });
  expect(point).toHaveBeenCalledWith({ sessionId: active.id });
  active.state = 'completed';
  expect(await refresh()).toMatchObject({ state: 'unavailable', restartProgress: true });
});

test('a completed occurrence never receives the next reread value', async () => {
  const completed = { ...sessionRow(1, SERIES, '24', 'chapter'), state: 'completed' as const };
  const reread = sessionRow(2, SERIES, '0', 'chapter');
  const loaded = await visit(MANGA_SERIES_TYPE, SERIES, populate(0, { copies: [], sessions: [completed, reread] }));
  expect(loaded.state === 'ready' && loaded.progress).toMatchObject({ meaning: 'zero', session: { id: reread.id } });
  const finished = await visit(MANGA_SERIES_TYPE, SERIES, populate(0, { copies: [], sessions: [completed] }));
  expect(finished.state === 'ready' && finished.progress).toMatchObject({ meaning: 'absent' });
  expect(finished.state === 'ready' && 'session' in finished.progress).toBe(false);
});

test('unavailable retry keeps sender, credential, key and operands; conflict does not reuse that command', async () => {
  const operands = { sessionId: id(8), revision: 3, amount: '12', idempotencyKey: id(7) };
  let attempts = 0;
  const sender = async (input: { data: typeof operands; headers: HeadersInit }) => {
    attempts += 1;
    expect(input.data).toEqual(operands);
    expect(input.headers).toEqual({ 'X-CSRF-Token': 'csrf-token' });
    return attempts === 1
      ? ({ ok: false, reason: 'unavailable' } as const)
      : ({
          ok: true,
          session: {
            id: operands.sessionId,
            revision: 4,
            amount: '12',
            locator: null,
            position: null,
            completedUnitCount: 12,
            state: 'active' as const,
            completedAt: null,
            total: null,
          },
        } as const);
  };
  const command = createGuardedCommand(sender, 'csrf-token', operands);
  const first = await dispatchGuardedCommand(command, () => true);
  expect(progressWriteOutcome(first!)).toEqual({ state: 'unavailable' });
  expect(command.key).toBe(operands.idempotencyKey);
  expect(command.credential).toBe('csrf-token');
  expect(command.sender).toBe(sender);
  expect(command.operands).toEqual(operands);
  const second = await dispatchGuardedCommand(command, () => true);
  expect(second && 'ok' in second && second.ok).toBe(true);
  expect(attempts).toBe(2);
  const conflictSender = async () => ({ ok: false, reason: 'conflict' as const });
  const conflict = createGuardedCommand(conflictSender, 'csrf-token', { ...operands, idempotencyKey: id(11) });
  expect(progressWriteOutcome((await dispatchGuardedCommand(conflict, () => true))!)).toEqual({ state: 'conflict' });
  expect(conflict.response).toBeUndefined();
});

test('refresh updates pristine Progress, preserves local edits, and keeps exact command recovery', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/library' });
  const restoreDomGlobals = installReactGlobals(window, {
    HTMLInputElement: window.HTMLInputElement,
    MutationObserver: window.MutationObserver,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  });
  const { createRoot } = await import('react-dom/client');
  const progress: VisitProgress = {
    meaning: 'recorded',
    measure: { mode: 'scalar_amount', unit: { id: 'chapter', minimum: '0', precision: 0, totalPolicy: 'optional' } },
    rules: { min: '0', step: '1', total: 'optional' },
    session: {
      id: id(8),
      revision: 3,
      amount: '12',
      total: null,
      unit: 'chapter',
      mode: 'scalar_amount',
      state: 'active',
      meaning: 'known',
      canOpen: true,
      canEdit: true,
      recordingState: 'supported',
      unitLabel: 'Chapters',
    },
  };
  recordCalls.length = 0;
  recordResult = { ok: false, reason: 'conflict' };
  const host = window.document.createElement('div');
  window.document.body.appendChild(host);
  const root = createRoot(host);
  let current = true;
  const read = mock(() => {});
  const panel = (snapshot: VisitProgress, key?: string) =>
    createElement(ConfiguredProgressPanel, {
      key,
      subjectId: SERIES,
      type: MANGA_SERIES_TYPE,
      locale: 'en',
      release,
      progress: snapshot,
      credential: 'csrf',
      current: () => current,
      onAcknowledged() {},
      refresh: { pending: false, read },
    });
  await act(async () => root.render(panel(progress)));
  const refresh = [...host.querySelectorAll('button')].find(
    (button) => button.textContent === m.library_progress_index_refresh(),
  )!;
  const amount = () => host.querySelector('input')!;
  const editAmount = (value: string) =>
    act(async () => {
      const input = amount();
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  current = false;
  await act(async () => refresh.click());
  expect(read).toHaveBeenCalledTimes(0);
  current = true;
  await act(async () => refresh.click());
  expect(read).toHaveBeenCalledTimes(1);
  const refreshed = { ...progress, session: { ...progress.session, revision: 4, amount: '18' } };
  await act(async () => root.render(panel(refreshed)));
  expect(amount().value).toBe('18');
  await act(async () => root.render(panel(progress)));
  expect(amount().value).toBe('12');
  const save = [...host.querySelectorAll('button')].find(
    (button) => button.textContent === m.library_configured_record_progress(),
  );
  expect(save).toBeDefined();
  await act(async () => {
    (save as HTMLButtonElement).click();
    await Promise.resolve();
  });
  expect(host.textContent).toContain(m.library_configured_conflict());
  expect((host.querySelector('input') as HTMLInputElement | null)?.value).toBe('12');
  const firstKey = (recordCalls[0] as { data: { idempotencyKey: string } }).data.idempotencyKey;
  recordResult = {
    ok: true,
    session: { id: id(8), revision: 4, amount: '12' },
  };
  await act(async () => {
    (save as HTMLButtonElement).click();
    await Promise.resolve();
  });
  expect(recordCalls).toHaveLength(2);
  expect((recordCalls[1] as { data: { idempotencyKey: string } }).data.idempotencyKey).not.toBe(firstKey);
  expect((recordCalls[1] as { data: { sessionId: string; revision: number; amount: string } }).data).toMatchObject({
    sessionId: id(8),
    revision: 3,
    amount: '12',
    measureId: 'chapter',
  });
  await act(async () => {
    [...host.querySelectorAll('button')]
      .find((button) => button.textContent === m.library_configured_clear_progress())!
      .click();
  });
  expect((recordCalls[2] as { data: unknown }).data).toMatchObject({ measureId: 'chapter', clear: true });
  await act(async () => root.render(panel(progress, 'edited')));
  await editAmount('9');
  await act(async () => root.render(panel(refreshed, 'edited')));
  expect(amount().value).toBe('9');
  const replacement = { ...refreshed, session: { ...refreshed.session, id: id(11), amount: '21' } };
  await act(async () => root.render(panel(replacement, 'edited')));
  expect(amount().value).toBe('21');

  startCalls.length = 0;
  startResult = { ok: false, reason: 'unavailable' };
  await act(async () =>
    root.render(panel({ meaning: 'absent', measure: progress.measure, rules: progress.rules }, 'reread')),
  );
  await editAmount('3');
  await act(async () => {
    [...host.querySelectorAll('button')]
      .find((button) => button.textContent === m.library_configured_start_progress())!
      .click();
  });
  expect(startCalls).toHaveLength(1);
  expect(startCalls[0]).toMatchObject({
    data: { subjectId: SERIES, mode: 'scalar_amount', unit: 'chapter', idempotencyKey: expect.any(String) },
    headers: { 'X-CSRF-Token': 'csrf' },
  });
  expect(recordCalls).toHaveLength(3);
  await act(async () => root.render(panel(refreshed, 'reread')));
  expect(amount().disabled).toBe(true);
  expect(amount().value).toBe('3');
  expect(
    [...host.querySelectorAll('button')].find((button) => button.textContent === m.library_progress_index_refresh())
      ?.disabled,
  ).toBe(true);
  const retry = [...host.querySelectorAll('button')].find(
    (button) => button.textContent === m.library_configured_retry(),
  );
  expect(retry).toBeDefined();
  startResult = { ok: true, id: id(10) };
  await act(async () => retry!.click());
  expect(startCalls).toHaveLength(2);
  expect(startCalls[1]).toEqual(startCalls[0]);
  expect(recordCalls).toHaveLength(4);
  expect((recordCalls[3] as { data: unknown }).data).toMatchObject({
    sessionId: id(10),
    revision: 1,
    measureId: 'chapter',
    amount: '3',
  });
  startResult = { ok: false, reason: 'unavailable' };
  await act(async () => {
    root.unmount();
  });
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  restoreDomGlobals();
});

test('checking further focuses a supported read-only amount unless the reader has moved on', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window();
  const restore = installReactGlobals(window);
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const denied = { allowed: false, reason: 'not_authorized' };
  const active = {
    ...sessionRow(100, SERIES, '24', 'chapter'),
    total: '360',
    allowedActions: { open: { allowed: true, reason: null }, edit: denied, complete: denied, abandon: denied },
  };
  const store = populate(0, {
    copies: [],
    sessions: [...Array.from({ length: 20 }, (_, i) => sessionRow(i, SERIES, '1', 'page')), active],
  });
  const first = await visit(MANGA_SERIES_TYPE, SERIES, store);
  const last = await visit(MANGA_SERIES_TYPE, SERIES, store, { sessionCursor: '20' });
  const turn = mock(() => {});
  const render = (data: ConfiguredLibraryVisit, pending = false) =>
    act(async () => {
      root.render(
        <ConfiguredLibraryVisitView
          subject={{ id: SERIES, type: MANGA_SERIES_TYPE, label: 'Book' }}
          locale="en"
          release={release}
          visit={data}
          credential="csrf"
          current={() => true}
          returnTo="/en/subjects/series"
          copyListAdmitted={false}
          progressListAdmitted
          onCopyPage={() => {}}
          onProgressPage={turn}
          progressRefresh={{ pending, read() {} }}
          onRefresh={() => {}}
        />,
      );
    });
  async function checkMore() {
    await render(first);
    const button = host.querySelector('button')!;
    button.focus();
    await act(async () => button.click());
    await render(first, true);
    expect(button.disabled).toBe(true);
  }
  try {
    await checkMore();
    expect(turn).toHaveBeenCalledWith({ cursor: '20', unit: 'chapter' });
    await render(last);
    expect(document.activeElement?.textContent).toContain('24 / 360');
    expect(document.activeElement?.tagName).toBe('P');
    expect(host.textContent).not.toContain(m.library_progress_measure_recording_unavailable());
    expect(host.textContent).not.toContain(m.library_configured_record_progress());
    expect(host.textContent).not.toContain(m.library_configured_clear_progress());
    expect(host.querySelector('input')).toBeNull();
    expect(host.querySelector('a[data-configured-progress-session]')?.getAttribute('href')).toContain(active.id);
    await checkMore();
    const back = host.querySelector<HTMLAnchorElement>('a[href="/en/subjects/series"]')!;
    back.focus();
    await render(last);
    expect(document.activeElement).toBe(back);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    restore();
  }
});

test('owner populations 32, 256 and 2048 keep three native calls and page-bounded work for the selected series', async () => {
  const selected = {
    copies: [copyRow(900, SERIES, 'physical'), copyRow(901, SERIES, 'digital')],
    sessions: [sessionRow(900, SERIES, '12', 'chapter')],
    entryState: 'series-reading' as const,
  };
  const seriesCaps = readConfiguredProfileCapabilities(release, MANGA_SERIES_TYPE, 'en');
  expect(seriesCaps.state).toBe('ready');
  const fields = seriesCaps.state === 'ready' ? seriesCaps.admittedFields : 0;
  const observed: {
    n: number;
    nativeCallCount: number;
    valuesProcessed: number;
    bytesRetained: number;
    pageRows: number;
  }[] = [];
  for (const n of [32, 256, 2048]) {
    const loaded = await visit(MANGA_SERIES_TYPE, SERIES, populate(n, selected));
    expect(loaded.state).toBe('ready');
    if (loaded.state !== 'ready') return;
    expect(loaded.work.nativeCallCount).toBe(CONFIGURED_VISIT_NATIVE_CALLS);
    expect([...loaded.work.nativeCalls].sort()).toEqual([
      'copies.get',
      'libraryEntries.get',
      'progressSessionDiscovery.get',
    ]);
    expect(loaded.work.pageRows).toBeLessThanOrEqual(CONFIGURED_PAGE_ROW_CAP);
    expect(loaded.work.valuesProcessed).toBe(fields + loaded.work.pageRows);
    expect(loaded.copies.items).toHaveLength(2);
    expect(loaded.progress.meaning === 'recorded' && loaded.progress.session.amount).toBe('12');
    observed.push({
      n,
      nativeCallCount: loaded.work.nativeCallCount,
      valuesProcessed: loaded.work.valuesProcessed,
      bytesRetained: loaded.work.bytesRetained,
      pageRows: loaded.work.pageRows,
    });
  }
  expect(new Set(observed.map((row) => row.nativeCallCount))).toEqual(new Set([3]));
  expect(new Set(observed.map((row) => row.valuesProcessed)).size).toBe(1);
  expect(new Set(observed.map((row) => row.bytesRetained)).size).toBe(1);
  const empty = await visit(MANGA_SERIES_TYPE, SERIES, populate(2048, { copies: [], sessions: [] }));
  expect(empty.state === 'ready' && empty.work.nativeCallCount).toBe(3);
  expect(empty.state === 'ready' && empty.work.pageRows).toBe(0);
  expect(empty.state === 'ready' && empty.work.valuesProcessed).toBe(fields);
  const deep = await visit(MANGA_SERIES_TYPE, SERIES, populate(2048, selected), { copyCursor: '1' });
  expect(deep.state === 'ready' && deep.work.nativeCallCount).toBe(3);
  expect(deep.state === 'ready' && deep.copies.items).toHaveLength(1);
  const replaced = await visit(
    MANGA_SERIES_TYPE,
    SERIES,
    populate(2048, {
      copies: [copyRow(50, SERIES, 'digital')],
      sessions: [sessionRow(50, SERIES, '1', 'chapter')],
      entryState: 'series-completed',
    }),
  );
  expect(replaced.state === 'ready' && replaced.work.nativeCallCount).toBe(3);
  expect(replaced.state === 'ready' && replaced.copies.items.map((item) => item.id)).toEqual([id(150)]);
});
