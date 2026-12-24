import { fromPlainText } from '@rezics/document';
import type { KernelClient } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { newestRealmDiscussions, participationAccountId } from '../../kernel/fake/realm-home-interface';
import { communityThread } from '../../kernel/fake/subject-community';
import { authoredReadingPage } from '../../kernel/fake/thread-reading-page';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { sessionQueryKey } from '../../reader/lifetime/index';
import { PageStory, type PageStoryContext } from '../../stories/page';
import { threadCommentsHref, threadLocation } from '../../threads/thread-href';

type AuthorPage = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['accounts']>['threads']['get']>>['data']>;
const path = '/insights/conversations';
const reviews = path + '?kind=review';
const continuation = 'author/+page=';
const first = newestRealmDiscussions[0]!;
const zero = newestRealmDiscussions[1]!;
const missing = newestRealmDiscussions[2]!;
const withheld = newestRealmDiscussions[3]!;
const older = newestRealmDiscussions[4]!;
const accountId = first.authorId;
const current = (kind: 'exact' | 'lower-bound', value: number) => ({
  state: 'current' as const,
  cohort: 'public' as const,
  count: { kind, value },
  lastActivityAt: value ? first.createdAt : null,
});
const answered = { ...first, publishedAt: first.createdAt, conversationActivity: current('lower-bound', 3) };
const discussions = [
  answered,
  { ...zero, publishedAt: zero.createdAt, conversationActivity: current('exact', 0) },
  { ...missing, publishedAt: missing.createdAt },
  { ...withheld, conversationActivity: { state: 'withheld' } },
] satisfies AuthorPage['threads'];

// Reuse real destinations without the Subject page's card or viewer state.
function authoredOpening(kind: 'discussion' | 'review') {
  const { card: _card, reactions: _reactions, viewerReaction: _reaction, ...opening } = communityThread(kind);
  return { ...opening, authorId: accountId, firstPost: { ...opening.firstPost, authorId: accountId } };
}
const review = {
  ...authoredOpening('review'),
  publishedAt: '2026-10-25T09:00:00.000Z',
  conversationActivity: current('exact', 1),
} satisfies AuthorPage['threads'][number];

const storyId = (n: number) => '01a1a800-0000-7000-8000-' + String(n).padStart(12, '0');
const other = communityThread('review', true);
const secondReview = {
  ...authoredOpening('review'),
  id: other.id,
  title: 'Reading it again: why the lamplighter seems less ridiculous and much more alone the second time around',
  firstPost: {
    ...review.firstPost,
    threadId: other.id,
    id: storyId(201),
    revisionId: storyId(202),
    body: fromPlainText('On a second reading, the lamplighter seemed less ridiculous and much more alone.', 'blocks'),
  },
  conversationActivity: current('exact', 0),
} satisfies AuthorPage['threads'][number];

function readingPage(item: typeof review | typeof secondReview | typeof answered) {
  const { conversationActivity, ...thread } = item;
  const comments =
    item === review
      ? ['I read the walk to the well as a promise to look after each other.']
      : item === answered
        ? [
            'I liked the one that kept the fox’s lines short.',
            'The older edition felt more direct to me.',
            'The notes changed how I read the opening.',
          ]
        : [];
  const readers = comments.map((_, index) => ({
    id: storyId(210 + index),
    displayName: ['June', 'Theo', 'Ada'][index]!,
    handle: null,
    avatar: null,
  }));
  const replyStart = item === review ? 240 : 220;
  const replies = comments.map((text, index) => ({
    ...thread.firstPost,
    id: storyId(replyStart + index),
    revisionId: storyId(replyStart + 10 + index),
    parentId: thread.firstPost.id,
    authorId: readers[index]!.id,
    voteCitation: null,
    createdAt: first.createdAt,
    body: fromPlainText(text, 'blocks'),
  }));
  const page = authoredReadingPage(thread, replies, [
    { id: accountId, displayName: 'Nina Laurent', handle: null, avatar: null },
    ...readers,
  ]);
  page.viewer = { kind: 'account', id: accountId };
  page.watch = { state: 'unavailable', retryable: true };
  page.currentness.watch = 'unavailable';
  page.conversationActivity = conversationActivity;
  return Response.json(page);
}

const today = authoredOpening('discussion');

