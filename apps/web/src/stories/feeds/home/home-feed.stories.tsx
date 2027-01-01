import { chooseSortOption } from '../../support/sort-option';
import { FeedBrowsingMode } from '../../../features/feed/browsing';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, userEvent, waitFor } from 'storybook/test';
import { prepareStoryServerRequests, setStoryRequestContext } from '../../../../.storybook/react-start';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { selectBookListReview } from '../../../kernel/fake/a-collection-review';
import { sessionQueryKey, signedOutSession } from '../../../session/browser-state';
import { ReadingHome } from './reading-home';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { book, bookAuthor, bookCoauthor, bookLong, bookSummary } from '../../../kernel/fixtures/book-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { homeKindChoice } from '../../../features/pages/home-feed-kinds';
import type { RoutePageData } from '../../../features/pages/route';
import { recordedBookState } from '../../../kernel/fake/library-entry-states';
import { readerStateText } from '../../../shell/reader-facts';
import { PageStory, type PageStoryContext, pagePaths, pageReady } from '../../page';
import {
  holdHomeFeedRequest,
  homeKindStoryPage,
  homeQuestionStoryPage,
  selectHomeFeedStory,
} from '../../../kernel/fake/home-feed-stories';
import { conversationLong } from '../../../kernel/fake/board-conversation';
import { interfaceThreadTitle } from '../../../kernel/fake/realm-home-interface';
import { chooseSelectOptionByName } from '../../support/select-option';

const readingStatus = () => readerStateText('schema:Book', recordedBookState('active')!, getLocale())!;

const meta = {
  title: 'Feeds/Home/Home Feed',
  id: 'pages-discovery-home',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Explore the same books, conversations and collections as a guest and a member. The member has read five chapters of The Little Prince and rated it 8 out of 10. The examples use the shared Book, Realm and Collection fixtures.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

// The same play runs with the catalogue's desktop and phone viewport globals.
async function advanceHome(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const previous = [...canvasElement.querySelectorAll('[data-feed-id]')].map((row) => row.getAttribute('data-feed-id'));
  const held = holdHomeFeedRequest();
  try {
    const next = canvas.getByRole('button', { name: m.home_feed_more() });
    await userEvent.dblClick(next);
    await waitFor(() => expect(held.requests).toHaveLength(1));
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(next).toHaveTextContent(m.home_feed_loading());
    if (previous.length) {
      const library = canvasElement.querySelector('[data-slot="feed-library-action"]');
      await expect(library).toHaveTextContent(readingStatus());
      await expect(library!.closest('[inert]')).toBeNull();
    }
    await expect(
      [...canvasElement.querySelectorAll('[data-feed-id]')].map((row) => row.getAttribute('data-feed-id')),
    ).toEqual(previous);
    const query = held.requests[0]!.searchParams;
    await expect(Object.fromEntries(query)).toEqual({
      stream: 'home',
      limit: '20',
      cursor: 'illustrative-signed-frontier',
    });
    held.release();
    await expect(await canvas.findByRole('link', { name: 'Books I come back to' })).toBeVisible();
    await waitFor(() => expect(canvasElement.querySelector('[data-feed-id]:last-child')).toHaveFocus());
    await expect(canvasElement.querySelectorAll('[data-feed-id]')).toHaveLength(previous.length + 1);
    await expect(canvas.queryByRole('button', { name: m.home_feed_more() })).toBeNull();
    await expect(held.requests).toHaveLength(1);
  } finally {
    held.release();
  }
}

function memberHome() {
  return <ReadingHome visitor="Signed In" path={pagePaths.home} />;
}

export const Continuous: Story = {
  name: 'Read beyond the first recommendations and resume after an interruption',
  render: () => <ReadingHome path={pagePaths.home} homeFeedFixture="continuous" />,
};

export const NewItems: Story = {
  name: 'New items while reading · check after one minute and return to the same place',
  render: () => <ReadingHome path={pagePaths.home} homeFeedFixture="arrivals" />,
};

export const ContinuousInteraction: Story = {
  decorators: [
    (Story) => (
      <FeedBrowsingMode value="continuous">
        <Story />
      </FeedBrowsingMode>
    ),
  ],
  tags: ['!dev', 'interaction'],
  name: 'Interaction · retry an interruption and keep reading as earlier items roll off',
  globals: { visitor: 'member' },
  render: Continuous.render!,
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const rows = () => [...canvasElement.querySelectorAll<HTMLElement>('[data-feed-id]')];
    const first = await canvas.findByRole('link', { name: new RegExp(m.feed_action_in_library()) });
    first.focus({ preventScroll: true });
    const length = window.history.length;
    const tail = rows().at(-1)!;
    tail.scrollIntoView({ block: 'center', behavior: 'instant' });
    await waitFor(() => expect(rows()).toHaveLength(39));
    await expect(first).toHaveFocus();
    await expect(rows()[19]).toBe(tail);
    await expect(new Set(rows().map((el) => el.dataset.feedId)).size).toBe(39);
    rows().at(-1)!.scrollIntoView({ block: 'center', behavior: 'instant' });
    const retry = await canvas.findByRole('button', { name: m.home_feed_retry_more() });
    await expect(rows()).toHaveLength(39);
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(rows()).toHaveLength(59));
    await expect(rows()[39]).toHaveFocus();
    await userEvent.tab();
    await expect(rows()[39]!.querySelector('a[data-content-item-link="home-activity"]')).toHaveFocus();
    rows().at(-1)!.scrollIntoView({ block: 'center', behavior: 'instant' });
    await waitFor(() => expect(rows()).toHaveLength(79));
    const reading = rows().at(-2)!;
    reading.scrollIntoView({ block: 'center', behavior: 'instant' });
    const y = reading.getBoundingClientRect().top;
    await waitFor(() => expect(first.isConnected).toBe(false));
    await expect(Math.abs(reading.getBoundingClientRect().top - y)).toBeLessThan(1);
    await expect(new Set(rows().map((el) => el.dataset.feedId)).size).toBe(79);
    rows().at(-1)!.scrollIntoView({ block: 'center', behavior: 'instant' });
    await waitFor(() => expect(rows()).toHaveLength(63));
    await expect(canvas.getByText(m.home_empty_end_title())).toBeVisible();
    // Return to the evicted page without moving the viewport or duplicating the overlapping work.
    const anchor = rows()[1]!;
    anchor.scrollIntoView({ block: 'center', behavior: 'instant' });
    const top = anchor.getBoundingClientRect().top;
    await waitFor(() => expect(rows()).toHaveLength(80));
    await expect(Math.abs(anchor.getBoundingClientRect().top - top)).toBeLessThan(1);
    await expect(new Set(rows().map((el) => el.dataset.feedId)).size).toBe(80);
    await expect(window.history.length).toBe(length);
  },
};

