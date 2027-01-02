import { insightCursor, startInsightWindow, type InsightWindow } from './windows';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../.storybook/react-start';
import { realmReportsReaderId } from '../kernel/fake/realm-home-interface-settings';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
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
  createdAt: '2026-11-01T09:30:00Z',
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

function requestedPage(page: Result, request: InsightWindow): Result {
  const cursor = insightCursor(request.scope);
  if (page.kind === 'inventory' && cursor === 'older-books')
    return { ...page, books: [{ id: id(19), title: 'A wider sky', createdAt: book.createdAt }], next: null };
  if (page.kind === 'version' && cursor === 'older-chapters')
    return { ...page, items: [{ kind: 'chapter', title: 'After the thaw' }], next: null };
  return page;
}

function InsightsExample({ scope, page }: { scope: Scope; page: Result }) {
  const [days, setDays] = useState<Days>('7');
  const [selection, setSelection] = useState<InsightWindow>();
  const request = selection ?? startInsightWindow(scope);
  const result = selection && page.kind === 'unavailable' ? book : requestedPage(page, request);
  return (
    <PatternStory
      visitor="Signed In"
      path={scope.kind === 'realm' ? '/insights/realms/' + scope.id : '/insights/studio'}
    >
      <AppShell>
        <InsightsView
          request={request}
          result={result}
          days={days}
          onDays={setDays}
          busy={false}
          onRead={setSelection}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Studio/Insights',
  id: 'studio-insights-operational-activity',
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

async function checkBounds(article: HTMLElement) {
  await expect(article.isConnected).toBe(true);
  await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
  const timeline = within(article).queryByRole('toolbar', { name: m.rw_insights_daily() });
  if (timeline) {
    await expect(timeline.scrollWidth).toBeLessThanOrEqual(timeline.clientWidth + 1);
    const ranges = within(article).getByRole('group', { name: m.rw_insights_range() });
    for (const button of within(ranges).getAllByRole('button')) {
      await expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
    }
  }
}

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
    await checkBounds(canvas.getByRole('article'));
    await userEvent.click(dates[21]!);
    await expect(view.getByRole('link', { name: (name) => name.includes(m.rw_insights_resolution()) })).toHaveAttribute(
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
      within(canvas.getByRole('article')).getByRole('link', { name: (name) => name.startsWith(m.rw_insights_open()) }),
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

async function checkDenied(article: HTMLElement) {
  const view = within(article);
  await expect(await view.findByRole('alert')).toHaveTextContent(m.moderation_queue_read_denied());
  await expect(view.queryByRole('toolbar')).toBeNull();
  await expect(view.queryByRole('button')).toBeNull();
  await expect(view.queryByText(realm.title)).toBeNull();
  await expect(view.getByRole('link')).toHaveAttribute('href', localizeHref('/realms/' + realm.id));
  await checkBounds(article);
}

export const ReviewerAccessLost: Story = {
  args: { page: { kind: 'denied' } },
  play: async ({ canvasElement }) => checkDenied(await within(canvasElement).findByRole('article')),
};
export const AuthorChoosingABook: Story = {
  name: 'Choose a book',
  args: {
    scope: { kind: 'inventory', page: null },
    page: {
      kind: 'inventory',
      binding: {
        viewer: { accountId: id(25), authnEpoch: 3 },
        scope: { kind: 'all-homes', route: 1, crossHome: 'partial' },
      },
      books: [
        { id: book.id, title: book.title, createdAt: book.createdAt },
        { id: id(16), title: 'Return to the Salt Marsh · A Field Guide to the Lost Stations', createdAt: observedAt },
        { id: id(17), title: null, createdAt: book.createdAt },
        { id: id(18), title: null, createdAt: observedAt },
      ],
      next: 'older-books',
    },
  },
  play: async ({ canvasElement }) => {
    const article = await within(canvasElement).findByRole('article');
    await expect(within(article).getByRole('link', { name: book.title! })).toHaveAttribute(
      'href',
      expect.stringContaining('catalogueId=' + book.id),
    );
    const unnamed = within(article).getAllByRole('link', { name: (name) => name.includes(m.rw_insights_untitled()) });
    await expect(unnamed).toHaveLength(2);
    await expect(unnamed[0]!.textContent).not.toBe(unnamed[1]!.textContent);
    await checkBounds(article);
    const view = within(article);
    const next = view.getByRole('button', {
      name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.rw_insights_choose()].join(' · '),
    });
    next.focus();
    await userEvent.keyboard('{Enter}');
    await view.findByRole('link', { name: 'A wider sky' });
    await expect(view.queryByRole('link', { name: book.title! })).toBeNull();
    await expect(view.getByRole('heading', { level: 1 })).toHaveFocus();
    await userEvent.click(
      view.getByRole('button', {
        name: [m.search_window_previous(), m.library_window_number({ page: 1 }), m.rw_insights_choose()].join(' · '),
      }),
    );
    await view.findByRole('link', { name: book.title! });
  },
};
export const ReleaseAndWithdrawal: Story = {
  name: 'Releases and withdrawals',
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
    await checkBounds(article);
    await expect(view.getByRole('link', { name: (name) => name.includes(m.rw_insights_withdrawal()) })).toHaveAttribute(
      'href',
      expect.stringContaining('revisionId=' + id(10)),
    );
    const [current, previous] = within(view.getByRole('group', { name: m.rw_insights_range() })).getAllByRole('button');
    previous!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(previous).toHaveFocus();
    await expect(previous).toHaveAttribute('aria-pressed', 'true');
    await expect(view.getByRole('button', { name: m.rw_insights_all_dates() })).toHaveAttribute('aria-pressed', 'true');
    await checkBounds(article);
    await expect(
      view.getByRole('link', { name: (name) => name.includes(m.studio_book_history_release()) }),
    ).toHaveAttribute('href', expect.stringContaining('revisionId=' + id(8)));
    await userEvent.click(current!);
    await expect(view.getAllByRole('listitem')).toHaveLength(3);
    await checkBounds(article);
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
    const ranges = within(view.getByRole('group', { name: m.rw_insights_range() }));
    const recent = ranges.getByRole('button', { pressed: true });
    const previous = ranges.getByRole('button', { pressed: false });
    await expect(recent).not.toHaveTextContent(m.rw_insights_unchecked());
    await expect(previous).toHaveTextContent(m.rw_insights_unchecked());
    await userEvent.click(previous);
    await expect(previous).toHaveAttribute('aria-pressed', 'true');
    await expect(view.getByText(m.rw_insights_partial())).toBeVisible();
    await expect(view.getByText(m.rw_insights_unclassified())).toBeVisible();
    await expect(view.getByRole('link', { name: (name) => name.includes(m.rw_insights_change()) })).toHaveAttribute(
      'href',
      expect.stringContaining('revisionId=' + id(7)),
    );
  },
};
export const EmptyAuthorHistory: Story = { args: { scope: author, page: { ...book, changes: [] } } };
export const AuthorRetry: Story = {
  args: { scope: author, page: { kind: 'unavailable' } },
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('article'));
    await expect(view.getByRole('alert')).toHaveTextContent(m.rw_insights_unavailable());
    const retry = view.getByRole('button', { name: m.moderation_queue_retry() });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('toolbar')).toBeVisible();
    await expect(view.getByRole('heading', { level: 1 })).toHaveFocus();
  },
};
export const ExactOutline: Story = {
  args: {
    scope: { kind: 'version', id: book.id, revisionId: id(11), cursor: null },
    page: {
      kind: 'version',
      id: book.id,
      createdAt: book.createdAt,
      title: book.title,
      revisionId: id(11),
      withdrawn: false,
      next: 'older-chapters',
      items: [
        { kind: 'part', title: 'Part two · The crossing' },
        { kind: 'chapter', title: 'City lights on the frozen lake' },
        { kind: 'chapter', title: null },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const article = await within(canvasElement).findByRole('article');
    const view = within(article);
    await userEvent.click(
      view.getByRole('button', {
        name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.rw_insights_version()].join(' · '),
      }),
    );
    await view.findByText('After the thaw');
    await expect(view.queryByText('City lights on the frozen lake')).toBeNull();
    await checkBounds(article);
    await userEvent.click(
      view.getByRole('button', {
        name: [m.search_window_previous(), m.library_window_number({ page: 1 }), m.rw_insights_version()].join(' · '),
      }),
    );
    await view.findByText('City lights on the frozen lake');
  },
};

/** Exercise the real search transition, reader owner and application shell with authorized native responses. */
function reportRoute() {
  let requests = 0;
  let withheld = false;
  let recheck: ReturnType<typeof Promise.withResolvers<void>> | undefined;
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
        const request = typeof input === 'object' && 'url' in input ? input : undefined;
        const url = new URL(request?.url ?? String(input), location.href);
        if (url.origin !== storyKernelOrigin) return original(input, init);
        const headers = init?.headers === undefined ? request?.headers : new Headers(init.headers);
        if (!headers?.has('authorization')) return original(input, init);
        if (url.pathname === '/v1/realms/' + realm.id)
          return Response.json({ realm: { realmId: realm.id, title: realm.title, state: 'active' } });
        if (url.pathname === '/v1/reports/' + id(5))
          return Response.json({
            report: { ...reports.find((row) => row.id === id(5)), reason: 'Off-topic promotion' },
            inspection: {
              currentTarget: { state: 'taken-down' },
              reportedRevision: { state: 'unavailable' },
              viewer: { canDismiss: false, canTakeDown: false },
            },
          });
        if (url.pathname !== '/v1/publication-places/' + realm.id + '/reports') return original(input, init);
        requests++;
        if (recheck) {
          await recheck.promise;
          return Response.json({ code: 'forbidden' }, { status: 403 });
        }
        const pending = url.searchParams.get('status') === 'pending';
        const visible = withheld ? reports.filter((row) => row.id !== id(5)) : reports;
        return Response.json({
          reports: pending ? visible.filter((row) => !row.outcome).reverse() : visible,
          next: withheld && !pending ? 'earlier' : null,
        });
      }) as typeof fetch;
      globalThis.fetch = fetcher;
      return () => {
        recheck?.resolve();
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
    withhold() {
      withheld = true;
    },
    hold() {
      recheck = Promise.withResolvers<void>();
    },
    deny: () => recheck!.resolve(),
    path: () => context!.router.history.location.pathname,
    back: () => context!.router.history.back(),
  };
}

