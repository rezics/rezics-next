import type { FakeRoute } from '../fake-modules';
import type { KernelRecording } from '../fake';
import { game, gameRelated, gameReleases, gameId, gameSummary, visualNovel } from '../fixtures/game-showcase';
import { visualNovelGenre } from '../fixtures/game-genres';
import { emptyProgressJournal } from './empty-progress-journal';
import { progressListSession, recordedProgressPresentation } from './library-progress-labels';

const states = ['planned', 'in_progress', 'paused', 'completed', 'dropped'];
const date = (index: number) => new Date(Date.UTC(2026, 9, 28 - index)).toISOString();

function population() {
  const releases = gameReleases.slice(0, 3).map((item) => gameSummary(item.id));
  const other = [
    'Bridge watch',
    'Bridge watch',
    'Paper kites',
    'Linden grove',
    'Orchid post',
    'Loam',
    'A postcard from the pier',
    'Cinder basin',
    'The castle below',
    'A tray of pears',
    'After the thaw',
    'Skyport',
    'Treasure registry',
    'Ferry line',
    'Postal routes',
    'Upstream',
    'Fogbound',
    'Snowmelt',
  ].map((title, index) => ({
    id: gameId(8700 + index),
    type: 'wd:Q20631656',
    types: ['wd:Q20631656'],
    creativeWork: true,
    label: { value: title, language: 'en' },
    description: {
      value:
        index === 17 ? 'Winter edition' : index < 2 ? 'Digital edition' : ['Linux', 'Windows', 'Switch'][index % 3]!,
      language: 'en',
    },
    cover: null,
  }));
  return [
    ...releases,
    gameSummary(game.id),
    ...gameRelated.slice(0, 2).map((item) => gameSummary(item.id)),
    gameSummary(visualNovel.id),
    ...other,
  ].map((subject, index) => {
    const state =
      ['paused', 'in_progress', 'planned', 'in_progress', 'planned', 'completed', 'in_progress'][index] ?? 'completed';
    return {
      subject,
      subjectId: subject.id,
      state,
      audience: 'private',
      incarnationId: gameId(8800 + index),
      revision: 1,
      createdAt: date(index + 20),
      updatedAt: date(index),
      lastActivityAt: date(index),
      finishedAt: state === 'completed' ? date(index) : null,
    };
  });
}

function playlog(backlog = false) {
  const entries = population();
  if (backlog) {
    const subject = gameSummary(gameReleases[3]!.id);
    Object.assign(entries.at(-1)!, { subject, subjectId: subject.id, state: 'in_progress', finishedAt: null });
  }
  const sessions = entries.flatMap(({ subject, subjectId, state }, index) => {
    if (state === 'planned' || (index > 6 && (!backlog || index !== entries.length - 1))) return [];
    const version = index === 3 ? entries[1]!.subject : null;
    return [
      {
        id: gameId(8900 + index),
        subject,
        subjectId,
        versionSubject: version,
        versionSubjectId: version?.id ?? null,
        state: state === 'completed' ? 'completed' : 'active',
        mode: 'scalar_amount',
        unit: subjectId === visualNovel.id ? 'percent' : 'minute',
        amount: ['185', '25', '0', '0', '0', '480', '42.5'][index] ?? ('90' as string | null),
        total: null,
        position: null,
        locator: null,
        completedUnitCount: 0,
        revision: 2,
        startedAt: date(12 + index),
        completedAt: state === 'completed' ? date(index) : null,
      },
    ];
  });
  if (backlog) {
    const reissue = sessions.at(-1)!;
    reissue.amount = '12';
    sessions.push(
      { ...reissue, id: gameId(8940), state: 'completed', startedAt: date(52), completedAt: date(42), amount: '320' },
      { ...reissue, id: gameId(8941), state: 'abandoned', startedAt: date(64), amount: null },
      { ...reissue, id: gameId(8942), state: 'completed', startedAt: date(87), completedAt: date(73), amount: '0' },
    );
  }
  const changes = sessions.map((session) => ({
    id: session.id + ':2',
    revision: 2,
    createdAt: session.startedAt,
    intent: { amount: session.amount } as { amount: string | null } | { clear: true },
  }));
  return { entries, sessions, changes, interrupt: backlog, lost: false, receipts: new Map<string, KernelRecording>() };
}
let current: ReturnType<typeof playlog> | undefined;

