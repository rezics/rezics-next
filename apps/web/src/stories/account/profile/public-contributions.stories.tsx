import { visitedPageName } from '../../support/visited-page-name';
import { collectionItemCount } from '../../../shell/collection-item-count';
import { ReadingVisit, interruptReading, admittedReading, restoreReading } from './reading-visit';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { PublicProfilePage } from '../../../accounts/public-profile/page';
import { storyAccountProfileBinding } from './public-profile-binding';
import { isRecord } from '../../../features/pages/shared';
import { subjectPageMessages, viewTabLabels } from '../../../features/pages/route-support';
import { subjectTabs } from '../../../features/pages/views';
import recording from '../../../kernel/recorded/agent-page-reader.json';
import threadPosts from '../../../kernel/recorded/thread-posts.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { threadHref } from '../../../threads/thread-href';
import { PageStory, PatternStory, type PageStoryContext } from '../../page';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { installProfileAccessFixture, profileReviewer } from './profile-access-fixture';
import {
  activityReturnCursor,
  activityReturnFirstTitle,
  activityReturnPost,
  activityReturnProfile,
  currentActivityReturnFixture,
  installActivityReturnFixture,
} from './activity-return-fixture';
import {
  clippedContributionPage,
  contributionPage,
  contributionLongTitle,
  largeProfileCollections,
  largeCollectionPageSize,
  profilePage,
  type ContributionView,
} from './fixtures';

