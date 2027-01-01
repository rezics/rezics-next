import type { KernelClient } from '@rezics/client';
import { within, userEvent, expect } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyViewerId } from '../../../kernel/fake/identities';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { preparePrivateRoute } from './private-route-fixture';

const meta = {
  title: 'Commerce/Economy/Book giveaways',
  id: 'pages-economy-giveaways',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Page = NonNullable<Awaited<ReturnType<KernelClient['bookGiveaways']['get']>>['data']>;
type Item = Page['items'][number];

const api = '/v1/bookGiveaways';
const next = 'ad'.repeat(32);
const viewerActions = [
  { action: 'book_giveaway:read', operations: ['book_giveaways.browse'] },
  {
    action: 'book_giveaway:participate',
    operations: ['book_giveaways.enter', 'book_giveaways.withdraw', 'book_giveaways.claim'],
  },
  { action: 'book_giveaway:download', operations: ['book_giveaways.download'] },
  {
    action: 'book_giveaway:host',
    operations: ['book_giveaways.stock', 'book_giveaways.publish', 'book_giveaways.draw'],
  },
];
const terms = [
  'One digital copy for personal reading. Please do not share or resell the file.',
  'One digital copy for personal reading, including a backup on a second device. No redistribution.',
];
const press = 'Sounding Line Press';
const books = [
  ['The Blue Hour', 'First edition · English', 'Cora Lin', 'open'],
  ['The Blue Hour', 'Revised edition · English', 'Marsh House Books', 'entered'],
  ['The Last Ferry', 'Short fiction · 2026', 'Aster Vale', 'won'],
  ['Letters from a Salt Garden', 'Collected letters · 2025', 'West Window Editions', 'scheduled'],
  ['Birds of the Outer Islands', 'Field guide · Third edition', 'Wren & Finch', 'closed'],
  ['A Map of Small Departures', 'Poems · Bilingual edition', 'Mina Alves', 'lost'],
  ['Rain on Platform Seven', 'First edition · English', 'Fieldnote Books', 'claimed'],
  ['Wintering in the Glasshouse', 'Essays · 2026', 'Willow Street Press', 'open'],
  ['Soundings', 'First edition · English', press, 'allocation'],
  ['A Lighthouse for Every Harbour', 'Coastal histories · 2025', press, 'closed'],
  ['The Blue Hour', 'French translation · 2026', 'Éditions du Rivage', 'open'],
  ['Soundings', 'Anniversary edition · English', press, 'allocation'],
] as const;

function sample(title: string) {
  return new TextEncoder().encode(
    title +
      '\n\nThe fishing boats were already home when the last ferry sailed. ' +
      'For the first time in years, the light in the watch house stayed on.\n',
  );
}

async function inventory() {
  const now = Date.now();
  const day = (offset: number) => new Date(now + offset * 86_400_000).toISOString();
  return Promise.all(
    books.map(async ([title, edition, host, example], index): Promise<Item> => {
      const id = 'coast-' + (index + 1);
      const bytes = sample(title);
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const sha256 = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
      const won = example === 'won' || example === 'claimed';
      const drawn = won || example === 'lost';
      const closed = drawn || example === 'closed';
      const ticket = (slot: number) =>
        'aed02631-ec14-47fe-83f9-' + (1000 * (index + 1) + slot).toString().padStart(12, '0');
      const own = host === press;
      return {
        title,
        id,
        edition,
        host,
        own,
        subjectId: '019b557a-f0e1-7000-a77c-' + (index + 1).toString().padStart(12, '0'),
        review: (index + 1).toString(16).repeat(64),
        file: { name: id + '.txt', size: bytes.length, sha256 },
        allocation: example === 'allocation' ? { terms, limit: index === 8 ? 12 : 5 } : null,
        publication:
          example === 'allocation'
            ? null
            : {
                state: drawn ? 'drawn' : closed ? 'closed' : example === 'scheduled' ? 'scheduled' : 'open',
                startsAt: day(example === 'scheduled' ? 2 : closed ? -14 : -3),
                endsAt: day(closed ? -4 : 3 + index),
                copies: drawn || own ? 3 : 5 + index,
                entries: example === 'scheduled' ? 0 : 36 + 11 * index,
                terms: terms[index % 2]!,
                drawnAt: drawn ? day(-3) : null,
                winners: drawn ? [ticket(12), ticket(31), ticket(4)] : [],
                ticket: won ? ticket(31) : example === 'lost' || example === 'entered' ? ticket(8) : null,
                claimed: example === 'claimed' ? 3 : drawn ? 1 : 0,
                claimedAt: example === 'claimed' ? day(-1) : null,
              },
      };
    }),
  );
}

function prepare(scenario?: 'retry' | 'denied' | 'claimed') {
  let interruptedKey: string | null = null;
  const catalogue = inventory();
  return preparePrivateRoute(async (path, request) => {
    if (path === '/v1/viewerActions' && request.method === 'POST') {
      const { resources } = await request.json();
      if (resources?.length !== 1 || resources[0].type !== 'access.account' || resources[0].id !== storyViewerId)
        return;
      return Response.json({ resources: [{ ...resources[0], viewerActions }] });
    }
    if (path === '/v1/openapi.json') {
      if (scenario === 'denied') return Response.json({ paths: {} });
      const operationId = new URL(request.url).searchParams.get('operationId');
      if (operationId === 'book_giveaways.stock' || operationId === 'book_giveaways.browse') {
        const route = operationId === 'book_giveaways.stock' ? api + '/stock' : api;
        return Response.json({ paths: { [route]: { get: { operationId } } } });
      }
    }
    if (path !== api && !path.startsWith(api + '/')) return;
    const items = await catalogue;
    const conflict = () => Response.json({ code: 'conflict' }, { status: 409 });
    if (request.method === 'GET') {
      const after = new URL(request.url).searchParams.get('after');
      if (path === api + '/stock') return Response.json({ items: items.filter((row) => row.own), next: null });
      if (path !== api || (after && after !== next)) return conflict();
      const slice = after ? items.slice(8) : items.slice(0, 8);
      return Response.json({ items: slice.filter((row) => row.publication), next: after ? null : next });
    }
    if (request.method !== 'POST') return;
    const input = await request.json();
    const item = items.find((row) => row.id === input.id && row.review === input.review);
    if (!item) return conflict();
    const kind = path.slice(api.length + 1);
    const publication = item.publication;
    if (kind === 'download') {
      if (!publication?.claimedAt || input.offset !== 0) return conflict();
      const { size, sha256 } = item.file;
      return Response.json({ offset: 0, size, sha256, data: btoa(String.fromCharCode(...sample(item.title))) });
    }
    if (input.confirm !== true || !request.headers.has('idempotency-key')) return conflict();
    if (scenario === 'retry' && kind === 'enter') {
      if (!interruptedKey) {
        interruptedKey = request.headers.get('idempotency-key');
        return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      }
      if (request.headers.get('idempotency-key') !== interruptedKey) return conflict();
    }
    const now = new Date().toISOString();
    if (kind === 'publish' && item.own && item.allocation) {
      const { terms, startsAt, endsAt, copies } = input;
      if (
        !item.allocation.terms.includes(terms) ||
        copies < 1 ||
        copies > item.allocation.limit ||
        startsAt <= now ||
        endsAt <= startsAt
      )
        return conflict();
      item.allocation = null;
      item.review = 'bc'.repeat(32);
      item.publication = {
        state: 'scheduled',
        startsAt,
        endsAt,
        terms,
        copies,
        entries: 0,
        claimed: 0,
        claimedAt: null,
        ticket: null,
        drawnAt: null,
        winners: [],
      };
    } else if (kind === 'draw' && item.own && publication?.state === 'closed') {
      publication.state = 'drawn';
      publication.drawnAt = now;
      publication.winners = Array.from({ length: Math.min(publication.entries, publication.copies) }, () =>
        crypto.randomUUID(),
      );
    } else if (kind === 'enter' && !item.own && publication?.state === 'open' && !publication.ticket) {
      publication.ticket = crypto.randomUUID();
      publication.entries++;
    } else if (
      kind === 'withdraw' &&
      publication?.state === 'open' &&
      publication.ticket &&
      publication.ticket === input.ticket
    ) {
      publication.ticket = null;
      publication.entries--;
    } else if (
      kind === 'claim' &&
      publication?.state === 'drawn' &&
      !publication.claimedAt &&
      publication.ticket === input.ticket &&
      publication.winners.includes(input.ticket)
    ) {
      publication.claimedAt = now;
      publication.claimed++;
      if (scenario === 'claimed') return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    } else return conflict();
    return Response.json({ id: item.id, kind });
  });
}

export const Reader: Story = {
  render: () => <PageStory visitor="Signed In" path="/economy/giveaways" prepareFixture={() => prepare()} />,
};

export const Host: Story = {
  render: () => <PageStory visitor="Signed In" path="/economy/giveaways?view=host" prepareFixture={() => prepare()} />,
};

export const More: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={`/economy/giveaways?after=${next}`} prepareFixture={() => prepare()} />
  ),
};
export const Interrupted: Story = {
  render: () => <PageStory visitor="Signed In" path="/economy/giveaways" prepareFixture={() => prepare('retry')} />,
};
export const LostClaim: Story = {
  render: () => <PageStory visitor="Signed In" path="/economy/giveaways" prepareFixture={() => prepare('claimed')} />,
  play: async ({ canvasElement }) => {
    const title = await within(canvasElement).findByText('The Last Ferry');
    const row = within(title.closest('li')!);
    await userEvent.click(row.getByRole('button', { expanded: false }));
    await userEvent.click(row.getByRole('checkbox'));
    await userEvent.click(row.getByRole('button', { name: m.giveaway_claim() }));
    await expect(await row.findByText(m.giveaway_unknown())).toBeVisible();
    await expect(await row.findByRole('button', { name: /\.txt/ })).toBeVisible();
    await expect(row.queryByRole('button', { name: m.giveaway_retry() })).toBeNull();
  },
};
export const Denied: Story = {
  render: () => <PageStory visitor="Signed In" path="/economy/giveaways" prepareFixture={() => prepare('denied')} />,
};