function publicationPage(): AuthorPage {
  // The story server observes this visit just before requesting the author page.
  const day = 86_400_000;
  const midnight = Math.floor(Date.now() / day) * day;
  const start = (daysAgo: number, offset = 0) => new Date(midnight - daysAgo * day + offset).toISOString();
  return {
    threads: [
      { ...today, publishedAt: start(0) },
      {
        ...first,
        publishedAt: start(7),
        conversationActivity: { ...answered.conversationActivity, lastActivityAt: start(1) },
      },
      { ...zero, publishedAt: start(7, -1), conversationActivity: current('exact', 0) },
      { ...missing, publishedAt: start(28) },
      { ...withheld, publishedAt: start(28, -1), conversationActivity: { state: 'withheld' } },
      { ...older, conversationActivity: current('lower-bound', 0) },
    ],
    next: null,
  };
}

type Mode = 'ordinary' | 'sparse' | 'denied' | 'publication';

function fixture(mode: Mode) {
  let context: PageStoryContext | undefined;
  const reads: { kind: string; cursor: string | null }[] = [];
  function prepare() {
    const release = prepareStoryServerRequests();
    const original = globalThis.fetch;
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.origin === storyKernelOrigin) {
        const item = [review, secondReview, answered].find(
          (row) => url.pathname === '/v1/threads/' + row.id + '/reading-page',
        );
        if (item) return readingPage(item);
      }
      if (url.origin !== storyKernelOrigin || url.pathname !== '/v1/accounts/' + accountId + '/threads')
        return original(input, init);
      const request = new Request(input, init);
      const kind = url.searchParams.get('kind');
      const cursor = url.searchParams.get('cursor');
      if (request.method !== 'GET' || !request.headers.get('authorization'))
        return Response.json({ code: 'unauthorized' }, { status: 401 });
      if ((kind !== 'discussion' && kind !== 'review') || url.searchParams.get('limit') !== '20')
        return Response.json({ code: 'invalid_query' }, { status: 400 });
      reads.push({ kind, cursor });
      if (mode === 'denied') return Response.json({ code: 'forbidden' }, { status: 403 });
      if (cursor !== null && cursor !== continuation) return Response.json({ code: 'invalid_cursor' }, { status: 400 });
      if (mode === 'publication' && kind === 'discussion' && cursor === null) return Response.json(publicationPage());
      const sparse = mode === 'sparse' && cursor === null;
      const ordered = kind === 'review' ? [review, secondReview] : [...discussions, older];
      if (url.searchParams.get('order') === 'oldest') ordered.reverse();
      const threads = sparse ? [] : kind === 'review' ? ordered : cursor ? ordered.slice(4) : ordered.slice(0, 4);
      const next = !cursor && (sparse || kind === 'discussion') ? continuation : null;
      return Response.json({ threads, next } satisfies AuthorPage);
    }) as typeof fetch;
    globalThis.fetch = fetcher;
    return () => {
      if (globalThis.fetch === fetcher) globalThis.fetch = original;
      release();
    };
  }
  return {
    prepare,
    reads,
    back: () => context!.router.history.back(),
    capture(value: PageStoryContext) {
      context = value;
      return () => {
        if (context === value) context = undefined;
      };
    },
    replaceReader() {
      context!.queryClient.setQueryData(sessionQueryKey, {
        state: 'signed-in',
        subject: participationAccountId,
        csrfToken: 'replacement-story-csrf',
      });
    },
  };
}

type Fixture = ReturnType<typeof fixture>;
const load =
  (mode: Mode, route = path) =>
  () => ({ source: fixture(mode), route });
