import { chooseSortOption } from '../../support/sort-option';
import { openConversationTool } from '../post-details-interaction';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { fromPlainText } from '@rezics/document';
import { ThreadReading, type ThreadReadingPage } from '../../../threads/thread-reading';
import { ThreadReadingPost } from '../../../threads/thread-page-view';
import { m } from '../../../paraglide/messages.js';
import recording from '../../../kernel/recorded/thread.json';
import accounts from '../../../kernel/recorded/accounts.json';
import { PatternStory } from '../../page';
import { useSession, sessionQuery } from '../../../session/query';
import { useQueryClient } from '@tanstack/react-query';
import { AuthoringDepartureProvider } from '../../../threads/authoring-departure';
import { threadHref } from '../../../threads/thread-href';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const first = recording.thread.firstPost;
const author = accounts.accounts[0]!;
const readers = [
  author,
  { ...author, id: id(101), displayName: 'An Lin', handle: 'lin' },
  { ...author, id: id(102), displayName: 'Jon Bell', handle: 'jonbell' },
  { ...author, id: id(103), displayName: 'Sofia Reyes', handle: 'sofiareyes' },
];
const lines = [
  [0, null, 0, 'When a poem crosses languages, which detail do you try to carry over first?'],
  [1, 0, 4, 'I start with the sound. I read both versions aloud on the walk home.'],
  [2, null, 18, 'The pause at the end of a line. It tells me where the reader should breathe.'],
  [3, 2, 12, 'What if the sentence ends halfway through the next line?'],
  [2, 3, 9, 'I let the thought run over. A pause can be as short as lifting your hand from a piano key.'],
  [0, 3, 6, 'I tried a line break after “snow” and suddenly the street felt empty.'],
  [1, 4, 3, 'That might be why the recording sounds so different from the printed page.'],
  [3, 5, 5, 'What came after the break?'],
  [0, 7, 3, 'Just two words. “Still falling.”'],
  [2, 5, 2, 'The blank space does some of the translating for you.'],
  [0, 4, 1, 'I’m going to try that with the last stanza.'],
  [1, 3, 4, 'Sometimes a comma in the translation is enough.'],
] as const;
const postId = (index: number) => (index === 0 ? first.id : id(300 + index));
const rows = lines.map(([speaker, parent, upvote, text], index) => ({
  ...first,
  id: postId(index),
  threadId: recording.thread.id,
  parentId: parent === null ? null : postId(parent),
  availability: 'available' as const,
  visibility: 'published' as const,
  authorId: readers[speaker]!.id,
  createdAt: new Date(Date.parse(first.createdAt) + index * 60000).toISOString(),
  revisedAt: null,
  reactions: { upvote },
  mediaIds: [],
  body: fromPlainText(text, 'blocks'),
}));
const page: ThreadReadingPage = {
  thread: {
    ...recording.thread,
    title: 'Translating the silence between lines',
    placeId: PAGE_GLOBAL_CONTEXT,
    kind: 'discussion',
    availability: 'available',
    visibility: 'published',
    firstPost: rows[0]!,
  },
  posts: { posts: rows, next: null },
  authors: Object.fromEntries(
    readers.map((reader) => [reader.id, { ...reader, kind: 'actor' as const, state: 'active' as const }]),
  ),
  subjects: [],
  provenanceSubjects: [],
  mentions: {},
  verification: { sitekey: '', scriptUrl: '' },
  conversationActivity: {
    state: 'current',
    count: { kind: 'exact', value: 16 },
    lastActivityAt: rows.at(-1)!.createdAt,
  },
  now: rows.at(-1)!.createdAt,
};
const boundaries: ThreadReadingPage = {
  ...page,
  conversationActivity: { state: 'withheld' },
  authors: {
    ...page.authors,
    [author.id]: {
      ...author,
      kind: 'actor',
      state: 'active',
      displayName: 'A reader with a deliberately long name '.repeat(3),
    },
  },
  posts: {
    ...page.posts,
    posts: [
      ...rows,
      ...Array.from({ length: 9 }, (_, index) => ({
        ...rows[1]!,
        id: id(500 + index),
        parentId: index ? id(499 + index) : rows[1]!.id,
        authorId: readers[index % readers.length]!.id,
        body: fromPlainText(
          [
            'Does anyone have a recording in the original language?',
            'Our library has two readings on tape.',
            'Can we borrow them?',
            'Only the later one. The earlier tape is too fragile.',
            'I remember hearing it in school.',
            'How does the poet read that last line?',
            'She pauses in the middle and starts over.',
            'Is the second reading any different?',
            'Yes, the repetition is missing.',
          ][index]!,
          'blocks',
        ),
      })),
      {
        ...rows[1]!,
        id: id(400),
        authorId: readers[0]!.id,
        body: fromPlainText('The piano analogy helped me.', 'blocks'),
        parentId: id(401),
      },
      {
        ...rows[1]!,
        id: id(401),
        authorId: readers[1]!.id,
        body: fromPlainText('I thought of a quiet chord too.', 'blocks'),
        parentId: id(400),
      },
      {
        ...rows[1]!,
        id: id(402),
        authorId: readers[2]!.id,
        body: fromPlainText('Did you read the short version first?', 'blocks'),
        parentId: id(402),
      },
      {
        ...rows[1]!,
        id: id(403),
        authorId: readers[3]!.id,
        body: fromPlainText('I found another version in a magazine.', 'blocks'),
        parentId: id(999),
      },
      { ...rows[1]!, id: id(404), parentId: null, availability: 'withheld', body: null, sha256: null, removed: true },
      { ...rows[1]!, id: id(405), parentId: id(404) },
    ],
  },
};