const routed = {
  tags: ['!dev', 'interaction'],
  loaders: [() => ({ source: reportRoute() })],
  render: (_, { loaded }) => {
    const source = loaded.source as ReturnType<typeof reportRoute>;
    return (
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        accountId={realmReportsReaderId}
        path={'/insights/realms/' + realm.id}
        prepareFixture={source.prepare}
        onReady={source.capture}
      />
    );
  },
} satisfies Story;

export const RoutedPeriodSwitch: Story = {
  ...routed,
  play: async ({ canvasElement, loaded }) => {
    const source = loaded.source as ReturnType<typeof reportRoute>;
    const view = within(canvasElement);
    const controls = await view.findByRole('group', { name: m.rw_insights_periods() });
    const [short, long] = within(controls).getAllByRole('button');
    const live = () => within(view.getByRole('group', { name: m.rw_insights_periods() })).getAllByRole('button');
    const chart = () => within(view.getByRole('toolbar', { name: m.rw_insights_daily() })).getAllByRole('button');
    const reads = source.reads();
    await expect(reads).toBeGreaterThanOrEqual(2);
    long!.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(live()[1]).toHaveAttribute('aria-pressed', 'true'));
    await expect(long!.isConnected).toBe(true);
    await expect(long).toHaveFocus();
    await expect(chart()).toHaveLength(28);
    await checkBounds(view.getByRole('article'));
    await expect(source.reads()).toBe(reads);
    source.back();
    await waitFor(() => expect(live()[0]).toHaveAttribute('aria-pressed', 'true'));
    await expect(short!.isConnected).toBe(true);
    await expect(long).toHaveFocus();
    await expect(chart()).toHaveLength(7);
    await expect(view.getByRole('link', { name: m.rw_insights_manage() })).toHaveAttribute(
      'href',
      localizeHref('/realms/' + realm.id + '/manage?section=moderation'),
    );
    await expect(source.reads()).toBe(reads);
  },
};