function Example({
  mode = 'recorded',
  view,
}: {
  mode?:
    | 'recorded'
    | 'fallbacks'
    | 'discussion'
    | 'clipped'
    | 'clipped-discussion'
    | 'empty'
    | 'missing'
    | 'denied'
    | 'unavailable'
    | 'expired'
    | 'continued';
  view?: ContributionView;
}) {
  const page = mode === 'clipped' || mode === 'clipped-discussion' ? clippedContributionPage() : contributionPage(view);
  for (const result of Object.values(page.reads)) {
    if (!isRecord(result.body)) continue;
    const { posts, threads, collections } = result.body;
    if (['empty', 'missing', 'denied', 'unavailable', 'expired', 'continued'].includes(mode)) {
      const field = Array.isArray(posts)
        ? 'posts'
        : Array.isArray(threads)
          ? 'threads'
          : Array.isArray(collections)
            ? 'collections'
            : null;
      if (field) {
        if (mode === 'missing') result.body = {};
        else if (mode === 'denied' || mode === 'unavailable' || mode === 'expired') {
          result.status = mode === 'denied' ? 403 : mode === 'expired' ? 400 : 503;
          result.body = {};
        } else {
          result.body[field] = [];
          result.body.next = mode === 'continued' ? 'signed+/=next' : null;
        }
      }
    }
    if (mode === 'fallbacks') {
      if (Array.isArray(posts) && isRecord(posts[0]) && isRecord(posts[0].thread)) posts[0].thread.title = '';
      if (Array.isArray(threads)) {
        if (isRecord(threads[0])) threads[0].title = '';
        if (isRecord(threads[1])) threads[1].title = null;
      }
      if (Array.isArray(collections) && isRecord(collections[0])) collections[0].title = '';
    }
    if (mode === 'discussion') {
      // Reuse supplied native documents, keeping account item IDs, order and dates.
      if (Array.isArray(posts)) {
        if (isRecord(posts[0])) posts[0].body = threadPosts.posts[1]!.body;
        if (isRecord(posts[1])) posts[1].body = threadPosts.posts[2]!.body;
      }
      if (Array.isArray(threads)) {
        for (const thread of threads) if (isRecord(thread)) thread.kind = 'discussion';
        if (isRecord(threads[0]) && isRecord(threads[0].firstPost))
          threads[0].firstPost.body = threadPosts.posts[1]!.body;
        if (isRecord(threads[1]) && isRecord(threads[1].firstPost))
          threads[1].firstPost.body = threadPosts.posts[2]!.body;
      }
    }
    if (mode === 'clipped-discussion' && Array.isArray(threads))
      for (const thread of threads) if (isRecord(thread)) thread.kind = 'discussion';
  }
  if (mode === 'discussion' || mode === 'clipped-discussion') {
    for (const node of page.document.content) if (node.type === 'AccountThreads') node.props.threadKind = 'discussion';
  }
  const locale = getLocale();
  return (
    <PatternStory visitor="Signed Out" path={`/@${page.account!.handle}`}>
      <AppShell>
        <PublicProfilePage
          profile={storyAccountProfileBinding}
          page={page}
          locale={locale}
          messages={subjectPageMessages()}
          tabs={subjectTabs(page)}
          tabLabels={viewTabLabels()}
          base={`/${locale}/@${page.account!.handle}`}
          publicRealms
          renderJsonLd={false}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Account/Profile/Public Profile Contributions',
  id: 'pages-account-public-profile-contributions',
  component: Example,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

function contributionRows(canvasElement: HTMLElement, slot: string) {
  const list = canvasElement.querySelector<HTMLElement>(`[data-slot="${slot}-items"]`);
  if (!list) throw new Error(`Missing public contribution list: ${slot}`);
  return Array.from(list.children, (row) => {
    if (!(row instanceof HTMLLIElement)) throw new Error('Expected a contribution list item');
    return row;
  });
}

async function titleDestination(row: HTMLElement, title: string, href: string, primaryName = title) {
  const view = within(row);
  const heading = view.getByRole('heading', { level: 3, name: title });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveAttribute('data-content-item-slot', 'title');
  await expect(view.getAllByRole('heading', { level: 3 })).toHaveLength(1);
  const primary = await view.findByRole('link', { name: primaryName });
  await expect(primary).toHaveAttribute('href', href);
  if (primaryName === title) await expect(primary).toHaveAttribute('aria-labelledby', heading.id);
  await expect(primary.querySelector('a, button')).toBeNull();
  return primary;
}

async function postDestinations(
  row: HTMLElement,
  post: { id: string; threadId: string; thread: { title: string | null } },
  threadTitle = post.thread.title,
) {
  const title = threadTitle || m.threads_untitled();
  const thread = `/${encodeURIComponent(getLocale())}${threadHref({ id: post.threadId, title: threadTitle })}`;
  const postId = encodeURIComponent(post.id);
  const primary = await titleDestination(
    row,
    title,
    `${thread}?post=${postId}#post-${postId}`,
    m.profile_contribution_open_post({ title }),
  );
  const conversation = within(row).getByRole('link', {
    name: m.profile_contribution_open_thread({ title }),
  });
  await expect(within(row).getByText(m.rwprofileedits_read_reply())).toBeVisible();
  await expect(conversation).toHaveTextContent(m.board_feed_open_thread());
  await expect(conversation).toHaveAttribute('href', thread);
  return { primary, conversation };
}

async function contributionsReady(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('heading', { level: 1, name: 'Mira Okabe' });
  await expect(canvas.getAllByRole('main')).toHaveLength(1);
}

let activityReturnPage: PageStoryContext | undefined;

function captureActivityReturnPage(page: PageStoryContext) {
  activityReturnPage = page;
  return () => {
    if (activityReturnPage === page) activityReturnPage = undefined;
  };
}

const activityQuery = 'from=reading%2Bgroup&tag=one&tag=two';
const activityFragment = '#account-posts';

function installSparseWindow() {
  return installActivityReturnFixture('sparse');
}

function routedActivityReturn(initial: 'populated' | 'sparse' = 'populated') {
  return (
    <PageStory
      visitor="Signed Out"
      path={`/@${activityReturnProfile.handle}/posts?${activityQuery}${activityFragment}`}
      prepareFixture={initial === 'sparse' ? installSparseWindow : installActivityReturnFixture}
      onReady={captureActivityReturnPage}
    />
  );
}

type ActivityInteraction = Parameters<NonNullable<Story['play']>>[0];

async function openLaterActivity(
  { canvasElement, userEvent }: ActivityInteraction,
  initial: 'populated' | 'sparse' | 'oldest' = 'populated',
) {
  const canvas = within(canvasElement);
  const heading = () => canvas.findByRole('heading', { name: m.subject_posts(), level: 1 });
  const posts = async () => {
    await heading();
    return canvas.findByRole('region', { name: m.subject_posts() });
  };
  const postName = m.profile_contribution_open_post({ title: activityReturnPost.title });
  const threadName = m.profile_contribution_open_thread({ title: activityReturnPost.title });
  const exact = async () => within(await posts()).findByRole('link', { name: postName });
  const conversation = async () => within(await posts()).findByRole('link', { name: threadName });
  const first = within(await posts());
  if (initial !== 'sparse') {
    await expect(
      await first.findByRole('link', {
        name: m.profile_contribution_open_post({ title: activityReturnFirstTitle || m.threads_untitled() }),
      }),
    ).toBeVisible();
  }
  if (initial === 'oldest') {
    const order = first.getByRole('link', { name: m.library_sort_oldest() });
    order.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(async () =>
      expect(within(await posts()).getByRole('link', { name: m.library_sort_oldest() })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
  }
  const cursor = initial === 'oldest' ? 'oldest/next' : activityReturnCursor;
  const laterHref = `/${getLocale()}/@${activityReturnProfile.handle}/posts?${activityQuery}${initial === 'oldest' ? '&order=oldest' : ''}&cursor=${encodeURIComponent(cursor)}${activityFragment}`;
  if (initial !== 'sparse') {
    const next = await within(await posts()).findByRole('link', { name: visitedPageName('next') });
    await expect(next).toHaveAttribute('href', laterHref);
    await userEvent.click(next);
  }
  await canvas.findByRole('link', { name: postName }, { timeout: 7000 });
  if (!activityReturnPage) throw new Error('Missing routed profile Activity preview');
  const { router } = activityReturnPage;
  const origin = router.history.location;
  expect(origin.href).toBe(laterHref);
  expect(new URL(origin.href, 'https://rezics.invalid').searchParams.get('cursor')).toBe(cursor);
  await waitFor(() => expect(router.state.resolvedLocation?.state.__TSR_key).toBe(origin.state.__TSR_key));

  const document = canvasElement.ownerDocument;
  const leave = async (link: HTMLElement) => {
    await expect(link).toHaveFocus();
    const href = link.getAttribute('href');
    if (!href) throw new Error('The focused contribution must have a public destination');
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { name: activityReturnPost.title, level: 1 })).toBeVisible();
    expect(router.state.location.publicHref).toBe(href);
    return new URL(href, 'https://rezics.invalid');
  };
  const back = () => document.defaultView!.history.back();
  const checkOrigin = () => {
    expect(router.history.location.href).toBe(origin.href);
    expect(router.history.location.state.__TSR_key).toBe(origin.state.__TSR_key);
  };
  const currentPosts = await posts();
  currentPosts.focus();
  await userEvent.tab();
  await expect(within(currentPosts).getByRole('link', { name: m.library_sort_newest() })).toHaveFocus();
  await userEvent.tab();
  await expect(within(currentPosts).getByRole('link', { name: m.library_sort_oldest() })).toHaveFocus();
  await userEvent.tab();
  await expect(
    within(currentPosts).getByRole('link', { name: m.profile_contribution_actions_sign_in() }),
  ).toHaveFocus();
  await userEvent.tab();
  const destination = await leave(await exact());
  expect(destination.searchParams.get('post')).toBe(activityReturnPost.id);
  expect(destination.hash).toBe(`#post-${activityReturnPost.id}`);
  await waitFor(() =>
    expect(document.getElementById(`post-${activityReturnPost.id}`)).toHaveTextContent(activityReturnPost.text),
  );

  return { back, canvas, checkOrigin, conversation, exact, heading, leave, postName, posts };
}

export const RoutedActivityBack: Story = {
  name: 'Return from the exact Post or Thread',
  tags: ['interaction'],
  render: () => routedActivityReturn(),
  play: async (context) => {
    const { back, checkOrigin, conversation, exact, leave } = await openLaterActivity(context);
    back();
    const returnedPost = await exact();
    await waitFor(() => expect(returnedPost).toHaveFocus());
    checkOrigin();
    await context.userEvent.tab();
    const thread = await leave(await conversation());
    expect(thread.searchParams.has('post')).toBe(false);
    expect(thread.hash).toBe('');
    back();
    const returnedThread = await conversation();
    await waitFor(() => expect(returnedThread).toHaveFocus());
    checkOrigin();
  },
};

export const RoutedSparseReplies: Story = {
  name: 'Skip an empty page and return to the exact reply',
  tags: ['interaction'],
  render: () => routedActivityReturn('sparse'),
  play: async (context) => {
    const { back, checkOrigin, exact, posts } = await openLaterActivity(context, 'sparse');
    back();
    const returned = await exact();
    await waitFor(() => expect(returned).toHaveFocus());
    checkOrigin();
    const region = within(await posts());
    await expect(region.queryByText(m.home_feed_sparse())).toBeNull();
    await expect(region.queryByRole('link', { name: visitedPageName('previous') })).toBeNull();
  },
};

export const RoutedActivityBackAfterWithdrawal: Story = {
  name: 'Find older replies and return after withdrawal',
  tags: ['interaction'],
  render: () => routedActivityReturn(),
  play: async (context) => {
    const { back, checkOrigin, postName, posts } = await openLaterActivity(context, 'oldest');
    currentActivityReturnFixture().withdraw();
    back();
    const list = within(await posts());
    const recovery = await list.findByText(m.profile_contribution_return_recovered());
    await waitFor(() => expect(recovery).toHaveFocus());
    await expect(recovery).toBeVisible();
    await expect(list.queryByRole('link', { name: postName })).not.toBeInTheDocument();
    await expect(list.getAllByRole('listitem')).toHaveLength(1);
    checkOrigin();
  },
};

export const RoutedActivityBackKeepsDeliberateFocus: Story = {
  name: 'Keep deliberate focus while returning',
  tags: ['interaction'],
  render: () => routedActivityReturn(),
  play: async (context) => {
    const { back, canvas, checkOrigin, exact, heading } = await openLaterActivity(context);
    const hold = currentActivityReturnFixture().holdLaterWindow();
    const skip = canvas.getByRole('link', { name: m.shell_skip_to_content() });
    try {
      back();
      await hold.started;
      skip.focus();
      await expect(skip).toHaveFocus();
    } finally {
      hold.release();
    }
    await heading();
    await expect(await exact()).not.toHaveFocus();
    await expect(skip).toHaveFocus();
    checkOrigin();
  },
};

export const RecordedContributions: Story = {
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    const locale = getLocale();
    const prefix = `/${encodeURIComponent(locale)}`;
    const posts = contributionRows(canvasElement, 'account-posts');
    await expect(posts).toHaveLength(recording.reads.r11.body.posts.length);
    for (const [index, post] of recording.reads.r11.body.posts.entries()) {
      const row = posts[index]!;
      const { primary, conversation } = await postDestinations(row, post);
      await expect(row.querySelector('[data-profile-context], [data-feed-parent-context]')).toBeNull();
      await expect(row.querySelector('[data-content-item-slot="preview"]')).not.toHaveTextContent(
        post.thread.title || m.threads_untitled(),
      );
      await expect(row.querySelector('time')).toHaveAttribute('datetime', post.createdAt);
      await expect(row.querySelector('time')).toHaveAttribute('title');
      await expect(row.querySelector('[data-content-item-slot="preview"] [data-slot="excerpt"]')).toHaveTextContent(
        post.body.doc.content[0]!.content[0]!.text,
      );
      await expect(within(row).queryByRole('link', { name: 'Mira Okabe' })).toBeNull();
      if (index === 0) {
        primary.focus();
        const openPost = fn((event: Event) => event.preventDefault());
        primary.addEventListener('click', openPost, { once: true });
        await userEvent.keyboard('{Enter}');
        await expect(openPost).toHaveBeenCalledOnce();
        await userEvent.tab();
        await expect(conversation).toHaveFocus();
        const openConversation = fn((event: Event) => event.preventDefault());
        conversation.addEventListener('click', openConversation, { once: true });
        await userEvent.keyboard('{Enter}');
        await expect(openConversation).toHaveBeenCalledOnce();
      }
    }
    const reviews = contributionRows(canvasElement, 'account-reviews');
    await expect(reviews).toHaveLength(recording.reads.r12.body.threads.length);
    await expect(within(canvasElement).getByRole('heading', { level: 2, name: m.subject_reviews() })).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="account-threads"]')).toBeNull();
    for (const [index, thread] of recording.reads.r12.body.threads.entries()) {
      const row = reviews[index]!;
      await expect(within(row).getByText(m.rwprofileedits_read_review())).toBeVisible();
      await titleDestination(row, thread.title, `${prefix}${threadHref(thread)}`);
      await expect(row.querySelector('time')).toHaveAttribute('datetime', thread.firstPost.createdAt);
      await expect(row.querySelector('[data-content-item-slot="preview"] [data-slot="excerpt"]')).toHaveTextContent(
        thread.firstPost.body.doc.content[0]!.content[0]!.text,
      );
    }
    const collections = contributionRows(canvasElement, 'account-collections');
    await expect(collections).toHaveLength(recording.reads.r13.body.collections.length);
    for (const [index, collection] of recording.reads.r13.body.collections.entries()) {
      const row = collections[index]!;
      await titleDestination(row, collection.title, `${prefix}/collections/${encodeURIComponent(collection.id)}`);
      await expect(within(row).getAllByRole('link')).toHaveLength(1);
      await expect(row.querySelector('[data-content-item-slot="metadata"]')).toHaveTextContent(
        collectionItemCount(collection.memberCount),
      );
      if (collection.description)
        await expect(row.querySelector('[data-content-item-slot="preview"]')).toHaveTextContent(collection.description);
      else await expect(row.querySelector('[data-content-item-slot="preview"]')).toBeNull();
    }
  },
};

