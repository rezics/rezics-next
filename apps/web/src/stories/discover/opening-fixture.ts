import type {
  OpeningAttempt,
  OpeningCard,
  OpeningCommand,
  OpeningDefinition,
  OpeningDetail,
  OpeningPage,
  OpeningParticipation,
  OpeningRound,
} from '@rezics/openings';
import { openingPlanSummary, planOpenings, type OpeningRequest } from '@rezics/openings/planner';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';

const id = (n: number) => '019db901-17dc-7b92-bde8-' + String(n).padStart(12, '0');
export const openingId = id(1);
export const bookedRoundId = id(8);
const clock = Date.UTC(2027, 10, 28);
const deadline = Date.UTC(2027, 11, 1);
const cinema: OpeningDefinition = {
  title: 'Midnight double bill',
  venue: 'Harbour Cinema',
  region: 'Shanghai',
  timezone: 'Asia/Shanghai',
  currency: 'CNY',
  exponent: 2,
  description: '',
  activities: [
    {
      id: id(2),
      title: 'Nightfall',
      version: 'IMAX 15/70',
      room: 'Screen 1',
      min: 35,
      capacity: 80,
      price: 12000,
      cost: 510000,
      requirements: [{ resourceId: id(4), units: 1 }],
    },
    {
      id: id(3),
      title: 'A Garden in Winter',
      version: '4K restoration',
      room: 'Screen 2',
      min: 30,
      capacity: 65,
      price: 8000,
      cost: 250000,
      requirements: [{ resourceId: id(4), units: 1 }],
    },
  ],
  resources: [{ id: id(4), name: 'Late shift', capacity: 2, cost: 300000, available: true }],
  windows: [3, 11, 18].map((date, i) => {
    const start = Date.UTC(2027, 11, date, 15, 45);
    return { id: id(5 + i), start, end: start + 10800000, cost: 0, available: true, activityIds: [id(2), id(3)] };
  }),
};

export type Example =
  | 'host'
  | 'directory'
  | 'availability'
  | 'offer'
  | 'bid'
  | 'standby'
  | 'undated'
  | 'booked'
  | 'personal'
  | 'denied'
  | 'retry'
  | 'empty'
  | 'expired'
  | 'full'
  | 'shortfall'
  | 'sparse'
  | 'stale'
  | 'funded';

export function prepareOpenings() {
  return openingExample('host');
}

