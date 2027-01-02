import {
  chooseSelectValue,
  expectSelectValue,
  expectSelectOptionAvailability,
} from '../../stories/support/select-option';
import type { PublicationThreadsResponse } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import {
  interfaceRealmAddress,
  interfaceRealmHome,
  interfaceRealmId,
  interfaceRealmTitle,
  newestRealmDiscussions,
} from '../../kernel/fake/realm-home-interface';
import { realmReportsReaderId, realmSettingsOwnerId } from '../../kernel/fake/realm-home-interface-settings';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../stories/page';
import { visitedPageName } from '../../stories/support/visited-page-name';
import { managementNavigation } from '../../stories/support/realm-management';
import { threadLocation } from '../../threads/thread-href';

const path = '/insights/participation/' + interfaceRealmId;
const manage = '/realms/' + interfaceRealmId + '/manage';
const first = newestRealmDiscussions[0]!;
const previous = newestRealmDiscussions[2]!;
const older = newestRealmDiscussions[3]!;
const lastCursor = 'last/+window=';
const longTitle = 'The parallel text workshop · ' + 'Correspondence'.repeat(15);
type Mode = 'manager' | 'reports' | 'empty' | 'sparse' | 'missing' | 'retry' | 'long' | 'questions';

function fixture(mode: Mode) {
  let context: PageStoryContext | undefined;
  let allowed = mode !== 'reports';
  let unavailable = mode === 'retry';
  let answered = false;
  let hold: ReturnType<typeof Promise.withResolvers<void>> | undefined;
  let reads = 0;
  const realm = interfaceRealmHome(true).realm;
  const today = Math.floor(Date.now() / 86_400_000);
  const daysAgo = (days: number) => new Date((today - days) * 86_400_000 + 41_400_000).toISOString();
  const rows = newestRealmDiscussions.map((thread, index) => {
    const publishedAt = daysAgo([1, 3, 9, 18, 33][index]!);
    return {
      ...thread,
      ...(mode === 'missing' ? {} : { publishedAt }),
      ...(mode === 'long' && index === 0 ? { title: longTitle } : {}),
      createdAt: publishedAt,
      firstPost: { ...thread.firstPost, createdAt: publishedAt },
    };
  });
  function prepare() {
    const release = prepareStoryServerRequests();
    const original = globalThis.fetch;
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.origin !== storyKernelOrigin) return original(input, init);
      const request = new Request(input, init);
      if (!request.headers.has('authorization')) return original(request);
      if (mode !== 'reports' && url.pathname === '/v1/viewerActions' && request.method === 'POST') {
        const { resources } = (await request.clone().json()) as { resources: { type: string; id: string }[] };
        if (resources?.length === 1 && resources[0]?.type === 'community.realm' && resources[0].id === interfaceRealmId)
          return Response.json({
            resources: [{ ...resources[0], viewerActions: [{ action: 'realm:manage', operations: ['realm.update'] }] }],
          });
      }
      if (url.pathname === '/v1/realms/' + interfaceRealmId + '/settings') {
        if (!allowed) return Response.json({ code: 'not_found' }, { status: 404 });
        return Response.json({ snapshot: { ...realm, head: realm.headRevisionId, canManage: true } });
      }
      if (url.pathname !== '/v1/publication-places/' + interfaceRealmId + '/threads') return original(request);
      reads++;
      if (hold) await hold.promise;
      if (unavailable) return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      const cursor = url.searchParams.get('cursor');
      const last = mode === 'questions' && cursor === lastCursor;
      const sparse = mode === 'sparse' && cursor === 'empty/+gap=';
      if (cursor && cursor !== 'more/+page=' && !last && !sparse)
        return Response.json({ code: 'invalid_cursor' }, { status: 400 });
      const items = sparse || last || mode === 'empty' ? [] : mode === 'sparse' && !cursor ? rows.slice(0, 1) : rows;
      const questions: PublicationThreadsResponse['questions'] = [
        answered
          ? {
              threadId: first.id,
              status: 'answered',
              answer: {
                postId: '01934567-80ac-7e78-9161-000000000119',
                revisionId: '01934567-80ac-7e78-9161-000000000120',
              },
            }
          : { threadId: first.id, status: 'no-replies' },
        { threadId: previous.id, status: 'unaccepted' },
        {
          threadId: older.id,
          status: 'answered',
          answer: {
            postId: '01934567-80ac-7e78-9161-000000000121',
            revisionId: '01934567-80ac-7e78-9161-000000000122',
          },
        },
      ];
      const page = {
        placeId: interfaceRealmId,
        pinnedThreads: cursor ? [] : items.slice(0, 1),
        threads: items,
        publicReplies: items.map(({ id }) => ({
          threadId: id,
          status: id === first.id && !answered ? 'none' : 'present',
        })),
        ...(mode === 'questions' ? { questions: last ? [] : questions } : {}),
        next:
          mode === 'sparse' && !cursor
            ? 'empty/+gap='
            : sparse
              ? 'more/+page='
              : mode === 'questions' && cursor === 'more/+page='
                ? lastCursor
                : null,
        rankRefreshedAt: null,
      } satisfies PublicationThreadsResponse;
      return Response.json(page);
    }) as typeof fetch;
    globalThis.fetch = fetcher;
    return () => {
      hold?.resolve();
      if (globalThis.fetch === fetcher) globalThis.fetch = original;
      release();
    };
  }

  return {
    prepare,
    accountId: mode === 'reports' ? realmReportsReaderId : realmSettingsOwnerId,
    capture(value: PageStoryContext) {
      context = value;
      return () => {
        if (value === context) context = undefined;
      };
    },
    back: () => context!.router.history.back(),
    forward: () => context!.router.history.forward(),
    href: () => context!.router.history.location.href,
    open: (href: string) => context!.router.history.push(localizeHref(href)),
    reads: () => reads,
    answer() {
      answered = true;
    },
    delay() {
      hold = Promise.withResolvers<void>();
    },
    resume() {
      hold?.resolve();
      hold = undefined;
    },
    revoke() {
      allowed = false;
      hold?.resolve();
    },
    recover() {
      unavailable = false;
    },
  };
}