export const TitleFallbacksAndWithheldCollections: Story = {
  args: { mode: 'fallbacks' },
  parameters: { admitted: [] },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    const prefix = `/${encodeURIComponent(getLocale())}`;
    const posts = contributionRows(canvasElement, 'account-posts');
    // Both a supplied empty title and the recording's null title retain the canonical fallback slug.
    await postDestinations(posts[0]!, recording.reads.r11.body.posts[0]!, '');
    await postDestinations(posts[2]!, recording.reads.r11.body.posts[2]!);
    const reviews = contributionRows(canvasElement, 'account-reviews');
    for (const [index, thread] of recording.reads.r12.body.threads.entries())
      await titleDestination(reviews[index]!, m.threads_untitled(), `${prefix}/threads/${thread.id}/thread`);
    const collections = contributionRows(canvasElement, 'account-collections');
    await expect(collections).toHaveLength(recording.reads.r13.body.collections.length);
    for (const [index, collection] of recording.reads.r13.body.collections.entries()) {
      const row = collections[index]!;
      const view = within(row);
      const heading = view.getByRole('heading', {
        level: 3,
        name: index === 0 ? m.subject_value_unlabelled() : collection.title,
      });
      await expect(heading).toBeVisible();
      await expect(heading).toHaveAttribute('data-content-item-slot', 'title');
      await expect(view.queryByRole('link')).toBeNull();
      await expect(row.querySelector('a, [role="link"], [aria-hidden="true"]')).toBeNull();
      await expect(row.querySelector('[data-content-item-slot="metadata"]')).toHaveTextContent(
        collectionItemCount(collection.memberCount),
      );
      if (collection.description)
        await expect(row.querySelector('[data-content-item-slot="preview"]')).toHaveTextContent(collection.description);
    }
  },
};

