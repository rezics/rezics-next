import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { AuthoringStory } from '../authoring/authoring-story';
import { coverSrc } from '../../../media/cover-src';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { createKernelClient } from '@rezics/client';
import { fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { InlinePostEditor, PostComposer } from '../../../threads/composer';
import { useMemo } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { mentionThreadId } from '../../../kernel/fake';
import accounts from '../../../kernel/recorded/accounts.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageHeading } from '../../../shell/page-heading';
import { ThreadReading, type ThreadReadingPage } from '../../../threads/thread-reading';
import { ThreadReadingHeader, ThreadReadingPost } from '../../../threads/thread-page-view';
import { loadThreadPageWithAuthors } from '../../../identity/page-loaders';
import { authoredReadingPage, discussionReaderId } from '../../../kernel/fake/thread-reading-page';
import type { ReadingPage, ThreadPost } from '../../../threads/thread-page';
import type { DocumentImagePresentation } from '../../../threads/document-media';
import { AppShell } from '../../../shell/shell';
import { PendingPage } from '../../../shell/pending';
import { PageStory, PatternStory, pageReady } from '../../page';
import { m } from '../../../paraglide/messages.js';
import { threadHref } from '../../../threads/thread-href';
import recordedThread from '../../../kernel/recorded/thread.json';
import recordedPosts from '../../../kernel/recorded/thread-posts.json';
import recordedSubject from '../../../kernel/recorded/subject.json';

type State = 'available' | 'unavailable' | 'overflow';
const cover = recordedSubject.summary.cover;
// Constructed document DTO examples reuse the existing recorded derivative fixture. They prove no native admission.
const image: DocumentImagePresentation = {
  id: cover.media,
  containerId: recordedThread.thread.id,
  digest: '0'.repeat(64),
  width: cover.width,
  height: cover.height,
  variants: [{ format: 'webp', width: cover.variants[0]!.width, height: cover.height }],
  placeholder: cover.placeholder,
  focalPoint: null,
  credit: { ...cover.credit, obligations: [] },
};
const alt = 'The Little Prince cover illustration';

async function examplePage(state: State): Promise<ThreadReadingPage> {
  const opening = recordedPosts.posts[0] as Extract<ThreadPost, { availability: 'available' }>;
  const body = fromPlainText(
    'The illustration accompanies these reading notes. The text remains readable when an image is unavailable.',
    'blocks',
  );
  const mediaIds =
    state === 'overflow'
      ? Array.from({ length: 32 }, (_, index) => `0192f3a0-6c1e-7b2a-9d4e-${String(index).padStart(12, '0')}`)
      : [image.id];
  const post = {
    ...opening,
    mediaIds,
    body: {
      ...body,
      doc: {
        ...body.doc,
        content: [
          ...body.doc.content!,
          ...mediaIds.map((src, index) => ({ type: 'image', attrs: { id: `illustration-${index}`, src, alt } })),
        ],
      },
    },
  };
  const overflowReply = {
    ...post,
    id: '0192f3a0-6c1e-7b2a-9d4e-999999999999',
    mediaIds: [image.id],
    body: {
      ...body,
      doc: { type: 'doc', content: [{ type: 'image', attrs: { id: 'reply-illustration', src: image.id, alt } }] },
    },
  };
  const client = createKernelClient('https://kernel.example', {
    fetch: Object.assign(
      async (input: RequestInfo | URL) => {
        const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
        if (path === `/v1/threads/${recordedThread.thread.id}/reading-page`) {
          const thread = {
            ...recordedThread.thread,
            placeId: PAGE_GLOBAL_CONTEXT,
            firstPost: post,
          } as ReadingPage['thread'];
          const authors = accounts.accounts
            .filter((author) => author.id === post.authorId && author.state === 'active')
            .map(({ id, displayName, handle }) => ({ id, displayName, handle, avatar: null }));
          const page = authoredReadingPage(thread, state === 'overflow' ? [overflowReply] : [], authors);
          const documents =
            state === 'available'
              ? [
                  {
                    postId: post.id,
                    threadId: post.threadId,
                    revisionId: post.revisionId,
                    sha256: post.sha256,
                    state: 'available' as const,
                    images: [{ state: 'available' as const, id: image.id, presentation: image }],
                  },
                ]
              : [];
          return Response.json({ ...page, documentMedia: { state, documents } });
        }
        if (path.includes('/subjects/')) return new Response(null, { status: 404 });
        throw new Error(`Unexpected thread media example read: ${path}`);
      },
      { preconnect() {} },
    ),
  });
  const page = await loadThreadPageWithAuthors(
    client,
    new Request('https://rezics.example/'),
    {},
    { id: recordedThread.thread.id },
    { sitekey: '', scriptUrl: '' },
    'anonymous',
  );
  if ('redirect' in page) throw new Error('The thread media example must not redirect');
  return { ...page, provenanceSubjects: page.subjects };
}

function ThreadMediaExample({ page }: { page?: ThreadReadingPage }) {
  if (!page) return <PendingPage />;
  const member = page.thread.interactivePilot ? discussionReaderId : undefined;
  return (
    <PatternStory visitor={member ? 'Signed In' : 'Signed Out'} accountId={member} path={threadHref(page.thread)}>
      <AppShell>
        <ThreadReading
          page={page}
          Post={ThreadReadingPost}
          personal={undefined}
          session={member ? 'signed-in' : 'signed-out'}
          readerSubject={member}
          returnTo={threadHref(page.thread)}
          renderHeader={(title) => <ThreadReadingHeader page={page} title={title} />}
          onMutation={async () => {}}
          onPageRefresh={async () => page}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Community/Threads/Post Media and Mentions',
  id: 'pages-community-thread',
  component: ThreadMediaExample,
  parameters: { layout: 'fullscreen' },
  render: (_, { loaded }) => <ThreadMediaExample page={loaded.page as ThreadReadingPage} />,
} satisfies Meta<typeof ThreadMediaExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Available: Story = {
  loaders: [async () => ({ page: await examplePage('available') })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picture = await canvas.findByRole('img', { name: alt });
    await expect(picture).toHaveAttribute('src', coverSrc(image.id, 'webp', image.variants[0]!.width));
    await expect(canvas.getByText(image.credit!.rightsHolder, { exact: false })).toBeVisible();
  },
};
export const InteractiveCover: Story = {
  parameters: { admitted: ['interactive_post.admission'] },
  loaders: [
    async () => {
      const page = await examplePage('available');
      const presentation = {
        kind: 'web',
        version: 1,
        packageVersionId: '01970000-0000-7000-8000-000000000001',
        byteCount: 741_002,
        coverImageId: image.id,
      } as const;
      const firstPost = page.thread.firstPost;
      if (firstPost.availability !== 'available') throw new Error('An interactive cover needs a current opening');
      return {
        page: {
          ...page,
          ...(page.composed && {
            composed: { ...page.composed, viewer: { kind: 'account' as const, id: discussionReaderId } },
          }),
          thread: { ...page.thread, interactivePilot: true, firstPost: { ...firstPost, presentation } },
          posts: {
            ...page.posts,
            posts: page.posts.posts.map((post) =>
              post.availability === 'available' ? { ...post, presentation } : post,
            ),
          },
        } satisfies ThreadReadingPage,
      };
    },
  ],
  play: async ({ canvasElement }) => {
    const launch = await within(canvasElement).findByRole('button', { name: m.interactive_player_open() });
    const player = launch.closest<HTMLElement>('[data-slot="interactive-player"]')!;
    await expect(within(player).getByRole('img', { name: alt })).toHaveAttribute(
      'src',
      coverSrc(image.id, 'webp', image.variants[0]!.width),
    );
  },
};
export const Unavailable: Story = {
  loaders: [async () => ({ page: await examplePage('unavailable') })],
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('img', { name: `${m.content_edition_image_unavailable()}: ${alt}` }),
    ).toHaveTextContent(m.content_edition_image_unavailable());
    await expect(canvasElement.querySelector('picture')).toBeNull();
  },
};
export const Overflow: Story = {
  loaders: [async () => ({ page: await examplePage('overflow') })],
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getAllByRole('img', { name: `${m.content_edition_image_unavailable()}: ${alt}` }),
    ).toHaveLength(33);
    await expect(canvasElement.querySelector('picture')).toBeNull();
  },
};
export const ImageFailure: Story = {
  loaders: [async () => ({ page: await examplePage('available') })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picture = await canvas.findByRole('img', { name: alt });
    picture.dispatchEvent(new Event('error'));
    await waitFor(() =>
      expect(canvas.getByRole('img', { name: `${m.content_edition_image_unavailable()}: ${alt}` })).toBeVisible(),
    );
    await expect(canvas.getByText(image.credit!.rightsHolder, { exact: false })).toBeVisible();
    await expect(canvasElement.querySelector('picture')).toBeNull();
  },
};