export const PaginatedInteraction: Story = {
  tags: ['interaction'],
  name: 'Turn pages and return to an earlier recommendation',
  decorators: [
    (Story) => (
      <FeedBrowsingMode value="pages">
        <Story />
      </FeedBrowsingMode>
    ),
  ],
  globals: { visitor: 'member' },
  render: Continuous.render!,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: new RegExp(m.feed_action_in_library()) });
    const firstId = () => context.canvasElement.querySelector<HTMLElement>('[data-feed-id]')?.dataset.feedId;
    const first = firstId();
    const label = m.home_feed_discovery();
    const turn = async (page: number) => {
      const link = await within(canvas.getByRole('navigation', { name: label })).findByRole('button', {
        name: [
          page === 2 ? m.search_window_next() : m.search_window_previous(),
          m.library_window_number({ page }),
          label,
        ].join(' · '),
      });
      link.focus();
      await userEvent.keyboard('{Enter}');
    };
    await expect(canvas.queryByRole('button', { name: m.home_feed_more() })).toBeNull();
    await turn(2);
    await waitFor(() => expect(firstId()).not.toBe(first));
    await waitFor(() => expect(context.canvasElement.querySelector('[data-feed-id]')).toHaveFocus());
    await expect(context.canvasElement.querySelectorAll('[data-feed-id]')).toHaveLength(20);
    await turn(1);
    await waitFor(() => expect(firstId()).toBe(first));
    await expect(context.canvasElement.querySelectorAll('[data-feed-id]')).toHaveLength(20);
  },
};

export const SignedIn: Story = {
  name: 'Reading and recommendations',
  render: () => <ReadingHome path={pagePaths.home} />,
};

export const SavedBook: Story = {
  name: 'Open a saved chapter from the reading card',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={accounts.accounts[0]!.id}
      credentialMode="session"
      prepareSessionOnEntry
      prepareFixture={prepareStoryServerRequests}
      path={pagePaths.home}
      homeFeedFixture="reading-saved"
    />
  ),
  play: async ({ canvas }) => {
    const card = await canvas.findByRole('link', {
      name: (name) => name.startsWith(m.literary_edition_check_selected() + ' · '),
    });
    await expect(card).toHaveAttribute('href', expect.stringMatching(/\?open=read$/));
  },
};

export const NoOnlineEdition: Story = {
  name: 'A reading card with a localized title and no online edition opens the work',
  tags: ['!dev', 'interaction'],
  globals: { locale: 'zh-Hans' },
  render: memberHome,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const title = '小王子';
    const book = await canvas.findByRole('link', { name: `${m.literary_edition_check_selected()} · ${title}` });
    await userEvent.click(book);
    await expect(await canvas.findByRole('heading', { name: title, level: 1 })).toBeVisible();
  },
};

let discoveryVisit: PageStoryContext | undefined;

function rememberVisit(visit: PageStoryContext) {
  discoveryVisit = visit;
  return () => {
    if (discoveryVisit === visit) discoveryVisit = undefined;
  };
}

export const DiscoverReturn: Story = {
  name: 'Interaction · browse by type, open a discussion and return',
  tags: ['!dev', 'interaction'],
  render: () => <ReadingHome visitor="Signed In" path={pagePaths.home} onReady={rememberVisit} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const body = within(context.canvasElement.ownerDocument.body);
    await canvas.findByRole('heading', { name: interfaceThreadTitle });
    const drawer = canvas.queryByRole('button', { name: m.shell_open_navigation() });
    if (drawer) await userEvent.click(drawer);
    const browse = () => body.getByRole('link', { name: m.discover_by_type() });
    await body.findByRole('link', { name: m.discover_by_type() });
    await expect(browse()).toHaveAttribute('href', `/${getLocale()}/discover`);
    browse().focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: m.discover_by_type() });
    const discussions = () =>
      within(canvas.getByRole('main')).getByRole('link', { name: m.board_directory_discussion() });
    await userEvent.click(discussions());
    const thread = () => canvas.findByRole('link', { name: conversationLong.title! });
    (await thread()).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: conversationLong.title!, level: 1 });
    discoveryVisit!.router.history.back();
    const returned = await thread();
    await waitFor(() => expect(returned).toHaveFocus());
    discoveryVisit!.router.history.back();
    await waitFor(() => expect(discussions()).toHaveFocus());
    discoveryVisit!.router.history.back();
    await waitFor(() => expect(drawer ?? browse()).toHaveFocus());
  },
};