export const LinkedCollectionFallback: Story = {
  args: { mode: 'fallbacks' },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    const [row] = contributionRows(canvasElement, 'account-collections');
    await titleDestination(
      row!,
      m.subject_value_unlabelled(),
      `/${encodeURIComponent(getLocale())}/collections/${recording.reads.r13.body.collections[0]!.id}`,
    );
    await expect(within(row!).getAllByRole('link')).toHaveLength(1);
  },
};

export const DiscussionAndIndependentExcerpts: Story = {
  args: { mode: 'discussion' },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    await expect(within(canvasElement).getByRole('heading', { level: 2, name: m.subject_discussion() })).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="account-reviews"]')).toBeNull();
    for (const slot of ['account-posts', 'account-threads']) {
      const rows = contributionRows(canvasElement, slot);
      const row = rows[0]!;
      const thread = recording.reads.r12.body.threads[0]!;
      const post = slot === 'account-posts' ? await postDestinations(row, recording.reads.r11.body.posts[0]!) : null;
      const primary =
        post?.primary ?? (await titleDestination(row, thread.title, `/${getLocale()}${threadHref(thread)}`));
      if (!post) await expect(within(row).getByText(m.rwprofileedits_read_discussion())).toBeVisible();
      const excerpt = row.querySelector<HTMLElement>('[data-content-item-slot="preview"] [data-slot="excerpt"]')!;
      const link = within(excerpt).getByRole('link', { name: 'The asteroid' });
      await expect(link).toHaveAttribute('href', 'https://example.com/b612');
      await expect(getComputedStyle(link).position).toBe('relative');
      await expect(Number(getComputedStyle(link).zIndex)).toBeGreaterThan(0);
      await expect(excerpt.closest('[data-slot="list-row-control"]')).toBeNull();
      await expect(primary.contains(link)).toBe(false);
      primary.focus();
      await userEvent.tab();
      await expect(link).toHaveFocus();
      const openReference = fn((event: Event) => event.preventDefault());
      link.addEventListener('click', openReference, { once: true });
      await userEvent.click(link);
      await expect(openReference).toHaveBeenCalledOnce();

      const spoilerRow = rows[1]!;
      const reveal = within(spoilerRow).getByRole('button', { name: m.thread_reveal_spoiler() });
      await expect(reveal.closest('[data-content-item-slot="preview"]')).toBeTruthy();
      await expect(reveal.closest('[data-slot="list-row-control"]')).toBeNull();
      await expectPointerTarget(reveal);
      await userEvent.click(reveal);
      await expect(contributionRows(canvasElement, slot)).toHaveLength(rows.length);
    }
  },
};