const processingId = '0192f3a0-6c1e-7b2a-9d4e-000000000005';
const unusableId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const initialBody: DocumentSnapshot = {
  version: 'rezics-document-v1',
  profile: 'blocks',
  doc: {
    type: 'doc',
    content: [
      { type: 'paragraph', attrs: { id: 'reply-text' }, content: [{ type: 'text', text: 'Keep this reply draft.' }] },
      { type: 'image', attrs: { id: 'processing-image', src: processingId, alt: 'Illustration of a fox' } },
      { type: 'image', attrs: { id: 'unusable-image', src: unusableId, alt: 'Sketch of the rose' } },
    ],
  },
};

export const ReplyMediaUnavailable: Story = {
  tags: ['interaction'],
  name: 'Reply draft with unavailable images',
  beforeEach: () => prepareStoryServerRequests(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.thread_edit_save() }));
    await waitFor(async () => expect(await canvas.findByText(m.thread_media_processing())).toBeVisible());
    await expect(canvas.queryByRole('button', { name: m.thread_media_check_again() })).toBeNull();
    await expect(await canvas.findByText(m.thread_media_rejected())).toBeVisible();
    await waitFor(() => expect(canvas.queryByText(m.thread_media_processing())).toBeNull(), { timeout: 6_000 });
    await expect(canvas.getByRole('button', { name: m.thread_edit_save() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.thread_media_remove() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.thread_edit_save() })).toBeEnabled());
  },
  render: () => (
    <AuthoringStory>
      <main className="mx-auto max-w-3xl p-4 sm:p-8">
        <InlinePostEditor
          initialBody={initialBody}
          initialMediaIds={[processingId, unusableId]}
          revisionId="revision-1"
          idempotencyKey="0192f3a0-6c1e-7b2a-9d4e-000000000003"
          containerId={recordedThread.thread.id}
          onSubmit={async () => ({
            ok: false,
            reason: 'media-unavailable',
            media: [
              { id: processingId, state: 'uploaded' },
              { id: unusableId, state: 'rejected' },
            ],
          })}
          onCancel={() => undefined}
          onSuccess={() => undefined}
        />
      </main>
    </AuthoringStory>
  ),
};