export const MemberStreamReturn: Story = {
  name: 'Interaction · Following and back to reading',
  tags: ['!dev', 'interaction'],
  render: memberHome,
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: interfaceThreadTitle });
    const number = new Intl.NumberFormat(getLocale());
    const personalRating = m.subject_ratings_yours({ score: `${number.format(8)} / ${number.format(10)}` });
    await expect(await canvas.findByText(personalRating)).toBeVisible();
    const following = canvas.getByRole('button', { name: m.home_feed_following() });
    const toolbar = following.closest('nav');
    if (!toolbar) throw new Error('Expected the Home stream switcher');
    const home = within(toolbar).getByRole('button', { name: m.feeds_tabs_for_you() });
    const switchStream = async (from: HTMLElement, to: HTMLElement, stream: 'home' | 'following') => {
      const rows = () => [...canvasElement.querySelectorAll('[data-feed-id]')];
      const previous = rows();
      const label = stream === 'following' ? m.feeds_sort_best() : m.collection_discovery_order_recent();
      const control = canvas.getByRole('button', {
        name: (name) => name === m.feeds_options() || name === m.feeds_sort() + ' ' + label,
      });
      const outline = canvasElement.querySelector('[data-home-outline]');
      const held = holdHomeFeedRequest();
      try {
        await userEvent.click(to);
        await waitFor(() => expect(held.requests).toHaveLength(1));
        await expect(held.requests[0]!.searchParams.get('stream')).toBe(stream);
        await expect(from).toHaveAttribute('aria-pressed', 'true');
        await expect(to).toHaveFocus();
        await expect(rows()).toEqual(previous);
        await expect(previous[0]!.closest('[inert]')).not.toBeNull();
        if (stream === 'following') {
          await expect(canvas.getByText(personalRating)).toBeVisible();
          await expect(canvasElement.querySelector('[data-slot="feed-library-action"]')).toHaveTextContent(
            readingStatus(),
          );
        }
        await expect(control).toBeVisible();
        await expect(canvasElement.querySelector('[data-home-outline]')).toBe(outline);
        await expect(canvasElement.querySelector('[data-slot="loading-feedback"]')).toBeVisible();
      } finally {
        held.release();
      }
      await waitFor(() => expect(to).toHaveAttribute('aria-pressed', 'true'));
      await expect(canvasElement.querySelector('[data-slot="loading-feedback"]')).toBeNull();
    };
    await switchStream(home, following, 'following');
    await expect(await canvas.findByRole('link', { name: 'Books I come back to' })).toBeVisible();
    await expect(canvas.queryByText(personalRating)).toBeNull();
    await switchStream(following, home, 'home');
    await canvas.findByRole('heading', { name: interfaceThreadTitle });
    await expect(await canvas.findByText(personalRating)).toBeVisible();
  },
};

export const OutlineInteraction: Story = {
  name: 'Interaction · jump to a conversation',
  tags: ['!dev', 'interaction'],
  render: memberHome,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const discussion = await canvas.findByRole('heading', { name: interfaceThreadTitle });
    await waitFor(() => expect(context.canvasElement.querySelector('[data-home-outline]')).not.toBeNull());
    const rows = () => Array.from(context.canvasElement.querySelectorAll('[data-feed-id]'));
    const original = rows();
    const choose = async (current: string, next: string) => {
      const options = canvas.queryByRole('button', { name: m.feeds_options() });
      if (!options) {
        const trigger = canvas.getByRole('button', { name: m.feeds_sort() + ' ' + current });
        await chooseSortOption(trigger, next);
        await expect(trigger).toHaveTextContent(next);
        return;
      }
      await userEvent.click(options);
      const panel = within(await canvas.findByRole('dialog', { name: m.feeds_options() }));
      await userEvent.click(panel.getByRole('tab', { name: m.feeds_sort() }));
      await expect(panel.getByRole('button', { name: current, pressed: true })).toBeVisible();
      await userEvent.click(panel.getByRole('button', { name: next }));
      await waitFor(() => expect(options).toHaveFocus());
    };
    await choose(m.feeds_sort_best(), m.board_sort_oldest());
    await choose(m.board_sort_oldest(), m.rw_collections_title());
    await expect(rows()).toHaveLength(original.length);
    await choose(m.rw_collections_title(), m.feeds_sort_best());
    await expect(rows()).toEqual(original);
    const outline = canvas.queryByRole('navigation', { name: m.rw_home_further_down() });
    if (context.globals.viewport?.value === 'desktop1280') await expect(outline).toBeVisible();
    if (context.globals.viewport?.value === 'phone390') await expect(outline).toBeNull();
    if (outline) {
      const jump = within(outline).getByRole('button', { name: (name) => name.includes(interfaceThreadTitle) });
      const before = window.location.href;
      jump.focus();
      await userEvent.keyboard('{Enter}');
      await expect(discussion.closest('li')!.querySelector('[data-slot="list-row-link"]')).toHaveFocus();
      await expect(window.location.href).toBe(before);
    }
  },
};

