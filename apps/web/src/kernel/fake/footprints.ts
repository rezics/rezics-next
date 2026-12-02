import { subjectRoles } from '../../footprint/model';
import type { EntryInput, FootprintLoad } from '../../footprint/server';
import type { FakeRoute } from '../fake-modules';
import { storySubjects } from '../story-subjects';

type ReadyPage = Extract<FootprintLoad, { kind: 'ready' }>;
type Entry = ReadyPage['page']['entries'][number];
type Totals = NonNullable<ReadyPage['totals']>;
type ProviderPage = NonNullable<ReadyPage['providers']>;
type Scenario = 'timeline' | 'empty' | 'read-retry' | 'correction-retry';

const book = storySubjects[2];
const game = storySubjects[7];
export const footprintStoryBookId = book.id;
const bookEntryId = '019b37c0-182e-7000-8000-000000000401';
const titles = { [book.id]: book.labels.en, [game.id]: game.labels.en };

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
    id: '019b37c0-182e-7000-8000-000000000403',
    targetId: game.id,
    recordedAt: '2026-11-22T18:00:00Z',
    revision: 1,
    measurement: 'reported',
  },
];
const providers: ProviderPage = { steamLookup: false, observations: [], next: null };

type Fixture = {
  scenario: Scenario;
  entries: Entry[];
  failedRead: boolean;
  receipt?: { key: string; body: string; response: { status: number; id: string; revision: number } };
};
let active: Fixture | undefined;

export function prepareFootprints(scenario: Scenario) {
  return () => {
    const fixture: Fixture = {
      scenario,
      entries: scenario === 'empty' ? [] : [...initialEntries],
      failedRead: false,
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
    path: '/v1/footprints',
    story: ({ request }) => {
      const fixture = storyFixture(request);
      if (!fixture) return;
      if (fixture.scenario === 'read-retry' && !fixture.failedRead) {
        fixture.failedRead = true;
        return unavailable;
      }
      const query = new URL(request.url).searchParams;
      const entries = scopedEntries(fixture, query);
      const visibleTitles = Object.fromEntries(
        Object.entries(titles).filter(
          ([id]) => id === query.get('targetId') || entries.some((entry) => entry.targetId === id),
        ),
      );
      const page: ReadyPage['page'] = { entries, titles: visibleTitles, next: null };
      return { status: 200, ...page, headers };
    },
  },
  {
    method: 'GET',
    path: '/v1/footprintTotals',
    story: ({ request }) => {
      const fixture = storyFixture(request);
      if (!fixture) return;
      return {
        status: 200,
        __responseBody: summarize(scopedEntries(fixture, new URL(request.url).searchParams)),
        headers,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/footprintProviderTotals',
    story: ({ request }) => {
      if (storyFixture(request)) return { status: 200, ...providers, headers };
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
      const next: Entry = {
        ...change,
        id: previous.id,
        recordedAt: previous.recordedAt,
        revision: revision + 1,
        measurement: previous.measurement,
      };
      fixture.entries = fixture.entries.map((entry) => (entry === previous ? next : entry));
      const response = { status: 200, id: next.id, revision: next.revision };
      const loseAcknowledgement = fixture.scenario === 'correction-retry' && !fixture.receipt;
      fixture.receipt = { key, body, response };
      return loseAcknowledgement ? unavailable : { ...response, headers };
    },
  },
];
