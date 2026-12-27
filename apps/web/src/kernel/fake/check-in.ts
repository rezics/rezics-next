import type { CheckInXpActivity } from '../../features/check-in/server';
import type { FakeRoute } from '../fake-modules';
import { storySubjects } from '../story-subjects';
import {
  interfaceCursors,
  interfaceInventory,
  interfaceRealmId,
  interfaceRealmTitle,
  interfaceRealmHome,
} from './realm-home-interface';

type CheckInStory =
  | 'namesakes'
  | 'eligible'
  | 'reconciled'
  | 'checked-in'
  | 'history'
  | 'site-and-realm'
  | 'denied'
  | 'attendance-only'
  | 'paged-history'
  | 'retry';
type ScopeState = { checkedIn: boolean; claimed: boolean; rows: CheckInXpActivity[] };
type Fixture = {
  scenario: CheckInStory;
  global: ScopeState;
  realm: ScopeState;
  namesakes: Map<string, ScopeState>;
  attendanceReadFailed: boolean;
  attendanceWriteFailed: boolean;
  historyReadFailed: boolean;
};

const day = '2026-12-02';
export const checkInSubject = storySubjects[0].id;
export const ineligibleCheckInSubject = storySubjects[1].id;
const history: CheckInXpActivity[] = [
  { day: '2026-12-01', kind: 'correction', xpDelta: -25, reason: 'source_withdrawn' },
  { day: '2026-11-30', kind: 'award', xpDelta: 25 },
  { day: '2026-11-29', kind: 'correction', xpDelta: -25, reason: 'eligibility_corrected' },
  { day: '2026-11-28', kind: 'award', xpDelta: 25 },
  { day: '2026-11-27', kind: 'award', xpDelta: 25 },
];
const namesakes = [
  { realmId: '01a1a800-0000-7000-8000-000000000092', description: 'A monthly workshop on bilingual poetry.' },
  { realmId: '01a1a800-0000-7000-8000-000001000092', description: 'A monthly workshop on bilingual poetry.' },
];

let active: Fixture | undefined;

export function prepareCheckInFixture(scenario: CheckInStory) {
  return () => {
    const fixture: Fixture = {
      scenario,
      global: {
        checkedIn: scenario === 'checked-in' || scenario === 'history' || scenario === 'paged-history',
        claimed: scenario === 'checked-in',
        rows:
          scenario === 'reconciled'
            ? ['2026-12-01', '2026-11-30', '2026-11-29'].map((day) => ({ day, kind: 'award' as const, xpDelta: 25 }))
            : scenario === 'history'
              ? [...history]
              : scenario === 'checked-in'
                ? [{ day, kind: 'award', xpDelta: 25 }]
                : [],
      },
      realm: { checkedIn: false, claimed: false, rows: [] },
      namesakes: new Map<string, ScopeState>(
        namesakes.map(({ realmId }, index) => [
          realmId,
          {
            checkedIn: true,
            claimed: index === 1,
            rows: index === 1 ? [{ day, kind: 'award', xpDelta: 25 }] : [],
          },
        ]),
      ),
      attendanceReadFailed: false,
      attendanceWriteFailed: false,
      historyReadFailed: false,
    };
    active = fixture;
    return () => {
      if (active === fixture) active = undefined;
    };
  };
}

const denied = { status: 403, code: 'forbidden' };
const closed = { status: 403, code: 'platform_closed' };
const unavailable = { status: 503, code: 'dependency_unavailable' };

function fixtureFor(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' ? active : undefined;
}

function readAttendance(scope: ScopeState) {
  return { status: 200, day, checkedIn: scope.checkedIn };
}

function readXp(scope: ScopeState, isRealm: boolean) {
  const totalXp = scope.rows.reduce((total, row) => total + row.xpDelta, 0);
  return {
    status: 200,
    progress: {
      version: 1,
      totalXp,
      level: 1 + Math.floor(totalXp / 100),
      nextLevelXp: (Math.floor(totalXp / 100) + 1) * 100,
    },
    task: { id: isRealm ? 'realm_publication' : 'catalogue_adoption', completed: scope.claimed },
  };
}