const meta = {
  title: 'Creator Center/Replies to my writing',
  id: 'creator-center-replies-to-my-writing',
  parameters: { layout: 'fullscreen' },
  loaders: [load('ordinary')],
  render: (_, { loaded }) => {
    const source = loaded.source as Fixture;
    return (
      <PageStory
        path={loaded.route}
        visitor="Signed In"
        credentialMode="session"
        accountId={accountId}
        prepareFixture={source.prepare}
        onReady={source.capture}
      />
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function creator(canvasElement: HTMLElement) {
  const main = await within(canvasElement).findByRole('main');
  const page = within(main);
  await expect(await page.findByRole('heading', { level: 1, name: m.rwcreatorreply_title() })).toBeVisible();
  await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  return page;
}

type Page = Awaited<ReturnType<typeof creator>>;
function choice(page: Page, label: string) {
  const name = (text: string) => text.startsWith(label);
  return page.queryByRole('button', { name }) ?? page.getByRole('link', { name });
}

async function destination(page: Page, thread: { id: string; title: string | null }) {
  const link = await page.findByRole('link', { name: thread.title! });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('data-content-item-link', thread.id);
  await expect(link).toHaveAttribute('href', threadLocation(getLocale(), thread));
  return link;
}

async function replyDestination(page: Page, thread: typeof answered | typeof review) {
  const { kind, value } = thread.conversationActivity.count;
  const count = new Intl.NumberFormat(getLocale()).format(value);
  const name = m.rwreplies_count({ count: kind === 'exact' ? count : m.rw_insights_at_least({ count }) });
  const link = await page.findByRole('link', { name });
  await expect(link).toBeVisible();
  await expect(link).toHaveAccessibleDescription(thread.title!);
  await expect(link).toHaveAttribute('data-history-return-key', 'replies-' + thread.id);
  await expect(link).toHaveAttribute('href', threadCommentsHref(threadLocation(getLocale(), thread)));
  return link;
}

export const Discussions: Story = {
  play: async ({ canvasElement, loaded }) => {
    const page = await creator(canvasElement);
    for (const thread of discussions) await destination(page, thread);
    await replyDestination(page, answered);
    await expect((loaded.source as Fixture).reads).toEqual([{ kind: 'discussion', cursor: null }]);
  },
};

export const Reviews: Story = {
  loaders: [load('ordinary', reviews)],
  play: async ({ canvasElement }) => {
    const page = await creator(canvasElement);
    await destination(page, review);
    await replyDestination(page, review);
    await expect(page.queryByText(first.title)).toBeNull();
  },
};

export const FilterThisPage: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const page = await creator(canvasElement);
    await destination(page, first);
    const positive = choice(page, m.rwreplies_with());
    positive.focus();
    await userEvent.keyboard('{Enter}');
    await expect(positive).toHaveFocus();
    await destination(page, first);
    await expect(page.queryByText(zero.title)).toBeNull();
    await expect(page.queryByText(missing.title)).toBeNull();
    await expect(page.queryByText(withheld.title)).toBeNull();
    await userEvent.click(choice(page, m.rwreplies_zero()));
    await destination(page, zero);
    await expect(page.queryByText(first.title)).toBeNull();
    await expect(page.queryByText(missing.title)).toBeNull();
    await expect(page.queryByText(withheld.title)).toBeNull();
    await userEvent.click(choice(page, m.rwreplies_unknown()));
    await destination(page, missing);
    await destination(page, withheld);
    await expect(page.queryByText(first.title)).toBeNull();
    await expect(page.queryByText(zero.title)).toBeNull();
    await expect((loaded.source as Fixture).reads).toEqual([{ kind: 'discussion', cursor: null }]);
  },
};

export const PublicationWindows: Story = {
  tags: ['!dev', 'interaction'],
  loaders: [load('publication')],
  play: async ({ canvasElement, loaded }) => {
    const page = await creator(canvasElement);
    const source = loaded.source as Fixture;
    const date = await page.findByRole('combobox', { name: m.rwcreatedate_filter() });
    const locale = getLocale();
    const openings = [today, first, zero, missing, withheld, older];
    async function visible(...expected: typeof openings) {
      const anchors = page.queryAllByRole('link');
      const links = anchors
        .filter((link) => link.matches('a[data-content-item-link]'))
        .map((link) => link.getAttribute('href'));
      const replies = anchors
        .filter((link) => !link.matches('a[data-content-item-link]'))
        .map((link) => link.getAttribute('href'))
        .filter((href) => href?.startsWith('/' + locale + '/threads/'));
      await expect(links.sort()).toEqual(expected.map((row) => threadLocation(locale, row)).sort());
      await expect(replies).toEqual(
        expected.includes(first) ? [threadCommentsHref(threadLocation(locale, first))] : [],
      );
      await expect(source.reads).toEqual([{ kind: 'discussion', cursor: null }]);
    }

    await expect(date).toHaveValue('all');
    await visible(...openings);
    await userEvent.selectOptions(date, 'current7');
    await expect(date).toHaveFocus();
    await visible(first);
    await userEvent.selectOptions(date, 'previous7');
    await visible(zero);
    await userEvent.selectOptions(date, 'previous28');
    await visible(withheld);
    await userEvent.selectOptions(date, 'undated');
    await visible(older);
    await expect(page.getByText(m.rwreplies_unconfirmed())).toBeVisible();
    await userEvent.selectOptions(date, 'current28');
    await visible(first, zero, missing);
    await userEvent.click(choice(page, m.rwreplies_with()));
    await visible(first);
    await userEvent.click(choice(page, m.rwreplies_zero()));
    await visible(zero);
    await userEvent.click(choice(page, m.rwreplies_unknown()));
    await visible(missing);
    await expect(date).toHaveValue('current28');
    await userEvent.click(choice(page, m.rwreplies_all()));
    await visible(first, zero, missing);
    await userEvent.selectOptions(date, 'all');
    await visible(...openings);
  },
};

export const ReadReplies: Story = {
  tags: ['!dev', 'interaction'],
  loaders: [load('publication')],
  play: async ({ canvasElement, loaded }) => {
    const page = await creator(canvasElement);
    const source = loaded.source as Fixture;
    const date = { name: m.rwcreatedate_filter() };
    await userEvent.selectOptions(await page.findByRole('combobox', date), 'current28');
    await userEvent.click(choice(page, m.rwreplies_with()));
    const title = await destination(page, first);
    const replies = await replyDestination(page, answered);
    title.focus();
    await userEvent.tab();
    await expect(replies).toHaveFocus();
    await expect(source.reads).toEqual([{ kind: 'discussion', cursor: null }]);
    await userEvent.keyboard('{Enter}');
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: first.title })).toBeVisible();
    const posts = await canvas.findByRole('region', { name: m.thread_posts_heading() });
    await waitFor(() => expect(posts).toContainElement(canvasElement.ownerDocument.activeElement));
    source.back();
    await canvas.findByRole('heading', { level: 1, name: m.rwcreatorreply_title() });
    const returned = await creator(canvasElement);
    const shortcut = await replyDestination(returned, answered);
    await waitFor(() => expect(shortcut).toHaveFocus());
    await expect(returned.getByRole('combobox', date)).toHaveValue('current28');
    await expect(choice(returned, m.rwreplies_with())).toHaveAttribute('aria-pressed', 'true');
    await destination(returned, first);
  },
};