type Fixture = ReturnType<typeof fixture>;
const load =
  (mode: Mode, route = path) =>
  () => ({ source: fixture(mode), route });
const meta = {
  title: 'Realms/Management/Discussion activity',
  id: 'realms-management-discussion-activity',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The signed-in Realm workspace and activity route with illustrative native pages. This organizer has no report grant. The dates follow the current UTC day. Check phone390 and desktop1280.',
      },
    },
  },
  loaders: [load('manager')],
  render: (_, { loaded }) => {
    const source = loaded.source as Fixture;
    return (
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        accountId={source.accountId}
        path={loaded.route}
        prepareFixture={source.prepare}
        onReady={source.capture}
      />
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function activity(canvasElement: HTMLElement) {
  const main = await within(canvasElement).findByRole('main');
  const canvas = within(main);
  await expect(await canvas.findByRole('region', { name: m.rw_activity_new() })).toBeVisible();
  await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  return canvas;
}

export const Manager: Story = {
  play: async ({ canvasElement }) => {
    const page = await activity(canvasElement);
    await expect(page.getByRole('link', { name: first.title })).toHaveAttribute(
      'href',
      threadLocation(getLocale(), first),
    );
    const results = within(page.getByRole('region', { name: m.rw_activity_new() }));
    await expect(results.getByText(m.board_pin_badge())).toBeVisible();
    await expect(results.getAllByRole('listitem')).toHaveLength(2);
    await expect(page.getByText(m.rw_insights_covered())).toBeVisible();
  },
};

export const PeriodQuestions: Story = {
  tags: ['interaction'],
  loaders: [load('questions', path + '?days=28&cursor=more%2F%2Bpage%3D')],
  play: async ({ canvasElement, loaded }) => {
    const page = await activity(canvasElement);
    const source = loaded.source as Fixture;
    const origin = source.href();
    const reads = source.reads();
    const results = () => within(page.getByRole('region', { name: m.rw_activity_new() }));
    const filter = () => results().getByRole('combobox', { name: m.gapresponse_filter() });
    const opener = () => results().getByRole('link', { name: first.title });
    const periods = () => results().getByRole('group', { name: m.rw_activity_new() });
    const comparison = periods().textContent;
    await expect(results().getAllByRole('listitem')).toHaveLength(4);
    for (const [status, row] of [
      ['answered', older],
      ['unaccepted', previous],
      ['no-replies', first],
    ] as const) {
      await chooseSelectValue(filter(), status);
      await waitFor(() => expect(filter()).toHaveFocus());
      await expect(results().getAllByRole('listitem')).toHaveLength(1);
      await expect(results().getByRole('link', { name: row.title })).toHaveAttribute(
        'href',
        threadLocation(getLocale(), row),
      );
      await expect(periods().textContent).toBe(comparison);
      await expect(results().getByText(m.rw_activity_partial())).toBeVisible();
    }
    await expect(source.href()).toBe(origin);
    await expect(source.reads()).toBe(reads);
    await chooseSelectValue(filter(), '');
    await expect(results().getAllByRole('listitem')).toHaveLength(4);
    await chooseSelectValue(filter(), 'no-replies');
    await userEvent.tab();
    await expect(opener()).toHaveFocus();
    const inspect = async () => {
      await userEvent.keyboard('{Enter}');
      await expect(await within(canvasElement).findByRole('heading', { level: 1, name: first.title })).toBeVisible();
    };
    await inspect();
    source.back();
    await waitFor(() => expect(opener()).toHaveFocus());
    await expectSelectValue(filter(), 'no-replies');
    await expect(source.href()).toBe(origin);
    await inspect();
    source.answer();
    source.back();
    await waitFor(() => expect(opener()).toHaveFocus());
    await expectSelectValue(filter(), '');
    await expectSelectOptionAvailability(filter(), 'no-replies', false);
    await expect(results().getByText(m.rw_activity_partial())).toBeVisible();
    await chooseSelectValue(filter(), 'answered');
    const earlier = within(periods()).getByRole('button', { pressed: false });
    await userEvent.click(earlier);
    await waitFor(() => expect(earlier).toHaveAttribute('aria-pressed', 'true'));
    await expectSelectValue(filter(), '');
    await expect(results().getByRole('link', { name: newestRealmDiscussions[4]!.title })).toBeVisible();
  },
};

export const FromManagement: Story = {
  tags: ['!dev', 'interaction'],
  loaders: [
    () => {
      const from = '/' + getLocale() + '/realms/by-address/' + interfaceRealmAddress + '?view=about';
      return load('manager', manage + '?from=' + encodeURIComponent(from))();
    },
  ],
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    const overview = within(await canvas.findByRole('main'));
    await overview.findByRole('heading', { level: 1, name: m.rw_realm_overview() });
    const entry = await overview.findByRole('link', { name: m.rw_activity_title() });
    const origin = '/' + getLocale() + '/realms/by-address/' + interfaceRealmAddress + '?view=about';
    await expect(new URL(entry.getAttribute('href')!, entry.baseURI).searchParams.get('from')).toBe(origin);
    await expect(overview.queryByRole('link', { name: m.rw_activity_reports() })).toBeNull();
    const navigation = await managementNavigation(canvasElement);
    await expect(navigation.queryByRole('link', { name: m.rw_activity_reports() })).toBeNull();
    const shortcut = navigation.getByRole('link', { name: m.rw_activity_title() });
    await expect(shortcut).toHaveAttribute('href', entry.getAttribute('href'));
    const sheet = shortcut.closest('[role="dialog"]');
    await userEvent.click(shortcut);
    if (sheet) await expect(sheet).not.toBeInTheDocument();
    const page = await activity(canvasElement);
    const source = loaded.source as Fixture;
    const reads = source.reads();
    const period = within(page.getByRole('group', { name: m.rw_activity_new() }));
    const [recent, earlier] = period.getAllByRole('button');
    earlier!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await page.findByRole('link', { name: previous.title })).toBeVisible();
    await expect(earlier!).toHaveFocus();
    await expect(earlier!).toHaveAttribute('aria-pressed', 'true');
    await expect(page.queryByRole('link', { name: first.title })).toBeNull();
    await userEvent.tab({ shift: true });
    await expect(recent!).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(await page.findByRole('link', { name: first.title })).toBeVisible();
    await expect(recent!).toHaveFocus();
    await expect(recent!).toHaveAttribute('aria-pressed', 'true');
    const length = within(page.getByRole('group', { name: m.rw_insights_periods() })).getAllByRole('button')[1]!;
    await userEvent.tab({ shift: true });
    await expect(length).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const opener = await page.findByRole('link', { name: older.title });
    await expect(length).toHaveFocus();
    await expect(length).toHaveAttribute('aria-pressed', 'true');
    await expect(source.reads()).toBe(reads);
    await userEvent.click(opener);
    await expect(await canvas.findByRole('heading', { level: 1, name: older.title })).toBeVisible();
    source.back();
    await waitFor(() => expect(page.getByRole('link', { name: older.title })).toHaveFocus());
    await userEvent.click(page.getByRole('link', { name: m.rw_realm_manage() }));
    const back = await overview.findByRole('link', { name: m.rw_realm_view() });
    await expect(back).toHaveAttribute(
      'href',
      '/' + getLocale() + '/realms/by-address/' + interfaceRealmAddress + '?view=about',
    );
    await userEvent.click(await overview.findByRole('link', { name: m.rw_activity_title() }));
    await activity(canvasElement);
  },
};