/** Prepared page projection: no fixture implies native hierarchy or additional read authority. */
function PreparedReading({ boundaryStates = false }: { boundaryStates?: boolean }) {
  const { state: session } = useSession();
  const client = useQueryClient();
  const viewerId = client.getQueryData(sessionQuery.queryKey)?.subject ?? null;
  const supplied = boundaryStates ? boundaries : page;
  return (
    <div className="mx-auto min-h-screen max-w-3xl bg-background p-3 text-foreground sm:p-6">
      <ThreadReading
        page={supplied}
        Post={ThreadReadingPost}
        session={session}
        personal={
          session === 'signed-in' ? { viewerId, idempotencyKey: id(800), reactions: {}, reviewVotes: {} } : undefined
        }
        returnTo="/"
        renderHeader={() => <h1 className="text-2xl font-semibold">{supplied.thread.title}</h1>}
        onMutation={async () => {}}
        onPageRefresh={async () => supplied}
      />
    </div>
  );
}
function Journey(props: { boundaryStates?: boolean }) {
  return (
    <PatternStory visitor="Signed In" path={threadHref(page.thread)}>
      <AuthoringDepartureProvider>
        <PreparedReading {...props} />
      </AuthoringDepartureProvider>
    </PatternStory>
  );
}

const meta = {
  title: 'Community/Threads/Bounded Conversation Branches',
  id: 'pages-community-bounded-conversation-branches',
  component: Journey,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Prepared interactions compose the real ThreadReading, passed Post and reply composer. The boundary example also covers deep paths and long bylines. These stories make no native or rendered acceptance claim. Existing Thread reading / ExistingReplyRelationship and SelectedParent remain companion scenarios.',
      },
    },
  },
} satisfies Meta<typeof Journey>;
export default meta;
type Story = StoryObj<typeof meta>;

