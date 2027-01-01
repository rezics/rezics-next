import { shelfStatusFixture } from './shelf-status';
import { watchlist } from './film-watchlist';
import activeDefinitions from '../recorded/definitions-active.json';
import { recordedProgressPresentation } from './library-progress-labels';
import type { FakeRoute } from '../fake-modules';
import type { KernelRecording } from '../fake';
import { LIBRARY_PAGE_LIMIT } from '../../library/read-query';
import shelfPage from '../recorded/subject-page.json';
import entriesRecording from '../recorded/library-entries.json';
import sessionsRecording from '../recorded/library-progress-sessions.json';
import { standardRatingQuestion } from './ratings';
import { shelfArtwork } from '../fixtures/library-artwork';

export type MemberShelfState =
  | 'watchlist'
  | 'populated'
  | 'sparse'
  | 'withheld-first'
  | 'inventory'
  | 'inventory-changed'
  | 'large'
  | 'extended'
  | 'first-use'
  | 'preparing'
  | 'denied'
  | 'unavailable';
export const largeShelfCount = 637;
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
// Keep zero, ties and missing values distinct when the reader reverses an order.
const placement = new Map([
  ['01a17a3b-6b89-748f-a486-33c354ef3c9a', { priority: 3, personalScore: 17 }],
  ['01a17a3b-6bd9-706f-b395-987536454933', { priority: null, personalScore: 0 }],
  ['01a17a3b-6bc3-764f-8727-7872d197bd93', { priority: 5, personalScore: 14 }],
  ['01a17a3b-6bab-705b-935e-d6dc0cacd82d', { priority: 1, personalScore: null }],
  ['01a17a3b-0884-721b-91ef-d7ffd7bb58e4', { priority: null, personalScore: 19 }],
  [id(2201), { priority: 3, personalScore: 14 }],
  [id(2202), { priority: 9, personalScore: null }],
]);
const scoreQuestion = {
  id: standardRatingQuestion.id,
  meaning: standardRatingQuestion.label,
  revision: standardRatingQuestion.revision,
  grain: standardRatingQuestion.grain,
  minimumUnits: standardRatingQuestion.scale.min,
  maximumUnits: standardRatingQuestion.scale.max,
  stepUnits: standardRatingQuestion.scale.displayStep,
  lifecycleState: 'active',
  lifecycleRevision: 1,
};
const shelfDescriptions = new Map([
  [
    '01a17a3b-6b89-748f-a486-33c354ef3c9a',
    'A student befriends a reserved man he calls Sensei. A letter reveals the friendship that shaped his life.',
  ],
  [
    '01a17a3b-6bd9-706f-b395-987536454933',
    'A nameless cat watches a schoolteacher and his visitors argue over art, money and manners in Meiji Japan.',
  ],
  [
    '01a17a3b-6bc3-764f-8727-7872d197bd93',
    'Genji and the generations that follow him navigate love, rivalry and loss at the imperial court.',
  ],
  [
    '01a17a3b-6bab-705b-935e-d6dc0cacd82d',
    'A familiar song brings Toru Watanabe back to his student years in Tokyo and his relationships with Naoko and Midori.',
  ],
  [id(2201), 'A radio crew picks up messages from a town that disappeared twenty years ago.'],
  [id(2202), 'Two strangers cross the city together on the last tram of the night.'],
  [id(2203), 'Explore a changing coastline and record its hidden footpaths in a hand-drawn atlas.'],
]);
const labelId = id(801);
const labels = [
  { id: labelId, name: 'Reading list', revision: 1 },
  { id: id(802), name: 'Favorites', revision: 1 },
  { id: id(803), name: 'Read later', revision: 1 },
];
const states = ['all', 'in_progress', 'planned', 'completed', 'paused', 'dropped', 'collections'] as const;
const unavailable = { status: 503, code: 'unavailable', type: 'https://rezics.com/problems/unavailable' };
const preparing = {
  status: 503,
  code: 'dependency_unavailable',
  type: 'https://rezics.com/problems/dependency-unavailable',
};

