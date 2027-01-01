import type { OpeningAttempt, OpeningCommand, OpeningDetail, OpeningNotice, OpeningPage } from '@rezics/openings';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { inboxStoryRecipient, prepareInboxVisit } from '../../kernel/fake/notifications';
import { PageStory } from '../page';

const meta = {
  title: 'Discover/Openings Notices',
  id: 'pages-discover-openings-notices',
  parameters: { layout: 'fullscreen', admitted: ['openings'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const key = (n: number) => '019db901-17dc-7b92-bde8-' + String(n).padStart(12, '0');
type Example = 'decisions' | 'pages' | 'sparse' | 'retry' | 'replaced' | 'denied';

function exampleRows() {
  const notices: OpeningNotice[] = [];
  const boards = new Map<string, OpeningDetail>();
  const receipts = new Map<string, OpeningAttempt>();
  function add(kind: OpeningNotice['kind'], title: string, venue: string) {
    const n = notices.length;
    const id = key(100 + n);
    const roundId = key(200 + n);
    const createdAt = Date.UTC(2027, 10, 28, 8 - n);
    const active = kind === 'poll' || kind === 'confirm';
    const deadline = Date.UTC(2027, 11, 1 + n, 10);
    notices.push({
      noticeId: key(500 - n),
      kind,
      id,
      title,
      venue,
      roundId,
      createdAt,
      ...(active ? { deadline } : {}),
    });
    const activity = {
      id: key(600 + n),
      title,
      version: '35 mm',
      room: 'Screen 1',
      price: 12000,
      min: 10,
      capacity: 80,
    };
    const windows = [0, 1].map((i) => {
      const start = Date.UTC(2027, 11, 11 + i * 7 + n, 11);
      return { id: key(700 + n * 2 + i), activityIds: [activity.id], start, end: start + 7200000, available: true };
    });
    const terms = { title, venue, currency: 'CNY', exponent: 2, timezone: 'Asia/Shanghai', activities: [activity] };
    const selected = windows[0]!;
    const booked = kind === 'booked';
    const requested = active || kind === 'cancelled' || kind === 'released';
    boards.set(id, {
      ...terms,
      id,
      version: 3,
      owned: false,
      visibility: 'unlisted',
      description: '',
      windows,
      full: false,
      phase: kind === 'poll' || kind === 'confirm' ? kind : 'pool',
      requested,
      booked,
      ...(active
        ? {
            round: {
              roundId,
              deadline,
              ...(kind === 'confirm' ? { windowId: selected.id, activityIds: [activity.id] } : {}),
            },
          }
        : {}),
      ...(requested || booked
        ? {
            mine: {
              intentId: key(800 + n),
              intent: { activityIds: [activity.id], noticeHours: 12, seats: 1, ceiling: 14000 },
              eligibleWindowIds: windows.map((w) => w.id),
              standbyActivityIds: [],
              ...(kind === 'confirm' ? { invitedActivityId: activity.id, availableWindowIds: [selected.id] } : {}),
              ...(booked ? { bookingRoundId: roundId } : {}),
            },
          }
        : {}),
    });
    if (kind === 'booked' || kind === 'cancelled' || kind === 'fulfilled' || kind === 'released') {
      receipts.set(id, {
        ...terms,
        roundId,
        createdAt,
        status: kind,
        window: selected,
        ...(kind !== 'released' ? { mine: { activityId: activity.id, seats: 1, unitPrice: activity.price } } : {}),
        ...(kind === 'cancelled' || kind === 'fulfilled' ? { resolvedAt: createdAt + 3600000 } : {}),
      });
    }
  }
  return { notices, boards, receipts, add };
}

function prepare(example: Example) {
  const close = prepareStoryServerRequests();
  const closeInbox = prepareInboxVisit('keyboard-return');
  const previous = globalThis.fetch;
  const { notices, boards, receipts, add } = exampleRows();
  add('confirm', 'Nightfall', 'Harbour Cinema');
  add('poll', 'A Garden in Winter', 'Riverside Film Centre');
  add('cancelled', 'Summer Rain', 'West Gate Cinema');
  add('booked', 'After the Tide', 'The Palace');
  if (example === 'pages') {
    for (let i = 0; i < 17; i++) add('released', 'Midnight double bill', 'Screening room ' + (i + 1));
  }
  let fail = example === 'retry';
  let changed = example === 'replaced';
  const dismissed = new Set<string>();
  function read(query: URLSearchParams): OpeningPage | null {
    const items: OpeningPage['items'] = [];
    if (query.get('view') === 'notices') {
      const start = query.get('cursor') ? 20 : 0;
      return {
        items,
        notices:
          example === 'sparse' && !start
            ? []
            : notices.slice(example === 'sparse' ? 0 : start, start + 20).filter((row) => !dismissed.has(row.noticeId)),
        nextCursor: (example === 'sparse' && !start) || notices.length > start + 20 ? 'earlier' : null,
      };
    }
    const id = query.get('id');
    if (!id) return { items, nextCursor: null };
    const detail = boards.get(id);
    if (!detail) return null;
    const receipt = receipts.get(id);
    const history = receipt && (!query.has('roundId') || query.get('roundId') === receipt.roundId) ? [receipt] : [];
    return { items, nextCursor: null, detail, ...(query.get('view') === 'history' ? { history } : {}) };
  }

  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== storyKernelOrigin || !url.pathname.endsWith('/openings')) return previous(input, init);
    if (example === 'denied') return Response.json({}, { status: 403 });
    if (request.method === 'GET') {
      const page = read(url.searchParams);
      return page ? Response.json(page) : Response.json({}, { status: 404 });
    }
    const command = (await request.json()) as OpeningCommand;
    const row = 'id' in command && notices.find((n) => n.id === command.id);
    if (!row) return Response.json({}, { status: 404 });
    const board = boards.get(row.id)!;
    if (command.kind === 'seen') {
      if (fail) {
        fail = false;
        return Response.json({}, { status: 503 });
      }
      if (changed) {
        changed = false;
        row.noticeId = key(999);
        row.createdAt += 3600000;
        if (board.round) {
          board.round.deadline += 3600000;
          row.deadline = board.round.deadline;
        }
      }
      if (row.noticeId !== command.noticeId) return Response.json({}, { status: 409 });
    } else if (command.kind === 'respond' && board.mine) board.mine.availableWindowIds = command.windowIds;
    else if (command.kind === 'confirm' && board.mine) board.mine.accepted = command.accept;
    else if (command.kind === 'withdraw') {
      delete board.mine;
      board.requested = false;
    } else return Response.json({}, { status: 409 });
    if (command.kind === 'seen' || row.kind === 'poll' || row.kind === 'confirm') dismissed.add(row.noticeId);
    return Response.json({ id: board.id, version: board.version });
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    closeInbox();
    close();
  };
}

function visit(example: Example) {
  const prepareFixture = () => prepare(example);
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={inboxStoryRecipient}
      path="/inbox"
      prepareFixture={prepareFixture}
    />
  );
}

export const Decisions: Story = { render: visit('decisions') };
export const Earlier: Story = { render: visit('pages') };
export const ExpiredWindow: Story = { render: visit('sparse') };
export const RetryDismissal: Story = { render: visit('retry') };
export const Replaced: Story = { render: visit('replaced') };
export const AccessLost: Story = { render: visit('denied') };