async function journey({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.thread_reply_placeholder() }));
  const editor = await waitFor(() => {
    const element = canvas.getByRole('textbox', { name: m.thread_reply_label() });
    expect(element).toHaveClass('ProseMirror');
    return element;
  });
  const origin = canvasElement.querySelector<HTMLElement>(`#post-${rows[4]!.id}`)!;
  const parent = canvasElement.querySelector<HTMLElement>(`#post-${rows[3]!.id}`)!;
  const unrelated = canvasElement.querySelector<HTMLElement>('[data-conversation-row="1"]')!;
  const displayOrder = () =>
    Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-conversation-row]'), (row) =>
      Number(row.dataset.conversationRow),
    );
  await expect(displayOrder().slice(0, 6)).toEqual([0, 2, 3, 4, 6, 10]);
  const wrapper = parent.closest<HTMLElement>('[data-conversation-row]')!;
  const lines = wrapper.querySelector<SVGPathElement>('.reply-line-hit')!;
  await waitFor(() => expect(lines.getTotalLength()).toBeGreaterThan(0));
  const expandedPath = lines.getAttribute('d');
  await userEvent.click(editor);
  await userEvent.type(editor, 'Unsent writing stays mounted while following this page.');
  const sort = canvas.getByRole('button', { name: `${m.search_sort_label()} ${m.sort_best()}` });
  await chooseSortOption(sort, m.collection_discovery_order_recent());
  await expect(displayOrder().slice(0, 4)).toEqual([0, 2, 3, 11]);
  await chooseSortOption(
    canvas.getByRole('button', { name: `${m.search_sort_label()} ${m.collection_discovery_order_recent()}` }),
    m.sort_best(),
  );
  await userEvent.click(within(origin).getByRole('button', { name: m.thread_reply_to_post() }));
  await expect(editor).toHaveTextContent('Unsent writing stays mounted');
  const path = await openConversationTool(origin);
  const parentLink = await within(canvasElement.ownerDocument.body).findByRole('link', {
    name: (name) => name.startsWith(m.thread_branch_position({ position: 4 })),
  });
  await userEvent.click(parentLink);
  await waitFor(() => expect(parent).toHaveFocus());
  const collapse = within(wrapper).getByRole('button', { name: m.thread_branch_collapse({ count: 8 }) });
  collapse.focus();
  await userEvent.keyboard('{ArrowLeft}');
  await expect(origin).not.toBeVisible();
  await expect(collapse).toHaveTextContent(m.thread_branch_replies({ count: 8 }));
  await expect(lines.getAttribute('d')).not.toBe(expandedPath);
  await expect(unrelated).toBeVisible();
  await expect(editor).toHaveTextContent('Unsent writing stays mounted');
  const controlled = collapse.getAttribute('aria-controls')!.split(' ');
  await expect(controlled).toHaveLength(8);
  const back = canvas.getByRole('button', { name: m.thread_branch_return({ position: 5 }) });
  back.focus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(path).toHaveFocus());
  await openConversationTool(origin);
  const next = await within(canvasElement.ownerDocument.body).findByRole('link', {
    name: (name) => name.startsWith(m.thread_branch_next()),
  });
  await expect(next).toHaveTextContent('An Lin');
  await userEvent.click(next);
  await waitFor(() => expect(unrelated.querySelector('#post-' + rows[1]!.id)).toHaveFocus());
  await userEvent.click(canvas.getByRole('button', { name: m.thread_branch_return({ position: 5 }) }));
  await waitFor(() => expect(path).toHaveFocus());
  await expect(origin).toBeVisible();
  await expect(editor).toHaveTextContent('Unsent writing stays mounted');
  // The final turn is several posts below the button. Hit-test the actual painted position.
  canvasElement.querySelector(`#post-${rows[11]!.id}`)!.scrollIntoView({ block: 'center' });
  const nearEnd = lines.getPointAtLength(lines.getTotalLength() - 4).matrixTransform(lines.getScreenCTM()!);
  const hit = canvasElement.ownerDocument.elementFromPoint(nearEnd.x, nearEnd.y);
  await expect(hit).toBe(lines);
  await userEvent.click(lines);
  await expect(origin).not.toBeVisible();
  await userEvent.click(lines);
  await expect(origin).toBeVisible();
  await userEvent.click(collapse);
  collapse.focus();
  await userEvent.keyboard('{ArrowRight}');
  await expect(origin).toBeVisible();
  const box = collapse.getBoundingClientRect();
  await expect(box.width).toBeGreaterThanOrEqual(44);
  await expect(box.height).toBeGreaterThanOrEqual(44);
  await expect(canvasElement.querySelectorAll('[data-conversation-row]')).toHaveLength(12);
  if (!editor.closest('[data-reply-dock]')) {
    canvas.getByRole('button', { name: m.conversation_jump_reply() }).scrollIntoView({ block: 'start' });
  }
}
export const BranchJourney: Story = {};
export const BranchInteraction: Story = { tags: ['interaction'], play: journey };

export const BoundedAndUnavailable: Story = {
  args: { boundaryStates: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('link', { name: m.thread_branch_continue() }).length).toBeGreaterThan(0);
    const missing = canvasElement.querySelector<HTMLElement>(`#post-${id(403)}`)!;
    await expect(within(missing).getByRole('link', { name: m.thread_branch_parent_destination() })).toHaveAttribute(
      'href',
      expect.stringContaining(`post=${id(999)}`),
    );
    const withheld = canvasElement.querySelector<HTMLElement>(`#post-${id(405)}`)!;
    await expect(within(withheld).getByRole('link', { name: m.thread_reply_parent_unavailable() })).toBeVisible();
    await expect(canvasElement.querySelectorAll('[data-relationship-stop="cycle"]')).toHaveLength(3);
    const self = canvasElement.querySelector<HTMLElement>(`#post-${id(402)}`)!;
    await expect(self.querySelector('[data-slot="reply-context"]')).toBeNull();
  },
};