export const ContinuationInteraction: Story = {
  decorators: [
    (Story) => (
      <FeedBrowsingMode value="continuous">
        <Story />
      </FeedBrowsingMode>
    ),
  ],
  name: 'Interaction · member continuation',
  tags: ['!dev', 'interaction'],
  render: memberHome,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: new RegExp(m.feed_action_in_library()) })).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-slot="home-work-library-score"]')).toBeVisible();
    await advanceHome(context.canvasElement);
  },
};
export const SignedOut: Story = {
  name: 'Signed out',
  globals: { visitor: 'guest' },
  render: () => <ReadingHome path={pagePaths.home} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const work = bookSummary(book.id, getLocale());
    const title = await canvas.findByRole('heading', { name: work.label.value });
    const row = title.closest('li')!;
    const credit = work.cover?.credit;
    if (!credit?.via) throw new Error('Expected a credited cover in the shared book fixture');
    await expect(row).not.toHaveTextContent(credit.rightsHolder);
    await expect(within(row).queryByRole('link', { name: credit.via.name })).toBeNull();
    await expect(
      context.canvasElement.querySelector('[data-slot="feed-library-action"], a[href*="slot=collections"]'),
    ).toBeNull();
    await expect(within(context.canvasElement).queryByRole('button', { name: m.home_feed_following() })).toBeNull();
  },
};

export const PortraitRecommendation: Story = {
  name: 'Subject introduction with a portrait cover',
  render: () => <ReadingHome path={pagePaths.home} homeFeedFixture="portrait-reading" />,
};

export const IllustratedRecommendation: Story = {
  name: 'Subject introduction with one photo',
  render: () => <ReadingHome path={pagePaths.home} homeFeedFixture="illustrated-reading" />,
};

export const Postcards: Story = {
  name: 'Introductions, an illustrated post and an unnamed publisher',
  render: () => <ReadingHome path={pagePaths.home} homeFeedFixture="postcards" />,
};

export const ReadRecommendation: Story = {
  name: 'Interaction · read the selected introduction in place',
  tags: ['!dev', 'interaction'],
  render: () => <ReadingHome visitor="Signed Out" path={pagePaths.home} />,
  play: async (context) => {
    await pageReady(context);
    const locale = getLocale();
    const heading = await within(context.canvasElement).findByRole('heading', {
      name: bookSummary(book.id, locale).label.value,
    });
    const row = heading.closest('li')!;
    const scope = within(row);
    const credits = row.querySelector('[data-feed-work-authors]')!;
    for (const author of [bookAuthor, bookCoauthor]) {
      const link = within(credits as HTMLElement).getByText(bookSummary(author.id, locale).label.value);
      await expect(link.closest('a')).toHaveAttribute('href', expect.stringContaining(author.id));
    }
    const toggle = row.querySelector<HTMLElement>('[data-slot="content-preview-disclosure"] summary')!;
    await expect(row.querySelector('[data-content-item-slot="context"] [data-ratio]')).toBeVisible();
    await expect(row.querySelector('[data-content-item-slot="preview"] [data-ratio]')).toBeNull();
    const preview = row.querySelector('[data-feed-card-preview]')!;
    toggle.focus();
    await userEvent.keyboard('{Enter}');
    await expect(
      await scope.findByText(
        locale.startsWith('zh') ? /海堤上的线条/u : /Leave the back cover open/u,
        {},
        { timeout: 15000 },
      ),
    ).toBeVisible();
    await expect(preview).not.toBeVisible();
    await expect(row).not.toHaveTextContent('A guide to the harbour');
    await expect(row).not.toHaveTextContent('A new map of the east quay');
    await expect(toggle).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(preview).toBeVisible();
    await expect(toggle).toHaveFocus();
  },
};

export const LongTitle: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="long-reading"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context) => {
    await within(context.canvasElement).findByRole('heading', {
      name: bookSummary(bookLong.id, getLocale()).label.value,
    });
    await expect(context.canvasElement.scrollWidth).toBeLessThanOrEqual(context.canvasElement.clientWidth);
  },
};

const followingIssue = () => m.home_feed_source_unavailable({ source: m.home_feed_following() });

async function partialSourceActions(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const partial = (await canvas.findByText(followingIssue())).closest('[role="status"]');
  if (!partial) throw new Error('The unavailable source must appear in the feed status');
  await expect(partial).toHaveAttribute('role', 'status');
  const results = canvas.getByRole('region', { name: m.home_feed_discovery() });
  await expect(results.querySelector('[data-feed-source="discovery"]')).toBeVisible();
  const actions = partial.nextElementSibling;
  if (!(actions instanceof HTMLElement)) throw new Error('The partial feed needs a recovery action group');
  const retry = within(actions).getByRole('button', { name: m.home_feed_retry_page() });
  await expect(retry).toBeEnabled();
  return { canvas, results, retry };
}