export const ModifiedClicks: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const page = await activity(canvasElement);
    const source = loaded.source as Fixture;
    const href = source.href();
    const reads = source.reads();
    for (const name of [m.rw_insights_periods(), m.rw_activity_new()]) {
      const inactive = within(page.getByRole('group', { name })).getByRole('button', { pressed: false });
      for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
        await fireEvent.click(inactive, modifier);
        await expect(source.href()).toBe(href);
        await expect(inactive).toHaveAttribute('aria-pressed', 'false');
      }
    }
    const thread = page.getByRole('link', { name: first.title });
    // Let the application's handlers run, then suppress opening a real tab in the preview.
    let native = false;
    thread.ownerDocument.addEventListener(
      'click',
      (event) => {
        native = !event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );
    await fireEvent.click(thread, { ctrlKey: true });
    await expect(native).toBe(true);
    await expect(source.href()).toBe(href);
    await expect(source.reads()).toBe(reads);
  },
};

export const Sparse: Story = {
  loaders: [load('sparse', path + '?days=28&window=previous')],
  play: async ({ canvasElement, loaded }) => {
    const page = await activity(canvasElement);
    const source = loaded.source as Fixture;
    await expect(page.getByText(m.rw_activity_empty_page())).toBeVisible();
    await expect(page.getByText(m.rw_insights_unknown())).toBeVisible();
    const next = page.getByRole('link', {
      name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.rw_activity_title()].join(' · '),
    });
    await expect(next).toHaveAttribute(
      'href',
      expect.stringContaining('days=28&window=previous&cursor=empty%2F%2Bgap%3D'),
    );
    const reads = source.reads();
    source.delay();
    await userEvent.click(next);
    await waitFor(() => expect(source.reads()).toBe(reads + 1));
    await expect(next).toHaveFocus();
    await expect(page.getByText(m.rw_activity_empty_page())).toBeVisible();
    await expect(within(canvasElement).getByRole('progressbar')).toBeVisible();
    source.resume();
    const thread = newestRealmDiscussions[4]!;
    const opener = await page.findByRole('link', { name: thread.title });
    await expect(opener).toBeVisible();
    await expect(opener).toHaveAttribute('href', threadLocation(getLocale(), thread));
    await expect(page.getByRole('heading', { name: m.rw_activity_title(), level: 1 })).toHaveFocus();
    await expect(page.queryByText(m.rw_insights_covered())).toBeNull();
    const origin = source.href();
    await expect(origin).toContain('days=28&window=previous&cursor=more%2F%2Bpage%3D');
    await expect(source.reads()).toBe(reads + 2);
    opener.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await within(canvasElement).findByRole('heading', { level: 1, name: thread.title })).toBeVisible();
    source.back();
    await waitFor(() => expect(page.getByRole('link', { name: thread.title })).toHaveFocus());
    await expect(source.href()).toBe(origin);
    await expect(page.getByText(m.rw_activity_partial())).toBeVisible();
    await expect(page.queryByText(m.rw_insights_covered())).toBeNull();
    await userEvent.click(
      page.getByRole('link', {
        name: [m.search_window_previous(), m.library_window_number({ page: 1 }), m.rw_activity_title()].join(' · '),
      }),
    );
    await expect(await page.findByText(m.rw_activity_empty_page())).toBeVisible();
  },
};