const scopePath = /^\/v1\/checkIn\/(global|realms\/[^/]+)(\/xp(?:\/history)?)?$/;

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      if (!active || active.scenario === 'denied') return;
      const id = new URL(request.url).searchParams.get('ids');
      const entry = storySubjects.slice(0, 2).find((item) => item.id === id);
      if (!entry) return;
      return {
        status: 200,
        previews: [
          {
            original: entry.id,
            summary: {
              id: entry.id,
              types: [entry.type],
              label: { value: entry.labels.en, language: 'en' },
              cover: null,
            },
          },
        ],
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/me/realms',
    story: ({ request }) => {
      const fixture = fixtureFor(request);
      if (!fixture) return;
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (fixture.scenario === 'namesakes' && !cursor)
        return {
          status: 200,
          items: namesakes.map(({ realmId, description }) => ({
            realmId,
            name: interfaceRealmTitle,
            current: { description },
          })),
          next: interfaceCursors.next,
        };
      const first =
        fixture.scenario === 'attendance-only' || fixture.scenario === 'paged-history'
          ? interfaceCursors.sparse
          : interfaceCursors.member;
      const page = interfaceInventory(cursor ?? first);
      return page ? { status: 200, ...page } : { status: 400, code: 'invalid_request' };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/realms\/([^/]+)\/presentation$/,
    story: ({ request, match }) => {
      if (fixtureFor(request)?.scenario !== 'namesakes') return;
      const realm = namesakes.find(({ realmId }) => realmId === match?.[1]);
      if (!realm) return;
      return {
        status: 200,
        community: {
          ...interfaceRealmHome(true).presentation,
          ...realm,
          join: { membership: 'member', action: 'leave' },
        },
      };
    },
  },
  ...(['GET', 'POST'] as const).map((method): FakeRoute => ({
    method,
    path: scopePath,
    story: async ({ request, match }) => {
      const fixture = fixtureFor(request);
      if (!fixture || !match) return;
      const isRealm = match[1] !== 'global';
      const scope = !isRealm
        ? fixture.global
        : match[1] === `realms/${interfaceRealmId}`
          ? fixture.realm
          : fixture.scenario === 'namesakes'
            ? fixture.namesakes.get(match[1]!.slice('realms/'.length))
            : undefined;
      if (!scope || fixture.scenario === 'denied') return denied;
      const endpoint = match[2];
      if (endpoint && isRealm && fixture.scenario === 'attendance-only') return closed;

      if (method === 'GET') {
        if (endpoint === '/xp/history') {
          if (isRealm && fixture.scenario === 'paged-history' && scope.claimed && !fixture.historyReadFailed) {
            fixture.historyReadFailed = true;
            return unavailable;
          }
          return { status: 200, rows: scope.rows };
        }
        if (endpoint === '/xp') return readXp(scope, isRealm);
        if (!isRealm && fixture.scenario === 'retry' && !fixture.attendanceReadFailed) {
          fixture.attendanceReadFailed = true;
          return unavailable;
        }
        return readAttendance(scope);
      }

      const body = (await request.json()) as { kind?: string; subjectId?: string };
      if (!endpoint && body.kind === 'check-in') {
        if (!isRealm && fixture.scenario === 'retry' && !fixture.attendanceWriteFailed) {
          fixture.attendanceWriteFailed = true;
          return unavailable;
        }
        scope.checkedIn = true;
        return readAttendance(scope);
      }
      if (endpoint === '/xp') {
        if (!scope.checkedIn || body.subjectId !== checkInSubject) return { status: 422, code: 'check_in_ineligible' };
        if (!scope.claimed) {
          scope.claimed = true;
          scope.rows.unshift({ day, kind: 'award', xpDelta: 25 });
          if (!isRealm && fixture.scenario === 'reconciled') return unavailable;
        }
        return readXp(scope, isRealm);
      }
      return { status: 400, code: 'invalid_request' };
    },
  })),
];