export const ContinueAndSwitchKind: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const page = await creator(canvasElement);
    await destination(page, first);
    await userEvent.click(page.getByRole('link', { name: m.threads_next_page() }));
    await destination(page, older);
    await expect(page.queryByText(first.title)).toBeNull();
    choice(page, m.rwcreatorreply_reviews()).focus();
    await userEvent.keyboard('{Enter}');
    await destination(page, review);
    await expect(page.queryByText(older.title)).toBeNull();
    await userEvent.click(choice(page, m.rwcreatorreply_discussions()));
    const discussion = await destination(page, first);
    await expect((loaded.source as Fixture).reads).toEqual([
      { kind: 'discussion', cursor: null },
      { kind: 'discussion', cursor: continuation },
      { kind: 'review', cursor: null },
      { kind: 'discussion', cursor: null },
    ]);
    discussion.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await within(canvasElement).findByRole('heading', { level: 1, name: first.title })).toBeVisible();
  },
};

export const SparseReviews: Story = {
  loaders: [load('sparse', reviews)],
};

export const SparseReviewsRecovery: Story = {
  ...SparseReviews,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const page = await creator(canvasElement);
    const next = await page.findByRole('link', { name: m.threads_next_page() });
    await expect(page.queryByText(review.title!)).toBeNull();
    await expect((loaded.source as Fixture).reads).toEqual([{ kind: 'review', cursor: null }]);
    await userEvent.click(next);
    await destination(page, review);
    await expect((loaded.source as Fixture).reads).toEqual([
      { kind: 'review', cursor: null },
      { kind: 'review', cursor: continuation },
    ]);
  },
};

export const Expired: Story = {
  loaders: [load('ordinary', reviews + '&cursor=expired')],
};

export const ExpiredRecovery: Story = {
  ...Expired,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const page = await creator(canvasElement);
    const restart = await page.findByRole('link', { name: m.board_directory_restart() });
    await expect(page.queryByText(review.title!)).toBeNull();
    await userEvent.click(restart);
    await destination(page, review);
    await expect((loaded.source as Fixture).reads).toEqual([
      { kind: 'review', cursor: 'expired' },
      { kind: 'review', cursor: null },
    ]);
  },
};

export const Denied: Story = {
  loaders: [load('denied')],
  play: async ({ canvasElement, loaded }) => {
    const page = await creator(canvasElement);
    await expect(await page.findByRole('alert')).toBeVisible();
    await expect(page.queryByText(first.title)).toBeNull();
    await expect((loaded.source as Fixture).reads).toEqual([{ kind: 'discussion', cursor: null }]);
  },
};

export const ReaderReplacement: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const page = await creator(canvasElement);
    await destination(page, first);
    const source = loaded.source as Fixture;
    source.replaceReader();
    const restart = await within(canvasElement).findByRole('link', { name: m.board_directory_restart() });
    await expect(restart.getAttribute('href')).not.toContain('cursor=');
    await expect(within(canvasElement).queryByRole('button', { name: m.rwreplies_with() })).toBeNull();
    await waitFor(() => {
      for (const thread of discussions) expect(within(canvasElement).queryByText(thread.title)).toBeNull();
    });
    await expect(source.reads).toEqual([{ kind: 'discussion', cursor: null }]);
  },
};
