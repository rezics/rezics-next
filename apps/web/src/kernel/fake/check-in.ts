import type { CheckInXpActivity } from '../../features/check-in/server';
import type { FakeRoute } from '../fake-modules';
import { storySubjects } from '../story-subjects';
import { interfaceCursors, interfaceInventory, interfaceSpaceId } from './realm-home-interface';

type CheckInStory = 'eligible' | 'checked-in' | 'history' | 'site-and-space' | 'denied' | 'attendance-only' | 'retry';
type ScopeState = { checkedIn: boolean; claimed: boolean; rows: CheckInXpActivity[] };
type Fixture = {
  scenario: CheckInStory;
  global: ScopeState;
  space: ScopeState;
  attendanceReadFailed: boolean;
  attendanceWriteFailed: boolean;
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
let active: Fixture | undefined;

export function prepareCheckInFixture(scenario: CheckInStory) {
  return () => {
    const fixture: Fixture = {
      scenario,
      global: {
        checkedIn: scenario === 'checked-in' || scenario === 'history',
        claimed: scenario === 'checked-in',
        rows:
          scenario === 'history'
            ? [...history]
            : scenario === 'checked-in'
              ? [{ day, kind: 'award', xpDelta: 25 }]
              : [],
      },
      space: { checkedIn: false, claimed: false, rows: [] },
      attendanceReadFailed: false,
      attendanceWriteFailed: false,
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

function readXp(scope: ScopeState, isSpace: boolean) {
  const totalXp = scope.rows.reduce((total, row) => total + row.xpDelta, 0);
  return {
    status: 200,
    progress: { version: 1, totalXp, level: 1, nextLevelXp: 100 },
    task: { id: isSpace ? 'space_publication' : 'catalogue_adoption', completed: scope.claimed },
  };
}

const scopePath = /^\/v1\/checkIn\/(global|spaces\/[^/]+)(\/xp(?:\/history)?)?$/;

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/me/realms',
    story: ({ request }) => {
      const fixture = fixtureFor(request);
      if (!fixture) return;
      const cursor = new URL(request.url).searchParams.get('cursor');
      const first = fixture.scenario === 'attendance-only' ? interfaceCursors.sparse : interfaceCursors.member;
      const page = interfaceInventory(cursor ?? first);
      return page ? { status: 200, ...page } : { status: 400, code: 'invalid_request' };
    },
  },
  ...(['GET', 'POST'] as const).map((method): FakeRoute => ({
    method,
    path: scopePath,
    story: async ({ request, match }) => {
      const fixture = fixtureFor(request);
      if (!fixture || !match) return;
      const isSpace = match[1] !== 'global';
      if ((isSpace && match[1] !== `spaces/${interfaceSpaceId}`) || fixture.scenario === 'denied') return denied;
      const scope = isSpace ? fixture.space : fixture.global;
      const endpoint = match[2];
      if (endpoint && isSpace && fixture.scenario === 'attendance-only') return closed;

      if (method === 'GET') {
        if (endpoint === '/xp/history') return { status: 200, rows: scope.rows };
        if (endpoint === '/xp') return readXp(scope, isSpace);
        if (!isSpace && fixture.scenario === 'retry' && !fixture.attendanceReadFailed) {
          fixture.attendanceReadFailed = true;
          return unavailable;
        }
        return readAttendance(scope);
      }

      const body = (await request.json()) as { kind?: string; subjectId?: string };
      if (!endpoint && body.kind === 'check-in') {
        if (!isSpace && fixture.scenario === 'retry' && !fixture.attendanceWriteFailed) {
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
        }
        return readXp(scope, isSpace);
      }
      return { status: 400, code: 'invalid_request' };
    },
  })),
];
