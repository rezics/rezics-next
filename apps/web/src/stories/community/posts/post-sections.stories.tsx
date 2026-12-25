import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useEffect, useState } from 'react';
import { fromMarkdown } from '@rezics/document';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { ThreadReadingHeader, ThreadReadingPost } from '../../../threads/thread-page-view';
import { ThreadReading, type ThreadReadingPage } from '../../../threads/thread-reading';
import { ExactRevisionView } from '../../../threads/exact-revision-view';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { threadLocation } from '../../../threads/thread-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { openPostDetails } from '../post-details-interaction';
import { sessionQuery } from '../../../session/query';
import { logHeading, sectionArticle } from '../post-section-article';
import accounts from '../../../kernel/recorded/accounts.json';
import recordedThread from '../../../kernel/recorded/thread.json';
import type { ExactRevisionState } from '../../../threads/exact-revision';
import type { PageAuthor } from '../../../identity/read';
import { Button } from '@rezics/ui/shadcn/button';

type State = 'ordinary' | 'overflow' | 'concealed' | 'no-headings' | 'unavailable';
const shortPost = 'The ferry left at six. By seven the only sign of it was a line of foam beyond the harbour wall.';
const hiddenTitle = 'The sender’s name';

function readingVisit(state: State) {
  const content =
    state === 'concealed'
      ? '## >!' + hiddenTitle + '!<\n\nThe handwriting was familiar. I held the envelope up to the light.'
      : state === 'no-headings'
        ? shortPost
        : state === 'overflow'
          ? Array.from(
              { length: 105 },
              (_, day) => '## Watch ' + (day + 1) + ' · ' + (day % 2 ? '夕暮れ' : 'الفجر') + '\n\n' + shortPost,
            ).join('\n\n')
          : sectionArticle;
  const thread = recordedThread.thread as ThreadReadingPage['thread'];
  if (thread.firstPost.availability !== 'available') throw new Error('The opening post must be readable');
  const post = { ...thread.firstPost, body: fromMarkdown(content, 'blocks') };
  const authors = Object.fromEntries((accounts.accounts as PageAuthor[]).map((author) => [author.id, author]));
  const page: ThreadReadingPage = {
    thread: { ...thread, firstPost: post },
    posts: { posts: [post], next: null, reactionsAsOf: null },
    authors,
    conversationActivity: { state: 'current', count: { kind: 'exact', value: 0 }, lastActivityAt: null },
    mentions: {},
    subjects: [],
    provenanceSubjects: [],
    verification: { sitekey: '', scriptUrl: '' },
    now: '2026-10-27T12:00:00.000Z',
  };
  const revision: ExactRevisionState = {
    state: 'ready',
    revision: post,
    thread: { id: thread.id, title: thread.title, differentHead: false },
    authors,
    mentions: {},
    documentMedia: { kind: 'ready', images: new Map() },
    now: page.now,
  };
  return { post, page, revision };
}

function PreparedSections({ state }: { state: State }) {
  const [supplied] = useState(() => readingVisit(state));
  const [exact, setExact] = useState(false);
  const [current, setCurrent] = useState(true);
  const locale = getLocale();
  const identity = { postId: supplied.post.id, revisionId: supplied.post.revisionId };
  const exactHref = exactRevisionHref(identity, locale);
  const returnHref = threadLocation(locale, supplied.page.thread, undefined, supplied.post.id);
  return (
    <main
      className="mx-auto min-w-0 max-w-6xl p-4 sm:p-8"
      onClick={(event) => {
        const link = (event.target as Element).closest('a');
        if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (link.getAttribute('href') === exactHref) {
          event.preventDefault();
          setExact(true);
        }
        if (link.getAttribute('href') === returnHref) {
          event.preventDefault();
          setExact(false);
        }
      }}
    >
      {exact ? (
        <ExactRevisionView identity={identity} page={supplied.revision} />
      ) : (
        <ThreadReading
          page={supplied.page}
          pageCurrent={current}
          Post={ThreadReadingPost}
          session="signed-out"
          personal={undefined}
          returnTo={returnHref}
          renderHeader={(title) => <ThreadReadingHeader title={title} page={supplied.page} />}
          onMutation={async () => {}}
          onPageRefresh={async () => supplied.page}
        />
      )}
      {state === 'unavailable' && (
        <Button type="button" className="mt-6" variant="outline" onClick={() => setCurrent(!current)}>
          {current ? 'End this reading session' : 'Start a new reading session'}
        </Button>
      )}
    </main>
  );
}

function SectionsJourney({ state = 'ordinary' }: { state?: State }) {
  const [runtime] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
    const route = createRootRoute({ component: () => <PreparedSections state={state} /> });
    return {
      client,
      router: createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/'] }) }),
    };
  });
  useEffect(() => () => runtime.client.clear(), [runtime]);
  return (
    <QueryClientProvider client={runtime.client}>
      <RouterProvider router={runtime.router} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Community/Posts/Post Sections',
  id: 'interfaces-community-post-sections',
  component: SectionsJourney,
  parameters: { layout: 'fullscreen' },
  args: { state: 'ordinary' },
} satisfies Meta<typeof SectionsJourney>;
export default meta;
type Story = StoryObj<typeof meta>;