export const ReplyMediaUnknown: Story = {
  tags: ['interaction'],
  name: 'Reply draft with unknown image status',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.thread_edit_save() }));
    await expect(await canvas.findByText(m.thread_media_state_unavailable())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.thread_edit_save() })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: m.thread_media_check_again() })).toBeEnabled();
    await expect(canvas.getByRole('textbox', { name: m.thread_reply_body_label() })).toHaveTextContent(
      'Keep this reply draft.',
    );
    await expect(canvas.getByRole('img', { name: 'Illustration of a fox' })).toBeVisible();
  },
  render: () => (
    <AuthoringStory>
      <main className="mx-auto max-w-3xl p-4 sm:p-8">
        <InlinePostEditor
          initialBody={{ ...initialBody, doc: { ...initialBody.doc, content: initialBody.doc.content!.slice(0, 2) } }}
          initialMediaIds={[processingId]}
          revisionId="revision-1"
          idempotencyKey="0192f3a0-6c1e-7b2a-9d4e-000000000004"
          containerId={recordedThread.thread.id}
          onSubmit={async () => ({
            ok: false,
            reason: 'media-unavailable',
            media: [{ id: processingId, state: 'unavailable' }],
          })}
          onCancel={() => undefined}
          onSuccess={() => undefined}
        />
      </main>
    </AuthoringStory>
  ),
};