export const PreviousWindow: Story = {
  tags: ['interaction'],
  loaders: [load('questions', path + '?days=28&cursor=more%2F%2Bpage%3D')],
  play: async ({ canvasElement, loaded }) => {
    const page = await activity(canvasElement);
    const source = loaded.source as Fixture;
    const prior = { name: visitedPageName('previous') };
    const question = { name: m.gapresponse_filter() };
    const reads = source.reads();
    await expect(page.queryByRole('link', prior)).toBeNull();
    await expect(
      page.getByRole('navigation', { name: m.rw_activity_title() }).querySelector('[aria-current="page"]'),
    ).toBeNull();
    await chooseSelectValue(page.getByRole('combobox', question), 'answered');
    await userEvent.click(page.getByRole('link', { name: visitedPageName('next') }));
    await expect(await page.findByText(m.rw_activity_empty_page())).toBeVisible();
    await expect(page.queryByRole('combobox', question)).toBeNull();
    const periods = within(page.getByRole('group', { name: m.rw_activity_new() }));
    await userEvent.click(periods.getByRole('button', { pressed: false }));
    const duration = within(page.getByRole('group', { name: m.rw_insights_periods() }));
    await userEvent.click(duration.getByRole('button', { pressed: false }));
    const destination = localizeHref(path + '?days=7&window=previous&cursor=more%2F%2Bpage%3D');
    await waitFor(() => expect(page.getByRole('link', prior)).toHaveAttribute('href', destination));
    await expect(source.reads()).toBe(reads + 1);
    const link = page.getByRole('link', prior);
    link.focus();
    source.delay();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(source.reads()).toBe(reads + 2));
    await expect(link).toHaveFocus();
    source.resume();
    await expect(await page.findByRole('link', { name: previous.title })).toBeVisible();
    await expectSelectValue(page.getByRole('combobox', question), '');
    await expect(page.getByRole('heading', { level: 1, name: m.rw_activity_title() })).toHaveFocus();
    await expect(page.queryByRole('link', prior)).toBeNull();
    await expect(page.getByRole('link', { name: visitedPageName('first') })).toBeVisible();
    source.back();
    await waitFor(() => expect(page.getByRole('link', prior)).toHaveFocus());
    await expect(page.getByRole('link', prior)).toHaveAttribute('href', destination);
    source.forward();
    await expect(await page.findByRole('link', { name: previous.title })).toBeVisible();
    await expect(page.queryByRole('link', prior)).toBeNull();
    await expect(source.reads()).toBe(reads + 4);
  },
};

