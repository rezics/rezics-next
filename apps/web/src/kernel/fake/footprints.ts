import { gameId, gameSummary, isGameShowcase } from '../fixtures/game-showcase';
import { playTimes, playTitles } from '../fixtures/game-time';
import { subjectRoles } from '../../footprint/model';
import type { EntryInput, FootprintLoad } from '../../footprint/server';
import type { FakeRoute } from '../fake-modules';
import { fieldnotes } from './software-showcase';
import { storySubjects } from '../story-subjects';

type ReadyPage = Extract<FootprintLoad, { kind: 'ready' }>;
type Entry = ReadyPage['page']['entries'][number];
type Totals = NonNullable<ReadyPage['totals']>;
type ProviderPage = NonNullable<ReadyPage['providers']>;
type Scenario =
  | 'launcher'
  | 'play'
  | 'usage'
  | 'partial'
  | 'timeline'
  | 'paged-target'
  | 'stale-total'
  | 'empty'
  | 'read-retry'
  | 'stale-record'
  | 'correction-retry';

const book = storySubjects[2];
const game = storySubjects[7];
export const footprintStoryBookId = book.id;
export const footprintStoryGameId = game.id;
const bookEntryId = '019b37c0-182e-7000-8000-000000000401';
const novel = '019b37c0-182e-7000-8000-000000000410';
const laptop = '019b37c0-182e-7000-8000-000000000420';
const desktop = '019b37c0-182e-7000-8000-000000000421';
const titles = {
  [fieldnotes.id]: fieldnotes.label,
  [laptop]: 'Travel laptop',
  [desktop]: 'Studio desktop',
  [novel]: 'The Life and Opinions of Tristram Shandy, Gentleman',
  [book.id]: book.labels.en,
  [game.id]: game.labels.en,
};

const usageEntries: Entry[] = [
  {
    id: '019b37c0-182e-7000-8000-000000000430',
    targetId: book.id,
    softwareId: fieldnotes.id,
    deviceId: laptop,
    day: '2026-11-23',
    recordedAt: '2026-11-24T09:30:00Z',
    revision: 1,
    measurement: 'reported',
    durationSeconds: 1800,
  },
  ...[laptop, desktop, laptop].map((deviceId, index): Entry => ({
    id: '019b37c0-182e-7000-8000-00000000043' + (index + 1),
    targetId: fieldnotes.id,
    deviceId,
    startedAt: index === 0 ? '2026-11-23T23:45:30Z' : '2026-11-23T23:45:00Z',
    endedAt: index === 0 ? '2026-11-24T00:15:30Z' : '2026-11-24T00:15:00Z',
    recordedAt: index === 0 ? '2026-11-24T00:15:31Z' : '2026-11-24T09:00:00Z',
    revision: 1,
    measurement: index === 0 ? 'process_elapsed' : 'reported',
    durationSeconds: 1800,
  })),
];

const initialEntries: Entry[] = [
  {
    id: bookEntryId,
    targetId: book.id,
    day: '2026-11-24',
    recordedAt: '2026-11-24T21:00:00Z',
    revision: 1,
    durationSeconds: 1800,
    measurement: 'reported',
  },
  {
    id: '019b37c0-182e-7000-8000-000000000402',
    targetId: game.id,
    startedAt: '2026-11-23T20:00:00Z',
    endedAt: '2026-11-23T21:30:00Z',
    recordedAt: '2026-11-23T21:30:00Z',
    revision: 1,
    durationSeconds: 5400,
    measurement: 'process_elapsed',
  },
  {
    id: '019b37c0-182e-7000-8000-000000000404',
    targetId: game.id,
    day: '2026-11-23',
    recordedAt: '2026-11-24T11:00:00Z',
    revision: 1,
    measurement: 'reported',
  },
  {
    id: '019b37c0-182e-7000-8000-000000000405',
    day: '2026-11-22',
    recordedAt: '2026-11-22T18:00:00Z',
    revision: 1,
    measurement: 'reported',
    durationSeconds: 0,
  },
  ...Array.from({ length: 16 }, (_, i): Entry => {
    const day = '2026-11-' + String(21 - i).padStart(2, '0');
    return {
      id: '019b37c0-182e-7000-8000-000000000' + (500 + i),
      targetId: i % 3 ? game.id : novel,
      day,
      recordedAt: day + 'T19:00:00Z',
      revision: 1,
      measurement: 'reported',
      durationSeconds: 900 + i * 120,
    };
  }),
  {
    id: '019b37c0-182e-7000-8000-000000000403',
    durationSeconds: 600,
    targetId: game.id,
    recordedAt: '2026-11-22T18:00:00Z',
    revision: 1,
    measurement: 'reported',
  },
];
const providers: ProviderPage = { steamLookup: false, observations: [], next: null };
function providerWindow(earlier: boolean): ProviderPage {
  return {
    steamLookup: false,
    observations: [
      {
        id: earlier ? '019b37c0-182e-7000-8000-000000000701' : '019b37c0-182e-7000-8000-000000000702',
        targetId: game.id,
        provider: earlier ? 'xbox' : 'steam',
        sourceAccount: earlier ? 'Old console' : 'Desktop player',
        externalTitle: game.labels.en,
        durationSeconds: earlier ? 7200 : 3600,
        window: 'lifetime',
        observedAt: earlier ? '2026-10-21T16:00:00Z' : '2026-11-24T16:00:00Z',
      },
    ],
    next: earlier ? null : 'previous-total',
  };
}