export const PartialSources: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="partial" />,
  play: async (context) => {
    await pageReady(context);
    await partialSourceActions(context.canvasElement);
  },
};
export const PartialSourcesRetryInteraction: Story = {
  name: 'Interaction · partial sources retry',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="partial" />,
  play: async (context) => {
    await pageReady(context);
    const { canvas, results, retry } = await partialSourceActions(context.canvasElement);
    await userEvent.click(retry);
    await expect(results.querySelector('[data-feed-source="discovery"]')).toBeVisible();
    await expect(await canvas.findByText(followingIssue())).toBeVisible();
  },
};
export const Preparing: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="preparing" />,
  play: pageReady,
};

export const PreparingToReady: Story = {
  tags: ['!dev', 'interaction'],
  render: Preparing.render!,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('button', { name: m.search_collection_check_stop() })).toBeVisible();
    selectHomeFeedStory('mixed');
    await expect(await canvas.findByRole('link', { name: 'Letters from B-612' }, { timeout: 4500 })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.search_collection_check_stop() })).toBeNull();
  },
};

// Interrupt the guest catalogue once. Opening a named retry still reads its own normal list.
function waitingCatalogue(keepBooks: boolean, preparing = false) {
  const requests = prepareStoryServerRequests();
  const previous = globalThis.fetch;
  let first = true;
  const interrupted = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const response = await previous(input, init);
    if (!first || url.origin !== storyKernelOrigin || url.pathname !== '/v1/pages:read' || !response.ok)
      return response;
    const page = (await response.clone().json()) as RoutePageData;
    if (page.template?.key !== '/') return response;
    first = false;
    const failure = preparing
      ? { status: 202, body: { code: 'presentation_not_ready' } }
      : { status: 503, body: { code: 'dependency_unavailable' } };
    for (const key of Object.keys(page.reads)) {
      if (key === 'r0' && keepBooks) continue;
      page.reads[key] = key === 'r0' ? { ...failure, headers: { 'retry-after': '7' } } : failure;
    }
    return Response.json(page);
  }) as typeof fetch;
  globalThis.fetch = interrupted;
  return () => {
    if (globalThis.fetch === interrupted) globalThis.fetch = previous;
    requests();
  };
}

export const WaitingCatalogue: Story = {
  name: 'Guest · retry one catalogue section while Discover prepares',
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="preparing"
      prepareFixture={() => waitingCatalogue(false)}
    />
  ),
  play: pageReady,
};

export const CataloguePreparation: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="unavailable"
      prepareFixture={() => waitingCatalogue(true, true)}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const region = await context.canvas.findByRole('region', { name: m.home_catalogue() });
    const catalogue = within(region);
    await expect(await catalogue.findByRole('button', { name: m.search_collection_check_stop() })).toBeVisible();
    const books = region.querySelector('[data-slot="type-list"]');
    await expect(books).toBeVisible();
    await waitFor(() => expect(region.querySelectorAll('[data-slot="type-list"]').length).toBeGreaterThan(1), {
      timeout: 5000,
    });
    await expect(region.querySelector('[data-slot="type-list"]')).toBe(books);
    await expect(catalogue.queryByRole('button', { name: m.search_collection_check_stop() })).toBeNull();
  },
};

export const MixedCatalogue: Story = {
  name: 'Guest · keep reading Books while other sections recover',
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="preparing"
      prepareFixture={() => waitingCatalogue(true)}
    />
  ),
  play: pageReady,
};
export const Unavailable: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="unavailable" />,
  play: pageReady,
};
export const Empty: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="empty" />,
  play: pageReady,
};

function prepareCatalogueVisit() {
  selectBookListReview('ready');
  return () => selectBookListReview(undefined, false);
}

export const EmptyGuest: Story = {
  name: 'Guest · no recommendations yet',
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="empty"
      onReady={rememberVisit}
      prepareFixture={prepareCatalogueVisit}
    />
  ),
  play: async ({ canvas }) => {
    const link = await canvas.findByRole('link', { name: m.books_catalogue_title() });
    await expect(link).toHaveAttribute('href', '/' + getLocale() + '/books?view=catalogue');
  },
};

export const EmptyGuestReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: EmptyGuest.render!,
  play: async (context) => {
    await EmptyGuest.play!(context);
    const { router } = discoveryVisit!;
    const home = router.state.location.publicHref;
    const target = { name: m.books_catalogue_title() };
    const link = context.canvas.getByRole('link', target);
    link.focus();
    await userEvent.keyboard('{Enter}');
    const search = await context.canvas.findByRole('searchbox', { name: m.book_curate_search() });
    await expect(search).toBeVisible();
    await expect(router.state.location.publicHref).toBe(link.getAttribute('href'));
    const links = () =>
      Array.from(
        context.canvasElement.querySelectorAll<HTMLAnchorElement>('[data-search-results] a[data-slot="list-row-link"]'),
        (link) => link.href,
      );
    await waitFor(() => expect(links().length).toBeGreaterThan(0));
    const original = links();
    await userEvent.type(search, '1984');
    await expect(search).toHaveValue('1984');
    await expect(links()).toEqual(original);
    await userEvent.clear(search);
    await expect(links()).toEqual(original);
    router.history.back();
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(home);
      expect(context.canvas.getByRole('link', target)).toHaveFocus();
    });
  },
};

