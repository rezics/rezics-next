import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../.storybook/react-start';
import { m } from '../paraglide/messages.js';
import { AppShell } from '../shell/shell';
import { PageStory, PatternStory, type PageStoryContext } from '../stories/page';
import type { BookActivity, Days, RealmActivity } from './activity';
import type { Result, Scope } from './contract';
import { InsightsView } from './view';

const id = (number: number) => '01933ab0-564a-7d51-8f18-' + String(number).padStart(12, '0');
const observedAt = '2026-12-12T09:24:00Z';
const realm: RealmActivity = {
  kind: 'realm',
  id: id(1),
  title: 'Night Train · Translation workshop',
  observedAt,
  more: false,
  pending: { count: 2, more: false, oldest: { id: id(4), createdAt: '2026-11-30T12:00:00Z' } },
  filings: [
    { id: id(2), target: 'post', createdAt: '2026-12-11T11:15:00Z', outcome: null, resolvedAt: null },
    {
      id: id(3),
      target: 'thread',
      createdAt: '2026-12-08T21:45:00Z',
      outcome: 'dismissed',
      resolvedAt: '2026-12-09T08:00:00Z',
    },
    {
      id: id(5),
      target: 'post',
      createdAt: '2026-12-02T19:32:00Z',
      outcome: 'actioned',
      resolvedAt: '2026-12-05T08:45:00Z',
    },
    { id: id(4), target: 'post', createdAt: '2026-11-30T12:00:00Z', outcome: null, resolvedAt: null },
  ],
};
const book: BookActivity = {
  kind: 'book',
  id: id(9),
  title: 'The Last Night Train',
  observedAt,
  more: false,
  changes: [
    { id: id(12), createdAt: '2026-12-10T16:15:00Z', change: 'release' },
    { id: id(11), createdAt: '2026-12-10T08:30:00Z', change: 'release' },
    { id: id(10), createdAt: '2026-12-07T11:13:00Z', change: 'withdrawal' },
    { id: id(8), createdAt: '2026-11-30T18:05:00Z', change: 'release' },
  ],
};
const author = { kind: 'book', id: book.id } as const;
const reviewer = { kind: 'realm', id: realm.id } as const;

function InsightsExample({ scope, page }: { scope: Scope; page: Result }) {
  const [days, setDays] = useState<Days>('7');
  const [retried, retry] = useState(false);
  const result = retried && page.kind === 'unavailable' ? book : page;
  return (
    <PatternStory
      visitor="Signed In"
      path={scope.kind === 'realm' ? '/insights/realms/' + scope.id : '/insights/studio'}
    >
      <AppShell>
        <InsightsView
          scope={scope}
          result={result}
          days={days}
          onDays={setDays}
          busy={false}
          onRead={() => retry(true)}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Studio/Insights/Operational activity',
  component: InsightsExample,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Illustrative authorized snapshots use the production comparison, links and responsive view. Switch complete UTC periods or retry a failed Book read. No native data is recorded.',
      },
    },
  },
  args: { scope: reviewer, page: realm },
} satisfies Meta<typeof InsightsExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const DiscussionReports: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = await canvas.findByRole('group', { name: m.rw_insights_periods() });
    const longer = within(group).getAllByRole('button')[1]!;
    longer.focus();
    await userEvent.keyboard('{Enter}');
    await expect(longer).toHaveFocus();
    const view = within(canvas.getByRole('article'));
    const dates = within(view.getByRole('toolbar', { name: m.rw_insights_daily() })).getAllByRole('button');
    await expect(dates).toHaveLength(28);
    await userEvent.click(dates[21]!);
    await expect(view.getByRole('link', { name: (name) => name.includes(id(5)) })).toHaveAttribute(
      'href',
      expect.stringContaining('status=resolved'),
    );
    await expect(view.getByRole('link', { name: m.rw_insights_oldest() })).toHaveAttribute(
      'href',
      expect.stringContaining(id(4)),
    );
    await userEvent.click(view.getByRole('button', { name: m.rw_insights_all_dates() }));
    await expect(longer).toHaveAttribute('aria-pressed', 'true');
    await expect(
      within(canvas.getByRole('article')).getByRole('link', { name: m.rw_insights_queue() }),
    ).toHaveAttribute('href', expect.stringContaining('order=oldest'));
  },
};
export const SparsePendingQueue: Story = {
  args: { page: { ...realm, more: true, pending: { count: 0, more: true, oldest: null } } },
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('article'));
    await expect(view.queryByRole('link', { name: m.rw_insights_oldest() })).toBeNull();
    const dates = within(view.getByRole('toolbar')).getAllByRole('button');
    await expect(dates[1]).toHaveAttribute('aria-label', expect.stringContaining(m.rw_insights_unknown()));
    await userEvent.click(dates[1]!);
    await expect(view.getByText(m.rw_insights_partial_empty())).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.rw_insights_all_dates() }));
  },
};
export const ReviewerAccessLost: Story = { args: { page: { kind: 'denied' } } };
export const AuthorChoosingABook: Story = {
  args: {
    scope: { kind: 'inventory', page: null },
    page: {
      kind: 'inventory',
      binding: {
        viewer: { accountId: id(25), authnEpoch: 3 },
        scope: { kind: 'all-homes', route: 1, crossHome: 'partial' },
      },
      books: [
        { id: book.id, title: book.title },
        { id: id(16), title: 'Return to the Salt Marsh · A Field Guide to the Lost Stations' },
      ],
      next: null,
    },
  },
};
export const ReleaseAndWithdrawal: Story = {
  args: { scope: author, page: book },
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const article = await within(canvasElement).findByRole('article');
    const view = within(article);
    const dates = within(view.getByRole('toolbar')).getAllByRole('button');
    dates[1]!.focus();
    await userEvent.keyboard('{ArrowRight}{Enter}');
    await expect(dates[2]).toHaveFocus();
    await expect(dates[2]).toHaveAttribute('aria-pressed', 'true');
    await expect(view.getAllByRole('listitem')).toHaveLength(1);
    await expect(view.getByRole('link', { name: (name) => name.includes(id(10)) })).toHaveAttribute(
      'href',
      expect.stringContaining('revisionId=' + id(10)),
    );
    const [current, previous] = within(view.getByRole('group', { name: m.rw_insights_range() })).getAllByRole('button');
    previous!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(previous).toHaveFocus();
    await expect(view.getByRole('link', { name: (name) => name.includes(id(8)) })).toHaveAttribute(
      'href',
      expect.stringContaining('revisionId=' + id(8)),
    );
    await userEvent.click(current!);
    await expect(view.getAllByRole('listitem')).toHaveLength(3);
    await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
  },
};
export const OlderPublicationChanges: Story = {
  args: {
    scope: author,
    page: {
      ...book,
      more: true,
      changes: [...book.changes, { id: id(7), createdAt: '2026-11-29T17:00:00Z', change: 'unclassified' }],
    },
  },
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('article'));
    await userEvent.click(within(view.getByRole('group', { name: m.rw_insights_range() })).getAllByRole('button')[1]!);
    await expect(view.getByText(m.rw_insights_unclassified())).toBeVisible();
    await expect(view.getByRole('link', { name: (name) => name.includes(id(7)) })).toHaveAttribute(
      'href',
      expect.stringContaining('revisionId=' + id(7)),
    );
  },
};
export const EmptyAuthorHistory: Story = { args: { scope: author, page: { ...book, changes: [] } } };
export const AuthorRetry: Story = { args: { scope: author, page: { kind: 'unavailable' } } };
export const ExactOutline: Story = {
  args: {
    scope: { kind: 'version', id: book.id, revisionId: id(11), cursor: null },
    page: {
      kind: 'version',
      id: book.id,
      title: book.title,
      revisionId: id(11),
      withdrawn: false,
      next: null,
      items: [
        { kind: 'part', title: 'Part two · The crossing' },
        { kind: 'chapter', title: 'City lights on the frozen lake' },
        { kind: 'chapter', title: null },
      ],
    },
  },
};