async function expectPointerTarget(button: HTMLElement) {
  button.scrollIntoView({ block: 'center', behavior: 'instant' });
  const box = button.getBoundingClientRect();
  const hit = button.ownerDocument.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  await expect(button.contains(hit)).toBe(true);
}

async function independentClippedExcerpts(canvasElement: HTMLElement, threadSlot: string) {
  await contributionsReady(canvasElement);
  for (const slot of ['account-posts', threadSlot]) {
    const rows = contributionRows(canvasElement, slot);
    const row = rows[0]!;
    const source = recording.reads.r12.body.threads[0]!;
    const post =
      slot === 'account-posts'
        ? await postDestinations(row, recording.reads.r11.body.posts[0]!, contributionLongTitle)
        : null;
    const primary =
      post?.primary ??
      (await titleDestination(
        row,
        contributionLongTitle,
        `/${getLocale()}${threadHref({ id: source.id, title: contributionLongTitle })}`,
      ));
    const excerpt = row.querySelector<HTMLElement>('[data-slot="excerpt"]')!;
    await expect(excerpt).toHaveClass('max-h-40', 'overflow-hidden');
    await expect(excerpt.scrollHeight).toBeGreaterThan(excerpt.clientHeight);
    await expect(excerpt.closest('[data-slot="list-row-control"]')).toBeNull();
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    const reference = within(excerpt).getByRole('link', { name: 'The asteroid' });
    await expect(getComputedStyle(reference).position).toBe('relative');
    await expect(Number(getComputedStyle(reference).zIndex)).toBeGreaterThan(0);
    await expect(primary.contains(reference)).toBe(false);
    primary.focus();
    await userEvent.tab();
    await expect(reference).toHaveFocus();
    const openReference = fn((event: Event) => event.preventDefault());
    reference.addEventListener('click', openReference);
    try {
      await userEvent.keyboard('{Enter}');
      await userEvent.pointer([
        { keys: '[TouchA>]', target: reference },
        { keys: '[/TouchA]', target: reference },
      ]);
      await expect(openReference).toHaveBeenCalledTimes(2);
    } finally {
      reference.removeEventListener('click', openReference);
    }
    // Hit-test the rendered paragraph, since clicking its DOM node would bypass the stretched anchor.
    const current = contributionRows(canvasElement, slot)[0]!;
    const paragraph = current.querySelector<HTMLElement>('[data-slot="excerpt"] p')!;
    paragraph.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = paragraph.getBoundingClientRect();
    const point = { x: box.left + Math.min(8, box.width / 2), y: box.top + Math.min(8, box.height / 2) };
    const target = document.elementFromPoint(point.x, point.y)!;
    const activePrimary = current.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]')!;
    await expect(activePrimary).toHaveAttribute('href', primary.getAttribute('href'));
    await expect(target.closest('a')).toBe(activePrimary);
    const openThread = fn((event: Event) => event.preventDefault());
    activePrimary.addEventListener('click', openThread);
    try {
      await userEvent.click(target);
      await userEvent.pointer([
        { keys: '[TouchA>]', target },
        { keys: '[/TouchA]', target },
      ]);
      await expect(openThread).toHaveBeenCalledTimes(2);
    } finally {
      activePrimary.removeEventListener('click', openThread);
    }
    const reveal = within(contributionRows(canvasElement, slot)[1]!).getByRole('button', {
      name: m.thread_reveal_spoiler(),
    });
    await expect(reveal.closest('[data-slot="list-row-control"]')).toBeNull();
    await expectPointerTarget(reveal);
    reveal.focus();
    await userEvent.keyboard(' ');
    await expect(within(contributionRows(canvasElement, slot)[1]!).getByText('The rose was unique')).toBeVisible();
  }
}