export const ReplacingWindow: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const page = await activity(canvasElement);
    const source = loaded.source as Fixture;
    const reads = source.reads();
    const period = within(page.getByRole('group', { name: m.rw_activity_new() }));
    const duration = within(page.getByRole('group', { name: m.rw_insights_periods() }));
    const current = period.getByRole('button', { pressed: true });
    const week = duration.getByRole('button', { pressed: true });
    current.focus();
    source.delay();
    source.open(path + '?days=28&window=previous&cursor=more%2F%2Bpage%3D');
    await waitFor(() => expect(source.reads()).toBe(reads + 1));
    await expect(within(canvasElement).getByRole('progressbar')).toBeVisible();
    await expect(page.getByRole('article')).toHaveAttribute('aria-busy', 'true');
    await expect(current).toHaveFocus();
    await expect(current).toHaveAttribute('aria-pressed', 'true');
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    await expect(week).toHaveAttribute('aria-disabled', 'true');
    const retained = page.getByRole('link', { name: first.title });
    await expect(retained).toBeVisible();
    await expect(retained.closest('[role="list"]')).toHaveAttribute('aria-disabled', 'true');
    const incoming = source.href();
    await fireEvent.click(retained);
    await expect(source.href()).toBe(incoming);
    await expect(page.getByText(m.rw_insights_covered())).toBeVisible();
    source.resume();
    await expect(await page.findByRole('link', { name: newestRealmDiscussions[4]!.title })).toBeVisible();
    await expect(current).toHaveFocus();
    await expect(current).toHaveAttribute('aria-pressed', 'false');
    await expect(week).toHaveAttribute('aria-pressed', 'false');
    await expect(week).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.queryByRole('link', { name: first.title })).toBeNull();
    await expect(page.getByText(m.rw_activity_partial())).toBeVisible();
    await expect(within(canvasElement).queryByRole('progressbar')).toBeNull();
  },
};