type Fixture = {
  scenario: Scenario;
  entries: Entry[];
  failedRead: boolean;
  total?: 'changed' | 'removed';
  inspect: boolean;
  compare: boolean;
  delayed?: string;
  delayReads: number;
  failedInspection?: boolean;
  imports: Map<string, { body: string; id: string }>;
  receipt?: { key: string; body: string; response: { status: number; id: string; revision: number } };
};
let active: Fixture | undefined;

export function prepareFootprints(scenario: Scenario, review?: 'inspect' | 'compare') {
  return () => {
    const fixture: Fixture = {
      scenario,
      inspect: review === 'inspect',
      compare: review === 'compare',
      delayReads: 0,
      entries:
        review === 'inspect' || scenario === 'play'
          ? playTimes()
          : scenario === 'empty' || scenario === 'launcher'
            ? []
            : scenario === 'usage'
              ? [...usageEntries]
              : scenario === 'paged-target'
                ? initialEntries.map((entry) => ({ ...entry, targetId: game.id }))
                : [...initialEntries],
      failedRead: false,
      imports: new Map(),
    };
    active = fixture;
    return () => {
      if (active === fixture) active = undefined;
    };
  };
}

const headers = { 'cache-control': 'private, no-store' };
const unavailable = { status: 503, code: 'dependency_unavailable', headers };
const conflict = { status: 409, code: 'conflict', headers };

function storyFixture(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' ? active : undefined;
}

function scopedEntries(fixture: Fixture, query: URLSearchParams) {
  const from = (query.get('from') ?? query.get('fromDay'))?.slice(0, 10);
  const before = (query.get('before') ?? query.get('beforeDay'))?.slice(0, 10);
  return fixture.entries.filter((entry) => {
    const time = (entry.startedAt ?? entry.day)?.slice(0, 10);
    return (
      [...subjectRoles, 'progressSessionId' as const].every((role) => {
        const selected = query.get(role);
        return selected === null || entry[role] === selected;
      }) &&
      (from === undefined || (time !== undefined && time >= from)) &&
      (before === undefined || (time !== undefined && time < before))
    );
  });
}

