import type { PublicationThreadsResponse } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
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
import { getLocale } from '../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../stories/page';
import { managementNavigation } from '../../stories/support/realm-management';
import { threadLocation } from '../../threads/thread-href';

const path = '/insights/participation/' + interfaceRealmId;
const manage = '/realms/' + interfaceRealmId + '/manage';
const first = newestRealmDiscussions[0]!;
const previous = newestRealmDiscussions[2]!;
const older = newestRealmDiscussions[3]!;
const longTitle = 'The parallel text workshop · ' + 'Correspondence'.repeat(15);
type Mode = 'manager' | 'reports' | 'empty' | 'sparse' | 'missing' | 'retry' | 'long';

function fixture(mode: Mode) {
  let context: PageStoryContext | undefined;
  let allowed = mode !== 'reports';
  let unavailable = mode === 'retry';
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
      const request = new Request(input instanceof Request ? input.clone() : input, init);
      if (!request.headers.has('authorization')) return original(input, init);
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
      if (url.pathname !== '/v1/publication-places/' + interfaceRealmId + '/threads') return original(input, init);
      reads++;
      if (hold) await hold.promise;
      if (unavailable) return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      const cursor = url.searchParams.get('cursor');
      if (cursor && cursor !== 'more/+page=') return Response.json({ code: 'invalid_cursor' }, { status: 400 });
      const sparse = mode === 'sparse' && !cursor;
      const items = sparse || mode === 'empty' ? [] : rows;
      const page = {
        placeId: interfaceRealmId,
        pinnedThreads: cursor ? [] : items.slice(0, 1),
        threads: items,
        next: sparse ? 'more/+page=' : null,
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
    reads: () => reads,
    delay() {
      hold = Promise.withResolvers<void>();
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
    await expect(page.getByText(m.board_pin_badge())).toBeVisible();
    await expect(page.getAllByRole('listitem')).toHaveLength(2);
    await expect(page.getByText(m.rw_insights_covered())).toBeVisible();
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
    await canvas.findByRole('heading', { level: 1, name: m.rw_realm_overview() });
    const navigation = await managementNavigation(canvasElement);
    await expect(navigation.queryByRole('link', { name: m.rw_activity_reports() })).toBeNull();
    await userEvent.click(navigation.getByRole('link', { name: m.rw_activity_title() }));
    const page = await activity(canvasElement);
    const source = loaded.source as Fixture;
    const reads = source.reads();
    const period = within(page.getByRole('group', { name: m.rw_activity_new() }));
    const [recent, earlier] = period.getAllByRole('button');
    earlier!.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await page.findByRole('link', { name: previous.title })).toBeVisible();
    await expect(earlier!).toHaveFocus();
    await userEvent.click(recent!);
    const length = within(page.getByRole('group', { name: m.rw_insights_periods() })).getAllByRole('button')[1]!;
    await userEvent.click(length);
    const opener = await page.findByRole('link', { name: older.title });
    await expect(length).toHaveAttribute('aria-pressed', 'true');
    await expect(source.reads()).toBe(reads);
    await userEvent.click(opener);
    await expect(await canvas.findByRole('heading', { level: 1, name: older.title })).toBeVisible();
    source.back();
    await waitFor(() => expect(page.getByRole('link', { name: older.title })).toHaveFocus());
    await userEvent.click(page.getByRole('link', { name: m.rw_realm_manage() }));
    const back = await canvas.findByRole('link', { name: m.rw_realm_view() });
    await expect(back).toHaveAttribute(
      'href',
      '/' + getLocale() + '/realms/by-address/' + interfaceRealmAddress + '?view=about',
    );
  },
};

export const Sparse: Story = {
  loaders: [load('sparse', path + '?days=28&window=previous')],
  play: async ({ canvasElement }) => {
    const page = await activity(canvasElement);
    await expect(page.getByText(m.rw_activity_empty_page())).toBeVisible();
    await expect(page.getAllByText(m.rw_insights_unknown())).toHaveLength(2);
    const next = page.getByRole('link', { name: m.threads_next_page() });
    await expect(next).toHaveAttribute(
      'href',
      expect.stringContaining('days=28&window=previous&cursor=more%2F%2Bpage%3D'),
    );
    await userEvent.click(next);
    await expect(await page.findByRole('link', { name: newestRealmDiscussions[4]!.title })).toBeVisible();
    await expect(page.queryByText(m.rw_insights_covered())).toBeNull();
    await userEvent.click(page.getByRole('link', { name: m.realms_first_page() }));
    await expect(await page.findByText(m.rw_activity_empty_page())).toBeVisible();
  },
};

export const Expired: Story = {
  loaders: [load('manager', path + '?cursor=expired')],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: m.board_directory_restart() }));
    await activity(canvasElement);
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
    await expect(page.getByRole('link', { name: first.title })).toBeVisible();
    source.revoke();
    await expect(await page.findByText(m.rw_activity_denied())).toBeVisible();
    await expect(page.queryByText(interfaceRealmTitle)).toBeNull();
    await expect(page.queryByRole('link', { name: first.title })).toBeNull();
    await expect(page.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
  },
};