export const Expired: Story = {
  loaders: [load('manager', path + '?days=28&window=previous&cursor=expired')],
  play: async ({ canvasElement, loaded }) => {
    const page = await activity(canvasElement);
    await expect(page.getByText(m.search_stale_cursor_restarted())).toBeVisible();
    const source = loaded.source as Fixture;
    await expect(source.href()).toBe(localizeHref(path + '?days=28&window=previous'));
    await expect(source.reads()).toBe(2);
  },
};

export const Empty: Story = {
  loaders: [load('empty')],
  play: async ({ canvasElement }) => {
    const page = await activity(canvasElement);
    await expect(page.getByText(m.rw_insights_empty())).toBeVisible();
    await expect(page.getAllByText('0')).toHaveLength(2);
  },
};

export const MissingDates: Story = {
  loaders: [load('missing')],
  play: async ({ canvasElement }) => {
    const page = await activity(canvasElement);
    await expect(page.getByText(m.rw_activity_undated())).toBeVisible();
    await expect(page.queryByText(m.rw_activity_partial())).toBeNull();
    await expect(page.queryByRole('link', { name: first.title })).toBeNull();
  },
};

export const LongTitle: Story = {
  loaders: [load('long')],
  play: async ({ canvasElement }) => {
    const page = await activity(canvasElement);
    await expect(page.getByRole('link', { name: longTitle })).toBeVisible();
  },
};

export const ReportsOnly: Story = {
  loaders: [load('reports')],
  play: async ({ canvasElement, loaded }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.rw_activity_denied())).toBeVisible();
    await expect((loaded.source as Fixture).reads()).toBe(0);
    await expect(canvas.queryByText(interfaceRealmTitle)).toBeNull();
  },
};

export const Retry: Story = {
  loaders: [load('retry')],
  play: async ({ canvasElement, loaded }) => {
    const button = await within(canvasElement).findByRole('button', { name: m.status_retry() });
    (loaded.source as Fixture).recover();
    await userEvent.click(button);
    await activity(canvasElement);
  },
};

export const RevokedDuringRefresh: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const page = await activity(canvasElement);
    const source = loaded.source as Fixture;
    source.delay();
    const refresh = page.getByRole('button', { name: m.managed_refresh() });
    const reads = source.reads();
    await userEvent.click(refresh);
    await waitFor(() => expect(source.reads()).toBeGreaterThan(reads));
    await expect(refresh).toHaveFocus();
    await expect(within(canvasElement).getByRole('progressbar')).toBeVisible();
    const retained = page.getByRole('link', { name: first.title });
    await expect(retained).toBeVisible();
    await expect(retained.closest('[role="list"]')).not.toHaveAttribute('aria-disabled', 'true');
    source.revoke();
    await expect(await page.findByText(m.rw_activity_denied())).toBeVisible();
    await expect(page.queryByText(interfaceRealmTitle)).toBeNull();
    await expect(page.queryByRole('link', { name: first.title })).toBeNull();
    await expect(page.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
  },
};