/** Constructed responses for manual page review. Counts, filters and labels share this exact population. */
function memberEntries() {
  const historical = { structure: 'unverified', recording: { state: 'unavailable' } } as const;
  const books = entriesRecording.libraryEntries.map((row, index) => {
    const session = sessionsRecording.progressSessions.find((value) => value.subjectId === row.subjectId);
    const active = row.state === 'in_progress' || row.state === 'paused';
    return {
      ...row,
      audience: index === 1 ? ('public' as const) : ('private' as const),
      incarnationId: id(2100 + index),
      lastActivityAt: `2026-11-${String(12 - index).padStart(2, '0')}T12:00:00Z`,
      finishedAt: row.state === 'completed' ? '2026-11-08T12:00:00Z' : null,
      subject: {
        ...row.subject,
        id: row.subjectId,
        cover: shelfArtwork(row.subjectId),
      },
      activeProgressSession:
        active && session
          ? {
              id: session.id,
              subjectId: row.subjectId,
              versionSubjectId: session.versionSubjectId,
              mode: session.mode,
              unit: session.unit,
              presentation:
                session.id === '01a17a3b-70a2-712a-bae6-f4cc72cd9182'
                  ? recordedProgressPresentation(session.mode, session.unit, 'en')
                  : { ...historical, meaning: 'unavailable' },
              amount: session.amount,
              total: session.total,
              locator: session.locator,
              position: session.position,
              completedUnitCount: session.completedUnitCount,
              state: session.state,
              revision: session.revision,
              startedAt: session.startedAt,
              completedAt: session.completedAt,
            }
          : null,
    };
  });
  const template = books[0]!;
  return [
    ...books,
    {
      ...template,
      subjectId: id(2201),
      incarnationId: id(2301),
      state: 'in_progress',
      lastActivityAt: '2026-11-06T12:00:00Z',
      subject: {
        ...template.subject,
        id: id(2201),
        type: 'schema:TVSeries',
        types: ['schema:TVSeries'],
        label: { value: 'Signals from Home', language: 'en' },
        cover: shelfArtwork(id(2201)),
      },
      activeProgressSession: {
        id: id(2601),
        subjectId: id(2201),
        versionSubjectId: null,
        mode: 'scalar_amount',
        unit: 'episode',
        presentation: recordedProgressPresentation('scalar_amount', 'episode', 'en'),
        amount: '4',
        total: '12',
        locator: null,
        position: null,
        completedUnitCount: 0,
        state: 'active',
        revision: 1,
        startedAt: '2026-11-01T12:00:00Z',
        completedAt: null,
      },
    },
    {
      ...template,
      subjectId: id(2202),
      incarnationId: id(2302),
      state: 'planned',
      lastActivityAt: '2026-11-05T12:00:00Z',
      subject: {
        ...template.subject,
        id: id(2202),
        type: 'schema:Movie',
        types: ['schema:Movie'],
        label: { value: 'The Last Tram', language: 'en' },
        cover: shelfArtwork(id(2202)),
      },
      activeProgressSession: null,
    },
    {
      ...template,
      subjectId: id(2203),
      incarnationId: id(2303),
      state: 'paused',
      lastActivityAt: '2026-11-04T12:00:00Z',
      subject: {
        ...template.subject,
        id: id(2203),
        type: 'schema:VideoGame',
        types: ['schema:VideoGame'],
        label: { value: 'A Map of Quiet Places', language: 'en' },
        cover: null,
      },
      activeProgressSession: null,
    },
  ];
}
type MemberEntry = ReturnType<typeof memberEntries>[number];

const shelfSeries = ['Atlas of Water', 'Night Railway', 'Kitchen Almanac', '雨の図書館', '城市之間'];
export function shelfVolumeTitle(number: number) {
  if (number % 19 === 3) return `Walking the Long River from the Old Ferry to the Northern Hills, volume ${number}`;
  return `${shelfSeries[(number - 1) % shelfSeries.length]} · ${number}`;
}

