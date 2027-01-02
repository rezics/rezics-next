import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import {
  openingPrice,
  standingRegionKey,
  standingVersionKey,
  type OpeningCommand,
  type OpeningDetail,
  type OpeningPage,
  type OpeningParticipation,
  type StandingMatch,
  type StandingPreferences,
  type StandingRecord,
} from '@rezics/openings';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import accounts from '../../kernel/recorded/accounts.json';
import { PageStory } from '../page';

const id = (n: number) => '019db901-17dc-7b92-bde8-' + String(n).padStart(12, '0');
const subjectId = id(31);
const standingId = id(32);
const list = '/openings?view=standing';
const saved = list + '&standingId=' + standingId;
const preferences: StandingPreferences = {
  subjectId,
  region: 'Shanghai',
  timezone: 'Asia/Shanghai',
  experienceVersion: 'IMAX 15/70',
  currency: 'CNY',
  exponent: 2,
  ceiling: 14500,
  seats: 3,
  noticeHours: 72,
  from: Date.UTC(2027, 11, 1),
  until: Date.UTC(2027, 11, 30),
};

function offer(n: number): StandingMatch {
  const activity = {
    id: id(140 + n),
    title: 'Nightfall',
    version: preferences.experienceVersion,
    subjectId,
    room: n === 1 ? 'Auditorium 5' : 'Screen 1',
    min: 35,
    capacity: 80,
    price: n === 1 ? 9500 : 12000,
  };
  return {
    id: id(100 + n),
    version: 1,
    title: 'Late show',
    venue: n === 1 ? 'Riverside Film Centre' : 'Harbour Cinema',
    region: 'Shanghai',
    timezone: 'Asia/Shanghai',
    currency: 'CNY',
    exponent: 2,
    requested: n === 1,
    booked: false,
    activities: [activity],
    windows: (n === 2 ? [] : n === 1 ? [18] : [3, 11, 18]).map((day) => {
      const start = Date.UTC(2027, 11, day, 15, 45);
      return { id: id(200 + n * 20 + day), start, end: start + 10800000, available: true, activityIds: [activity.id] };
    }),
  };
}

type Example =
  | 'changed-edit'
  | 'matches'
  | 'bid'
  | 'empty'
  | 'create'
  | 'sparse'
  | 'changed'
  | 'list'
  | 'hidden'
  | 'elapsed';