export const RoutedCaseReturn: Story = {
  ...routed,
  play: async ({ canvasElement, loaded }) => {
    const source = loaded.source as ReturnType<typeof reportRoute>;
    const view = within(canvasElement);
    const ranges = () => within(view.getByRole('group', { name: m.rw_insights_range() })).getAllByRole('button');
    const dates = () => within(view.getByRole('toolbar', { name: m.rw_insights_daily() })).getAllByRole('button');
    const action = () => view.getByRole('link', { name: (name) => name.includes(m.rw_insights_filing()) });
    await view.findByRole('toolbar', { name: m.rw_insights_daily() });
    // This case was filed in the previous week and decided in the current one.
    ranges()[1]!.focus();
    await userEvent.keyboard('{Enter}');
    dates()[4]!.focus();
    await userEvent.keyboard('{Enter}');
    const date = dates()[4]!.getAttribute('aria-label')!;
    const inspect = async () => {
      action().focus();
      await userEvent.keyboard('{Enter}');
      await expect(await view.findByText('Off-topic promotion')).toBeVisible();
      await expect(source.path()).toContain('/moderation/cases/' + id(5));
    };
    const reads = source.reads();
    await inspect();
    source.back();
    await waitFor(() => expect(action()).toHaveFocus());
    await expect(source.reads()).toBe(reads + 2);
    await expect(ranges()[1]).toHaveAttribute('aria-pressed', 'true');
    await expect(dates()[4]).toHaveAttribute('aria-label', date);
    await expect(dates()[4]).toHaveAttribute('aria-pressed', 'true');
    await expect(dates()[4]).toHaveAttribute('tabindex', '0');
    await expect(within(view.getByRole('article')).getAllByRole('listitem')).toHaveLength(1);
    await inspect();
    source.withhold();
    source.back();
    await expect(await view.findByText(m.rw_insights_partial_empty())).toBeVisible();
    await expect(dates()[4]).toHaveAttribute('aria-pressed', 'true');
    await expect(view.queryByRole('link', { name: (name) => name.includes(m.rw_insights_filing()) })).toBeNull();
    await expect(view.getByRole('heading', { level: 2, name: / · UTC$/ })).toHaveFocus();
  },
};

export const RoutedAccessLost: Story = {
  ...routed,
  play: async ({ canvasElement, loaded }) => {
    const source = loaded.source as ReturnType<typeof reportRoute>;
    const canvas = within(canvasElement);
    await canvas.findByRole('group', { name: m.rw_insights_periods() });
    const article = canvas.getByRole('article');
    const view = within(article);
    const refresh = await view.findByRole('button', { name: m.managed_refresh() });
    const reads = source.reads();
    source.hold();
    refresh.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(source.reads()).toBe(reads + 2));
    await expect(article).toHaveAttribute('aria-busy', 'true');
    await expect(refresh).toHaveFocus();
    await expect(view.getByRole('link', { name: (name) => name.startsWith(m.rw_insights_open()) })).toBeVisible();
    await expect(view.getByRole('toolbar')).toBeVisible();
    source.deny();
    await checkDenied(article);
    await expect(view.getByRole('heading', { level: 1 })).toHaveFocus();
    await expect(canvas.queryByRole('link', { name: (name) => name.startsWith(m.rw_insights_open()) })).toBeNull();
  },
};