export const ClippedNativeControls: Story = {
  args: { mode: 'clipped' },
  play: async ({ canvasElement }) => independentClippedExcerpts(canvasElement, 'account-reviews'),
};

export const ClippedDiscussionControls: Story = {
  args: { mode: 'clipped-discussion' },
  play: async ({ canvasElement }) => independentClippedExcerpts(canvasElement, 'account-threads'),
};

export const DedicatedEmpty: Story = {
  args: { mode: 'empty', view: 'posts' },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    const section = canvasElement.querySelector<HTMLElement>('[data-slot="account-posts"]')!;
    await expect(within(section).getByText(m.agent_empty())).toBeVisible();
    await expect(section.querySelector('[data-slot="see-all"], [data-slot="continuation"]')).toBeNull();
  },
};

export const DedicatedMissing: Story = {
  args: { mode: 'missing', view: 'reviews' },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    const section = canvasElement.querySelector<HTMLElement>('[data-slot="account-reviews"]')!;
    await expect(section).toHaveAttribute('data-state', 'failed');
    await expect(within(section).getByRole('status')).toHaveTextContent(m.subject_section_failed());
    await expect(within(section).getByRole('link', { name: m.subject_section_retry() })).toHaveAttribute('href', '');
    await expect(within(section).queryByText(m.agent_empty())).toBeNull();
  },
};

export const DedicatedDenied: Story = {
  args: { mode: 'denied', view: 'collections' },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    const section = canvasElement.querySelector<HTMLElement>('[data-slot="account-collections"]')!;
    await expect(within(section).getByRole('status')).toHaveTextContent(m.public_account_denied());
    await expect(within(section).queryByRole('link')).toBeNull();
  },
};

export const DedicatedUnavailable: Story = {
  args: { mode: 'unavailable', view: 'posts' },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    const section = canvasElement.querySelector<HTMLElement>('[data-slot="account-posts"]')!;
    await expect(within(section).getByRole('alert')).toHaveTextContent(m.public_account_unavailable());
    const retry = within(section).getByText(m.public_account_retry(), { selector: 'a[href]', exact: true });
    await expect(retry).toBeVisible();
    await expect(retry).toHaveAttribute('href', '');
  },
};

export const DedicatedExpired: Story = {
  args: { mode: 'expired', view: 'reviews' },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    const section = canvasElement.querySelector<HTMLElement>('[data-slot="account-reviews"]')!;
    await expect(within(section).getByRole('status')).toHaveTextContent(m.public_account_cursor_expired());
    await expect(within(section).getByRole('link', { name: m.public_account_start_again() })).toHaveAttribute(
      'href',
      `/${encodeURIComponent(getLocale())}/@mira/reviews`,
    );
  },
};

export const DedicatedSparseContinuation: Story = {
  args: { mode: 'continued', view: 'collections' },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    await expect(contributionRows(canvasElement, 'account-collections')).toHaveLength(0);
    const section = canvasElement.querySelector<HTMLElement>('[data-slot="account-collections"]')!;
    await expect(await within(section).findByRole('link', { name: visitedPageName('next') })).toHaveAttribute(
      'href',
      '?cursor=signed%2B%2F%3Dnext',
    );
    await expect(within(section).queryByText(m.agent_empty())).toBeNull();
  },
};

export const WithheldCollectionContinuation: Story = {
  args: { mode: 'continued', view: 'collections' },
  parameters: { admitted: [] },
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    const section = canvasElement.querySelector<HTMLElement>('[data-slot="account-collections"]')!;
    await expect(within(section).queryByRole('link')).toBeNull();
    await expect(within(section).queryByText(m.agent_empty())).toBeNull();
  },
};