export const GuestFirstFailure: Story = {
  name: 'Guest · first Discover request interrupted',
  render: () => <ReadingHome visitor="Signed Out" path={pagePaths.home} homeFeedFixture="first-interruption" />,
  play: async ({ canvas }) => {
    // Home retries a failed public feed on mount. Keep the outage through that automatic read.
    await expect(await canvas.findByRole('button', { name: m.home_feed_retry_discovery() })).toBeEnabled();
    selectHomeFeedStory('reading');
  },
};

export const GuestFirstRetry: Story = {
  tags: ['!dev', 'interaction'],
  render: GuestFirstFailure.render!,
  play: async (context) => {
    await GuestFirstFailure.play!(context);
    await userEvent.click(context.canvas.getByRole('button', { name: m.home_feed_retry_discovery() }));
    await SignedOut.play!(context);
    await expect(context.canvas.queryByRole('button', { name: m.home_feed_retry_discovery() })).toBeNull();
  },
};

export const PersonalFeedRetired: Story = {
  name: 'Personal reading ends when the session ends',
  render: () => <ReadingHome visitor="Signed In" path={pagePaths.home} onReady={rememberVisit} />,
  play: async (context) => {
    const { canvas, canvasElement } = context;
    const personal = await canvas.findByRole('link', { name: new RegExp(m.feed_action_in_library()) });
    await expect(canvasElement.querySelector('[data-slot="home-work-library-score"]')).toBeVisible();
    const { router, queryClient } = discoveryVisit!;
    setStoryRequestContext({ visitor: 'Signed Out', url: router.state.location.publicHref });
    queryClient.setQueryData(sessionQueryKey, signedOutSession);
    await waitFor(() => {
      expect(personal).not.toBeInTheDocument();
      expect(canvasElement.querySelector('[data-slot="home-work-library-score"]')).toBeNull();
    });
    await SignedOut.play!(context);
  },
};

export const Following: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    const following = await canvas.findByRole('button', { name: m.home_feed_following() });
    await expect(following).toBeEnabled();
    await userEvent.click(following);
    await expect(await canvas.findByRole('link', { name: 'Books I come back to' })).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-feed-source="discovery"]')).toBeNull();
  },
};

function feedOptions(name: string) {
  return name === m.search_filters() || name === m.feeds_options();
}

async function selectBooks(canvas: ReturnType<typeof within>) {
  const dialog = within(
    await canvas.findByRole('dialog', { name: (name) => name === m.home_filter_title() || name === m.feeds_options() }),
  );
  const kind = dialog.getByRole('combobox', { name: m.home_kind_label() });
  const label = homeKindChoice(homeKindStoryPage().values[0]!, getLocale()).text;
  await waitFor(() => expect(kind).toBeEnabled());
  await chooseSelectOptionByName(kind, label);
  await expect(kind).toHaveTextContent(label);
  return { kind, label };
}

export const KindSelection: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    await userEvent.click(canvas.getByRole('button', { name: feedOptions }));
    await selectBooks(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.feeds_view_results() }));
    await expect(canvas.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
    await expect(canvas.getByRole('button', { name: feedOptions })).toHaveAttribute('aria-description', '1');
    await expect(canvas.getByRole('button', { name: feedOptions })).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(canvas.queryByRole('link', { name: 'Letters from B-612' })).toBeNull());
    await expect(context.canvasElement.querySelector('[data-feed-source="continue"]')).toBeVisible();
  },
};
export const KindChoicesUnavailable: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="kinds-unavailable" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    await userEvent.click(canvas.getByRole('button', { name: feedOptions }));
    await userEvent.click(await canvas.findByRole('combobox', { name: m.home_kind_label() }));
    await userEvent.keyboard('{Escape}');
    await expect(await canvas.findByText(m.home_kinds_unavailable())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('link', { name: 'Letters from B-612' })).toBeVisible();
  },
};
export const KindChoicesNextPage: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="kinds-next" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    await userEvent.click(canvas.getByRole('button', { name: feedOptions }));
    const { kind, label } = await selectBooks(canvas);
    await waitFor(() => expect(context.canvasElement.querySelector('[data-feed-source="continue"]')).not.toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: m.home_kinds_next() }));
    const account = homeKindChoice(homeKindStoryPage('next').values[0]!, getLocale());
    await userEvent.click(kind);
    await expect(await canvas.findByRole('option', { name: account.text })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(kind).toHaveTextContent(label);
  },
};

// Interactive source stories: use the actual exact-address control; no synthetic native-proof claim.
export const SpaceSelection: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Look up home-reading-room, review its current title/address, then use the Space. Next, retry, refresh and clear use the default Home consumer.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="space-selection" />,
};
export const SpaceUnavailable: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Look up home-reading-room. Its illustrative native point response has no readable Realm; it cannot be selected or treated as an empty feed.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="space-unavailable" />,
};
export const SpaceIdentityChanged: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Look up and select home-reading-room, then refresh. The Realm changes independently while the head remains equal, retiring the displayed page and cursor.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="space-identity-changed" />,
};

const firstQuestionPage = homeQuestionStoryPage();
const firstQuestion = firstQuestionPage.ratingQuestions[0]!;
const secondQuestion = homeQuestionStoryPage(firstQuestionPage.next!).ratingQuestions[0]!;