function largeEntries(originals: MemberEntry[], count = largeShelfCount): MemberEntry[] {
  return [
    ...originals,
    ...Array.from({ length: count - originals.length }, (_, index) => {
      const number = index + 1;
      const source = originals[index % originals.length]!;
      const date = new Date(Date.UTC(2025, 11, 31 - index)).toISOString();
      return {
        ...source,
        subjectId: id(10000 + number),
        incarnationId: id(11000 + number),
        createdAt: date,
        updatedAt: date,
        lastActivityAt: date,
        finishedAt: source.state === 'completed' ? date : null,
        subject: {
          ...source.subject,
          id: id(10000 + number),
          cover: null,
          label: {
            value: shelfVolumeTitle(number),
            language:
              number % 19 !== 3 && number % 5 === 4 ? 'ja' : number % 19 !== 3 && number % 5 === 0 ? 'zh-Hant' : 'en',
          },
        },
        activeProgressSession: null,
      };
    }),
  ];
}

/** An explicit opt-in leaves recordings and private lifetime regression fixtures unchanged. */
export function createMemberShelfFixture() {
  let state: MemberShelfState | null = null;
  let collectionCount = 0;
  let titlePrepared = false;
  let population: MemberEntry[] = [];
  const current = (request: Request) => {
    const query = new URL(request.url).searchParams;
    const prefix = query.get('titlePrefix')?.normalize('NFKC').toLowerCase();
    const fragment = query.get('titleContains')?.normalize('NFKC').toLowerCase();
    return population.filter(
      (row) =>
        (!fragment || row.subject.label.value.normalize('NFKC').toLowerCase().includes(fragment)) &&
        (!prefix || row.subject.label.value.normalize('NFKC').toLowerCase().startsWith(prefix)) &&
        (!query.get('type') || row.subject.type === query.get('type')) &&
        (!query.get('state') || row.state === query.get('state')),
    );
  };
  const page = (request: Request) => {
    const query = new URL(request.url).searchParams;
    const order = query.get('orderBy') ?? 'lastActivity';
    const direction = query.get('direction') === 'asc' ? 1 : -1;
    const value = (row: MemberEntry) =>
      order === 'title'
        ? row.subject.label.value.normalize('NFKC').toLowerCase()
        : order === 'createdAt'
          ? row.createdAt
          : order === 'finishedAt'
            ? (row.finishedAt ?? '')
            : row.lastActivityAt;
    // This is the simulated HTTP producer order; the shelf never sorts a returned page.
    return current(request).sort((a, b) => {
      if (order === 'priority' || order === 'personalScore') {
        const left = placement.get(a.subjectId)?.[order] ?? null;
        const right = placement.get(b.subjectId)?.[order] ?? null;
        if (left === right) return a.subjectId.localeCompare(b.subjectId);
        if (left === null) return 1;
        if (right === null) return -1;
        return direction * (left - right);
      }
      const left = value(a);
      const right = value(b);
      if (order === 'title')
        return direction * (left < right ? -1 : left > right ? 1 : a.subjectId.localeCompare(b.subjectId));
      return direction * (left.localeCompare(right) || b.subjectId.localeCompare(a.subjectId));
    });
  };
  const entries = (request: Request): KernelRecording | undefined => {
    if (!state) return undefined;
    if (state === 'denied') return { status: 403, code: 'forbidden' };
    if (state === 'unavailable') return unavailable;
    if (state === 'preparing' && !titlePrepared && new URL(request.url).searchParams.get('orderBy') === 'title')
      return preparing;
    const query = new URL(request.url).searchParams;
    if (
      (query.has('titleContains') || query.has('titlePrefix')) &&
      (query.get('orderBy') !== 'title' ||
        query.has('page') ||
        (query.has('titleContains') && query.has('titlePrefix')))
    )
      return { status: 400, code: 'invalid_request', type: 'https://rezics.com/problems/invalid-request' };
    const requestedLimit = Number(query.get('limit'));
    const limit =
      requestedLimit > 0 && requestedLimit <= LIBRARY_PAGE_LIMIT && Number.isInteger(requestedLimit)
        ? requestedLimit
        : LIBRARY_PAGE_LIMIT;
    const cursor = query.get('cursor');
    const requestedPage = Number(query.get('page'));
    const offset =
      cursor === null ? Math.max(0, requestedPage - 1) * limit : Number(/^member-shelf:(\d+)$/u.exec(cursor)?.[1]);
    const ordered = page(request);
    if (!Number.isSafeInteger(offset) || (cursor !== null && (offset < 1 || offset >= ordered.length)))
      return { status: 400, code: 'invalid_cursor', type: 'https://rezics.com/problems/invalid-cursor' };
    const pages = Math.ceil(ordered.length / limit);
    const through = ordered.length > 8192 ? Math.floor(4096 / limit) + 1 : pages;
    const end = requestedPage > through ? ordered.length : offset + limit;
    const withheld = state === 'withheld-first' && offset === 0 && ordered.length > limit;
    const order = query.get('orderBy');
    return {
      status: 200,
      ...(order === 'personalScore' ? { scoreQuestion } : {}),
      ...(requestedPage
        ? {
            navigation: {
              page: requestedPage,
              pages,
              through,
              sparse: withheld,
            },
          }
        : {}),
      libraryEntries: ordered.slice(requestedPage > through || withheld ? end : offset, end).map((row) => {
        const session = row.activeProgressSession;
        const entry = {
          ...row,
          ...(order === 'title' ? { titleCoverage: 'labelled' as const } : {}),
          ...(order === 'priority' || order === 'personalScore'
            ? { [order]: placement.get(row.subjectId)?.[order] ?? null }
            : {}),
        };
        if (session?.presentation.meaning !== 'known') return entry;
        return {
          ...entry,
          activeProgressSession: {
            ...session,
            presentation: recordedProgressPresentation(session.mode, session.unit, request),
          },
        };
      }),
      next: end < ordered.length ? `member-shelf:${end}` : null,
    };
  };
  const summary = (request: Request): KernelRecording | undefined => {
    if (!state) return undefined;
    const all = population;
    const selected = current(request);
    return {
      status: 200,
      tabs: Object.fromEntries(
        states.map((bucket) => [
          bucket,
          {
            total:
              bucket === 'collections'
                ? collectionCount
                : all.filter((row) => bucket === 'all' || row.state === bucket).length,
            shown:
              bucket === 'collections'
                ? collectionCount
                : selected.filter((row) => bucket === 'all' || row.state === bucket).length,
          },
        ]),
      ),
    };
  };
  const labelAssignments = (request: Request): KernelRecording | undefined => {
    if (!state) return undefined;
    const query = new URL(request.url).searchParams;
    const target = query.get('labelId');
    const rows = population.filter((_, index) =>
      target === id(803) ? index === 3 || index === 6 : target === id(802) ? index === 4 : index < 3,
    );
    if (!target) {
      return {
        status: 200,
        assignments: labels.map((label, index) => ({
          id: id(2400 + index),
          labelId: label.id,
          subjectId: query.get('subjectId'),
          revision: 1,
          label: { name: label.name },
        })),
        next: null,
      };
    }
    return {
      status: 200,
      label: labels.find((label) => label.id === target),
      assignments: rows.map((row, index) => ({
        id: id(2500 + index),
        labelId: target,
        subjectId: row.subjectId,
        revision: 1,
        subject: row.subject,
        libraryEntry: {
          subjectId: row.subjectId,
          revision: row.revision,
          incarnationId: row.incarnationId,
          state: row.state,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          lastActivityAt: row.lastActivityAt,
          finishedAt: row.finishedAt,
          activeProgressSession: row.activeProgressSession,
        },
      })),
      next: null,
    };
  };
  function shelfSubject(subjectId: string | undefined) {
    // Keep the fully recorded work and its translated page with their own handlers.
    if (!state || !subjectId || subjectId === shelfPage.subject) return;
    const row = population.find((entry) => entry.subjectId === subjectId);
    if (!row) return;
    const { label, type } = row.subject;
    const synopsis = shelfDescriptions.get(subjectId);
    return {
      status: 200,
      account: null,
      related: {},
      summary: { ...row.subject, creativeWork: true },
      subject: {
        ...shelfPage.reads.r0.body.subject,
        release: activeDefinitions.digest,
        id: subjectId,
        type,
        labels: { [label.language]: label.value },
        descriptions: synopsis ? { en: synopsis } : {},
        aliases: {},
        statements: {},
        relationCounts: {},
      },
    };
  }
  const status = shelfStatusFixture((subjectId) => population.find((row) => row.subjectId === subjectId));
  const routes: FakeRoute[] = [
    ...status.routes,
    {
      method: 'PUT',
      path: /^\/v1\/libraryEntries\/([^/:]+)$/,
      story: async ({ match, request }) => {
        if (!state || state === 'first-use') return;
        const entry = population.find((row) => row.subjectId === match?.[1]);
        if (!entry || entry.audience !== 'private') return;
        const change = (await request.json()) as {
          state: string;
          revision: number;
          incarnationId: string;
          audience?: string;
        };
        if (change.incarnationId !== entry.incarnationId || change.revision !== entry.revision)
          return { status: 409, code: 'conflict' };
        if (
          change.audience ||
          !states.some((value) => value !== 'collections' && value !== 'all' && value === change.state)
        )
          return { status: 400, code: 'invalid' };
        entry.state = change.state;
        entry.revision++;
        entry.updatedAt = entry.lastActivityAt = new Date().toISOString();
        entry.finishedAt = change.state === 'completed' ? entry.updatedAt : null;
        return { status: 200, libraryEntry: entry };
      },
    },
    {
      method: 'GET',
      path: /^\/v1\/libraryEntries\/[^/:]+$/,
      story: ({ request }) => {
        if (!state) return undefined;
        const entry = population.find((row) => new URL(request.url).pathname.endsWith(row.subjectId));
        return entry ? { status: 200, libraryEntry: entry } : undefined;
      },
    },
    { method: 'GET', path: '/v1/libraryEntries', story: ({ request }) => entries(request) },
    { method: 'GET', path: '/v1/libraryShelfSummary', story: ({ request }) => summary(request) },
    {
      method: 'GET',
      path: '/v1/libraryShelfTypes',
      story: () =>
        state
          ? {
              status: 200,
              types: [...new Set(population.map((row) => row.subject.type))].map((type) => ({
                type,
                count: population.filter((row) => row.subject.type === type).length,
              })),
              next: null,
            }
          : undefined,
    },
    {
      method: 'GET',
      path: '/v1/libraryLabels',
      story: ({ request }) =>
        state
          ? {
              status: 200,
              labels:
                state === 'first-use'
                  ? []
                  : labels.filter((label) => label.name.startsWith(new URL(request.url).searchParams.get('q') ?? '')),
              next: null,
            }
          : undefined,
    },
    {
      method: 'GET',
      path: /^\/v1\/libraryLabels\/[^/]+$/,
      story: ({ request }) =>
        state
          ? { status: 200, label: labels.find((label) => new URL(request.url).pathname.endsWith(label.id)) }
          : undefined,
    },
    { method: 'GET', path: '/v1/libraryLabelAssignments', story: ({ request }) => labelAssignments(request) },
    {
      method: 'POST',
      path: '/v1/libraryShelfTitlePreparation',
      story: () => {
        if (!state) return undefined;
        titlePrepared = true;
        return { status: 200, installation: 'installed', prepared: population.length };
      },
    },
    {
      method: 'GET',
      path: /^\/v1\/subjects\/([^/:]+)$/,
      story: ({ match }) => shelfSubject(match?.[1]),
    },
    {
      method: 'GET',
      path: /^\/v1\/subjects\/([^/]+)\/links$/,
      story: ({ match }) => {
        if (shelfSubject(match?.[1])?.subject.type !== 'schema:TVSeries') return;
        return {
          status: 200,
          links: [],
          next: null,
          freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
        };
      },
    },
    {
      method: 'POST',
      path: '/v1/pages:read',
      story: async ({ request }) => {
        if (!state) return;
        const body = await request.json().catch(() => undefined);
        const target = body?.target;
        if (!target?.subject || (target.view && target.view !== 'overview')) return;
        const read = shelfSubject(target.subject);
        if (!read) return;
        const { status, ...subject } = read;
        // Only the header and synopsis belong to this work. Never copy another book's relations.
        return {
          status,
          subject: target.subject,
          profile: shelfPage.profile,
          template: shelfPage.template,
          document: {
            root: shelfPage.document.root,
            content: shelfPage.document.content.filter(({ type }) => type === 'Slot' || type === 'Summary'),
          },
          views: ['overview'],
          reads: { r0: { status, body: subject } },
        };
      },
    },
  ];
  return {
    routes,
    entries,
    summary,
    labelAssignments,
    loseStatusConfirmationReply: status.loseConfirmationReply,
    statusTarget(title: string) {
      const row = population.find((entry) => entry.subject.label.value === title);
      if (!row) throw new Error('Missing shelf status fixture');
      const { subjectId, incarnationId, revision } = row;
      return { subjectId, incarnationId, revision };
    },
    acceptFirstSave(subjectId: string, entry?: MemberEntry) {
      if (state !== 'first-use') return;
      population = population.filter((item) => item.subjectId !== subjectId);
      if (entry && entry.subjectId === subjectId)
        population.unshift({
          ...entry,
          lastActivityAt: entry.updatedAt,
          finishedAt: entry.state === 'completed' ? entry.updatedAt : null,
          activeProgressSession: null,
        });
    },
    select(next: MemberShelfState | null, collections = 0) {
      status.reset();
      state = next;
      collectionCount = collections;
      titlePrepared = false;
      const original = next === null || next === 'first-use' ? [] : memberEntries();
      if (next === 'inventory' || next === 'inventory-changed') {
        const titles = ['Port of Glass', 'Port of Glass', 'Port of Glass', '000073', '＝2+3', 'North, "South"\nEast'];
        population = titles.map((title, index) => {
          const source = original[index % 4]!;
          const type = index < 2 ? 'bf:Instance' : 'schema:Book';
          const subjectId = id(2900 + index);
          const date = new Date(Date.UTC(2026, 10, 22 - index)).toISOString();
          return {
            ...source,
            subjectId,
            incarnationId: id(3000 + index),
            lastActivityAt: date,
            activeProgressSession: null,
            subject: {
              ...source.subject,
              id: subjectId,
              type,
              types: [type],
              cover: null,
              label: { value: title, language: 'en' },
              ...(index === 0
                ? {
                    description: {
                      value: next === 'inventory' ? 'Harbor Press, 2018' : 'Revised in 2020',
                      language: 'en',
                    },
                  }
                : {}),
            },
          };
        });
        if (next === 'inventory-changed') population.splice(1, 1);
        return;
      }
      if (next === 'watchlist') {
        const template = original.find((row) => row.subject.type === 'schema:Movie')!;
        population = watchlist.map((film, index) => ({
          ...template,
          subjectId: film.id,
          incarnationId: id(2800 + index),
          createdAt: film.added,
          updatedAt: film.added,
          lastActivityAt: film.added,
          subject: { ...template.subject, id: film.id, label: { value: film.title, language: 'en' }, cover: null },
        }));
        return;
      }
      population =
        next === 'extended'
          ? largeEntries(original, 8227)
          : next === 'large' || next === 'withheld-first'
            ? largeEntries(original)
            : next === 'sparse'
              ? original.slice(0, 3)
              : original;
    },
  };
}
export const memberShelfFixture = createMemberShelfFixture();