export const ConservativeReading: Story = { render: () => <ReadingVisit posts signedOut /> };
export const RecoveringReading: Story = { render: () => <ReadingVisit posts />, play: interruptReading };
export const RestoredReading: Story = {
  name: 'Restore the profile image and inspect its credit in Posts',
  tags: ['!dev', 'interaction'],
  render: () => <ReadingVisit posts />,
  play: restoreReading,
};
export const AdmittedReading: Story = { render: () => <ReadingVisit posts />, play: admittedReading };

function withdrawnCollections(member: boolean): Story {
  let visit: PageStoryContext;
  const reads = { named: false, continued: false };
  const cursor = largeProfileCollections(null)!.next!;
  const prepare = () => {
    reads.named = reads.continued = false;
    return installProfileAccessFixture('linked', { withdrawnCollections: reads });
  };
  return {
    render: () => (
      <PageStory
        visitor={member ? 'Signed In' : 'Signed Out'}
        {...(member ? { accountId: profileReviewer, credentialMode: 'session' as const } : {})}
        path={`/@mira/collections?from=reading%2Bgroup&cursor=${encodeURIComponent(cursor)}#main-content`}
        prepareFixture={prepare}
        onReady={(context) => {
          visit = context;
        }}
      />
    ),
    async play({ canvasElement }) {
      const main = await within(canvasElement).findByRole('main');
      const view = within(main);
      const notice = await view.findByText(m.public_account_view_unavailable());
      await expect(notice).toBeVisible();
      await expect(notice).toHaveAttribute('role', 'status');
      const heading = view.getByRole('heading', { name: 'Mira Okabe', level: 1 });
      await expect(heading).toHaveAccessibleDescription('@mira');
      const address = `/${getLocale()}/@mira?from=reading%2Bgroup&viewUnavailable=1#main-content`;
      await expect(visit.router.history.location.href).toBe(address);
      await expect(reads).toEqual({ named: true, continued: false });
      if (member) {
        await expect(await view.findByRole('button', { name: m.library_follow_publicly() })).toBeEnabled();
        await expect(view.queryByRole('link', { name: m.library_follow() })).toBeNull();
      } else {
        const follow = await view.findByRole('link', { name: m.library_follow() });
        await expect(follow).toHaveAttribute('href', '/auth/sign-in?return_to=' + encodeURIComponent(address));
        await expect(view.queryByRole('button', { name: m.library_follow_publicly() })).toBeNull();
      }
      await expect(
        main.querySelector(
          '[data-slot="account-collections"], a[href*="/collections"], [data-slot="account-management-links"]',
        ),
      ).toBeNull();
      await expect(view.queryByText(m.library_public_records())).toBeNull();
    },
  };
}

export const WithdrawnCollections: Story = {
  ...withdrawnCollections(false),
  name: 'Guest opens an old Collections link',
};
export const WithdrawnCollectionsAsMember: Story = {
  ...withdrawnCollections(true),
  name: 'Member opens an old Collections link',
};

function installLargeProfileCollectionsFixture(sparse = false) {
  const existingFetch = globalThis.fetch;
  const overview = profilePage();
  const collections = contributionPage('collections');
  const account = overview.account!;
  const first = largeProfileCollections(null)!;
  for (const read of Object.values(collections.reads)) {
    if (isRecord(read.body) && Array.isArray(read.body.collections))
      read.body = sparse ? { ...first, collections: [] } : first;
  }
  const recorded = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request((input instanceof Request ? input.clone() : input) as RequestInfo | URL, init);
    const url = new URL(request.url);
    if (url.origin === storyKernelOrigin && request.method === 'POST' && url.pathname === '/v1/pages:read') {
      const body = (await request.clone().json()) as { target?: { account?: string; view?: string } };
      if (body.target?.account === account.handle) {
        const view = body.target.view;
        if (view === 'collections' || view === undefined || view === 'overview')
          return Response.json({ ...(view === 'collections' ? collections : overview), account: account.id });
      }
    }
    if (
      url.origin === storyKernelOrigin &&
      request.method === 'GET' &&
      url.pathname === '/v1/accounts/' + account.id + '/collections'
    ) {
      const page = largeProfileCollections(url.searchParams.get('cursor'));
      if (
        page &&
        url.searchParams.get('limit') === String(first.collections.length) &&
        url.searchParams.get('view') === 'BASIC'
      )
        return Response.json(page);
      return Response.json({ code: 'invalid_cursor' }, { status: 400 });
    }
    return existingFetch(input, init);
  }) as typeof fetch;
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = existingFetch;
  };
}

let collectionsContext: PageStoryContext | undefined;

function captureCollectionsContext(context: PageStoryContext) {
  collectionsContext = context;
  return () => {
    if (collectionsContext === context) collectionsContext = undefined;
  };
}