export const Thread: Story = {
  parameters: { a11y: { test: 'error' } },
  render: () => <PageStory visitor="Signed Out" path={`/threads/${mentionThreadId}`} />,
  async play(context) {
    await pageReady(context);
    const view = within(context.canvasElement);
    const links = await view.findAllByRole('link', { name: '@mira' });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toHaveAttribute('href', `/${getLocale()}/@mira`);
    const bodies = context.canvasElement.querySelectorAll('[data-slot="document-body"]');
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) expect(body.textContent).toContain('Thanks, @mira. @');
    // Reveal the existing spoiler for the page's accessibility audit.
    for (const button of view.queryAllByRole('button', { name: m.thread_reveal_spoiler() }))
      await userEvent.click(button);
  },
};
const submitted: { current: DocumentSnapshot | null } = { current: null };
const edited: { current: DocumentSnapshot | null } = { current: null };
function Composer({ editing = false }: { editing?: boolean }) {
  return (
    <section className="mx-auto max-w-2xl p-4 sm:p-8 [&_*]:transition-none">
      <PostComposer
        initialKey="mention-story"
        onSubmit={async ({ body }) => {
          submitted.current = body;
          return { ok: true, value: body };
        }}
        onSuccess={() => undefined}
      />
      {editing ? (
        <InlinePostEditor
          initialBody={fromPlainText('', 'blocks')}
          revisionId="revision"
          idempotencyKey="mention-edit"
          containerId={mentionThreadId}
          onCancel={() => {
            throw new Error('Escape must dismiss the mention menu first');
          }}
          onSubmit={async ({ body }) => {
            edited.current = body;
            return { ok: false, reason: 'unavailable' };
          }}
          onSuccess={() => undefined}
        />
      ) : null}
    </section>
  );
}
function ComposerPage({ editing = false }: { editing?: boolean }) {
  const locale = getLocale();
  const { router, queryClient } = useMemo(() => {
    const queryClient = new QueryClient();
    const root = createRootRoute({
      component: () => (
        <AppShell>
          <PageHeading>{m.thread_reply_label()}</PageHeading>
          <Composer editing={editing} />
        </AppShell>
      ),
    });
    const index = createRoute({ getParentRoute: () => root, path: '/' });
    const router = createRouter({
      context: { queryClient },
      routeTree: root.addChildren([index]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    return { router, queryClient };
  }, [editing, locale]);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
async function open(context: { canvasElement: HTMLElement }) {
  const view = within(context.canvasElement);
  await waitFor(() => expect(view.getByRole('textbox', { name: m.thread_reply_label() })).toHaveClass('ProseMirror'));
  const textbox = view.getByRole('textbox', { name: m.thread_reply_label() });
  await userEvent.click(textbox);
  await userEvent.keyboard('@mira');
  const option = await view.findByRole('option', { name: '@mira Mira Okabe' });
  return { view, textbox, option };
}
export const EditorMention: Story = {
  parameters: { a11y: { test: 'error' } },
  render: () => <ComposerPage />,
  async play(context) {
    await open(context);
  },
};
export const ComposerSubmission: Story = {
  parameters: { a11y: { test: 'error' } },
  render: () => <ComposerPage editing />,
  async play(context) {
    const { view } = await open(context);
    await userEvent.keyboard('{Enter}hello');
    await userEvent.click(view.getByRole('button', { name: m.thread_write_send() }));
    await waitFor(() =>
      expect(submitted.current?.doc.content?.[0]?.content?.[0]).toEqual({
        type: 'mention',
        attrs: { accountId: accounts.accounts[0]!.id },
      }),
    );
    expect(JSON.stringify(submitted.current)).toContain('hello');
    const edit = view.getByRole('textbox', { name: m.thread_reply_body_label() });
    await userEvent.click(edit);
    await userEvent.keyboard('@m');
    expect(view.getByText(m.editor_mention_loading())).toHaveAttribute('role', 'status');
    await userEvent.keyboard('{Escape}');
    expect(edit).toHaveTextContent('@m');
    expect(view.queryByRole('listbox')).toBeNull();
    await userEvent.keyboard('{Control>}a{/Control}{Backspace}');
    await userEvent.keyboard('@mira');
    await view.findByRole('option', { name: '@mira Mira Okabe' });
    await userEvent.keyboard('{Escape}');
    expect(edit).toHaveTextContent('@mira');
    expect(view.queryByRole('listbox')).toBeNull();
    await userEvent.keyboard('{Control>}a{/Control}{Backspace}@mira');
    await userEvent.click(await view.findByRole('option', { name: '@mira Mira Okabe' }));
    await userEvent.keyboard('edited');
    await userEvent.click(view.getByRole('button', { name: m.thread_edit_save() }));
    await waitFor(() =>
      expect(edited.current?.doc.content?.[0]?.content?.[0]).toEqual({
        type: 'mention',
        attrs: { accountId: accounts.accounts[0]!.id },
      }),
    );
    expect(JSON.stringify(edited.current)).toContain('edited');
  },
};