/** Exercise the real search transition, reader owner and application shell with authorized native responses. */
function reportRoute() {
  let requests = 0;
  let context: PageStoryContext | undefined;
  return {
    prepare() {
      const release = prepareStoryServerRequests();
      const original = globalThis.fetch;
      const offset =
        (Math.floor(Date.now() / 86_400_000) - Math.floor(Date.parse(observedAt) / 86_400_000)) * 86_400_000;
      const shift = (at: string) => new Date(Date.parse(at) + offset).toISOString();
      const reports = realm.filings.map((row) => ({
        ...row,
        target: { kind: row.target, id: id(31) },
        createdAt: shift(row.createdAt),
        resolvedAt: row.resolvedAt && shift(row.resolvedAt),
      }));
      const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (url.origin !== storyKernelOrigin) return original(input, init);
        const request = new Request(input instanceof Request ? input.clone() : input, init);
        if (!request.headers.has('authorization')) return original(input, init);
        if (url.pathname === '/v1/realms/' + realm.id)
          return Response.json({ realm: { realmId: realm.id, title: realm.title, state: 'active' } });
        if (url.pathname !== '/v1/publication-places/' + realm.id + '/reports') return original(input, init);
        requests++;
        const pending = url.searchParams.get('status') === 'pending';
        return Response.json({
          reports: pending ? reports.filter((row) => !row.outcome).reverse() : reports,
          next: null,
        });
      }) as typeof fetch;
      globalThis.fetch = fetcher;
      return () => {
        if (globalThis.fetch === fetcher) globalThis.fetch = original;
        release();
      };
    },
    capture(value: PageStoryContext) {
      context = value;
      return () => {
        if (context === value) context = undefined;
      };
    },
    reads: () => requests,
    back: () => context!.router.history.back(),
  };
}

export const RoutedPeriodSwitch: Story = {
  tags: ['!dev', 'interaction'],
  loaders: [() => ({ source: reportRoute() })],
  render: (_, { loaded }) => {
    const source = loaded.source as ReturnType<typeof reportRoute>;
    return (
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        path={'/insights/realms/' + realm.id}
        prepareFixture={source.prepare}
        onReady={source.capture}
      />
    );
  },
  play: async ({ canvasElement, loaded }) => {
    const source = loaded.source as ReturnType<typeof reportRoute>;
    const view = within(canvasElement);
    const controls = await view.findByRole('group', { name: m.rw_insights_periods() });
    const [short, long] = within(controls).getAllByRole('button');
    const reads = source.reads();
    await expect(reads).toBeGreaterThanOrEqual(2);
    long!.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(long).toHaveAttribute('aria-pressed', 'true'));
    await expect(long).toHaveFocus();
    await expect(
      within(view.getByRole('toolbar', { name: m.rw_insights_daily() })).getAllByRole('button'),
    ).toHaveLength(28);
    source.back();
    await waitFor(() => expect(short).toHaveAttribute('aria-pressed', 'true'));
    await expect(source.reads()).toBe(reads);
  },
};