function summarize(entries: Entry[]): Totals {
  const totals: Totals = [];
  for (const measurement of ['reported', 'process_elapsed'] as const) {
    const matching = entries.filter((entry) => entry.measurement === measurement);
    if (!matching.length) continue;
    const measured = matching.flatMap((entry) => (entry.durationSeconds === undefined ? [] : [entry.durationSeconds]));
    totals.push({
      measurement,
      entries: String(matching.length),
      measuredEntries: String(measured.length),
      seconds: String(measured.reduce((sum, seconds) => sum + seconds, 0)),
    });
  }
  return totals;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      if (storyFixture(request)?.scenario !== 'launcher') return;
      const original = new URL(request.url).searchParams.get('ids') ?? '';
      if (!isGameShowcase(original) || !Object.hasOwn(playTitles, original)) return;
      return { status: 200, previews: [{ original, summary: gameSummary(original), artwork: [], typeLabel: '' }] };
    },
  },
  {
    method: 'POST',
    path: '/v1/footprints',
    story: async ({ request }) => {
      const fixture = storyFixture(request);
      if (fixture?.scenario !== 'launcher') return;
      if (fixture.inspect) await new Promise((resolve) => setTimeout(resolve, 1400));
      const text = await request.text();
      const { originId, ...body } = JSON.parse(text) as EntryInput;
      if (!originId || request.headers.get('idempotency-key') !== JSON.stringify(originId)) return conflict;
      const known = fixture.imports.get(originId);
      if (known && fixture.delayed === known.id) return conflict;
      if (known) return known.body === text ? { status: 201, id: known.id, revision: 1, headers } : conflict;
      const id = '019b37c0-182e-7000-8000-' + String(93000 + fixture.imports.size).padStart(12, '0');
      fixture.imports.set(originId, { body: text, id });
      // Simulate an existing owner correction and an interrupted acknowledgement on a separate origin.
      const corrected = originId === 'b1359000-3333-4052-8384-000000000003';
      // An acknowledged record can move off this title, be removed, or fail its first reads.
      if (fixture.compare && originId === 'b1359000-3333-4052-8384-000000000004')
        return { status: 201, id, revision: 1, headers };
      if (fixture.compare && originId === 'b1359000-3333-4052-8384-000000000005') fixture.delayed = id;
      fixture.entries.push({
        ...body,
        id,
        revision: corrected ? 2 : 1,
        measurement: 'process_elapsed',
        recordedAt: '2026-11-10T10:00:00Z',
        ...(corrected && { durationSeconds: 30 }),
        ...(corrected &&
          fixture.compare && {
            targetId: gameId(100),
            startedAt: '2026-10-05T10:00:00.000Z',
            endedAt: '2026-10-05T10:00:30.000Z',
            platformId: gameId(20),
          }),
      });
      return !fixture.compare && fixture.imports.size === 1 ? unavailable : { status: 201, id, revision: 1, headers };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/footprints\/([^/]+)$/,
    story: ({ request, match }) => {
      const fixture = storyFixture(request);
      if (!fixture) return;
      const record = fixture.entries.find((row) => row.id === match?.[1]);
      if (record && record.id === fixture.delayed && fixture.delayReads++ < 2) return unavailable;
      return record
        ? { status: 200, record, titles: { ...titles, ...playTitles }, headers }
        : { status: 404, code: 'not_found', headers };
    },
  },

  {
    method: 'GET',
    path: '/v1/footprints',
    story: ({ request }) => {
      const fixture = storyFixture(request);
      if (!fixture) return;
      if (fixture.scenario === 'read-retry' && !fixture.failedRead) {
        fixture.failedRead = true;
        return unavailable;
      }
      const query = new URL(request.url).searchParams;
      if (fixture.inspect && fixture.imports.size) {
        if (query.has('targetId') && !fixture.failedInspection) {
          fixture.failedInspection = true;
          return unavailable;
        }
        if (!query.has('targetId') && !fixture.failedRead) {
          fixture.failedRead = true;
          return unavailable;
        }
      }
      const time = (entry: Entry) => entry.startedAt ?? (entry.day ? entry.day + 'T00:00:00Z' : '');
      const all = scopedEntries(fixture, query).sort(
        (a, b) => time(b).localeCompare(time(a)) || b.id.localeCompare(a.id),
      );
      const offset = query.get('cursor') === 'earlier' ? 20 : 0;
      const entries = all.slice(offset, offset + 20);
      const visibleTitles = Object.fromEntries(
        Object.entries(
          fixture.scenario === 'play' || fixture.scenario === 'launcher' ? { ...titles, ...playTitles } : titles,
        ).filter(([id]) =>
          subjectRoles.some((role) => id === query.get(role) || entries.some((entry) => entry[role] === id)),
        ),
      );
      const page: ReadyPage['page'] = {
        entries,
        titles: visibleTitles,
        next: all.length > offset + 20 ? 'earlier' : null,
      };
      return { status: 200, ...page, headers };
    },
  },
  {
    method: 'GET',
    path: '/v1/footprintTotals',
    story: ({ request }) => {
      const fixture = storyFixture(request);
      if (!fixture) return;
      if (fixture.scenario === 'partial') return unavailable;
      return {
        status: 200,
        __responseBody: summarize(scopedEntries(fixture, new URL(request.url).searchParams)),
        headers,
      };
    },
  },
  {
    method: 'DELETE',
    path: /^\/v1\/footprintProviderTotals\/([^/]+)$/,
    story: ({ request, match }) => {
      const fixture = storyFixture(request);
      if (fixture?.scenario !== 'stale-total' || match?.[1] !== providerWindow(false).observations[0]!.id) return;
      const observedAt = new URL(request.url).searchParams.get('observedAt');
      if (!fixture.total) fixture.total = 'changed';
      if (fixture.total !== 'changed' || observedAt !== '2026-11-24T17:00:00Z') return conflict;
      fixture.total = 'removed';
      return { status: 200, id: match[1], headers };
    },
  },
  {
    method: 'GET',
    path: '/v1/footprintProviderTotals',
    story: ({ request }) => {
      const fixture = storyFixture(request);
      if (!fixture) return;
      const query = new URL(request.url).searchParams;
      if (fixture.scenario === 'launcher' && query.get('targetId') === gameId(1)) {
        return {
          status: 200,
          steamLookup: false,
          next: null,
          headers,
          observations: [
            {
              ...providerWindow(false).observations[0]!,
              targetId: gameId(1),
              externalTitle: playTitles[gameId(1)]!,
              durationSeconds: 360000,
            },
          ],
        };
      }
      if (fixture.scenario === 'stale-total') {
        const page = providerWindow(false);
        const total = page.observations[0]!;
        total.durationSeconds = fixture.total ? 345600 : 360000;
        if (fixture.total) total.observedAt = '2026-11-24T17:00:00Z';
        return { status: 200, ...page, observations: fixture.total === 'removed' ? [] : [total], next: null, headers };
      }
      const page =
        fixture.scenario === 'paged-target' && query.get('targetId') === game.id
          ? providerWindow(query.get('cursor') === 'previous-total')
          : providers;
      return { status: 200, ...page, headers };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/footprints\/([^/]+):retire$/,
    story: async ({ request, match }) => {
      const fixture = storyFixture(request);
      if (!fixture) return;
      const entry = fixture.entries.find((item) => item.id === match?.[1]);
      const { revision } = (await request.json()) as { revision: number };
      if (!entry || entry.revision !== revision) return conflict;
      fixture.entries = fixture.entries.filter((item) => item !== entry);
      return { status: 200, id: entry.id, revision: entry.revision + 1, headers };
    },
  },
  {
    method: 'PUT',
    path: /^\/v1\/footprints\/([^/]+)$/,
    story: async ({ request, match }) => {
      const fixture = storyFixture(request);
      if (!fixture) return;
      const id = match?.[1];
      const key = request.headers.get('idempotency-key');
      const body = await request.text();
      if (!key) return conflict;
      if (fixture.receipt?.key === key)
        return fixture.receipt.body === body && fixture.receipt.response.id === id
          ? { ...fixture.receipt.response, headers }
          : conflict;

      const previous = fixture.entries.find((entry) => entry.id === id);
      const { revision, ...change } = JSON.parse(body) as Omit<EntryInput, 'originId'> & { revision: number };
      if (!previous || revision !== previous.revision) return conflict;
      if (fixture.scenario === 'stale-record' && previous.durationSeconds === 1800) {
        fixture.entries = fixture.entries.map((row) =>
          row === previous ? { ...previous, durationSeconds: 2100, revision: revision + 1 } : row,
        );
        return conflict;
      }
      const next: Entry = {
        ...change,
        id: previous.id,
        recordedAt: previous.recordedAt,
        revision: revision + 1,
        measurement: previous.measurement,
      };
      fixture.entries = fixture.entries.map((entry) => (entry === previous ? next : entry));
      const response = { status: 200, id: next.id, revision: next.revision };
      const loseAcknowledgement =
        (fixture.scenario === 'correction-retry' || fixture.scenario === 'play') && !fixture.receipt;
      fixture.receipt = { key, body, response };
      return loseAcknowledgement ? unavailable : { ...response, headers };
    },
  },
];