async function loadQuestionFilters(canvas: ReturnType<typeof within>, withNext = true) {
  await userEvent.click(await canvas.findByRole('button', { name: feedOptions }));
  const dialog = within(
    await canvas.findByRole('dialog', { name: (name) => name === m.home_filter_title() || name === m.feeds_options() }),
  );
  await userEvent.click(dialog.getByRole('combobox', { name: m.home_question_label() }));
  await userEvent.keyboard('{Escape}');
  if (withNext)
    await waitFor(() => expect(dialog.getByRole('button', { name: m.home_questions_next() })).toBeEnabled());
  return dialog;
}

export const QuestionSelection: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open Rating question and select one of the choices. The actual default consumer refreshes its identity, reads the selected feed, and supports clear and refresh. Envelopes are illustrative, not native evidence.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-selection" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    const dialog = await loadQuestionFilters(canvas);
    await chooseSelectOptionByName(
      dialog.getByRole('combobox', { name: m.home_question_label() }),
      firstQuestion.label,
    );
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-home-feed-state="ready"][aria-busy="false"]')).not.toBeNull(),
    );
    await expect(dialog.getByRole('list', { name: m.refinement_selected() })).toHaveTextContent(firstQuestion.label);
    await userEvent.click(dialog.getByRole('button', { name: m.feeds_view_results() }));
    await expect(canvas.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
    await expect(canvas.getByRole('button', { name: feedOptions })).toHaveAttribute('aria-description', '1');
    await userEvent.click(canvas.getByRole('button', { name: feedOptions }));
    const summary = dialog.getByText(m.home_presentation_question_information());
    const details = summary.closest('details')!;
    await expect(details).not.toHaveAttribute('open');
    const information = details.querySelector('p')!;
    await expect(information).not.toBeVisible();
    await userEvent.click(summary);
    await expect(information).toBeVisible();
    await expect(information).toHaveTextContent(m.home_question_work());
    await expect(information).toHaveTextContent(firstQuestion.label);
    await expect(information).toHaveTextContent('100');
  },
};
export const QuestionChoicesUnavailable: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open Rating question to see the unavailable response and retry action while the existing mixed Home remains usable.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-unavailable" />,
};
export const QuestionChoicesNextPage: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Choose a question on the next page, go back to the first page with that selection intact and choose the earlier question again. All questions restores the unfiltered Home feed.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-next" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    const dialog = await loadQuestionFilters(canvas);
    const questions = dialog.getByRole('region', { name: m.home_question_label() });
    const select = within(questions).getByRole('combobox', { name: m.home_question_label() });
    const next = dialog.getByRole('button', { name: m.home_questions_next() });
    const chip = (label: string) => dialog.findByRole('button', { name: m.refinement_remove({ value: label }) });

    await chooseSelectOptionByName(select, firstQuestion.label);
    await expect(await chip(firstQuestion.label)).toBeVisible();
    await userEvent.click(next);
    await waitForLastQuestionPage(dialog);
    await expect(select).toHaveTextContent(firstQuestion.label);
    await expect(await chip(firstQuestion.label)).toBeVisible();

    await chooseSelectOptionByName(select, secondQuestion.label);
    await waitFor(() => expect(select).toHaveTextContent(secondQuestion.label));
    await expect(await chip(secondQuestion.label)).toBeVisible();
    await expect(
      dialog.queryByRole('button', { name: m.refinement_remove({ value: firstQuestion.label }) }),
    ).toBeNull();
    await userEvent.click(within(questions).getByRole('button', { name: m.library_collections_first_page() }));
    await waitFor(() => expect(dialog.getByRole('button', { name: m.home_questions_next() })).toBeEnabled());
    await expect(select).toHaveTextContent(secondQuestion.label);
    await expect(await chip(secondQuestion.label)).toBeVisible();
    await chooseSelectOptionByName(select, firstQuestion.label);
    await expect(await chip(firstQuestion.label)).toBeVisible();
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-home-feed-state="ready"][aria-busy="false"]')).not.toBeNull(),
    );

    await chooseSelectOptionByName(select, m.home_question_all());
    await expect(select).toHaveTextContent(m.home_question_all());
    await expect(dialog.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
    await userEvent.click(dialog.getByRole('button', { name: m.feeds_view_results() }));
    await expect(await canvas.findByRole('link', { name: 'Letters from B-612' })).toBeVisible();
    await expect(canvas.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
  },
};

async function waitForLastQuestionPage(dialog: ReturnType<typeof within>) {
  const questions = dialog.getByRole('region', { name: m.home_question_label() });
  await waitFor(() => {
    expect(questions).toHaveAttribute('aria-busy', 'false');
    expect(within(questions).queryByRole('button', { name: m.home_questions_next() })).toBeNull();
  });
}

export const QuestionChoicesSparseContinuation: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Opening Rating question follows the empty directory page to its next available choices.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-sparse" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas, false);
    await waitForLastQuestionPage(dialog);
    await expect(dialog.queryByText(m.home_questions_empty())).toBeNull();
    await userEvent.click(dialog.getByRole('combobox', { name: m.home_question_label() }));
    await expect(await dialog.findByRole('option', { name: secondQuestion.label })).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};