export function openingExample(scenario: Example) {
  const release = prepareStoryServerRequests();
  let definition = structuredClone(cinema);
  let created = false;
  if (scenario === 'undated') definition.windows = [];
  let owned = ['host', 'booked', 'funded', 'shortfall'].includes(scenario);
  let version = 2;
  let board = openingId;
  let visibility: OpeningCard['visibility'] = 'listed';
  const invited = ['offer', 'bid', 'standby', 'funded', 'expired', 'shortfall'].includes(scenario);
  let round: OpeningRound | undefined = ['undated', 'booked', 'directory', 'empty', 'full', 'sparse', 'stale'].includes(
    scenario,
  )
    ? undefined
    : {
        roundId: id(8),
        deadline: scenario === 'expired' ? Date.UTC(2024, 11, 1) : deadline,
        ...(invited ? { windowId: id(6), activityIds: [id(2), id(3)] } : {}),
      };
  let mine: OpeningParticipation | undefined =
    !owned && round
      ? {
          intentId: id(9),
          intent: {
            activityIds: [id(2)],
            noticeHours: 72,
            ...(scenario === 'bid' || scenario === 'personal'
              ? { seats: 2, ceiling: 15000, bid: 13500 }
              : { seats: 1, ceiling: 14000 }),
          },
          eligibleWindowIds: [id(5), id(6)],
          standbyActivityIds: scenario === 'standby' ? [id(2)] : [],
          ...(scenario === 'offer' || scenario === 'bid' ? { invitedActivityId: id(2) } : {}),
          ...(scenario === 'expired' ? { invitedActivityId: id(2), accepted: true } : {}),
        }
      : undefined;
  let retired = false;
  let retry = scenario === 'retry';
  const previous = globalThis.fetch;
  const history: OpeningAttempt[] = [];
  const slot = id(6);
  function projected() {
    const accepting = round?.windowId || scenario === 'booked';
    const filled = scenario === 'funded' || scenario === 'booked' || mine?.accepted;
    const claims = (activityId: string, counts: number[], offset: number): OpeningRequest[] =>
      Array.from({ length: Math.max(...counts) }, (_, i) => ({
        id: id(offset + i),
        intent: { activityIds: [activityId], seats: 1, ceiling: 12000, noticeHours: 0 },
        availableWindowIds: counts.flatMap((n, j) => (i < n ? [id(5 + j)] : [])),
      }));
    const requests = created
      ? mine
        ? [{ id: mine.intentId, intent: mine.intent }]
        : []
      : [
          ...claims(id(2), accepting ? [0, filled ? 55 : 54, 0] : [44, 60, 52], 100),
          ...claims(id(3), accepting ? [0, 50, 0] : [40, 50, 46], 300),
        ];
    const results = planOpenings(definition, requests, clock);
    const best = round?.windowId ? results.windows.find((w) => w.windowId === round?.windowId)?.best : results.best;
    return {
      definition,
      requestCount: created ? requests.length : 168,
      responseCount: created ? 0 : 120,
      invitedCount: round?.windowId ? 110 : 0,
      confirmedCount: round?.windowId ? (best?.seats ?? 0) : 0,
      best: best ? openingPlanSummary(best) : null,
      windows: round?.windowId
        ? []
        : results.windows.map((w) => ({ ...w, best: w.best ? openingPlanSummary(w.best) : null })),
    };
  }
  function snapshot(): OpeningDetail {
    const { title, venue, region, timezone, currency, exponent, activities, windows, description } = definition;
    return {
      id: board,
      version,
      title,
      venue,
      timezone,
      currency,
      exponent,
      description,
      owned,
      visibility,
      full: scenario === 'full',
      requested: !!mine && !mine.bookingRoundId,
      booked: !!mine?.bookingRoundId,
      phase: retired ? 'retired' : round?.windowId ? 'confirm' : round ? 'poll' : 'pool',
      activities: activities.map(({ requirements: _, cost: __, ...activity }) => activity),
      windows: windows.map(({ cost: _, ...w }) => w),
      ...(region ? { region } : {}),
      ...(round ? { round } : {}),
      ...(mine ? { mine } : {}),
      ...(owned && !retired ? { organizer: projected() } : {}),
    };
  }
  function resolve(status: 'booked' | 'released') {
    const { title, venue, timezone, currency, exponent, activities, windows, organizer } = snapshot();
    const active = windows.find((w) => w.id === (round?.windowId ?? slot));
    history.unshift({
      roundId: round?.roundId ?? id(8),
      status,
      title,
      venue,
      timezone,
      currency,
      exponent,
      createdAt: clock,
      activities,
      ...(active ? { window: active } : {}),
      ...(scenario === 'personal' ? { mine: { activityId: id(2), seats: 2, unitPrice: 13500 } } : {}),
      ...(organizer?.best ? { plan: organizer.best } : {}),
    });
    if (status === 'booked' && active)
      definition.windows = definition.windows.map((w) => (w.id === active.id ? { ...w, available: false } : w));
    round = undefined;
  }
  if (scenario === 'booked' || scenario === 'personal') resolve('booked');
  if (scenario === 'personal' && mine) mine.bookingRoundId = bookedRoundId;
  function command(c: OpeningCommand) {
    switch (c.kind) {
      case 'create':
      case 'revise':
        if (c.kind === 'create') created = true;
        definition = c.definition;
        owned = true;
        visibility = c.visibility;
        round = undefined;
        mine = undefined;
        break;
      case 'request':
        mine = {
          intent: c.intent,
          intentId: id(9),
          eligibleWindowIds: definition.windows.map((w) => w.id),
          standbyActivityIds: [],
        };
        break;
      case 'withdraw':
        mine = undefined;
        break;
      case 'respond':
        if (mine) mine.availableWindowIds = c.windowIds;
        break;
      case 'standby':
      case 'confirm':
        if (mine) {
          mine.invitedActivityId = c.activityId;
          mine.accepted = c.kind === 'standby' || c.accept;
          mine.standbyActivityIds = [];
        }
        break;
      case 'poll':
        round = { roundId: crypto.randomUUID(), deadline: c.deadline };
        break;
      case 'invite':
        round = { roundId: c.roundId, deadline: c.deadline, windowId: c.windowId, activityIds: c.activityIds };
        break;
      case 'book':
        resolve('booked');
        break;
      case 'release':
        resolve('released');
        break;
      case 'cancel':
      case 'fulfill': {
        const booked = history.find((row) => row.roundId === c.roundId);
        if (booked) booked.status = c.kind === 'cancel' ? 'cancelled' : 'fulfilled';
        break;
      }
      case 'retire':
        retired = true;
        break;
      default:
        return Response.json({}, { status: 409 });
    }
    return Response.json({ id: board, version: ++version });
  }
  function page(query: URLSearchParams): OpeningPage {
    const view = query.get('view');
    if (query.get('id')) {
      board = query.get('id')!;
      const roundId = query.get('roundId');
      return {
        items: [],
        detail: snapshot(),
        nextCursor: null,
        ...(view === 'history' ? { history: roundId ? history.filter((h) => h.roundId === roundId) : history } : {}),
      };
    }
    if (view === 'standing') return { items: [], standingRequests: [], nextCursor: null };
    const { description: _, organizer: __, full: ___, mine: ____, round: _____, windows: ______, ...card } = snapshot();
    if (
      scenario === 'empty' ||
      query.has('subjectId') ||
      (view === 'hosting' && !owned) ||
      ((view === 'mine' || view === 'inbox') && !mine)
    )
      return { items: [], nextCursor: null };
    if (scenario === 'sparse' && !query.has('cursor')) return { items: [], nextCursor: 'next_page' };
    if (scenario === 'stale' && !query.has('cursor')) return { items: [card], nextCursor: 'expired' };
    if (scenario === 'directory') {
      const last = query.has('cursor');
      return {
        items: Array.from({ length: last ? 1 : 20 }, (_, i) => ({
          ...card,
          id: id(600 + (last ? 20 : i)),
          venue: 'Harbour Cinema ' + String(last ? 21 : i + 1),
        })),
        nextCursor: last ? null : 'next_page',
      };
    }
    return { items: [card], nextCursor: null };
  }
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== storyKernelOrigin || !url.pathname.endsWith('/openings')) return previous(input, init);
    if (scenario === 'denied') return Response.json({}, { status: 403 });
    if (url.searchParams.get('cursor') === 'expired') return Response.json({ code: 'invalid_cursor' }, { status: 400 });
    if (request.method === 'GET') return Response.json(page(url.searchParams));
    if (retry) {
      retry = false;
      return Response.json({}, { status: 503 });
    }
    return command((await request.json()) as OpeningCommand);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    release();
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
  };
}