export function preparePlaylog(backlog = false, sparse = false) {
  current = playlog(backlog);
  if (sparse) {
    const entry = current.entries.find(({ subjectId }) => subjectId === game.id)!;
    current.entries.unshift(
      ...Array.from({ length: 20 }, (_, index) => {
        const subjectId = gameId(9800 + index);
        return {
          ...entry,
          subjectId,
          subject: { ...entry.subject, id: subjectId, label: { language: 'en', value: `Island puzzle ${index + 1}` } },
          state: 'planned',
          incarnationId: gameId(9850 + index),
          lastActivityAt: date(index - 20),
        };
      }),
    );
  }
  return () => {
    current = undefined;
  };
}

function read(request: Request) {
  if (!current) return;
  const { entries, sessions, changes } = current;
  const { pathname, searchParams: q } = new URL(request.url);
  if (pathname === '/v1/publishedLogs')
    return { status: 200, publishedLogs: [], next: null, headers: { 'cache-control': 'private, no-store' } };
  const profile = (type: string) => (type === 'schema:VideoGame' ? 'game.playing' : 'game.release');
  const presented = sessions.map((session) => ({
    ...session,
    presentation: recordedProgressPresentation(
      'scalar_amount',
      session.unit,
      request,
      {
        state: 'supported',
        inputRules:
          session.unit === 'percent'
            ? { min: '0', max: '100', step: '0.01', total: 'forbidden' }
            : { min: '0', step: '1', total: 'optional' },
      },
      profile(session.subject.type),
    ),
  }));
  const rows = entries.filter((entry) => !q.has('type') || entry.subject.type === q.get('type'));
  if (pathname === '/v1/libraryShelfSummary') {
    const count = (source: typeof rows, key: string) =>
      source.filter((row) => key === 'all' || key === row.state).length;
    return {
      status: 200,
      tabs: Object.fromEntries(
        ['all', ...states, 'collections'].map((key) => [key, { total: count(entries, key), shown: count(rows, key) }]),
      ),
    };
  }
  if (pathname === '/v1/libraryShelfTypes')
    return {
      status: 200,
      types: [...new Set(rows.map((entry) => entry.subject.type))].map((type) => ({
        type,
        count: rows.filter((entry) => entry.subject.type === type).length,
      })),
      next: null,
    };
  if (pathname === '/v1/libraryEntries') {
    const selected = rows.filter(
      (row) =>
        (!q.has('state') || q.get('state') === row.state) &&
        row.subject.label.value.toLowerCase().includes((q.get('titleContains') ?? '').toLowerCase()) &&
        row.subject.label.value.toLowerCase().startsWith((q.get('titlePrefix') ?? '').toLowerCase()),
    );
    if (q.get('direction') === 'asc') selected.reverse();
    const limit = Number(q.get('limit') ?? 20);
    const page = Number(q.get('page') ?? q.get('cursor') ?? 1);
    const pages = Math.ceil(selected.length / limit);
    return {
      status: 200,
      libraryEntries: selected
        .slice((page - 1) * limit, page * limit)
        .filter(
          ({ subjectId }) =>
            !q.has('genre') || (q.get('genre') === visualNovelGenre.id && subjectId === visualNovel.id),
        )
        .map((entry) => ({
          ...entry,
          ...(entry.subjectId === visualNovel.id && {
            facts: { 'schema:genre': [{ kind: 'item', id: visualNovelGenre.id, labels: visualNovelGenre.labels }] },
          }),
          activeProgressSession: presented.find((s) => s.subjectId === entry.subjectId && s.state === 'active') ?? null,
        })),
      ...(q.has('page') && { navigation: { page, pages, through: pages, sparse: false } }),
      next: page < pages ? String(page + 1) : null,
    };
  }
  if (pathname.startsWith('/v1/libraryEntries/')) {
    const entry = entries.find((row) => pathname.endsWith(row.subjectId));
    if (entry) return { status: 200, libraryEntry: entry };
    return;
  }
  if (pathname === '/v1/progressSessionDiscovery' || pathname === '/v1/progressSessions') {
    if (current.interrupt && q.get('subjectId') === gameReleases[3]!.id && q.get('profileId') === 'game.release') {
      current.interrupt = false;
      return { status: 503, code: 'unavailable' };
    }
    const selected = presented.filter(
      (s) =>
        (!q.has('profileId') || profile(s.subject.type) === q.get('profileId')) &&
        (!q.has('subjectId') || s.subjectId === q.get('subjectId')) &&
        (!q.has('state') || s.state === q.get('state')),
    );
    if (pathname === '/v1/progressSessions' && q.get('presentation') === 'FULL')
      return { status: 200, progressSessions: selected.map(progressListSession), next: null };
    const allowed = { allowed: true, reason: null };
    const closed = { allowed: false, reason: 'session_not_active' };
    return {
      status: 200,
      viewerState: 'signed_in',
      progressSessions: selected.map((s) => {
        const edit = s.state === 'active' ? allowed : closed;
        return {
          ...s,
          unitLabel: s.presentation.unitLabel,
          unitCountForms: s.presentation.unitCountForms,
          unitLabelLanguage: s.presentation.unitLabelLanguage,
          allowedActions: { open: allowed, edit, complete: edit, abandon: edit },
        };
      }),
      next: null,
    };
  }
  const session = presented.find((s) => s.id === pathname.split('/')[3]);
  if (!session) return;
  if (pathname.endsWith('/changes'))
    return { status: 200, changes: changes.filter((c) => c.id.startsWith(session.id)), next: null };
  if (pathname.endsWith('/completedUnits')) return { status: 200, completedUnits: [], next: null };
  if (pathname.endsWith('/journal')) return { status: 200, journal: emptyProgressJournal(session.id) };
  return { status: 200, progressSession: session };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/(?:publishedLogs|libraryEntries(?:\/[^/]+)?|libraryShelfSummary|libraryShelfTypes|progressSessionDiscovery|progressSessions(?:\/[^/]+(?:\/(?:changes|completedUnits|journal))?)?)$/,
    story: ({ request }) => read(request),
  },
  {
    method: 'PUT',
    path: /^\/v1\/libraryEntries\/([^/]+)$/,
    story: async ({ request, match }) => {
      const entry = current?.entries.find((row) => row.subjectId === match?.[1]);
      if (!entry) return;
      const body = (await request.json()) as { state: string; revision: number; incarnationId: string };
      if (entry.revision !== body.revision || entry.incarnationId !== body.incarnationId)
        return { status: 409, code: 'conflict' };
      if (!states.includes(body.state)) return { status: 400, code: 'invalid' };
      entry.revision++;
      entry.state = body.state;
      entry.updatedAt = entry.lastActivityAt = new Date().toISOString();
      entry.finishedAt = body.state === 'completed' ? entry.updatedAt : null;
      return { status: 200, libraryEntry: entry };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/progressSessions\/([^/]+):record$/,
    story: async ({ request, match }) => {
      const visit = current;
      const session = visit?.sessions.find((s) => s.id === match?.[1]);
      if (!visit || !session) return;
      const key = request.headers.get('idempotency-key')!;
      if (visit.receipts.has(key)) return visit.receipts.get(key);
      const body = (await request.json()) as { revision: number; amount?: string; clear?: true };
      if (body.revision !== session.revision) return { status: 409, code: 'conflict' };
      session.revision++;
      session.amount = body.clear ? null : body.amount!;
      visit.changes.unshift({
        id: session.id + ':' + session.revision,
        revision: session.revision,
        createdAt: new Date().toISOString(),
        intent: body.clear ? { clear: true } : { amount: session.amount },
      });
      const response = { status: 200, progressSession: structuredClone(session) };
      visit.receipts.set(key, response);
      if (!visit.lost) {
        visit.lost = true;
        return { status: 503, code: 'unavailable' };
      }
      return response;
    },
  },
];