async function visit({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const page = within(canvasElement.ownerDocument.body);
  await canvas.findByRole('heading', { name: recordedThread.thread.title });
  const body = canvasElement.querySelector<HTMLElement>('[data-slot="post-reading-body"]')!;
  const originalHash = canvasElement.ownerDocument.defaultView!.location.hash;
  const targets = Array.from(body.querySelectorAll<HTMLHeadingElement>('h3')).filter(
    (node) => node.textContent === logHeading,
  );
  const ids = targets.map((node) => node.id);
  for (const index of [0, 1]) {
    const launcher = canvas.getByRole('button', { name: m.post_sections_title() });
    launcher.focus();
    await userEvent.keyboard('{Enter}');
    const navigation = await page.findByRole('navigation', { name: m.post_sections_title() });
    await expect(navigation).not.toHaveTextContent('Who sent');
    const entries = within(navigation).getAllByRole('button', {
      name: (name) => name.includes(logHeading),
    });
    await expect(entries[index]).toHaveAccessibleName(index === 0 ? /Harbour/ : /An address in the sky/);
    entries[index]!.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(targets[index]).toHaveFocus());
    await expect(canvasElement.ownerDocument.defaultView!.location.hash).toBe(originalHash);
    const back = await canvas.findByRole('button', { name: m.post_sections_return() });
    back.focus();
    await userEvent.keyboard(' ');
    await expect(body).toHaveFocus();
  }
  await userEvent.click(canvas.getByRole('button', { name: m.post_sections_title() }));
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(canvas.getByRole('button', { name: m.post_sections_title() })).toHaveFocus());
  const details = await openPostDetails(canvasElement);
  await userEvent.click(await details.findByRole('link', { name: m.exact_revision_heading() }));
  await canvas.findByRole('heading', { name: m.exact_revision_heading() });
  const immutable = canvasElement.querySelector<HTMLElement>('[data-slot="post-reading-body"]')!;
  await expect(ids.every((id) => !Array.from(immutable.querySelectorAll('[id]')).some((node) => node.id === id))).toBe(
    true,
  );
  await expect(canvas.queryByRole('button', { name: m.post_sections_return() })).toBeNull();
  await userEvent.click(canvas.getByRole('button', { name: m.post_sections_title() }));
  const outline = await page.findByRole('navigation', { name: m.post_sections_title() });
  await userEvent.click(within(outline).getAllByRole('button', { name: (name) => name.includes(logHeading) })[1]!);
  await canvas.findByRole('button', { name: m.post_sections_return() });
  await userEvent.click(canvas.getByRole('button', { name: m.post_sections_return() }));
  const returnLink = canvas.getByRole('link', { name: m.exact_revision_back() });
  await expect(returnLink).toHaveAttribute('href', expect.stringContaining('#post-'));
  await userEvent.click(returnLink);
  await canvas.findByRole('heading', { name: recordedThread.thread.title });
}

export const OutlineJourney: Story = {
  name: 'Browse a long post by section',
};

export const CurrentAndRecorded: Story = {
  tags: ['!dev', 'interaction'],
  play: visit,
};

async function unavailableVisit({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const page = within(canvasElement.ownerDocument.body);
  const endSession = await canvas.findByRole('button', { name: 'End this reading session' });
  await userEvent.click(await canvas.findByRole('button', { name: m.post_sections_title() }));
  const outline = await page.findByRole('navigation', { name: m.post_sections_title() });
  const missing = canvasElement.querySelector<HTMLElement>('[data-slot="post-reading-body"] h2')!;
  missing.hidden = true; // The selected target becomes unavailable while the sheet is open.
  await userEvent.click(
    within(outline).getByRole('button', { name: m.post_sections_entry({ level: 2, label: 'Harbour' }) }),
  );
  await canvas.findByText(m.post_sections_unavailable());
  missing.hidden = false;
  await expect(canvasElement.querySelector('[data-slot="post-reading-body"]')).toHaveFocus();
  await userEvent.click(canvas.getByRole('button', { name: m.post_sections_title() }));
  endSession.click();
  await waitFor(() => expect(page.queryByRole('navigation', { name: m.post_sections_title() })).toBeNull());
  await userEvent.click(canvas.getByRole('button', { name: 'Start a new reading session' }));
  (await canvas.findByRole('button', { name: m.post_sections_title() })).focus();
  await expect(canvas.queryByRole('button', { name: m.post_sections_return() })).toBeNull();
}
export const Unavailable: Story = {
  args: { state: 'unavailable' },
  tags: ['!dev', 'interaction'],
  play: unavailableVisit,
};

export const VisibleOverflow: Story = {
  tags: ['interaction'],
  args: { state: 'overflow' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.post_sections_title() }));
    const outline = await within(canvasElement.ownerDocument.body).findByRole('navigation', {
      name: m.post_sections_title(),
    });
    await expect(within(outline).getAllByRole('listitem')).toHaveLength(100);
    await expect(outline).toHaveTextContent(m.post_sections_overflow({ count: 5 }));
  },
};
export const ConcealedHeading: Story = {
  tags: ['interaction'],
  args: { state: 'concealed' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: m.thread_reveal_spoiler() });
    await expect(canvas.queryByRole('button', { name: m.post_sections_title() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.thread_reveal_spoiler() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.post_sections_title() }));
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole('navigation', { name: m.post_sections_title() }),
    ).toHaveTextContent(hiddenTitle);
  },
};
export const ShortPost: Story = {
  args: { state: 'no-headings' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(shortPost);
    await expect(canvas.queryByRole('button', { name: m.post_sections_title() })).toBeNull();
  },
};