export const QuestionChoicesSameInputRetry: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The next bounded page fails operationally once, then explicit retry repeats that page and selection without resetting the directory.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-same-input-retry" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas);
    const select = dialog.getByRole('combobox', { name: m.home_question_label() });
    await chooseSelectOptionByName(select, firstQuestion.label);
    await userEvent.click(dialog.getByRole('button', { name: m.home_questions_next() }));
    await expect(await dialog.findByText(m.home_questions_unavailable())).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.home_questions_retry() }));
    await waitForLastQuestionPage(dialog);
    await waitFor(() => expect(select).toHaveFocus());
    await userEvent.click(select);
    await expect(await dialog.findByRole('option', { name: secondQuestion.label })).toBeVisible();
    await expect(dialog.getByRole('option', { name: firstQuestion.label })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Escape}');
    await expect(select).toHaveTextContent(firstQuestion.label);
  },
};

export const QuestionChoicesRestart: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A stale native cursor keeps its explicit restart action. Restart removes the cursor and preserves the selected question identity.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-restart" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas);
    const select = dialog.getByRole('combobox', { name: m.home_question_label() });
    await chooseSelectOptionByName(select, firstQuestion.label);
    await userEvent.click(dialog.getByRole('button', { name: m.home_questions_next() }));
    await expect(await dialog.findByText(m.home_questions_restart())).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.home_questions_restart_action() }));
    await waitFor(() => expect(dialog.getByRole('button', { name: m.home_questions_next() })).toBeEnabled());
    await userEvent.click(select);
    await expect(await dialog.findByRole('option', { name: firstQuestion.label })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.keyboard('{Escape}');
    await expect(select).toHaveTextContent(firstQuestion.label);
  },
};

export const QuestionSelectionRetired: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'An exact selected point returns generated Realm provenance and retired lifecycle metadata. Global Home keeps the identity visible as lost and does not load a fallback feed.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="question-retired" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas);
    const select = dialog.getByRole('combobox', { name: m.home_question_label() });
    await chooseSelectOptionByName(select, firstQuestion.label);
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.home_questions_lost());
    await expect(select).toHaveTextContent(firstQuestion.label);
    await expect(context.canvasElement.querySelectorAll('[data-feed-id]')).toHaveLength(0);
  },
};

export const QuestionSelectionLost: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="question-lost" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas);
    await chooseSelectOptionByName(
      dialog.getByRole('combobox', { name: m.home_question_label() }),
      firstQuestion.label,
    );
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.home_questions_lost());
    await expect(dialog.getByRole('list', { name: m.refinement_selected() })).toHaveTextContent(firstQuestion.label);
    await expect(canvas.getAllByRole('alert')).toHaveLength(1);
    await expect(canvas.queryByText(m.home_feed_unavailable())).toBeNull();
    await expect(canvas.getByRole('button', { name: m.home_question_refresh() })).toBeEnabled();
    await expect(canvas.getByRole('button', { name: m.home_question_clear() })).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.home_question_clear() }));
    await expect(canvas.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
    await expect(dialog.getByRole('combobox', { name: m.home_question_label() })).toHaveFocus();
  },
};

export const ExpiredPageRecovery: Story = {
  decorators: [
    (Story) => (
      <FeedBrowsingMode value="continuous">
        <Story />
      </FeedBrowsingMode>
    ),
  ],
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="expired-page" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    await userEvent.click(canvas.getByRole('button', { name: feedOptions }));
    const { kind, label } = await selectBooks(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.feeds_view_results() }));
    const selected = canvas.getByRole('button', { name: feedOptions });
    await expect(selected).toHaveAttribute('aria-description', '1');
    await userEvent.click(await canvas.findByRole('button', { name: m.home_feed_more() }));
    await expect(await canvas.findByText(m.home_feed_cursor())).toBeVisible();
    await expect(m.home_feed_cursor()).not.toMatch(/cursor/i);
    await userEvent.click(canvas.getByRole('button', { name: m.home_feed_restart() }));
    await waitFor(() => expect(context.canvasElement.querySelector('[data-feed-source="continue"]')).toBeVisible());
    await expect(canvas.queryByRole('link', { name: 'Letters from B-612' })).toBeNull();
    await expect(selected).toHaveAttribute('aria-description', '1');
    await userEvent.click(selected);
    await expect(kind).toHaveTextContent(label);
  },
};

export const SparseContinuation: Story = {
  decorators: [
    (Story) => (
      <FeedBrowsingMode value="continuous">
        <Story />
      </FeedBrowsingMode>
    ),
  ],
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="sparse" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: 'Books I come back to' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.home_feed_restart() })).toBeNull();
    await expect(canvas.queryByText(m.home_feed_sparse())).toBeNull();
    await expect(canvas.queryByText(m.home_feed_empty())).toBeNull();
    await expect(context.canvasElement.querySelectorAll('[data-feed-id]')).toHaveLength(1);
    await expect(context.canvasElement.querySelector('[data-feed-id]')).not.toHaveFocus();
  },
};

export const RealmDiscussion: Story = {
  name: 'The same discussion on Home',
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="realm-discussion" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const title = await canvas.findByRole('heading', { name: interfaceThreadTitle });
    const row = title.closest('li')!;
    await expect(row.querySelector('[data-slot="vote-control"] output')?.textContent).toBe('288');
    await expect(row.querySelector('[data-slot="community-activity"]')?.textContent).toBe('4');
    await userEvent.click(row.querySelector<HTMLAnchorElement>('[data-slot="community-activity"]')!);
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceThreadTitle })).toBeVisible();
  },
};