function fixture(example: Example) {
  const release = prepareStoryServerRequests();
  const previous = globalThis.fetch;
  const listings = [offer(0), offer(1), offer(2)];
  const records: StandingRecord[] = [
    {
      standingId,
      revision: 1,
      ...(example === 'hidden'
        ? {}
        : { preferences: example === 'elapsed' ? { ...preferences, from: 0, until: 86400000 } : preferences }),
    },
  ];
  if (example === 'bid') records[0]!.preferences = { ...preferences, bid: 13000 };
  if (example === 'create') records.pop();
  if (example === 'list') {
    for (let n = 1; n <= 20; n++) {
      records.push({
        standingId: id(32 + n),
        revision: 1,
        preferences: { ...preferences, experienceVersion: 'Festival cut ' + n },
      });
    }
  }
  const base: OpeningPage = { items: [], nextCursor: null };
  const gone = () => Response.json({}, { status: 404 });
  const conflict = () => Response.json({}, { status: 409 });
  let changed = example === 'changed';
  let participation: OpeningParticipation | undefined;

  function compatible(p: StandingPreferences) {
    if (
      example === 'empty' ||
      example === 'create' ||
      p.subjectId !== subjectId ||
      standingRegionKey(p.region) !== 'shanghai' ||
      standingVersionKey(p.experienceVersion) !== preferences.experienceVersion ||
      p.currency !== 'CNY' ||
      p.exponent !== 2 ||
      (p.until !== undefined && p.until <= Date.UTC(2027, 10, 28) + p.noticeHours * 3600000)
    )
      return [];
    return listings.flatMap((v) => {
      const windows = v.windows.filter(
        (w) =>
          w.start >= (p.from ?? 0) &&
          w.end <= (p.until ?? Infinity) &&
          w.start >= Date.UTC(2027, 10, 28) + p.noticeHours * 3600000,
      );
      const activity = v.activities[0]!;
      if (openingPrice(activity, p) === null || p.seats > activity.capacity) return [];
      return !v.windows.length || windows.length ? [{ ...v, windows }] : [];
    });
  }

  function read(query: URLSearchParams) {
    if (query.has('id')) {
      const listing = listings.find((v) => v.id === query.get('id'));
      if (!listing) return gone();
      const mine =
        listing.requested &&
        (participation?.intent.activityIds.includes(listing.activities[0]!.id)
          ? participation
          : {
              intentId: id(50),
              intent: { activityIds: [listing.activities[0]!.id], seats: 1, noticeHours: 48, ceiling: 12000 },
              eligibleWindowIds: listing.windows.map((w) => w.id),
              standbyActivityIds: [],
            });
      const detail: OpeningDetail = {
        ...listing,
        owned: false,
        phase: 'pool',
        visibility: 'listed',
        full: false,
        description: '',
        ...(mine ? { mine } : {}),
      };
      return Response.json({ ...base, detail });
    }
    if (query.get('view') !== 'standing') return Response.json(base);
    const offset = query.has('cursor') ? 20 : 0;
    if (!query.has('standingId'))
      return Response.json({
        ...base,
        standingRequests: records.slice(offset, offset + 20),
        nextCursor: records.length > offset + 20 ? 'next' : null,
      });
    const standingRequest = records.find((r) => r.standingId === query.get('standingId'));
    if (!standingRequest) return gone();
    const skipped = example === 'sparse' && !offset;
    return Response.json({
      ...base,
      standingRequest,
      nextCursor: skipped ? 'next' : null,
      matches: !skipped && standingRequest.preferences ? compatible(standingRequest.preferences) : [],
    });
  }

  function write(command: OpeningCommand) {
    if (command.kind === 'saveStanding') {
      const row = records.find((r) => r.standingId === command.standingId);
      if (row?.preferences && example === 'changed-edit' && row.revision === 1) {
        row.revision++;
        row.preferences = { ...row.preferences, seats: 4, ceiling: 16500 };
      }
      if (row && row.revision !== command.revision) return conflict();
      const p = command.preferences;
      const existing = records.find((record) => {
        const other = record.preferences;
        return (
          record !== row &&
          other?.subjectId === p.subjectId &&
          standingRegionKey(other.region) === standingRegionKey(p.region) &&
          standingVersionKey(other.experienceVersion) === standingVersionKey(p.experienceVersion)
        );
      });
      if (existing)
        return Response.json({ code: 'conflict', duplicateStandingId: existing.standingId }, { status: 409 });
      const current: StandingRecord = row ?? { standingId: crypto.randomUUID(), revision: 0 };
      current.revision++;
      current.preferences = command.preferences;
      if (!row) records.unshift(current);
      return Response.json({ id: current.standingId, version: current.revision });
    }
    if (command.kind !== 'convertStanding' && command.kind !== 'removeStanding') return conflict();
    const index = records.findIndex((r) => r.standingId === command.standingId && r.revision === command.revision);
    if (index < 0) return conflict();
    if (command.kind === 'removeStanding') {
      records.splice(index, 1);
      return Response.json({ id: command.standingId, version: command.revision });
    }
    const listing = listings.find((v) => v.id === command.id);
    const p = records[index]?.preferences;
    if (!listing || !p || listing.requested || listing.version !== command.version) return conflict();
    if (changed) {
      changed = false;
      listing.version++;
      listing.activities[0]!.price = 16000;
      return conflict();
    }
    const match = compatible(p).find((m) => m.id === command.id);
    if (!match?.activities.some((a) => a.id === command.activityId)) return conflict();
    const { seats, ceiling, bid, noticeHours, from, until } = p;
    participation = {
      intentId: id(54),
      intent: {
        activityIds: [command.activityId],
        seats,
        ceiling,
        noticeHours,
        ...(bid === undefined ? {} : { bid }),
        ...(from === undefined ? {} : { from }),
        ...(until === undefined ? {} : { until }),
      },
      eligibleWindowIds: match.windows.map((w) => w.id),
      standbyActivityIds: [],
    };
    listing.requested = true;
    records.splice(index, 1);
    return Response.json({ id: listing.id, version: listing.version });
  }

  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin === storyKernelOrigin) {
      if (url.pathname.endsWith('/openings'))
        return request.method === 'GET' ? read(url.searchParams) : write((await request.json()) as OpeningCommand);
      if (url.pathname === '/v1/subjects/' + subjectId)
        return Response.json({
          subject: { id: subjectId, context: PAGE_GLOBAL_CONTEXT, labels: { en: 'Nightfall' } },
          summary: null,
        });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    release();
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
  };
}

function visit(example: Example, path = saved) {
  const prepare = () => fixture(example);
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accounts.accounts[0]!.id}
      path={path}
      prepareFixture={prepare}
    />
  );
}

const meta = {
  title: 'Discover/Openings/Saved requests',
  id: 'pages-discover-openings-standing',
  parameters: { layout: 'fullscreen', admitted: ['openings'] },
  render: visit('matches'),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Matches: Story = { name: 'Compare venues and move one request' };
export const UndatedBid: Story = { name: 'Review a bid and move to a venue awaiting dates', render: visit('bid') };
export const BeforeListing: Story = { render: visit('create', '/openings?subjectId=' + subjectId) };
export const NoSupply: Story = { render: visit('empty') };
export const SparsePage: Story = { render: visit('sparse') };
export const SavedRequests: Story = { render: visit('list', list) };
export const ChangedEdit: Story = {
  name: 'Current terms and the draft after a conflicting edit',
  render: visit('changed-edit', '/openings?edit=standing&standingId=' + standingId),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const input = await view.findByRole('spinbutton', { name: m.library_team_seats() });
    await userEvent.clear(input);
    await userEvent.type(input, '2');
    await userEvent.click(view.getByRole('button', { name: m.book_count_save() }));
    await expect(await view.findByText(m.library_team_seats() + ' · 4')).toBeVisible();
    await expect(input).toHaveValue(2);
    await expect(input).toBeDisabled();
  },
};
export const ChangedPrice: Story = { render: visit('changed') };
export const UnavailableSubject: Story = { render: visit('hidden') };
export const Expired: Story = { render: visit('elapsed') };