function LargeProfileCollectionsPage({ onReady }: { onReady?: typeof captureCollectionsContext } = {}) {
  return (
    <PageStory
      visitor="Signed Out"
      path="/@mira/collections"
      prepareFixture={() => installLargeProfileCollectionsFixture()}
      {...(onReady ? { onReady } : {})}
    />
  );
}

export const SparseCollections: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed Out"
      path="/@mira/collections?keep=a%2fb&keep=b#main-content"
      prepareFixture={() => installLargeProfileCollectionsFixture(true)}
      onReady={captureCollectionsContext}
    />
  ),
  play: async ({ canvasElement }) => {
    const first = largeProfileCollections(null)!;
    const second = largeProfileCollections(first.next)!;
    await expect(
      await within(canvasElement).findByRole('heading', { name: second.collections[0]!.title }, { timeout: 7000 }),
    ).toBeVisible();
    await expect(within(canvasElement).queryByRole('link', { name: visitedPageName('previous') })).toBeNull();
    await expect(collectionsContext?.router.history.location.href).toContain(
      `?keep=a%2fb&keep=b&cursor=${encodeURIComponent(first.next!)}#main-content`,
    );
  },
};

export const LargeCollections: Story = {
  name: '257 public collections',
  parameters: {
    docs: {
      description: {
        story:
          'Synthetic collection cards for a prolific curator. Next and Previous request replacing windows through the public profile route.',
      },
    },
  },
  render: () => <LargeProfileCollectionsPage />,
  play: async ({ canvasElement }) => {
    await contributionsReady(canvasElement);
    await expect(contributionRows(canvasElement, 'account-collections')).toHaveLength(largeCollectionPageSize);
  },
};

export const LargeCollectionsPagination: Story = {
  tags: ['!dev'],
  render: () => <LargeProfileCollectionsPage onReady={captureCollectionsContext} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const first = largeProfileCollections(null)!;
    const second = largeProfileCollections(first.next)!;
    const initialTitle = first.collections[0]!.title;
    const secondTitle = second.collections[0]!.title;
    const nextName = visitedPageName('next');
    const previousName = visitedPageName('previous');
    const section = () => within(canvasElement.querySelector<HTMLElement>('[data-slot="account-collections"]')!);
    const next = async () => {
      const link = await section().findByRole('link', { name: nextName });
      await waitFor(() => expect(link).not.toHaveAttribute('aria-disabled', 'true'));
      return link;
    };
    const useKeyboard = async (link: HTMLElement) => {
      link.focus();
      await userEvent.keyboard('{Enter}');
    };
    await view.findByRole('heading', { name: initialTitle });
    const firstNext = await next();
    const { router, queryClient } = collectionsContext!;
    const currentCursor = () =>
      new URL(router.state.location.publicHref, 'https://rezics.invalid').searchParams.get('cursor');
    const collectionHeading = () => section().getByRole('heading', { level: 2, name: m.subject_collections() });
    await expect(currentCursor()).toBeNull();
    await expect(firstNext).toHaveAttribute('href', `?cursor=${encodeURIComponent(first.next!)}`);
    await expect(section().queryByRole('link', { name: previousName })).toBeNull();
    await expect(contributionRows(canvasElement, 'account-collections')).toHaveLength(largeCollectionPageSize);
    await useKeyboard(firstNext);
    await view.findByRole('heading', { name: secondTitle });
    await expect(currentCursor()).toBe(first.next);
    await expect(view.queryByRole('heading', { name: initialTitle })).toBeNull();
    await expect(contributionRows(canvasElement, 'account-collections')).toHaveLength(largeCollectionPageSize);
    await waitFor(() => expect(collectionHeading()).toHaveFocus());
    const previous = await section().findByRole('link', { name: previousName });
    await expect(previous).toHaveAttribute('href', '?');
    await useKeyboard(previous);
    await view.findByRole('heading', { name: initialTitle });
    await expect(currentCursor()).toBeNull();
    await expect(view.queryByRole('heading', { name: secondTitle })).toBeNull();
    await waitFor(() => expect(collectionHeading()).toHaveFocus());

    await useKeyboard(await next());
    await view.findByRole('heading', { name: secondTitle });
    await section().findByRole('link', { name: previousName });
    const exposureKey = ['exposure', 'anonymous'];
    const exposure = queryClient.getQueryData<{ state: 'ready'; admitted: string[] }>(exposureKey)!;
    await expect(exposure.admitted).toContain('collections');
    queryClient.setQueryData(exposureKey, {
      ...exposure,
      admitted: exposure.admitted.filter((group) => group !== 'collections'),
    });
    try {
      await waitFor(async () => {
        await expect(section().queryByRole('link', { name: nextName })).toBeNull();
        await expect(section().queryByRole('link', { name: previousName })).toBeNull();
      });
    } finally {
      queryClient.setQueryData(exposureKey, exposure);
    }
    await next();
    await expect(currentCursor()).toBe(first.next);
    await expect(section().queryByRole('link', { name: previousName })).toBeNull();
  },
};
